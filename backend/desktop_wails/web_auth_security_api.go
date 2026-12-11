package main

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/sha512"
	"crypto/x509"
	"database/sql"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	authSecChallengeTTL      = 5 * time.Minute
	authSecRegisterChallenge = 15 * time.Minute
)

var (
	authSecBotSecretOnce sync.Once
	authSecBotSecret     []byte

	authSecStateMu         sync.Mutex
	authSecRateWindow      = make(map[string][]time.Time)
	authSecSurgeHits       []time.Time
	authSecPasskeyChalMap  = make(map[string]authSecPasskeyChallenge)
)

type authSecPasskeyChallenge struct {
	Challenge string
	Purpose   string
	ExpiresAt time.Time
}

var authSecSuperAdminAliases = map[string]bool{
	"pervaizahmedabbasi786@gmail.com":  true,
	"superadmin@softcodesolution.local": true,
	"admin@softcodesolution.com":        true,
	"admin":                             true,
	"superadmin":                        true,
}

func registerAuthSecurityHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/auth/challenge", handleAuthChallengeGo)
	mux.HandleFunc("/api/auth/record-intruder-snapshot", handleAuthRecordIntruderSnapshotGo)
	mux.HandleFunc("/api/auth/security/intruders", handleAuthSecurityIntrudersGo)
	mux.HandleFunc("/api/auth/security/unlock", handleAuthSecurityUnlockGo)
	mux.HandleFunc("/api/auth/security/lock", handleAuthSecurityLockGo)
	mux.HandleFunc("/api/auth/security/reset-password", handleAuthSecurityResetPasswordGo)
	mux.HandleFunc("/api/auth/vault/status", handleAuthVaultStatusGo)
	mux.HandleFunc("/api/auth/vault/public-keys", handleAuthVaultPublicKeysGo)
	mux.HandleFunc("/api/auth/vault/vip-enable", handleAuthVaultVipEnableGo)
	mux.HandleFunc("/api/auth/vault/vip-unlock", handleAuthVaultVipUnlockGo)
	mux.HandleFunc("/api/auth/vault/vip-lock", handleAuthVaultVipLockGo)
	mux.HandleFunc("/api/auth/vault/crypto-shred", handleAuthVaultCryptoShredGo)
	mux.HandleFunc("/api/auth/passkey/register-options", handleAuthPasskeyRegisterOptionsGo)
	mux.HandleFunc("/api/auth/passkey/list", handleAuthPasskeyListGo)
	mux.HandleFunc("/api/auth/passkey/enroll", handleAuthPasskeyEnrollGo)
	mux.HandleFunc("/api/auth/passkey/remove", handleAuthPasskeyRemoveGo)
	mux.HandleFunc("/api/auth/passkey/login-options", handleAuthPasskeyLoginOptionsGo)
	mux.HandleFunc("/api/auth/passkey/login-verify", handleAuthPasskeyLoginVerifyGo)
	mux.HandleFunc("/api/auth/passkey/", handleAuthPasskeyByIDGo)
}

func loadAuthSecBotSecretGo() []byte {
	authSecBotSecretOnce.Do(func() {
		raw := strings.TrimSpace(os.Getenv("SCS_BOT_SECRET"))
		if raw != "" {
			authSecBotSecret = []byte(raw)
			return
		}
		buf := make([]byte, 32)
		if _, err := rand.Read(buf); err == nil {
			authSecBotSecret = []byte(hex.EncodeToString(buf))
		} else {
			authSecBotSecret = []byte("softcode-runtime-bot-secret-fallback")
		}
	})
	return authSecBotSecret
}

func signAuthSecChallengeGo(payload string) string {
	mac := hmac.New(sha256.New, loadAuthSecBotSecretGo())
	_, _ = mac.Write([]byte(payload))
	return hex.EncodeToString(mac.Sum(nil))
}

func checkAuthSecRateLimitGo(bucket string, ip string, maxPerMin int) bool {
	now := time.Now().UTC()
	cutoff := now.Add(-60 * time.Second)
	key := bucket + ":" + ip

	authSecStateMu.Lock()
	defer authSecStateMu.Unlock()

	prev := authSecRateWindow[key]
	kept := make([]time.Time, 0, len(prev)+1)
	for _, ts := range prev {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= maxPerMin {
		authSecRateWindow[key] = kept
		return false
	}
	kept = append(kept, now)
	if len(authSecRateWindow) > 20000 {
		for k, list := range authSecRateWindow {
			if len(list) == 0 || !list[len(list)-1].After(cutoff) {
				delete(authSecRateWindow, k)
			}
		}
	}
	authSecRateWindow[key] = kept
	return true
}

func getAdaptiveAuthSecStateGo() (int, string, int) {
	now := time.Now().UTC()
	cutoff := now.Add(-60 * time.Second)
	const threshold = 40

	authSecStateMu.Lock()
	kept := make([]time.Time, 0, len(authSecSurgeHits))
	for _, ts := range authSecSurgeHits {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	authSecSurgeHits = kept
	hits := len(kept)
	authSecStateMu.Unlock()

	if strings.EqualFold(strings.TrimSpace(os.Getenv("SCS_FORCE_EXTREME_POW")), "true") || hits >= threshold*3 {
		return 4, "extreme", hits
	}
	if hits >= threshold {
		return 3, "surge", hits
	}
	return 2, "normal", hits
}

func sanitizeAuthSecInputGo(val string) string {
	s := strings.ReplaceAll(val, "\x00", "")
	s = strings.ReplaceAll(s, "<", "")
	s = strings.ReplaceAll(s, ">", "")
	return strings.TrimSpace(s)
}

func normalizeAuthSecBase64URLGo(s string) string {
	t := strings.TrimSpace(s)
	t = strings.ReplaceAll(t, "+", "-")
	t = strings.ReplaceAll(t, "/", "_")
	t = strings.TrimRight(t, "=")
	return t
}

func decodeAuthSecBase64FlexibleGo(s string) ([]byte, error) {
	norm := normalizeAuthSecBase64URLGo(s)
	if norm == "" {
		return nil, errors.New("empty base64")
	}
	if b, err := base64.RawURLEncoding.DecodeString(norm); err == nil {
		return b, nil
	}
	if b, err := base64.URLEncoding.DecodeString(strings.TrimSpace(s)); err == nil {
		return b, nil
	}
	return base64.StdEncoding.DecodeString(strings.TrimSpace(s))
}

func normalizeAuthSecOriginGo(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	u, err := url.Parse(trimmed)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return ""
	}
	return strings.ToLower(u.Scheme) + "://" + strings.ToLower(u.Host)
}

func ensureAuthSecuritySchemaGo(ctx context.Context, db *sql.DB) {
	if db == nil {
		return
	}
	_ = ensureSQLiteRegisterSchema(ctx, db)
	_ = ensureAuthSchemaAndSeed(ctx, db)

	tsType := "DATETIME DEFAULT CURRENT_TIMESTAMP"
	if isPostgresDriverConfigured() {
		tsType = "TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP"
	}

	_, _ = db.ExecContext(ctx, fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS local_intruder_logs (
			id TEXT PRIMARY KEY,
			email TEXT,
			email_blind_idx TEXT,
			ip_address TEXT,
			user_agent TEXT,
			browser TEXT,
			os TEXT,
			device_type TEXT,
			city TEXT,
			country TEXT,
			attempts_count INTEGER DEFAULT 0,
			tenant_id TEXT,
			company_name TEXT,
			owner_name TEXT,
			business_type TEXT,
			owner_phone TEXT,
			camera_snapshot_base64 TEXT,
			status TEXT DEFAULT 'LOCKED',
			created_at %s,
			updated_at %s
		);
	`, tsType, tsType))
	_, _ = db.ExecContext(ctx, `CREATE INDEX IF NOT EXISTS idx_intruder_email_blind ON local_intruder_logs(email_blind_idx);`)

	_, _ = db.ExecContext(ctx, fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS auth_passkeys (
			id TEXT PRIMARY KEY,
			credential_id TEXT UNIQUE NOT NULL,
			tenant_id TEXT NOT NULL,
			user_id TEXT NOT NULL,
			email TEXT NOT NULL,
			email_blind_idx TEXT,
			public_key_spki TEXT,
			device_label TEXT,
			role TEXT DEFAULT 'client_admin',
			portal_type TEXT DEFAULT 'platform',
			is_synced INTEGER DEFAULT 0,
			created_at %s,
			last_used_at TEXT
		);
	`, tsType))
	_, _ = db.ExecContext(ctx, `CREATE INDEX IF NOT EXISTS idx_auth_passkeys_cred ON auth_passkeys(credential_id);`)
	_, _ = db.ExecContext(ctx, `CREATE INDEX IF NOT EXISTS idx_auth_passkeys_email ON auth_passkeys(email_blind_idx);`)
	_, _ = db.ExecContext(ctx, `CREATE INDEX IF NOT EXISTS idx_auth_passkeys_user ON auth_passkeys(user_id);`)

	_, _ = db.ExecContext(ctx, `ALTER TABLE local_tenants ADD COLUMN email_blind_idx TEXT;`)
	_, _ = db.ExecContext(ctx, `ALTER TABLE local_tenants ADD COLUMN status TEXT DEFAULT 'ACTIVE';`)
	_, _ = db.ExecContext(ctx, `ALTER TABLE auth_users ADD COLUMN email_blind_idx TEXT;`)
}

