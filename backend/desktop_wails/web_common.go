package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	school "scs-backend/backend/school_business"
)

func phase3CORSHeaders(w http.ResponseWriter) {
	origin := os.Getenv("SCS_ALLOWED_ORIGIN")
	if origin == "" {
		origin = "*"
	}
	w.Header().Set("Access-Control-Allow-Origin", origin)
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
	w.Header().Set(
		"Access-Control-Allow-Headers",
		"Content-Type, Authorization, X-Request-ID, Idempotency-Key, X-Tenant-Id, X-User-Role, X-User-Id, X-User-Name, X-Branch-Id, X-Wing-Id, X-Wing-Scope-Locked, X-Student-Grade, X-Child-Id, X-Child-Name, X-SCS-Session, X-SCS-Demo-Token",
	)
}

func phase3Begin(w http.ResponseWriter, r *http.Request) bool {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	phase3CORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return true
	}
	return false
}

func writePhase3Error(w http.ResponseWriter, status int, errCode string, message string) {
	payload := map[string]interface{}{
		"ok":      false,
		"message": message,
	}
	if errCode != "" {
		payload["error"] = errCode
	}
	writeAPIJSON(w, status, payload)
}

func writePhase3JSON(w http.ResponseWriter, status int, payload interface{}) {
	writeAPIJSON(w, status, payload)
}

func decodeJSONBodyMapGo(r *http.Request) map[string]interface{} {
	out := map[string]interface{}{}
	if r == nil || r.Body == nil {
		return out
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, 8<<20))
	if err != nil {
		return out
	}
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return out
	}
	_ = json.Unmarshal(trimmed, &out)
	if out == nil {
		return map[string]interface{}{}
	}
	return out
}

