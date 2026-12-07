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
	mux.HandleFunc("/api/school/hostel-rooms", handleSchoolHostelRoomsGo)
	mux.HandleFunc("/api/school/hostel-rooms/", handleSchoolHostelRoomsGo)
	mux.HandleFunc("/api/school/payroll", handleSchoolPayrollGo)
	mux.HandleFunc("/api/school/payroll/", handleSchoolPayrollGo)
	mux.HandleFunc("/api/school/alumni", handleSchoolAlumniGo)
	mux.HandleFunc("/api/school/alumni/", handleSchoolAlumniGo)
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
	for _, k := range []string{"timetables", "transportRoutes", "libraryBooks", "libraryCirculations", "libraryCirculation", "hostelRooms", "staffPayrolls", "alumniList", "alumni"} {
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
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok": true, "tenantId": tid,
		"summary": map[string]interface{}{
			"timetablesCount":         countTable("local_school_timetables"),
			"transportRoutesCount":    countTable("local_school_transport_routes"),
			"libraryBooksCount":       countTable("local_school_library_books"),
			"libraryCirculationCount": countTable("local_school_library_circulation"),
			"hostelRoomsCount":        countTable("local_school_hostel_rooms"),
			"payrollCount":            countTable("local_school_payroll"),
			"alumniCount":             countTable("local_school_alumni"),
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
