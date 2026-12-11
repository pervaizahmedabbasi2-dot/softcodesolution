package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"time"
)

type platformLicenseRecordGo struct {
	ID                  string   `json:"id"`
	Key                 string   `json:"key"`
	ClientName          string   `json:"clientName"`
	CompanyName         string   `json:"companyName"`
	Tier                string   `json:"tier"`
	MaxDevices          int      `json:"maxDevices"`
	ActiveDevices       int      `json:"activeDevices"`
	Status              string   `json:"status"`
	IssueDate           string   `json:"issueDate"`
	ExpiryDate          string   `json:"expiryDate"`
	HardwareFingerprint string   `json:"hardwareFingerprint"`
	PqSignature         string   `json:"pqSignature,omitempty"`
	Ed25519Signature    string   `json:"ed25519Signature,omitempty"`
	SlhDsaSignature     string   `json:"slhDsaSignature,omitempty"`
	PqAlgorithm         string   `json:"pqAlgorithm,omitempty"`
	HybridAlgorithms    []string `json:"hybridAlgorithms,omitempty"`
	PqFingerprint       string   `json:"pqFingerprint,omitempty"`
	CreatedAt           string   `json:"created_at,omitempty"`
}

type canonicalLicensePayloadGo struct {
	ID                  string `json:"id"`
	Key                 string `json:"key"`
	ClientName          string `json:"clientName"`
	CompanyName         string `json:"companyName"`
	Tier                string `json:"tier"`
	MaxDevices          int    `json:"maxDevices"`
	IssueDate           string `json:"issueDate"`
	ExpiryDate          string `json:"expiryDate"`
	HardwareFingerprint string `json:"hardwareFingerprint"`
}

var defaultPlatformLicensesGo = []platformLicenseRecordGo{
	{
		ID: "lic-101", Key: "SCS-ENTP-9842-8819-4401",
		ClientName: "Apex Financial Holdings", CompanyName: "Apex Financial",
		Tier: "ENTERPRISE_UNLIMITED", MaxDevices: 50, ActiveDevices: 38,
		Status: "ACTIVE", IssueDate: "2026-01-10", ExpiryDate: "2027-01-10",
		HardwareFingerprint: "hw_99a8b1c4e2",
	},
	{
		ID: "lic-102", Key: "SCS-PROS-4712-3091-6628",
		ClientName: "Quantum Cloud Logistics", CompanyName: "Quantum Logistics",
		Tier: "PROFESSIONAL_TIER", MaxDevices: 15, ActiveDevices: 12,
		Status: "ACTIVE", IssueDate: "2026-02-01", ExpiryDate: "2027-02-01",
		HardwareFingerprint: "hw_33f7d2a1b9",
	},
	{
		ID: "lic-103", Key: "SCS-HYBR-8103-9941-1120",
		ClientName: "BioHealth Genomic Labs", CompanyName: "BioHealth Labs",
		Tier: "ENTERPRISE_DEDICATED", MaxDevices: 100, ActiveDevices: 91,
		Status: "ACTIVE", IssueDate: "2025-11-15", ExpiryDate: "2026-11-15",
		HardwareFingerprint: "hw_44b0c8d19e",
	},
	{
		ID: "lic-104", Key: "SCS-STRT-2041-5510-9082",
		ClientName: "Nordic Retail Group", CompanyName: "Nordic Retail",
		Tier: "GROWTH_TIER", MaxDevices: 10, ActiveDevices: 8,
		Status: "EXPIRING_SOON", IssueDate: "2025-10-01", ExpiryDate: "2026-10-01",
		HardwareFingerprint: "hw_77e1a3b5c6",
	},
}

func registerLicensesHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/license/public-key", handleLicensePublicKeyGo)
	mux.HandleFunc("/api/license/list", handleLicenseListGo)
	mux.HandleFunc("/api/licenses", handleLicenseListGo)
	mux.HandleFunc("/api/license/generate", handleLicenseGenerateGo)
	mux.HandleFunc("/api/license/verify", handleLicenseVerifyGo)
	mux.HandleFunc("/api/license/revoke", handleLicenseRevokeGo)
}