// 1. GET /api/auth/challenge
func handleAuthChallengeGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Pragma", "no-cache")

	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ip := clientIPFromRequest(r)
	diff, modeStr, _ := getAdaptiveAuthSecStateGo()
	maxPerMin := 120
	if modeStr == "extreme" {
		maxPerMin = 45
	}
	if !checkAuthSecRateLimitGo("challenge", ip, maxPerMin) {
		w.Header().Set("Retry-After", "10")
		writeAPIJSON(w, http.StatusTooManyRequests, map[string]interface{}{
			"ok":      false,
			"code":    "RATE_LIMIT",
			"message": "Too many challenge requests. Please wait a moment.",
		})
		return
	}

	nonce := randomHexToken(16)
	tsMs := time.Now().UTC().UnixMilli()
	modeParam := strings.TrimSpace(r.URL.Query().Get("mode"))
	if modeParam == "register_puzzle" {
		puzzleDiff := diff
		if puzzleDiff < 3 {
			puzzleDiff = 3
		}
		targetOffset := int64(18)
		if n, err := rand.Int(rand.Reader, big.NewInt(65)); err == nil {
			targetOffset += n.Int64()
		}
		payload := fmt.Sprintf("%s.%d.%d.rp.%d", nonce, tsMs, puzzleDiff, targetOffset)
		sig := signAuthSecChallengeGo(payload)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":             true,
			"challengeToken": payload + "." + sig,
			"challengeSeed":  payload,
			"difficulty":     puzzleDiff,
			"adaptiveMode":   modeStr,
			"puzzle": map[string]interface{}{
				"type":      "slider_align",
				"targetPos": targetOffset,
				"tolerance": 5,
			},
			"expiresInMs": int64(authSecChallengeTTL / time.Millisecond),
		})
		return
	}

	payload := fmt.Sprintf("%s.%d.%d", nonce, tsMs, diff)
	sig := signAuthSecChallengeGo(payload)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"challengeToken": payload + "." + sig,
		"challengeSeed":  payload,
		"difficulty":     diff,
		"adaptiveMode":   modeStr,
		"expiresInMs":    int64(authSecChallengeTTL / time.Millisecond),
	})
}

// 2. POST /api/auth/record-intruder-snapshot
func handleAuthRecordIntruderSnapshotGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	var b struct {
		Email    string `json:"email"`
		Snapshot string `json:"snapshot"`
		Browser  string `json:"browser"`
		OS       string `json:"os"`
		Device   string `json:"device"`
		City     string `json:"city"`
		Country  string `json:"country"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20)).Decode(&b)
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database connection failed")
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)

	emailLower := strings.ToLower(strings.TrimSpace(b.Email))
	if emailLower != "" {
		blindIdx := vaultBlindIndex(emailLower, "email")
		const rootTid = "tenant-root-platform"
		pg := isPostgresDriverConfigured()

		var existingID sql.NullString
		errCheck := db.QueryRowContext(ctx, rebindHybridSQL(`
			SELECT id FROM local_intruder_logs
			WHERE email_blind_idx = ? OR LOWER(email) = ?
			ORDER BY created_at DESC LIMIT 1
		`, pg), blindIdx, emailLower).Scan(&existingID)

		if errCheck == nil && existingID.Valid && strings.TrimSpace(existingID.String) != "" {
			encSnap := ""
			if strings.TrimSpace(b.Snapshot) != "" {
				encSnap = vaultEncryptField(db, rootTid, b.Snapshot)
			}
			_, _ = db.ExecContext(ctx, rebindHybridSQL(`
				UPDATE local_intruder_logs
				SET camera_snapshot_base64 = ?, updated_at = CURRENT_TIMESTAMP
				WHERE id = ?
			`, pg), encSnap, existingID.String)
		} else {
			logID := fmt.Sprintf("intruder-%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(3))
			encSnap := ""
			if strings.TrimSpace(b.Snapshot) != "" {
				encSnap = vaultEncryptField(db, rootTid, b.Snapshot)
			}
			_, _ = db.ExecContext(ctx, rebindHybridSQL(`
				INSERT INTO local_intruder_logs (
					id, email, email_blind_idx, ip_address, user_agent, browser, os, device_type,
					city, country, attempts_count, tenant_id, company_name,
					owner_name, business_type, owner_phone, camera_snapshot_base64, status
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5, ?, 'Target Business', ?, 'Business', ?, ?, 'LOCKED')
			`, pg),
				logID,
				vaultEncryptField(db, rootTid, emailLower),
				blindIdx,
				vaultEncryptField(db, rootTid, firstNonEmpty(clientIPFromRequest(r), "127.0.0.1")),
				safeUserAgent(r),
				firstNonEmpty(sanitizeAuthSecInputGo(b.Browser), "Mobile Chrome"),
				firstNonEmpty(sanitizeAuthSecInputGo(b.OS), "Android/Windows"),
				firstNonEmpty(sanitizeAuthSecInputGo(b.Device), "Mobile Device"),
				firstNonEmpty(sanitizeAuthSecInputGo(b.City), "Karachi"),
				firstNonEmpty(sanitizeAuthSecInputGo(b.Country), "Pakistan"),
				fmt.Sprintf("tenant-%d", time.Now().UTC().UnixMilli()),
				vaultEncryptField(db, rootTid, "Business Owner"),
				vaultEncryptField(db, rootTid, "-"),
				encSnap,
			)
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": "Intruder camera snapshot encrypted & recorded in SuperAdmin Security Vault",
	})
}

// 3. GET /api/auth/security/intruders
func handleAuthSecurityIntrudersGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)

	const rootTid = "tenant-root-platform"
	intruders := make([]map[string]interface{}, 0)
	totalLocked := 0

	rows, err := db.QueryContext(ctx, `
		SELECT id, email, email_blind_idx, ip_address, user_agent, browser, os, device_type,
		       city, country, attempts_count, tenant_id, company_name, owner_name,
		       business_type, owner_phone, camera_snapshot_base64, status, created_at
		FROM local_intruder_logs
		ORDER BY created_at DESC
	`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var id, email, blindIdx, ipAddr, ua, browser, osName, devType, city, country sql.NullString
			var attempts sql.NullInt64
			var tid, comp, ownerName, bizType, ownerPhone, snap, status, createdAt sql.NullString
			if scanErr := rows.Scan(
				&id, &email, &blindIdx, &ipAddr, &ua, &browser, &osName, &devType,
				&city, &country, &attempts, &tid, &comp, &ownerName,
				&bizType, &ownerPhone, &snap, &status, &createdAt,
			); scanErr != nil {
				continue
			}
			st := firstNonEmpty(strings.TrimSpace(nullStrVal(status)), "LOCKED")
			if strings.EqualFold(st, "LOCKED") {
				totalLocked++
			}
			intruders = append(intruders, map[string]interface{}{
				"id":                     nullStrVal(id),
				"email":                  vaultDecryptField(db, rootTid, nullStrVal(email)),
				"email_blind_idx":        nullStrVal(blindIdx),
				"ip_address":             vaultDecryptField(db, rootTid, nullStrVal(ipAddr)),
				"user_agent":             nullStrVal(ua),
				"browser":                nullStrVal(browser),
				"os":                     nullStrVal(osName),
				"device_type":            nullStrVal(devType),
				"city":                   nullStrVal(city),
				"country":                nullStrVal(country),
				"attempts_count":         nullIntVal(attempts, 0),
				"tenant_id":              nullStrVal(tid),
				"company_name":           nullStrVal(comp),
				"owner_name":             vaultDecryptField(db, rootTid, nullStrVal(ownerName)),
				"business_type":          nullStrVal(bizType),
				"owner_phone":            vaultDecryptField(db, rootTid, nullStrVal(ownerPhone)),
				"camera_snapshot_base64": vaultDecryptField(db, rootTid, nullStrVal(snap)),
				"status":                 st,
				"created_at":             nullStrVal(createdAt),
			})
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":          true,
		"intruders":   intruders,
		"totalLocked": totalLocked,
	})
}

// 4. POST /api/auth/security/unlock
func handleAuthSecurityUnlockGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)

	var b struct {
		Email string `json:"email"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}
	emailLower := strings.ToLower(strings.TrimSpace(b.Email))
	if emailLower == "" {
		writeAPIError(w, http.StatusBadRequest, "EMAIL_REQUIRED", "Email is required")
		return
	}
	blindIdx := vaultBlindIndex(emailLower, "email")
	pg := isPostgresDriverConfigured()

	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE local_tenants SET status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), blindIdx, emailLower)
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE auth_users SET status = 'active', failed_login_count = 0, locked_until = NULL, updated_at = CURRENT_TIMESTAMP
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), blindIdx, emailLower)
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE local_intruder_logs SET status = 'UNLOCKED', updated_at = CURRENT_TIMESTAMP
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), blindIdx, emailLower)

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": fmt.Sprintf("Account %s unlocked successfully! Access restored.", emailLower),
	})
}

