package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/mlkem"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"golang.org/x/crypto/blake2b"
	"golang.org/x/crypto/chacha20poly1305"
	"golang.org/x/crypto/hkdf"
	"golang.org/x/crypto/sha3"
)

const (
	vaultCipherPrefixV1 = "enc:v1:"
	vaultCipherPrefixV2 = "enc:v2:"
	minStrictSecretLen  = 32
)

var (
	vaultKeyOnce     sync.Once
	cachedMasterKEK  []byte
	cachedMLKEMDK    *mlkem.DecapsulationKey1024
	vaultDekCacheMu  sync.RWMutex
	vaultDekCacheMap = make(map[string][]byte)
)

type vaultMasterKeyFile struct {
	MasterKey string `json:"masterKey"`
	BlindKey  string `json:"blindKey"`
}

func isStrictSecretsRequiredGo() bool {
	explicit := strings.ToLower(strings.TrimSpace(os.Getenv("SCS_REQUIRE_STRICT_SECRETS")))
	if explicit == "true" || explicit == "1" {
		return true
	}
	if explicit == "false" || explicit == "0" {
		return false
	}
	envMode := strings.ToLower(strings.TrimSpace(getenvDefault("GO_ENV", os.Getenv("NODE_ENV"))))
	return envMode == "production"
}

func isWeakSecretValueGo(val string) bool {
	lower := strings.ToLower(strings.TrimSpace(val))
	if len(lower) < minStrictSecretLen {
		return true
	}
	switch lower {
	case "softcode-ephemeral-master-fallback", "softcodesolution-qr-signing-fallback-key", "changeme", "change-me", "secret", "default-secret", "dev-secret":
		return true
	default:
		return false
	}
}

func validateStrictSecretsGo() error {
	if !isStrictSecretsRequiredGo() {
		return nil
	}
	for _, keyName := range []string{"SCS_VAULT_MASTER_KEY", "SCS_BLIND_INDEX_KEY", "SCS_SESSION_SECRET"} {
		val := strings.TrimSpace(os.Getenv(keyName))
		if isWeakSecretValueGo(val) {
			return fmt.Errorf("strict secrets mode requires %s (>= %d characters, injected via KMS/env)", keyName, minStrictSecretLen)
		}
	}
	return nil
}

func resolveVaultKeyFilePathGo() string {
	configured := strings.TrimSpace(os.Getenv("SCS_VAULT_KEY_FILE"))
	if configured != "" {
		normalized := filepath.ToSlash(filepath.Clean(configured))
		if !strings.Contains(normalized, "backend/auth_security") {
			return configured
		}
	}
	runtimeDir := strings.TrimSpace(os.Getenv("SCS_RUNTIME_DATA_DIR"))
	if runtimeDir == "" {
		runtimeDir = os.TempDir()
	}
	return filepath.Join(runtimeDir, "softcodesolution-dev-vault.key")
}