func openSchoolDBWithScopeGo(ctx context.Context, tid string) (*sql.DB, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	db, err := openRegisterDB(ctx)
	if err != nil {
		return nil, err
	}
	if err := school.EnsureSchoolPhase3Schema(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	ensureSchoolMissingBaseTablesGo(db)
	setPostgresTenantContext(ctx, db, tid)
	return db, nil
}

var (
	globalWebDBMu  sync.Mutex
	globalWebDB    *sql.DB
	globalWebDBKey string
)

func getGlobalWebDB() *sql.DB {
	globalWebDBMu.Lock()
	defer globalWebDBMu.Unlock()

	key := fmt.Sprintf("%v|%s|%s", isPostgresDriverConfigured(), getenvDefault("SOFTCODE_SQLITE_DB", ""), getenvDefault("DATABASE_URL", ""))
	if globalWebDB != nil && globalWebDBKey == key {
		if globalWebDB.Ping() == nil {
			return globalWebDB
		}
		_ = globalWebDB.Close()
		globalWebDB = nil
	} else if globalWebDB != nil {
		_ = globalWebDB.Close()
		globalWebDB = nil
	}

	db, err := openRegisterDB(context.Background())
	if err != nil {
		return nil
	}
	_ = school.EnsureSchoolPhase3Schema(db)
	ensureSchoolMissingBaseTablesGo(db)
	ensureSchoolAcademicsTablesGo(db)
	ensureSchoolRolloverReminderSchemaGo(db)
	globalWebDB = db
	globalWebDBKey = key
	return db
}

func ensureSchoolMissingBaseTablesGo(db *sql.DB) {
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
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_admissions (
			id VARCHAR(128) PRIMARY KEY,
			tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			applicant VARCHAR(255) NOT NULL,
			applied_for VARCHAR(128) NOT NULL,
			section VARCHAR(64) DEFAULT 'A',
			roll_no VARCHAR(64) DEFAULT '',
			father_name VARCHAR(255) NOT NULL,
			relation VARCHAR(64) DEFAULT 'Father',
			father_cnic VARCHAR(128) DEFAULT '',
			student_bform VARCHAR(128) DEFAULT '',
			dob VARCHAR(64) DEFAULT '',
			gender VARCHAR(32) DEFAULT 'Male',
			blood_group VARCHAR(16) DEFAULT 'B+',
			phone VARCHAR(255) NOT NULL,
			email VARCHAR(255) DEFAULT '',
			father_occupation VARCHAR(128) DEFAULT '',
			address TEXT DEFAULT '',
			previous_school VARCHAR(255) DEFAULT '',
			emergency_contact VARCHAR(255) DEFAULT '',
			medical_notes TEXT DEFAULT 'None',
			admission_fee %s DEFAULT 25000,
			tuition_fee %s DEFAULT 18000,
			discount %s DEFAULT 0,
			initial_payment_status VARCHAR(64) DEFAULT 'Paid',
			score VARCHAR(64) DEFAULT 'Pending Assessment',
			status VARCHAR(64) DEFAULT 'Pending',
			source VARCHAR(128) DEFAULT 'School Office Direct',
			decision_remarks TEXT DEFAULT '',
			date VARCHAR(64) DEFAULT '',
			is_synced INTEGER DEFAULT 0,
			created_at %s
		)`, numType, numType, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_reconciliation (
			id VARCHAR(128) PRIMARY KEY,
			tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			date VARCHAR(64) NOT NULL,
			counter_cash %s DEFAULT 0,
			bank_meezan %s DEFAULT 0,
			bank_hbl %s DEFAULT 0,
			online_digital %s DEFAULT 0,
			total_billed %s DEFAULT 0,
			actual_collected %s DEFAULT 0,
			variance_amount %s DEFAULT 0,
			status VARCHAR(64) DEFAULT 'Balanced & Cleared',
			cashier_name VARCHAR(255) DEFAULT '',
			verified_by_auditor VARCHAR(255) DEFAULT '',
			submitted_by_role VARCHAR(64) DEFAULT 'accountant',
			principal_collected %s DEFAULT 0,
			accountant_collected %s DEFAULT 0,
			online_collected %s DEFAULT 0,
			opening_vault_cash %s DEFAULT 0,
			petty_expenses %s DEFAULT 0,
			closing_vault_cash %s DEFAULT 0,
			bank_deposit_slip_no VARCHAR(128) DEFAULT '',
			owner_approval_status VARCHAR(64) DEFAULT 'Pending Owner Review',
			owner_remarks TEXT DEFAULT '',
			approved_by VARCHAR(255) DEFAULT '',
			approved_at VARCHAR(64) DEFAULT '',
			notes TEXT DEFAULT '',
			created_at %s
		)`, numType, numType, numType, numType, numType, numType, numType, numType, numType, numType, numType, numType, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_petty_vouchers (
			id VARCHAR(128) PRIMARY KEY,
			tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			voucher_no VARCHAR(128) NOT NULL,
			date VARCHAR(64) NOT NULL,
			category VARCHAR(128) NOT NULL,
			description TEXT NOT NULL,
			amount %s NOT NULL,
			paid_to VARCHAR(255) DEFAULT '',
			recorded_by VARCHAR(255) DEFAULT '',
			collector_role VARCHAR(64) DEFAULT 'accountant',
			closing_id VARCHAR(128) DEFAULT '',
			created_at %s
		)`, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_master_invoices (
			id VARCHAR(128) PRIMARY KEY,
			tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			invoice_no VARCHAR(128) DEFAULT '',
			title VARCHAR(255) NOT NULL,
			type VARCHAR(64) DEFAULT 'General',
			recipient_name VARCHAR(255) DEFAULT '',
			recipient_role VARCHAR(64) DEFAULT 'Vendor',
			amount %s DEFAULT 0,
			discount %s DEFAULT 0,
			tax %s DEFAULT 0,
			net_payable %s DEFAULT 0,
			due_date VARCHAR(64) DEFAULT '',
			status VARCHAR(32) DEFAULT 'UNPAID',
			payment_method VARCHAR(64) DEFAULT '',
			transaction_ref VARCHAR(128) DEFAULT '',
			line_items_json TEXT DEFAULT '[]',
			notes TEXT DEFAULT '',
			version INTEGER DEFAULT 1,
			is_synced INTEGER DEFAULT 0,
			created_at %s,
			updated_at %s
		)`, numType, numType, numType, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_promissory_bonds (
			id VARCHAR(128) PRIMARY KEY,
			tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			bond_no VARCHAR(128) DEFAULT '',
			student_id VARCHAR(128) DEFAULT '',
			roll_no VARCHAR(64) DEFAULT '',
			student_name VARCHAR(255) DEFAULT '',
			grade VARCHAR(128) DEFAULT '',
			guardian_name VARCHAR(255) DEFAULT '',
			guardian_phone VARCHAR(255) DEFAULT '',
			cnic_no VARCHAR(255) DEFAULT '',
			total_remaining_bakaya %s DEFAULT 0,
			down_payment %s DEFAULT 0,
			waiver_amount %s DEFAULT 0,
			installments_count INTEGER DEFAULT 1,
			installments_json TEXT DEFAULT '[]',
			status VARCHAR(32) DEFAULT 'ACTIVE',
			notes TEXT DEFAULT '',
			version INTEGER DEFAULT 1,
			is_synced INTEGER DEFAULT 0,
			created_at %s,
			updated_at %s
		)`, numType, numType, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_face_profiles (
			id VARCHAR(128) PRIMARY KEY,
			tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			member_id VARCHAR(128) NOT NULL,
			member_category VARCHAR(64) NOT NULL,
			member_name VARCHAR(255) NOT NULL,
			member_code VARCHAR(128) DEFAULT '',
			grade_or_dept VARCHAR(128) DEFAULT '',
			face_descriptor_json TEXT NOT NULL,
			face_photo_data TEXT DEFAULT '',
			face_hash VARCHAR(255) NOT NULL,
			quality_score %s DEFAULT 92,
			lite_enabled INTEGER DEFAULT 1,
			enrolled_by VARCHAR(128) DEFAULT 'owner',
			enrolled_at VARCHAR(64) NOT NULL,
			updated_at %s
		)`, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_fingerprint_profiles (
			id VARCHAR(128) PRIMARY KEY,
			tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			member_id VARCHAR(128) NOT NULL,
			member_category VARCHAR(64) NOT NULL,
			member_name VARCHAR(255) NOT NULL,
			member_code VARCHAR(128) DEFAULT '',
			grade_or_dept VARCHAR(128) DEFAULT '',
			finger_label VARCHAR(64) DEFAULT 'Right Index',
			scanner_type VARCHAR(64) DEFAULT 'device_webauthn',
			credential_id TEXT DEFAULT '',
			public_key_spki TEXT DEFAULT '',
			device_user_pin VARCHAR(128) DEFAULT '',
			rfid_uid VARCHAR(128) DEFAULT '',
			hardware_device_id VARCHAR(128) DEFAULT '',
			fingerprint_descriptor_json TEXT NOT NULL DEFAULT '[]',
			fingerprint_preview_data TEXT DEFAULT '',
			fingerprint_hash VARCHAR(255) NOT NULL,
			quality_score %s DEFAULT 95,
			lite_enabled INTEGER DEFAULT 1,
			enrolled_by VARCHAR(128) DEFAULT 'owner',
			enrolled_at VARCHAR(64) NOT NULL,
			is_synced INTEGER DEFAULT 0,
			updated_at %s
		)`, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_hardware_devices (
			id VARCHAR(128) PRIMARY KEY,
			tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			device_name VARCHAR(255) NOT NULL,
			device_type VARCHAR(64) NOT NULL,
			connection_mode VARCHAR(64) DEFAULT 'webhook_push',
			host_or_endpoint VARCHAR(255) DEFAULT '',
			gate_name VARCHAR(128) DEFAULT 'Main Gate 01',
			device_secret_hash VARCHAR(255) NOT NULL,
			status VARCHAR(32) DEFAULT 'ACTIVE',
			last_heartbeat_at VARCHAR(64) DEFAULT '',
			last_punch_at VARCHAR(64) DEFAULT '',
			punch_count INTEGER DEFAULT 0,
			is_synced INTEGER DEFAULT 0,
			created_at %s,
			updated_at %s
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_attendance_policy (
			tenant_id VARCHAR(128) PRIMARY KEY,
			policy_json TEXT NOT NULL,
			updated_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_attendance (
			id TEXT PRIMARY KEY,
			tenant_id TEXT DEFAULT 'tenant-root-platform',
			branch_id TEXT DEFAULT 'BR-LHR-01',
			wing_id TEXT DEFAULT 'WNG-LHR-SR',
			student_id TEXT NOT NULL,
			roll_no TEXT NOT NULL,
			student_name TEXT NOT NULL,
			grade TEXT NOT NULL,
			member_category TEXT DEFAULT 'student',
			status TEXT NOT NULL,
			date TEXT NOT NULL,
			check_in_time TEXT,
			scheduled_start_time TEXT DEFAULT '08:00',
			late_minutes INTEGER DEFAULT 0,
			late_by_label TEXT,
			punch_type TEXT DEFAULT 'IN',
			gate_name TEXT DEFAULT 'Online Live Classroom',
			verification_mode TEXT DEFAULT 'live_room_auto',
			confidence_score %s,
			verified_by TEXT DEFAULT 'Camera Face Verification',
			marked_by_role TEXT DEFAULT 'owner',
			remarks TEXT,
			is_synced INTEGER DEFAULT 0,
			created_at %s
		)`, numType, tsType),
	}
	for _, stmt := range stmts {
		_, _ = db.Exec(stmt)
	}
}

