package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"
)

const defaultSchoolReminderTemplateGo = "Dear {{guardianName}}, this is a fee reminder from {{schoolName}} for {{studentName}} ({{grade}}). Pending balance: PKR {{dueAmount}}. Please clear the dues at your earliest convenience."

// registerSchoolRolloverRemindersHTTPRoutesGo wires Step 3.4 transactional academic year
// rollover (batch student promotion) and real automated fee-defaulter reminders (PostgreSQL & SQLite parity).
func registerSchoolRolloverRemindersHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/students/promote-batch", handleSchoolStudentsPromoteBatchGo)
	mux.HandleFunc("/api/school/students/promotions", handleSchoolStudentsPromotionsHistoryGo)
	mux.HandleFunc("/api/school/fees/defaulters", handleSchoolFeesDefaultersGo)
	mux.HandleFunc("/api/school/fees/reminders/schedule", handleSchoolFeeReminderScheduleGo)
	mux.HandleFunc("/api/school/fees/reminders/dispatch", handleSchoolFeeReminderDispatchGo)
	mux.HandleFunc("/api/school/fees/reminders/logs", handleSchoolFeeReminderLogsGo)
}

func ensureSchoolRolloverReminderSchemaGo(db *sql.DB) {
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
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_promotion_batches (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			from_session VARCHAR(64) NOT NULL DEFAULT '', to_session VARCHAR(64) NOT NULL DEFAULT '',
			from_grade VARCHAR(128) DEFAULT '', to_grade VARCHAR(128) DEFAULT '', to_section VARCHAR(64) DEFAULT '',
			action VARCHAR(32) NOT NULL DEFAULT 'promote', carry_forward_dues INTEGER DEFAULT 1,
			students_count INTEGER DEFAULT 0, total_carried_due %s DEFAULT 0, graduated_count INTEGER DEFAULT 0,
			executed_by VARCHAR(255) DEFAULT 'School Owner', executed_by_role VARCHAR(64) DEFAULT 'owner',
			notes TEXT DEFAULT '', created_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_promotion_logs (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			batch_id VARCHAR(128) NOT NULL, branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR', student_id VARCHAR(128) NOT NULL,
			roll_no VARCHAR(64) DEFAULT '', student_name VARCHAR(255) DEFAULT '',
			from_grade VARCHAR(128) DEFAULT '', from_section VARCHAR(64) DEFAULT '',
			to_grade VARCHAR(128) DEFAULT '', to_section VARCHAR(64) DEFAULT '',
			action VARCHAR(32) NOT NULL DEFAULT 'promote', previous_due_bakaya %s DEFAULT 0,
			unpaid_fees_added %s DEFAULT 0, carried_due_bakaya %s DEFAULT 0,
			previous_fee_amount %s DEFAULT 0, new_fee_amount %s DEFAULT 0,
			alumni_id VARCHAR(128) DEFAULT '', created_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, numType, numType, numType, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_fee_reminder_schedules (
			tenant_id VARCHAR(128) PRIMARY KEY, branch_id VARCHAR(128) NOT NULL DEFAULT 'ALL',
			wing_id VARCHAR(128) NOT NULL DEFAULT 'ALL', enabled INTEGER DEFAULT 0,
			channel VARCHAR(32) NOT NULL DEFAULT 'WHATSAPP', day_of_month INTEGER DEFAULT 10,
			min_due_amount %s DEFAULT 1, cooldown_days INTEGER DEFAULT 7,
			message_template TEXT DEFAULT '', last_run_at VARCHAR(64) DEFAULT '',
			last_run_summary_json TEXT DEFAULT '{}', updated_by VARCHAR(255) DEFAULT 'School Owner',
			updated_at %s
		)`, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_fee_reminder_logs (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			batch_id VARCHAR(128) NOT NULL, branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
			wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR', student_id VARCHAR(128) NOT NULL,
			roll_no VARCHAR(64) DEFAULT '', student_name VARCHAR(255) DEFAULT '', grade VARCHAR(128) DEFAULT '',
			recipient VARCHAR(255) DEFAULT '', channel VARCHAR(32) NOT NULL DEFAULT 'WHATSAPP',
			due_amount %s DEFAULT 0, status VARCHAR(32) NOT NULL DEFAULT 'FAILED',
			provider VARCHAR(64) DEFAULT '', provider_message_id VARCHAR(255) DEFAULT '',
			error_code VARCHAR(64) DEFAULT '', error_message TEXT DEFAULT '',
			triggered_by VARCHAR(255) DEFAULT 'School Owner', triggered_by_role VARCHAR(64) DEFAULT 'owner',
			created_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, tsType),
	}
	for _, s := range stmts {
		_, _ = db.Exec(s)
	}
}

func renderSchoolFeeReminderTemplateGo(tpl, studentName, guardianName, grade, rollNo, schoolName string, due float64) string {
	base := strings.TrimSpace(tpl)
	if base == "" {
		base = defaultSchoolReminderTemplateGo
	}
	if strings.TrimSpace(studentName) == "" {
		studentName = "Student"
	}
	if strings.TrimSpace(guardianName) == "" {
		guardianName = "Parent/Guardian"
	}
	if strings.TrimSpace(schoolName) == "" {
		schoolName = "School Accounts Office"
	}
	r := strings.NewReplacer(
		"{{studentName}}", studentName,
		"{{guardianName}}", guardianName,
		"{{grade}}", grade,
		"{{rollNo}}", rollNo,
		"{{dueAmount}}", fmt.Sprintf("%.2f", due),
		"{{schoolName}}", schoolName,
	)
	return r.Replace(base)
}

func handleSchoolStudentsPromoteBatchGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if !isSchoolNormRoleAllowedGo(role, "principal") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only Owner or Principal can run batch student promotion.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	scope := resolveSchoolScope(r, "", "")
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolRolloverReminderSchemaGo(db)
	ensureSchoolNormalizedWorkspaceSchemaGo(db)

	var body struct {
		FromSession           string   `json:"fromSession"`
		ToSession             string   `json:"toSession"`
		FromGrade             string   `json:"fromGrade"`
		ToGrade               string   `json:"toGrade"`
		ToSection             string   `json:"toSection"`
		Action                string   `json:"action"`
		StudentIDs            []string `json:"studentIds"`
		CarryForwardDueBakaya *bool    `json:"carryForwardDueBakaya"`
		NewMonthlyFee         *float64 `json:"newMonthlyFee"`
		DryRun                bool     `json:"dryRun"`
		Notes                 string   `json:"notes"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	action := strings.ToLower(strings.TrimSpace(body.Action))
	if action == "" {
		action = "promote"
	}
	if action != "promote" && action != "retain" && action != "graduate" {
		writePhase3Error(w, http.StatusBadRequest, "INVALID_ACTION", "action must be promote, retain, or graduate.")
		return
	}
	if action == "promote" && strings.TrimSpace(body.ToGrade) == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "toGrade is required when promoting students.")
		return
	}
	if len(body.StudentIDs) == 0 && strings.TrimSpace(body.FromGrade) == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Provide studentIds or fromGrade.")
		return
	}
	carryForward := true
	if body.CarryForwardDueBakaya != nil {
		carryForward = *body.CarryForwardDueBakaya
	}

	args := []interface{}{tid}
	where := "tenant_id = ? AND UPPER(COALESCE(status, 'ACTIVE')) = 'ACTIVE'"
	if scope.BranchFilter != "" {
		where += " AND branch_id = ?"
		args = append(args, scope.BranchFilter)
	}
	if scope.WingFilter != "" {
		where += " AND wing_id = ?"
		args = append(args, scope.WingFilter)
	}
	if strings.TrimSpace(body.FromGrade) != "" && len(body.StudentIDs) == 0 {
		where += " AND LOWER(TRIM(COALESCE(grade, ''))) = LOWER(?)"
		args = append(args, strings.TrimSpace(body.FromGrade))
	}

	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, COALESCE(roll_no,''), COALESCE(full_name,''), COALESCE(grade,''), COALESCE(section,'A'), COALESCE(branch_id,'BR-LHR-01'), COALESCE(wing_id,'WNG-LHR-SR'), COALESCE(fee_amount,0), COALESCE(due_bakaya,0) FROM local_school_students WHERE `+where), args...)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	type stuCandidate struct {
		id, roll, name, grade, section, branch, wing string
		fee, due                                     float64
	}
	idFilter := map[string]bool{}
	for _, s := range body.StudentIDs {
		if t := strings.TrimSpace(s); t != "" {
			idFilter[t] = true
		}
	}
	var candidates []stuCandidate
	for rows.Next() {
		var c stuCandidate
		if rows.Scan(&c.id, &c.roll, &c.name, &c.grade, &c.section, &c.branch, &c.wing, &c.fee, &c.due) == nil {
			if len(idFilter) > 0 && !idFilter[c.id] {
				continue
			}
			candidates = append(candidates, c)
		}
	}
	rows.Close()
	if len(candidates) == 0 {
		writePhase3Error(w, http.StatusNotFound, "NO_ELIGIBLE_STUDENTS", "No active students matched criteria.")
		return
	}

	batchID := makeSchoolNormIDGo("PROMO", "")
	nowIso := time.Now().UTC().Format(time.RFC3339)
	totalCarried := 0.0
	gradCount := 0

	if body.DryRun {
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "dryRun": true, "tenantId": tid, "studentsCount": len(candidates), "action": action,
		})
		return
	}

	tx, err := db.BeginTx(context.Background(), nil)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "TX_ERROR", err.Error())
		return
	}
	defer func() { _ = tx.Rollback() }()

	for _, c := range candidates {
		var unpaid float64
		if carryForward {
			_ = tx.QueryRow(rebindSchoolNormSQLGo(`SELECT COALESCE(SUM(CASE WHEN total - COALESCE(paid_amount,0) > 0 THEN total - COALESCE(paid_amount,0) ELSE 0 END), 0) FROM local_school_fees WHERE tenant_id = ? AND student_id = ? AND UPPER(COALESCE(status,'')) IN ('PENDING','OVERDUE','PARTIAL')`), tid, c.id).Scan(&unpaid)
		}
		carried := 0.0
		if carryForward {
			carried = math.Round((c.due+unpaid)*100) / 100
		}
		targetGrade := c.grade
		if action == "promote" {
			targetGrade = strings.TrimSpace(body.ToGrade)
		} else if action == "graduate" {
			targetGrade = "Graduated"
			gradCount++
		}
		targetSec := c.section
		if strings.TrimSpace(body.ToSection) != "" {
			targetSec = strings.TrimSpace(body.ToSection)
		}
		nextFee := c.fee
		if body.NewMonthlyFee != nil && *body.NewMonthlyFee >= 0 {
			nextFee = *body.NewMonthlyFee
		}
		nextStatus := "ACTIVE"
		if action == "graduate" {
			nextStatus = "GRADUATED"
		}
		nextFeeStatus := "PAID"
		if carried > 0 {
			nextFeeStatus = "PENDING"
		}
		totalCarried = math.Round((totalCarried+carried)*100) / 100

		_, _ = tx.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_students SET grade = ?, section = ?, fee_amount = ?, due_bakaya = ?, fee_status = ?, status = ? WHERE tenant_id = ? AND id = ?`),
			targetGrade, targetSec, nextFee, carried, nextFeeStatus, nextStatus, tid, c.id)

		if carryForward && unpaid > 0 {
			_, _ = tx.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_fees SET status = 'CARRIED_FORWARD' WHERE tenant_id = ? AND student_id = ? AND UPPER(COALESCE(status,'')) IN ('PENDING','OVERDUE','PARTIAL')`), tid, c.id)
		}

		alumniID := ""
		if action == "graduate" {
			alumniID = "ALM-" + c.id
			_, _ = tx.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_alumni (id, tenant_id, branch_id, wing_id, name, roll_no, batch_year, matric_class, slc_number, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO NOTHING`),
				alumniID, tid, c.branch, c.wing, c.name, c.roll, strValOrGo(body.ToSession, fmt.Sprintf("%d", time.Now().Year())), c.grade, "SLC-"+c.roll, nowIso)
		}

		_, _ = tx.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_promotion_logs (id, tenant_id, batch_id, branch_id, wing_id, student_id, roll_no, student_name, from_grade, from_section, to_grade, to_section, action, previous_due_bakaya, unpaid_fees_added, carried_due_bakaya, previous_fee_amount, new_fee_amount, alumni_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
			makeSchoolNormIDGo("PLOG", ""), tid, batchID, c.branch, c.wing, c.id, c.roll, c.name, c.grade, c.section, targetGrade, targetSec, action, c.due, unpaid, carried, c.fee, nextFee, alumniID, nowIso)
	}

	cfInt := 0
	if carryForward {
		cfInt = 1
	}
	_, _ = tx.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_promotion_batches (id, tenant_id, branch_id, wing_id, from_session, to_session, from_grade, to_grade, to_section, action, carry_forward_dues, students_count, total_carried_due, graduated_count, executed_by_role, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
		batchID, tid, strValOrGo(scope.WriteBranchID, "BR-LHR-01"), strValOrGo(scope.WriteWingID, "WNG-LHR-SR"),
		body.FromSession, body.ToSession, body.FromGrade, body.ToGrade, body.ToSection, action, cfInt, len(candidates), totalCarried, gradCount, role, body.Notes, nowIso)

	if err := tx.Commit(); err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "TX_COMMIT_ERROR", err.Error())
		return
	}
	writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
		"ok": true, "tenantId": tid,
		"batch": map[string]interface{}{
			"id": batchID, "action": action, "studentsCount": len(candidates), "totalCarriedDue": totalCarried, "graduatedCount": gradCount,
		},
	})
}

