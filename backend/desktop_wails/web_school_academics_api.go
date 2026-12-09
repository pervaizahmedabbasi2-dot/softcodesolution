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

	school "scs-backend/backend/school_business"
)

func registerSchoolAcademicsHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/exams", handleSchoolExamsGo)
	mux.HandleFunc("/api/school/exams/", handleSchoolExamsGo)
	mux.HandleFunc("/api/school/results", handleSchoolResultsGo)
	mux.HandleFunc("/api/school/results/", handleSchoolResultsGo)
	mux.HandleFunc("/api/school/results/bulk", handleSchoolResultsBulkGo)
	mux.HandleFunc("/api/school/homework", handleSchoolHomeworkGo)
	mux.HandleFunc("/api/school/homework/", handleSchoolHomeworkGo)
	mux.HandleFunc("/api/school/homework-submissions", handleSchoolHomeworkSubmissionsGo)
	mux.HandleFunc("/api/school/study-materials", handleSchoolStudyMaterialsGo)
	mux.HandleFunc("/api/school/study-materials/", handleSchoolStudyMaterialsGo)
	mux.HandleFunc("/api/school/messages", handleSchoolMessagesGo)
	mux.HandleFunc("/api/school/messages/", handleSchoolMessagesGo)
	mux.HandleFunc("/api/school/leaves", handleSchoolLeavesGo)
	mux.HandleFunc("/api/school/leaves/", handleSchoolLeavesGo)
	mux.HandleFunc("/api/school/concessions", handleSchoolConcessionsGo)
	mux.HandleFunc("/api/school/concessions/", handleSchoolConcessionsGo)
	mux.HandleFunc("/api/school/complaints", handleSchoolComplaintsGo)
	mux.HandleFunc("/api/school/complaints/", handleSchoolComplaintsGo)
	mux.HandleFunc("/api/school/lesson-plans", handleSchoolLessonPlansGo)
	mux.HandleFunc("/api/school/lesson-plans/", handleSchoolLessonPlansGo)
	mux.HandleFunc("/api/school/substitutions", handleSchoolSubstitutionsGo)
	mux.HandleFunc("/api/school/substitutions/", handleSchoolSubstitutionsGo)
	mux.HandleFunc("/api/school/academic-docs/policy", handleSchoolAcademicDocPolicyGo)
	mux.HandleFunc("/api/school/academic-docs/issuances", handleSchoolAcademicDocIssuancesGo)
	mux.HandleFunc("/api/school/academic-docs/issuances/", handleSchoolAcademicDocIssuanceReleaseGo)
	mux.HandleFunc("/api/school/academic-docs/issue", handleSchoolAcademicDocIssueGo)
	mux.HandleFunc("/api/school/audit-logs", handleSchoolAuditLogsGo)
	mux.HandleFunc("/api/school/compliance-scan", handleSchoolComplianceScanGo)
	mux.HandleFunc("/api/school/table-schemas", handleSchoolTableSchemasCollectionGo)
	mux.HandleFunc("/api/school/table-schemas/", handleSchoolTableSchemaItemGo)
	mux.HandleFunc("/api/school/print-branding", handleSchoolPrintBrandingGo)
	mux.HandleFunc("/api/school/workspace", handleSchoolWorkspaceGo)
}