// 5. POST /api/auth/security/lock
func handleAuthSecurityLockGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)

	var b struct {
		Email string `json:"email"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}
	emailLower := strings.ToLower(strings.TrimSpace(b.Email))
	if emailLower == "" {
		writeAPIError(w, http.StatusBadRequest, "EMAIL_REQUIRED", "Email is required")
		return
	}
	blindIdx := vaultBlindIndex(emailLower, "email")
	pg := isPostgresDriverConfigured()

	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE local_tenants SET status = 'LOCKED_FAILED_ATTEMPTS', updated_at = CURRENT_TIMESTAMP
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), blindIdx, emailLower)
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE auth_users SET status = 'suspended', locked_until = ?, updated_at = CURRENT_TIMESTAMP
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), time.Now().UTC().Add(365*24*time.Hour).Format(time.RFC3339), blindIdx, emailLower)

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": fmt.Sprintf("Account %s manually locked by SuperAdmin.", emailLower),
	})
}

// 6. POST /api/auth/security/reset-password
func handleAuthSecurityResetPasswordGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)

	var b struct {
		Email       string `json:"email"`
		NewPassword string `json:"newPassword"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}
	emailLower := strings.ToLower(strings.TrimSpace(b.Email))
	if emailLower == "" {
		writeAPIError(w, http.StatusBadRequest, "EMAIL_REQUIRED", "Email is required")
		return
	}

	passToSet := strings.TrimSpace(b.NewPassword)
	if passToSet == "" {
		digits := int64(1000)
		if n, err := rand.Int(rand.Reader, big.NewInt(9000)); err == nil {
			digits += n.Int64()
		}
		passToSet = fmt.Sprintf("Pervaiz%d!", digits)
	}

	newHash, err := makePasswordHash(passToSet)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "HASH_ERROR", "Unable to hash reset password")
		return
	}

	blindIdx := vaultBlindIndex(emailLower, "email")
	pg := isPostgresDriverConfigured()

	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE local_tenants SET password_hash = ?, status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), newHash, blindIdx, emailLower)
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE auth_users SET password_hash = ?, status = 'active', failed_login_count = 0, locked_until = NULL, updated_at = CURRENT_TIMESTAMP
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), newHash, blindIdx, emailLower)
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE local_intruder_logs SET status = 'UNLOCKED', updated_at = CURRENT_TIMESTAMP
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), blindIdx, emailLower)

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":           true,
		"message":      fmt.Sprintf("Password reset successfully for %s. Account unlocked.", emailLower),
		"tempPassword": passToSet,
	})
}

// 7. GET /api/auth/vault/status
func handleAuthVaultStatusGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	writeAPIJSON(w, http.StatusOK, vaultGetSummaryGo(ctx, db))
}

// 8. GET /api/auth/vault/public-keys
func handleAuthVaultPublicKeysGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}
	writeAPIJSON(w, http.StatusOK, vaultGetPublicKeysGo())
}

// 9. POST /api/auth/vault/vip-enable
func handleAuthVaultVipEnableGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	var b struct {
		TenantID      string `json:"tenantId"`
		VipPassphrase string `json:"vipPassphrase"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}
	userTid := strings.TrimSpace(nullStrVal(user.TenantID))
	targetTid := strings.TrimSpace(firstNonEmpty(b.TenantID, userTid))
	if targetTid == "" || len(b.VipPassphrase) < 8 {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{
			"ok":      false,
			"message": "tenantId and vipPassphrase (min 8 chars) are required.",
		})
		return
	}
	if !strings.EqualFold(user.Role, "super_admin") && targetTid != userTid {
		writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{
			"ok":      false,
			"code":    "TENANT_FORBIDDEN",
			"message": "Cannot configure vault keys for another tenant.",
		})
		return
	}

	res, err := vaultEnableVIPZeroKnowledgeGo(ctx, db, targetTid, b.VipPassphrase)
	if err != nil {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": err.Error()})
		return
	}
	writeAPIJSON(w, http.StatusOK, res)
}

// 10. POST /api/auth/vault/vip-unlock
func handleAuthVaultVipUnlockGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	var b struct {
		TenantID      string `json:"tenantId"`
		VipPassphrase string `json:"vipPassphrase"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}
	userTid := strings.TrimSpace(nullStrVal(user.TenantID))
	targetTid := strings.TrimSpace(firstNonEmpty(b.TenantID, userTid))
	if !strings.EqualFold(user.Role, "super_admin") && targetTid != userTid {
		writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{
			"ok":      false,
			"code":    "TENANT_FORBIDDEN",
			"message": "Cannot unlock vault for another tenant.",
		})
		return
	}

	unlocked, err := vaultUnlockVIPTenantKeyGo(ctx, db, targetTid, b.VipPassphrase)
	if err != nil {
		writeAPIJSON(w, http.StatusInternalServerError, map[string]interface{}{"ok": false, "message": err.Error()})
		return
	}
	if !unlocked {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"message": "Invalid VIP Zero-Knowledge passphrase.",
		})
		return
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": "VIP Zero-Knowledge vault session unlocked for 15 minutes.",
	})
}

// 11. POST /api/auth/vault/vip-lock
func handleAuthVaultVipLockGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	var b struct {
		TenantID string `json:"tenantId"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}
	userTid := strings.TrimSpace(nullStrVal(user.TenantID))
	targetTid := strings.TrimSpace(firstNonEmpty(b.TenantID, userTid))
	if !strings.EqualFold(user.Role, "super_admin") && targetTid != userTid {
		writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{
			"ok":      false,
			"code":    "TENANT_FORBIDDEN",
			"message": "Cannot lock vault for another tenant.",
		})
		return
	}
	vaultLockVIPSessionGo(targetTid)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": "VIP Zero-Knowledge vault session locked.",
	})
}

// 12. POST /api/auth/vault/crypto-shred
func handleAuthVaultCryptoShredGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	var b struct {
		TenantID string `json:"tenantId"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}
	targetTid := strings.TrimSpace(b.TenantID)
	if targetTid == "" {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": "tenantId required."})
		return
	}
	vaultCryptoShredTenantGo(ctx, db, targetTid)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": fmt.Sprintf("Tenant %s DEK crypto-shredded. Stored encrypted data is now permanently unreadable.", targetTid),
	})
}

// =========================================================================
// RFC 8949 CBOR + WebAuthn Attestation & Assertion Helpers (Pure Go)
// =========================================================================

