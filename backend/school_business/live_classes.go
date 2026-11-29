package school

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// EffectiveLiveAccess represents the resolved runtime live-classes permissions for a user.
type EffectiveLiveAccess struct {
	Role            string          `json:"role"`
	IsOwner         bool            `json:"isOwner"`
	Allowed         bool            `json:"allowed"`
	OverrideActive  bool            `json:"overrideActive"`
	OverrideExpired bool            `json:"overrideExpired"`
	ExpiresAt       string          `json:"expiresAt"`
	Permissions     map[string]bool `json:"permissions"`
	Policy          LivePolicy      `json:"policy,omitempty"`
}

// RebindSQL converts SQLite '?' placeholders to PostgreSQL '$1, $2, ...' outside single-quoted literals.
func RebindSQL(isPostgres bool, query string) string {
	if !isPostgres {
		return query
	}
	var b strings.Builder
	b.Grow(len(query) + 16)
	inSingleQuote := false
	idx := 1
	for i := 0; i < len(query); i++ {
		ch := query[i]
		if ch == '\'' {
			if inSingleQuote && i+1 < len(query) && query[i+1] == '\'' {
				b.WriteByte(ch)
				b.WriteByte(query[i+1])
				i++
				continue
			}
			inSingleQuote = !inSingleQuote
			b.WriteByte(ch)
			continue
		}
		if ch == '?' && !inSingleQuote {
			b.WriteByte('$')
			b.WriteString(strconv.Itoa(idx))
			idx++
			continue
		}
		b.WriteByte(ch)
	}
	return b.String()
}

