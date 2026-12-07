package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

type liveDualDB struct {
	sqlite      *sql.DB
	pg          *sql.DB
	primaryPG   bool
}

func (d *liveDualDB) primary() (*sql.DB, bool) {
	if d.primaryPG && d.pg != nil {
		return d.pg, true
	}
	if d.sqlite != nil {
		return d.sqlite, false
	}
	if d.pg != nil {
		return d.pg, true
	}
	return nil, false
}

func (d *liveDualDB) queryRow(query string, args ...interface{}) *sql.Row {
	db, isPG := d.primary()
	return db.QueryRow(school.RebindSQL(isPG, query), args...)
}

func (d *liveDualDB) query(query string, args ...interface{}) (*sql.Rows, error) {
	db, isPG := d.primary()
	return db.Query(school.RebindSQL(isPG, query), args...)
}

// execWrite executes on SQLite AND PostgreSQL when Dual-DB is connected.
func (d *liveDualDB) execWrite(sqliteSQL string, pgSQL string, args ...interface{}) error {
	if pgSQL == "" {
		pgSQL = sqliteSQL
	}
	var firstErr error
	if d.sqlite != nil {
		if _, err := d.sqlite.Exec(sqliteSQL, args...); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	if d.pg != nil {
		if _, err := d.pg.Exec(school.RebindSQL(true, pgSQL), args...); err != nil && d.primaryPG && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

func (d *liveDualDB) close() {
	if d.sqlite != nil {
		_ = d.sqlite.Close()
	}
	if d.pg != nil {
		_ = d.pg.Close()
	}
}

func shouldTryLivePostgres() bool {
	if strings.TrimSpace(os.Getenv("DATABASE_URL")) != "" {
		return true
	}
	if strings.TrimSpace(os.Getenv("SCS_LIVE_USE_POSTGRES")) == "1" {
		return true
	}
	if strings.TrimSpace(os.Getenv("SCS_IDX_MODE")) == "1" {
		return true
	}
	return strings.TrimSpace(os.Getenv("SOFTCODE_LIVE_DB_DRIVER")) == "postgres"
}

func openOptionalLivePostgresDB(ctx context.Context) *sql.DB {
	if !shouldTryLivePostgres() {
		return nil
	}
	pgCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	db, err := openSoftCodeBackupDB(pgCtx)
	if err != nil {
		return nil
	}
	return db
}

func openLiveDualDB(ctx context.Context) *liveDualDB {
	sqliteDB := openOptionalPhase3DB(ctx)
	pgDB := openOptionalLivePostgresDB(ctx)

	if sqliteDB != nil {
		_ = school.EnsureLiveClassesSchema(sqliteDB, false)
	}
	if pgDB != nil {
		_ = school.EnsureLiveClassesSchema(pgDB, true)
	}

	return &liveDualDB{
		sqlite:    sqliteDB,
		pg:        pgDB,
		primaryPG: strings.EqualFold(strings.TrimSpace(os.Getenv("SOFTCODE_LIVE_DB_DRIVER")), "postgres") && pgDB != nil,
	}
}

func registerSchoolLiveClassesHTTPRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/live-classes/policy", handleSchoolLivePolicy)
	mux.HandleFunc("/api/school/live-classes/access-control", handleSchoolLiveAccessControl)
	mux.HandleFunc("/api/school/live-classes/rooms", handleSchoolLiveRoomsCollection)
	mux.HandleFunc("/api/school/live-classes/rooms/sync-timetable", handleSchoolLiveSyncTimetable)
	mux.HandleFunc("/api/school/live-classes/rooms/", handleSchoolLiveRoomAction)
	mux.HandleFunc("/api/school/live-classes/recordings", handleSchoolLiveRecordingsCollection)
	mux.HandleFunc("/api/school/live-classes/recordings/", handleSchoolLiveRecordingPatch)
	mux.HandleFunc("/api/school/live-classes/stream-download", handleSchoolLiveStreamDownload)
	mux.HandleFunc("/ws/live-room", handleLiveRoomWebSocket)
}

func readLivePolicyFromDB(dual *liveDualDB, tid string) school.LivePolicy {
	def := school.DefaultLivePolicy(tid)
	if dual == nil {
		return def
	}
	pdb, _ := dual.primary()
	if pdb == nil {
		return def
	}

	var mode, feePolicy, roleAccessJSON, overridesJSON, updatedBy, updatedAt sql.NullString
	var autoPct, faceCheck, ownerStealth, principalStealth, defCam, defChat, lateMins sql.NullInt64
	err := dual.queryRow(`
		SELECT campus_operating_mode, auto_mark_attendance_min_pct, require_face_check_on_join,
		       allow_owner_stealth_observe, allow_principal_stealth_observe,
		       default_allow_student_cam, default_allow_student_chat,
		       fee_defaulter_live_policy, teacher_late_alert_minutes,
		       role_access_json, operator_overrides_json, updated_by, updated_at
		FROM local_school_live_policies WHERE tenant_id = ?
	`, tid).Scan(
		&mode, &autoPct, &faceCheck,
		&ownerStealth, &principalStealth,
		&defCam, &defChat,
		&feePolicy, &lateMins,
		&roleAccessJSON, &overridesJSON, &updatedBy, &updatedAt,
	)
	if err != nil {
		return def
	}

	pol := def
	if v := strings.TrimSpace(nullStrVal(mode)); v != "" {
		pol.CampusOperatingMode = v
	}
	if autoPct.Valid && autoPct.Int64 >= 10 && autoPct.Int64 <= 100 {
		pol.AutoMarkAttendanceMinPct = int(autoPct.Int64)
	}
	pol.RequireFaceCheckOnJoin = nullIntVal(faceCheck, 0) != 0
	pol.AllowOwnerStealthObserve = nullIntVal(ownerStealth, 1) != 0
	pol.AllowPrincipalStealthObserve = nullIntVal(principalStealth, 0) != 0
	pol.DefaultAllowStudentCam = nullIntVal(defCam, 1) != 0
	pol.DefaultAllowStudentChat = nullIntVal(defChat, 1) != 0
	if v := strings.TrimSpace(nullStrVal(feePolicy)); v != "" {
		pol.FeeDefaulterLivePolicy = v
	}
	if lateMins.Valid && lateMins.Int64 >= 1 && lateMins.Int64 <= 60 {
		pol.TeacherLateAlertMinutes = int(lateMins.Int64)
	}
	pol = school.ParseLivePolicyJSON(nullStrVal(roleAccessJSON), nullStrVal(overridesJSON), pol)
	if v := strings.TrimSpace(nullStrVal(updatedBy)); v != "" {
		pol.UpdatedBy = v
	}
	pol.UpdatedAt = nullStrVal(updatedAt)
	return school.MergeLivePolicy(tid, &pol)
}

func saveLivePolicyToDB(dual *liveDualDB, tid string, policy school.LivePolicy, actorName string) (school.LivePolicy, error) {
	merged := school.MergeLivePolicy(tid, &policy)
	nowISO := time.Now().UTC().Format(time.RFC3339)
	if strings.TrimSpace(actorName) == "" {
		actorName = "School Owner"
	}
	merged.UpdatedBy = actorName
	merged.UpdatedAt = nowISO

	roleBytes, _ := json.Marshal(merged.RoleAccess)
	ovrBytes, _ := json.Marshal(merged.OperatorOverrides)

	sqliteSQL := `
		INSERT OR REPLACE INTO local_school_live_policies (
			tenant_id, campus_operating_mode, auto_mark_attendance_min_pct,
			require_face_check_on_join, allow_owner_stealth_observe, allow_principal_stealth_observe,
			default_allow_student_cam, default_allow_student_chat, fee_defaulter_live_policy,
			teacher_late_alert_minutes, role_access_json, operator_overrides_json,
			updated_by, is_synced, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
	`
	pgSQL := `
		INSERT INTO local_school_live_policies (
			tenant_id, campus_operating_mode, auto_mark_attendance_min_pct,
			require_face_check_on_join, allow_owner_stealth_observe, allow_principal_stealth_observe,
			default_allow_student_cam, default_allow_student_chat, fee_defaulter_live_policy,
			teacher_late_alert_minutes, role_access_json, operator_overrides_json,
			updated_by, is_synced, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
		ON CONFLICT (tenant_id) DO UPDATE SET
			campus_operating_mode = EXCLUDED.campus_operating_mode,
			auto_mark_attendance_min_pct = EXCLUDED.auto_mark_attendance_min_pct,
			require_face_check_on_join = EXCLUDED.require_face_check_on_join,
			allow_owner_stealth_observe = EXCLUDED.allow_owner_stealth_observe,
			allow_principal_stealth_observe = EXCLUDED.allow_principal_stealth_observe,
			default_allow_student_cam = EXCLUDED.default_allow_student_cam,
			default_allow_student_chat = EXCLUDED.default_allow_student_chat,
			fee_defaulter_live_policy = EXCLUDED.fee_defaulter_live_policy,
			teacher_late_alert_minutes = EXCLUDED.teacher_late_alert_minutes,
			role_access_json = EXCLUDED.role_access_json,
			operator_overrides_json = EXCLUDED.operator_overrides_json,
			updated_by = EXCLUDED.updated_by,
			is_synced = 1,
			updated_at = EXCLUDED.updated_at
	`
	err := dual.execWrite(
		sqliteSQL,
		pgSQL,
		tid,
		merged.CampusOperatingMode,
		merged.AutoMarkAttendanceMinPct,
		boolToInt(merged.RequireFaceCheckOnJoin),
		boolToInt(merged.AllowOwnerStealthObserve),
		boolToInt(merged.AllowPrincipalStealthObserve),
		boolToInt(merged.DefaultAllowStudentCam),
		boolToInt(merged.DefaultAllowStudentChat),
		merged.FeeDefaulterLivePolicy,
		merged.TeacherLateAlertMinutes,
		string(roleBytes),
		string(ovrBytes),
		actorName,
		nowISO,
	)
	return merged, err
}

func recordLiveAuditDual(dual *liveDualDB, tid, branchID, wingID, operatorName, operatorRole, actionType, category, entityID, entityDesc, details, severity string) {
	if dual == nil {
		return
	}
	if branchID == "" || branchID == "ALL" {
		branchID = school.DefaultBranchID
	}
	if wingID == "" || wingID == "ALL" {
		wingID = school.DefaultWingID
	}
	now := time.Now().UTC().Format("2006-01-02 15:04:05")
	audID := "AUD-" + randomHexToken(4)
	stmt := `
		INSERT INTO local_school_audit_logs (
			id, tenant_id, branch_id, wing_id, timestamp, operator_name, operator_role,
			action_type, category, entity_id, entity_description, details, severity, verified_by, ip_address
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'System Verified', '127.0.0.1')
	`
	_ = dual.execWrite(stmt, stmt, audID, tid, branchID, wingID, now, operatorName, operatorRole, actionType, category, entityID, entityDesc, details, severity)
}

func loadLiveChatHistory(roomID, tenantID string) []map[string]interface{} {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual == nil {
		return []map[string]interface{}{}
	}
	defer dual.close()

	rows, err := dual.query(`
		SELECT id, sender_id, sender_name, sender_role, message, is_pinned, created_at
		FROM local_school_live_chat_logs
		WHERE room_id = ? AND tenant_id = ?
		ORDER BY created_at DESC LIMIT 60
	`, roomID, tenantID)
	if err != nil {
		return []map[string]interface{}{}
	}
	defer rows.Close()

	list := []map[string]interface{}{}
	for rows.Next() {
		var id, sid, sname, srole, msg, createdAt sql.NullString
		var pinned sql.NullInt64
		if rows.Scan(&id, &sid, &sname, &srole, &msg, &pinned, &createdAt) == nil {
			list = append(list, map[string]interface{}{
				"id":         nullStrVal(id),
				"senderId":   nullStrVal(sid),
				"senderName": nullStrVal(sname),
				"senderRole": nullStrVal(srole),
				"message":    nullStrVal(msg),
				"isPinned":   nullIntVal(pinned, 0) != 0,
				"createdAt":  nullStrVal(createdAt),
			})
		}
	}
	// Reverse to chronological order
	for i, j := 0, len(list)-1; i < j; i, j = i+1, j-1 {
		list[i], list[j] = list[j], list[i]
	}
	return list
}

func saveLiveChatLog(chatID, roomID, tenantID, senderID, senderName, senderRole, text, createdAt string) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual == nil {
		return
	}
	defer dual.close()

	sqliteSQL := `
		INSERT OR IGNORE INTO local_school_live_chat_logs (
			id, room_id, tenant_id, sender_id, sender_name, sender_role, message, is_pinned, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
	`
	pgSQL := `
		INSERT INTO local_school_live_chat_logs (
			id, room_id, tenant_id, sender_id, sender_name, sender_role, message, is_pinned, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
		ON CONFLICT (id) DO NOTHING
	`
	_ = dual.execWrite(sqliteSQL, pgSQL, chatID, roomID, tenantID, senderID, senderName, senderRole, text, createdAt)
}

func markLiveParticipantLeft(roomID, tenantID, userID string) {
	if strings.TrimSpace(userID) == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual == nil {
		return
	}
	defer dual.close()

	stmt := `UPDATE local_school_live_participants SET left_at = ? WHERE room_id = ? AND tenant_id = ? AND user_id = ? AND left_at = ''`
	_ = dual.execWrite(stmt, stmt, time.Now().UTC().Format(time.RFC3339), roomID, tenantID, userID)
}

const liveRoomSelectCols = `
	id, tenant_id, branch_id, wing_id, room_code, title, room_type,
	host_user_id, host_name, host_role, substitute_teacher_id, substitute_teacher_name,
	target_role, target_grade, target_section, subject, timetable_id,
	scheduled_date, start_time, end_time, status,
	is_locked, allow_student_mic, allow_student_cam, allow_chat, record_enabled,
	started_at, ended_at, created_at
`

func scanLiveRoom(scanner interface{ Scan(...interface{}) error }, fallbackTID string) (school.LiveRoom, error) {
	var id, tid, bid, wid, code, title, rType, hUID, hName, hRole, subID, subName sql.NullString
	var tRole, tGrade, tSec, subj, ttID, sDate, sTime, eTime, status, startedAt, endedAt, createdAt sql.NullString
	var locked, mic, cam, chat, rec sql.NullInt64

	err := scanner.Scan(
		&id, &tid, &bid, &wid, &code, &title, &rType,
		&hUID, &hName, &hRole, &subID, &subName,
		&tRole, &tGrade, &tSec, &subj, &ttID,
		&sDate, &sTime, &eTime, &status,
		&locked, &mic, &cam, &chat, &rec,
		&startedAt, &endedAt, &createdAt,
	)
	if err != nil {
		return school.LiveRoom{}, err
	}

	return school.LiveRoom{
		ID:                    nullStrVal(id),
		TenantID:              firstNonEmpty(nullStrVal(tid), fallbackTID),
		BranchID:              firstNonEmpty(nullStrVal(bid), school.DefaultBranchID),
		WingID:                firstNonEmpty(nullStrVal(wid), school.DefaultWingID),
		RoomCode:              nullStrVal(code),
		Title:                 nullStrVal(title),
		RoomType:              firstNonEmpty(nullStrVal(rType), "scheduled_class"),
		HostUserID:            nullStrVal(hUID),
		HostName:              nullStrVal(hName),
		HostRole:              firstNonEmpty(nullStrVal(hRole), "owner"),
		SubstituteTeacherID:   nullStrVal(subID),
		SubstituteTeacherName: nullStrVal(subName),
		TargetRole:            firstNonEmpty(nullStrVal(tRole), "student"),
		TargetGrade:           nullStrVal(tGrade),
		TargetSection:         nullStrVal(tSec),
		Subject:               nullStrVal(subj),
		TimetableID:           nullStrVal(ttID),
		ScheduledDate:         nullStrVal(sDate),
		StartTime:             firstNonEmpty(nullStrVal(sTime), "08:00"),
		EndTime:               firstNonEmpty(nullStrVal(eTime), "08:45"),
		Status:                firstNonEmpty(nullStrVal(status), "scheduled"),
		IsLocked:              nullIntVal(locked, 0) != 0,
		AllowStudentMic:       nullIntVal(mic, 0) != 0,
		AllowStudentCam:       nullIntVal(cam, 1) != 0,
		AllowChat:             nullIntVal(chat, 1) != 0,
		RecordEnabled:         nullIntVal(rec, 0) != 0,
		StartedAt:             nullStrVal(startedAt),
		EndedAt:               nullStrVal(endedAt),
		CreatedAt:             nullStrVal(createdAt),
	}, nil
}

func requireLiveOwnerOnly(w http.ResponseWriter, r *http.Request) bool {
	role := resolveSchoolUserRole(r)
	if role != "" && !schoolOwnerRoles[role] {
		writePhase3Error(w, http.StatusForbidden, "OWNER_ONLY_FORBIDDEN", "Only School Business Owner can modify Live Classes governance & Filhal access.")
		return false
	}
	return true
}

func handleSchoolLivePolicy(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual != nil {
		defer dual.close()
	}

	switch r.Method {
	case http.MethodGet:
		pol := readLivePolicyFromDB(dual, tid)
		role := firstNonEmpty(resolveSchoolUserRole(r), "owner")
		userID := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Id")), strings.TrimSpace(r.URL.Query().Get("userId")))
		actorName := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Name")), strings.TrimSpace(r.URL.Query().Get("actorName")))
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":     true,
			"policy": access.Policy,
			"effectiveAccess": map[string]interface{}{
				"role":            access.Role,
				"isOwner":         access.IsOwner,
				"allowed":         access.Allowed,
				"overrideActive":  access.OverrideActive,
				"overrideExpired": access.OverrideExpired,
				"expiresAt":       access.ExpiresAt,
				"permissions":     access.Permissions,
			},
		})

	case http.MethodPut:
		if !requireLiveOwnerOnly(w, r) {
			return
		}
		pdb, _ := dual.primary()
		if pdb == nil {
			writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
			return
		}
		var bodyMap map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&bodyMap)
		rawSrc := bodyMap
		if inner, ok := bodyMap["policy"].(map[string]interface{}); ok {
			rawSrc = inner
		}
		existing := readLivePolicyFromDB(dual, tid)
		merged := existing
		if rawBytes, err := json.Marshal(rawSrc); err == nil {
			_ = json.Unmarshal(rawBytes, &merged)
		}
		actorName := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Name")), "School Owner")
		if upd, ok := bodyMap["updatedBy"].(string); ok && strings.TrimSpace(upd) != "" {
			actorName = strings.TrimSpace(upd)
		}
		saved, err := saveLivePolicyToDB(dual, tid, merged, actorName)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save live policy.")
			return
		}
		recordLiveAuditDual(
			dual, tid, school.DefaultBranchID, school.DefaultWingID,
			actorName, "School Owner",
			"Live Classes Governance Policy Updated", "Administrative", "LIVE-CLASS-POLICY",
			fmt.Sprintf("Operating Mode=%s, FeePolicy=%s", saved.CampusOperatingMode, saved.FeeDefaulterLivePolicy),
			fmt.Sprintf("PrincipalEnabled=%t, TeacherEnabled=%t", saved.RoleAccess["principal"]["enabled"], saved.RoleAccess["teacher"]["enabled"]),
			"Authorized Override",
		)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "policy": saved})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET/PUT supported.")
	}
}