func loadVaultMasterKeys() ([]byte, *mlkem.DecapsulationKey1024) {
	vaultKeyOnce.Do(func() {
		rawMaster := strings.TrimSpace(os.Getenv("SCS_VAULT_MASTER_KEY"))
		rawBlind := strings.TrimSpace(os.Getenv("SCS_BLIND_INDEX_KEY"))
		if isStrictSecretsRequiredGo() {
			if isWeakSecretValueGo(rawMaster) || isWeakSecretValueGo(rawBlind) {
				panic(errors.New("strict secrets mode requires SCS_VAULT_MASTER_KEY and SCS_BLIND_INDEX_KEY (>= 32 chars)"))
			}
		}

		if rawMaster == "" {
			keyFile := resolveVaultKeyFilePathGo()
			if data, err := os.ReadFile(keyFile); err == nil {
				var parsed vaultMasterKeyFile
				if jsonErr := json.Unmarshal(data, &parsed); jsonErr == nil && strings.TrimSpace(parsed.MasterKey) != "" {
					rawMaster = strings.TrimSpace(parsed.MasterKey)
				}
			}
		}
		if rawMaster == "" {
			buf := make([]byte, 32)
			if _, err := rand.Read(buf); err != nil {
				panic(fmt.Errorf("crypto/rand failed while generating ephemeral dev vault key: %w", err))
			}
			rawMaster = hex.EncodeToString(buf)
		}

		// Classical KEK (HKDF-SHA256) preserved for enc:v1 backward compatibility
		reader := hkdf.New(sha256.New, []byte(rawMaster), []byte("softcode-envelope-kek-v1"), []byte("aes-256-gcm"))
		kek := make([]byte, 32)
		if _, err := io.ReadFull(reader, kek); err == nil {
			cachedMasterKEK = kek
		}

		// Deterministic NIST FIPS 203 ML-KEM-1024 seed matching Node.js crypto_vault.js
		pqReader := hkdf.New(sha3.New512, []byte(rawMaster), []byte("softcode-mlkem1024-seed-v1"), []byte("ml-kem-1024"))
		pqSeed := make([]byte, mlkem.SeedSize)
		if _, err := io.ReadFull(pqReader, pqSeed); err == nil {
			if dk, dkErr := mlkem.NewDecapsulationKey1024(pqSeed); dkErr == nil {
				cachedMLKEMDK = dk
			}
		}
	})
	return cachedMasterKEK, cachedMLKEMDK
}

func loadVaultMasterKEK() []byte {
	kek, _ := loadVaultMasterKeys()
	return kek
}

func derivePQHybridKEK(masterKEK []byte, pqSharedSecret []byte, tid string) ([]byte, bool) {
	combined := make([]byte, 0, len(masterKEK)+len(pqSharedSecret))
	combined = append(combined, masterKEK...)
	combined = append(combined, pqSharedSecret...)
	reader := hkdf.New(sha3.New512, combined, []byte("softcode-pq-hybrid-kek-v2"), []byte(tid))
	out := make([]byte, 32)
	if _, err := io.ReadFull(reader, out); err != nil {
		return nil, false
	}
	return out, true
}

func deriveCascadingKeysV2(baseKey []byte) ([]byte, []byte, bool) {
	if len(baseKey) != 32 {
		return nil, nil, false
	}
	aesReader := hkdf.New(sha3.New512, baseKey, []byte("softcode-cipher-layer-v2"), []byte("aes-256-gcm"))
	aesKey := make([]byte, 32)
	if _, err := io.ReadFull(aesReader, aesKey); err != nil {
		return nil, nil, false
	}
	chachaReader := hkdf.New(sha3.New512, baseKey, []byte("softcode-cipher-layer-v2"), []byte("chacha20-poly1305"))
	chachaKey := make([]byte, 32)
	if _, err := io.ReadFull(chachaReader, chachaKey); err != nil {
		return nil, nil, false
	}
	return aesKey, chachaKey, true
}

func vaultDigestSHA3(data []byte) string {
	h := sha3.New512()
	_, _ = h.Write(data)
	return hex.EncodeToString(h.Sum(nil))
}

func vaultDigestBLAKE2b(data []byte) string {
	h, err := blake2b.New512(nil)
	if err != nil {
		return vaultDigestSHA3(data)
	}
	_, _ = h.Write(data)
	return hex.EncodeToString(h.Sum(nil))
}

func aesGCMWrap(key []byte, plaintext []byte, aad string) (string, bool) {
	if len(key) != 32 {
		return "", false
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", false
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", false
	}
	iv := make([]byte, 12)
	if _, err := rand.Read(iv); err != nil {
		return "", false
	}
	sealed := gcm.Seal(nil, iv, plaintext, []byte(aad))
	if len(sealed) < 16 {
		return "", false
	}
	tagStart := len(sealed) - 16
	ciphertext := sealed[:tagStart]
	tag := sealed[tagStart:]
	return vaultCipherPrefixV1 +
		base64.RawURLEncoding.EncodeToString(iv) + ":" +
		base64.RawURLEncoding.EncodeToString(tag) + ":" +
		base64.RawURLEncoding.EncodeToString(ciphertext), true
}