func decodeCborValueAuthSecGo(buf []byte, offset int) (interface{}, int, error) {
	if offset >= len(buf) {
		return nil, offset, errors.New("CBOR unexpected end of buffer")
	}
	initial := buf[offset]
	major := initial >> 5
	ai := initial & 0x1f
	pos := offset + 1

	readLen := func() (uint64, bool, error) {
		if ai < 24 {
			return uint64(ai), false, nil
		}
		switch ai {
		case 24:
			if pos+1 > len(buf) {
				return 0, false, errors.New("CBOR truncated uint8")
			}
			v := uint64(buf[pos])
			pos++
			return v, false, nil
		case 25:
			if pos+2 > len(buf) {
				return 0, false, errors.New("CBOR truncated uint16")
			}
			v := uint64(binary.BigEndian.Uint16(buf[pos : pos+2]))
			pos += 2
			return v, false, nil
		case 26:
			if pos+4 > len(buf) {
				return 0, false, errors.New("CBOR truncated uint32")
			}
			v := uint64(binary.BigEndian.Uint32(buf[pos : pos+4]))
			pos += 4
			return v, false, nil
		case 27:
			if pos+8 > len(buf) {
				return 0, false, errors.New("CBOR truncated uint64")
			}
			v := binary.BigEndian.Uint64(buf[pos : pos+8])
			pos += 8
			return v, false, nil
		case 31:
			return 0, true, nil
		default:
			return 0, false, fmt.Errorf("unsupported CBOR additional info %d", ai)
		}
	}

	switch major {
	case 0:
		v, _, err := readLen()
		return int64(v), pos, err
	case 1:
		v, _, err := readLen()
		return -1 - int64(v), pos, err
	case 2:
		l, indef, err := readLen()
		if err != nil {
			return nil, pos, err
		}
		if indef {
			var out []byte
			for pos < len(buf) && buf[pos] != 0xff {
				item, nextPos, decErr := decodeCborValueAuthSecGo(buf, pos)
				if decErr != nil {
					return nil, pos, decErr
				}
				if b, ok := item.([]byte); ok {
					out = append(out, b...)
				}
				pos = nextPos
			}
			if pos >= len(buf) || buf[pos] != 0xff {
				return nil, pos, errors.New("unterminated CBOR byte string")
			}
			return out, pos + 1, nil
		}
		n := int(l)
		if l > uint64(len(buf)-pos) {
			return nil, pos, errors.New("CBOR bytes exceed buffer")
		}
		out := make([]byte, n)
		copy(out, buf[pos:pos+n])
		return out, pos + n, nil
	case 3:
		l, indef, err := readLen()
		if err != nil {
			return nil, pos, err
		}
		if indef {
			var sb strings.Builder
			for pos < len(buf) && buf[pos] != 0xff {
				item, nextPos, decErr := decodeCborValueAuthSecGo(buf, pos)
				if decErr != nil {
					return nil, pos, decErr
				}
				if s, ok := item.(string); ok {
					sb.WriteString(s)
				}
				pos = nextPos
			}
			if pos >= len(buf) || buf[pos] != 0xff {
				return nil, pos, errors.New("unterminated CBOR text string")
			}
			return sb.String(), pos + 1, nil
		}
		n := int(l)
		if l > uint64(len(buf)-pos) {
			return nil, pos, errors.New("CBOR text exceed buffer")
		}
		return string(buf[pos : pos+n]), pos + n, nil
	case 4:
		l, indef, err := readLen()
		if err != nil {
			return nil, pos, err
		}
		var arr []interface{}
		if indef {
			for pos < len(buf) && buf[pos] != 0xff {
				item, nextPos, decErr := decodeCborValueAuthSecGo(buf, pos)
				if decErr != nil {
					return nil, pos, decErr
				}
				arr = append(arr, item)
				pos = nextPos
			}
			if pos >= len(buf) || buf[pos] != 0xff {
				return nil, pos, errors.New("unterminated CBOR array")
			}
			return arr, pos + 1, nil
		}
		for i := uint64(0); i < l; i++ {
			item, nextPos, decErr := decodeCborValueAuthSecGo(buf, pos)
			if decErr != nil {
				return nil, pos, decErr
			}
			arr = append(arr, item)
			pos = nextPos
		}
		return arr, pos, nil
	case 5:
		l, indef, err := readLen()
		if err != nil {
			return nil, pos, err
		}
		m := make(map[interface{}]interface{})
		if indef {
			for pos < len(buf) && buf[pos] != 0xff {
				k, kPos, kErr := decodeCborValueAuthSecGo(buf, pos)
				if kErr != nil {
					return nil, pos, kErr
				}
				v, vPos, vErr := decodeCborValueAuthSecGo(buf, kPos)
				if vErr != nil {
					return nil, pos, vErr
				}
				m[k] = v
				pos = vPos
			}
			if pos >= len(buf) || buf[pos] != 0xff {
				return nil, pos, errors.New("unterminated CBOR map")
			}
			return m, pos + 1, nil
		}
		for i := uint64(0); i < l; i++ {
			k, kPos, kErr := decodeCborValueAuthSecGo(buf, pos)
			if kErr != nil {
				return nil, pos, kErr
			}
			v, vPos, vErr := decodeCborValueAuthSecGo(buf, kPos)
			if vErr != nil {
				return nil, pos, vErr
			}
			m[k] = v
			pos = vPos
		}
		return m, pos, nil
	case 6:
		if _, _, err := readLen(); err != nil {
			return nil, pos, err
		}
		return decodeCborValueAuthSecGo(buf, pos)
	case 7:
		switch ai {
		case 20:
			return false, pos, nil
		case 21:
			return true, pos, nil
		case 22, 23:
			return nil, pos, nil
		case 25:
			return 0, pos + 2, nil
		case 26:
			return 0, pos + 4, nil
		case 27:
			return 0, pos + 8, nil
		default:
			return nil, pos, nil
		}
	}
	return nil, pos, fmt.Errorf("unsupported CBOR major type %d", major)
}

func coseKeyToSpkiBase64URLAuthSecGo(coseMap map[interface{}]interface{}) string {
	if coseMap == nil {
		return ""
	}
	kty, ok := coseMap[int64(1)].(int64)
	if !ok {
		return ""
	}
	var pubKey interface{}
	switch kty {
	case 2: // EC2
		crvCode, _ := coseMap[int64(-1)].(int64)
		x, xOk := coseMap[int64(-2)].([]byte)
		y, yOk := coseMap[int64(-3)].([]byte)
		if !xOk || !yOk {
			return ""
		}
		var curve elliptic.Curve
		switch crvCode {
		case 1:
			curve = elliptic.P256()
		case 2:
			curve = elliptic.P384()
		case 3:
			curve = elliptic.P521()
		default:
			return ""
		}
		pubKey = &ecdsa.PublicKey{
			Curve: curve,
			X:     new(big.Int).SetBytes(x),
			Y:     new(big.Int).SetBytes(y),
		}
	case 3: // RSA
		n, nOk := coseMap[int64(-1)].([]byte)
		e, eOk := coseMap[int64(-2)].([]byte)
		if !nOk || !eOk {
			return ""
		}
		eVal := int(new(big.Int).SetBytes(e).Int64())
		if eVal <= 0 {
			return ""
		}
		pubKey = &rsa.PublicKey{
			N: new(big.Int).SetBytes(n),
			E: eVal,
		}
	case 1: // OKP (Ed25519)
		crvCode, _ := coseMap[int64(-1)].(int64)
		x, xOk := coseMap[int64(-2)].([]byte)
		if crvCode != 6 || !xOk || len(x) != ed25519.PublicKeySize {
			return ""
		}
		pubKey = ed25519.PublicKey(x)
	default:
		return ""
	}
	spkiDer, err := x509.MarshalPKIXPublicKey(pubKey)
	if err != nil {
		return ""
	}
	return base64.RawURLEncoding.EncodeToString(spkiDer)
}

