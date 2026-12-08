package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

func registerSchoolComplianceQRHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/qr-scanner/access", handleSchoolQRScannerAccessGo)
	mux.HandleFunc("/api/school/print-verifications", handleSchoolPrintVerificationsGo)
	mux.HandleFunc("/api/school/print-verifications/", handleSchoolPrintVerificationRevokeGo)
	mux.HandleFunc("/api/school/qr-verify", handleSchoolQRVerifyGo)
	mux.HandleFunc("/api/school/compliance-profile", handleSchoolComplianceProfileGo)
	mux.HandleFunc("/api/school/compliance-consent", handleSchoolComplianceConsentGo)
	mux.HandleFunc("/api/school/dsar-export/", handleSchoolDSARExportGo)
}

func ensureSchoolComplianceQRTablesGo(db *sql.DB) {
	if db == nil {
		return
	}
	numType := "REAL"
	tsType := "DATETIME DEFAULT CURRENT_TIMESTAMP"
	if isPostgresDriverConfigured() {
		numType = "DOUBLE PRECISION"
		tsType = "TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP"
	}
	stmts := []string{
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_qr_scanner_access (
			tenant_id VARCHAR(128) PRIMARY KEY, policy_json TEXT NOT NULL,
			updated_by VARCHAR(255) DEFAULT 'School Owner', is_synced INTEGER DEFAULT 0, updated_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_print_verifications (
			id VARCHAR(128) PRIMARY KEY, print_id VARCHAR(128) NOT NULL UNIQUE,
			tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform', branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR', doc_type VARCHAR(64) NOT NULL,
			doc_label VARCHAR(255) NOT NULL, table_id VARCHAR(128) DEFAULT '',
			subject_name VARCHAR(255) DEFAULT '', roll_or_code VARCHAR(64) DEFAULT '',
			amount_pkr %s DEFAULT 0, status_snapshot VARCHAR(64) DEFAULT 'ACTIVE',
			generated_by VARCHAR(255) DEFAULT 'School Owner', generated_by_role VARCHAR(64) DEFAULT 'owner',
			payload_json TEXT NOT NULL, payload_hash VARCHAR(128) NOT NULL, hmac_sig VARCHAR(128) NOT NULL,
			qr_token TEXT NOT NULL, status VARCHAR(32) DEFAULT 'ACTIVE',
			revoke_reason TEXT DEFAULT '', revoked_by VARCHAR(255) DEFAULT '', revoked_at VARCHAR(64) DEFAULT '',
			scan_count INTEGER DEFAULT 0, last_scanned_at VARCHAR(64) DEFAULT '', printed_at VARCHAR(64) NOT NULL,
			is_synced INTEGER DEFAULT 0, created_at %s
		)`, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_qr_scan_logs (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			print_id VARCHAR(128) DEFAULT '', scanned_code TEXT NOT NULL,
			scan_source VARCHAR(32) DEFAULT 'camera', verdict VARCHAR(64) NOT NULL,
			is_real INTEGER DEFAULT 0, reason TEXT DEFAULT '',
			scanned_by VARCHAR(255) DEFAULT 'School Owner', scanned_by_role VARCHAR(64) DEFAULT 'owner',
			created_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_compliance_profiles (
			tenant_id VARCHAR(128) PRIMARY KEY, profile_json TEXT NOT NULL, updated_at %s
		)`, tsType),
	}
	for _, stmt := range stmts {
		_, _ = db.Exec(stmt)
	}
}

func getSchoolQRSigningKeyGo() []byte {
	if env := strings.TrimSpace(os.Getenv("SCS_QR_SIGNING_SECRET")); env != "" {
		return []byte(env)
	}
	if key := strings.TrimSpace(os.Getenv("SCS_VAULT_MASTER_KEY")); key != "" {
		return []byte(key)
	}
	return []byte("softcode-school-qr-verification-key")
}

func signSchoolQRHMACGo(printID, payloadHash string) string {
	mac := hmac.New(sha256.New, getSchoolQRSigningKeyGo())
	mac.Write([]byte(printID + "|" + payloadHash))
	return strings.ToUpper(hex.EncodeToString(mac.Sum(nil)))
}

func handleSchoolQRScannerAccessGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolComplianceQRTablesGo(db)

	if r.Method == http.MethodPut {
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		b := decodeJSONBodyMapGo(r)
		raw, _ := json.Marshal(b)
		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_qr_scanner_access (tenant_id, policy_json, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (tenant_id) DO UPDATE SET policy_json = excluded.policy_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`),
			tid, string(raw), strValOrGo(r.Header.Get("X-User-Name"), "School Owner"), time.Now().UTC().Format(time.RFC3339))
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "policy": b})
		return
	}
	policy := map[string]interface{}{"ownerLockedControl": true, "antiFakeStrictMode": true}
	var raw sql.NullString
	if db.QueryRow(rebindSchoolNormSQLGo(`SELECT policy_json FROM local_school_qr_scanner_access WHERE tenant_id = ?`), tid).Scan(&raw) == nil && raw.Valid {
		_ = json.Unmarshal([]byte(raw.String), &policy)
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "policy": policy})
}

func handleSchoolPrintVerificationsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolComplianceQRTablesGo(db)

	switch r.Method {
	case http.MethodGet:
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, print_id, doc_type, doc_label, subject_name, roll_or_code, amount_pkr, status, scan_count, printed_at FROM local_school_print_verifications WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`), tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		items := []map[string]interface{}{}
		for rows.Next() {
			var id, pid, dt, dl, sn, rc, st, pa string
			var amt float64
			var sc int
			if rows.Scan(&id, &pid, &dt, &dl, &sn, &rc, &amt, &st, &sc, &pa) == nil {
				items = append(items, map[string]interface{}{
					"id": id, "printId": pid, "docType": dt, "docLabel": dl,
					"subjectName": sn, "rollOrCode": rc, "amountPkr": amt,
					"status": st, "scanCount": sc, "printedAt": pa,
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "verifications": items})
	case http.MethodPost:
		b := decodeJSONBodyMapGo(r)
		printID := makeSchoolNormIDGo("PRT", strValGo(b["printId"]))
		recID := makeSchoolNormIDGo("PVF", "")
		docType := strValOrGo(b["docType"], "fee_challan")
		docLabel := strValOrGo(b["docLabel"], "Verified School Print")
		payloadRaw, _ := json.Marshal(b["payload"])
		hashBytes := sha256.Sum256(payloadRaw)
		pHash := hex.EncodeToString(hashBytes[:])
		sig := signSchoolQRHMACGo(printID, pHash)
		qrToken := fmt.Sprintf("SCSQR|%s|%s|%s", printID, sig[:12], pHash[:12])
		now := time.Now().UTC().Format(time.RFC3339)
		_, err = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_print_verifications (id, print_id, tenant_id, branch_id, wing_id, doc_type, doc_label, subject_name, roll_or_code, amount_pkr, generated_by, generated_by_role, payload_json, payload_hash, hmac_sig, qr_token, status, printed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`),
			recID, printID, tid, strValOrGo(b["branchId"], school.DefaultBranchID), strValOrGo(b["wingId"], school.DefaultWingID), docType, docLabel, strValGo(b["subjectName"]), strValGo(b["rollOrCode"]), floatValGo(b["amountPkr"]), strValOrGo(r.Header.Get("X-User-Name"), "School Owner"), resolveSchoolUserRole(r), string(payloadRaw), pHash, sig, qrToken, now)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": recID, "printId": printID, "qrToken": qrToken, "hmacSig": sig[:12]})
	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolPrintVerificationRevokeGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if !requireSchoolOwnerRole(w, r) {
		return
	}
	id := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/school/print-verifications/"), "/")[0]
	tid := resolveSchoolTenantID(r, "")
	b := decodeJSONBodyMapGo(r)
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_print_verifications SET status = 'REVOKED', revoke_reason = ?, revoked_by = ?, revoked_at = ? WHERE (id = ? OR print_id = ?) AND tenant_id = ?`),
		strValOrGo(b["reason"], "Revoked by School Owner"), strValOrGo(r.Header.Get("X-User-Name"), "School Owner"), time.Now().UTC().Format(time.RFC3339), id, id, tid)
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": id, "status": "REVOKED"})
}

func handleSchoolQRVerifyGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	code := strings.TrimSpace(strValOrGo(b["scannedCode"], strValGo(b["code"])))
	if code == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "scannedCode is required.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolComplianceQRTablesGo(db)

	parts := strings.Split(code, "|")
	printID := code
	providedSig := ""
	if len(parts) >= 3 && strings.HasPrefix(parts[0], "SCSQR") {
		printID = parts[1]
		providedSig = parts[2]
	}

	var pHash, storedSig, status, docLabel, subjectName string
	scanErr := db.QueryRow(rebindSchoolNormSQLGo(`SELECT payload_hash, hmac_sig, status, doc_label, subject_name FROM local_school_print_verifications WHERE tenant_id = ? AND print_id = ? LIMIT 1`), tid, printID).Scan(&pHash, &storedSig, &status, &docLabel, &subjectName)
	verdict := "COUNTERFEIT_OR_UNKNOWN"
	isReal := false
	reason := "QR print ID not found in tenant ledger."
	if scanErr == nil {
		expected := signSchoolQRHMACGo(printID, pHash)
		sigMatch := providedSig == "" || (len(expected) >= 12 && hmac.Equal([]byte(strings.ToUpper(providedSig)), []byte(expected[:12]))) || hmac.Equal([]byte(strings.ToUpper(providedSig)), []byte(storedSig))
		if status == "REVOKED" {
			verdict = "REVOKED"
			reason = "Document was revoked by School Owner."
		} else if !sigMatch {
			verdict = "TAMPERED_SIGNATURE"
			reason = "HMAC cryptographic signature mismatch."
		} else {
			verdict = "VERIFIED_AUTHENTIC"
			isReal = true
			reason = "Authentic school print verified."
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_print_verifications SET scan_count = scan_count + 1, last_scanned_at = ? WHERE tenant_id = ? AND print_id = ?`), time.Now().UTC().Format(time.RFC3339), tid, printID)
		}
	}
	logID := makeSchoolNormIDGo("QRS", "")
	realInt := 0
	if isReal {
		realInt = 1
	}
	_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_qr_scan_logs (id, tenant_id, print_id, scanned_code, verdict, is_real, reason, scanned_by, scanned_by_role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
		logID, tid, printID, code, verdict, realInt, reason, strValOrGo(r.Header.Get("X-User-Name"), "Scanner"), resolveSchoolUserRole(r))

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok": true, "isReal": isReal, "verdict": verdict, "reason": reason,
		"printId": printID, "docLabel": docLabel, "subjectName": subjectName,
	})
}

func handleSchoolComplianceProfileGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolComplianceQRTablesGo(db)

	if r.Method == http.MethodPut {
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		b := decodeJSONBodyMapGo(r)
		raw, _ := json.Marshal(b)
		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_compliance_profiles (tenant_id, profile_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (tenant_id) DO UPDATE SET profile_json = excluded.profile_json, updated_at = excluded.updated_at`), tid, string(raw), time.Now().UTC().Format(time.RFC3339))
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "profile": b})
		return
	}
	profile := map[string]interface{}{"requireBiometricConsentInIntl": true, "ferpaDirectoryOptOutEnabled": true, "gdprRetentionDays": 1825, "academicScale": "AUTO"}
	var raw sql.NullString
	if db.QueryRow(rebindSchoolNormSQLGo(`SELECT profile_json FROM local_school_compliance_profiles WHERE tenant_id = ?`), tid).Scan(&raw) == nil && raw.Valid {
		_ = json.Unmarshal([]byte(raw.String), &profile)
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "profile": profile})
}

func handleSchoolComplianceConsentGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if !isSchoolNormRoleAllowedGo(role, "principal", "parent") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to record privacy consent.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	sid := strValGo(b["studentId"])
	if sid == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "studentId is required.")
		return
	}
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolComplianceQRTablesGo(db)

	profile := map[string]interface{}{"studentConsents": map[string]interface{}{}}
	var raw sql.NullString
	if db.QueryRow(rebindSchoolNormSQLGo(`SELECT profile_json FROM local_school_compliance_profiles WHERE tenant_id = ?`), tid).Scan(&raw) == nil && raw.Valid {
		_ = json.Unmarshal([]byte(raw.String), &profile)
	}
	consents, ok := profile["studentConsents"].(map[string]interface{})
	if !ok || consents == nil {
		consents = map[string]interface{}{}
	}
	consent := map[string]interface{}{
		"biometricGranted": b["biometricGranted"] == true,
		"directoryOptOut":  b["directoryOptOut"] == true,
		"guardianSignedBy": strValOrGo(b["guardianSignedBy"], "Guardian / Parent"),
		"updatedAt":        time.Now().UTC().Format(time.RFC3339),
	}
	consents[sid] = consent
	profile["studentConsents"] = consents
	nextBytes, _ := json.Marshal(profile)
	_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_compliance_profiles (tenant_id, profile_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (tenant_id) DO UPDATE SET profile_json = excluded.profile_json, updated_at = excluded.updated_at`), tid, string(nextBytes), time.Now().UTC().Format(time.RFC3339))
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "consent": consent, "profile": profile})
}

func handleSchoolDSARExportGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if !isSchoolNormRoleAllowedGo(role, "principal", "parent", "student") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized for DSAR export.")
		return
	}
	sid := strings.TrimPrefix(r.URL.Path, "/api/school/dsar-export/")
	if sid == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "studentId is required.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()

	var sName, roll, grade string
	_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT full_name, roll_no, grade FROM local_school_students WHERE tenant_id = ? AND (id = ? OR roll_no = ?) LIMIT 1`), tid, sid, sid).Scan(&sName, &roll, &grade)
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":         true,
		"exportedAt": time.Now().UTC().Format(time.RFC3339),
		"standard":   "GDPR Art. 15 & US FERPA Subject Access Package",
		"tenantId":   tid,
		"studentId":  sid,
		"studentProfile": map[string]interface{}{
			"studentId": sid, "rollNo": roll, "grade": grade,
			"fullName": vaultDecryptField(db, tid, sName),
		},
	})
}