func aesGCMUnwrap(key []byte, encoded string, aad string) ([]byte, bool) {
	if len(key) != 32 || !strings.HasPrefix(encoded, vaultCipherPrefixV1) {
		return nil, false
	}
	raw := strings.TrimPrefix(encoded, vaultCipherPrefixV1)
	parts := strings.Split(raw, ":")
	if len(parts) != 3 || parts[0] == "" || parts[1] == "" || parts[2] == "" {
		return nil, false
	}
	iv, err1 := base64.RawURLEncoding.DecodeString(parts[0])
	tag, err2 := base64.RawURLEncoding.DecodeString(parts[1])
	ciphertext, err3 := base64.RawURLEncoding.DecodeString(parts[2])
	if err1 != nil || err2 != nil || err3 != nil {
		return nil, false
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, false
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, false
	}
	if len(iv) != gcm.NonceSize() || len(tag) != gcm.Overhead() {
		return nil, false
	}
	combined := make([]byte, 0, len(ciphertext)+len(tag))
	combined = append(combined, ciphertext...)
	combined = append(combined, tag...)
	plain, err := gcm.Open(nil, iv, combined, []byte(aad))
	if err != nil {
		return nil, false
	}
	return plain, true
}

func cascadingV2Wrap(baseKey []byte, plaintext []byte, aad string) (string, bool) {
	aesKey, chachaKey, ok := deriveCascadingKeysV2(baseKey)
	if !ok {
		return "", false
	}

	// Layer 1: AES-256-GCM
	block, err := aes.NewCipher(aesKey)
	if err != nil {
		return "", false
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", false
	}
	iv1 := make([]byte, 12)
	if _, err := rand.Read(iv1); err != nil {
		return "", false
	}
	sealed1 := gcm.Seal(nil, iv1, plaintext, []byte(aad))
	if len(sealed1) < 16 {
		return "", false
	}
	ct1 := sealed1[:len(sealed1)-16]
	tag1 := sealed1[len(sealed1)-16:]

	// Inner envelope: iv1(12) || tag1(16) || ct1
	innerEnvelope := make([]byte, 0, 12+16+len(ct1))
	innerEnvelope = append(innerEnvelope, iv1...)
	innerEnvelope = append(innerEnvelope, tag1...)
	innerEnvelope = append(innerEnvelope, ct1...)

	// Layer 2: ChaCha20-Poly1305
	aead, err := chacha20poly1305.New(chachaKey)
	if err != nil {
		return "", false
	}
	iv2 := make([]byte, chacha20poly1305.NonceSize)
	if _, err := rand.Read(iv2); err != nil {
		return "", false
	}
	sealed2 := aead.Seal(nil, iv2, innerEnvelope, []byte(aad+":v2"))
	if len(sealed2) < 16 {
		return "", false
	}
	ct2 := sealed2[:len(sealed2)-16]
	tag2 := sealed2[len(sealed2)-16:]

	return vaultCipherPrefixV2 +
		base64.RawURLEncoding.EncodeToString(iv2) + ":" +
		base64.RawURLEncoding.EncodeToString(tag2) + ":" +
		base64.RawURLEncoding.EncodeToString(ct2), true
}