// setPostgresTenantContext binds app.current_tenant_id for PostgreSQL Row-Level Security (no-op on SQLite).
func setPostgresTenantContext(ctx context.Context, db *sql.DB, tenantID string) {
	if db == nil || strings.TrimSpace(tenantID) == "" || !isPostgresDriverConfigured() {
		return
	}
	_, _ = db.ExecContext(ctx, `SELECT set_config('app.current_tenant_id', $1, true)`, strings.TrimSpace(tenantID))
}

type authenticatedScopeGo struct {
	DB       *sql.DB
	User     authUser
	TenantID string
	Role     string
	IsSuper  bool
}

var goOwnerPrivilegedRoles = map[string]bool{
	"super_admin":  true,
	"client_admin": true,
	"owner":        true,
	"admin":        true,
}

func requireAuthSessionGo(ctx context.Context, w http.ResponseWriter, r *http.Request) (*sql.DB, authUser, bool) {
	db, err := openRegisterDB(ctx)
	if err != nil {
		writePhase3Error(w, http.StatusUnauthorized, "SESSION_REQUIRED", "Authentication required.")
		return nil, authUser{}, false
	}
	if err := ensureAuthSchemaAndSeed(ctx, db); err != nil {
		_ = db.Close()
		writePhase3Error(w, http.StatusInternalServerError, "AUTH_SCHEMA_FAILED", "Authentication subsystem unavailable.")
		return nil, authUser{}, false
	}
	user, err := userFromRequestSession(ctx, db, r)
	if err != nil {
		_ = db.Close()
		writePhase3Error(w, http.StatusUnauthorized, "SESSION_REQUIRED", "Valid authenticated session is required.")
		return nil, authUser{}, false
	}
	setPostgresTenantContext(ctx, db, nullStringValue(user.TenantID))
	return db, user, true
}