func handleSchoolLiveAccessControl(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if r.Method != http.MethodPut {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only PUT supported.")
		return
	}
	if !requireLiveOwnerOnly(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual != nil {
		defer dual.close()
	}
	if pdb, _ := dual.primary(); pdb == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}

	var body struct {
		UpdatedBy          string                     `json:"updatedBy"`
		RevokeAllDelegated bool                       `json:"revokeAllDelegated"`
		RoleAccess         map[string]map[string]bool `json:"roleAccess"`
		UserOverride       *struct {
			Key         string          `json:"key"`
			UserID      string          `json:"userId"`
			UserName    string          `json:"userName"`
			Role        string          `json:"role"`
			Enabled     *bool           `json:"enabled"`
			Preset      string          `json:"preset"`
			ExpiresAt   string          `json:"expiresAt"`
			Remove      bool            `json:"remove"`
			Permissions map[string]bool `json:"permissions"`
		} `json:"userOverride"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	actorName := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Name")), strings.TrimSpace(body.UpdatedBy), "School Owner")

	next := readLivePolicyFromDB(dual, tid)

	if body.RevokeAllDelegated {
		for k := range next.RoleAccess["principal"] {
			next.RoleAccess["principal"][k] = false
		}
		for k := range next.RoleAccess["teacher"] {
			next.RoleAccess["teacher"][k] = false
		}
		next.OperatorOverrides = map[string]school.LiveAccessGrant{}
		saved, err := saveLivePolicyToDB(dual, tid, next, actorName)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to revoke delegated access.")
			return
		}
		recordLiveAuditDual(
			dual, tid, school.DefaultBranchID, school.DefaultWingID,
			actorName, "School Owner",
			"Emergency Revoke All Delegated Live Access", "Security", "LIVE-KILL-SWITCH",
			"All Principal & Teacher Live Classes access revoked immediately by Owner",
			"Global roleAccess disabled and per-user overrides cleared.",
			"Critical Override",
		)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "revokedAll": true, "policy": saved})
		return
	}

	for roleKey, perms := range body.RoleAccess {
		if next.RoleAccess[roleKey] == nil {
			next.RoleAccess[roleKey] = map[string]bool{}
		}
		for k, v := range perms {
			next.RoleAccess[roleKey][k] = v
		}
	}

	if body.UserOverride != nil {
		uid := strings.TrimSpace(body.UserOverride.UserID)
		if uid == "" {
			writePhase3Error(w, http.StatusBadRequest, "INVALID_USER_ID", "userOverride.userId is required.")
			return
		}
		if body.UserOverride.Remove {
			delete(next.OperatorOverrides, uid)
			if k := strings.TrimSpace(body.UserOverride.Key); k != "" {
				delete(next.OperatorOverrides, k)
			}
		} else {
			tRole := "teacher"
			if strings.EqualFold(strings.TrimSpace(body.UserOverride.Role), "principal") {
				tRole = "principal"
			}
			enabled := true
			if body.UserOverride.Enabled != nil {
				enabled = *body.UserOverride.Enabled
			}
			perms := map[string]bool{}
			if len(body.UserOverride.Permissions) > 0 {
				for k, v := range body.UserOverride.Permissions {
					perms[k] = v
				}
			} else {
				for k, v := range next.RoleAccess[tRole] {
					perms[k] = v
				}
				perms["enabled"] = enabled
			}
			uName := firstNonEmpty(strings.TrimSpace(body.UserOverride.UserName), uid)
			if len(uName) > 120 {
				uName = uName[:120]
			}
			preset := firstNonEmpty(strings.TrimSpace(body.UserOverride.Preset), "custom")
			if len(preset) > 40 {
				preset = preset[:40]
			}
			next.OperatorOverrides[uid] = school.LiveAccessGrant{
				UserID:      uid,
				UserName:    uName,
				Role:        tRole,
				Enabled:     enabled,
				Preset:      preset,
				Permissions: perms,
				ExpiresAt:   strings.TrimSpace(body.UserOverride.ExpiresAt),
				GrantedBy:   actorName,
				GrantedAt:   time.Now().UTC().Format(time.RFC3339),
			}
		}
	}

	saved, err := saveLivePolicyToDB(dual, tid, next, actorName)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save Filhal delegation.")
		return
	}
	entityID := "ROLE-MATRIX"
	desc := "Updated Principal/Teacher global Live Classes permissions"
	if body.UserOverride != nil {
		entityID = body.UserOverride.UserID
		desc = "Updated Filhal Live Access override for " + firstNonEmpty(body.UserOverride.UserName, body.UserOverride.UserID)
	}
	recordLiveAuditDual(
		dual, tid, school.DefaultBranchID, school.DefaultWingID,
		actorName, "School Owner",
		"Live Classes Delegation Updated", "Administrative", entityID,
		desc, fmt.Sprintf("OverridesCount=%d", len(saved.OperatorOverrides)), "Authorized Override",
	)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "policy": saved})
}

func handleSchoolLiveRoomsCollection(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual != nil {
		defer dual.close()
	}
	if pdb, _ := dual.primary(); pdb == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}

	switch r.Method {
	case http.MethodGet:
		scope := resolveSchoolScope(r, "", "")
		if scope.ErrorStatus != 0 {
			writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
			return
		}
		role := firstNonEmpty(resolveSchoolUserRole(r), "owner")
		userID := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Id")), strings.TrimSpace(r.URL.Query().Get("userId")))
		actorName := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Name")), strings.TrimSpace(r.URL.Query().Get("actorName")))
		pol := readLivePolicyFromDB(dual, tid)
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)

		if (role == "principal" || role == "teacher") && !access.Allowed {
			errCode := "LIVE_ACCESS_DISABLED"
			msg := fmt.Sprintf("Live Classes access is currently disabled for '%s' by the School Owner.", role)
			if access.OverrideExpired {
				errCode = "LIVE_ACCESS_EXPIRED"
				msg = "Your temporary Live Classes grant has expired. Ask the School Owner to renew it."
			}
			writePhase3Error(w, http.StatusForbidden, errCode, msg)
			return
		}

		scopeSQL, scopeParams := buildSchoolScopeSQL(scope)
		query := fmt.Sprintf("SELECT %s FROM local_school_live_rooms WHERE tenant_id = ?%s", liveRoomSelectCols, scopeSQL)
		args := []interface{}{tid}
		args = append(args, scopeParams...)

		if st := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("status"))); st != "" && st != "all" {
			query += " AND LOWER(status) = ?"
			args = append(args, st)
		}
		if dt := strings.TrimSpace(r.URL.Query().Get("date")); dt != "" {
			query += " AND scheduled_date = ?"
			args = append(args, dt)
		}
		query += " ORDER BY CASE WHEN status = 'live' THEN 0 WHEN status = 'scheduled' THEN 1 ELSE 2 END, scheduled_date DESC, start_time ASC LIMIT 200"

		rows, err := dual.query(query, args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to load live rooms.")
			return
		}
		allRooms := []school.LiveRoom{}
		for rows.Next() {
			if rm, err := scanLiveRoom(rows, tid); err == nil {
				allRooms = append(allRooms, rm)
			}
		}
		_ = rows.Close()

		for i := range allRooms {
			var cnt int
			_ = dual.queryRow(
				`SELECT COUNT(*) FROM local_school_live_participants WHERE tenant_id = ? AND room_id = ? AND is_stealth_observer = 0 AND left_at = ''`,
				tid, allRooms[i].ID,
			).Scan(&cnt)
			allRooms[i].ActiveParticipantsCount = cnt
		}

		studentGrade := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-Student-Grade")), strings.TrimSpace(r.URL.Query().Get("grade")))
		visible := make([]school.LiveRoom, 0, len(allRooms))
		liveNow, scheduledCnt, endedCnt, onlineTotal := 0, 0, 0, 0

		for _, rm := range allRooms {
			if role == "student" {
				tRole := strings.ToLower(rm.TargetRole)
				if tRole != "student" && tRole != "all" {
					continue
				}
				if rm.TargetGrade != "" && studentGrade != "" && !school.GradesMatchScope(studentGrade, rm.TargetGrade) {
					continue
				}
			}
			if role == "parent" {
				tRole := strings.ToLower(rm.TargetRole)
				if tRole != "parent" && tRole != "all" && rm.RoomType != "ptm" {
					continue
				}
			}
			visible = append(visible, rm)
			switch rm.Status {
			case "live":
				liveNow++
			case "scheduled":
				scheduledCnt++
			case "ended":
				endedCnt++
			}
			onlineTotal += rm.ActiveParticipantsCount
		}

		childStatuses := []map[string]interface{}{}
		if role == "parent" {
			childID := strings.TrimSpace(r.Header.Get("X-Child-Id"))
			childName := strings.ToLower(strings.TrimSpace(r.Header.Get("X-Child-Name")))
			for _, rm := range allRooms {
				if rm.RoomType != "scheduled_class" && rm.RoomType != "extra_class" {
					continue
				}
				if studentGrade != "" && rm.TargetGrade != "" && !school.GradesMatchScope(studentGrade, rm.TargetGrade) {
					continue
				}
				pRows, pErr := dual.query(
					`SELECT user_id, user_name, joined_at, attendance_marked FROM local_school_live_participants WHERE tenant_id = ? AND room_id = ? AND role = 'student' AND is_stealth_observer = 0`,
					tid, rm.ID,
				)
				joined := false
				joinedAt := ""
				attMarked := false
				if pErr == nil {
					for pRows.Next() {
						var uID, uName, jAt sql.NullString
						var am sql.NullInt64
						if pRows.Scan(&uID, &uName, &jAt, &am) == nil {
							if (childID != "" && strings.TrimSpace(nullStrVal(uID)) == childID) ||
								(childName != "" && strings.ToLower(strings.TrimSpace(nullStrVal(uName))) == childName) {
								joined = true
								joinedAt = nullStrVal(jAt)
								attMarked = nullIntVal(am, 0) != 0
								break
							}
						}
					}
					_ = pRows.Close()
				}
				childStatuses = append(childStatuses, map[string]interface{}{
					"roomId":           rm.ID,
					"roomCode":         rm.RoomCode,
					"title":            rm.Title,
					"subject":          firstNonEmpty(rm.Subject, "Class Session"),
					"grade":            firstNonEmpty(rm.TargetGrade, studentGrade),
					"section":          rm.TargetSection,
					"teacherName":      firstNonEmpty(rm.SubstituteTeacherName, rm.HostName, "Assigned Teacher"),
					"scheduledDate":    rm.ScheduledDate,
					"startTime":        rm.StartTime,
					"endTime":          rm.EndTime,
					"roomStatus":       rm.Status,
					"childJoined":      joined,
					"childJoinedAt":    joinedAt,
					"attendanceMarked": attMarked,
				})
				if len(childStatuses) >= 20 {
					break
				}
			}
		}

		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":                 true,
			"rooms":              visible,
			"childClassStatuses": childStatuses,
			"summary": map[string]interface{}{
				"liveNow":                 liveNow,
				"scheduled":               scheduledCnt,
				"ended":                   endedCnt,
				"totalParticipantsOnline": onlineTotal,
			},
		})

	case http.MethodPost:
		var body struct {
			BranchID         string `json:"branchId"`
			WingID           string `json:"wingId"`
			Title            string `json:"title"`
			RoomType         string `json:"roomType"`
			HostUserID       string `json:"hostUserId"`
			HostName         string `json:"hostName"`
			TargetRole       string `json:"targetRole"`
			TargetGrade      string `json:"targetGrade"`
			TargetSection    string `json:"targetSection"`
			Subject          string `json:"subject"`
			TimetableID      string `json:"timetableId"`
			ScheduledDate    string `json:"scheduledDate"`
			StartTime        string `json:"startTime"`
			EndTime          string `json:"endTime"`
			StartImmediately bool   `json:"startImmediately"`
			AllowStudentMic  bool   `json:"allowStudentMic"`
			AllowStudentCam  *bool  `json:"allowStudentCam"`
			AllowChat        *bool  `json:"allowChat"`
			RecordEnabled    bool   `json:"recordEnabled"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		scope := resolveSchoolScope(r, body.BranchID, body.WingID)
		if scope.ErrorStatus != 0 {
			writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
			return
		}

		role := firstNonEmpty(resolveSchoolUserRole(r), "owner")
		userID := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Id")), strings.TrimSpace(body.HostUserID))
		actorName := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Name")), strings.TrimSpace(body.HostName), role)
		pol := readLivePolicyFromDB(dual, tid)
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)

		if !access.IsOwner {
			if role != "principal" && role != "teacher" {
				writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", fmt.Sprintf("Role '%s' cannot create live rooms.", role))
				return
			}
			if !access.Allowed {
				writePhase3Error(w, http.StatusForbidden, "LIVE_ACCESS_DISABLED", fmt.Sprintf("Live Classes access disabled for %s.", role))
				return
			}
		}

		roomType := "scheduled_class"
		switch body.RoomType {
		case "scheduled_class", "extra_class", "owner_meeting", "ptm", "assembly":
			roomType = body.RoomType
		}

		if !access.IsOwner {
			if role == "teacher" {
				if roomType == "owner_meeting" || roomType == "assembly" {
					writePhase3Error(w, http.StatusForbidden, "TEACHER_MEETING_FORBIDDEN", "Teachers cannot launch Owner/Assembly executive rooms.")
					return
				}
				if roomType == "ptm" && !access.Permissions["canHostParentPtm"] {
					writePhase3Error(w, http.StatusForbidden, "PTM_PERMISSION_DENIED", "Parent PTM hosting is not enabled for your account.")
					return
				}
				if roomType == "extra_class" && !access.Permissions["canScheduleExtraClass"] {
					writePhase3Error(w, http.StatusForbidden, "EXTRA_CLASS_PERMISSION_DENIED", "Extra live class creation is disabled by School Owner.")
					return
				}
				if roomType == "scheduled_class" && !access.Permissions["canGoLiveTimetable"] {
					writePhase3Error(w, http.StatusForbidden, "TIMETABLE_LIVE_DENIED", "Timetable live permission is currently disabled by School Owner.")
					return
				}
			}
			if role == "principal" {
				if (roomType == "owner_meeting" || roomType == "ptm" || roomType == "assembly") && !access.Permissions["canHostMeetings"] {
					writePhase3Error(w, http.StatusForbidden, "PRINCIPAL_MEETING_FORBIDDEN", "Meeting hosting permission is disabled by School Owner.")
					return
				}
				if (roomType == "scheduled_class" || roomType == "extra_class") && !access.Permissions["canStartOrOverrideClass"] {
					writePhase3Error(w, http.StatusForbidden, "PRINCIPAL_CLASS_DENIED", "Class room override permission is disabled by School Owner.")
					return
				}
			}
		}

		title := strings.TrimSpace(body.Title)
		if title == "" {
			writePhase3Error(w, http.StatusBadRequest, "TITLE_REQUIRED", "Room title is required.")
			return
		}
		if len(title) > 140 {
			title = title[:140]
		}

		id := "LIVE-" + randomHexToken(4)
		roomCode := "SCS-" + strings.ToUpper(randomHexToken(3))
		schedDate := firstNonEmpty(strings.TrimSpace(body.ScheduledDate), time.Now().UTC().Format("2006-01-02"))
		status := "scheduled"
		startedAt := ""
		nowISO := time.Now().UTC().Format(time.RFC3339)
		if body.StartImmediately {
			status = "live"
			startedAt = nowISO
		}
		hostRole := role
		if access.IsOwner {
			hostRole = "owner"
			if actorName == role {
				actorName = "School Owner"
			}
		}
		targetRole := strings.ToLower(strings.TrimSpace(body.TargetRole))
		if targetRole == "" {
			if roomType == "ptm" {
				targetRole = "parent"
			} else {
				targetRole = "student"
			}
		}
		allowCam := access.Policy.DefaultAllowStudentCam
		if body.AllowStudentCam != nil {
			allowCam = *body.AllowStudentCam
		}
		allowChat := access.Policy.DefaultAllowStudentChat
		if body.AllowChat != nil {
			allowChat = *body.AllowChat
		}

		insertSQL := `
			INSERT INTO local_school_live_rooms (
				id, tenant_id, branch_id, wing_id, room_code, title, room_type,
				host_user_id, host_name, host_role, target_role, target_grade, target_section,
				subject, timetable_id, scheduled_date, start_time, end_time, status,
				is_locked, allow_student_mic, allow_student_cam, allow_chat, record_enabled,
				started_at, is_synced, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 0, ?)
		`
		if err := dual.execWrite(
			insertSQL, insertSQL,
			id, tid, scope.WriteBranchID, scope.WriteWingID, roomCode, title, roomType,
			firstNonEmpty(userID, role), actorName, hostRole, targetRole,
			strings.TrimSpace(body.TargetGrade), strings.TrimSpace(body.TargetSection),
			strings.TrimSpace(body.Subject), strings.TrimSpace(body.TimetableID),
			schedDate, firstNonEmpty(strings.TrimSpace(body.StartTime), "08:00"),
			firstNonEmpty(strings.TrimSpace(body.EndTime), "08:45"), status,
			boolToInt(body.AllowStudentMic), boolToInt(allowCam), boolToInt(allowChat), boolToInt(body.RecordEnabled),
			startedAt, nowISO,
		); err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to create live room.")
			return
		}

		created, err := scanLiveRoom(dual.queryRow(fmt.Sprintf("SELECT %s FROM local_school_live_rooms WHERE id = ?", liveRoomSelectCols), id), tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to read created live room.")
			return
		}
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "room": created})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET/POST supported.")
	}
}

