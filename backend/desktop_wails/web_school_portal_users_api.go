package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

var validSchoolPortalRolesGo = map[string]bool{
	"principal":  true,
	"teacher":    true,
	"accountant": true,
	"student":    true,
	"parent":     true,
}

var schoolPortalEmailReGo = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]{2,}$`)
var schoolPortalClassNormReGo = regexp.MustCompile(`[^a-z0-9]+`)
var schoolPortalNumericGradeReGo = regexp.MustCompile(`^\D*\d+$`)

func registerSchoolPortalUsersHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/portal-users", handleSchoolPortalUsersCollectionGo)
	mux.HandleFunc("/api/school/portal-users/", handleSchoolPortalUserItemGo)
	mux.HandleFunc("/api/school/my-portal-profile", handleSchoolMyPortalProfileGo)
}

func rebindSchoolPortalSQLGo(query string) string {
	if !isPostgresDriverConfigured() {
		return query
	}
	var out strings.Builder
	idx := 1
	for i := 0; i < len(query); i++ {
		if query[i] == '?' {
			out.WriteString(fmt.Sprintf("$%d", idx))
			idx++
		} else {
			out.WriteByte(query[i])
		}
	}
	return out.String()
}

func ensureSchoolPortalUsersSchemaGo(ctx context.Context, db *sql.DB) error {
	if db == nil {
		return fmt.Errorf("database handle is nil")
	}
	if err := ensureAuthSchemaAndSeed(ctx, db); err != nil {
		return err
	}
	if isPostgresDriverConfigured() {
		alters := []string{
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS full_name TEXT DEFAULT ''`,
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS school_role TEXT DEFAULT ''`,
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS linked_entity_id TEXT DEFAULT ''`,
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS linked_student_ids_json TEXT DEFAULT '[]'`,
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS assigned_classes_json TEXT DEFAULT '[]'`,
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS branch_id TEXT DEFAULT ''`,
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS wing_id TEXT DEFAULT ''`,
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS wing_scope_locked BOOLEAN NOT NULL DEFAULT FALSE`,
			`ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS portal_user_id TEXT DEFAULT ''`,
		}
		for _, stmt := range alters {
			_, _ = db.ExecContext(ctx, stmt)
		}
		_, err := db.ExecContext(ctx, `
			CREATE TABLE IF NOT EXISTS local_school_parent_student_links (
				id VARCHAR(128) PRIMARY KEY,
				tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
				parent_user_id VARCHAR(128) NOT NULL,
				student_id VARCHAR(128) NOT NULL,
				relation VARCHAR(64) DEFAULT 'Parent/Guardian',
				created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
				UNIQUE (tenant_id, parent_user_id, student_id)
			)
		`)
		return err
	}

	sqliteAlters := []string{
		`ALTER TABLE auth_users ADD COLUMN full_name TEXT DEFAULT ''`,
		`ALTER TABLE auth_users ADD COLUMN school_role TEXT DEFAULT ''`,
		`ALTER TABLE auth_users ADD COLUMN linked_entity_id TEXT DEFAULT ''`,
		`ALTER TABLE auth_users ADD COLUMN linked_student_ids_json TEXT DEFAULT '[]'`,
		`ALTER TABLE auth_users ADD COLUMN assigned_classes_json TEXT DEFAULT '[]'`,
		`ALTER TABLE auth_users ADD COLUMN branch_id TEXT DEFAULT ''`,
		`ALTER TABLE auth_users ADD COLUMN wing_id TEXT DEFAULT ''`,
		`ALTER TABLE auth_users ADD COLUMN wing_scope_locked INTEGER DEFAULT 0`,
		`ALTER TABLE auth_users ADD COLUMN portal_user_id TEXT DEFAULT ''`,
	}
	for _, stmt := range sqliteAlters {
		_, _ = db.ExecContext(ctx, stmt)
	}
	_, err := db.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS local_school_parent_student_links (
			id TEXT PRIMARY KEY,
			tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
			parent_user_id TEXT NOT NULL,
			student_id TEXT NOT NULL,
			relation TEXT DEFAULT 'Parent/Guardian',
			created_at TEXT DEFAULT CURRENT_TIMESTAMP,
			UNIQUE(tenant_id, parent_user_id, student_id)
		)
	`)
	return err
}