func cascadingV2Unwrap(baseKey []byte, encoded string, aad string) ([]byte, bool) {
	if !strings.HasPrefix(encoded, vaultCipherPrefixV2) {
		return nil, false
	}
	aesKey, chachaKey, ok := deriveCascadingKeysV2(baseKey)
	if !ok {
		return nil, false
	}
	raw := strings.TrimPrefix(encoded, vaultCipherPrefixV2)
	parts := strings.Split(raw, ":")
	if len(parts) != 3 || parts[0] == "" || parts[1] == "" || parts[2] == "" {
		return nil, false
	}
	iv2, err1 := base64.RawURLEncoding.DecodeString(parts[0])
	tag2, err2 := base64.RawURLEncoding.DecodeString(parts[1])
	ct2, err3 := base64.RawURLEncoding.DecodeString(parts[2])
	if err1 != nil || err2 != nil || err3 != nil || len(iv2) != chacha20poly1305.NonceSize || len(tag2) != 16 {
		return nil, false
	}

	// Reverse Layer 2: ChaCha20-Poly1305
	aead, err := chacha20poly1305.New(chachaKey)
	if err != nil {
		return nil, false
	}
	combined2 := make([]byte, 0, len(ct2)+len(tag2))
	combined2 = append(combined2, ct2...)
	combined2 = append(combined2, tag2...)
	innerEnvelope, err := aead.Open(nil, iv2, combined2, []byte(aad+":v2"))
	if err != nil || len(innerEnvelope) < 28 {
		return nil, false
	}

	iv1 := innerEnvelope[:12]
	tag1 := innerEnvelope[12:28]
	ct1 := innerEnvelope[28:]

	// Reverse Layer 1: AES-256-GCM
	block, err := aes.NewCipher(aesKey)
	if err != nil {
		return nil, false
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, false
	}
	combined1 := make([]byte, 0, len(ct1)+len(tag1))
	combined1 = append(combined1, ct1...)
	combined1 = append(combined1, tag1...)
	plain, err := gcm.Open(nil, iv1, combined1, []byte(aad))
	if err != nil {
		return nil, false
	}
	return plain, true
}

func isVaultCiphertext(value string) bool {
	return strings.HasPrefix(value, vaultCipherPrefixV2) || strings.HasPrefix(value, vaultCipherPrefixV1)
}

func ensureVaultSchema(db *sql.DB) {
	if db == nil {
		return
	}
	_, _ = db.Exec(`
		CREATE TABLE IF NOT EXISTS tenant_crypto_keys (
			tenant_id TEXT PRIMARY KEY,
			wrapped_dek TEXT,
			wrapped_dek_vip TEXT,
			pq_kem_ciphertext TEXT,
			crypto_suite TEXT DEFAULT 'PQ_L5_HYBRID',
			vip_salt TEXT,
			argon2_params TEXT,
			encryption_mode TEXT DEFAULT 'SERVER_MANAGED_ENVELOPE',
			key_version INTEGER DEFAULT 1,
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
		);
	`)
	_, _ = db.Exec(`ALTER TABLE tenant_crypto_keys ADD COLUMN pq_kem_ciphertext TEXT;`)
	_, _ = db.Exec(`ALTER TABLE tenant_crypto_keys ADD COLUMN crypto_suite TEXT DEFAULT 'PQ_L5_HYBRID';`)
}