func handleSchoolLiveSyncTimetable(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only POST supported.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	scope := resolveSchoolScope(r, "", "")
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual != nil {
		defer dual.close()
	}
	if pdb, _ := dual.primary(); pdb == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}

	role := firstNonEmpty(resolveSchoolUserRole(r), "owner")
	userID := strings.TrimSpace(r.Header.Get("X-User-Id"))
	actorName := strings.TrimSpace(r.Header.Get("X-User-Name"))
	pol := readLivePolicyFromDB(dual, tid)
	access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
	if !access.IsOwner && !(role == "principal" && access.Allowed && access.Permissions["canStartOrOverrideClass"]) {
		writePhase3Error(w, http.StatusForbidden, "SYNC_TIMETABLE_FORBIDDEN", "Only Owner or permitted Principal can sync timetable live rooms.")
		return
	}

	var body struct {
		ScheduledDate string `json:"scheduledDate"`
		Timetables    []struct {
			ID        string `json:"id"`
			Period    string `json:"period"`
			Time      string `json:"time"`
			Grade     string `json:"grade"`
			Section   string `json:"section"`
			Subject   string `json:"subject"`
			TeacherID string `json:"teacherId"`
			Teacher   string `json:"teacher"`
			BranchID  string `json:"branchId"`
			WingID    string `json:"wingId"`
		} `json:"timetables"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	schedDate := firstNonEmpty(strings.TrimSpace(body.ScheduledDate), time.Now().UTC().Format("2006-01-02"))
	nowISO := time.Now().UTC().Format(time.RFC3339)

	created := []school.LiveRoom{}
	for idx, tt := range body.Timetables {
		if idx >= 80 {
			break
		}
		ttID := strings.TrimSpace(tt.ID)
		if ttID == "" {
			continue
		}
		var existingID string
		if dual.queryRow(`SELECT id FROM local_school_live_rooms WHERE tenant_id = ? AND timetable_id = ? AND scheduled_date = ?`, tid, ttID, schedDate).Scan(&existingID) == nil {
			continue
		}

		parts := strings.Split(firstNonEmpty(tt.Time, "08:00 AM - 08:45 AM"), "-")
		sTime := strings.TrimSpace(parts[0])
		eTime := "08:45 AM"
		if len(parts) > 1 && strings.TrimSpace(parts[1]) != "" {
			eTime = strings.TrimSpace(parts[1])
		}
		title := fmt.Sprintf("%s (%s) — %s", firstNonEmpty(tt.Subject, "Subject"), firstNonEmpty(tt.Period, "Period"), firstNonEmpty(tt.Grade, "Class"))
		if len(title) > 140 {
			title = title[:140]
		}

		id := "LIVE-" + randomHexToken(4)
		code := "CLS-" + strings.ToUpper(randomHexToken(3))
		ins := `
			INSERT INTO local_school_live_rooms (
				id, tenant_id, branch_id, wing_id, room_code, title, room_type,
				host_user_id, host_name, host_role, target_role, target_grade, target_section,
				subject, timetable_id, scheduled_date, start_time, end_time, status,
				allow_student_cam, allow_chat, is_synced, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, 'scheduled_class', ?, ?, 'teacher', 'student', ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, 0, ?)
		`
		_ = dual.execWrite(
			ins, ins,
			id, tid,
			firstNonEmpty(normalizeSchoolScopeVal(tt.BranchID), scope.WriteBranchID),
			firstNonEmpty(normalizeSchoolScopeVal(tt.WingID), scope.WriteWingID),
			code, title,
			firstNonEmpty(strings.TrimSpace(tt.TeacherID), strings.TrimSpace(tt.Teacher), "teacher"),
			firstNonEmpty(strings.TrimSpace(tt.Teacher), "Assigned Teacher"),
			firstNonEmpty(strings.TrimSpace(tt.Grade), "Class 10"),
			strings.TrimSpace(tt.Section),
			firstNonEmpty(strings.TrimSpace(tt.Subject), "Class Session"),
			ttID, schedDate, sTime, eTime,
			boolToInt(access.Policy.DefaultAllowStudentCam),
			boolToInt(access.Policy.DefaultAllowStudentChat),
			nowISO,
		)
		if rm, err := scanLiveRoom(dual.queryRow(fmt.Sprintf("SELECT %s FROM local_school_live_rooms WHERE id = ?", liveRoomSelectCols), id), tid); err == nil {
			created = append(created, rm)
		}
	}

	writeAPIJSON(w, http.StatusCreated, map[string]interface{}{
		"ok":           true,
		"createdCount": len(created),
		"rooms":        created,
	})
}

func handleSchoolLiveRoomAction(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only POST supported.")
		return
	}
	rel := strings.TrimPrefix(r.URL.Path, "/api/school/live-classes/rooms/")
	parts := strings.Split(strings.Trim(rel, "/"), "/")
	if len(parts) != 2 {
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Unknown live-room action path.")
		return
	}
	roomID := strings.TrimSpace(parts[0])
	actionPath := strings.TrimSpace(parts[1])

	tid := resolveSchoolTenantID(r, "")
	scope := resolveSchoolScope(r, "", "")
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual != nil {
		defer dual.close()
	}
	if pdb, _ := dual.primary(); pdb == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}

	room, err := scanLiveRoom(dual.queryRow(fmt.Sprintf("SELECT %s FROM local_school_live_rooms WHERE id = ? AND tenant_id = ?", liveRoomSelectCols), roomID, tid), tid)
	if err != nil {
		writePhase3Error(w, http.StatusNotFound, "ROOM_NOT_FOUND", "Live room not found.")
		return
	}
	if codeNum, codeStr, msgStr := assertSchoolRecordScope(scope, room.BranchID, room.WingID); codeNum != 0 {
		writePhase3Error(w, codeNum, codeStr, msgStr)
		return
	}

	role := firstNonEmpty(resolveSchoolUserRole(r), "owner")
	userID := strings.TrimSpace(r.Header.Get("X-User-Id"))
	actorName := strings.TrimSpace(r.Header.Get("X-User-Name"))
	pol := readLivePolicyFromDB(dual, tid)

	switch actionPath {
	case "start":
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
		if !access.IsOwner {
			if !access.Allowed {
				writePhase3Error(w, http.StatusForbidden, "LIVE_ACCESS_DISABLED", fmt.Sprintf("Live Classes access disabled for %s.", role))
				return
			}
			if role == "teacher" && !access.Permissions["canGoLiveTimetable"] && room.RoomType == "scheduled_class" {
				writePhase3Error(w, http.StatusForbidden, "TIMETABLE_LIVE_DENIED", "Timetable Go-Live access disabled by School Owner.")
				return
			}
			if role == "principal" && !access.Permissions["canStartOrOverrideClass"] && !access.Permissions["canHostMeetings"] {
				writePhase3Error(w, http.StatusForbidden, "PRINCIPAL_START_DENIED", "Starting live rooms is disabled by School Owner.")
				return
			}
			if role != "teacher" && role != "principal" {
				writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", fmt.Sprintf("Role '%s' cannot start live rooms.", role))
				return
			}
		}
		nowISO := time.Now().UTC().Format(time.RFC3339)
		updSQL := `UPDATE local_school_live_rooms SET status = 'live', started_at = CASE WHEN started_at = '' THEN ? ELSE started_at END, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`
		_ = dual.execWrite(updSQL, updSQL, nowISO, nowISO, roomID, tid)
		updated, _ := scanLiveRoom(dual.queryRow(fmt.Sprintf("SELECT %s FROM local_school_live_rooms WHERE id = ?", liveRoomSelectCols), roomID), tid)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "room": updated})

	case "join-token":
		if room.Status == "ended" || room.Status == "cancelled" {
			writePhase3Error(w, http.StatusConflict, "ROOM_ENDED", "This live session has already ended.")
			return
		}
		var body struct {
			UserID      string `json:"userId"`
			UserName    string `json:"userName"`
			ObserveMode string `json:"observeMode"`
			Grade       string `json:"grade"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		uid := firstNonEmpty(userID, strings.TrimSpace(body.UserID), role+"-"+randomHexToken(2))
		uName := firstNonEmpty(actorName, strings.TrimSpace(body.UserName), role)
		if len(uName) > 120 {
			uName = uName[:120]
		}
		isSilent := strings.EqualFold(strings.TrimSpace(body.ObserveMode), "silent")

		access := school.ResolveEffectiveLivePermission(pol, role, uid, uName)
		if (role == "principal" || role == "teacher") && !access.Allowed {
			errCode := "LIVE_ACCESS_DISABLED"
			if access.OverrideExpired {
				errCode = "LIVE_ACCESS_EXPIRED"
			}
			writePhase3Error(w, http.StatusForbidden, errCode, "Your Live Classes access is disabled or expired.")
			return
		}
		if room.IsLocked && !access.IsOwner {
			writePhase3Error(w, http.StatusLocked, "ROOM_LOCKED", "Room is currently locked by Host/Owner.")
			return
		}
		if isSilent {
			ownerOK := access.IsOwner && access.Policy.AllowOwnerStealthObserve
			princOK := role == "principal" && access.Policy.AllowPrincipalStealthObserve && access.Permissions["canSilentObserve"]
			if !ownerOK && !princOK {
				writePhase3Error(w, http.StatusForbidden, "STEALTH_OBSERVE_FORBIDDEN", "Silent Observe mode is strictly restricted by School Owner policy.")
				return
			}
		}

		callerGrade := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-Student-Grade")), strings.TrimSpace(body.Grade))
		if role == "student" {
			tRole := strings.ToLower(room.TargetRole)
			if tRole != "student" && tRole != "all" {
				writePhase3Error(w, http.StatusForbidden, "STUDENT_ROOM_FORBIDDEN", "This room is restricted to faculty/parents/staff.")
				return
			}
			if room.TargetGrade != "" && !school.GradesMatchScope(callerGrade, room.TargetGrade) {
				writePhase3Error(w, http.StatusForbidden, "CLASS_SCOPE_FORBIDDEN", fmt.Sprintf("This live classroom belongs to %s. Students cannot join other classes.", room.TargetGrade))
				return
			}
		}
		if role == "parent" {
			tRole := strings.ToLower(room.TargetRole)
			if tRole != "parent" && tRole != "all" && room.RoomType != "ptm" {
				writePhase3Error(w, http.StatusForbidden, "PARENT_ROOM_FORBIDDEN", "Parents can only join Parent Briefings, Townhalls, or PTMs.")
				return
			}
		}

		nowISO := time.Now().UTC().Format(time.RFC3339)
		partID := "LP-" + randomHexToken(4)
		insPart := `
			INSERT INTO local_school_live_participants (
				id, room_id, tenant_id, user_id, user_name, role, grade,
				is_stealth_observer, joined_at, left_at, duration_seconds, hand_raised, is_muted_by_host, attendance_marked, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, 0, 0, 0, 0)
		`
		_ = dual.execWrite(insPart, insPart, partID, roomID, tid, uid, uName, role, callerGrade, boolToInt(isSilent), nowISO)

		if isSilent {
			opRole := "Principal"
			if access.IsOwner {
				opRole = "School Owner"
			}
			recordLiveAuditDual(
				dual, tid, room.BranchID, room.WingID,
				uName, opRole, "Silent Classroom Audit Join", "Administrative", roomID,
				fmt.Sprintf("Stealth observe joined %s (%s)", room.Title, firstNonEmpty(room.TargetGrade, "Meeting")),
				fmt.Sprintf("Observer=%s, Role=%s", uName, role), "Routine Inspection",
			)
		}

		canPublish := !isSilent && (access.IsOwner || role == "principal" || role == "teacher" || room.AllowStudentCam)
		tok, _ := signLiveRoomToken(liveRoomTokenClaims{
			RoomID:            roomID,
			RoomCode:          room.RoomCode,
			TenantID:          tid,
			UserID:            uid,
			UserName:          uName,
			Role:              role,
			IsStealthObserver: isSilent,
			CanPublish:        canPublish,
		})

		iceServers := []map[string]interface{}{
			{"urls": getenvDefault("LIVE_STUN_URL", "stun:stun.l.google.com:19302")},
		}
		if turnURL := strings.TrimSpace(os.Getenv("LIVE_TURN_URL")); turnURL != "" {
			iceServers = append(iceServers, map[string]interface{}{
				"urls":       turnURL,
				"username":   os.Getenv("LIVE_TURN_USER"),
				"credential": os.Getenv("LIVE_TURN_PASS"),
			})
		}

		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":                true,
			"participantId":     partID,
			"joinToken":         tok,
			"isStealthObserver": isSilent,
			"canPublish":        canPublish,
			"mediaConfig": map[string]interface{}{
				"provider":   getenvDefault("LIVE_MEDIA_PROVIDER", "webrtc_ws"),
				"wsPath":     "/ws/live-room",
				"iceServers": iceServers,
				"livekitUrl": os.Getenv("LIVEKIT_URL"),
			},
			"room": room,
		})

	case "substitute":
		access := school.ResolveEffectiveLivePermission(pol, role, userID, firstNonEmpty(actorName, "Owner/Principal"))
		if !access.IsOwner && !(role == "principal" && access.Allowed && access.Permissions["canAssignLiveSubstitute"]) {
			writePhase3Error(w, http.StatusForbidden, "SUBSTITUTE_FORBIDDEN", "Live teacher substitution is restricted by School Owner.")
			return
		}
		var body struct {
			SubstituteTeacherID   string `json:"substituteTeacherId"`
			SubstituteTeacherName string `json:"substituteTeacherName"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		subName := strings.TrimSpace(body.SubstituteTeacherName)
		if subName == "" {
			writePhase3Error(w, http.StatusBadRequest, "SUBSTITUTE_REQUIRED", "substituteTeacherName is required.")
			return
		}
		subID := firstNonEmpty(strings.TrimSpace(body.SubstituteTeacherID), subName)
		nowISO := time.Now().UTC().Format(time.RFC3339)
		updSQL := `UPDATE local_school_live_rooms SET substitute_teacher_id = ?, substitute_teacher_name = ?, host_user_id = ?, host_name = ?, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`
		_ = dual.execWrite(updSQL, updSQL, subID, subName, subID, subName, nowISO, roomID, tid)

		opRole := "Principal"
		if access.IsOwner {
			opRole = "School Owner"
		}
		recordLiveAuditDual(
			dual, tid, room.BranchID, room.WingID,
			firstNonEmpty(actorName, opRole), opRole,
			"Live Classroom Substitute Assigned", "Academic", roomID,
			fmt.Sprintf("%s transferred to substitute %s", room.Title, subName),
			"Previous host: "+room.HostName, "Authorized Override",
		)
		updated, _ := scanLiveRoom(dual.queryRow(fmt.Sprintf("SELECT %s FROM local_school_live_rooms WHERE id = ?", liveRoomSelectCols), roomID), tid)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "room": updated})

	case "controls":
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
		if !access.IsOwner {
			if role == "principal" && (!access.Allowed || !access.Permissions["canMuteOrEndRooms"]) {
				writePhase3Error(w, http.StatusForbidden, "CONTROLS_FORBIDDEN", "Room governance controls are disabled by School Owner.")
				return
			}
			if role == "teacher" {
				if !access.Allowed {
					writePhase3Error(w, http.StatusForbidden, "CONTROLS_FORBIDDEN", "Teacher Live access disabled.")
					return
				}
				isHost := (userID != "" && room.HostUserID == userID) || (actorName != "" && strings.EqualFold(room.HostName, actorName))
				if !isHost {
					writePhase3Error(w, http.StatusForbidden, "ROOM_HOST_FORBIDDEN", "Teachers can only moderate their own assigned live rooms.")
					return
				}
			}
			if role != "principal" && role != "teacher" {
				writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Students/parents cannot issue host controls.")
				return
			}
		}

		var body struct {
			Action string `json:"action"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		act := strings.ToLower(strings.TrimSpace(body.Action))
		nowISO := time.Now().UTC().Format(time.RFC3339)

		switch act {
		case "lock":
			_ = dual.execWrite(`UPDATE local_school_live_rooms SET is_locked = 1, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`, "", nowISO, roomID, tid)
		case "unlock":
			_ = dual.execWrite(`UPDATE local_school_live_rooms SET is_locked = 0, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`, "", nowISO, roomID, tid)
		case "mute_all":
			_ = dual.execWrite(`UPDATE local_school_live_rooms SET allow_student_mic = 0, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`, "", nowISO, roomID, tid)
			_ = dual.execWrite(`UPDATE local_school_live_participants SET is_muted_by_host = 1 WHERE room_id = ? AND tenant_id = ? AND role = 'student'`, "", roomID, tid)
		case "toggle_chat":
			nextChat := 1
			if room.AllowChat {
				nextChat = 0
			}
			_ = dual.execWrite(`UPDATE local_school_live_rooms SET allow_chat = ?, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`, "", nextChat, nowISO, roomID, tid)
		case "end_room":
			_ = dual.execWrite(`UPDATE local_school_live_rooms SET status = 'ended', ended_at = ?, updated_at = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`, "", nowISO, nowISO, roomID, tid)
			_ = dual.execWrite(`UPDATE local_school_live_participants SET left_at = ? WHERE room_id = ? AND tenant_id = ? AND left_at = ''`, "", nowISO, roomID, tid)
		default:
			writePhase3Error(w, http.StatusBadRequest, "INVALID_ACTION", "Unsupported control action.")
			return
		}

		updated, _ := scanLiveRoom(dual.queryRow(fmt.Sprintf("SELECT %s FROM local_school_live_rooms WHERE id = ?", liveRoomSelectCols), roomID), tid)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "action": act, "room": updated})

	case "attendance-commit":
		access := school.ResolveEffectiveLivePermission(pol, role, userID, firstNonEmpty(actorName, "Teacher"))
		if !access.IsOwner && !(role == "principal" && access.Allowed) && !(role == "teacher" && access.Allowed && access.Permissions["canCommitVirtualAttendance"]) {
			writePhase3Error(w, http.StatusForbidden, "ATTENDANCE_COMMIT_FORBIDDEN", "Virtual attendance submission is restricted by School Owner.")
			return
		}
		pRows, err := dual.query(
			`SELECT id, user_id, user_name, grade, joined_at FROM local_school_live_participants WHERE room_id = ? AND tenant_id = ? AND role = 'student' AND is_stealth_observer = 0`,
			roomID, tid,
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to read live participants.")
			return
		}
		type partEntry struct {
			ID, UserID, UserName, Grade, JoinedAt string
		}
		var partsList []partEntry
		for pRows.Next() {
			var pid, uid, uName, grd, jAt sql.NullString
			if pRows.Scan(&pid, &uid, &uName, &grd, &jAt) == nil {
				partsList = append(partsList, partEntry{
					ID: nullStrVal(pid), UserID: nullStrVal(uid), UserName: nullStrVal(uName),
					Grade: nullStrVal(grd), JoinedAt: nullStrVal(jAt),
				})
			}
		}
		_ = pRows.Close()

		today := firstNonEmpty(room.ScheduledDate, time.Now().UTC().Format("2006-01-02"))
		seen := map[string]bool{}
		committed := 0

		sqliteAttSQL := `
			INSERT OR REPLACE INTO local_school_attendance (
				id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade,
				member_category, status, date, check_in_time, scheduled_start_time, late_minutes,
				punch_type, gate_name, verification_mode, confidence_score, verified_by, marked_by_role, remarks, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'student', 'Present', ?, ?, ?, 0, 'IN', 'Online Live Classroom', 'live_room_auto', 100, ?, ?, ?, 0)
		`
		pgAttSQL := `
			INSERT INTO local_school_attendance (
				id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade,
				member_category, status, date, check_in_time, scheduled_start_time, late_minutes,
				punch_type, gate_name, verification_mode, confidence_score, verified_by, marked_by_role, remarks, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'student', 'Present', ?, ?, ?, 0, 'IN', 'Online Live Classroom', 'live_room_auto', 100, ?, ?, ?, 1)
			ON CONFLICT (id) DO UPDATE SET
				status = 'Present',
				check_in_time = EXCLUDED.check_in_time,
				remarks = EXCLUDED.remarks
		`
		for _, p := range partsList {
			stuKey := firstNonEmpty(p.UserID, p.UserName)
			if seen[stuKey] {
				continue
			}
			seen[stuKey] = true
			attID := sanitizeLiveID("ATT-LIVE-"+roomID+"-"+stuKey, 96)
			checkTime := firstNonEmpty(room.StartTime, "08:00")
			if len(p.JoinedAt) >= 16 {
				checkTime = p.JoinedAt[11:16]
			}
			encName := vaultEncryptField(dual.sqlite, tid, p.UserName)
			_ = dual.execWrite(
				sqliteAttSQL, pgAttSQL,
				attID, tid, room.BranchID, room.WingID,
				p.UserID, p.UserID, encName, firstNonEmpty(p.Grade, room.TargetGrade, "Class 10"),
				today, checkTime, firstNonEmpty(room.StartTime, "08:00"),
				fmt.Sprintf("Live Class (%s)", room.RoomCode), role, "Attended "+room.Title,
			)
			_ = dual.execWrite(`UPDATE local_school_live_participants SET attendance_marked = 1 WHERE id = ?`, "", p.ID)
			committed++
		}

		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":             true,
			"roomId":         roomID,
			"committedCount": committed,
			"date":           today,
		})

	default:
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Unknown live-room action.")
	}
}