func parseSchoolPortalStringListGo(raw string) []string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return []string{}
	}
	var parsed []string
	if strings.HasPrefix(trimmed, "[") {
		if err := json.Unmarshal([]byte(trimmed), &parsed); err != nil {
			parsed = strings.Split(trimmed, ",")
		}
	} else {
		parsed = strings.Split(trimmed, ",")
	}
	seen := map[string]bool{}
	out := make([]string, 0, len(parsed))
	for _, item := range parsed {
		clean := strings.TrimSpace(item)
		if clean != "" && !seen[clean] {
			seen[clean] = true
			out = append(out, clean)
		}
	}
	return out
}

func normalizeSchoolClassTokenGo(raw string) string {
	return schoolPortalClassNormReGo.ReplaceAllString(strings.ToLower(strings.TrimSpace(raw)), "")
}

func gradeMatchesAssignedGo(rowGrade string, assignedClasses []string) bool {
	cleanRow := normalizeSchoolClassTokenGo(rowGrade)
	if cleanRow == "" || len(assignedClasses) == 0 {
		return false
	}
	for _, ac := range assignedClasses {
		cleanAc := normalizeSchoolClassTokenGo(ac)
		if cleanAc == "" {
			continue
		}
		if cleanAc == "all" || cleanAc == "allassigned" || cleanAc == cleanRow {
			return true
		}
		if schoolPortalNumericGradeReGo.MatchString(cleanAc) && strings.HasPrefix(cleanRow, cleanAc) {
			return true
		}
	}
	return false
}

type schoolRowIsolationGo struct {
	EffectiveRole               string
	IsOwnerEffective            bool
	IsRealNonOwner              bool
	IsStrictStudent             bool
	IsStrictParent              bool
	IsStrictTeacher             bool
	IsStrictSelfStudentOrParent bool
	LinkedEntityID              string
	AllowedStudentIDs           []string
	AllowedStudentSet           map[string]bool
	AllowedRollNoSet            map[string]bool
	AssignedClasses             []string
	BranchID                    string
	WingID                      string
	WingScopeLocked             bool
}

func (iso schoolRowIsolationGo) isStudentAllowed(studentID, rollNo string) bool {
	if !iso.IsStrictSelfStudentOrParent {
		return true
	}
	sid := strings.TrimSpace(studentID)
	rno := strings.ToLower(strings.TrimSpace(rollNo))
	if sid != "" && iso.AllowedStudentSet[sid] {
		return true
	}
	if rno != "" && (iso.AllowedRollNoSet[rno] || iso.AllowedStudentSet[rno]) {
		return true
	}
	return false
}

func (iso schoolRowIsolationGo) isGradeAllowedForTeacher(grade string) bool {
	if !iso.IsStrictTeacher {
		return true
	}
	return gradeMatchesAssignedGo(grade, iso.AssignedClasses)
}