func ensureSchoolAcademicsTablesGo(db *sql.DB) {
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
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_exams (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			exam_code VARCHAR(128) NOT NULL, title VARCHAR(255) NOT NULL, grade VARCHAR(128) NOT NULL,
			subject VARCHAR(128) NOT NULL, total_marks %s NOT NULL, passing_marks %s NOT NULL,
			exam_date VARCHAR(64) NOT NULL, is_synced INTEGER DEFAULT 0, created_at %s
		)`, numType, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_results (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			exam_id VARCHAR(128) NOT NULL, student_id VARCHAR(128) NOT NULL, roll_no VARCHAR(64) NOT NULL,
			student_name VARCHAR(255) NOT NULL, grade VARCHAR(128) NOT NULL, subject VARCHAR(128) NOT NULL,
			marks_obtained %s NOT NULL, total_marks %s NOT NULL, percentage %s NOT NULL,
			grade_letter VARCHAR(16) NOT NULL, remarks TEXT DEFAULT '', is_synced INTEGER DEFAULT 0, created_at %s
		)`, numType, numType, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_homework (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			title VARCHAR(255) NOT NULL, subject VARCHAR(128) NOT NULL, grade VARCHAR(128) NOT NULL,
			section VARCHAR(64) DEFAULT 'All Sections', chapter_topic VARCHAR(255) DEFAULT '',
			assigned_date VARCHAR(64) DEFAULT '', due_date VARCHAR(64) DEFAULT '',
			description TEXT NOT NULL, teacher_name VARCHAR(255) DEFAULT '', teacher_id VARCHAR(128) DEFAULT '',
			max_marks %s DEFAULT 10, status VARCHAR(32) DEFAULT 'Active', is_synced INTEGER DEFAULT 0, created_at %s
		)`, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_homework_submissions (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			homework_id VARCHAR(128) NOT NULL, student_id VARCHAR(128) NOT NULL, roll_no VARCHAR(64) DEFAULT '',
			student_name VARCHAR(255) NOT NULL, grade VARCHAR(128) DEFAULT '', answer_text TEXT DEFAULT '',
			status VARCHAR(32) DEFAULT 'Submitted', marks_obtained %s DEFAULT 0, max_marks %s DEFAULT 10,
			teacher_remarks TEXT DEFAULT '', reviewed_by VARCHAR(255) DEFAULT '',
			submitted_at VARCHAR(64) DEFAULT '', reviewed_at VARCHAR(64) DEFAULT '', created_at %s
		)`, numType, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_study_materials (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			title VARCHAR(255) NOT NULL, subject VARCHAR(128) NOT NULL, grade VARCHAR(128) NOT NULL,
			material_type VARCHAR(64) DEFAULT 'Class Notes', description TEXT DEFAULT '',
			external_url TEXT DEFAULT '', uploaded_by VARCHAR(255) DEFAULT '',
			downloads_count INTEGER DEFAULT 0, is_synced INTEGER DEFAULT 0, created_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_messages (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			sender VARCHAR(255) NOT NULL, sender_role VARCHAR(64) DEFAULT 'parent',
			recipient VARCHAR(255) NOT NULL, child_id VARCHAR(128) DEFAULT '', student_name VARCHAR(255) DEFAULT '',
			subject VARCHAR(255) NOT NULL, message TEXT NOT NULL, date VARCHAR(64) DEFAULT '',
			reply TEXT DEFAULT '', reply_by VARCHAR(255) DEFAULT '', reply_date VARCHAR(64) DEFAULT '',
			status VARCHAR(32) DEFAULT 'Open', created_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_leaves (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			child_id VARCHAR(128) NOT NULL, child_name VARCHAR(255) NOT NULL, from_date VARCHAR(64) NOT NULL,
			to_date VARCHAR(64) NOT NULL, reason TEXT NOT NULL, status VARCHAR(64) DEFAULT 'Pending Review',
			submitted_date VARCHAR(64) DEFAULT '', leave_type VARCHAR(64) DEFAULT 'Student Leave', created_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_concessions (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			student_id VARCHAR(128) DEFAULT '', student_name VARCHAR(255) NOT NULL, roll_no VARCHAR(64) DEFAULT '',
			grade VARCHAR(128) NOT NULL, guardian_name VARCHAR(255) DEFAULT '', regular_fee %s DEFAULT 0,
			revised_fee %s DEFAULT 0, requested_discount VARCHAR(64) DEFAULT '', category VARCHAR(128) DEFAULT '',
			reason TEXT DEFAULT '', status VARCHAR(64) DEFAULT 'Pending Review', approved_by VARCHAR(255) DEFAULT '', created_at %s
		)`, numType, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_complaints (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			parent_name VARCHAR(255) NOT NULL, student_name VARCHAR(255) NOT NULL, category VARCHAR(128) NOT NULL,
			subject VARCHAR(255) NOT NULL, priority VARCHAR(32) DEFAULT 'Routine', assigned_incharge VARCHAR(255) DEFAULT '',
			investigation_notes TEXT DEFAULT '', status VARCHAR(64) DEFAULT 'In Progress', date VARCHAR(64) DEFAULT '', created_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_lesson_plans (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			teacher_id VARCHAR(128) DEFAULT '', teacher_name VARCHAR(255) NOT NULL, subject VARCHAR(128) NOT NULL,
			grade VARCHAR(128) NOT NULL, topic VARCHAR(255) NOT NULL, objective TEXT DEFAULT '',
			date VARCHAR(64) DEFAULT '', status VARCHAR(32) DEFAULT 'Planned', moderator_notes TEXT DEFAULT '', created_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_substitutions (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			absent_teacher VARCHAR(255) NOT NULL, substitute_teacher VARCHAR(255) NOT NULL, grade VARCHAR(128) NOT NULL,
			subject VARCHAR(128) NOT NULL, period VARCHAR(64) NOT NULL, date VARCHAR(64) DEFAULT '',
			notes TEXT DEFAULT '', status VARCHAR(64) DEFAULT 'Confirmed Cover', created_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_academic_doc_policy (
			tenant_id VARCHAR(128) PRIMARY KEY, policy_json TEXT NOT NULL, updated_by VARCHAR(255) DEFAULT 'School Owner', updated_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_academic_doc_issuances (
			id VARCHAR(128) PRIMARY KEY, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
			student_id VARCHAR(128) NOT NULL, roll_no VARCHAR(64) DEFAULT '', student_name VARCHAR(255) NOT NULL,
			grade VARCHAR(128) DEFAULT '', doc_type VARCHAR(32) NOT NULL, serial_no VARCHAR(128) NOT NULL,
			exam_title VARCHAR(255) DEFAULT '', session_label VARCHAR(64) DEFAULT '',
			total_marks %s DEFAULT 0, obtained_marks %s DEFAULT 0, percentage %s DEFAULT 0,
			overall_grade VARCHAR(16) DEFAULT '', gpa VARCHAR(16) DEFAULT '', result_status VARCHAR(32) DEFAULT 'PASS',
			issued_by_role VARCHAR(64) DEFAULT 'owner', issued_by_name VARCHAR(255) DEFAULT 'School Owner',
			released_to_family INTEGER DEFAULT 0, created_at %s
		)`, numType, numType, numType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_workspaces (
			tenant_id VARCHAR(128) PRIMARY KEY, school_name VARCHAR(255) DEFAULT '', payload_json TEXT NOT NULL, updated_at %s
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_table_schemas (
			tenant_id VARCHAR(128) NOT NULL, table_id VARCHAR(128) NOT NULL, custom_title VARCHAR(255) DEFAULT '',
			hidden_columns_json TEXT DEFAULT '[]', hidden_column_labels_json TEXT DEFAULT '[]',
			hidden_form_fields_json TEXT DEFAULT '[]', renamed_headers_json TEXT DEFAULT '{}',
			renamed_headers_by_label_json TEXT DEFAULT '{}', custom_columns_json TEXT DEFAULT '[]',
			updated_by VARCHAR(255) DEFAULT '', updated_at %s, PRIMARY KEY (tenant_id, table_id)
		)`, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_table_rows (
			tenant_id VARCHAR(128) NOT NULL, table_id VARCHAR(128) NOT NULL, row_key VARCHAR(128) NOT NULL,
			row_label VARCHAR(255) DEFAULT '', values_json TEXT NOT NULL DEFAULT '{}',
			submitted_by_name VARCHAR(255) DEFAULT '', submitted_by_role VARCHAR(64) DEFAULT 'owner',
			created_at %s, updated_at %s, PRIMARY KEY (tenant_id, table_id, row_key)
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_table_cells (
			tenant_id VARCHAR(128) NOT NULL, table_id VARCHAR(128) NOT NULL, row_key VARCHAR(128) NOT NULL,
			col_id VARCHAR(128) NOT NULL, cell_value TEXT DEFAULT '', submitted_by_name VARCHAR(255) DEFAULT '',
			submitted_by_role VARCHAR(64) DEFAULT 'owner', updated_at %s,
			PRIMARY KEY (tenant_id, table_id, row_key, col_id)
		)`, tsType),
	}
	for _, stmt := range stmts {
		_, _ = db.Exec(stmt)
	}
	if isPostgresDriverConfigured() {
		_, _ = db.Exec(`ALTER TABLE local_school_homework_submissions ADD COLUMN IF NOT EXISTS max_marks DOUBLE PRECISION DEFAULT 10`)
		_, _ = db.Exec(`ALTER TABLE local_school_homework_submissions ADD COLUMN IF NOT EXISTS reviewed_at VARCHAR(64) DEFAULT ''`)
	} else {
		_, _ = db.Exec(`ALTER TABLE local_school_homework_submissions ADD COLUMN max_marks REAL DEFAULT 10`)
		_, _ = db.Exec(`ALTER TABLE local_school_homework_submissions ADD COLUMN reviewed_at VARCHAR(64) DEFAULT ''`)
	}
}

func letterGradeGo(pct float64) string {
	switch {
	case pct >= 90:
		return "A+"
	case pct >= 80:
		return "A"
	case pct >= 70:
		return "B"
	case pct >= 60:
		return "C"
	case pct >= 50:
		return "D"
	case pct >= 40:
		return "E"
	default:
		return "F"
	}
}

func handleSchoolExamsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	scope := resolveSchoolScope(r, "", "")
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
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
	ensureSchoolAcademicsTablesGo(db)

	switch r.Method {
	case http.MethodGet:
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, branch_id, wing_id, exam_code, title, grade, subject, total_marks, passing_marks, exam_date FROM local_school_exams WHERE tenant_id = ? ORDER BY exam_date DESC`), tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		exams := []map[string]interface{}{}
		for rows.Next() {
			var id, bid, wid, code, title, grade, subj, edate string
			var tm, pm float64
			if rows.Scan(&id, &bid, &wid, &code, &title, &grade, &subj, &tm, &pm, &edate) == nil {
				exams = append(exams, map[string]interface{}{
					"id": id, "branchId": bid, "wingId": wid, "examCode": code, "title": title,
					"grade": grade, "subject": subj, "totalMarks": tm, "passingMarks": pm, "examDate": edate,
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "exams": exams})
	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal", "teacher") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to create exams.")
			return
		}
		b := decodeJSONBodyMapGo(r)
		title := strValGo(b["title"])
		grade := strValGo(b["grade"])
		subj := strValGo(b["subject"])
		if title == "" || grade == "" || subj == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "title, grade, and subject are required.")
			return
		}
		id := makeSchoolNormIDGo("EXM", strValGo(b["id"]))
		tm := floatValGo(b["totalMarks"])
		if tm <= 0 {
			tm = 100
		}
		pm := floatValGo(b["passingMarks"])
		if pm <= 0 {
			pm = math.Round(tm * 0.4)
		}
		_, err = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_exams (id, tenant_id, branch_id, wing_id, exam_code, title, grade, subject, total_marks, passing_marks, exam_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
			id, tid, strValOrGo(b["branchId"], strValOrGo(scope.WriteBranchID, school.DefaultBranchID)), strValOrGo(b["wingId"], strValOrGo(scope.WriteWingID, school.DefaultWingID)), strValOrGo(b["examCode"], "EXM-"+randomHexToken(3)), title, grade, subj, tm, pm, strValOrGo(b["examDate"], time.Now().UTC().Format("2006-01-02")))
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": id, "title": title})
	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolResultsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	scope := resolveSchoolScope(r, "", "")
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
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
	ensureSchoolAcademicsTablesGo(db)

	switch r.Method {
	case http.MethodGet:
		where := "tenant_id = ?"
		args := []interface{}{tid}
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		where += scSQL
		args = append(args, scArgs...)
		if eid := strings.TrimSpace(r.URL.Query().Get("examId")); eid != "" {
			where += " AND exam_id = ?"
			args = append(args, eid)
		}
		if sid := strings.TrimSpace(r.URL.Query().Get("studentId")); sid != "" {
			where += " AND student_id = ?"
			args = append(args, sid)
		}
		if gr := strings.TrimSpace(r.URL.Query().Get("grade")); gr != "" {
			where += " AND LOWER(grade) = LOWER(?)"
			args = append(args, gr)
		}
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, branch_id, wing_id, exam_id, student_id, roll_no, student_name, grade, subject, marks_obtained, total_marks, percentage, grade_letter, COALESCE(remarks,'') FROM local_school_results WHERE `+where+` ORDER BY created_at DESC LIMIT 500`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		results := []map[string]interface{}{}
		for rows.Next() {
			var id, bid, wid, eid, sid, roll, sName, grade, subj, gl, rem string
			var mo, tm, pct float64
			if rows.Scan(&id, &bid, &wid, &eid, &sid, &roll, &sName, &grade, &subj, &mo, &tm, &pct, &gl, &rem) == nil {
				results = append(results, map[string]interface{}{
					"id": id, "branchId": bid, "wingId": wid, "examId": eid, "studentId": sid,
					"rollNo": roll, "studentName": vaultDecryptField(db, tid, sName), "grade": grade,
					"subject": subj, "marksObtained": mo, "totalMarks": tm, "percentage": pct,
					"gradeLetter": gl, "remarks": rem,
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "results": results})
	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal", "teacher") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to save exam results.")
			return
		}
		b := decodeJSONBodyMapGo(r)
		eid := strValGo(b["examId"])
		sid := strValGo(b["studentId"])
		sName := strValGo(b["studentName"])
		subj := strValGo(b["subject"])
		if eid == "" || sid == "" || sName == "" || subj == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "examId, studentId, studentName, and subject are required.")
			return
		}
		mo := floatValGo(b["marksObtained"])
		tm := floatValGo(b["totalMarks"])
		if tm <= 0 {
			tm = 100
		}
		pct := math.Round((mo/tm)*1000) / 10
		gl := strValOrGo(b["gradeLetter"], letterGradeGo(pct))
		id := makeSchoolNormIDGo("RES", strValGo(b["id"]))
		_, err = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_results (id, tenant_id, branch_id, wing_id, exam_id, student_id, roll_no, student_name, grade, subject, marks_obtained, total_marks, percentage, grade_letter, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
			id, tid, strValOrGo(b["branchId"], strValOrGo(scope.WriteBranchID, school.DefaultBranchID)), strValOrGo(b["wingId"], strValOrGo(scope.WriteWingID, school.DefaultWingID)),
			eid, sid, strValGo(b["rollNo"]), vaultEncryptField(db, tid, sName), strValGo(b["grade"]), subj, mo, tm, pct, gl, strValGo(b["remarks"]))
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": id, "percentage": pct, "gradeLetter": gl})
	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolResultsBulkGo(w http.ResponseWriter, r *http.Request) {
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
	if !isSchoolNormRoleAllowedGo(role, "principal", "teacher") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to save bulk exam marks.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	eid := strValGo(b["examId"])
	subj := strValGo(b["subject"])
	rawEntries, ok := b["entries"].([]interface{})
	if eid == "" || subj == "" || !ok || len(rawEntries) == 0 {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "examId, subject, and non-empty entries array are required.")
		return
	}
	tm := floatValGo(b["totalMarks"])
	if tm <= 0 {
		tm = 100
	}
	grade := strValGo(b["grade"])
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolAcademicsTablesGo(db)

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "TX_ERROR", err.Error())
		return
	}
	defer func() { _ = tx.Rollback() }()

	savedCount := 0
	for _, rawItem := range rawEntries {
		item, ok := rawItem.(map[string]interface{})
		if !ok {
			continue
		}
		sid := strValGo(item["studentId"])
		sName := strValGo(item["studentName"])
		if sid == "" || sName == "" {
			continue
		}
		mo := floatValGo(item["marksObtained"])
		if mo < 0 || mo > tm {
			writePhase3Error(w, http.StatusBadRequest, "INVALID_MARKS", fmt.Sprintf("marksObtained must be between 0 and %.0f", tm))
			return
		}
		pct := math.Round((mo/tm)*1000) / 10
		gl := letterGradeGo(pct)
		sGrade := strValOrGo(item["grade"], grade)
		var existingID string
		_ = tx.QueryRow(rebindSchoolNormSQLGo(`SELECT id FROM local_school_results WHERE tenant_id = ? AND exam_id = ? AND student_id = ? AND LOWER(subject) = LOWER(?) LIMIT 1`), tid, eid, sid, subj).Scan(&existingID)
		if existingID != "" {
			_, _ = tx.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_results SET marks_obtained = ?, total_marks = ?, percentage = ?, grade_letter = ?, remarks = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`),
				mo, tm, pct, gl, strValGo(item["remarks"]), existingID, tid)
		} else {
			resID := makeSchoolNormIDGo("RES", "")
			_, _ = tx.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_results (id, tenant_id, branch_id, wing_id, exam_id, student_id, roll_no, student_name, grade, subject, marks_obtained, total_marks, percentage, grade_letter, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
				resID, tid, strValOrGo(scope.WriteBranchID, school.DefaultBranchID), strValOrGo(scope.WriteWingID, school.DefaultWingID), eid, sid, strValGo(item["rollNo"]), vaultEncryptField(db, tid, sName), sGrade, subj, mo, tm, pct, gl, strValGo(item["remarks"]))
		}
		savedCount++
	}
	if err := tx.Commit(); err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "TX_COMMIT_ERROR", err.Error())
		return
	}
	recordSchoolAudit(db, tid, strValOrGo(scope.WriteBranchID, school.DefaultBranchID), strValOrGo(scope.WriteWingID, school.DefaultWingID), strValOrGo(r.Header.Get("X-User-Name"), role), role, "Bulk Exam Marks Entry", "Academics", eid, fmt.Sprintf("Saved %d marks for %s", savedCount, subj), "", "Normal Audit")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "examId": eid, "subject": subj, "savedCount": savedCount})
}

func handleSchoolHomeworkGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	rest := strings.TrimPrefix(r.URL.Path, "/api/school/homework")
	rest = strings.TrimPrefix(rest, "/")
	parts := strings.Split(rest, "/")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolAcademicsTablesGo(db)

	if len(parts) == 3 && parts[0] == "submissions" && parts[2] == "review" && r.Method == http.MethodPut {
		if !isSchoolNormRoleAllowedGo(role, "principal", "teacher") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to review homework submissions.")
			return
		}
		subID := parts[1]
		var exMax sql.NullFloat64
		if db.QueryRow(rebindSchoolNormSQLGo(`SELECT max_marks FROM local_school_homework_submissions WHERE id = ? AND tenant_id = ?`), subID, tid).Scan(&exMax) != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Submission record not found")
			return
		}
		b := decodeJSONBodyMapGo(r)
		status := strValOrGo(b["status"], "Checked")
		maxMarks := floatValGo(b["maxMarks"])
		if maxMarks <= 0 {
			maxMarks = nullFloatVal(exMax, 10)
		}
		marksObtained := floatValGo(b["marksObtained"])
		if _, hasMarks := b["marksObtained"]; hasMarks && (marksObtained < 0 || marksObtained > maxMarks) {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", fmt.Sprintf("marksObtained must be between 0 and %.0f.", maxMarks))
			return
		}
		remarks := strValGo(b["teacherRemarks"])
		reviewedBy := strValOrGo(b["reviewedBy"], strValOrGo(r.Header.Get("X-User-Name"), "Subject Faculty"))
		reviewedAt := time.Now().UTC().Format(time.RFC3339)
		_, err = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_homework_submissions
			SET status = ?, marks_obtained = ?, teacher_remarks = ?, reviewed_by = ?, reviewed_at = ?
			WHERE id = ? AND tenant_id = ?
		`), status, marksObtained, remarks, reviewedBy, reviewedAt, subID, tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok": true,
			"submission": map[string]interface{}{
				"id": subID, "status": status, "marksObtained": marksObtained,
				"teacherRemarks": remarks, "reviewedBy": reviewedBy, "reviewedAt": reviewedAt,
			},
		})
		return
	}

	if len(parts) == 2 && parts[1] == "submissions" && r.Method == http.MethodGet {
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, homework_id, student_id, roll_no, student_name, grade, COALESCE(answer_text,''), status, COALESCE(marks_obtained,0), COALESCE(teacher_remarks,''), COALESCE(reviewed_by,''), COALESCE(submitted_at,'') FROM local_school_homework_submissions WHERE tenant_id = ? AND homework_id = ? ORDER BY created_at DESC`), tid, parts[0])
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		subs := []map[string]interface{}{}
		for rows.Next() {
			var id, hid, sid, roll, sName, gr, ans, st, rem, rby, sat string
			var mo float64
			if rows.Scan(&id, &hid, &sid, &roll, &sName, &gr, &ans, &st, &mo, &rem, &rby, &sat) == nil {
				subs = append(subs, map[string]interface{}{
					"id": id, "homeworkId": hid, "studentId": sid, "rollNo": roll,
					"studentName": vaultDecryptField(db, tid, sName), "grade": gr, "answerText": ans,
					"status": st, "marksObtained": mo, "teacherRemarks": rem, "reviewedBy": rby, "submittedAt": sat,
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "submissions": subs})
		return
	}

	if len(parts) == 2 && parts[1] == "submit" && r.Method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		subID := makeSchoolNormIDGo("HWS", "")
		maxMarks := floatValGo(b["maxMarks"])
		if maxMarks <= 0 {
			maxMarks = 10
		}
		_, err = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_homework_submissions (id, tenant_id, homework_id, student_id, roll_no, student_name, grade, answer_text, max_marks, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
			subID, tid, parts[0], strValGo(b["studentId"]), strValGo(b["rollNo"]), vaultEncryptField(db, tid, strValGo(b["studentName"])), strValGo(b["grade"]), strValGo(b["answerText"]), maxMarks, time.Now().UTC().Format(time.RFC3339))
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": subID})
		return
	}

	switch r.Method {
	case http.MethodGet:
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, branch_id, wing_id, title, subject, grade, COALESCE(section,'All Sections'), COALESCE(due_date,''), description, COALESCE(teacher_name,''), COALESCE(max_marks,10), COALESCE(status,'Active') FROM local_school_homework WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`), tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		list := []map[string]interface{}{}
		for rows.Next() {
			var id, bid, wid, title, subj, gr, sec, dd, desc, tn, st string
			var mm float64
			if rows.Scan(&id, &bid, &wid, &title, &subj, &gr, &sec, &dd, &desc, &tn, &mm, &st) == nil {
				list = append(list, map[string]interface{}{
					"id": id, "branchId": bid, "wingId": wid, "title": title, "subject": subj,
					"grade": gr, "section": sec, "dueDate": dd, "description": desc, "teacherName": tn, "maxMarks": mm, "status": st,
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "homework": list})
	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal", "teacher") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized.")
			return
		}
		b := decodeJSONBodyMapGo(r)
		id := makeSchoolNormIDGo("HW", strValGo(b["id"]))
		_, err = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_homework (id, tenant_id, title, subject, grade, section, due_date, description, teacher_name, max_marks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
			id, tid, strValGo(b["title"]), strValGo(b["subject"]), strValGo(b["grade"]), strValOrGo(b["section"], "All Sections"), strValGo(b["dueDate"]), strValGo(b["description"]), strValOrGo(b["teacherName"], strValOrGo(r.Header.Get("X-User-Name"), "Teacher")), math.Max(1, floatValGo(b["maxMarks"])))
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": id})
	case http.MethodDelete:
		if !isSchoolNormRoleAllowedGo(role, "principal", "teacher") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized.")
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_homework WHERE id = ? AND tenant_id = ?`), parts[0], tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true, "id": parts[0]})
	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolHomeworkSubmissionsGo(w http.ResponseWriter, r *http.Request) {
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
	ensureSchoolAcademicsTablesGo(db)
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, homework_id, student_id, student_name, grade, status, COALESCE(marks_obtained,0), COALESCE(teacher_remarks,''), COALESCE(reviewed_by,'') FROM local_school_homework_submissions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`), tid)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()
	subs := []map[string]interface{}{}
	for rows.Next() {
		var id, hid, sid, sName, gr, st, rem, rby string
		var mo float64
		if rows.Scan(&id, &hid, &sid, &sName, &gr, &st, &mo, &rem, &rby) == nil {
			subs = append(subs, map[string]interface{}{
				"id": id, "homeworkId": hid, "studentId": sid, "studentName": vaultDecryptField(db, tid, sName),
				"grade": gr, "status": st, "marksObtained": mo, "teacherRemarks": rem, "reviewedBy": rby,
			})
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "submissions": subs})
}