func sanitizeLiveID(raw string, maxLen int) string {
	var b strings.Builder
	for _, r := range raw {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	out := b.String()
	if maxLen > 0 && len(out) > maxLen {
		return out[:maxLen]
	}
	return out
}

func handleSchoolLiveRecordingsCollection(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	scope := resolveSchoolScope(r, "", "")
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual != nil {
		defer dual.close()
	}
	if pdb, _ := dual.primary(); pdb == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}

	role := firstNonEmpty(resolveSchoolUserRole(r), "owner")

	switch r.Method {
	case http.MethodGet:
		scopeSQL, scopeParams := buildSchoolScopeSQL(scope)
		query := fmt.Sprintf(`
			SELECT id, room_id, tenant_id, branch_id, wing_id, title, grade, subject,
			       teacher_name, duration_seconds, file_url, storage_provider, approval_status, approved_by, created_at
			FROM local_school_live_recordings
			WHERE tenant_id = ?%s
			ORDER BY created_at DESC LIMIT 200
		`, scopeSQL)
		args := []interface{}{tid}
		args = append(args, scopeParams...)
		rows, err := dual.query(query, args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to load recordings.")
			return
		}
		defer rows.Close()

		recs := []school.LiveRecording{}
		for rows.Next() {
			var id, rid, rtid, bid, wid, title, grd, subj, tName, fURL, prov, appSt, appBy, crAt sql.NullString
			var dur sql.NullInt64
			if rows.Scan(&id, &rid, &rtid, &bid, &wid, &title, &grd, &subj, &tName, &dur, &fURL, &prov, &appSt, &appBy, &crAt) == nil {
				st := firstNonEmpty(nullStrVal(appSt), "pending")
				if (role == "student" || role == "parent") && st != "approved" {
					continue
				}
				recs = append(recs, school.LiveRecording{
					ID:              nullStrVal(id),
					RoomID:          nullStrVal(rid),
					TenantID:        firstNonEmpty(nullStrVal(rtid), tid),
					BranchID:        nullStrVal(bid),
					WingID:          nullStrVal(wid),
					Title:           nullStrVal(title),
					Grade:           nullStrVal(grd),
					Subject:         nullStrVal(subj),
					TeacherName:     nullStrVal(tName),
					DurationSeconds: int(nullIntVal(dur, 0)),
					FileURL:         nullStrVal(fURL),
					StorageProvider: firstNonEmpty(nullStrVal(prov), "local_vault"),
					ApprovalStatus:  st,
					ApprovedBy:      nullStrVal(appBy),
					CreatedAt:       nullStrVal(crAt),
				})
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "recordings": recs})

	case http.MethodPost:
		userID := strings.TrimSpace(r.Header.Get("X-User-Id"))
		actorName := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Name")), role)
		pol := readLivePolicyFromDB(dual, tid)
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
		if !access.IsOwner && !(role == "principal" && access.Allowed) && !(role == "teacher" && access.Allowed && access.Permissions["canRecordLecture"]) {
			writePhase3Error(w, http.StatusForbidden, "RECORDING_FORBIDDEN", "Lecture recording upload is disabled by School Owner.")
			return
		}

		var body struct {
			RoomID          string `json:"roomId"`
			Title           string `json:"title"`
			Grade           string `json:"grade"`
			Subject         string `json:"subject"`
			TeacherName     string `json:"teacherName"`
			DurationSeconds int    `json:"durationSeconds"`
			FileURL         string `json:"fileUrl"`
			StorageProvider string `json:"storageProvider"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		title := strings.TrimSpace(body.Title)
		if title == "" {
			writePhase3Error(w, http.StatusBadRequest, "TITLE_REQUIRED", "Recording title is required.")
			return
		}
		if len(title) > 140 {
			title = title[:140]
		}
		id := "REC-VID-" + randomHexToken(4)
		approval := "pending"
		approvedBy := ""
		if access.IsOwner {
			approval = "approved"
			approvedBy = actorName
		}
		dur := body.DurationSeconds
		if dur < 0 {
			dur = 0
		}
		safeURL := school.NormalizeSafeMediaURL(body.FileURL)
		prov := firstNonEmpty(strings.TrimSpace(body.StorageProvider), "local_vault")

		insSQL := `
			INSERT INTO local_school_live_recordings (
				id, room_id, tenant_id, branch_id, wing_id, title, grade, subject,
				teacher_name, duration_seconds, file_url, storage_provider, approval_status, approved_by, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
		`
		_ = dual.execWrite(
			insSQL, insSQL,
			id, strings.TrimSpace(body.RoomID), tid, scope.WriteBranchID, scope.WriteWingID,
			title, strings.TrimSpace(body.Grade), strings.TrimSpace(body.Subject),
			firstNonEmpty(strings.TrimSpace(body.TeacherName), actorName),
			dur, safeURL, prov, approval, approvedBy,
		)
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"recording": map[string]interface{}{
				"id":              id,
				"roomId":          strings.TrimSpace(body.RoomID),
				"title":           title,
				"grade":           strings.TrimSpace(body.Grade),
				"subject":         strings.TrimSpace(body.Subject),
				"teacherName":     firstNonEmpty(strings.TrimSpace(body.TeacherName), actorName),
				"durationSeconds": dur,
				"fileUrl":         safeURL,
				"approvalStatus":  approval,
				"approvedBy":      approvedBy,
			},
		})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET/POST supported.")
	}
}

func handleSchoolLiveRecordingPatch(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	subPath := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/school/live-classes/recordings/"), "/")
	if subPath == "" {
		writePhase3Error(w, http.StatusBadRequest, "INVALID_ID", "Recording ID required.")
		return
	}

	tid := resolveSchoolTenantID(r, "")
	scope := resolveSchoolScope(r, "", "")
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	dual := openLiveDualDB(ctx)
	if dual != nil {
		defer dual.close()
	}
	if pdb, _ := dual.primary(); pdb == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}

	role := firstNonEmpty(resolveSchoolUserRole(r), "owner")
	userID := strings.TrimSpace(r.Header.Get("X-User-Id"))
	actorName := firstNonEmpty(strings.TrimSpace(r.Header.Get("X-User-Name")), "School Owner")

	if subPath == "upload" && r.Method == http.MethodPost {
		pol := readLivePolicyFromDB(dual, tid)
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
		if !access.IsOwner && !(role == "principal" && access.Allowed) && !(role == "teacher" && access.Allowed && access.Permissions["canRecordLecture"]) {
			writePhase3Error(w, http.StatusForbidden, "RECORDING_FORBIDDEN", "Lecture recording upload is disabled by School Owner.")
			return
		}
		ct := strings.ToLower(strings.TrimSpace(strings.Split(r.Header.Get("Content-Type"), ";")[0]))
		ext := "webm"
		mimeType := "video/webm"
		switch ct {
		case "video/mp4":
			ext = "mp4"
			mimeType = "video/mp4"
		case "video/x-matroska":
			ext = "mkv"
			mimeType = "video/x-matroska"
		case "audio/webm":
			ext = "webm"
			mimeType = "audio/webm"
		case "video/webm", "application/octet-stream", "":
			ext = "webm"
			mimeType = "video/webm"
		default:
			writePhase3Error(w, http.StatusUnsupportedMediaType, "UNSUPPORTED_MEDIA_TYPE", "Unsupported lecture recording media type.")
			return
		}
		bodyBytes, readErr := io.ReadAll(io.LimitReader(r.Body, 150*1024*1024+1))
		if readErr != nil || len(bodyBytes) == 0 {
			writePhase3Error(w, http.StatusBadRequest, "EMPTY_MEDIA_BODY", "Non-empty binary recording payload is required.")
			return
		}
		id := fmt.Sprintf("REC-VID-%d-%s", time.Now().UnixMilli(), strings.ToUpper(randomHexToken(2)))
		objectKey := BuildSchoolRecordingKeyGo(tid, id+"."+ext)
		storedProvider, putErr := PutMediaObjectGo(ctx, objectKey, "recordings", bodyBytes, mimeType)
		if putErr != nil {
			writePhase3Error(w, http.StatusInternalServerError, "VAULT_WRITE_FAILED", "Unable to store recording media file.")
			return
		}
		title := firstNonEmpty(strings.TrimSpace(r.URL.Query().Get("title")), "Live Lecture Recording")
		if len(title) > 140 {
			title = title[:140]
		}
		roomID := strings.TrimSpace(r.URL.Query().Get("roomId"))
		grade := strings.TrimSpace(r.URL.Query().Get("grade"))
		subject := strings.TrimSpace(r.URL.Query().Get("subject"))
		teacherName := firstNonEmpty(strings.TrimSpace(r.URL.Query().Get("teacherName")), actorName)
		approval := "pending"
		approvedBy := ""
		if access.IsOwner {
			approval = "approved"
			approvedBy = actorName
		}
		fileURL := "/api/school/live-classes/recordings/" + id + "/media"
		insSQL := `
			INSERT INTO local_school_live_recordings (
				id, room_id, tenant_id, branch_id, wing_id, title, grade, subject,
				teacher_name, duration_seconds, file_url, file_path, mime_type, file_size_bytes,
				storage_provider, approval_status, approved_by, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 0)
		`
		_ = dual.execWrite(insSQL, insSQL, id, roomID, tid, scope.WriteBranchID, scope.WriteWingID, title, grade, subject, teacherName, fileURL, objectKey, mimeType, len(bodyBytes), storedProvider, approval, approvedBy)
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"recording": map[string]interface{}{
				"id":              id,
				"roomId":          roomID,
				"title":           title,
				"fileUrl":         fileURL,
				"mimeType":        mimeType,
				"fileSizeBytes":   len(bodyBytes),
				"storageProvider": storedProvider,
				"approvalStatus":  approval,
				"approvedBy":      approvedBy,
			},
		})
		return
	}

	if subPath == "cleanup" && r.Method == http.MethodPost {
		pol := readLivePolicyFromDB(dual, tid)
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
		if !access.IsOwner && !(role == "principal" && access.Allowed && access.Permissions["canApproveRecordings"]) {
			writePhase3Error(w, http.StatusForbidden, "CLEANUP_FORBIDDEN", "Only Owner or permitted Principal can clean up server recordings.")
			return
		}
		nowISO := time.Now().UTC().Format(time.RFC3339)
		rows, err := dual.query(`SELECT id, file_path FROM local_school_live_recordings WHERE tenant_id = ? AND expires_at != '' AND expires_at <= ?`, tid, nowISO)
		purged := 0
		var freed int64
		if err == nil {
			defer rows.Close()
			type expRec struct{ id, fp string }
			toDelete := []expRec{}
			for rows.Next() {
				var rid, rfp sql.NullString
				if rows.Scan(&rid, &rfp) == nil {
					toDelete = append(toDelete, expRec{nullStrVal(rid), nullStrVal(rfp)})
				}
			}
			for _, item := range toDelete {
				if item.fp != "" {
					freed += DeleteMediaObjectGo(ctx, item.fp, "recordings")
				}
				_ = dual.execWrite(`DELETE FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?`, "", item.id, tid)
				purged++
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":          true,
			"purgedCount": purged,
			"freedBytes":  freed,
		})
		return
	}

	if strings.HasSuffix(subPath, "/media") && (r.Method == http.MethodGet || r.Method == http.MethodHead) {
		recID := strings.TrimSuffix(subPath, "/media")
		var filePath, mimeType, prov, approval, recBranch, recWing sql.NullString
		if dual.queryRow(`SELECT file_path, mime_type, storage_provider, approval_status, branch_id, wing_id FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?`, recID, tid).
			Scan(&filePath, &mimeType, &prov, &approval, &recBranch, &recWing) != nil {
			writePhase3Error(w, http.StatusNotFound, "RECORDING_NOT_FOUND", "Recording not found.")
			return
		}
		if codeNum, codeStr, msgStr := assertSchoolRecordScope(scope, nullStrVal(recBranch), nullStrVal(recWing)); codeNum != 0 {
			writePhase3Error(w, codeNum, codeStr, msgStr)
			return
		}
		if (role == "student" || role == "parent") && nullStrVal(approval) != "approved" {
			writePhase3Error(w, http.StatusForbidden, "RECORDING_NOT_APPROVED", "Recording requires Principal or Owner approval before replay.")
			return
		}
		fp := strings.TrimSpace(nullStrVal(filePath))
		if fp == "" {
			writePhase3Error(w, http.StatusNotFound, "RECORDING_MEDIA_UNAVAILABLE", "No uploaded video file attached to this recording.")
			return
		}
		cfg := loadMediaStorageConfigGo()
		provStr := strings.ToLower(strings.TrimSpace(nullStrVal(prov)))
		if (provStr == "gcs" || provStr == "s3") && (cfg.Provider == "gcs" || cfg.Provider == "s3") {
			if signedURL, sErr := cfg.GetSignedURL(r.Method, fp, ""); sErr == nil && signedURL != "" {
				w.Header().Set("Cache-Control", "private, max-age=120")
				http.Redirect(w, r, signedURL, http.StatusFound)
				return
			}
		}
		dataBytes, _, readErr := ReadMediaObjectBytesGo(ctx, fp, "recordings")
		if readErr != nil || len(dataBytes) == 0 {
			writePhase3Error(w, http.StatusNotFound, "RECORDING_FILE_MISSING", "Recording media file not found on server.")
			return
		}
		w.Header().Set("Content-Type", firstNonEmpty(nullStrVal(mimeType), "video/webm"))
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.WriteHeader(http.StatusOK)
		if r.Method != http.MethodHead {
			_, _ = w.Write(dataBytes)
		}
		return
	}

	recID := subPath
	if r.Method == http.MethodDelete {
		pol := readLivePolicyFromDB(dual, tid)
		access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
		var existingID, filePath, recBranch, recWing, teacherName sql.NullString
		if dual.queryRow(`SELECT id, file_path, branch_id, wing_id, teacher_name FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?`, recID, tid).
			Scan(&existingID, &filePath, &recBranch, &recWing, &teacherName) != nil {
			writePhase3Error(w, http.StatusNotFound, "RECORDING_NOT_FOUND", "Recording not found.")
			return
		}
		if codeNum, codeStr, msgStr := assertSchoolRecordScope(scope, nullStrVal(recBranch), nullStrVal(recWing)); codeNum != 0 {
			writePhase3Error(w, codeNum, codeStr, msgStr)
			return
		}
		isOwnerOrPrincipal := access.IsOwner || (role == "principal" && access.Allowed && access.Permissions["canApproveRecordings"])
		isUploaderTeacher := role == "teacher" && access.Allowed && access.Permissions["canRecordLecture"] && strings.EqualFold(strings.TrimSpace(nullStrVal(teacherName)), strings.TrimSpace(actorName))
		if !isOwnerOrPrincipal && !isUploaderTeacher {
			writePhase3Error(w, http.StatusForbidden, "DELETE_RECORDING_FORBIDDEN", "Not allowed to delete this recording.")
			return
		}
		var freed int64
		if fp := strings.TrimSpace(nullStrVal(filePath)); fp != "" {
			freed = DeleteMediaObjectGo(ctx, fp, "recordings")
		}
		delSQL := `DELETE FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?`
		_ = dual.execWrite(delSQL, delSQL, recID, tid)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deletedId": recID, "freedBytes": freed})
		return
	}

	if r.Method != http.MethodPatch {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only PATCH, DELETE, GET/HEAD media, or POST upload supported.")
		return
	}

	pol := readLivePolicyFromDB(dual, tid)
	access := school.ResolveEffectiveLivePermission(pol, role, userID, actorName)
	if !access.IsOwner && !(role == "principal" && access.Allowed && access.Permissions["canApproveRecordings"]) {
		writePhase3Error(w, http.StatusForbidden, "APPROVE_RECORDING_FORBIDDEN", "Only Owner or permitted Principal can approve recordings.")
		return
	}

	var existingID, recBranch, recWing sql.NullString
	if dual.queryRow(`SELECT id, branch_id, wing_id FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?`, recID, tid).Scan(&existingID, &recBranch, &recWing) != nil {
		writePhase3Error(w, http.StatusNotFound, "RECORDING_NOT_FOUND", "Recording not found.")
		return
	}
	if codeNum, codeStr, msgStr := assertSchoolRecordScope(scope, nullStrVal(recBranch), nullStrVal(recWing)); codeNum != 0 {
		writePhase3Error(w, codeNum, codeStr, msgStr)
		return
	}
	var body struct {
		ApprovalStatus string `json:"approvalStatus"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	nextStatus := "approved"
	switch body.ApprovalStatus {
	case "approved", "pending", "archived":
		nextStatus = body.ApprovalStatus
	}

	upd := `UPDATE local_school_live_recordings SET approval_status = ?, approved_by = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`
	_ = dual.execWrite(upd, upd, nextStatus, actorName, recID, tid)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"id":             recID,
		"approvalStatus": nextStatus,
		"approvedBy":     actorName,
	})
}

var (
	validRangeHeaderRx = regexp.MustCompile(`(?i)^bytes=\d*-\d*$`)
	streamHTTPClient   = &http.Client{
		Timeout: 20 * time.Second,
		Transport: &http.Transport{
			MaxIdleConns:        64,
			MaxIdleConnsPerHost: 16,
			IdleConnTimeout:     60 * time.Second,
		},
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return fmt.Errorf("too many redirects")
			}
			if _, err := validateSafeStreamURL(req.URL.String()); err != nil {
				return err
			}
			return nil
		},
	}
)