func handleSchoolStudentsPromotionsHistoryGo(w http.ResponseWriter, r *http.Request) {
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if !isSchoolNormRoleAllowedGo(resolveSchoolUserRole(r), "principal") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only Owner or Principal can view promotion history.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolRolloverReminderSchemaGo(db)
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, from_session, to_session, action, students_count, total_carried_due, graduated_count FROM local_school_promotion_batches WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50`), tid)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()
	batches := []map[string]interface{}{}
	for rows.Next() {
		var id, fs, ts, act string
		var sc, gc int
		var tcd float64
		if rows.Scan(&id, &fs, &ts, &act, &sc, &tcd, &gc) == nil {
			batches = append(batches, map[string]interface{}{"id": id, "fromSession": fs, "toSession": ts, "action": act, "studentsCount": sc, "totalCarriedDue": tcd, "graduatedCount": gc})
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "batches": batches})
}

func handleSchoolFeesDefaultersGo(w http.ResponseWriter, r *http.Request) {
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if !isSchoolNormRoleAllowedGo(resolveSchoolUserRole(r), "principal", "accountant") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to inspect fee defaulters.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, COALESCE(roll_no,''), COALESCE(full_name,''), COALESCE(grade,''), COALESCE(phone,''), COALESCE(due_bakaya,0) FROM local_school_students WHERE tenant_id = ? AND UPPER(COALESCE(status,'ACTIVE')) = 'ACTIVE' AND COALESCE(due_bakaya,0) > 0 LIMIT 200`), tid)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()
	list := []map[string]interface{}{}
	total := 0.0
	for rows.Next() {
		var id, roll, name, grade, phone string
		var due float64
		if rows.Scan(&id, &roll, &name, &grade, &phone, &due) == nil {
			total += due
			list = append(list, map[string]interface{}{"studentId": id, "rollNo": roll, "studentName": name, "grade": grade, "phone": phone, "totalDue": due})
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "count": len(list), "totalArrears": total, "defaulters": list})
}