func resolveValidPasskeySpkiGo(rawPublicKeySpki string, attestationObjectB64u string, expectedCredID string) (bool, string, string, string) {
	if strings.TrimSpace(attestationObjectB64u) != "" {
		if attBuf, err := decodeAuthSecBase64FlexibleGo(attestationObjectB64u); err == nil && len(attBuf) > 0 {
			if decodedVal, _, cErr := decodeCborValueAuthSecGo(attBuf, 0); cErr == nil {
				if attMap, ok := decodedVal.(map[interface{}]interface{}); ok {
					if authData, aOk := attMap["authData"].([]byte); aOk && len(authData) >= 55 {
						flags := authData[32]
						if (flags&0x01) != 0 && (flags&0x40) != 0 {
							credIDLen := int(binary.BigEndian.Uint16(authData[53:55]))
							credEnd := 55 + credIDLen
							if credEnd < len(authData) {
								credID := base64.RawURLEncoding.EncodeToString(authData[55:credEnd])
								if coseRaw, _, kErr := decodeCborValueAuthSecGo(authData, credEnd); kErr == nil {
									if coseMap, mOk := coseRaw.(map[interface{}]interface{}); mOk {
										spki := coseKeyToSpkiBase64URLAuthSecGo(coseMap)
										if spki != "" {
											normExpected := normalizeAuthSecBase64URLGo(expectedCredID)
											if normExpected != "" && credID != "" && normExpected != credID {
												return false, "", "", "Passkey credential ID mismatch with attestation object."
											}
											return true, spki, credID, ""
										}
									}
								}
							}
						}
					}
				}
			}
		}
	}

	normSpki := normalizeAuthSecBase64URLGo(rawPublicKeySpki)
	if len(normSpki) > 4096 {
		normSpki = normSpki[:4096]
	}
	if normSpki != "" {
		if spkiDer, err := decodeAuthSecBase64FlexibleGo(normSpki); err == nil {
			if pub, pErr := x509.ParsePKIXPublicKey(spkiDer); pErr == nil {
				if canonicalDer, mErr := x509.MarshalPKIXPublicKey(pub); mErr == nil {
					return true, base64.RawURLEncoding.EncodeToString(canonicalDer), normalizeAuthSecBase64URLGo(expectedCredID), ""
				}
			}
		}
	}
	return false, "", "", "Passkey public key missing or unsupported format."
}

func verifyWebAuthnAssertionSignatureGo(spkiStr string, signedPayload []byte, sigBuf []byte) bool {
	spkiDer, err := decodeAuthSecBase64FlexibleGo(spkiStr)
	if err != nil {
		return false
	}
	pub, err := x509.ParsePKIXPublicKey(spkiDer)
	if err != nil {
		return false
	}
	switch k := pub.(type) {
	case ed25519.PublicKey:
		return ed25519.Verify(k, signedPayload, sigBuf)
	case *ecdsa.PublicKey:
		var digest []byte
		switch k.Curve.Params().BitSize {
		case 384:
			sum := sha512.Sum384(signedPayload)
			digest = sum[:]
		case 521:
			sum := sha512.Sum512(signedPayload)
			digest = sum[:]
		default:
			sum := sha256.Sum256(signedPayload)
			digest = sum[:]
		}
		return ecdsa.VerifyASN1(k, digest, sigBuf)
	case *rsa.PublicKey:
		sum := sha256.Sum256(signedPayload)
		if rsa.VerifyPKCS1v15(k, crypto.SHA256, sum[:], sigBuf) == nil {
			return true
		}
		return rsa.VerifyPSS(k, crypto.SHA256, sum[:], sigBuf, nil) == nil
	default:
		return false
	}
}

func issuePasskeyChallengeGo(purpose string) (string, string) {
	raw := make([]byte, 32)
	_, _ = rand.Read(raw)
	challenge := base64.RawURLEncoding.EncodeToString(raw)
	tokenID := randomHexToken(16)
	ttl := authSecChallengeTTL
	if purpose == "register" {
		ttl = authSecRegisterChallenge
	}

	now := time.Now().UTC()
	authSecStateMu.Lock()
	if len(authSecPasskeyChalMap) > 5000 {
		for k, v := range authSecPasskeyChalMap {
			if v.ExpiresAt.Before(now) {
				delete(authSecPasskeyChalMap, k)
			}
		}
	}
	authSecPasskeyChalMap[tokenID] = authSecPasskeyChallenge{
		Challenge: challenge,
		Purpose:   purpose,
		ExpiresAt: now.Add(ttl),
	}
	authSecStateMu.Unlock()
	return challenge, tokenID
}

func consumePasskeyChallengeGo(tokenID string, expectedPurpose string, clientDataJSONB64 string, reqOrigin string) (bool, string, string) {
	tid := strings.TrimSpace(tokenID)
	authSecStateMu.Lock()
	entry, exists := authSecPasskeyChalMap[tid]
	if exists {
		delete(authSecPasskeyChalMap, tid)
	}
	authSecStateMu.Unlock()

	if !exists || entry.ExpiresAt.Before(time.Now().UTC()) || entry.Purpose != expectedPurpose {
		return false, "", "Passkey challenge expired or invalid. Please try again."
	}

	parsedOrigin := ""
	if strings.TrimSpace(clientDataJSONB64) != "" {
		rawClient, err := decodeAuthSecBase64FlexibleGo(clientDataJSONB64)
		if err != nil {
			return false, "", "Invalid passkey client data."
		}
		var cd struct {
			Type      string `json:"type"`
			Challenge string `json:"challenge"`
			Origin    string `json:"origin"`
		}
		if err := json.Unmarshal(rawClient, &cd); err != nil {
			return false, "", "Invalid passkey client data."
		}
		expectedType := "webauthn.get"
		if expectedPurpose == "register" {
			expectedType = "webauthn.create"
		}
		if cd.Type != expectedType || normalizeAuthSecBase64URLGo(cd.Challenge) != entry.Challenge {
			return false, "", "Passkey cryptographic challenge mismatch."
		}
		parsedOrigin = normalizeAuthSecOriginGo(cd.Origin)
		expectedOrigin := normalizeAuthSecOriginGo(reqOrigin)
		if expectedOrigin != "" && parsedOrigin != "" && parsedOrigin != expectedOrigin {
			return false, "", "Passkey origin mismatch rejected."
		}
	}
	return true, parsedOrigin, ""
}

func resolvePasskeyTargetScopeGo(user authUser, rawEmail string, rawTenantID string) (bool, string, string, string) {
	userEmail := strings.ToLower(strings.TrimSpace(user.Email))
	userRole := strings.ToLower(strings.TrimSpace(user.Role))
	userTid := strings.TrimSpace(firstNonEmpty(nullStrVal(user.TenantID), "tenant-root-platform"))

	cleanTargetEmail := strings.ToLower(strings.TrimSpace(firstNonEmpty(sanitizeAuthSecInputGo(rawEmail), userEmail)))
	isAdmin := userRole == "super_admin" || userRole == "client_admin" || userRole == "owner" || userRole == "principal"
	targetTid := userTid
	if isAdmin && strings.TrimSpace(rawTenantID) != "" {
		targetTid = sanitizeAuthSecInputGo(rawTenantID)
	}
	if userRole != "super_admin" && targetTid != userTid {
		return false, "", "", "Tenant boundary violation blocked."
	}
	if !isAdmin && cleanTargetEmail != userEmail {
		return false, "", "", "You can only manage Passkeys for your own account."
	}
	return true, firstNonEmpty(cleanTargetEmail, userEmail), firstNonEmpty(targetTid, "tenant-root-platform"), ""
}

func resolvePasskeyLookupEmailsGo(emailLower string, includeAllSuperAdmin bool) []string {
	clean := strings.ToLower(strings.TrimSpace(emailLower))
	if includeAllSuperAdmin || authSecSuperAdminAliases[clean] {
		out := make([]string, 0, len(authSecSuperAdminAliases)+1)
		seen := make(map[string]bool)
		for k := range authSecSuperAdminAliases {
			seen[k] = true
			out = append(out, k)
		}
		if clean != "" && !seen[clean] {
			out = append(out, clean)
		}
		return out
	}
	if clean == "" {
		return nil
	}
	return []string{clean}
}

