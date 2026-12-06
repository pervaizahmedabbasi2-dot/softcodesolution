package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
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
		"Content-Type, Authorization, X-Request-ID, Idempotency-Key, X-Tenant-Id, X-User-Role, X-User-Id, X-User-Name, X-Branch-Id, X-Wing-Id, X-Wing-Scope-Locked, X-Student-Grade, X-Child-Id, X-Child-Name, X-SCS-Session",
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