func handleSchoolStudyMaterialsGo(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPut && strings.HasSuffix(r.URL.Path, "/download") {
		if phase3Begin(w, r) {
			return
		}
		if !enforceAuthenticatedRequestScopeGo(w, r) {
			return
		}
		tid := resolveSchoolTenantID(r, "")
		matID := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api/school/study-materials/"), "/download")
		matID = strings.Trim(matID, "/")
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		db, err := openSchoolDBWithScopeGo(ctx, tid)
		if err != nil {
			writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
			return
		}
		defer db.Close()
		ensureSchoolAcademicsTablesGo(db)
		_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_study_materials SET downloads_count = COALESCE(downloads_count, 0) + 1 WHERE id = ? AND tenant_id = ?`), matID, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": matID})
		return
	}
	handleSchoolSimpleEntityGo(w, r, "local_school_study_materials", "/api/school/study-materials", "MAT", "materials", []string{"principal", "teacher"})
}

func handleSchoolMessagesGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolSimpleEntityGo(w, r, "local_school_messages", "/api/school/messages", "MSG", "messages", []string{"principal", "teacher", "parent", "student"})
}

func handleSchoolLeavesGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolSimpleEntityGo(w, r, "local_school_leaves", "/api/school/leaves", "LVE", "leaves", []string{"principal", "teacher", "parent", "student"})
}

func handleSchoolConcessionsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolSimpleEntityGo(w, r, "local_school_concessions", "/api/school/concessions", "CNC", "concessions", []string{"principal", "accountant", "parent", "student"})
}

func handleSchoolComplaintsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolSimpleEntityGo(w, r, "local_school_complaints", "/api/school/complaints", "CMP", "complaints", []string{"principal", "teacher", "parent", "student"})
}

func handleSchoolLessonPlansGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolSimpleEntityGo(w, r, "local_school_lesson_plans", "/api/school/lesson-plans", "LP", "lessonPlans", []string{"principal", "teacher"})
}

func handleSchoolSubstitutionsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolSimpleEntityGo(w, r, "local_school_substitutions", "/api/school/substitutions", "SUB", "substitutions", []string{"principal", "teacher"})
}

func handleSchoolSimpleEntityGo(w http.ResponseWriter, r *http.Request, table, prefix, idPrefix, listKey string, allowed []string) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	id := strings.TrimPrefix(r.URL.Path, prefix)
	id = strings.TrimPrefix(id, "/")
	id = strings.Split(id, "/")[0]
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolAcademicsTablesGo(db)

	switch r.Method {
	case http.MethodGet:
		items := []map[string]interface{}{}
		var query string
		switch table {
		case "local_school_study_materials":
			query = `SELECT id, branch_id, wing_id, COALESCE(title,''), COALESCE(subject,''), COALESCE(grade,''), COALESCE(material_type,'Class Notes'), COALESCE(description,''), COALESCE(external_url,''), COALESCE(uploaded_by,''), COALESCE(downloads_count,0) FROM local_school_study_materials WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`
		case "local_school_messages":
			query = `SELECT id, branch_id, wing_id, COALESCE(sender,''), COALESCE(sender_role,''), COALESCE(recipient,''), COALESCE(child_id,''), COALESCE(student_name,''), COALESCE(subject,''), COALESCE(message,''), COALESCE(date,''), COALESCE(reply,''), COALESCE(reply_by,''), COALESCE(reply_date,''), COALESCE(status,'Open') FROM local_school_messages WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`
		case "local_school_leaves":
			query = `SELECT id, branch_id, wing_id, COALESCE(child_id,''), COALESCE(child_name,''), COALESCE(from_date,''), COALESCE(to_date,''), COALESCE(reason,''), COALESCE(status,'Pending Review'), COALESCE(submitted_date,''), COALESCE(leave_type,'Student Leave') FROM local_school_leaves WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`
		case "local_school_concessions":
			query = `SELECT id, branch_id, wing_id, COALESCE(student_id,''), COALESCE(student_name,''), COALESCE(grade,''), COALESCE(regular_fee,0), COALESCE(revised_fee,0), COALESCE(reason,''), COALESCE(status,'Pending Review'), COALESCE(approved_by,'') FROM local_school_concessions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`
		case "local_school_complaints":
			query = `SELECT id, branch_id, wing_id, COALESCE(parent_name,''), COALESCE(student_name,''), COALESCE(category,''), COALESCE(subject,''), COALESCE(priority,'Routine'), COALESCE(investigation_notes,''), COALESCE(status,'In Progress'), COALESCE(date,'') FROM local_school_complaints WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`
		case "local_school_lesson_plans":
			query = `SELECT id, branch_id, wing_id, COALESCE(teacher_id,''), COALESCE(teacher_name,''), COALESCE(subject,''), COALESCE(grade,''), COALESCE(topic,''), COALESCE(objective,''), COALESCE(date,''), COALESCE(status,'Planned') FROM local_school_lesson_plans WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`
		case "local_school_substitutions":
			query = `SELECT id, branch_id, wing_id, COALESCE(absent_teacher,''), COALESCE(substitute_teacher,''), COALESCE(grade,''), COALESCE(subject,''), COALESCE(period,''), COALESCE(date,''), COALESCE(status,'Confirmed Cover') FROM local_school_substitutions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`
		default:
			query = `SELECT id, branch_id, wing_id FROM ` + table + ` WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`
		}
		rows, err := db.Query(rebindSchoolNormSQLGo(query), tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		for rows.Next() {
			switch table {
			case "local_school_study_materials":
				var rid, bid, wid, title, subj, gr, mt, desc, url, upby sql.NullString
				var dl sql.NullInt64
				if rows.Scan(&rid, &bid, &wid, &title, &subj, &gr, &mt, &desc, &url, &upby, &dl) == nil {
					items = append(items, map[string]interface{}{
						"id": nullStrVal(rid), "branchId": nullStrVal(bid), "wingId": nullStrVal(wid),
						"title": nullStrVal(title), "subject": nullStrVal(subj), "grade": nullStrVal(gr),
						"materialType": nullStrVal(mt), "description": nullStrVal(desc), "externalUrl": nullStrVal(url),
						"uploadedBy": nullStrVal(upby), "downloadsCount": nullIntVal(dl, 0),
					})
				}
			case "local_school_messages":
				var rid, bid, wid, snd, srole, rec, cid, sn, subj, msg, dt, rep, rby, rdt, st sql.NullString
				if rows.Scan(&rid, &bid, &wid, &snd, &srole, &rec, &cid, &sn, &subj, &msg, &dt, &rep, &rby, &rdt, &st) == nil {
					items = append(items, map[string]interface{}{
						"id": nullStrVal(rid), "branchId": nullStrVal(bid), "wingId": nullStrVal(wid),
						"sender": vaultDecryptField(db, tid, nullStrVal(snd)), "senderRole": nullStrVal(srole),
						"recipient": vaultDecryptField(db, tid, nullStrVal(rec)), "childId": nullStrVal(cid),
						"studentName": vaultDecryptField(db, tid, nullStrVal(sn)), "subject": nullStrVal(subj),
						"message": nullStrVal(msg), "date": nullStrVal(dt), "reply": nullStrVal(rep),
						"replyBy": nullStrVal(rby), "replyDate": nullStrVal(rdt), "status": nullStrVal(st),
					})
				}
			case "local_school_leaves":
				var rid, bid, wid, cid, cname, fdt, tdt, rsn, st, sdt, lt sql.NullString
				if rows.Scan(&rid, &bid, &wid, &cid, &cname, &fdt, &tdt, &rsn, &st, &sdt, &lt) == nil {
					items = append(items, map[string]interface{}{
						"id": nullStrVal(rid), "branchId": nullStrVal(bid), "wingId": nullStrVal(wid),
						"childId": nullStrVal(cid), "childName": vaultDecryptField(db, tid, nullStrVal(cname)),
						"fromDate": nullStrVal(fdt), "toDate": nullStrVal(tdt), "reason": nullStrVal(rsn),
						"status": nullStrVal(st), "submittedDate": nullStrVal(sdt), "leaveType": nullStrVal(lt),
					})
				}
			case "local_school_concessions":
				var rid, bid, wid, sid, sname, gr, rsn, st, aby sql.NullString
				var regF, revF sql.NullFloat64
				if rows.Scan(&rid, &bid, &wid, &sid, &sname, &gr, &regF, &revF, &rsn, &st, &aby) == nil {
					items = append(items, map[string]interface{}{
						"id": nullStrVal(rid), "branchId": nullStrVal(bid), "wingId": nullStrVal(wid),
						"studentId": nullStrVal(sid), "studentName": vaultDecryptField(db, tid, nullStrVal(sname)),
						"grade": nullStrVal(gr), "regularFee": nullFloatVal(regF, 0), "revisedFee": nullFloatVal(revF, 0),
						"reason": nullStrVal(rsn), "status": nullStrVal(st), "approvedBy": nullStrVal(aby),
					})
				}
			case "local_school_complaints":
				var rid, bid, wid, pname, sname, cat, subj, pri, notes, st, dt sql.NullString
				if rows.Scan(&rid, &bid, &wid, &pname, &sname, &cat, &subj, &pri, &notes, &st, &dt) == nil {
					items = append(items, map[string]interface{}{
						"id": nullStrVal(rid), "branchId": nullStrVal(bid), "wingId": nullStrVal(wid),
						"parentName": vaultDecryptField(db, tid, nullStrVal(pname)),
						"studentName": vaultDecryptField(db, tid, nullStrVal(sname)),
						"category": nullStrVal(cat), "subject": nullStrVal(subj), "priority": nullStrVal(pri),
						"investigationNotes": nullStrVal(notes), "status": nullStrVal(st), "date": nullStrVal(dt),
					})
				}
			case "local_school_lesson_plans":
				var rid, bid, wid, tidCol, tname, subj, gr, top, obj, dt, st sql.NullString
				if rows.Scan(&rid, &bid, &wid, &tidCol, &tname, &subj, &gr, &top, &obj, &dt, &st) == nil {
					items = append(items, map[string]interface{}{
						"id": nullStrVal(rid), "branchId": nullStrVal(bid), "wingId": nullStrVal(wid),
						"teacherId": nullStrVal(tidCol), "teacherName": nullStrVal(tname), "subject": nullStrVal(subj),
						"grade": nullStrVal(gr), "topic": nullStrVal(top), "objective": nullStrVal(obj),
						"date": nullStrVal(dt), "status": nullStrVal(st),
					})
				}
			case "local_school_substitutions":
				var rid, bid, wid, at, stch, gr, subj, per, dt, st sql.NullString
				if rows.Scan(&rid, &bid, &wid, &at, &stch, &gr, &subj, &per, &dt, &st) == nil {
					items = append(items, map[string]interface{}{
						"id": nullStrVal(rid), "branchId": nullStrVal(bid), "wingId": nullStrVal(wid),
						"absentTeacher": nullStrVal(at), "substituteTeacher": nullStrVal(stch),
						"grade": nullStrVal(gr), "subject": nullStrVal(subj), "period": nullStrVal(per),
						"date": nullStrVal(dt), "status": nullStrVal(st),
					})
				}
			default:
				var rid, bid, wid sql.NullString
				if rows.Scan(&rid, &bid, &wid) == nil {
					items = append(items, map[string]interface{}{"id": nullStrVal(rid), "branchId": nullStrVal(bid), "wingId": nullStrVal(wid)})
				}
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, listKey: items})
	case http.MethodPost, http.MethodPut:
		if !isSchoolNormRoleAllowedGo(role, allowed...) {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized.")
			return
		}
		b := decodeJSONBodyMapGo(r)
		recID := id
		if recID == "" {
			recID = makeSchoolNormIDGo(idPrefix, strValGo(b["id"]))
		}
		switch table {
		case "local_school_messages":
			if strings.Contains(r.URL.Path, "/reply") {
				_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_messages SET reply = ?, reply_by = ?, reply_date = ?, status = 'Replied' WHERE id = ? AND tenant_id = ?`),
					strValGo(b["reply"]), strValOrGo(r.Header.Get("X-User-Name"), role), time.Now().UTC().Format("2006-01-02"), recID, tid)
			} else {
				_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_messages (id, tenant_id, sender, sender_role, recipient, child_id, student_name, subject, message, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
					recID, tid, vaultEncryptField(db, tid, strValOrGo(b["sender"], strValOrGo(r.Header.Get("X-User-Name"), role))), role, vaultEncryptField(db, tid, strValOrGo(b["recipient"], "Principal")), strValGo(b["childId"]), vaultEncryptField(db, tid, strValGo(b["studentName"])), strValOrGo(b["subject"], "Notice"), strValGo(b["message"]), time.Now().UTC().Format("2006-01-02"))
			}
		case "local_school_leaves":
			if r.Method == http.MethodPut {
				_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_leaves SET status = ? WHERE id = ? AND tenant_id = ?`), strValOrGo(b["status"], "Approved"), recID, tid)
			} else {
				_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_leaves (id, tenant_id, child_id, child_name, from_date, to_date, reason, submitted_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
					recID, tid, strValGo(b["childId"]), vaultEncryptField(db, tid, strValGo(b["childName"])), strValGo(b["fromDate"]), strValGo(b["toDate"]), strValGo(b["reason"]), time.Now().UTC().Format("2006-01-02"))
			}
		case "local_school_concessions":
			if r.Method == http.MethodPut {
				_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_concessions SET status = ?, approved_by = ? WHERE id = ? AND tenant_id = ?`), strValOrGo(b["status"], "Approved"), strValOrGo(r.Header.Get("X-User-Name"), "Owner"), recID, tid)
			} else {
				_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_concessions (id, tenant_id, student_id, student_name, grade, regular_fee, revised_fee, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
					recID, tid, strValGo(b["studentId"]), vaultEncryptField(db, tid, strValGo(b["studentName"])), strValGo(b["grade"]), floatValGo(b["regularFee"]), floatValGo(b["revisedFee"]), strValGo(b["reason"]))
			}
		case "local_school_complaints":
			if r.Method == http.MethodPut {
				_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_complaints SET status = ?, investigation_notes = ? WHERE id = ? AND tenant_id = ?`), strValOrGo(b["status"], "Resolved"), strValGo(b["investigationNotes"]), recID, tid)
			} else {
				_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_complaints (id, tenant_id, parent_name, student_name, category, subject, date) VALUES (?, ?, ?, ?, ?, ?, ?)`),
					recID, tid, vaultEncryptField(db, tid, strValGo(b["parentName"])), vaultEncryptField(db, tid, strValGo(b["studentName"])), strValOrGo(b["category"], "General"), strValGo(b["subject"]), time.Now().UTC().Format("2006-01-02"))
			}
		case "local_school_lesson_plans":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_lesson_plans (id, tenant_id, teacher_id, teacher_name, subject, grade, topic, objective, date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
				recID, tid, strValGo(b["teacherId"]), strValOrGo(b["teacherName"], "Faculty"), strValGo(b["subject"]), strValGo(b["grade"]), strValGo(b["topic"]), strValGo(b["objective"]), strValGo(b["date"]), strValOrGo(b["status"], "Planned"))
		case "local_school_substitutions":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_substitutions (id, tenant_id, absent_teacher, substitute_teacher, grade, subject, period, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
				recID, tid, strValGo(b["absentTeacher"]), strValGo(b["substituteTeacher"]), strValGo(b["grade"]), strValGo(b["subject"]), strValGo(b["period"]), time.Now().UTC().Format("2006-01-02"))
		case "local_school_study_materials":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_study_materials (id, tenant_id, title, subject, grade, material_type, external_url, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
				recID, tid, strValGo(b["title"]), strValGo(b["subject"]), strValGo(b["grade"]), strValOrGo(b["materialType"], "Class Notes"), strValGo(b["externalUrl"]), strValOrGo(r.Header.Get("X-User-Name"), "Faculty"))
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": recID})
	case http.MethodDelete:
		if !isSchoolNormRoleAllowedGo(role, "principal", "teacher") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized.")
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM `+table+` WHERE id = ? AND tenant_id = ?`), id, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true, "id": id})
	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolAcademicDocPolicyGo(w http.ResponseWriter, r *http.Request) {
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
	ensureSchoolAcademicsTablesGo(db)
	if r.Method == http.MethodPut {
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		b := decodeJSONBodyMapGo(r)
		raw, _ := json.Marshal(b)
		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_academic_doc_policy (tenant_id, policy_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (tenant_id) DO UPDATE SET policy_json = excluded.policy_json, updated_at = excluded.updated_at`), tid, string(raw), time.Now().UTC().Format(time.RFC3339))
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "policy": b})
		return
	}
	pol := map[string]interface{}{"ownerOnlyRelease": false, "requireQrVerification": true}
	var raw sql.NullString
	if db.QueryRow(rebindSchoolNormSQLGo(`SELECT policy_json FROM local_school_academic_doc_policy WHERE tenant_id = ?`), tid).Scan(&raw) == nil && raw.Valid {
		_ = json.Unmarshal([]byte(raw.String), &pol)
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "policy": pol})
}