// LiveClassesSchemaDDL returns dialect-accurate DDL statements for SQLite or PostgreSQL.
func LiveClassesSchemaDDL(isPostgres bool) string {
	tsCol := "DATETIME DEFAULT CURRENT_TIMESTAMP"
	if isPostgres {
		tsCol = "TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP"
	}
	floatCol := "REAL DEFAULT 0"
	if isPostgres {
		floatCol = "DOUBLE PRECISION DEFAULT 0"
	}

	return fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS local_school_live_rooms (
			id TEXT PRIMARY KEY,
			tenant_id TEXT DEFAULT 'tenant-root-platform',
			branch_id TEXT DEFAULT 'BR-LHR-01',
			wing_id TEXT DEFAULT 'WNG-LHR-SR',
			room_code TEXT NOT NULL,
			title TEXT NOT NULL,
			room_type TEXT DEFAULT 'scheduled_class',
			host_user_id TEXT DEFAULT '',
			host_name TEXT NOT NULL,
			host_role TEXT DEFAULT 'owner',
			substitute_teacher_id TEXT DEFAULT '',
			substitute_teacher_name TEXT DEFAULT '',
			target_role TEXT DEFAULT 'student',
			target_grade TEXT DEFAULT '',
			target_section TEXT DEFAULT '',
			subject TEXT DEFAULT '',
			timetable_id TEXT DEFAULT '',
			scheduled_date TEXT NOT NULL,
			start_time TEXT DEFAULT '08:00',
			end_time TEXT DEFAULT '08:45',
			status TEXT DEFAULT 'scheduled',
			is_locked INTEGER DEFAULT 0,
			allow_student_mic INTEGER DEFAULT 0,
			allow_student_cam INTEGER DEFAULT 1,
			allow_chat INTEGER DEFAULT 1,
			record_enabled INTEGER DEFAULT 0,
			started_at TEXT DEFAULT '',
			ended_at TEXT DEFAULT '',
			is_synced INTEGER DEFAULT 0,
			created_at %s,
			updated_at %s
		);

		CREATE TABLE IF NOT EXISTS local_school_live_participants (
			id TEXT PRIMARY KEY,
			room_id TEXT NOT NULL,
			tenant_id TEXT DEFAULT 'tenant-root-platform',
			user_id TEXT NOT NULL,
			user_name TEXT NOT NULL,
			role TEXT DEFAULT 'student',
			grade TEXT DEFAULT '',
			is_stealth_observer INTEGER DEFAULT 0,
			joined_at TEXT NOT NULL,
			left_at TEXT DEFAULT '',
			duration_seconds INTEGER DEFAULT 0,
			hand_raised INTEGER DEFAULT 0,
			is_muted_by_host INTEGER DEFAULT 0,
			attendance_marked INTEGER DEFAULT 0,
			is_synced INTEGER DEFAULT 0,
			created_at %s
		);

		CREATE TABLE IF NOT EXISTS local_school_live_recordings (
			id TEXT PRIMARY KEY,
			room_id TEXT NOT NULL,
			tenant_id TEXT DEFAULT 'tenant-root-platform',
			branch_id TEXT DEFAULT 'BR-LHR-01',
			wing_id TEXT DEFAULT 'WNG-LHR-SR',
			title TEXT NOT NULL,
			grade TEXT DEFAULT '',
			subject TEXT DEFAULT '',
			teacher_name TEXT DEFAULT '',
			duration_seconds INTEGER DEFAULT 0,
			file_url TEXT DEFAULT '',
			storage_provider TEXT DEFAULT 'local_vault',
			approval_status TEXT DEFAULT 'pending',
			approved_by TEXT DEFAULT '',
			is_synced INTEGER DEFAULT 0,
			created_at %s
		);

		CREATE TABLE IF NOT EXISTS local_school_live_chat_logs (
			id TEXT PRIMARY KEY,
			room_id TEXT NOT NULL,
			tenant_id TEXT DEFAULT 'tenant-root-platform',
			sender_id TEXT NOT NULL,
			sender_name TEXT NOT NULL,
			sender_role TEXT DEFAULT 'student',
			message TEXT NOT NULL,
			is_pinned INTEGER DEFAULT 0,
			created_at %s
		);

		CREATE TABLE IF NOT EXISTS local_school_live_policies (
			tenant_id TEXT PRIMARY KEY,
			campus_operating_mode TEXT DEFAULT 'hybrid',
			auto_mark_attendance_min_pct INTEGER DEFAULT 60,
			require_face_check_on_join INTEGER DEFAULT 0,
			allow_owner_stealth_observe INTEGER DEFAULT 1,
			allow_principal_stealth_observe INTEGER DEFAULT 0,
			default_allow_student_cam INTEGER DEFAULT 1,
			default_allow_student_chat INTEGER DEFAULT 1,
			fee_defaulter_live_policy TEXT DEFAULT 'banner_warn',
			teacher_late_alert_minutes INTEGER DEFAULT 5,
			role_access_json TEXT NOT NULL,
			operator_overrides_json TEXT NOT NULL,
			updated_by TEXT DEFAULT 'School Owner',
			is_synced INTEGER DEFAULT 0,
			updated_at %s
		);

		CREATE TABLE IF NOT EXISTS local_school_attendance (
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
		);

		CREATE TABLE IF NOT EXISTS local_school_audit_logs (
			id TEXT PRIMARY KEY,
			tenant_id TEXT DEFAULT 'tenant-root-platform',
			branch_id TEXT DEFAULT 'BR-LHR-01',
			wing_id TEXT DEFAULT 'WNG-LHR-SR',
			timestamp TEXT NOT NULL,
			operator_name TEXT NOT NULL,
			operator_role TEXT NOT NULL,
			action_type TEXT NOT NULL,
			category TEXT NOT NULL,
			entity_id TEXT NOT NULL,
			entity_description TEXT,
			details TEXT,
			severity TEXT DEFAULT 'Normal Audit',
			verified_by TEXT,
			ip_address TEXT,
			created_at %s
		);

		CREATE INDEX IF NOT EXISTS idx_school_live_rooms_tenant_date ON local_school_live_rooms (tenant_id, scheduled_date, status);
		CREATE INDEX IF NOT EXISTS idx_school_live_rooms_branch_wing ON local_school_live_rooms (tenant_id, branch_id, wing_id);
		CREATE INDEX IF NOT EXISTS idx_school_live_part_room ON local_school_live_participants (tenant_id, room_id, role);
		CREATE INDEX IF NOT EXISTS idx_school_live_rec_tenant ON local_school_live_recordings (tenant_id, approval_status, created_at);
		CREATE INDEX IF NOT EXISTS idx_school_live_chat_room ON local_school_live_chat_logs (tenant_id, room_id, created_at);
	`, tsCol, tsCol, tsCol, tsCol, tsCol, tsCol, floatCol, tsCol, tsCol)
}

// EnsureLiveClassesSchema creates live-classes tables and indexes on SQLite or PostgreSQL.
func EnsureLiveClassesSchema(db *sql.DB, isPostgres bool) error {
	if db == nil {
		return nil
	}
	ddl := LiveClassesSchemaDDL(isPostgres)
	if !isPostgres {
		_, err := db.Exec(ddl)
		return err
	}
	stmts := strings.Split(ddl, ";")
	for _, stmt := range stmts {
		trimmed := strings.TrimSpace(stmt)
		if trimmed == "" {
			continue
		}
		if _, err := db.Exec(trimmed); err != nil {
			return err
		}
	}
	return nil
}

// DefaultLivePolicy returns the baseline Remote School & Live Classes governance policy.
func DefaultLivePolicy(tenantID string) LivePolicy {
	if strings.TrimSpace(tenantID) == "" {
		tenantID = RootTenantID
	}
	return LivePolicy{
		TenantID:                     tenantID,
		CampusOperatingMode:          "hybrid",
		AutoMarkAttendanceMinPct:     60,
		RequireFaceCheckOnJoin:       false,
		AllowOwnerStealthObserve:     true,
		AllowPrincipalStealthObserve: false,
		DefaultAllowStudentCam:       true,
		DefaultAllowStudentChat:      true,
		FeeDefaulterLivePolicy:       "banner_warn",
		TeacherLateAlertMinutes:      5,
		RoleAccess: map[string]map[string]bool{
			"principal": {
				"enabled":                 true,
				"canHostMeetings":         true,
				"canStartOrOverrideClass": true,
				"canSilentObserve":        false,
				"canAssignLiveSubstitute": true,
				"canMuteOrEndRooms":       true,
				"canApproveRecordings":    true,
			},
			"teacher": {
				"enabled":                     true,
				"canGoLiveTimetable":          true,
				"canScheduleExtraClass":       true,
				"canHostParentPtm":            true,
				"canRecordLecture":            true,
				"canShareScreenAndWhiteboard": true,
				"canCommitVirtualAttendance":  true,
			},
		},
		OperatorOverrides: map[string]LiveAccessGrant{},
		UpdatedBy:         "School Owner",
	}
}

// MergeLivePolicy normalizes partial policy payloads against safe defaults.
func MergeLivePolicy(tenantID string, incoming *LivePolicy) LivePolicy {
	def := DefaultLivePolicy(tenantID)
	if incoming == nil {
		return def
	}
	out := def
	switch incoming.CampusOperatingMode {
	case "on_campus", "hybrid", "full_remote":
		out.CampusOperatingMode = incoming.CampusOperatingMode
	}
	if incoming.AutoMarkAttendanceMinPct >= 10 && incoming.AutoMarkAttendanceMinPct <= 100 {
		out.AutoMarkAttendanceMinPct = incoming.AutoMarkAttendanceMinPct
	}
	out.RequireFaceCheckOnJoin = incoming.RequireFaceCheckOnJoin
	out.AllowOwnerStealthObserve = incoming.AllowOwnerStealthObserve
	out.AllowPrincipalStealthObserve = incoming.AllowPrincipalStealthObserve
	out.DefaultAllowStudentCam = incoming.DefaultAllowStudentCam
	out.DefaultAllowStudentChat = incoming.DefaultAllowStudentChat
	switch incoming.FeeDefaulterLivePolicy {
	case "allow", "banner_warn", "block_require_grace":
		out.FeeDefaulterLivePolicy = incoming.FeeDefaulterLivePolicy
	}
	if incoming.TeacherLateAlertMinutes >= 1 && incoming.TeacherLateAlertMinutes <= 60 {
		out.TeacherLateAlertMinutes = incoming.TeacherLateAlertMinutes
	}
	if incoming.RoleAccess != nil {
		for roleKey, perms := range incoming.RoleAccess {
			if out.RoleAccess[roleKey] == nil {
				out.RoleAccess[roleKey] = map[string]bool{}
			}
			for k, v := range perms {
				out.RoleAccess[roleKey][k] = v
			}
		}
	}
	if incoming.OperatorOverrides != nil {
		for k, v := range incoming.OperatorOverrides {
			out.OperatorOverrides[k] = v
		}
	}
	if strings.TrimSpace(incoming.UpdatedBy) != "" {
		out.UpdatedBy = strings.TrimSpace(incoming.UpdatedBy)
	}
	out.UpdatedAt = incoming.UpdatedAt
	return out
}

// ResolveEffectiveLivePermission computes role-based and time-bound ("Filhal Access") permissions.
func ResolveEffectiveLivePermission(policy LivePolicy, rawRole, userID, actorName string) EffectiveLiveAccess {
	role := strings.ToLower(strings.TrimSpace(rawRole))
	if role == "" {
		role = "owner"
	}

	if role == "owner" || role == "super_admin" || role == "client_admin" || role == "admin" {
		return EffectiveLiveAccess{
			Role:    "owner",
			IsOwner: true,
			Allowed: true,
			Permissions: map[string]bool{
				"enabled":                     true,
				"canHostMeetings":             true,
				"canStartOrOverrideClass":     true,
				"canSilentObserve":            policy.AllowOwnerStealthObserve,
				"canAssignLiveSubstitute":     true,
				"canMuteOrEndRooms":           true,
				"canApproveRecordings":        true,
				"canGoLiveTimetable":          true,
				"canScheduleExtraClass":       true,
				"canHostParentPtm":            true,
				"canRecordLecture":            true,
				"canShareScreenAndWhiteboard": true,
				"canCommitVirtualAttendance":  true,
			},
			Policy: policy,
		}
	}

	if role == "student" || role == "parent" || role == "accountant" || role == "staff" {
		return EffectiveLiveAccess{
			Role:    role,
			IsOwner: false,
			Allowed: true,
			Permissions: map[string]bool{
				"enabled":                     true,
				"canHostMeetings":             false,
				"canStartOrOverrideClass":     false,
				"canSilentObserve":            false,
				"canAssignLiveSubstitute":     false,
				"canMuteOrEndRooms":           false,
				"canApproveRecordings":        false,
				"canGoLiveTimetable":          false,
				"canScheduleExtraClass":       false,
				"canHostParentPtm":            false,
				"canRecordLecture":            false,
				"canShareScreenAndWhiteboard": false,
				"canCommitVirtualAttendance":  false,
			},
			Policy: policy,
		}
	}

	merged := map[string]bool{}
	roleDefaults := policy.RoleAccess["teacher"]
	if role == "principal" {
		roleDefaults = policy.RoleAccess["principal"]
	}
	for k, v := range roleDefaults {
		merged[k] = v
	}

	var matched *LiveAccessGrant
	uidTrim := strings.TrimSpace(userID)
	nameLower := strings.ToLower(strings.TrimSpace(actorName))
	if policy.OperatorOverrides != nil {
		if uidTrim != "" {
			if g, ok := policy.OperatorOverrides[uidTrim]; ok {
				copyGrant := g
				matched = &copyGrant
			}
		}
		if matched == nil && nameLower != "" {
			for _, g := range policy.OperatorOverrides {
				if strings.ToLower(strings.TrimSpace(g.UserName)) == nameLower {
					copyGrant := g
					matched = &copyGrant
					break
				}
			}
		}
	}

	overrideActive := false
	overrideExpired := false
	expiresAt := ""

	if matched != nil {
		exp := strings.TrimSpace(matched.ExpiresAt)
		expired := false
		if exp != "" {
			if parsed, err := parseISOTime(exp); err == nil && !parsed.After(time.Now().UTC()) {
				expired = true
			}
		}
		if expired {
			overrideExpired = true
		} else {
			overrideActive = true
			expiresAt = exp
			for k, v := range matched.Permissions {
				merged[k] = v
			}
			merged["enabled"] = matched.Enabled
		}
	}

	if role == "principal" && !policy.AllowPrincipalStealthObserve {
		merged["canSilentObserve"] = false
	}

	return EffectiveLiveAccess{
		Role:            role,
		IsOwner:         false,
		Allowed:         merged["enabled"],
		OverrideActive:  overrideActive,
		OverrideExpired: overrideExpired,
		ExpiresAt:       expiresAt,
		Permissions:     merged,
		Policy:          policy,
	}
}

func parseISOTime(raw string) (time.Time, error) {
	if t, err := time.Parse(time.RFC3339Nano, raw); err == nil {
		return t.UTC(), nil
	}
	return time.Parse(time.RFC3339, raw)
}

// ParseLivePolicyJSON unmarshals roleAccess & operatorOverrides safely.
func ParseLivePolicyJSON(roleAccessRaw, overridesRaw string, base LivePolicy) LivePolicy {
	if strings.TrimSpace(roleAccessRaw) != "" {
		var parsed map[string]map[string]bool
		if json.Unmarshal([]byte(roleAccessRaw), &parsed) == nil && parsed != nil {
			for roleKey, perms := range parsed {
				if base.RoleAccess[roleKey] == nil {
					base.RoleAccess[roleKey] = map[string]bool{}
				}
				for k, v := range perms {
					base.RoleAccess[roleKey][k] = v
				}
			}
		}
	}
	if strings.TrimSpace(overridesRaw) != "" {
		var parsed map[string]LiveAccessGrant
		if json.Unmarshal([]byte(overridesRaw), &parsed) == nil && parsed != nil {
			base.OperatorOverrides = parsed
		}
	}
	return base
}

// NormalizeSafeMediaURL ensures recording URLs use safe relative paths or http/https schemes.
func NormalizeSafeMediaURL(raw string) string {
	val := strings.TrimSpace(raw)
	if val == "" {
		return ""
	}
	if strings.HasPrefix(val, "/") {
		if len(val) > 500 {
			return val[:500]
		}
		return val
	}
	u, err := url.Parse(val)
	if err != nil {
		return ""
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme == "http" || scheme == "https" {
		s := u.String()
		if len(s) > 500 {
			return s[:500]
		}
		return s
	}
	return ""
}

// NormalizeGradeToken normalizes "Class 10-A" / "Grade 10" into a comparable lowercase token.
func NormalizeGradeToken(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = strings.TrimPrefix(s, "class ")
	s = strings.TrimPrefix(s, "grade ")
	fields := strings.Fields(s)
	return strings.Join(fields, " ")
}

// GradesMatchScope verifies whether a student's class matches a room's targetGrade.
func GradesMatchScope(studentGradeRaw, roomGradeRaw string) bool {
	roomNorm := NormalizeGradeToken(roomGradeRaw)
	if roomNorm == "" || roomNorm == "all" || roomNorm == "all classes" || roomNorm == "campus-wide" {
		return true
	}
	stuNorm := NormalizeGradeToken(studentGradeRaw)
	if stuNorm == "" {
		return false
	}
	if stuNorm == roomNorm {
		return true
	}
	if strings.Contains(roomNorm, "-") {
		return stuNorm == roomNorm
	}
	stuBase := strings.TrimSpace(strings.Split(stuNorm, "-")[0])
	roomBase := strings.TrimSpace(strings.Split(roomNorm, "-")[0])
	return stuBase == roomBase
}