func resolveSchoolRowIsolationGo(ctx context.Context, db *sql.DB, r *http.Request, tid string) schoolRowIsolationGo {
	role := resolveSchoolUserRole(r)
	if role == "" {
		role = "owner"
	}
	isOwner := schoolOwnerRoles[role]
	isRealNonOwner := !isOwner && validSchoolPortalRolesGo[role]
	iso := schoolRowIsolationGo{
		EffectiveRole:               role,
		IsOwnerEffective:            isOwner,
		IsRealNonOwner:              isRealNonOwner,
		IsStrictStudent:             isRealNonOwner && role == "student",
		IsStrictParent:              isRealNonOwner && role == "parent",
		IsStrictTeacher:             isRealNonOwner && role == "teacher",
		IsStrictSelfStudentOrParent: isRealNonOwner && (role == "student" || role == "parent"),
		AllowedStudentIDs:           []string{},
		AllowedStudentSet:           map[string]bool{},
		AllowedRollNoSet:            map[string]bool{},
		AssignedClasses:             []string{},
		BranchID:                    firstNonEmpty(strings.TrimSpace(r.Header.Get("X-Branch-Id")), school.DefaultBranchID),
		WingID:                      firstNonEmpty(strings.TrimSpace(r.Header.Get("X-Wing-Id")), school.DefaultWingID),
		WingScopeLocked:             isSchoolWingLockedHeader(r),
	}

	userEmail := strings.ToLower(strings.TrimSpace(r.Header.Get("X-User-Email")))
	if db != nil && isRealNonOwner && userEmail != "" {
		var uid, linkedEntity, linkedJSON, assignedJSON, branchID, wingID string
		var wingLockedBool bool
		row := db.QueryRowContext(ctx, rebindSchoolPortalSQLGo(`
			SELECT id, COALESCE(linked_entity_id, ''), COALESCE(linked_student_ids_json, '[]'),
			       COALESCE(assigned_classes_json, '[]'), COALESCE(branch_id, ''), COALESCE(wing_id, ''),
			       COALESCE(wing_scope_locked, 0)
			FROM auth_users
			WHERE tenant_id = ? AND LOWER(email) = ?
			LIMIT 1
		`), tid, userEmail)
		if err := row.Scan(&uid, &linkedEntity, &linkedJSON, &assignedJSON, &branchID, &wingID, &wingLockedBool); err == nil {
			iso.LinkedEntityID = strings.TrimSpace(linkedEntity)
			if branchID != "" {
				iso.BranchID = strings.TrimSpace(branchID)
			}
			if wingID != "" {
				iso.WingID = strings.TrimSpace(wingID)
			}
			if wingLockedBool {
				iso.WingScopeLocked = true
			}
			for _, sid := range parseSchoolPortalStringListGo(linkedJSON) {
				if !iso.AllowedStudentSet[sid] {
					iso.AllowedStudentSet[sid] = true
					iso.AllowedStudentIDs = append(iso.AllowedStudentIDs, sid)
				}
			}
			iso.AssignedClasses = parseSchoolPortalStringListGo(assignedJSON)
			if iso.IsStrictStudent && iso.LinkedEntityID != "" && !iso.AllowedStudentSet[iso.LinkedEntityID] {
				iso.AllowedStudentSet[iso.LinkedEntityID] = true
				iso.AllowedStudentIDs = append(iso.AllowedStudentIDs, iso.LinkedEntityID)
			}
			if iso.IsStrictParent && uid != "" {
				rows, qErr := db.QueryContext(ctx, rebindSchoolPortalSQLGo(`
					SELECT student_id FROM local_school_parent_student_links
					WHERE tenant_id = ? AND parent_user_id = ?
				`), tid, uid)
				if qErr == nil {
					defer rows.Close()
					for rows.Next() {
						var sid string
						if rows.Scan(&sid) == nil {
							sid = strings.TrimSpace(sid)
							if sid != "" && !iso.AllowedStudentSet[sid] {
								iso.AllowedStudentSet[sid] = true
								iso.AllowedStudentIDs = append(iso.AllowedStudentIDs, sid)
							}
						}
					}
				}
			}
		}
	}
	return iso
}

func syncParentStudentLinksGo(ctx context.Context, db *sql.DB, tid, parentUserID string, studentIDs []string) {
	if db == nil || parentUserID == "" {
		return
	}
	_, _ = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`DELETE FROM local_school_parent_student_links WHERE tenant_id = ? AND parent_user_id = ?`), tid, parentUserID)
	insertSQL := `INSERT OR IGNORE INTO local_school_parent_student_links (id, tenant_id, parent_user_id, student_id, relation) VALUES (?, ?, ?, ?, 'Parent/Guardian')`
	if isPostgresDriverConfigured() {
		insertSQL = `INSERT INTO local_school_parent_student_links (id, tenant_id, parent_user_id, student_id, relation) VALUES ($1, $2, $3, $4, 'Parent/Guardian') ON CONFLICT (tenant_id, parent_user_id, student_id) DO NOTHING`
	}
	for _, sid := range studentIDs {
		clean := strings.TrimSpace(sid)
		if clean == "" {
			continue
		}
		_, _ = db.ExecContext(ctx, insertSQL, "PSL-"+newUUID(), tid, parentUserID, clean)
	}
}