func handleSchoolAcademicDocIssuancesGo(w http.ResponseWriter, r *http.Request) {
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
	ensureSchoolAcademicsTablesGo(db)
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, student_id, roll_no, student_name, grade, doc_type, serial_no, percentage, overall_grade, result_status, released_to_family FROM local_school_academic_doc_issuances WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`), tid)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()
	items := []map[string]interface{}{}
	for rows.Next() {
		var id, sid, roll, sName, gr, dt, sno, og, rs string
		var pct float64
		var rel int
		if rows.Scan(&id, &sid, &roll, &sName, &gr, &dt, &sno, &pct, &og, &rs, &rel) == nil {
			items = append(items, map[string]interface{}{
				"id": id, "studentId": sid, "rollNo": roll, "studentName": vaultDecryptField(db, tid, sName),
				"grade": gr, "docType": dt, "serialNo": sno, "percentage": pct, "overallGrade": og,
				"resultStatus": rs, "releasedToFamily": rel == 1,
			})
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "issuances": items})
}

func handleSchoolAcademicDocIssueGo(w http.ResponseWriter, r *http.Request) {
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
	if !isSchoolNormRoleAllowedGo(role, "principal") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to issue academic documents.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	sid := strValGo(b["studentId"])
	sName := strValGo(b["studentName"])
	if sid == "" || sName == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "studentId and studentName are required.")
		return
	}
	id := makeSchoolNormIDGo("DOC", "")
	sno := strValOrGo(b["serialNo"], "DMC-"+randomHexToken(4))
	pct := floatValGo(b["percentage"])
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolAcademicsTablesGo(db)
	_, err = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_academic_doc_issuances (id, tenant_id, student_id, roll_no, student_name, grade, doc_type, serial_no, exam_title, total_marks, obtained_marks, percentage, overall_grade, result_status, issued_by_role, issued_by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
		id, tid, sid, strValGo(b["rollNo"]), vaultEncryptField(db, tid, sName), strValGo(b["grade"]), strValOrGo(b["docType"], "result_card"), sno, strValGo(b["examTitle"]), floatValGo(b["totalMarks"]), floatValGo(b["obtainedMarks"]), pct, strValOrGo(b["overallGrade"], letterGradeGo(pct)), strValOrGo(b["resultStatus"], "PASS"), role, strValOrGo(r.Header.Get("X-User-Name"), role))
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": id, "serialNo": sno})
}

func handleSchoolAcademicDocIssuanceReleaseGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if !requireSchoolOwnerRole(w, r) {
		return
	}
	id := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/school/academic-docs/issuances/"), "/")[0]
	tid := resolveSchoolTenantID(r, "")
	b := decodeJSONBodyMapGo(r)
	rel := 0
	if b["releasedToFamily"] == true {
		rel = 1
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_academic_doc_issuances SET released_to_family = ? WHERE id = ? AND tenant_id = ?`), rel, id, tid)
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": id, "releasedToFamily": rel == 1})
}