func isBlockedStreamIP(ip net.IP) bool {
	if ip == nil || ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return true
	}
	if v4 := ip.To4(); v4 != nil {
		// Block 100.64.0.0/10 (CGNAT) and 0.0.0.0/8 and >=224.0.0.0
		if v4[0] == 100 && v4[1] >= 64 && v4[1] <= 127 {
			return true
		}
		if v4[0] == 0 || v4[0] >= 224 {
			return true
		}
	}
	return false
}

func validateSafeStreamURL(raw string) (*url.URL, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, fmt.Errorf("STREAM_URL_REQUIRED")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return nil, fmt.Errorf("STREAM_URL_INVALID")
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return nil, fmt.Errorf("STREAM_PROTOCOL_FORBIDDEN")
	}
	parsed.User = nil
	host := strings.ToLower(strings.TrimSpace(parsed.Hostname()))
	if host == "" || host == "localhost" || host == "metadata.google.internal" ||
		strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") || strings.HasSuffix(host, ".localhost") {
		return nil, fmt.Errorf("STREAM_HOST_FORBIDDEN")
	}
	if ip := net.ParseIP(host); ip != nil {
		if isBlockedStreamIP(ip) {
			return nil, fmt.Errorf("STREAM_IP_FORBIDDEN")
		}
		return parsed, nil
	}
	ips, lookupErr := net.LookupIP(host)
	if lookupErr != nil || len(ips) == 0 {
		return nil, fmt.Errorf("STREAM_DNS_UNREACHABLE")
	}
	for _, resolved := range ips {
		if isBlockedStreamIP(resolved) {
			return nil, fmt.Errorf("STREAM_IP_FORBIDDEN")
		}
	}
	return parsed, nil
}