func resolveAuthenticatedTenantScopeGo(ctx context.Context, w http.ResponseWriter, r *http.Request, bodyTenantID string, bodyRole string) (authenticatedScopeGo, bool) {
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return authenticatedScopeGo{}, false
	}
	userRole := strings.ToLower(strings.TrimSpace(user.Role))
	isSuper := userRole == "super_admin"
	userTenant := strings.TrimSpace(nullStringValue(user.TenantID))
	if userTenant == "" {
		userTenant = "tenant-root-platform"
	}

	requestedTenant := ""
	for _, candidate := range []string{r.Header.Get("X-Tenant-Id"), r.URL.Query().Get("tenantId"), bodyTenantID} {
		if trimmed := strings.TrimSpace(candidate); trimmed != "" {
			requestedTenant = trimmed
			break
		}
	}

	effectiveTenant := userTenant
	if requestedTenant != "" && requestedTenant != userTenant {
		if !isSuper {
			_ = db.Close()
			writePhase3Error(w, http.StatusForbidden, "TENANT_FORBIDDEN", "Cross-tenant access denied.")
			return authenticatedScopeGo{}, false
		}
		effectiveTenant = requestedTenant
	}

	if extractDemoTokenGo(r) == "" && !isSuper {
		gateUser := user
		gateUser.TenantID = sql.NullString{String: effectiveTenant, Valid: true}
		actState := computeTenantActivationStateGo(ctx, db, gateUser)
		if actState.RequiresActivation {
			_ = db.Close()
			msg := "Please activate a subscription plan to access production ERP modules."
			if actState.PendingPaymentApproval {
				msg = "Payment verification is pending SuperAdmin approval. Workspace writes are locked until approved."
			}
			writeAPIJSON(w, http.StatusPaymentRequired, map[string]interface{}{
				"ok":                     false,
				"code":                   "SUBSCRIPTION_ACTIVATION_REQUIRED",
				"error":                  "SUBSCRIPTION_ACTIVATION_REQUIRED",
				"requiresActivation":     true,
				"pendingPaymentApproval": actState.PendingPaymentApproval,
				"accountStatus":          actState.AccountStatus,
				"message":                msg,
			})
			return authenticatedScopeGo{}, false
		}
	}

	requestedRole := ""
	for _, candidate := range []string{r.Header.Get("X-User-Role"), r.URL.Query().Get("role"), bodyRole} {
		if trimmed := strings.ToLower(strings.TrimSpace(candidate)); trimmed != "" {
			requestedRole = trimmed
			break
		}
	}
	effectiveRole := userRole
	if requestedRole != "" && requestedRole != userRole {
		if isSuper || goOwnerPrivilegedRoles[userRole] {
			if requestedRole == "super_admin" && !isSuper {
				_ = db.Close()
				writePhase3Error(w, http.StatusForbidden, "ROLE_SPOOFING_FORBIDDEN", "Cannot escalate to super_admin role.")
				return authenticatedScopeGo{}, false
			}
			effectiveRole = requestedRole
		} else {
			_ = db.Close()
			writePhase3Error(w, http.StatusForbidden, "ROLE_SPOOFING_FORBIDDEN", "Cannot override authenticated role.")
			return authenticatedScopeGo{}, false
		}
	}

	setPostgresTenantContext(ctx, db, effectiveTenant)
	return authenticatedScopeGo{
		DB:       db,
		User:     user,
		TenantID: effectiveTenant,
		Role:     effectiveRole,
		IsSuper:  isSuper,
	}, true
}

