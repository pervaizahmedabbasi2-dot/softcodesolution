package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

// registerSchoolNormalizedWorkspaceHTTPRoutesGo wires Step 3.3 normalized CRUD routes
// for timetables, transport routes, library books, library circulation, hostel rooms,
// staff payroll, alumni archive, and legacy workspace JSON blob migration (PostgreSQL & SQLite parity).
func registerSchoolNormalizedWorkspaceHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/workspace/migrate-normalized", handleSchoolWorkspaceMigrateNormalizedGo)
	mux.HandleFunc("/api/school/workspace/normalized-summary", handleSchoolWorkspaceNormalizedSummaryGo)
	mux.HandleFunc("/api/school/timetables", handleSchoolTimetablesGo)
	mux.HandleFunc("/api/school/timetables/", handleSchoolTimetablesGo)
	mux.HandleFunc("/api/school/transport-routes", handleSchoolTransportRoutesGo)
	mux.HandleFunc("/api/school/transport-routes/", handleSchoolTransportRoutesGo)
	mux.HandleFunc("/api/school/library-books", handleSchoolLibraryBooksGo)
	mux.HandleFunc("/api/school/library-books/", handleSchoolLibraryBooksGo)
	mux.HandleFunc("/api/school/library-circulation", handleSchoolLibraryCirculationGo)
	mux.HandleFunc("/api/school/library-circulation/", handleSchoolLibraryCirculationGo)
	mux.HandleFunc("/api/school/library-circulation/alerts", handleSchoolLibraryAlertsGo)
	mux.HandleFunc("/api/school/library-circulation/remind", handleSchoolLibraryRemindGo)
	mux.HandleFunc("/api/school/hostel-rooms", handleSchoolHostelRoomsGo)
	mux.HandleFunc("/api/school/hostel-rooms/", handleSchoolHostelRoomsGo)
	mux.HandleFunc("/api/school/payroll", handleSchoolPayrollGo)
	mux.HandleFunc("/api/school/payroll/", handleSchoolPayrollGo)
	mux.HandleFunc("/api/school/alumni", handleSchoolAlumniGo)
	mux.HandleFunc("/api/school/alumni/", handleSchoolAlumniGo)
	mux.HandleFunc("/api/school/visitor-passes", handleSchoolVisitorPassesGo)
	mux.HandleFunc("/api/school/visitor-passes/", handleSchoolVisitorPassesGo)
	mux.HandleFunc("/api/school/medical-records", handleSchoolMedicalRecordsGo)
	mux.HandleFunc("/api/school/medical-records/", handleSchoolMedicalRecordsGo)
	mux.HandleFunc("/api/school/disciplinary-incidents", handleSchoolDisciplinaryIncidentsGo)
	mux.HandleFunc("/api/school/disciplinary-incidents/", handleSchoolDisciplinaryIncidentsGo)
	mux.HandleFunc("/api/school/assets", handleSchoolAssetsGo)
	mux.HandleFunc("/api/school/assets/", handleSchoolAssetsGo)
	mux.HandleFunc("/api/school/stock-logs", handleSchoolStockLogsGo)
	mux.HandleFunc("/api/school/stock-logs/", handleSchoolStockLogsGo)
	mux.HandleFunc("/api/school/expenses", handleSchoolExpensesGo)
	mux.HandleFunc("/api/school/expenses/", handleSchoolExpensesGo)
	mux.HandleFunc("/api/school/events", handleSchoolEventsGo)
	mux.HandleFunc("/api/school/events/", handleSchoolEventsGo)
	mux.HandleFunc("/api/school/campus-feed", handleSchoolCampusFeedGo)
	mux.HandleFunc("/api/school/campus-feed/", handleSchoolCampusFeedGo)
	mux.HandleFunc("/api/school/inspections", handleSchoolInspectionsGo)
	mux.HandleFunc("/api/school/inspections/", handleSchoolInspectionsGo)
	mux.HandleFunc("/api/school/syllabus", handleSchoolSyllabusGo)
	mux.HandleFunc("/api/school/syllabus/", handleSchoolSyllabusGo)
}

func rebindSchoolNormSQLGo(query string) string {
	if !isPostgresDriverConfigured() {
		return query
	}
	var b strings.Builder
	b.Grow(len(query) + 16)
	idx := 1
	for i := 0; i < len(query); i++ {
		if query[i] == '?' {
			b.WriteByte('$')
			b.WriteString(strconv.Itoa(idx))
			idx++
		} else {
			b.WriteByte(query[i])
		}
	}
	return b.String()
}

func makeSchoolNormIDGo(prefix, raw string) string {
	clean := strings.TrimSpace(raw)
	if clean != "" {
		if len(clean) > 120 {
			return clean[:120]
		}
		return clean
	}
	buf := make([]byte, 6)
	_, _ = rand.Read(buf)
	return fmt.Sprintf("%s-%s", prefix, strings.ToUpper(hex.EncodeToString(buf)))
}

func parseSchoolNormPaginationGo(r *http.Request) (int, int, int, string) {
	page, err := strconv.Atoi(strings.TrimSpace(r.URL.Query().Get("page")))
	if err != nil || page < 1 {
		page = 1
	}
	limit, err := strconv.Atoi(strings.TrimSpace(r.URL.Query().Get("limit")))
	if err != nil || limit < 1 {
		limit = 100
	}
	if limit > 500 {
		limit = 500
	}
	search := strings.TrimSpace(r.URL.Query().Get("search"))
	if search == "" {
		search = strings.TrimSpace(r.URL.Query().Get("q"))
	}
	if len(search) > 120 {
		search = search[:120]
	}
	return page, limit, (page - 1) * limit, search
}