// 13. POST /api/auth/passkey/register-options
func handleAuthPasskeyRegisterOptionsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	var b struct {
		Email       string `json:"email"`
		FullName    string `json:"fullName"`
		FullNameSnk string `json:"full_name"`
		TenantID    string `json:"tenantId"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()

	var sessionUser *authUser
	var db *sql.DB
	if openedDB, err := openRegisterDB(ctx); err == nil {
		db = openedDB
		defer db.Close()
		ensureAuthSecuritySchemaGo(ctx, db)
		if u, uErr := userFromRequestSession(ctx, db, r); uErr == nil {
			sessionUser = &u
		}
	}

	sessionEmail := ""
	if sessionUser != nil {
		sessionEmail = sessionUser.Email
	}
	cleanEmail := strings.ToLower(sanitizeAuthSecInputGo(firstNonEmpty(b.Email, sessionEmail)))
	if cleanEmail == "" {
		cleanEmail = fmt.Sprintf("user-%d@softcodesolution.local", time.Now().UTC().UnixMilli())
	}
	cleanName := firstNonEmpty(sanitizeAuthSecInputGo(firstNonEmpty(b.FullName, b.FullNameSnk)), cleanEmail)
	challenge, challengeToken := issuePasskeyChallengeGo("register")
	uidHash := sha256.Sum256([]byte(cleanEmail))
	rpUserID := base64.RawURLEncoding.EncodeToString(uidHash[:16])

	excludeCreds := make([]map[string]interface{}, 0)
	seenCreds := make(map[string]bool)

	if sessionUser != nil && db != nil {
		allowed, scopeEmail, scopeTid, _ := resolvePasskeyTargetScopeGo(*sessionUser, cleanEmail, b.TenantID)
		if allowed {
			isSuperScope := strings.EqualFold(sessionUser.Role, "super_admin") || authSecSuperAdminAliases[scopeEmail]
			emails := resolvePasskeyLookupEmailsGo(scopeEmail, isSuperScope)
			pg := isPostgresDriverConfigured()
			for _, em := range emails {
				bIdx := vaultBlindIndex(em, "email")
				if bIdx == "" {
					continue
				}
				queryStr := `SELECT credential_id, public_key_spki FROM auth_passkeys WHERE email_blind_idx = ? AND tenant_id = ?`
				if isSuperScope {
					queryStr = `SELECT credential_id, public_key_spki FROM auth_passkeys WHERE (email_blind_idx = ? OR role = 'super_admin') AND (tenant_id = ? OR tenant_id = 'tenant-root-platform')`
				}
				if rows, qErr := db.QueryContext(ctx, rebindHybridSQL(queryStr, pg), bIdx, scopeTid); qErr == nil {
					for rows.Next() {
						var cid, spki sql.NullString
						if rows.Scan(&cid, &spki) == nil {
							normID := normalizeAuthSecBase64URLGo(nullStrVal(cid))
							if normID != "" && strings.TrimSpace(nullStrVal(spki)) != "" && !seenCreds[normID] {
								seenCreds[normID] = true
								excludeCreds = append(excludeCreds, map[string]interface{}{
									"type": "public-key",
									"id":   normID,
								})
							}
						}
					}
					_ = rows.Close()
				}
			}
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"challenge":      challenge,
		"challengeToken": challengeToken,
		"rp":             map[string]interface{}{"name": "SoftCodeSolution"},
		"user": map[string]interface{}{
			"id":          rpUserID,
			"name":        cleanEmail,
			"displayName": cleanName,
		},
		"authenticatorSelection": map[string]interface{}{
			"authenticatorAttachment": "platform",
			"residentKey":             "required",
			"requireResidentKey":      true,
			"userVerification":        "required",
		},
		"pubKeyCredParams": []map[string]interface{}{
			{"type": "public-key", "alg": -7},
			{"type": "public-key", "alg": -257},
			{"type": "public-key", "alg": -8},
		},
		"excludeCredentials": excludeCreds,
	})
}

// 14. GET /api/auth/passkey/list
func handleAuthPasskeyListGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)

	allowed, scopeEmail, scopeTid, msg := resolvePasskeyTargetScopeGo(user, r.URL.Query().Get("email"), r.URL.Query().Get("tenantId"))
	if !allowed {
		writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{"ok": false, "code": "FORBIDDEN", "message": msg})
		return
	}

	isSuperScope := strings.EqualFold(user.Role, "super_admin") || authSecSuperAdminAliases[scopeEmail]
	emails := resolvePasskeyLookupEmailsGo(scopeEmail, isSuperScope)
	pg := isPostgresDriverConfigured()

	passkeys := make([]map[string]interface{}, 0)
	seen := make(map[string]bool)

	for _, em := range emails {
		bIdx := vaultBlindIndex(em, "email")
		if bIdx == "" {
			continue
		}
		queryStr := `
			SELECT id, credential_id, public_key_spki, device_label, role, portal_type, is_synced, created_at, last_used_at
			FROM auth_passkeys
			WHERE email_blind_idx = ? AND tenant_id = ?
			ORDER BY created_at DESC
		`
		if isSuperScope {
			queryStr = `
				SELECT id, credential_id, public_key_spki, device_label, role, portal_type, is_synced, created_at, last_used_at
				FROM auth_passkeys
				WHERE (email_blind_idx = ? OR role = 'super_admin')
				  AND (tenant_id = ? OR tenant_id = 'tenant-root-platform')
				ORDER BY created_at DESC
			`
		}
		rows, err := db.QueryContext(ctx, rebindHybridSQL(queryStr, pg), bIdx, scopeTid)
		if err != nil {
			continue
		}
		for rows.Next() {
			var id, credID, spki, devLabel, role, portalType, createdAt, lastUsed sql.NullString
			var synced sql.NullInt64
			if rows.Scan(&id, &credID, &spki, &devLabel, &role, &portalType, &synced, &createdAt, &lastUsed) != nil {
				continue
			}
			cid := nullStrVal(credID)
			dedupeKey := firstNonEmpty(cid, nullStrVal(id))
			if seen[dedupeKey] {
				continue
			}
			seen[dedupeKey] = true
			passkeys = append(passkeys, map[string]interface{}{
				"id":           nullStrVal(id),
				"credentialId": cid,
				"deviceLabel":  firstNonEmpty(nullStrVal(devLabel), "Device Passkey"),
				"role":         firstNonEmpty(nullStrVal(role), "client_admin"),
				"portalType":   firstNonEmpty(nullStrVal(portalType), "platform"),
				"hasPublicKey": len(strings.TrimSpace(nullStrVal(spki))) > 10,
				"isSynced":     nullIntVal(synced, 0) == 1,
				"createdAt":    nullStrVal(createdAt),
				"lastUsedAt":   nullStrVal(lastUsed),
			})
		}
		_ = rows.Close()
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":       true,
		"email":    scopeEmail,
		"tenantId": scopeTid,
		"passkeys": passkeys,
	})
}

// 15. POST /api/auth/passkey/enroll
func handleAuthPasskeyEnrollGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)

	var b struct {
		Email             string `json:"email"`
		TenantID          string `json:"tenantId"`
		ChallengeToken    string `json:"challengeToken"`
		ClientDataJSON    string `json:"clientDataJSON"`
		CredentialID      string `json:"credentialId"`
		PublicKeySpki     string `json:"publicKeySpki"`
		AttestationObject string `json:"attestationObject"`
		UserID            string `json:"userId"`
		Role              string `json:"role"`
		PortalType        string `json:"portalType"`
		PortalTypeSnk     string `json:"portal_type"`
		DeviceLabel       string `json:"deviceLabel"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&b); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	allowed, scopeEmail, scopeTid, scopeMsg := resolvePasskeyTargetScopeGo(user, b.Email, b.TenantID)
	if !allowed {
		writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{"ok": false, "code": "FORBIDDEN", "message": scopeMsg})
		return
	}

	chalOk, _, chalErr := consumePasskeyChallengeGo(b.ChallengeToken, "register", b.ClientDataJSON, r.Header.Get("Origin"))
	if !chalOk {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_CHALLENGE_INVALID",
			"message": chalErr,
		})
		return
	}

	credID := normalizeAuthSecBase64URLGo(sanitizeAuthSecInputGo(b.CredentialID))
	if credID == "" {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_INVALID",
			"message": "Credential ID missing from authenticator.",
		})
		return
	}

	spkiOk, spkiBase64, extractedCredID, spkiErr := resolveValidPasskeySpkiGo(b.PublicKeySpki, b.AttestationObject, credID)
	if !spkiOk || spkiBase64 == "" {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_KEY_INVALID",
			"message": firstNonEmpty(spkiErr, "Authenticator did not provide a valid public key. Please try again."),
		})
		return
	}
	if extractedCredID != "" {
		credID = extractedCredID
	}

	nowIso := time.Now().UTC().Format(time.RFC3339)
	targetUserID := firstNonEmpty(sanitizeAuthSecInputGo(b.UserID), user.ID, "usr-"+randomHexToken(4))
	targetRole := firstNonEmpty(sanitizeAuthSecInputGo(b.Role), user.Role, "client_admin")
	defaultPortal := "platform"
	if strings.EqualFold(targetRole, "super_admin") {
		defaultPortal = "superadmin"
	}
	targetPortal := firstNonEmpty(sanitizeAuthSecInputGo(firstNonEmpty(b.PortalType, b.PortalTypeSnk)), defaultPortal)
	deviceLabel := firstNonEmpty(sanitizeAuthSecInputGo(b.DeviceLabel), "Device Passkey")
	emailBlindIdx := vaultBlindIndex(scopeEmail, "email")
	ensureTenantDEK(db, scopeTid)
	encEmail := vaultEncryptField(db, scopeTid, scopeEmail)
	pg := isPostgresDriverConfigured()

	pkID := fmt.Sprintf("pk-%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(4))
	var existingID, existingTid, existingBlind sql.NullString
	errExist := db.QueryRowContext(ctx, rebindHybridSQL(`
		SELECT id, tenant_id, email_blind_idx FROM auth_passkeys WHERE credential_id = ? LIMIT 1
	`, pg), credID).Scan(&existingID, &existingTid, &existingBlind)

	if errExist == nil && existingID.Valid {
		if nullStrVal(existingBlind) != emailBlindIdx || nullStrVal(existingTid) != scopeTid {
			writeAPIJSON(w, http.StatusConflict, map[string]interface{}{
				"ok":      false,
				"code":    "PASSKEY_CREDENTIAL_IN_USE",
				"message": "This Passkey credential is already linked to another account.",
			})
			return
		}
		pkID = existingID.String
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			UPDATE auth_passkeys
			SET public_key_spki = ?, device_label = ?, user_id = ?, role = ?, portal_type = ?, is_synced = 0
			WHERE id = ?
		`, pg), spkiBase64, deviceLabel, targetUserID, targetRole, targetPortal, pkID)
	} else {
		_, err = db.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO auth_passkeys (id, credential_id, tenant_id, user_id, email, email_blind_idx, public_key_spki, device_label, role, portal_type, is_synced, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
		`, pg), pkID, credID, scopeTid, targetUserID, encEmail, emailBlindIdx, spkiBase64, deviceLabel, targetRole, targetPortal, nowIso)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "PASSKEY_SAVE_FAILED", "Failed to enroll Passkey.")
			return
		}
	}

	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE local_tenants SET enable_passkey = 1, biometric_hash = COALESCE(biometric_hash, ?)
		WHERE email_blind_idx = ? OR LOWER(email) = ?
	`, pg), credID, emailBlindIdx, scopeEmail)

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": "Passkey saved securely in database and ready for WebAuthn verification.",
		"passkey": map[string]interface{}{
			"id":           pkID,
			"credentialId": credID,
			"deviceLabel":  deviceLabel,
			"role":         targetRole,
			"portalType":   targetPortal,
			"hasPublicKey": true,
			"isSynced":     false,
			"createdAt":    nowIso,
		},
	})
}

func deleteAuthPasskeyCoreGo(w http.ResponseWriter, r *http.Request, pathID string) {
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)

	pkID := sanitizeAuthSecInputGo(pathID)
	if pkID == "" && r.Body != nil {
		var b struct {
			ID string `json:"id"`
		}
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
		pkID = sanitizeAuthSecInputGo(b.ID)
	}
	if pkID == "" {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": "Passkey id is required."})
		return
	}

	pg := isPostgresDriverConfigured()
	var existingTid, existingBlind sql.NullString
	err := db.QueryRowContext(ctx, rebindHybridSQL(`
		SELECT tenant_id, email_blind_idx FROM auth_passkeys WHERE id = ? LIMIT 1
	`, pg), pkID).Scan(&existingTid, &existingBlind)

	if err == sql.ErrNoRows {
		if !strings.EqualFold(user.Role, "super_admin") {
			writeAPIJSON(w, http.StatusNotFound, map[string]interface{}{"ok": false, "message": "Passkey not found."})
			return
		}
	} else if err == nil {
		userRole := strings.ToLower(strings.TrimSpace(user.Role))
		userTid := strings.TrimSpace(nullStrVal(user.TenantID))
		isAdminScope := userRole == "super_admin" || ((userRole == "client_admin" || userRole == "owner" || userRole == "principal") && nullStrVal(existingTid) == userTid)
		isSelf := nullStrVal(existingBlind) != "" && nullStrVal(existingBlind) == vaultBlindIndex(user.Email, "email")
		if !isAdminScope && !isSelf {
			writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{"ok": false, "message": "Permission denied removing this Passkey."})
			return
		}
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`DELETE FROM auth_passkeys WHERE id = ?`, pg), pkID)
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": "Passkey removed from device registry.",
	})
}

// 16. POST /api/auth/passkey/remove
func handleAuthPasskeyRemoveGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}
	deleteAuthPasskeyCoreGo(w, r, "")
}

// 17. DELETE /api/auth/passkey/{id}
func handleAuthPasskeyByIDGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodDelete {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only DELETE is allowed")
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/auth/passkey/")
	id = strings.Trim(id, "/")
	if id == "" || strings.Contains(id, "/") {
		writeAPIError(w, http.StatusNotFound, "not_found", "Passkey endpoint not found")
		return
	}
	deleteAuthPasskeyCoreGo(w, r, id)
}

// 18. POST /api/auth/passkey/login-options
func handleAuthPasskeyLoginOptionsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	var b struct {
		Email string `json:"email"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}

	cleanEmail := strings.ToLower(sanitizeAuthSecInputGo(b.Email))
	challenge, challengeToken := issuePasskeyChallengeGo("login")
	allowCreds := make([]map[string]interface{}, 0)
	seen := make(map[string]bool)

	if cleanEmail != "" {
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		if db, err := openRegisterDB(ctx); err == nil {
			defer db.Close()
			ensureAuthSecuritySchemaGo(ctx, db)
			isSuperAlias := authSecSuperAdminAliases[cleanEmail]
			emails := resolvePasskeyLookupEmailsGo(cleanEmail, isSuperAlias)
			pg := isPostgresDriverConfigured()
			for _, em := range emails {
				bIdx := vaultBlindIndex(em, "email")
				if bIdx == "" {
					continue
				}
				queryStr := `SELECT credential_id FROM auth_passkeys WHERE (email_blind_idx = ? OR LOWER(user_id) = ?) AND public_key_spki IS NOT NULL AND public_key_spki != ''`
				var rows *sql.Rows
				var qErr error
				if isSuperAlias {
					queryStr = `SELECT credential_id FROM auth_passkeys WHERE (email_blind_idx = ? OR role = 'super_admin') AND public_key_spki IS NOT NULL AND public_key_spki != ''`
					rows, qErr = db.QueryContext(ctx, rebindHybridSQL(queryStr, pg), bIdx)
				} else {
					rows, qErr = db.QueryContext(ctx, rebindHybridSQL(queryStr, pg), bIdx, cleanEmail)
				}
				if qErr == nil {
					for rows.Next() {
						var cid sql.NullString
						if rows.Scan(&cid) == nil {
							normID := normalizeAuthSecBase64URLGo(nullStrVal(cid))
							if normID != "" && !seen[normID] {
								seen[normID] = true
								allowCreds = append(allowCreds, map[string]interface{}{
									"type": "public-key",
									"id":   normID,
								})
							}
						}
					}
					_ = rows.Close()
				}
			}
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":               true,
		"challenge":        challenge,
		"challengeToken":   challengeToken,
		"userVerification": "required",
		"allowCredentials": allowCreds,
	})
}