func isPortalManagerRoleGo(role string) bool {
	return schoolOwnerRoles[role] || role == "principal"
}

func handleSchoolPortalUsersCollectionGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	callerRole := firstNonEmpty(resolveSchoolUserRole(r), "owner")
	if !isPortalManagerRoleGo(callerRole) {
		writeAPIError(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can manage school portal credentials.")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	if err := ensureSchoolPortalUsersSchemaGo(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "SCHEMA_ERROR", err.Error())
		return
	}
	tid := resolveSchoolTenantID(r, "")
	setPostgresTenantContext(ctx, db, tid)

	switch r.Method {
	case http.MethodGet:
		scope := resolveSchoolScope(r, "", "")
		if scope.ErrorStatus != 0 {
			writeAPIError(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
			return
		}
		filterRole := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("role")))
		rows, err := db.QueryContext(ctx, rebindSchoolPortalSQLGo(`
			SELECT id, tenant_id, email, role, COALESCE(full_name, ''), COALESCE(school_role, ''),
			       COALESCE(linked_entity_id, ''), COALESCE(linked_student_ids_json, '[]'),
			       COALESCE(assigned_classes_json, '[]'), COALESCE(branch_id, ''), COALESCE(wing_id, ''),
			       COALESCE(wing_scope_locked, 0), COALESCE(portal_user_id, ''), COALESCE(status, 'active'),
			       COALESCE(failed_login_count, 0)
			FROM auth_users
			WHERE tenant_id = ?
			  AND (LOWER(COALESCE(school_role, '')) IN ('principal','teacher','accountant','student','parent')
			       OR LOWER(COALESCE(role, '')) IN ('principal','teacher','accountant','student','parent'))
			ORDER BY created_at DESC
		`), tid)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "QUERY_ERROR", err.Error())
			return
		}
		defer rows.Close()
		users := []map[string]interface{}{}
		for rows.Next() {
			var id, tID, email, role, fullName, schoolRole, linkedEntity, linkedJSON, assignedJSON, branchID, wingID, portalUID, status string
			var wingLocked bool
			var failedCount int
			if err := rows.Scan(&id, &tID, &email, &role, &fullName, &schoolRole, &linkedEntity, &linkedJSON, &assignedJSON, &branchID, &wingID, &wingLocked, &portalUID, &status, &failedCount); err != nil {
				continue
			}
			effRole := strings.ToLower(firstNonEmpty(schoolRole, role, "student"))
			if filterRole != "" && filterRole != "all" && effRole != filterRole {
				continue
			}
			if scope.BranchFilter != "" && branchID != "" && branchID != "ALL" && branchID != scope.BranchFilter {
				continue
			}
			if scope.WingFilter != "" && wingLocked && wingID != "" && wingID != "ALL" && wingID != scope.WingFilter {
				continue
			}
			uiStatus := "Suspended"
			if strings.EqualFold(status, "active") {
				uiStatus = "Active"
			}
			users = append(users, map[string]interface{}{
				"id":               firstNonEmpty(portalUID, id),
				"userId":           id,
				"portalUserId":     firstNonEmpty(portalUID, id),
				"tenantId":         tID,
				"fullName":         firstNonEmpty(fullName, email),
				"name":             firstNonEmpty(fullName, email),
				"email":            strings.ToLower(strings.TrimSpace(email)),
				"role":             effRole,
				"schoolRole":       effRole,
				"linkedEntityId":   linkedEntity,
				"linkedStudentIds": parseSchoolPortalStringListGo(linkedJSON),
				"assignedClasses":  parseSchoolPortalStringListGo(assignedJSON),
				"branchId":         firstNonEmpty(branchID, school.DefaultBranchID),
				"wingId":           firstNonEmpty(wingID, school.DefaultWingID),
				"wingScopeLocked":  wingLocked,
				"status":           uiStatus,
				"accountStatus":    strings.ToLower(status),
				"failedLoginCount": failedCount,
			})
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":          true,
			"tenantId":    tid,
			"portalUsers": users,
		})

	case http.MethodPost:
		var body struct {
			ID               string   `json:"id"`
			Email            string   `json:"email"`
			Password         string   `json:"password"`
			FullName         string   `json:"fullName"`
			Name             string   `json:"name"`
			Role             string   `json:"role"`
			SchoolRole       string   `json:"schoolRole"`
			LinkedEntityID   string   `json:"linkedEntityId"`
			LinkedStudentIDs []string `json:"linkedStudentIds"`
			AssignedClasses  []string `json:"assignedClasses"`
			BranchID         string   `json:"branchId"`
			WingID           string   `json:"wingId"`
			WingScopeLocked  bool     `json:"wingScopeLocked"`
			Status           string   `json:"status"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "BAD_JSON", "Invalid JSON payload")
			return
		}
		scope := resolveSchoolScope(r, body.BranchID, body.WingID)
		if scope.ErrorStatus != 0 {
			writeAPIError(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
			return
		}
		emailLower := strings.ToLower(strings.TrimSpace(body.Email))
		if !schoolPortalEmailReGo.MatchString(emailLower) {
			writeAPIError(w, http.StatusBadRequest, "INVALID_EMAIL", "Valid email address is required.")
			return
		}
		pw := strings.TrimSpace(body.Password)
		if len(pw) < 8 {
			writeAPIError(w, http.StatusBadRequest, "WEAK_PASSWORD", "Password must be at least 8 characters long.")
			return
		}
		fullName := strings.TrimSpace(firstNonEmpty(body.FullName, body.Name))
		if fullName == "" {
			writeAPIError(w, http.StatusBadRequest, "MISSING_NAME", "Full name is required.")
			return
		}
		reqRole := strings.ToLower(strings.TrimSpace(firstNonEmpty(body.SchoolRole, body.Role)))
		if !validSchoolPortalRolesGo[reqRole] {
			writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{
				"ok":      false,
				"error":   "INVALID_OR_PRIVILEGED_PORTAL_ROLE",
				"code":    "INVALID_OR_PRIVILEGED_PORTAL_ROLE",
				"message": "Only principal, teacher, accountant, student, or parent portal roles can be provisioned.",
			})
			return
		}
		if !schoolOwnerRoles[callerRole] && reqRole == "principal" {
			writeAPIError(w, http.StatusForbidden, "OWNER_ONLY_FORBIDDEN", "Only the School Business Owner can provision Principal accounts.")
			return
		}

		var dupID string
		if err := db.QueryRowContext(ctx, rebindSchoolPortalSQLGo(`SELECT id FROM auth_users WHERE LOWER(email) = ? LIMIT 1`), emailLower).Scan(&dupID); err == nil && dupID != "" {
			writeAPIError(w, http.StatusConflict, "EMAIL_EXISTS", fmt.Sprintf("An account with email '%s' already exists.", emailLower))
			return
		}

		pwHash, err := makePasswordHash(pw)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "HASH_ERROR", "Failed to hash portal password")
			return
		}

		userID := firstNonEmpty(strings.TrimSpace(body.ID), "USR-"+newUUID())
		branchID := firstNonEmpty(normalizeSchoolScopeVal(body.BranchID), scope.WriteBranchID, school.DefaultBranchID)
		wingID := firstNonEmpty(normalizeSchoolScopeVal(body.WingID), scope.WriteWingID, school.DefaultWingID)
		linkedEntity := strings.TrimSpace(body.LinkedEntityID)
		linkedStudents := body.LinkedStudentIDs
		if linkedStudents == nil {
			linkedStudents = []string{}
		}
		if reqRole == "student" && linkedEntity != "" && len(linkedStudents) == 0 {
			linkedStudents = []string{linkedEntity}
		}
		assignedClasses := body.AssignedClasses
		if assignedClasses == nil {
			assignedClasses = []string{}
		}
		linkedJSONBytes, _ := json.Marshal(linkedStudents)
		assignedJSONBytes, _ := json.Marshal(assignedClasses)
		accStatus := "active"
		if strings.EqualFold(body.Status, "suspended") || strings.EqualFold(body.Status, "disabled") {
			accStatus = "suspended"
		}
		now := time.Now().UTC().Format(time.RFC3339)

		_, err = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`
			INSERT INTO auth_users (
				id, tenant_id, email, password_hash, role, full_name, school_role,
				linked_entity_id, linked_student_ids_json, assigned_classes_json,
				branch_id, wing_id, wing_scope_locked, portal_user_id, status, failed_login_count, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
		`), userID, tid, emailLower, pwHash, reqRole, fullName, reqRole,
			linkedEntity, string(linkedJSONBytes), string(assignedJSONBytes),
			branchID, wingID, body.WingScopeLocked, userID, accStatus, now, now)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "INSERT_ERROR", err.Error())
			return
		}

		if reqRole == "parent" && len(linkedStudents) > 0 {
			syncParentStudentLinksGo(ctx, db, tid, userID, linkedStudents)
		}

		uiStatus := "Active"
		if accStatus != "active" {
			uiStatus = "Suspended"
		}
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"user": map[string]interface{}{
				"id":               userID,
				"userId":           userID,
				"portalUserId":     userID,
				"tenantId":         tid,
				"fullName":         fullName,
				"email":            emailLower,
				"role":             reqRole,
				"schoolRole":       reqRole,
				"linkedEntityId":   linkedEntity,
				"linkedStudentIds": linkedStudents,
				"assignedClasses":  assignedClasses,
				"branchId":         branchID,
				"wingId":           wingID,
				"wingScopeLocked":  body.WingScopeLocked,
				"status":           uiStatus,
				"accountStatus":    accStatus,
			},
		})

	default:
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
	}
}

func handleSchoolPortalUserItemGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}

	sub := strings.TrimPrefix(r.URL.Path, "/api/school/portal-users/")
	isStatusRoute := strings.HasSuffix(sub, "/status")
	targetID := strings.TrimSpace(strings.TrimSuffix(sub, "/status"))
	targetID = strings.Trim(targetID, "/")
	if targetID == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_ID", "Portal user ID is required")
		return
	}

	callerRole := firstNonEmpty(resolveSchoolUserRole(r), "owner")
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	if err := ensureSchoolPortalUsersSchemaGo(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "SCHEMA_ERROR", err.Error())
		return
	}
	tid := resolveSchoolTenantID(r, "")
	setPostgresTenantContext(ctx, db, tid)

	var id, existingRole, existingSchoolRole, existingBranch string
	err = db.QueryRowContext(ctx, rebindSchoolPortalSQLGo(`
		SELECT id, role, COALESCE(school_role, ''), COALESCE(branch_id, '')
		FROM auth_users
		WHERE tenant_id = ? AND (id = ? OR portal_user_id = ?)
		LIMIT 1
	`), tid, targetID, targetID).Scan(&id, &existingRole, &existingSchoolRole, &existingBranch)
	if err == sql.ErrNoRows {
		writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Portal user not found.")
		return
	}
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "QUERY_ERROR", err.Error())
		return
	}
	effExistingRole := strings.ToLower(firstNonEmpty(existingSchoolRole, existingRole))
	if !validSchoolPortalRolesGo[effExistingRole] {
		writeAPIError(w, http.StatusForbidden, "OWNER_ONLY_FORBIDDEN", "Cannot modify platform owner account here.")
		return
	}

	if r.Method == http.MethodDelete {
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		_, _ = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`DELETE FROM local_school_parent_student_links WHERE tenant_id = ? AND parent_user_id = ?`), tid, id)
		_, _ = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`DELETE FROM auth_users WHERE id = ? AND tenant_id = ?`), id, tid)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": id})
		return
	}

	if !isPortalManagerRoleGo(callerRole) {
		writeAPIError(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can update portal users.")
		return
	}
	if !schoolOwnerRoles[callerRole] && effExistingRole == "principal" {
		writeAPIError(w, http.StatusForbidden, "OWNER_ONLY_FORBIDDEN", "Only Owner can modify Principal accounts.")
		return
	}

	if isStatusRoute && r.Method == http.MethodPatch {
		var body struct {
			Status string `json:"status"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		nextStatus := "active"
		if strings.EqualFold(body.Status, "suspended") || strings.EqualFold(body.Status, "disabled") {
			nextStatus = "suspended"
		}
		_, err = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`UPDATE auth_users SET status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`),
			nextStatus, time.Now().UTC().Format(time.RFC3339), id, tid)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "UPDATE_ERROR", err.Error())
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": id, "accountStatus": nextStatus})
		return
	}

	if r.Method == http.MethodPut || r.Method == http.MethodPatch {
		var body struct {
			Status           *string  `json:"status"`
			AssignedClasses  []string `json:"assignedClasses"`
			LinkedStudentIDs []string `json:"linkedStudentIds"`
			LinkedEntityID   *string  `json:"linkedEntityId"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "BAD_JSON", "Invalid JSON payload")
			return
		}
		now := time.Now().UTC().Format(time.RFC3339)
		if body.Status != nil {
			nextStatus := "active"
			if strings.EqualFold(*body.Status, "suspended") || strings.EqualFold(*body.Status, "disabled") {
				nextStatus = "suspended"
			}
			_, _ = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`UPDATE auth_users SET status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`), nextStatus, now, id, tid)
		}
		if body.LinkedEntityID != nil {
			_, _ = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`UPDATE auth_users SET linked_entity_id = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`), strings.TrimSpace(*body.LinkedEntityID), now, id, tid)
		}
		if body.AssignedClasses != nil {
			raw, _ := json.Marshal(body.AssignedClasses)
			_, _ = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`UPDATE auth_users SET assigned_classes_json = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`), string(raw), now, id, tid)
		}
		if body.LinkedStudentIDs != nil {
			raw, _ := json.Marshal(body.LinkedStudentIDs)
			_, _ = db.ExecContext(ctx, rebindSchoolPortalSQLGo(`UPDATE auth_users SET linked_student_ids_json = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`), string(raw), now, id, tid)
			if effExistingRole == "parent" {
				syncParentStudentLinksGo(ctx, db, tid, id, body.LinkedStudentIDs)
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": id, "branchId": existingBranch})
		return
	}

	writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
}

func handleSchoolMyPortalProfileGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET is allowed")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err == nil {
		defer db.Close()
		_ = ensureSchoolPortalUsersSchemaGo(ctx, db)
	}
	tid := resolveSchoolTenantID(r, "")
	if db != nil {
		setPostgresTenantContext(ctx, db, tid)
	}
	iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":       true,
		"tenantId": tid,
		"profile": map[string]interface{}{
			"email":            strings.ToLower(strings.TrimSpace(r.Header.Get("X-User-Email"))),
			"role":             iso.EffectiveRole,
			"schoolRole":       iso.EffectiveRole,
			"branchId":         iso.BranchID,
			"wingId":           iso.WingID,
			"wingScopeLocked":  iso.WingScopeLocked,
			"linkedEntityId":   iso.LinkedEntityID,
			"linkedStudentIds": iso.AllowedStudentIDs,
			"assignedClasses":  iso.AssignedClasses,
		},
	})
}