func ensurePlatformLicensesSchemaGo(ctx context.Context, db *sql.DB) error {
	if db == nil {
		return nil
	}
	tsCol := "DATETIME DEFAULT CURRENT_TIMESTAMP"
	if isPostgresDriverConfigured() {
		tsCol = "TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP"
	}
	_, err := db.ExecContext(ctx, fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS platform_licenses (
			id TEXT PRIMARY KEY,
			license_key TEXT UNIQUE NOT NULL,
			client_name TEXT NOT NULL,
			company_name TEXT,
			tier TEXT NOT NULL,
			max_devices INTEGER DEFAULT 25,
			active_devices INTEGER DEFAULT 0,
			status TEXT DEFAULT 'ACTIVE',
			issue_date TEXT,
			expiry_date TEXT,
			hardware_fingerprint TEXT,
			pq_signature TEXT,
			pq_algorithm TEXT DEFAULT 'Ed25519+HMAC-SHA3-512',
			pq_fingerprint TEXT,
			ed25519_signature TEXT,
			slh_dsa_signature TEXT,
			created_at %s
		)
	`, tsCol))
	if err != nil {
		return err
	}
	for _, col := range []string{
		`pq_signature TEXT`,
		`pq_algorithm TEXT DEFAULT 'Ed25519+HMAC-SHA3-512'`,
		`pq_fingerprint TEXT`,
		`ed25519_signature TEXT`,
		`slh_dsa_signature TEXT`,
	} {
		_, _ = db.ExecContext(ctx, `ALTER TABLE platform_licenses ADD COLUMN `+col)
	}
	return nil
}

func buildCanonicalLicenseBytesGo(lic *platformLicenseRecordGo) []byte {
	payload := canonicalLicensePayloadGo{
		ID:                  strings.TrimSpace(lic.ID),
		Key:                 strings.TrimSpace(lic.Key),
		ClientName:          strings.TrimSpace(lic.ClientName),
		CompanyName:         strings.TrimSpace(lic.CompanyName),
		Tier:                strings.TrimSpace(lic.Tier),
		MaxDevices:          lic.MaxDevices,
		IssueDate:           strings.TrimSpace(lic.IssueDate),
		ExpiryDate:          strings.TrimSpace(lic.ExpiryDate),
		HardwareFingerprint: strings.TrimSpace(lic.HardwareFingerprint),
	}
	b, _ := json.Marshal(payload)
	return b
}

func randomLicenseSegmentGo() string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	maxVal := big.NewInt(int64(len(chars)))
	var b strings.Builder
	for i := 0; i < 4; i++ {
		n, err := rand.Int(rand.Reader, maxVal)
		if err != nil {
			b.WriteByte(chars[i])
			continue
		}
		b.WriteByte(chars[n.Int64()])
	}
	return b.String()
}

func handleLicensePublicKeyGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	_, edPubB64, edFP, _ := loadVaultSigningKeys()
	mlkemFP := ""
	if _, dk := loadVaultMasterKeys(); dk != nil {
		ekBytes := dk.EncapsulationKey().Bytes()
		mlkemFP = vaultDigestBLAKE2b(ekBytes)
		if len(mlkemFP) > 32 {
			mlkemFP = mlkemFP[:32]
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":          true,
		"algorithm":   "Ed25519+HMAC-SHA3-512",
		"standard":    "RFC-8032 / NIST-FIPS-202",
		"fingerprint": edFP,
		"publicKey":   edPubB64,
		"fallbackHashBased": map[string]interface{}{
			"algorithm":   "HMAC-SHA3-512",
			"standard":    "NIST-FIPS-202",
			"fingerprint": mlkemFP,
		},
		"fallbackClassical": map[string]interface{}{
			"algorithm":   "Ed25519",
			"standard":    "RFC-8032",
			"fingerprint": edFP,
			"publicKey":   edPubB64,
		},
		"request_id": requestIDFrom(r),
	})
}

func handleLicenseListGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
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

	_ = ensurePlatformLicensesSchemaGo(ctx, db)

	merged := make([]platformLicenseRecordGo, 0, 16)
	seen := make(map[string]bool)

	rows, err := db.QueryContext(ctx, `
		SELECT
			id, license_key, client_name, COALESCE(company_name, ''), tier,
			COALESCE(max_devices, 25), COALESCE(active_devices, 0), COALESCE(status, 'ACTIVE'),
			COALESCE(issue_date, ''), COALESCE(expiry_date, ''), COALESCE(hardware_fingerprint, ''),
			COALESCE(pq_signature, ''), COALESCE(ed25519_signature, ''), COALESCE(slh_dsa_signature, ''),
			COALESCE(pq_algorithm, ''), COALESCE(pq_fingerprint, ''), COALESCE(CAST(created_at AS TEXT), '')
		FROM platform_licenses
		ORDER BY created_at DESC
	`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var rec platformLicenseRecordGo
			if scanErr := rows.Scan(
				&rec.ID, &rec.Key, &rec.ClientName, &rec.CompanyName, &rec.Tier,
				&rec.MaxDevices, &rec.ActiveDevices, &rec.Status,
				&rec.IssueDate, &rec.ExpiryDate, &rec.HardwareFingerprint,
				&rec.PqSignature, &rec.Ed25519Signature, &rec.SlhDsaSignature,
				&rec.PqAlgorithm, &rec.PqFingerprint, &rec.CreatedAt,
			); scanErr == nil {
				hyb := make([]string, 0, 3)
				if rec.PqSignature != "" {
					if strings.HasPrefix(rec.PqSignature, "hmac-sha3-512:") {
						hyb = append(hyb, "HMAC-SHA3-512")
					} else {
						hyb = append(hyb, "ML-DSA-87")
					}
				}
				if rec.SlhDsaSignature != "" {
					hyb = append(hyb, "SLH-DSA-SHA2-128f")
				}
				if rec.Ed25519Signature != "" {
					hyb = append(hyb, "Ed25519")
				}
				rec.HybridAlgorithms = hyb
				if rec.PqAlgorithm == "" && rec.PqSignature != "" {
					rec.PqAlgorithm = "Ed25519+HMAC-SHA3-512"
				}
				merged = append(merged, rec)
				seen[rec.ID] = true
			}
		}
	}

	for _, def := range defaultPlatformLicensesGo {
		if !seen[def.ID] {
			merged = append(merged, def)
			seen[def.ID] = true
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"licenses":   merged,
		"request_id": requestIDFrom(r),
	})
}

func handleLicenseGenerateGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	_ = ensurePlatformLicensesSchemaGo(ctx, db)

	var body struct {
		ClientName   string `json:"clientName"`
		CompanyName  string `json:"companyName"`
		Tier         string `json:"tier"`
		MaxDevices   int    `json:"maxDevices"`
		DurationDays int    `json:"durationDays"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body)
	}

	clientName := strings.TrimSpace(body.ClientName)
	companyName := strings.TrimSpace(body.CompanyName)
	if clientName == "" {
		clientName = companyName
	}
	if clientName == "" {
		clientName = "Enterprise Partner"
	}
	if companyName == "" {
		companyName = clientName
	}
	tier := strings.TrimSpace(body.Tier)
	if tier == "" {
		tier = "ENTERPRISE_UNLIMITED"
	}
	maxDevices := body.MaxDevices
	if maxDevices <= 0 {
		maxDevices = 25
	}
	durationDays := body.DurationDays
	if durationDays <= 0 {
		durationDays = 365
	}

	key := fmt.Sprintf("SCS-%s-%s-%s-%s", randomLicenseSegmentGo(), randomLicenseSegmentGo(), randomLicenseSegmentGo(), randomLicenseSegmentGo())
	now := time.Now().UTC()
	expiry := now.Add(time.Duration(durationDays) * 24 * time.Hour)

	rec := platformLicenseRecordGo{
		ID:                  fmt.Sprintf("lic-%d-%s", now.UnixMilli(), randomHexToken(2)),
		Key:                 key,
		ClientName:          clientName,
		CompanyName:         companyName,
		Tier:                tier,
		MaxDevices:          maxDevices,
		ActiveDevices:       0,
		Status:              "ACTIVE",
		IssueDate:           now.Format("2006-01-02"),
		ExpiryDate:          expiry.Format("2006-01-02"),
		HardwareFingerprint: "pending_first_binding",
		CreatedAt:           now.Format(time.RFC3339),
	}

	canonicalBytes := buildCanonicalLicenseBytesGo(&rec)
	edSig, _ := vaultSignEd25519(canonicalBytes, "softcode-license-v1")
	macSeal := vaultSignLicenseMAC(canonicalBytes, "softcode-license-v1")
	_, _, edFP, _ := loadVaultSigningKeys()

	rec.Ed25519Signature = edSig
	rec.PqSignature = macSeal
	rec.PqAlgorithm = "Ed25519+HMAC-SHA3-512"
	rec.HybridAlgorithms = []string{"Ed25519", "HMAC-SHA3-512"}
	rec.PqFingerprint = edFP

	q := rebindHybridSQL(`
		INSERT INTO platform_licenses
		(id, license_key, client_name, company_name, tier, max_devices, active_devices, status, issue_date, expiry_date, hardware_fingerprint, pq_signature, pq_algorithm, pq_fingerprint, ed25519_signature, slh_dsa_signature, created_at)
		VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
		ON CONFLICT (id) DO UPDATE SET
			license_key = EXCLUDED.license_key,
			status = EXCLUDED.status,
			pq_signature = EXCLUDED.pq_signature,
			ed25519_signature = EXCLUDED.ed25519_signature
	`, isPostgresDriverConfigured())

	if _, err := db.ExecContext(
		ctx, q,
		rec.ID, rec.Key, rec.ClientName, rec.CompanyName, rec.Tier, rec.MaxDevices,
		rec.Status, rec.IssueDate, rec.ExpiryDate, rec.HardwareFingerprint,
		rec.PqSignature, rec.PqAlgorithm, rec.PqFingerprint, rec.Ed25519Signature, rec.CreatedAt,
	); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "LICENSE_SAVE_FAILED", err.Error())
		return
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"message":    "License key created and signed with Ed25519 + HMAC-SHA3-512",
		"license":    rec,
		"request_id": requestIDFrom(r),
	})
}

func handleLicenseVerifyGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	_ = ensurePlatformLicensesSchemaGo(ctx, db)

	var body struct {
		License          *platformLicenseRecordGo `json:"license"`
		Key              string                   `json:"key"`
		ID               string                   `json:"id"`
		PqSignature      string                   `json:"pqSignature"`
		Ed25519Signature string                   `json:"ed25519Signature"`
		SlhDsaSignature  string                   `json:"slhDsaSignature"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}

	var target *platformLicenseRecordGo
	if body.License != nil {
		cp := *body.License
		target = &cp
	}
	lookupKey := strings.TrimSpace(body.Key)
	if lookupKey == "" && target != nil {
		lookupKey = strings.TrimSpace(target.Key)
	}
	lookupID := strings.TrimSpace(body.ID)
	if lookupID == "" && target != nil {
		lookupID = strings.TrimSpace(target.ID)
	}

	var dbRec *platformLicenseRecordGo
	if lookupID != "" || lookupKey != "" {
		var row *sql.Row
		if lookupID != "" {
			row = db.QueryRowContext(ctx, rebindHybridSQL(`
				SELECT id, license_key, client_name, COALESCE(company_name, ''), tier, COALESCE(max_devices, 25),
				       COALESCE(status, 'ACTIVE'), COALESCE(issue_date, ''), COALESCE(expiry_date, ''), COALESCE(hardware_fingerprint, ''),
				       COALESCE(pq_signature, ''), COALESCE(ed25519_signature, ''), COALESCE(slh_dsa_signature, '')
				FROM platform_licenses WHERE id = ? LIMIT 1
			`, isPostgresDriverConfigured()), lookupID)
		} else {
			row = db.QueryRowContext(ctx, rebindHybridSQL(`
				SELECT id, license_key, client_name, COALESCE(company_name, ''), tier, COALESCE(max_devices, 25),
				       COALESCE(status, 'ACTIVE'), COALESCE(issue_date, ''), COALESCE(expiry_date, ''), COALESCE(hardware_fingerprint, ''),
				       COALESCE(pq_signature, ''), COALESCE(ed25519_signature, ''), COALESCE(slh_dsa_signature, '')
				FROM platform_licenses WHERE license_key = ? LIMIT 1
			`, isPostgresDriverConfigured()), lookupKey)
		}
		var rec platformLicenseRecordGo
		if err := row.Scan(
			&rec.ID, &rec.Key, &rec.ClientName, &rec.CompanyName, &rec.Tier, &rec.MaxDevices,
			&rec.Status, &rec.IssueDate, &rec.ExpiryDate, &rec.HardwareFingerprint,
			&rec.PqSignature, &rec.Ed25519Signature, &rec.SlhDsaSignature,
		); err == nil {
			dbRec = &rec
		}
	}

	if target == nil && dbRec != nil {
		cp := *dbRec
		target = &cp
	}
	if target == nil {
		writeAPIJSON(w, http.StatusNotFound, map[string]interface{}{
			"ok":      false,
			"valid":   false,
			"code":    "LICENSE_NOT_FOUND",
			"message": "License record not found.",
		})
		return
	}

	edSig := strings.TrimSpace(body.Ed25519Signature)
	if edSig == "" {
		edSig = strings.TrimSpace(target.Ed25519Signature)
	}
	if edSig == "" && dbRec != nil {
		edSig = strings.TrimSpace(dbRec.Ed25519Signature)
	}

	pqSig := strings.TrimSpace(body.PqSignature)
	if pqSig == "" {
		pqSig = strings.TrimSpace(target.PqSignature)
	}
	if pqSig == "" && dbRec != nil {
		pqSig = strings.TrimSpace(dbRec.PqSignature)
	}

	canonicalBytes := buildCanonicalLicenseBytesGo(target)
	edOK := false
	macOK := false
	hasCheckable := false

	if edSig != "" {
		hasCheckable = true
		edOK = vaultVerifyEd25519(canonicalBytes, edSig, "softcode-license-v1")
	}
	if strings.HasPrefix(pqSig, "hmac-sha3-512:") {
		hasCheckable = true
		macOK = vaultVerifyLicenseMAC(canonicalBytes, pqSig, "softcode-license-v1")
	}

	signatureValid := false
	if hasCheckable {
		signatureValid = true
		if edSig != "" && !edOK {
			signatureValid = false
		}
		if strings.HasPrefix(pqSig, "hmac-sha3-512:") && !macOK {
			signatureValid = false
		}
	}

	currentStatus := strings.ToUpper(strings.TrimSpace(target.Status))
	if dbRec != nil && strings.TrimSpace(dbRec.Status) != "" {
		currentStatus = strings.ToUpper(strings.TrimSpace(dbRec.Status))
	}
	if currentStatus == "" {
		currentStatus = "ACTIVE"
	}

	isRevoked := currentStatus == "REVOKED" || currentStatus == "SUSPENDED"
	isExpired := false
	if strings.TrimSpace(target.ExpiryDate) != "" {
		if expTime, err := time.Parse("2006-01-02", strings.TrimSpace(target.ExpiryDate)); err == nil {
			expEnd := expTime.Add(23*time.Hour + 59*time.Minute + 59*time.Second)
			if expEnd.Before(time.Now().UTC()) {
				isExpired = true
			}
		}
	}

	valid := signatureValid && !isRevoked && !isExpired
	outStatus := currentStatus
	if isRevoked {
		outStatus = currentStatus
	} else if isExpired {
		outStatus = "EXPIRED"
	}

	_, _, edFP, _ := loadVaultSigningKeys()
	var edLayer interface{}
	if edSig != "" {
		edLayer = edOK
	}
	var hmacLayer interface{}
	if strings.HasPrefix(pqSig, "hmac-sha3-512:") {
		hmacLayer = macOK
	}

	hyb := make([]string, 0, 2)
	if edSig != "" {
		hyb = append(hyb, "Ed25519")
	}
	if pqSig != "" {
		if strings.HasPrefix(pqSig, "hmac-sha3-512:") {
			hyb = append(hyb, "HMAC-SHA3-512")
		} else {
			hyb = append(hyb, "ML-DSA-87")
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"valid":          valid,
		"signatureValid": signatureValid,
		"verifiedLayers": map[string]interface{}{
			"ed25519":    edLayer,
			"hmacSha3":   hmacLayer,
			"mlDsa87":    nil,
			"slhDsaSha2": nil,
		},
		"algorithm":        "Ed25519+HMAC-SHA3-512",
		"hybridAlgorithms": hyb,
		"fingerprint":      edFP,
		"status":           outStatus,
		"licenseId":        target.ID,
		"key":              target.Key,
		"request_id":       requestIDFrom(r),
	})
}

func handleLicenseRevokeGo(w http.ResponseWriter, r *http.Request) {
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

	_ = ensurePlatformLicensesSchemaGo(ctx, db)

	var body struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	id := strings.TrimSpace(body.ID)
	if id == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_ID", "License id is required")
		return
	}

	_, _ = db.ExecContext(ctx, rebindHybridSQL(`UPDATE platform_licenses SET status = 'REVOKED' WHERE id = ?`, isPostgresDriverConfigured()), id)

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"message":    fmt.Sprintf("License %s revoked", id),
		"request_id": requestIDFrom(r),
	})
}