// 19. POST /api/auth/passkey/login-verify
func handleAuthPasskeyLoginVerifyGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	var b struct {
		ChallengeToken    string `json:"challengeToken"`
		CredentialID      string `json:"credentialId"`
		ClientDataJSON    string `json:"clientDataJSON"`
		AuthenticatorData string `json:"authenticatorData"`
		Signature         string `json:"signature"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&b); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	chalOk, parsedOrigin, chalMsg := consumePasskeyChallengeGo(b.ChallengeToken, "login", b.ClientDataJSON, r.Header.Get("Origin"))
	if !chalOk {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_CHALLENGE_INVALID",
			"message": chalMsg,
		})
		return
	}

	rawCredID := sanitizeAuthSecInputGo(b.CredentialID)
	credID := normalizeAuthSecBase64URLGo(rawCredID)
	if credID == "" {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_NOT_FOUND",
			"message": "No matching Passkey found on this server.",
		})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database connection failed")
		return
	}
	defer db.Close()
	ensureAuthSecuritySchemaGo(ctx, db)
	pg := isPostgresDriverConfigured()

	var pkID, pkTid, pkUid, pkEmail, pkBlind, pkSpki, pkRole, pkPortal sql.NullString
	err = db.QueryRowContext(ctx, rebindHybridSQL(`
		SELECT id, tenant_id, user_id, email, email_blind_idx, public_key_spki, role, portal_type
		FROM auth_passkeys
		WHERE credential_id = ? OR credential_id = ?
		LIMIT 1
	`, pg), credID, rawCredID).Scan(&pkID, &pkTid, &pkUid, &pkEmail, &pkBlind, &pkSpki, &pkRole, &pkPortal)

	if err != nil {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_NOT_FOUND",
			"message": "Passkey is not registered to any account yet. Please sign in with password or add a Passkey in Account Settings.",
		})
		return
	}

	if strings.TrimSpace(b.AuthenticatorData) == "" || strings.TrimSpace(b.ClientDataJSON) == "" || strings.TrimSpace(b.Signature) == "" {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_SIGNATURE_MISSING",
			"message": "Passkey cryptographic assertion incomplete.",
		})
		return
	}

	authDataBuf, err := decodeAuthSecBase64FlexibleGo(b.AuthenticatorData)
	if err != nil || len(authDataBuf) < 37 || (authDataBuf[32]&0x01) == 0 {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_USER_NOT_PRESENT",
			"message": "Passkey user presence check failed.",
		})
		return
	}

	if parsedOrigin != "" {
		if u, pErr := url.Parse(parsedOrigin); pErr == nil && u.Hostname() != "" {
			gotRpHash := authDataBuf[:32]
			labels := strings.Split(strings.ToLower(u.Hostname()), ".")
			rpMatched := false
			for i := 0; i < len(labels); i++ {
				candidate := strings.Join(labels[i:], ".")
				if candidate == "" {
					continue
				}
				expected := sha256.Sum256([]byte(candidate))
				if hmac.Equal(gotRpHash, expected[:]) {
					rpMatched = true
					break
				}
			}
			if !rpMatched {
				writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
					"ok":      false,
					"code":    "PASSKEY_RP_MISMATCH",
					"message": "Passkey domain verification failed.",
				})
				return
			}
		}
	}

	spkiStr := strings.TrimSpace(nullStrVal(pkSpki))
	if spkiStr == "" {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_KEY_MISSING",
			"message": "Passkey public key missing. Please remove and re-add this Passkey in Account Settings.",
		})
		return
	}

	clientDataRaw, cdErr := decodeAuthSecBase64FlexibleGo(b.ClientDataJSON)
	sigBuf, sigErr := decodeAuthSecBase64FlexibleGo(b.Signature)
	if cdErr != nil || sigErr != nil {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_SIGNATURE_INVALID",
			"message": "Passkey signature verification failed.",
		})
		return
	}
	clientDataHash := sha256.Sum256(clientDataRaw)
	signedPayload := make([]byte, 0, len(authDataBuf)+32)
	signedPayload = append(signedPayload, authDataBuf...)
	signedPayload = append(signedPayload, clientDataHash[:]...)

	if !verifyWebAuthnAssertionSignatureGo(spkiStr, signedPayload, sigBuf) {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "PASSKEY_SIGNATURE_INVALID",
			"message": "Passkey cryptographic signature verification failed.",
		})
		return
	}

	tid := firstNonEmpty(nullStrVal(pkTid), "tenant-root-platform")
	decEmail := strings.ToLower(strings.TrimSpace(vaultDecryptField(db, tid, nullStrVal(pkEmail))))
	portalType := firstNonEmpty(nullStrVal(pkPortal), "platform")
	role := firstNonEmpty(nullStrVal(pkRole), "client_admin")
	if role == "super_admin" || portalType == "superadmin" || authSecSuperAdminAliases[decEmail] {
		role = "super_admin"
		portalType = "superadmin"
		tid = "tenant-root-platform"
		decEmail = firstNonEmpty(decEmail, "pervaizahmedabbasi786@gmail.com")
	}

	var tenantStatus, tenantCompany, tenantFullName, tenantBizType, tenantCountry, tenantCountryCode sql.NullString
	if role != "super_admin" {
		_ = db.QueryRowContext(ctx, rebindHybridSQL(`
			SELECT status, company_name, full_name, business_type, country, country_code
			FROM local_tenants
			WHERE id = ? OR email_blind_idx = ?
			LIMIT 1
		`, pg), nullStrVal(pkUid), nullStrVal(pkBlind)).Scan(
			&tenantStatus, &tenantCompany, &tenantFullName, &tenantBizType, &tenantCountry, &tenantCountryCode,
		)
		stUpper := strings.ToUpper(strings.TrimSpace(nullStrVal(tenantStatus)))
		if stUpper == "LOCKED_FAILED_ATTEMPTS" || stUpper == "LOGIN_DISABLED" {
			writeAPIJSON(w, http.StatusLocked, map[string]interface{}{
				"ok":       false,
				"isLocked": true,
				"message":  "Account is locked. Please contact SuperAdmin.",
			})
			return
		}
	}

	sessionUser := authUser{
		ID:       firstNonEmpty(nullStrVal(pkUid), "user-"+randomHexToken(4)),
		TenantID: sql.NullString{String: tid, Valid: tid != ""},
		Email:    decEmail,
		Role:     role,
		Status:   "active",
	}

	// Ensure backing auth_users row exists so auth_sessions FK & userFromRequestSession validate cleanly.
	var existingAuthID string
	if db.QueryRowContext(ctx, rebindHybridSQL(`SELECT id FROM auth_users WHERE id = ? OR LOWER(email) = ? LIMIT 1`, pg), sessionUser.ID, decEmail).Scan(&existingAuthID) == nil && existingAuthID != "" {
		sessionUser.ID = existingAuthID
	} else {
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO auth_users (id, tenant_id, email, email_blind_idx, password_hash, role, status, failed_login_count)
			VALUES (?, ?, ?, ?, 'passkey-webauthn', ?, 'active', 0)
			ON CONFLICT (id) DO NOTHING
		`, pg), sessionUser.ID, tid, decEmail, vaultBlindIndex(decEmail, "email"), role)
	}

	token, expiresAt, err := createAuthSession(ctx, db, sessionUser, true, r)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "SESSION_CREATE_FAILED", "Passkey verification failed. Please sign in with password.")
		return
	}
	setAuthCookie(w, token, expiresAt)

	usedAt := time.Now().UTC().Format(time.RFC3339)
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`UPDATE auth_passkeys SET last_used_at = ? WHERE id = ?`, pg), usedAt, nullStrVal(pkID))

	redirectPath := "/dashboard"
	if role == "super_admin" {
		redirectPath = "/superadmin"
	}
	companyName := firstNonEmpty(nullStrVal(tenantCompany), "Enterprise Client")
	if role == "super_admin" {
		companyName = "SoftCode Solution"
	}

	act := computeTenantActivationStateGo(ctx, db, sessionUser)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":                     true,
		"redirect":               redirectPath,
		"portalType":             portalType,
		"token":                  token,
		"accountStatus":          act.AccountStatus,
		"hasActiveSubscription":  act.HasActiveSubscription,
		"requiresActivation":     act.RequiresActivation,
		"pendingPaymentApproval": act.PendingPaymentApproval,
		"pendingInvoice":         act.PendingInvoice,
		"planId":                 act.PlanID,
		"billingCycle":           act.BillingCycle,
		"activeSubscription":     act.ActiveSubscription,
		"user": map[string]interface{}{
			"id":                     sessionUser.ID,
			"tenant_id":              tid,
			"email":                  decEmail,
			"full_name":              vaultDecryptField(db, tid, nullStrVal(tenantFullName)),
			"company_name":           companyName,
			"business_type":          nullStrVal(tenantBizType),
			"country":                nullStrVal(tenantCountry),
			"country_code":           nullStrVal(tenantCountryCode),
			"role":                   role,
			"portal_type":            portalType,
			"status":                 act.AccountStatus,
			"hasActiveSubscription":  act.HasActiveSubscription,
			"requiresActivation":     act.RequiresActivation,
			"pendingPaymentApproval": act.PendingPaymentApproval,
			"pendingInvoice":         act.PendingInvoice,
			"planId":                 act.PlanID,
			"billingCycle":           act.BillingCycle,
			"activeSubscription":     act.ActiveSubscription,
			"authSource":             "WEBAUTHN_PASSKEY",
			"passkeyVerified":        true,
		},
	})
}