func ensureTenantDEK(db *sql.DB, tenantID string) ([]byte, string) {
	tid := strings.TrimSpace(tenantID)
	if tid == "" {
		tid = "tenant-root-platform"
	}

	vaultDekCacheMu.RLock()
	cached, exists := vaultDekCacheMap[tid]
	vaultDekCacheMu.RUnlock()
	if exists && len(cached) == 32 {
		return cached, "SERVER_MANAGED_ENVELOPE"
	}

	kek, mlkemDK := loadVaultMasterKeys()
	if db != nil {
		ensureVaultSchema(db)
		var wrapped sql.NullString
		var pqCtB64 sql.NullString
		var mode sql.NullString
		err := db.QueryRow(`SELECT wrapped_dek, pq_kem_ciphertext, encryption_mode FROM tenant_crypto_keys WHERE tenant_id = ? LIMIT 1`, tid).Scan(&wrapped, &pqCtB64, &mode)
		if err == nil {
			m := strings.TrimSpace(mode.String)
			if m == "SHREDDED" || m == "VIP_ZERO_KNOWLEDGE" {
				return nil, m
			}
			if wrapped.Valid && wrapped.String != "" {
				var dek []byte
				var ok bool
				if pqCtB64.Valid && strings.TrimSpace(pqCtB64.String) != "" && strings.HasPrefix(wrapped.String, vaultCipherPrefixV2) && mlkemDK != nil {
					if ctBytes, decErr := base64.RawURLEncoding.DecodeString(strings.TrimSpace(pqCtB64.String)); decErr == nil {
						if pqSS, decapErr := mlkemDK.Decapsulate(ctBytes); decapErr == nil {
							if hybridKEK, hOk := derivePQHybridKEK(kek, pqSS, tid); hOk {
								dek, ok = cascadingV2Unwrap(hybridKEK, wrapped.String, tid)
							}
						}
					}
				} else if strings.HasPrefix(wrapped.String, vaultCipherPrefixV2) {
					dek, ok = cascadingV2Unwrap(kek, wrapped.String, tid)
				} else {
					dek, ok = aesGCMUnwrap(kek, wrapped.String, tid)
				}
				if ok && len(dek) == 32 {
					vaultDekCacheMu.Lock()
					vaultDekCacheMap[tid] = dek
					vaultDekCacheMu.Unlock()
					return dek, m
				}
			}
		}
	}

	fresh := make([]byte, 32)
	if _, err := rand.Read(fresh); err != nil {
		return nil, "ERROR"
	}
	if db != nil {
		if mlkemDK != nil {
			pqSS, pqCT := mlkemDK.EncapsulationKey().Encapsulate()
			if hybridKEK, hOk := derivePQHybridKEK(kek, pqSS, tid); hOk {
				if wrapped, ok := cascadingV2Wrap(hybridKEK, fresh, tid); ok {
					pqCtEncoded := base64.RawURLEncoding.EncodeToString(pqCT)
					_, _ = db.Exec(`
						INSERT OR IGNORE INTO tenant_crypto_keys (tenant_id, wrapped_dek, pq_kem_ciphertext, crypto_suite, encryption_mode, key_version)
						VALUES (?, ?, ?, 'PQ_L5_HYBRID', 'SERVER_MANAGED_ENVELOPE', 2)
					`, tid, wrapped, pqCtEncoded)
				}
			}
		} else if wrapped, ok := aesGCMWrap(kek, fresh, tid); ok {
			_, _ = db.Exec(`
				INSERT OR IGNORE INTO tenant_crypto_keys (tenant_id, wrapped_dek, encryption_mode, key_version)
				VALUES (?, ?, 'SERVER_MANAGED_ENVELOPE', 1)
			`, tid, wrapped)
		}
	}
	vaultDekCacheMu.Lock()
	vaultDekCacheMap[tid] = fresh
	vaultDekCacheMu.Unlock()
	return fresh, "SERVER_MANAGED_ENVELOPE"
}

// vaultEncryptField encrypts non-empty strings using per-tenant Cascading AES-256-GCM + ChaCha20-Poly1305 (enc:v2:) matching Node crypto_vault.js.
func vaultEncryptField(db *sql.DB, tenantID string, plaintext string) string {
	if plaintext == "" || isVaultCiphertext(plaintext) {
		return plaintext
	}
	tid := strings.TrimSpace(tenantID)
	if tid == "" {
		tid = "tenant-root-platform"
	}
	dek, _ := ensureTenantDEK(db, tid)
	if len(dek) != 32 {
		return plaintext
	}
	if enc, ok := cascadingV2Wrap(dek, []byte(plaintext), tid); ok {
		return enc
	}
	return plaintext
}

// vaultDecryptField decrypts enc:v2: (Cascading AES-256-GCM + ChaCha20-Poly1305) and legacy enc:v1: payloads, passing plaintext through unchanged.
func vaultDecryptField(db *sql.DB, tenantID string, stored string) string {
	if stored == "" || !isVaultCiphertext(stored) {
		return stored
	}
	tid := strings.TrimSpace(tenantID)
	if tid == "" {
		tid = "tenant-root-platform"
	}
	dek, _ := ensureTenantDEK(db, tid)
	if len(dek) != 32 {
		return "[LOCKED_VIP_VAULT]"
	}
	if strings.HasPrefix(stored, vaultCipherPrefixV2) {
		plain, ok := cascadingV2Unwrap(dek, stored, tid)
		if !ok {
			return "[ENCRYPTED_PROTECTED]"
		}
		return string(plain)
	}
	plain, ok := aesGCMUnwrap(dek, stored, tid)
	if !ok {
		return "[ENCRYPTED_PROTECTED]"
	}
	return string(plain)
}