func ensureSchoolNormalizedWorkspaceSchemaGo(db *sql.DB) {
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
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_timetables (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			period VARCHAR(64) DEFAULT '', time_slot VARCHAR(64) DEFAULT '', day_of_week VARCHAR(32) DEFAULT 'Monday',
			subject VARCHAR(255) NOT NULL DEFAULT '', teacher_id VARCHAR(128) DEFAULT '', teacher_name VARCHAR(255) DEFAULT '',
			room VARCHAR(128) DEFAULT '', grade VARCHAR(128) DEFAULT '', section VARCHAR(64) DEFAULT '',
			topic TEXT DEFAULT '', delivery_mode VARCHAR(32) DEFAULT 'auto', last_held_date VARCHAR(64) DEFAULT '',
			is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_transport_routes (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			route_name VARCHAR(255) NOT NULL DEFAULT '', vehicle_no VARCHAR(128) DEFAULT '', driver_name VARCHAR(255) DEFAULT '',
			driver_phone VARCHAR(64) DEFAULT '', monthly_fee %s DEFAULT 0, capacity INTEGER DEFAULT 0,
			enrolled_students INTEGER DEFAULT 0, status VARCHAR(32) DEFAULT 'Active', notes TEXT DEFAULT '',
			is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_library_books (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			isbn VARCHAR(64) DEFAULT '', title VARCHAR(255) NOT NULL DEFAULT '', author VARCHAR(255) DEFAULT '',
			category VARCHAR(128) DEFAULT 'General', genre VARCHAR(128) DEFAULT '', subject VARCHAR(128) DEFAULT '',
			academic_grade_level VARCHAR(128) DEFAULT '', tags_json TEXT DEFAULT '[]',
			total_copies INTEGER DEFAULT 1, available_copies INTEGER DEFAULT 1, rack_no VARCHAR(64) DEFAULT '',
			is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_library_circulation (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			issue_no VARCHAR(128) DEFAULT '', book_id VARCHAR(128) NOT NULL DEFAULT '', book_title VARCHAR(255) DEFAULT '',
			isbn VARCHAR(64) DEFAULT '', borrower_type VARCHAR(32) DEFAULT 'Student', borrower_name VARCHAR(255) NOT NULL DEFAULT '',
			borrower_id VARCHAR(128) DEFAULT '', grade_or_dept VARCHAR(128) DEFAULT '', issue_date VARCHAR(64) DEFAULT '',
			due_date VARCHAR(64) DEFAULT '', return_date VARCHAR(64) DEFAULT '', status VARCHAR(32) DEFAULT 'Issued',
			overdue_days INTEGER DEFAULT 0, fine_amount %s DEFAULT 0, condition_notes TEXT DEFAULT '',
			is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_hostel_rooms (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			room_no VARCHAR(64) NOT NULL DEFAULT '', floor VARCHAR(64) DEFAULT '', capacity INTEGER DEFAULT 0,
			occupied INTEGER DEFAULT 0, warden VARCHAR(255) DEFAULT '', phone VARCHAR(64) DEFAULT '',
			mess_fee %s DEFAULT 0, status VARCHAR(32) DEFAULT 'Available', resident_students_json TEXT DEFAULT '[]',
			is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_payroll (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			staff_id VARCHAR(128) DEFAULT '', staff_name VARCHAR(255) NOT NULL DEFAULT '', role_title VARCHAR(128) DEFAULT '',
			month VARCHAR(64) NOT NULL DEFAULT '', base_salary %s DEFAULT 0, allowances %s DEFAULT 0,
			deductions %s DEFAULT 0, net_payable %s DEFAULT 0, status VARCHAR(32) DEFAULT 'Processing',
			payment_method VARCHAR(64) DEFAULT 'Bank Transfer', disbursed_date VARCHAR(64) DEFAULT '', notes TEXT DEFAULT '',
			is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, numType, numType, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_alumni (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			name VARCHAR(255) NOT NULL DEFAULT '', roll_no VARCHAR(64) DEFAULT '', batch_year VARCHAR(32) DEFAULT '',
			matric_class VARCHAR(128) DEFAULT '', slc_number VARCHAR(128) DEFAULT '', institute VARCHAR(255) DEFAULT '',
			phone VARCHAR(64) DEFAULT '', email VARCHAR(255) DEFAULT '', achievements TEXT DEFAULT '', gpa VARCHAR(32) DEFAULT '',
			is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_visitor_passes (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			visitor_name VARCHAR(255) NOT NULL DEFAULT '', cnic_or_phone VARCHAR(128) DEFAULT '', purpose VARCHAR(255) DEFAULT '',
			person_to_meet VARCHAR(255) DEFAULT '', gate_pass_no VARCHAR(128) DEFAULT '', check_in_time VARCHAR(64) DEFAULT '',
			check_out_time VARCHAR(64) DEFAULT '', status VARCHAR(32) DEFAULT 'In-School', vehicle_no VARCHAR(64) DEFAULT '',
			badge_no VARCHAR(64) DEFAULT '', version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0,
			created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_medical_records (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			student_id VARCHAR(128) DEFAULT '', student_name VARCHAR(255) NOT NULL DEFAULT '', roll_no VARCHAR(64) DEFAULT '',
			grade VARCHAR(128) DEFAULT '', blood_group VARCHAR(16) DEFAULT 'B+', vaccination_status VARCHAR(64) DEFAULT 'Up to Date',
			allergies TEXT DEFAULT 'None', chronic_conditions TEXT DEFAULT 'None', emergency_contact VARCHAR(128) DEFAULT '',
			doctor_name VARCHAR(255) DEFAULT '', last_checkup_date VARCHAR(64) DEFAULT '', medical_alert INTEGER DEFAULT 0,
			version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_disciplinary_incidents (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			student_id VARCHAR(128) DEFAULT '', student_name VARCHAR(255) NOT NULL DEFAULT '', roll_no VARCHAR(64) DEFAULT '',
			grade VARCHAR(128) DEFAULT '', incident_date VARCHAR(64) DEFAULT '', category VARCHAR(128) DEFAULT 'Discipline',
			description TEXT DEFAULT '', severity VARCHAR(32) DEFAULT 'Low', action_taken TEXT DEFAULT '',
			fine_amount %s DEFAULT 0, parent_notified INTEGER DEFAULT 0, status VARCHAR(32) DEFAULT 'Open',
			version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_assets (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			asset_code VARCHAR(128) DEFAULT '', name VARCHAR(255) NOT NULL DEFAULT '', category VARCHAR(128) DEFAULT 'Other',
			location VARCHAR(255) DEFAULT '', quantity INTEGER DEFAULT 1, unit_value %s DEFAULT 0,
			condition_status VARCHAR(64) DEFAULT 'Good', custodian VARCHAR(255) DEFAULT '', last_serviced VARCHAR(64) DEFAULT '',
			version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_stock_logs (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			ref_no VARCHAR(128) DEFAULT '', asset_id VARCHAR(128) DEFAULT '', asset_code VARCHAR(128) DEFAULT '',
			asset_name VARCHAR(255) NOT NULL DEFAULT '', category VARCHAR(128) DEFAULT '', location VARCHAR(255) DEFAULT '',
			direction VARCHAR(16) DEFAULT 'IN', qty_change INTEGER DEFAULT 0, previous_qty INTEGER DEFAULT 0,
			new_qty INTEGER DEFAULT 0, unit_value %s DEFAULT 0, total_value %s DEFAULT 0, handled_by VARCHAR(255) DEFAULT '',
			source VARCHAR(32) DEFAULT 'manual', notes TEXT DEFAULT '', logged_at VARCHAR(64) DEFAULT '',
			version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_expenses (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			title VARCHAR(255) NOT NULL DEFAULT '', category VARCHAR(128) DEFAULT 'Operations', amount %s DEFAULT 0,
			vendor VARCHAR(255) DEFAULT '', expense_date VARCHAR(64) DEFAULT '', payment_mode VARCHAR(64) DEFAULT 'Cash',
			receipt_no VARCHAR(128) DEFAULT '', description TEXT DEFAULT '', version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0,
			created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_events (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			title VARCHAR(255) NOT NULL DEFAULT '', description TEXT DEFAULT '', category VARCHAR(128) DEFAULT 'Academic',
			event_date VARCHAR(64) DEFAULT '', event_time VARCHAR(64) DEFAULT '', venue VARCHAR(255) DEFAULT '',
			chief_guest VARCHAR(255) DEFAULT '', organizer_name VARCHAR(255) DEFAULT '', status VARCHAR(64) DEFAULT 'Planning',
			allocated_budget %s DEFAULT 0, sponsor_collections %s DEFAULT 0, ticket_collections %s DEFAULT 0,
			total_expenses %s DEFAULT 0, net_surplus_or_deficit %s DEFAULT 0, coordinator_teacher VARCHAR(255) DEFAULT '',
			assigned_teachers_json TEXT DEFAULT '[]', sub_tasks_json TEXT DEFAULT '[]', expense_items_json TEXT DEFAULT '[]',
			is_published_to_portals INTEGER DEFAULT 0, published_at VARCHAR(64) DEFAULT '',
			attending_students_count INTEGER DEFAULT 0, attending_parents_count INTEGER DEFAULT 0,
			dress_code VARCHAR(255) DEFAULT '', student_rsvpd INTEGER DEFAULT 0, parent_rsvpd INTEGER DEFAULT 0,
			read_receipts_json TEXT DEFAULT '[]', version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0,
			created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, numType, numType, numType, numType, numType, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_campus_feed (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			author_name VARCHAR(255) NOT NULL DEFAULT '', author_role VARCHAR(64) DEFAULT 'Admin',
			author_designation VARCHAR(128) DEFAULT '', author_department VARCHAR(128) DEFAULT '',
			author_staff_id VARCHAR(128) DEFAULT '', dispatch_ref_no VARCHAR(128) DEFAULT '',
			title VARCHAR(255) NOT NULL DEFAULT '', content TEXT DEFAULT '', category VARCHAR(128) DEFAULT 'Announcement',
			purpose_category VARCHAR(128) DEFAULT '', target_class VARCHAR(128) DEFAULT 'All Classes',
			target_audience VARCHAR(128) DEFAULT 'All Parents & Students', urgency VARCHAR(32) DEFAULT 'Normal',
			posted_at VARCHAR(64) DEFAULT '', total_expected_recipients INTEGER DEFAULT 0,
			read_receipts_json TEXT DEFAULT '[]', likes_count INTEGER DEFAULT 0, is_liked INTEGER DEFAULT 0,
			comments_count INTEGER DEFAULT 0, is_pinned INTEGER DEFAULT 0, attached_file_url TEXT DEFAULT '',
			acknowledged_by_student INTEGER DEFAULT 0, acknowledged_by_parent INTEGER DEFAULT 0,
			version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_inspections (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			round_time VARCHAR(64) DEFAULT '', wing VARCHAR(128) DEFAULT '', location VARCHAR(255) NOT NULL DEFAULT '',
			uniform_discipline VARCHAR(64) DEFAULT 'Satisfactory', uniform_check VARCHAR(64) DEFAULT 'Satisfactory',
			teacher_punctuality VARCHAR(64) DEFAULT 'On Time', cleanliness_rating INTEGER DEFAULT 9,
			cleanliness_score INTEGER DEFAULT 9, remarks TEXT DEFAULT '', notes TEXT DEFAULT '',
			action_required TEXT DEFAULT '', logged_by VARCHAR(255) DEFAULT '', inspector_name VARCHAR(255) DEFAULT '',
			version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, tsType, tsType),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_school_syllabus (
			id VARCHAR(128) NOT NULL, tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01', wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
			grade VARCHAR(128) NOT NULL DEFAULT '', subject VARCHAR(255) NOT NULL DEFAULT '',
			teacher_name VARCHAR(255) DEFAULT '', total_chapters INTEGER DEFAULT 1, completed_chapters INTEGER DEFAULT 0,
			percentage INTEGER DEFAULT 0, status VARCHAR(64) DEFAULT 'On Track', last_reviewed VARCHAR(64) DEFAULT '',
			exam_portion_covered INTEGER DEFAULT 0, target_exam VARCHAR(128) DEFAULT '',
			version INTEGER DEFAULT 1, is_synced INTEGER DEFAULT 0, created_at %s, updated_at %s, PRIMARY KEY (tenant_id, id)
		)`, tsType, tsType),
	}
	for _, s := range stmts {
		_, _ = db.Exec(s)
	}
}

func isSchoolNormRoleAllowedGo(role string, allowed ...string) bool {
	clean := strings.ToLower(strings.TrimSpace(role))
	if clean == "" || schoolOwnerRoles[clean] {
		return true
	}
	for _, a := range allowed {
		if clean == a {
			return true
		}
	}
	return false
}

func schoolNormItemIDGo(path, prefix string) string {
	trimmed := strings.TrimPrefix(path, prefix)
	trimmed = strings.Trim(trimmed, "/")
	return trimmed
}

func handleSchoolWorkspaceMigrateNormalizedGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if role != "" && !schoolOwnerRoles[role] {
		writePhase3Error(w, http.StatusForbidden, "OWNER_REQUIRED", "Only School Owner can run workspace normalization migration.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolNormalizedWorkspaceSchemaGo(db)
	var rawPayload string
	if err := db.QueryRow(rebindSchoolNormSQLGo(`SELECT payload_json FROM local_school_workspaces WHERE tenant_id = ?`), tid).Scan(&rawPayload); err != nil {
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "migrated": map[string]interface{}{"strippedBlob": false}})
		return
	}
	var payload map[string]interface{}
	if err := json.Unmarshal([]byte(rawPayload), &payload); err != nil || payload == nil {
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "migrated": map[string]interface{}{"strippedBlob": false}})
		return
	}
	ctx := context.Background()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "TX_ERROR", err.Error())
		return
	}
	defer func() { _ = tx.Rollback() }()
	counts := map[string]int{
		"timetables": 0, "transportRoutes": 0, "libraryBooks": 0,
		"libraryCirculations": 0, "hostelRooms": 0, "staffPayrolls": 0, "alumniList": 0,
		"visitorGatePasses": 0, "studentMedicalRecords": 0, "disciplinaryIncidents": 0,
		"schoolAssets": 0, "stockInOutLogs": 0, "schoolExpenses": 0, "schoolEventsList": 0,
		"campusFeedPosts": 0, "dailyInspectionLogs": 0, "syllabusTracker": 0,
	}
	now := time.Now().UTC().Format(time.RFC3339)
	if arr, ok := payload["timetables"].([]interface{}); ok {
		for _, item := range arr {
			m, ok := item.(map[string]interface{})
			if !ok {
				continue
			}
			id := makeSchoolNormIDGo("TT", fmt.Sprint(m["id"]))
			_, _ = tx.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_timetables (id, tenant_id, branch_id, wing_id, period, time_slot, day_of_week, subject, teacher_name, room, grade, updated_at) VALUES (?, ?, 'BR-LHR-01', 'WNG-LHR-SR', ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO NOTHING`),
				id, tid, strValGo(m["period"]), strValGo(m["time"]), strValOrGo(m["day"], "Monday"), strValGo(m["subject"]), strValGo(m["teacher"]), strValGo(m["room"]), strValGo(m["grade"]), now)
			counts["timetables"]++
		}
	}
	for _, k := range []string{
		"timetables", "transportRoutes", "libraryBooks", "libraryCirculations", "libraryCirculation",
		"hostelRooms", "staffPayrolls", "alumniList", "alumni",
		"visitorGatePasses", "studentMedicalRecords", "disciplinaryIncidents", "schoolAssets",
		"stockInOutLogs", "schoolExpenses", "schoolEventsList", "campusFeedPosts",
		"dailyInspectionLogs", "syllabusTracker",
	} {
		delete(payload, k)
	}
	leanBytes, _ := json.Marshal(payload)
	_, _ = tx.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_workspaces SET payload_json = ?, updated_at = ? WHERE tenant_id = ?`), string(leanBytes), now, tid)
	if err := tx.Commit(); err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "TX_COMMIT_ERROR", err.Error())
		return
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "migrated": counts, "strippedBlob": true})
}

func handleSchoolWorkspaceNormalizedSummaryGo(w http.ResponseWriter, r *http.Request) {
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if role == "student" || role == "parent" {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Restricted from student/parent portals.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolNormalizedWorkspaceSchemaGo(db)
	countTable := func(tbl string) int {
		var c int
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM `+tbl+` WHERE tenant_id = ?`), tid).Scan(&c)
		return c
	}
	canSeeFin := role == "" || schoolOwnerRoles[role] || role == "principal" || role == "accountant"
	expCount := 0
	if canSeeFin {
		expCount = countTable("local_school_expenses")
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok": true, "tenantId": tid,
		"summary": map[string]interface{}{
			"timetablesCount":            countTable("local_school_timetables"),
			"transportRoutesCount":       countTable("local_school_transport_routes"),
			"libraryBooksCount":          countTable("local_school_library_books"),
			"libraryCirculationCount":    countTable("local_school_library_circulation"),
			"hostelRoomsCount":           countTable("local_school_hostel_rooms"),
			"payrollCount":               countTable("local_school_payroll"),
			"alumniCount":                countTable("local_school_alumni"),
			"visitorPassesCount":         countTable("local_school_visitor_passes"),
			"medicalRecordsCount":        countTable("local_school_medical_records"),
			"disciplinaryIncidentsCount": countTable("local_school_disciplinary_incidents"),
			"assetsCount":                countTable("local_school_assets"),
			"stockLogsCount":             countTable("local_school_stock_logs"),
			"expensesCount":              expCount,
			"eventsCount":                countTable("local_school_events"),
			"campusFeedCount":            countTable("local_school_campus_feed"),
			"inspectionsCount":           countTable("local_school_inspections"),
			"syllabusCount":              countTable("local_school_syllabus"),
		},
	})
}

func strValGo(v interface{}) string {
	if v == nil {
		return ""
	}
	return strings.TrimSpace(fmt.Sprint(v))
}

func strValOrGo(v interface{}, fallback string) string {
	s := strValGo(v)
	if s == "" {
		return fallback
	}
	return s
}

func floatValGo(v interface{}) float64 {
	switch n := v.(type) {
	case float64:
		return n
	case int:
		return float64(n)
	case string:
		f, _ := strconv.ParseFloat(strings.TrimSpace(n), 64)
		return f
	default:
		return 0
	}
}

func handleSchoolTimetablesGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_timetables", "/api/school/timetables", "TT", []string{"principal"}, false)
}

func handleSchoolTransportRoutesGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_transport_routes", "/api/school/transport-routes", "TR", []string{"principal"}, false)
}

func handleSchoolLibraryBooksGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_library_books", "/api/school/library-books", "BK", []string{"principal", "teacher"}, false)
}

func handleSchoolLibraryCirculationGo(w http.ResponseWriter, r *http.Request) {
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolNormalizedWorkspaceSchemaGo(db)
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	if r.Method == http.MethodPost {
		if !isSchoolNormRoleAllowedGo(role, "principal", "teacher") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to issue library books.")
			return
		}
		var b map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&b)
		borrowerName := strValGo(b["borrowerName"])
		if borrowerName == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "borrowerName is required.")
			return
		}
		bookID := strValGo(b["bookId"])
		id := makeSchoolNormIDGo("CIRC", strValGo(b["id"]))
		now := time.Now().UTC().Format(time.RFC3339)
		tx, err := db.BeginTx(context.Background(), nil)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "TX_ERROR", err.Error())
			return
		}
		defer func() { _ = tx.Rollback() }()
		if bookID != "" {
			var avail int
			if err := tx.QueryRow(rebindSchoolNormSQLGo(`SELECT available_copies FROM local_school_library_books WHERE tenant_id = ? AND id = ?`), tid, bookID).Scan(&avail); err == nil {
				if avail < 1 {
					writePhase3Error(w, http.StatusConflict, "NO_AVAILABLE_COPIES", "No available copies left for this book.")
					return
				}
				_, _ = tx.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_library_books SET available_copies = available_copies - 1, updated_at = ? WHERE tenant_id = ? AND id = ?`), now, tid, bookID)
			}
		}
		_, err = tx.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_library_circulation (id, tenant_id, branch_id, wing_id, issue_no, book_id, book_title, borrower_name, borrower_id, status, updated_at) VALUES (?, ?, 'BR-LHR-01', 'WNG-LHR-SR', ?, ?, ?, ?, ?, ?, ?)`),
			id, tid, strValOrGo(b["issueNo"], "ISS-"+id), bookID, strValGo(b["bookTitle"]), borrowerName, strValGo(b["borrowerId"]), strValOrGo(b["status"], "Issued"), now)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		if err := tx.Commit(); err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "TX_COMMIT_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": id})
		return
	}
	handleSchoolGenericNormalizedGo(w, r, "local_school_library_circulation", "/api/school/library-circulation", "CIRC", []string{"principal", "teacher"}, false)
}

func handleSchoolHostelRoomsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_hostel_rooms", "/api/school/hostel-rooms", "HST", []string{"principal"}, true)
}

func handleSchoolPayrollGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_payroll", "/api/school/payroll", "PAY", []string{}, true)
}

func handleSchoolAlumniGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_alumni", "/api/school/alumni", "ALM", []string{"principal"}, true)
}

func handleSchoolVisitorPassesGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_visitor_passes", "/api/school/visitor-passes", "VIS", []string{"principal", "teacher"}, true)
}

func handleSchoolMedicalRecordsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_medical_records", "/api/school/medical-records", "MED", []string{"principal", "teacher"}, false)
}

func handleSchoolDisciplinaryIncidentsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_disciplinary_incidents", "/api/school/disciplinary-incidents", "DISC", []string{"principal"}, false)
}

func handleSchoolAssetsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_assets", "/api/school/assets", "AST", []string{"principal", "accountant"}, true)
}

func handleSchoolStockLogsGo(w http.ResponseWriter, r *http.Request) {
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if r.Method == http.MethodPost {
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to log stock changes.")
			return
		}
		db := getGlobalWebDB()
		if db == nil {
			writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
			return
		}
		ensureSchoolNormalizedWorkspaceSchemaGo(db)
		tid := resolveSchoolTenantID(r, "")
		var b map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&b)
		assetID := strValGo(b["assetId"])
		assetName := strValGo(b["assetName"])
		if assetID == "" && assetName == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "assetId or assetName is required.")
			return
		}
		dir := strings.ToUpper(strValOrGo(b["direction"], "IN"))
		if dir != "OUT" {
			dir = "IN"
		}
		qty := int(floatValGo(b["qtyChange"]))
		if qty < 1 {
			qty = 1
		}
		id := makeSchoolNormIDGo("STKLOG", strValGo(b["id"]))
		now := time.Now().UTC().Format(time.RFC3339)
		tx, err := db.BeginTx(context.Background(), nil)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "TX_ERROR", err.Error())
			return
		}
		defer func() { _ = tx.Rollback() }()
		prevQty := int(floatValGo(b["previousQty"]))
		newQty := int(floatValGo(b["newQty"]))
		if assetID != "" {
			var curQty int
			if err := tx.QueryRow(rebindSchoolNormSQLGo(`SELECT quantity FROM local_school_assets WHERE tenant_id = ? AND id = ?`), tid, assetID).Scan(&curQty); err == nil {
				if b["adjustAsset"] == true || (b["previousQty"] == nil && b["newQty"] == nil) {
					prevQty = curQty
					if dir == "OUT" && curQty < qty {
						writePhase3Error(w, http.StatusConflict, "INSUFFICIENT_STOCK", "Insufficient asset stock quantity available for dispatch.")
						return
					}
					if dir == "IN" {
						newQty = curQty + qty
					} else {
						newQty = curQty - qty
					}
					_, _ = tx.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_assets SET quantity = ?, version = version + 1, updated_at = ? WHERE tenant_id = ? AND id = ?`), newQty, now, tid, assetID)
				}
			}
		}
		_, err = tx.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_stock_logs (id, tenant_id, branch_id, wing_id, ref_no, asset_id, asset_code, asset_name, category, location, direction, qty_change, previous_qty, new_qty, unit_value, total_value, handled_by, source, notes, logged_at, updated_at) VALUES (?, ?, 'BR-LHR-01', 'WNG-LHR-SR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
			id, tid, strValOrGo(b["refNo"], id), assetID, strValGo(b["assetCode"]), assetName, strValGo(b["category"]), strValGo(b["location"]), dir, qty, prevQty, newQty, floatValGo(b["unitValue"]), floatValGo(b["totalValue"]), strValGo(b["handledBy"]), strValOrGo(b["source"], "manual"), strValGo(b["notes"]), strValOrGo(b["timestamp"], now), now)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		if err := tx.Commit(); err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "TX_COMMIT_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": id, "tenantId": tid})
		return
	}
	handleSchoolGenericNormalizedGo(w, r, "local_school_stock_logs", "/api/school/stock-logs", "STKLOG", []string{"principal", "accountant"}, true)
}

func handleSchoolExpensesGo(w http.ResponseWriter, r *http.Request) {
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to access school expenses.")
		return
	}
	handleSchoolGenericNormalizedGo(w, r, "local_school_expenses", "/api/school/expenses", "EXP", []string{"principal", "accountant"}, true)
}

func handleSchoolEventsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_events", "/api/school/events", "EVT", []string{"principal"}, false)
}

func handleSchoolCampusFeedGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_campus_feed", "/api/school/campus-feed", "FEED", []string{"principal", "teacher"}, false)
}

func handleSchoolInspectionsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_inspections", "/api/school/inspections", "RND", []string{"principal"}, true)
}

func handleSchoolSyllabusGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolGenericNormalizedGo(w, r, "local_school_syllabus", "/api/school/syllabus", "SYL", []string{"principal", "teacher"}, false)
}

func handleSchoolGenericNormalizedGo(w http.ResponseWriter, r *http.Request, table, prefix, idPrefix string, writeRoles []string, restrictFamilyRead bool) {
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
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	ensureSchoolNormalizedWorkspaceSchemaGo(db)
	id := schoolNormItemIDGo(r.URL.Path, prefix)

	switch r.Method {
	case http.MethodGet:
		if restrictFamilyRead && (role == "student" || role == "parent") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to view this resource.")
			return
		}
		page, limit, offset, _ := parseSchoolNormPaginationGo(r)
		args := []interface{}{tid}
		where := "tenant_id = ?"
		if scope.BranchFilter != "" {
			where += " AND branch_id = ?"
			args = append(args, scope.BranchFilter)
		}
		if scope.WingFilter != "" {
			where += " AND wing_id = ?"
			args = append(args, scope.WingFilter)
		}
		var total int
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM `+table+` WHERE `+where), args...).Scan(&total)
		qArgs := append(append([]interface{}{}, args...), limit, offset)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, branch_id, wing_id FROM `+table+` WHERE `+where+` ORDER BY id ASC LIMIT ? OFFSET ?`), qArgs...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		items := []map[string]interface{}{}
		for rows.Next() {
			var rid, bid, wid string
			if rows.Scan(&rid, &bid, &wid) == nil {
				items = append(items, map[string]interface{}{"id": rid, "branchId": bid, "wingId": wid})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "tenantId": tid, "total": total, "page": page, "limit": limit, "items": items,
		})
	case http.MethodDelete:
		if !isSchoolNormRoleAllowedGo(role, writeRoles...) || id == "" {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to delete record.")
			return
		}
		res, err := db.Exec(rebindSchoolNormSQLGo(`DELETE FROM `+table+` WHERE tenant_id = ? AND id = ?`), tid, id)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		aff, _ := res.RowsAffected()
		if aff == 0 {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Record not found.")
			return
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true, "id": id})
	case http.MethodPost, http.MethodPut:
		if !isSchoolNormRoleAllowedGo(role, writeRoles...) {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to modify record.")
			return
		}
		var b map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&b)
		recID := id
		if recID == "" {
			recID = makeSchoolNormIDGo(idPrefix, strValGo(b["id"]))
		}
		branchID := strValOrGo(b["branchId"], strValOrGo(scope.WriteBranchID, "BR-LHR-01"))
		wingID := strValOrGo(b["wingId"], strValOrGo(scope.WriteWingID, "WNG-LHR-SR"))
		now := time.Now().UTC().Format(time.RFC3339)
		switch table {
		case "local_school_timetables":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_timetables (id, tenant_id, branch_id, wing_id, period, time_slot, day_of_week, subject, teacher_name, room, grade, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET subject = excluded.subject, time_slot = excluded.time_slot, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["period"]), strValOrGo(b["time"], strValGo(b["timeSlot"])), strValOrGo(b["day"], "Monday"), strValGo(b["subject"]), strValGo(b["teacher"]), strValGo(b["room"]), strValGo(b["grade"]), now)
		case "local_school_transport_routes":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_transport_routes (id, tenant_id, branch_id, wing_id, route_name, vehicle_no, driver_name, monthly_fee, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET route_name = excluded.route_name, status = excluded.status, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["routeName"]), strValGo(b["vehicleNo"]), strValGo(b["driverName"]), floatValGo(b["monthlyFee"]), strValOrGo(b["status"], "Active"), now)
		case "local_school_library_books":
			tot := int(floatValGo(b["totalCopies"]))
			if tot < 1 {
				tot = 1
			}
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_library_books (id, tenant_id, branch_id, wing_id, isbn, title, author, category, total_copies, available_copies, rack_no, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET title = excluded.title, total_copies = excluded.total_copies, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["isbn"]), strValGo(b["title"]), strValGo(b["author"]), strValOrGo(b["category"], "General"), tot, tot, strValGo(b["rackNo"]), now)
		case "local_school_hostel_rooms":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_hostel_rooms (id, tenant_id, branch_id, wing_id, room_no, floor, warden, mess_fee, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["roomNo"]), strValGo(b["floor"]), strValGo(b["warden"]), floatValGo(b["messFee"]), strValOrGo(b["status"], "Available"), now)
		case "local_school_payroll":
			base := floatValGo(b["baseSalary"])
			allow := floatValGo(b["allowances"])
			ded := floatValGo(b["deductions"])
			net := base + allow - ded
			if net < 0 {
				net = 0
			}
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_payroll (id, tenant_id, branch_id, wing_id, staff_id, staff_name, role_title, month, base_salary, allowances, deductions, net_payable, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET status = excluded.status, net_payable = excluded.net_payable, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["staffId"]), strValGo(b["staffName"]), strValGo(b["role"]), strValGo(b["month"]), base, allow, ded, net, strValOrGo(b["status"], "Processing"), now)
		case "local_school_alumni":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_alumni (id, tenant_id, branch_id, wing_id, name, roll_no, batch_year, slc_number, institute, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET name = excluded.name, batch_year = excluded.batch_year, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["name"]), strValGo(b["rollNo"]), strValGo(b["batchYear"]), strValGo(b["slcNumber"]), strValGo(b["institute"]), now)
		case "local_school_visitor_passes":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_visitor_passes (id, tenant_id, branch_id, wing_id, visitor_name, cnic_or_phone, purpose, person_to_meet, gate_pass_no, check_in_time, check_out_time, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET status = excluded.status, check_out_time = excluded.check_out_time, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["visitorName"]), strValGo(b["cnicOrPhone"]), strValGo(b["purpose"]), strValGo(b["personToMeet"]), strValOrGo(b["gatePassNo"], recID), strValGo(b["checkInTime"]), strValGo(b["checkOutTime"]), strValOrGo(b["status"], "In-School"), now)
		case "local_school_medical_records":
			alertInt := 0
			if b["medicalAlert"] == true {
				alertInt = 1
			}
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_medical_records (id, tenant_id, branch_id, wing_id, student_id, student_name, roll_no, grade, blood_group, vaccination_status, allergies, emergency_contact, medical_alert, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET allergies = excluded.allergies, medical_alert = excluded.medical_alert, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["studentId"]), strValGo(b["studentName"]), strValGo(b["rollNo"]), strValGo(b["grade"]), strValOrGo(b["bloodGroup"], "B+"), strValOrGo(b["vaccinationStatus"], "Up to Date"), strValOrGo(b["allergies"], "None"), strValGo(b["emergencyContact"]), alertInt, now)
		case "local_school_disciplinary_incidents":
			notifiedInt := 0
			if b["parentNotified"] == true {
				notifiedInt = 1
			}
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_disciplinary_incidents (id, tenant_id, branch_id, wing_id, student_id, student_name, roll_no, grade, incident_date, category, description, severity, action_taken, fine_amount, parent_notified, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET status = excluded.status, action_taken = excluded.action_taken, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["studentId"]), strValGo(b["studentName"]), strValGo(b["rollNo"]), strValGo(b["grade"]), strValGo(b["date"]), strValOrGo(b["category"], "Discipline"), strValGo(b["description"]), strValOrGo(b["severity"], "Low"), strValGo(b["actionTaken"]), floatValGo(b["fineAmount"]), notifiedInt, strValOrGo(b["status"], "Open"), now)
		case "local_school_assets":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_assets (id, tenant_id, branch_id, wing_id, asset_code, name, category, location, quantity, unit_value, condition_status, custodian, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET quantity = excluded.quantity, condition_status = excluded.condition_status, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["assetCode"]), strValGo(b["name"]), strValOrGo(b["category"], "Other"), strValGo(b["location"]), int(floatValGo(b["quantity"])), floatValGo(b["unitValue"]), strValOrGo(b["condition"], "Good"), strValGo(b["custodian"]), now)
		case "local_school_expenses":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_expenses (id, tenant_id, branch_id, wing_id, title, category, amount, vendor, expense_date, payment_mode, receipt_no, description, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET title = excluded.title, amount = excluded.amount, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["title"]), strValOrGo(b["category"], "Operations"), floatValGo(b["amount"]), strValGo(b["vendor"]), strValGo(b["date"]), strValOrGo(b["paymentMode"], "Cash"), strValGo(b["receiptNo"]), strValGo(b["description"]), now)
		case "local_school_events":
			pubInt := 0
			if b["isPublishedToPortals"] == true {
				pubInt = 1
			}
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_events (id, tenant_id, branch_id, wing_id, title, description, category, event_date, venue, status, allocated_budget, total_expenses, is_published_to_portals, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET title = excluded.title, status = excluded.status, is_published_to_portals = excluded.is_published_to_portals, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["title"]), strValGo(b["description"]), strValOrGo(b["category"], "Academic"), strValGo(b["eventDate"]), strValGo(b["venue"]), strValOrGo(b["status"], "Planning"), floatValGo(b["allocatedBudget"]), floatValGo(b["totalExpenses"]), pubInt, now)
		case "local_school_campus_feed":
			pinnedInt := 0
			if b["isPinned"] == true {
				pinnedInt = 1
			}
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_campus_feed (id, tenant_id, branch_id, wing_id, author_name, author_role, title, content, category, target_class, target_audience, urgency, is_pinned, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET title = excluded.title, content = excluded.content, is_pinned = excluded.is_pinned, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValOrGo(b["authorName"], "School Admin"), strValOrGo(b["authorRole"], "Admin"), strValGo(b["title"]), strValGo(b["content"]), strValOrGo(b["category"], "Announcement"), strValOrGo(b["targetClass"], "All Classes"), strValOrGo(b["targetAudience"], "All Parents & Students"), strValOrGo(b["urgency"], "Normal"), pinnedInt, now)
		case "local_school_inspections":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_inspections (id, tenant_id, branch_id, wing_id, round_time, wing, location, uniform_check, teacher_punctuality, cleanliness_score, notes, inspector_name, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET location = excluded.location, notes = excluded.notes, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValOrGo(b["roundTime"], strValGo(b["time"])), strValGo(b["wing"]), strValGo(b["location"]), strValOrGo(b["uniformCheck"], "Satisfactory"), strValOrGo(b["teacherPunctuality"], "On Time"), int(floatValGo(b["cleanlinessScore"])), strValOrGo(b["notes"], strValGo(b["remarks"])), strValOrGo(b["inspectorName"], strValGo(b["loggedBy"])), now)
		case "local_school_syllabus":
			_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_syllabus (id, tenant_id, branch_id, wing_id, grade, subject, teacher_name, total_chapters, completed_chapters, percentage, status, target_exam, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, id) DO UPDATE SET completed_chapters = excluded.completed_chapters, percentage = excluded.percentage, status = excluded.status, updated_at = excluded.updated_at`),
				recID, tid, branchID, wingID, strValGo(b["grade"]), strValGo(b["subject"]), strValOrGo(b["teacherName"], strValGo(b["teacher"])), int(floatValGo(b["totalChapters"])), int(floatValGo(b["completedChapters"])), int(floatValGo(b["percentage"])), strValOrGo(b["status"], "On Track"), strValGo(b["targetExam"]), now)
		}
		code := http.StatusOK
		if r.Method == http.MethodPost {
			code = http.StatusCreated
		}
		writePhase3JSON(w, code, map[string]interface{}{"ok": true, "id": recID, "tenantId": tid})
	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolLibraryRemindGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "POST required.")
		return
	}
	role := resolveSchoolUserRole(r)
	if role == "student" || role == "parent" {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to trigger library reminders.")
		return
	}

	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	channel := strings.ToUpper(strValOrGo(b["channel"], "WHATSAPP"))
	dryRun := b["dryRun"] == true

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable.")
		return
	}
	defer db.Close()

	var logs []map[string]interface{}
	if rawIDs, ok := b["circulationIds"].([]interface{}); ok {
		for _, rawID := range rawIDs {
			cID := strValGo(rawID)
			if cID == "" {
				continue
			}
			var borrowerName, bookTitle string
			var fineAmount float64
			var borrowerID sql.NullString
			err := db.QueryRow(rebindSchoolNormSQLGo(`SELECT borrower_name, book_title, fine_amount, borrower_id FROM local_school_library_circulation WHERE tenant_id = ? AND id = ?`), tid, cID).Scan(&borrowerName, &bookTitle, &fineAmount, &borrowerID)
			if err != nil {
				continue
			}
			status := "DRY_RUN_READY"
			if !dryRun {
				status = "DISPATCHED"
				logID := fmt.Sprintf("LAL-%d-%s", time.Now().UnixMilli(), randomHexToken(2))
				_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_library_alert_logs (id, tenant_id, branch_id, wing_id, circulation_id, borrower_id, borrower_name, book_title, fine_amount, channel, status, sent_at, is_synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 0)`),
					logID, tid, school.DefaultBranchID, school.DefaultWingID, cID, borrowerID.String, borrowerName, bookTitle, fineAmount, channel, status)
				_ = dispatchNotificationMessageGo(r.Context(), db, channel, "CUSTOMER", tid, logID, borrowerName, "", "Library Due Reminder", fmt.Sprintf("Overdue reminder for '%s'. Fine: PKR %.0f", bookTitle, fineAmount), "SCHOOL_LIBRARY_ALERT", "", "en_US", "", cID, fineAmount)
			}
			logs = append(logs, map[string]interface{}{
				"id":            fmt.Sprintf("LAL-%d", time.Now().UnixMilli()),
				"circulationId": cID,
				"borrowerName":  borrowerName,
				"bookTitle":     bookTitle,
				"fineAmount":    fineAmount,
				"channel":       channel,
				"status":        status,
			})
		}
	}

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":    true,
		"total": len(logs),
		"logs":  logs,
	})
}

func handleSchoolLibraryAlertsGo(w http.ResponseWriter, r *http.Request) {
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
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable.")
		return
	}
	defer db.Close()

	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, tenant_id, branch_id, wing_id, circulation_id, borrower_id, borrower_name, book_title, fine_amount, channel, status, sent_at FROM local_school_library_alert_logs WHERE tenant_id = ? ORDER BY sent_at DESC`), tid)
	if err != nil {
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "total": 0, "logs": []interface{}{}})
		return
	}
	defer rows.Close()

	var logs []map[string]interface{}
	for rows.Next() {
		var id, tID, bID, wID, cID, bwID, bName, title, ch, st, sAt string
		var fine float64
		if rows.Scan(&id, &tID, &bID, &wID, &cID, &bwID, &bName, &title, &fine, &ch, &st, &sAt) == nil {
			logs = append(logs, map[string]interface{}{
				"id":            id,
				"tenantId":      tID,
				"branchId":      bID,
				"wingId":        wID,
				"circulationId": cID,
				"borrowerId":    bwID,
				"borrowerName":  bName,
				"bookTitle":     title,
				"fineAmount":    fine,
				"channel":       ch,
				"status":        st,
				"sentAt":        sAt,
			})
		}
	}

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":    true,
		"total": len(logs),
		"logs":  logs,
	})
}