func handleSchoolLiveStreamDownload(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET/HEAD supported.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	scope := resolveSchoolScope(r, "", "")
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}

	targetURL := strings.TrimSpace(r.URL.Query().Get("url"))
	recID := strings.TrimSpace(r.URL.Query().Get("recordingId"))
	filename := strings.TrimSpace(r.URL.Query().Get("filename"))

	if targetURL == "" && recID != "" {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		dual := openLiveDualDB(ctx)
		if dual != nil {
			defer dual.close()
			if pdb, _ := dual.primary(); pdb != nil {
				var title, fileURL, approval, recBranch, recWing sql.NullString
				if dual.queryRow(`SELECT title, file_url, approval_status, branch_id, wing_id FROM local_school_live_recordings WHERE id = ? AND tenant_id = ?`, recID, tid).
					Scan(&title, &fileURL, &approval, &recBranch, &recWing) != nil {
					writePhase3Error(w, http.StatusNotFound, "RECORDING_NOT_FOUND", "Recording not found.")
					return
				}
				if codeNum, codeStr, msgStr := assertSchoolRecordScope(scope, nullStrVal(recBranch), nullStrVal(recWing)); codeNum != 0 {
					writePhase3Error(w, codeNum, codeStr, msgStr)
					return
				}
				role := firstNonEmpty(resolveSchoolUserRole(r), "student")
				if (role == "student" || role == "parent") && nullStrVal(approval) != "approved" {
					writePhase3Error(w, http.StatusForbidden, "RECORDING_NOT_APPROVED", "Recording requires approval first.")
					return
				}
				targetURL = strings.TrimSpace(nullStrVal(fileURL))
				if filename == "" {
					filename = firstNonEmpty(nullStrVal(title), recID) + ".mp4"
				}
			}
		}
	}

	parsedURL, valErr := validateSafeStreamURL(targetURL)
	if valErr != nil {
		msg := valErr.Error()
		if strings.Contains(msg, "FORBIDDEN") {
			writePhase3Error(w, http.StatusForbidden, msg, "Target download host is blocked by security policy.")
			return
		}
		if msg == "STREAM_URL_REQUIRED" || msg == "STREAM_URL_INVALID" {
			writePhase3Error(w, http.StatusBadRequest, msg, "Valid remote URL or recordingId required.")
			return
		}
		writePhase3Error(w, http.StatusBadGateway, msg, "Upstream download source unreachable.")
		return
	}

	outReq, err := http.NewRequestWithContext(r.Context(), r.Method, parsedURL.String(), nil)
	if err != nil {
		writePhase3Error(w, http.StatusBadRequest, "STREAM_URL_INVALID", "Invalid target URL.")
		return
	}
	outReq.Header.Set("User-Agent", "SoftCode-TurboStream-Go/2.0")
	outReq.Header.Set("Accept-Encoding", "identity")
	if rng := strings.TrimSpace(r.Header.Get("Range")); rng != "" && validRangeHeaderRx.MatchString(rng) {
		outReq.Header.Set("Range", rng)
	}

	resp, err := streamHTTPClient.Do(outReq)
	if err != nil {
		writePhase3Error(w, http.StatusBadGateway, "STREAM_FAILED", "Upstream download source unreachable.")
		return
	}
	defer resp.Body.Close()

	safeName := strings.NewReplacer("\r", "_", "\n", "_", "\"", "_", "\\", "_", "/", "_", ":", "_").Replace(firstNonEmpty(filename, "lecture-download.bin"))
	for _, h := range []string{"Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"} {
		if v := resp.Header.Get(h); v != "" {
			w.Header().Set(h, v)
		}
	}
	if w.Header().Get("Accept-Ranges") == "" {
		w.Header().Set("Accept-Ranges", "bytes")
	}
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, safeName))
	w.Header().Set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges, ETag, Content-Disposition")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(resp.StatusCode)
	if r.Method != http.MethodHead {
		_, _ = io.CopyBuffer(w, resp.Body, make([]byte, 64*1024))
	}
}