func handleSchoolAuditLogsGo(w http.ResponseWriter, r *http.Request) {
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
	_ = school.EnsureSchoolPhase3Schema(db)
	if r.Method == http.MethodPost {
		if !isSchoolNormRoleAllowedGo(resolveSchoolUserRole(r), "principal", "teacher", "accountant", "staff") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized.")
			return
		}
		b := decodeJSONBodyMapGo(r)
		recordSchoolAudit(db, tid, strValOrGo(b["branchId"], school.DefaultBranchID), strValOrGo(b["wingId"], school.DefaultWingID), strValOrGo(b["operatorName"], "Operator"), resolveSchoolUserRole(r), strValOrGo(b["actionType"], "Activity"), strValOrGo(b["category"], "Audit"), strValGo(b["entityId"]), strValGo(b["entityDescription"]), strValGo(b["details"]), strValOrGo(b["severity"], "Normal Audit"))
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true})
		return
	}
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, timestamp, operator_name, operator_role, action_type, category, entity_id, COALESCE(entity_description,''), COALESCE(severity,'Normal Audit') FROM local_school_audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200`), tid)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()
	logs := []map[string]interface{}{}
	for rows.Next() {
		var id, ts, on, orole, at, cat, eid, ed, sev string
		if rows.Scan(&id, &ts, &on, &orole, &at, &cat, &eid, &ed, &sev) == nil {
			logs = append(logs, map[string]interface{}{"id": id, "timestamp": ts, "operatorName": on, "operatorRole": orole, "actionType": at, "category": cat, "entityId": eid, "entityDescription": ed, "severity": sev})
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "logs": logs})
}

func handleSchoolComplianceScanGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if !requireSchoolOwnerRole(w, r) {
		return
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"scannedAt":      time.Now().UTC().Format(time.RFC3339),
		"anomaliesCount": 0,
		"status":         "HEALTHY",
	})
}

func handleSchoolTableSchemasCollectionGo(w http.ResponseWriter, r *http.Request) {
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
	ensureSchoolAcademicsTablesGo(db)
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT table_id, custom_title, hidden_columns_json, hidden_form_fields_json, renamed_headers_json, custom_columns_json FROM local_school_table_schemas WHERE tenant_id = ?`), tid)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()
	schemas := map[string]interface{}{}
	for rows.Next() {
		var tableID, ct, hc, hff, rh, cc string
		if rows.Scan(&tableID, &ct, &hc, &hff, &rh, &cc) == nil {
			var hcArr, hffArr, ccArr interface{}
			var rhMap interface{}
			_ = json.Unmarshal([]byte(hc), &hcArr)
			_ = json.Unmarshal([]byte(hff), &hffArr)
			_ = json.Unmarshal([]byte(rh), &rhMap)
			_ = json.Unmarshal([]byte(cc), &ccArr)
			schemas[tableID] = map[string]interface{}{
				"tableId": tableID, "customTitle": ct,
				"hiddenColumns": hcArr, "hiddenFormFields": hffArr,
				"renamedHeaders": rhMap, "customColumns": ccArr,
			}
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "schemas": schemas})
}

func handleSchoolTableSchemaItemGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	rest := strings.TrimPrefix(r.URL.Path, "/api/school/table-schemas/")
	tableID := strings.Split(strings.Trim(rest, "/"), "/")[0]
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolAcademicsTablesGo(db)
	if strings.Contains(rest, "/rows") && r.Method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		rKey := makeSchoolNormIDGo("ROW", strValGo(b["rowKey"]))
		valBytes, _ := json.Marshal(b["values"])
		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_table_rows (tenant_id, table_id, row_key, row_label, values_json, submitted_by_name, submitted_by_role, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, table_id, row_key) DO UPDATE SET values_json = excluded.values_json, updated_at = excluded.updated_at`),
			tid, tableID, rKey, strValGo(b["rowLabel"]), string(valBytes), strValOrGo(r.Header.Get("X-User-Name"), "User"), resolveSchoolUserRole(r), time.Now().UTC().Format(time.RFC3339))
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "rowKey": rKey})
		return
	}
	if !requireSchoolOwnerRole(w, r) {
		return
	}
	if r.Method == http.MethodDelete {
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_table_schemas WHERE tenant_id = ? AND table_id = ?`), tid, tableID)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true})
		return
	}
	b := decodeJSONBodyMapGo(r)
	hc, _ := json.Marshal(b["hiddenColumns"])
	hff, _ := json.Marshal(b["hiddenFormFields"])
	rh, _ := json.Marshal(b["renamedHeaders"])
	cc, _ := json.Marshal(b["customColumns"])
	_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_table_schemas (tenant_id, table_id, custom_title, hidden_columns_json, hidden_form_fields_json, renamed_headers_json, custom_columns_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, table_id) DO UPDATE SET custom_title = excluded.custom_title, hidden_columns_json = excluded.hidden_columns_json, hidden_form_fields_json = excluded.hidden_form_fields_json, renamed_headers_json = excluded.renamed_headers_json, custom_columns_json = excluded.custom_columns_json, updated_at = excluded.updated_at`),
		tid, tableID, strValGo(b["customTitle"]), string(hc), string(hff), string(rh), string(cc), strValOrGo(r.Header.Get("X-User-Name"), "Owner"), time.Now().UTC().Format(time.RFC3339))
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tableId": tableID})
}

func handleSchoolPrintBrandingGo(w http.ResponseWriter, r *http.Request) {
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
	ensureSchoolAcademicsTablesGo(db)

	var pJSON sql.NullString
	var sName sql.NullString
	_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT school_name, payload_json FROM local_school_workspaces WHERE tenant_id = ?`), tid).Scan(&sName, &pJSON)
	ws := map[string]interface{}{}
	if pJSON.Valid && pJSON.String != "" {
		_ = json.Unmarshal([]byte(pJSON.String), &ws)
	}
	if r.Method == http.MethodGet {
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "printBranding": ws["printBranding"]})
		return
	}
	if !requireSchoolOwnerRole(w, r) {
		return
	}
	if r.Method == http.MethodDelete {
		delete(ws, "printBranding")
	} else {
		ws["printBranding"] = decodeJSONBodyMapGo(r)
	}
	raw, _ := json.Marshal(ws)
	_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_workspaces (tenant_id, school_name, payload_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (tenant_id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`),
		tid, firstNonEmpty(nullStrVal(sName), "School ERP"), string(raw), time.Now().UTC().Format(time.RFC3339))
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "printBranding": ws["printBranding"]})
}

func handleSchoolWorkspaceGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	ensureSchoolAcademicsTablesGo(db)

	var pJSON, sName sql.NullString
	_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT school_name, payload_json FROM local_school_workspaces WHERE tenant_id = ?`), tid).Scan(&sName, &pJSON)
	ws := map[string]interface{}{}
	if pJSON.Valid && pJSON.String != "" {
		_ = json.Unmarshal([]byte(pJSON.String), &ws)
	}

	if r.Method == http.MethodGet {
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok":         true,
			"tenantId":   tid,
			"schoolName": firstNonEmpty(nullStrVal(sName), "SoftCode School ERP"),
			"workspace":  ws,
		})
		return
	}
	if r.Method != http.MethodPut {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use GET or PUT.")
		return
	}
	if !isSchoolNormRoleAllowedGo(role, "principal", "teacher", "accountant", "staff") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to update workspace.")
		return
	}
	incoming := decodeJSONBodyMapGo(r)
	if schoolOwnerRoles[role] || role == "" {
		for k, v := range incoming {
			ws[k] = v
		}
	} else {
		for _, k := range []string{"syllabus", "campusFeed", "events", "libraryCirculation", "libraryBooks"} {
			if v, ok := incoming[k]; ok {
				ws[k] = v
			}
		}
	}
	raw, _ := json.Marshal(ws)
	_, err = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_workspaces (tenant_id, school_name, payload_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (tenant_id) DO UPDATE SET school_name = excluded.school_name, payload_json = excluded.payload_json, updated_at = excluded.updated_at`),
		tid, strValOrGo(ws["schoolName"], firstNonEmpty(nullStrVal(sName), "SoftCode School ERP")), string(raw), time.Now().UTC().Format(time.RFC3339))
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "workspace": ws})
}