// enforceAuthenticatedRequestScopeGo validates Bearer/session auth, checks body/query/header tenant & role spoofing,
// and rewrites X-Tenant-Id / X-User-Role / X-User-Id on the request to the server-verified values.
func enforceAuthenticatedRequestScopeGo(w http.ResponseWriter, r *http.Request) bool {
	var bodyTenantID string
	var bodyRole string
	if r.Body != nil && (r.Method == http.MethodPost || r.Method == http.MethodPut || r.Method == http.MethodPatch) {
		rawBytes, readErr := io.ReadAll(io.LimitReader(r.Body, 4<<20))
		_ = r.Body.Close()
		if readErr == nil {
			r.Body = io.NopCloser(bytes.NewReader(rawBytes))
			trimmed := bytes.TrimSpace(rawBytes)
			if len(trimmed) > 0 && trimmed[0] == '{' {
				var parsed map[string]interface{}
				if json.Unmarshal(trimmed, &parsed) == nil {
					if v, ok := parsed["tenantId"].(string); ok && strings.TrimSpace(v) != "" {
						bodyTenantID = v
					} else if v, ok := parsed["tenant_id"].(string); ok && strings.TrimSpace(v) != "" {
						bodyTenantID = v
					}
					if v, ok := parsed["role"].(string); ok && strings.TrimSpace(v) != "" {
						bodyRole = v
					}
				}
			}
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	scope, ok := resolveAuthenticatedTenantScopeGo(ctx, w, r, bodyTenantID, bodyRole)
	if !ok {
		return false
	}
	if scope.DB != nil {
		_ = scope.DB.Close()
	}

	r.Header.Set("X-Tenant-Id", scope.TenantID)
	r.Header.Set("X-User-Role", scope.Role)
	r.Header.Set("X-User-Id", scope.User.ID)
	return true
}

func resolveTenantIDFromReq(r *http.Request, bodyTenantID string) string {
	candidates := []string{
		r.Header.Get("X-Tenant-Id"),
		r.URL.Query().Get("tenantId"),
		bodyTenantID,
	}
	for _, c := range candidates {
		trimmed := strings.TrimSpace(c)
		if trimmed != "" {
			return trimmed
		}
	}
	return "tenant-root-platform"
}

func resolveRoleFromReq(r *http.Request, bodyRole string, defaultRole string) string {
	candidates := []string{
		r.Header.Get("X-User-Role"),
		r.URL.Query().Get("role"),
		bodyRole,
	}
	for _, c := range candidates {
		trimmed := strings.ToLower(strings.TrimSpace(c))
		if trimmed != "" {
			return trimmed
		}
	}
	return defaultRole
}

func maskSecretTail(s string) string {
	if s == "" {
		return ""
	}
	if len(s) > 4 {
		return "••••" + s[len(s)-4:]
	}
	return "••••"
}

func randomHexToken(numBytes int) string {
	if numBytes <= 0 {
		numBytes = 4
	}
	b := make([]byte, numBytes)
	if _, err := rand.Read(b); err != nil {
		return "00000000"
	}
	return hex.EncodeToString(b)
}

func nullStrVal(ns sql.NullString) string {
	if ns.Valid {
		return ns.String
	}
	return ""
}

func nullFloatVal(nf sql.NullFloat64, fallback float64) float64 {
	if nf.Valid {
		return nf.Float64
	}
	return fallback
}

func nullIntVal(ni sql.NullInt64, fallback int64) int64 {
	if ni.Valid {
		return ni.Int64
	}
	return fallback
}