func handleSchoolFeeReminderScheduleGo(w http.ResponseWriter, r *http.Request) {
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolRolloverReminderSchemaGo(db)
	if r.Method == http.MethodPut {
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only Owner or Principal can update reminder schedule.")
			return
		}
		var b map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&b)
		ch := strings.ToUpper(strValOrGo(b["channel"], "WHATSAPP"))
		if ch != "WHATSAPP" && ch != "SMS" && ch != "EMAIL" {
			writePhase3Error(w, http.StatusBadRequest, "INVALID_CHANNEL", "channel must be WHATSAPP, SMS, or EMAIL.")
			return
		}
		enabled := 0
		if v, ok := b["enabled"].(bool); ok && v {
			enabled = 1
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_fee_reminder_schedules (tenant_id, enabled, channel, min_due_amount, message_template, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id) DO UPDATE SET enabled = excluded.enabled, channel = excluded.channel, min_due_amount = excluded.min_due_amount, message_template = excluded.message_template, updated_at = excluded.updated_at`),
			tid, enabled, ch, floatValGo(b["minDueAmount"]), strValOrGo(b["messageTemplate"], defaultSchoolReminderTemplateGo), time.Now().UTC().Format(time.RFC3339))
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "channel": ch, "enabled": enabled == 1})
		return
	}
	if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized.")
		return
	}
	var enabled int
	var ch, tpl, lastRun string
	var minDue float64
	_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COALESCE(enabled,0), COALESCE(channel,'WHATSAPP'), COALESCE(min_due_amount,1), COALESCE(message_template,''), COALESCE(last_run_at,'') FROM local_school_fee_reminder_schedules WHERE tenant_id = ?`), tid).Scan(&enabled, &ch, &minDue, &tpl, &lastRun)
	if ch == "" {
		ch = "WHATSAPP"
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok": true, "tenantId": tid,
		"schedule": map[string]interface{}{"enabled": enabled == 1, "channel": ch, "minDueAmount": minDue, "messageTemplate": tpl, "lastRunAt": lastRun},
	})
}

func handleSchoolFeeReminderDispatchGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if !isSchoolNormRoleAllowedGo(resolveSchoolUserRole(r), "principal", "accountant") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to dispatch fee reminders.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolRolloverReminderSchemaGo(db)
	var b map[string]interface{}
	_ = json.NewDecoder(r.Body).Decode(&b)
	channel := strings.ToUpper(strValOrGo(b["channel"], "WHATSAPP"))
	if channel != "WHATSAPP" && channel != "SMS" && channel != "EMAIL" {
		writePhase3Error(w, http.StatusBadRequest, "INVALID_CHANNEL", "channel must be WHATSAPP, SMS, or EMAIL.")
		return
	}
	batchID := makeSchoolNormIDGo("FREM", "")
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, COALESCE(roll_no,''), COALESCE(full_name,''), COALESCE(guardian_name,''), COALESCE(grade,''), COALESCE(phone,''), COALESCE(guardian_email,''), COALESCE(due_bakaya,0) FROM local_school_students WHERE tenant_id = ? AND UPPER(COALESCE(status,'ACTIVE')) = 'ACTIVE' AND COALESCE(due_bakaya,0) > 0 LIMIT 100`), tid)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()
	sent, failed, uncfg := 0, 0, 0
	tpl := strValOrGo(b["messageTemplate"], defaultSchoolReminderTemplateGo)
	for rows.Next() {
		var sid, roll, name, guard, grade, phone, email string
		var due float64
		if rows.Scan(&sid, &roll, &name, &guard, &grade, &phone, &email, &due) != nil {
			continue
		}
		recipient := phone
		if channel == "EMAIL" {
			recipient = email
		}
		if strings.TrimSpace(recipient) == "" {
			continue
		}
		msg := renderSchoolFeeReminderTemplateGo(tpl, name, guard, grade, roll, "School Accounts Office", due)
		res := dispatchNotificationMessageGo(r.Context(), db, channel, "CUSTOMER", tid, batchID, recipient, guard, "Fee Reminder - "+name, msg, "SCHOOL_FEE_REMINDER", "", "en_US", "", sid, due)
		status := "FAILED"
		if res.OK {
			status = "SENT"
			sent++
		} else {
			failed++
			if res.Code == "PROVIDER_NOT_CONFIGURED" || res.HTTPStatus == http.StatusServiceUnavailable {
				uncfg++
			}
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_fee_reminder_logs (id, tenant_id, batch_id, student_id, roll_no, student_name, grade, recipient, channel, due_amount, status, error_code, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
			makeSchoolNormIDGo("FRL", ""), tid, batchID, sid, roll, name, grade, recipient, channel, due, status, res.Code, res.Message, time.Now().UTC().Format(time.RFC3339))
	}
	code := http.StatusOK
	if sent == 0 && failed > 0 && uncfg == failed {
		code = http.StatusServiceUnavailable
	}
	writePhase3JSON(w, code, map[string]interface{}{
		"ok": sent > 0 || failed == 0, "tenantId": tid, "batchId": batchID, "channel": channel, "sentCount": sent, "failedCount": failed,
	})
}

func handleSchoolFeeReminderLogsGo(w http.ResponseWriter, r *http.Request) {
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if !isSchoolNormRoleAllowedGo(resolveSchoolUserRole(r), "principal", "accountant") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolRolloverReminderSchemaGo(db)
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, batch_id, student_id, channel, due_amount, status, COALESCE(error_code,'') FROM local_school_fee_reminder_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100`), tid)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()
	logs := []map[string]interface{}{}
	for rows.Next() {
		var id, bid, sid, ch, st, ec string
		var due float64
		if rows.Scan(&id, &bid, &sid, &ch, &due, &st, &ec) == nil {
			logs = append(logs, map[string]interface{}{"id": id, "batchId": bid, "studentId": sid, "channel": ch, "dueAmount": due, "status": st, "errorCode": ec})
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "logs": logs})
}
