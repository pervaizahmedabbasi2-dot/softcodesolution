package main

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

func registerSchoolCoreHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/branches", handleSchoolBranchesGo)
	mux.HandleFunc("/api/school/branches/", handleSchoolBranchesGo)
	mux.HandleFunc("/api/school/wings", handleSchoolWingsGo)
	mux.HandleFunc("/api/school/wings/", handleSchoolWingsGo)
	mux.HandleFunc("/api/school/students", handleSchoolStudentsGo)
	mux.HandleFunc("/api/school/students/", handleSchoolStudentsGo)
	mux.HandleFunc("/api/school/students/promote", handleSchoolStudentsPromoteGo)
	mux.HandleFunc("/api/school/students/slc", handleSchoolStudentsSLCGo)
	mux.HandleFunc("/api/school/admissions", handleSchoolAdmissionsGo)
	mux.HandleFunc("/api/school/admissions/", handleSchoolAdmissionsGo)
}

func seedDefaultBranchesForTenantGo(db *sql.DB, tid string) {
	if db == nil {
		return
	}
	var cnt int
	_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM local_school_branches WHERE tenant_id = ?`), tid).Scan(&cnt)
	if cnt > 0 {
		return
	}
	for _, br := range school.DefaultBranches() {
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_branches (id, tenant_id, code, name, city, address, phone, principal_name, accountant_name, established_year, status)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO NOTHING
		`), br.ID, tid, br.Code, br.Name, br.City, br.Address, br.Phone, br.PrincipalName, br.AccountantName, br.EstablishedYear, br.Status)
	}
}

func seedDefaultWingsForTenantGo(db *sql.DB, tid string) {
	if db == nil {
		return
	}
	seedDefaultBranchesForTenantGo(db, tid)
	var cnt int
	_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM local_school_wings WHERE tenant_id = ?`), tid).Scan(&cnt)
	if cnt > 0 {
		return
	}
	for _, wn := range school.DefaultWings() {
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_wings (id, tenant_id, branch_id, code, name, wing_type, grade_range, head_name, status)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO NOTHING
		`), wn.ID, tid, wn.BranchID, wn.Code, wn.Name, wn.Type, wn.GradeRange, wn.HeadName, wn.Status)
	}
}

func handleSchoolBranchesGo(w http.ResponseWriter, r *http.Request) {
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
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/branches")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	seedDefaultBranchesForTenantGo(db, tid)

	switch r.Method {
	case http.MethodGet:
		query := `SELECT id, tenant_id, code, name, COALESCE(city,''), COALESCE(address,''), COALESCE(phone,''), COALESCE(principal_name,''), COALESCE(accountant_name,''), COALESCE(established_year,''), COALESCE(status,'ACTIVE') FROM local_school_branches WHERE tenant_id = ?`
		args := []interface{}{tid}
		if scope.BranchFilter != "" {
			query += " AND id = ?"
			args = append(args, scope.BranchFilter)
		}
		query += " ORDER BY id ASC"
		rows, err := db.Query(rebindSchoolNormSQLGo(query), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		list := []map[string]interface{}{}
		for rows.Next() {
			var id, rtid, code, name, city, addr, phone, prin, acc, yr, st sql.NullString
			if rows.Scan(&id, &rtid, &code, &name, &city, &addr, &phone, &prin, &acc, &yr, &st) == nil {
				list = append(list, map[string]interface{}{
					"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid),
					"code": nullStrVal(code), "name": nullStrVal(name), "city": nullStrVal(city),
					"address": nullStrVal(addr), "phone": nullStrVal(phone), "principalName": nullStrVal(prin),
					"accountantName": nullStrVal(acc), "establishedYear": nullStrVal(yr), "status": firstNonEmpty(nullStrVal(st), "ACTIVE"),
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "branches": list})

	case http.MethodPost:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		b := decodeJSONBodyMapGo(r)
		name := strValGo(b["name"])
		if name == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Branch name is required.")
			return
		}
		id := makeSchoolNormIDGo("BR", strValGo(b["id"]))
		code := strValOrGo(b["code"], id)
		city := strValGo(b["city"])
		addr := strValGo(b["address"])
		phone := strValGo(b["phone"])
		prin := strValGo(b["principalName"])
		acc := strValGo(b["accountantName"])
		yr := strValOrGo(b["establishedYear"], time.Now().UTC().Format("2006"))
		st := strValOrGo(b["status"], "ACTIVE")

		_, err := db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_branches (id, tenant_id, code, name, city, address, phone, principal_name, accountant_name, established_year, status)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`), id, tid, code, name, city, addr, phone, prin, acc, yr, st)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		recordSchoolAudit(db, tid, id, school.DefaultWingID, strValOrGo(r.Header.Get("X-User-Name"), "School Owner"), "owner", "Branch Created", "Administration", id, name, code, "Normal Audit")
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"branch": map[string]interface{}{
				"id": id, "tenantId": tid, "code": code, "name": name, "city": city,
				"address": addr, "phone": phone, "principalName": prin, "accountantName": acc,
				"establishedYear": yr, "status": st,
			},
		})

	case http.MethodPut:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Branch ID is required.")
			return
		}
		var exists int
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM local_school_branches WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exists)
		if exists == 0 {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Branch not found")
			return
		}
		b := decodeJSONBodyMapGo(r)
		_, err := db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_branches SET
				code = COALESCE(NULLIF(?, ''), code),
				name = COALESCE(NULLIF(?, ''), name),
				city = COALESCE(NULLIF(?, ''), city),
				address = COALESCE(NULLIF(?, ''), address),
				phone = COALESCE(NULLIF(?, ''), phone),
				principal_name = COALESCE(NULLIF(?, ''), principal_name),
				accountant_name = COALESCE(NULLIF(?, ''), accountant_name),
				established_year = COALESCE(NULLIF(?, ''), established_year),
				status = COALESCE(NULLIF(?, ''), status)
			WHERE id = ? AND tenant_id = ?
		`), strValGo(b["code"]), strValGo(b["name"]), strValGo(b["city"]), strValGo(b["address"]),
			strValGo(b["phone"]), strValGo(b["principalName"]), strValGo(b["accountantName"]),
			strValGo(b["establishedYear"]), strValGo(b["status"]), itemID, tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		var id, rtid, code, name, city, addr, phone, prin, acc, yr, st sql.NullString
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT id, tenant_id, code, name, COALESCE(city,''), COALESCE(address,''), COALESCE(phone,''), COALESCE(principal_name,''), COALESCE(accountant_name,''), COALESCE(established_year,''), COALESCE(status,'ACTIVE') FROM local_school_branches WHERE id = ? AND tenant_id = ?`), itemID, tid).
			Scan(&id, &rtid, &code, &name, &city, &addr, &phone, &prin, &acc, &yr, &st)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok": true,
			"branch": map[string]interface{}{
				"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid), "code": nullStrVal(code),
				"name": nullStrVal(name), "city": nullStrVal(city), "address": nullStrVal(addr),
				"phone": nullStrVal(phone), "principalName": nullStrVal(prin), "accountantName": nullStrVal(acc),
				"establishedYear": nullStrVal(yr), "status": firstNonEmpty(nullStrVal(st), "ACTIVE"),
			},
		})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Branch ID is required.")
			return
		}
		var totalCnt int
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM local_school_branches WHERE tenant_id = ?`), tid).Scan(&totalCnt)
		if totalCnt <= 1 {
			writePhase3Error(w, http.StatusBadRequest, "LAST_BRANCH_PROTECTED", "At least one campus branch must remain active.")
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_branches WHERE id = ? AND tenant_id = ?`), itemID, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolWingsGo(w http.ResponseWriter, r *http.Request) {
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
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/wings")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	seedDefaultWingsForTenantGo(db, tid)
	maps := getSchoolBranchWingMaps(db, tid)

	switch r.Method {
	case http.MethodGet:
		query := `SELECT id, tenant_id, branch_id, code, name, COALESCE(wing_type,'General'), COALESCE(grade_range,''), COALESCE(head_name,''), COALESCE(status,'ACTIVE') FROM local_school_wings WHERE tenant_id = ?`
		args := []interface{}{tid}
		if scope.BranchFilter != "" {
			query += " AND branch_id = ?"
			args = append(args, scope.BranchFilter)
		}
		if scope.WingFilter != "" {
			query += " AND id = ?"
			args = append(args, scope.WingFilter)
		}
		query += " ORDER BY id ASC"
		rows, err := db.Query(rebindSchoolNormSQLGo(query), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		list := []map[string]interface{}{}
		for rows.Next() {
			var id, rtid, bid, code, name, wtype, gr, head, st sql.NullString
			if rows.Scan(&id, &rtid, &bid, &code, &name, &wtype, &gr, &head, &st) == nil {
				branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
				list = append(list, map[string]interface{}{
					"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid),
					"branchId": branchID, "branchName": maps.branchName(branchID),
					"code": nullStrVal(code), "name": nullStrVal(name),
					"type": firstNonEmpty(nullStrVal(wtype), "General"), "wingType": firstNonEmpty(nullStrVal(wtype), "General"),
					"gradeRange": nullStrVal(gr), "headName": nullStrVal(head),
					"status": firstNonEmpty(nullStrVal(st), "ACTIVE"),
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "wings": list})

	case http.MethodPost:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		b := decodeJSONBodyMapGo(r)
		name := strValGo(b["name"])
		branchID := strValOrGo(b["branchId"], strValOrGo(b["branch_id"], school.DefaultBranchID))
		if name == "" || branchID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Wing name and branchId are required.")
			return
		}
		var brExists int
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM local_school_branches WHERE id = ? AND tenant_id = ?`), branchID, tid).Scan(&brExists)
		if brExists == 0 {
			writePhase3Error(w, http.StatusNotFound, "BRANCH_NOT_FOUND", "Target parent branch does not exist for this tenant.")
			return
		}
		id := makeSchoolNormIDGo("WNG", strValGo(b["id"]))
		code := strValOrGo(b["code"], id)
		wtype := strValOrGo(b["type"], strValOrGo(b["wingType"], "General"))
		gr := strValGo(b["gradeRange"])
		head := strValGo(b["headName"])
		st := strValOrGo(b["status"], "ACTIVE")

		_, err := db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_wings (id, tenant_id, branch_id, code, name, wing_type, grade_range, head_name, status)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		`), id, tid, branchID, code, name, wtype, gr, head, st)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"wing": map[string]interface{}{
				"id": id, "tenantId": tid, "branchId": branchID, "branchName": maps.branchName(branchID),
				"code": code, "name": name, "type": wtype, "wingType": wtype,
				"gradeRange": gr, "headName": head, "status": st,
			},
		})

	case http.MethodPut:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Wing ID is required.")
			return
		}
		var exists int
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM local_school_wings WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exists)
		if exists == 0 {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Wing not found")
			return
		}
		b := decodeJSONBodyMapGo(r)
		wtype := strValOrGo(b["type"], strValGo(b["wingType"]))
		_, err := db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_wings SET
				branch_id = COALESCE(NULLIF(?, ''), branch_id),
				code = COALESCE(NULLIF(?, ''), code),
				name = COALESCE(NULLIF(?, ''), name),
				wing_type = COALESCE(NULLIF(?, ''), wing_type),
				grade_range = COALESCE(NULLIF(?, ''), grade_range),
				head_name = COALESCE(NULLIF(?, ''), head_name),
				status = COALESCE(NULLIF(?, ''), status)
			WHERE id = ? AND tenant_id = ?
		`), strValOrGo(b["branchId"], strValGo(b["branch_id"])), strValGo(b["code"]), strValGo(b["name"]),
			wtype, strValGo(b["gradeRange"]), strValGo(b["headName"]), strValGo(b["status"]), itemID, tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		var id, rtid, bid, code, name, wt, gr, head, st sql.NullString
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT id, tenant_id, branch_id, code, name, COALESCE(wing_type,'General'), COALESCE(grade_range,''), COALESCE(head_name,''), COALESCE(status,'ACTIVE') FROM local_school_wings WHERE id = ? AND tenant_id = ?`), itemID, tid).
			Scan(&id, &rtid, &bid, &code, &name, &wt, &gr, &head, &st)
		branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok": true,
			"wing": map[string]interface{}{
				"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid),
				"branchId": branchID, "branchName": maps.branchName(branchID), "code": nullStrVal(code),
				"name": nullStrVal(name), "type": firstNonEmpty(nullStrVal(wt), "General"),
				"gradeRange": nullStrVal(gr), "headName": nullStrVal(head), "status": firstNonEmpty(nullStrVal(st), "ACTIVE"),
			},
		})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Wing ID is required.")
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_wings WHERE id = ? AND tenant_id = ?`), itemID, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

const studentSelectColsGo = `
	id, tenant_id, branch_id, wing_id, roll_no, full_name, grade, section, gender, dob,
	student_bform, passport_no, nationality, blood_group, guardian_name, guardian_relation,
	guardian_cnic, guardian_occupation, guardian_email, phone, emergency_contact, address,
	previous_school, medical_conditions, fee_amount, due_bakaya, fee_status, attendance_rate,
	admission_date, status, rfid_card, is_synced
`

func scanAndMapStudentRowGo(rows *sql.Rows, db *sql.DB, tid string, maps schoolNameMaps) (map[string]interface{}, error) {
	var (
		id, rtid, bid, wid, rollNo, fullName, grade, sec, gen, dob            sql.NullString
		bform, pass, nat, bg, gName, gRel, gCnic, gOcc, gEmail, phone         sql.NullString
		emerg, addr, prevSch, med, feeStatus, attRate, admDate, status, rfid  sql.NullString
		feeAmt, dueBak                                                        sql.NullFloat64
		isSynced                                                              sql.NullInt64
	)
	if err := rows.Scan(
		&id, &rtid, &bid, &wid, &rollNo, &fullName, &grade, &sec, &gen, &dob,
		&bform, &pass, &nat, &bg, &gName, &gRel,
		&gCnic, &gOcc, &gEmail, &phone, &emerg, &addr,
		&prevSch, &med, &feeAmt, &dueBak, &feeStatus, &attRate,
		&admDate, &status, &rfid, &isSynced,
	); err != nil {
		return nil, err
	}
	rowTid := firstNonEmpty(nullStrVal(rtid), tid)
	branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
	wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
	return map[string]interface{}{
		"id":                 nullStrVal(id),
		"tenantId":           rowTid,
		"branchId":           branchID,
		"branchName":         maps.branchName(branchID),
		"wingId":             wingID,
		"wingName":           maps.wingName(wingID),
		"rollNo":             nullStrVal(rollNo),
		"fullName":           vaultDecryptField(db, rowTid, nullStrVal(fullName)),
		"grade":              nullStrVal(grade),
		"section":            firstNonEmpty(nullStrVal(sec), "A"),
		"gender":             firstNonEmpty(nullStrVal(gen), "Male"),
		"dob":                nullStrVal(dob),
		"studentBForm":       vaultDecryptField(db, rowTid, nullStrVal(bform)),
		"passportNo":         vaultDecryptField(db, rowTid, nullStrVal(pass)),
		"nationality":        firstNonEmpty(nullStrVal(nat), "Pakistani"),
		"bloodGroup":         firstNonEmpty(nullStrVal(bg), "B+"),
		"guardianName":       vaultDecryptField(db, rowTid, nullStrVal(gName)),
		"guardianRelation":   firstNonEmpty(nullStrVal(gRel), "Father"),
		"guardianCnic":       vaultDecryptField(db, rowTid, nullStrVal(gCnic)),
		"guardianOccupation": nullStrVal(gOcc),
		"guardianEmail":      vaultDecryptField(db, rowTid, nullStrVal(gEmail)),
		"phone":              vaultDecryptField(db, rowTid, nullStrVal(phone)),
		"emergencyContact":   vaultDecryptField(db, rowTid, nullStrVal(emerg)),
		"address":            vaultDecryptField(db, rowTid, nullStrVal(addr)),
		"previousSchool":     nullStrVal(prevSch),
		"medicalConditions":  firstNonEmpty(nullStrVal(med), "None"),
		"feeAmount":          nullFloatVal(feeAmt, 18000),
		"dueBakaya":          nullFloatVal(dueBak, 0),
		"feeStatus":          firstNonEmpty(nullStrVal(feeStatus), "PENDING"),
		"attendanceRate":     firstNonEmpty(nullStrVal(attRate), "96%"),
		"admissionDate":      nullStrVal(admDate),
		"status":             firstNonEmpty(nullStrVal(status), "ACTIVE"),
		"rfidCard":           nullStrVal(rfid),
		"isSynced":           nullIntVal(isSynced, 0) == 1,
	}, nil
}

func fetchSingleStudentGo(db *sql.DB, tid, id string, maps schoolNameMaps) map[string]interface{} {
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+studentSelectColsGo+` FROM local_school_students WHERE id = ? AND tenant_id = ? LIMIT 1`), id, tid)
	if err != nil {
		return nil
	}
	defer rows.Close()
	if rows.Next() {
		obj, err := scanAndMapStudentRowGo(rows, db, tid, maps)
		if err == nil {
			return obj
		}
	}
	return nil
}

func handleSchoolStudentsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/students")

	var b map[string]interface{}
	if r.Method == http.MethodPost || r.Method == http.MethodPut {
		b = decodeJSONBodyMapGo(r)
	}
	bodyBranch := ""
	bodyWing := ""
	if b != nil {
		bodyBranch = strValOrGo(b["branchId"], strValGo(b["branch_id"]))
		bodyWing = strValOrGo(b["wingId"], strValGo(b["wing_id"]))
	}
	scope := resolveSchoolScope(r, bodyBranch, bodyWing)
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	seedDefaultWingsForTenantGo(db, tid)
	maps := getSchoolBranchWingMaps(db, tid)

	switch r.Method {
	case http.MethodGet:
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		query := `SELECT ` + studentSelectColsGo + ` FROM local_school_students WHERE tenant_id = ?` + scSQL
		args := append([]interface{}{tid}, scArgs...)
		if gr := strings.TrimSpace(r.URL.Query().Get("grade")); gr != "" {
			query += " AND LOWER(grade) = LOWER(?)"
			args = append(args, gr)
		}
		if itemID != "" {
			query += " AND id = ?"
			args = append(args, itemID)
		}
		query += " ORDER BY created_at DESC LIMIT 500"
		rows, err := db.Query(rebindSchoolNormSQLGo(query), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
		search := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("search")))
		students := []map[string]interface{}{}
		for rows.Next() {
			obj, sErr := scanAndMapStudentRowGo(rows, db, tid, maps)
			if sErr != nil {
				continue
			}
			sid := strValGo(obj["id"])
			rno := strValGo(obj["rollNo"])
			gr := strValGo(obj["grade"])
			if iso.IsStrictSelfStudentOrParent && !iso.isStudentAllowed(sid, rno) {
				continue
			}
			if iso.IsStrictTeacher && !iso.isGradeAllowedForTeacher(gr) {
				continue
			}
			if search != "" {
				hay := strings.ToLower(strValGo(obj["fullName"]) + " " + rno + " " + gr + " " + strValGo(obj["guardianName"]))
				if !strings.Contains(hay, search) {
					continue
				}
			}
			students = append(students, obj)
		}
		if itemID != "" {
			if len(students) == 0 {
				writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Student record not found")
				return
			}
			writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "student": students[0]})
			return
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "students": students})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can register new students.")
			return
		}
		fullName := strValOrGo(b["fullName"], strValGo(b["name"]))
		grade := strValGo(b["grade"])
		if fullName == "" || grade == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Student fullName and grade are required.")
			return
		}
		id := makeSchoolNormIDGo("STD", strValGo(b["id"]))
		rollNo := strValOrGo(b["rollNo"], "SCH-"+time.Now().UTC().Format("2006")+"-"+randomHexToken(2))
		guardianName := strValOrGo(b["guardianName"], strValGo(b["guardian"]))
		phone := strValOrGo(b["phone"], strValGo(b["guardianPhone"]))
		feeAmt := floatValGo(b["feeAmount"])
		if feeAmt <= 0 {
			feeAmt = 18000
		}
		dueBak := floatValGo(b["dueBakaya"])
		feeSt := strValOrGo(b["feeStatus"], "PENDING")
		if dueBak == 0 && feeSt == "PENDING" {
			// preserve explicit 0 or pending if supplied
		}
		admDate := strValOrGo(b["admissionDate"], time.Now().UTC().Format("2006-01-02"))
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, err := db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_students (
				id, tenant_id, branch_id, wing_id, roll_no, full_name, grade, section, gender, dob,
				student_bform, passport_no, nationality, blood_group, guardian_name, guardian_relation,
				guardian_cnic, guardian_occupation, guardian_email, phone, emergency_contact, address,
				previous_school, medical_conditions, fee_amount, due_bakaya, fee_status, attendance_rate,
				admission_date, status, rfid_card, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
		`),
			id, tid, branchID, wingID, rollNo, vaultEncryptField(db, tid, fullName), grade,
			strValOrGo(b["section"], "A"), strValOrGo(b["gender"], "Male"), strValGo(b["dob"]),
			vaultEncryptField(db, tid, strValGo(b["studentBForm"])),
			vaultEncryptField(db, tid, strValGo(b["passportNo"])),
			strValOrGo(b["nationality"], "Pakistani"), strValOrGo(b["bloodGroup"], "B+"),
			vaultEncryptField(db, tid, guardianName), strValOrGo(b["guardianRelation"], "Father"),
			vaultEncryptField(db, tid, strValGo(b["guardianCnic"])), strValGo(b["guardianOccupation"]),
			vaultEncryptField(db, tid, strValGo(b["guardianEmail"])), vaultEncryptField(db, tid, phone),
			vaultEncryptField(db, tid, strValGo(b["emergencyContact"])), vaultEncryptField(db, tid, strValGo(b["address"])),
			strValGo(b["previousSchool"]), strValOrGo(b["medicalConditions"], "None"),
			feeAmt, math.Max(0, dueBak), feeSt, strValOrGo(b["attendanceRate"], "100%"),
			admDate, strValOrGo(b["status"], "ACTIVE"), strValGo(b["rfidCard"]),
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		recordSchoolAudit(db, tid, branchID, wingID, strValOrGo(r.Header.Get("X-User-Name"), role), role, "Student Enrolled", "Academics", id, fullName+" ("+rollNo+")", grade, "Normal Audit")
		saved := fetchSingleStudentGo(db, tid, id, maps)
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "message": "Student registered", "student": saved})

	case http.MethodPut:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can modify student profiles.")
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Student ID is required.")
			return
		}
		var exBranch, exWing sql.NullString
		err := db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id FROM local_school_students WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exBranch, &exWing)
		if err != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Student not found for this tenant")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exBranch), nullStrVal(exWing)); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		var encFullName, encGuardian, encPhone, encBForm, encCnic, encEmail, encEmerg, encAddr string
		if fn := strValOrGo(b["fullName"], strValGo(b["name"])); fn != "" {
			encFullName = vaultEncryptField(db, tid, fn)
		}
		if gn := strValOrGo(b["guardianName"], strValGo(b["guardian"])); gn != "" {
			encGuardian = vaultEncryptField(db, tid, gn)
		}
		if ph := strValOrGo(b["phone"], strValGo(b["guardianPhone"])); ph != "" {
			encPhone = vaultEncryptField(db, tid, ph)
		}
		if bf := strValGo(b["studentBForm"]); bf != "" {
			encBForm = vaultEncryptField(db, tid, bf)
		}
		if cn := strValGo(b["guardianCnic"]); cn != "" {
			encCnic = vaultEncryptField(db, tid, cn)
		}
		if em := strValGo(b["guardianEmail"]); em != "" {
			encEmail = vaultEncryptField(db, tid, em)
		}
		if er := strValGo(b["emergencyContact"]); er != "" {
			encEmerg = vaultEncryptField(db, tid, er)
		}
		if ad := strValGo(b["address"]); ad != "" {
			encAddr = vaultEncryptField(db, tid, ad)
		}

		var feeArg, dueArg interface{}
		if _, hasFee := b["feeAmount"]; hasFee {
			feeArg = floatValGo(b["feeAmount"])
		}
		if _, hasDue := b["dueBakaya"]; hasDue {
			dueArg = floatValGo(b["dueBakaya"])
		}
		_, err = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_students SET
				branch_id = COALESCE(NULLIF(?, ''), branch_id),
				wing_id = COALESCE(NULLIF(?, ''), wing_id),
				roll_no = COALESCE(NULLIF(?, ''), roll_no),
				full_name = COALESCE(NULLIF(?, ''), full_name),
				grade = COALESCE(NULLIF(?, ''), grade),
				section = COALESCE(NULLIF(?, ''), section),
				gender = COALESCE(NULLIF(?, ''), gender),
				dob = COALESCE(NULLIF(?, ''), dob),
				student_bform = COALESCE(NULLIF(?, ''), student_bform),
				blood_group = COALESCE(NULLIF(?, ''), blood_group),
				guardian_name = COALESCE(NULLIF(?, ''), guardian_name),
				guardian_relation = COALESCE(NULLIF(?, ''), guardian_relation),
				guardian_cnic = COALESCE(NULLIF(?, ''), guardian_cnic),
				guardian_occupation = COALESCE(NULLIF(?, ''), guardian_occupation),
				guardian_email = COALESCE(NULLIF(?, ''), guardian_email),
				phone = COALESCE(NULLIF(?, ''), phone),
				emergency_contact = COALESCE(NULLIF(?, ''), emergency_contact),
				address = COALESCE(NULLIF(?, ''), address),
				previous_school = COALESCE(NULLIF(?, ''), previous_school),
				medical_conditions = COALESCE(NULLIF(?, ''), medical_conditions),
				fee_amount = COALESCE(?, fee_amount),
				due_bakaya = COALESCE(?, due_bakaya),
				fee_status = COALESCE(NULLIF(?, ''), fee_status),
				attendance_rate = COALESCE(NULLIF(?, ''), attendance_rate),
				status = COALESCE(NULLIF(?, ''), status),
				rfid_card = COALESCE(NULLIF(?, ''), rfid_card),
				is_synced = 0
			WHERE id = ? AND tenant_id = ?
		`),
			normalizeSchoolScopeVal(strValOrGo(b["branchId"], strValGo(b["branch_id"]))),
			normalizeSchoolScopeVal(strValOrGo(b["wingId"], strValGo(b["wing_id"]))),
			strValGo(b["rollNo"]), encFullName, strValGo(b["grade"]), strValGo(b["section"]),
			strValGo(b["gender"]), strValGo(b["dob"]), encBForm, strValGo(b["bloodGroup"]),
			encGuardian, strValGo(b["guardianRelation"]), encCnic, strValGo(b["guardianOccupation"]),
			encEmail, encPhone, encEmerg, encAddr, strValGo(b["previousSchool"]), strValGo(b["medicalConditions"]),
			feeArg, dueArg, strValGo(b["feeStatus"]), strValGo(b["attendanceRate"]), strValGo(b["status"]),
			strValGo(b["rfidCard"]), itemID, tid,
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		updated := fetchSingleStudentGo(db, tid, itemID, maps)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "message": "Student record updated", "student": updated})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Student ID is required.")
			return
		}
		var exBranch, exWing, exName sql.NullString
		err := db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id, full_name FROM local_school_students WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exBranch, &exWing, &exName)
		if err != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Student not found for this tenant")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exBranch), nullStrVal(exWing)); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_students WHERE id = ? AND tenant_id = ?`), itemID, tid)
		recordSchoolAudit(db, tid, firstNonEmpty(nullStrVal(exBranch), scope.WriteBranchID), firstNonEmpty(nullStrVal(exWing), scope.WriteWingID),
			strValOrGo(r.Header.Get("X-User-Name"), "Campus Admin"), role, "Student Registry Deletion", "Administrative",
			itemID, "Deleted student profile "+vaultDecryptField(db, tid, nullStrVal(exName)), "", "Compliance Flag")
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "message": "Student removed from tenant registry", "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolStudentsPromoteGo(w http.ResponseWriter, r *http.Request) {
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
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can promote students.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	toGrade := strValGo(b["toGrade"])
	fromGrade := strValGo(b["fromGrade"])
	if toGrade == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Target grade (toGrade) is required.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()

	var count int64
	if rawIDs, ok := b["studentIds"].([]interface{}); ok && len(rawIDs) > 0 {
		for _, rawID := range rawIDs {
			sid := strValGo(rawID)
			if sid == "" {
				continue
			}
			var exB, exW sql.NullString
			if db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id FROM local_school_students WHERE id = ? AND tenant_id = ?`), sid, tid).Scan(&exB, &exW) != nil {
				continue
			}
			if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exB), nullStrVal(exW)); st != 0 {
				writePhase3Error(w, st, code, msg)
				return
			}
			if res, e := db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_students SET grade = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`), toGrade, sid, tid); e == nil {
				if n, _ := res.RowsAffected(); n > 0 {
					count += n
				}
			}
		}
	} else if fromGrade != "" {
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{toGrade, fromGrade, tid}, scArgs...)
		if res, e := db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_students SET grade = ?, is_synced = 0 WHERE grade = ? AND tenant_id = ?`+scSQL), args...); e == nil {
			if n, _ := res.RowsAffected(); n > 0 {
				count = n
			}
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": fmt.Sprintf("Successfully promoted %d student(s) to %s", count, toGrade),
		"count":   count,
	})
}

func handleSchoolStudentsSLCGo(w http.ResponseWriter, r *http.Request) {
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
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can issue School Leaving Certificates.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	studentID := strValGo(b["studentId"])
	if studentID == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "studentId is required.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	maps := getSchoolBranchWingMaps(db, tid)
	stu := fetchSingleStudentGo(db, tid, studentID, maps)
	if stu == nil {
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Student not found for this tenant")
		return
	}
	if st, code, msg := assertSchoolRecordScope(scope, strValGo(stu["branchId"]), strValGo(stu["wingId"])); st != 0 {
		writePhase3Error(w, st, code, msg)
		return
	}

	newStatus := "ALUMNI / SLC ISSUED"
	slcDate := time.Now().UTC().Format("2006-01-02")
	slcSerial := fmt.Sprintf("SLC-%d-%s", time.Now().UTC().Year(), strings.ToUpper(randomHexToken(2)))
	reason := strValOrGo(b["reason"], "Parent Relocation / Graduated")
	conduct := strValOrGo(b["conduct"], "Exemplary & Diligent")
	_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_students SET status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`), newStatus, studentID, tid)

	stu["status"] = newStatus
	stu["slcDate"] = slcDate
	stu["slcSerial"] = slcSerial
	stu["slcReason"] = reason
	stu["slcConduct"] = conduct
	recordSchoolAudit(db, tid, strValGo(stu["branchId"]), strValGo(stu["wingId"]),
		strValOrGo(r.Header.Get("X-User-Name"), role), role, "Student Leaving Certificate (SLC)", "Administrative",
		slcSerial, fmt.Sprintf("%s (%s)", strValGo(stu["fullName"]), strValGo(stu["rollNo"])),
		fmt.Sprintf("Issued SLC %s. Reason: %s. Conduct: %s.", slcSerial, reason, conduct), "Normal Audit")

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": fmt.Sprintf("School Leaving Certificate generated for %s", strValGo(stu["fullName"])),
		"student": stu,
	})
}

const admissionSelectColsGo = `
	id, tenant_id, branch_id, wing_id, applicant, applied_for, section, roll_no,
	father_name, relation, father_cnic, student_bform, dob, gender, blood_group,
	phone, email, father_occupation, address, previous_school, emergency_contact,
	medical_notes, admission_fee, tuition_fee, discount, initial_payment_status,
	score, status, source, decision_remarks, date
`

func scanAndMapAdmissionRowGo(rows *sql.Rows, db *sql.DB, tid string, maps schoolNameMaps) (map[string]interface{}, error) {
	var (
		id, rtid, bid, wid, app, appFor, sec, roll, fname, rel, fcnic, bform, dob, gen, bg sql.NullString
		phone, email, focc, addr, prev, emerg, med, initPay, score, status, src, rem, dt    sql.NullString
		admFee, tuiFee, disc                                                                sql.NullFloat64
	)
	if err := rows.Scan(
		&id, &rtid, &bid, &wid, &app, &appFor, &sec, &roll,
		&fname, &rel, &fcnic, &bform, &dob, &gen, &bg,
		&phone, &email, &focc, &addr, &prev, &emerg,
		&med, &admFee, &tuiFee, &disc, &initPay,
		&score, &status, &src, &rem, &dt,
	); err != nil {
		return nil, err
	}
	rowTid := firstNonEmpty(nullStrVal(rtid), tid)
	branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
	wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
	return map[string]interface{}{
		"id":                   nullStrVal(id),
		"tenantId":             rowTid,
		"branchId":             branchID,
		"branchName":           maps.branchName(branchID),
		"wingId":               wingID,
		"wingName":             maps.wingName(wingID),
		"applicant":            vaultDecryptField(db, rowTid, nullStrVal(app)),
		"appliedFor":           nullStrVal(appFor),
		"section":              firstNonEmpty(nullStrVal(sec), "A"),
		"rollNo":               nullStrVal(roll),
		"fatherName":           vaultDecryptField(db, rowTid, nullStrVal(fname)),
		"relation":             firstNonEmpty(nullStrVal(rel), "Father"),
		"fatherCnic":           vaultDecryptField(db, rowTid, nullStrVal(fcnic)),
		"studentBForm":         vaultDecryptField(db, rowTid, nullStrVal(bform)),
		"dob":                  nullStrVal(dob),
		"gender":               firstNonEmpty(nullStrVal(gen), "Male"),
		"bloodGroup":           firstNonEmpty(nullStrVal(bg), "B+"),
		"phone":                vaultDecryptField(db, rowTid, nullStrVal(phone)),
		"email":                vaultDecryptField(db, rowTid, nullStrVal(email)),
		"fatherOccupation":     nullStrVal(focc),
		"address":              vaultDecryptField(db, rowTid, nullStrVal(addr)),
		"previousSchool":       nullStrVal(prev),
		"medicalNotes":         firstNonEmpty(nullStrVal(med), "None"),
		"emergencyContact":     vaultDecryptField(db, rowTid, nullStrVal(emerg)),
		"admissionFee":         nullFloatVal(admFee, 25000),
		"tuitionFee":           nullFloatVal(tuiFee, 18000),
		"discount":             nullFloatVal(disc, 0),
		"initialPaymentStatus": firstNonEmpty(nullStrVal(initPay), "Paid"),
		"score":                firstNonEmpty(nullStrVal(score), "Pending Assessment"),
		"status":               firstNonEmpty(nullStrVal(status), "Pending"),
		"source":               firstNonEmpty(nullStrVal(src), "School Office Direct"),
		"decisionRemarks":      nullStrVal(rem),
		"date":                 nullStrVal(dt),
	}, nil
}

func fetchSingleAdmissionGo(db *sql.DB, tid, id string, maps schoolNameMaps) map[string]interface{} {
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+admissionSelectColsGo+` FROM local_school_admissions WHERE id = ? AND tenant_id = ? LIMIT 1`), id, tid)
	if err != nil {
		return nil
	}
	defer rows.Close()
	if rows.Next() {
		obj, err := scanAndMapAdmissionRowGo(rows, db, tid, maps)
		if err == nil {
			return obj
		}
	}
	return nil
}

func handleSchoolAdmissionsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	rest := schoolNormItemIDGo(r.URL.Path, "/api/school/admissions")
	parts := strings.Split(rest, "/")
	itemID := parts[0]

	var b map[string]interface{}
	if r.Method == http.MethodPost || r.Method == http.MethodPut {
		b = decodeJSONBodyMapGo(r)
	}
	bodyBranch, bodyWing := "", ""
	if b != nil {
		bodyBranch = strValOrGo(b["branchId"], strValGo(b["branch_id"]))
		bodyWing = strValOrGo(b["wingId"], strValGo(b["wing_id"]))
	}
	scope := resolveSchoolScope(r, bodyBranch, bodyWing)
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	maps := getSchoolBranchWingMaps(db, tid)

	// POST /api/school/admissions/{id}/approve
	if len(parts) == 2 && parts[1] == "approve" && r.Method == http.MethodPost {
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can approve admissions.")
			return
		}
		adm := fetchSingleAdmissionGo(db, tid, itemID, maps)
		if adm == nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Admission application not found")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, strValGo(adm["branchId"]), strValGo(adm["wingId"])); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		remarks := strValOrGo(b["remarks"], "Approved and Enrolled into Active Student Directory")
		_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_admissions SET status = 'Approved', decision_remarks = ? WHERE id = ? AND tenant_id = ?`), remarks, itemID, tid)

		stdID := makeSchoolNormIDGo("STD", "")
		rollNo := strValOrGo(adm["rollNo"], "SCH-"+time.Now().UTC().Format("2006")+"-"+strings.ToUpper(randomHexToken(2)))
		tuition := floatValGo(adm["tuitionFee"])
		if tuition <= 0 {
			tuition = 18000
		}
		feeAmt := math.Max(0, tuition-floatValGo(adm["discount"]))
		initPaid := strings.EqualFold(strValOrGo(adm["initialPaymentStatus"], "Paid"), "Paid")
		dueBak := feeAmt
		feeSt := "PENDING"
		if initPaid {
			dueBak = 0
			feeSt = "PAID"
		}
		admDate := time.Now().UTC().Format("2006-01-02")

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_students (
				id, tenant_id, branch_id, wing_id, roll_no, full_name, grade, section, gender, dob,
				student_bform, blood_group, guardian_name, guardian_relation, guardian_cnic,
				guardian_occupation, guardian_email, phone, emergency_contact, address,
				previous_school, medical_conditions, fee_amount, due_bakaya, fee_status,
				attendance_rate, admission_date, status, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '100%', ?, 'ACTIVE', 0)
		`),
			stdID, tid, strValGo(adm["branchId"]), strValGo(adm["wingId"]), rollNo,
			vaultEncryptField(db, tid, strValGo(adm["applicant"])), strValGo(adm["appliedFor"]),
			strValOrGo(adm["section"], "A"), strValOrGo(adm["gender"], "Male"), strValGo(adm["dob"]),
			vaultEncryptField(db, tid, strValGo(adm["studentBForm"])), strValOrGo(adm["bloodGroup"], "B+"),
			vaultEncryptField(db, tid, strValGo(adm["fatherName"])), strValOrGo(adm["relation"], "Father"),
			vaultEncryptField(db, tid, strValGo(adm["fatherCnic"])), strValGo(adm["fatherOccupation"]),
			vaultEncryptField(db, tid, strValGo(adm["email"])), vaultEncryptField(db, tid, strValGo(adm["phone"])),
			vaultEncryptField(db, tid, strValGo(adm["emergencyContact"])), vaultEncryptField(db, tid, strValGo(adm["address"])),
			strValGo(adm["previousSchool"]), strValOrGo(adm["medicalNotes"], "None"),
			feeAmt, dueBak, feeSt, admDate,
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		enrolled := fetchSingleStudentGo(db, tid, stdID, maps)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok":      true,
			"message": fmt.Sprintf("%s approved and enrolled cleanly.", strValGo(adm["applicant"])),
			"student": enrolled,
		})
		return
	}

	switch r.Method {
	case http.MethodGet:
		iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
		if iso.IsStrictSelfStudentOrParent || iso.IsStrictTeacher {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner, Principal, or Accountant can view campus admission applications.")
			return
		}
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+admissionSelectColsGo+` FROM local_school_admissions WHERE tenant_id = ?`+scSQL+` ORDER BY created_at DESC LIMIT 300`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		list := []map[string]interface{}{}
		for rows.Next() {
			obj, sErr := scanAndMapAdmissionRowGo(rows, db, tid, maps)
			if sErr == nil {
				list = append(list, obj)
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "admissions": list})

	case http.MethodPost:
		applicant := strValOrGo(b["applicant"], strValGo(b["fullName"]))
		appliedFor := strValOrGo(b["appliedFor"], strValGo(b["grade"]))
		fatherName := strValOrGo(b["fatherName"], strValGo(b["guardianName"]))
		phone := strValGo(b["phone"])
		if applicant == "" || appliedFor == "" || fatherName == "" || phone == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Applicant name, class appliedFor, fatherName, and phone are required.")
			return
		}
		admFee := floatValGo(b["admissionFee"])
		if _, hasAdmFee := b["admissionFee"]; !hasAdmFee {
			admFee = 25000
		}
		tuiFee := floatValGo(b["tuitionFee"])
		if _, hasTuiFee := b["tuitionFee"]; !hasTuiFee {
			tuiFee = 18000
		}
		discount := floatValGo(b["discount"])
		if admFee < 0 || tuiFee < 0 || discount < 0 {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Fee values cannot be negative.")
			return
		}
		isAdminOrPrincipal := role == "" || schoolOwnerRoles[role] || role == "principal"
		initStatus := "Pending"
		initRemarks := ""
		if isAdminOrPrincipal {
			initStatus = strValOrGo(b["status"], "Pending")
			initRemarks = strValGo(b["decisionRemarks"])
		}
		id := makeSchoolNormIDGo("ADM", strValGo(b["id"]))
		date := strValOrGo(b["date"], time.Now().UTC().Format("2006-01-02"))
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_admissions (
				id, tenant_id, branch_id, wing_id, applicant, applied_for, section, roll_no,
				father_name, relation, father_cnic, student_bform, dob, gender, blood_group,
				phone, email, father_occupation, address, previous_school, emergency_contact,
				medical_notes, admission_fee, tuition_fee, discount, initial_payment_status,
				score, status, source, decision_remarks, date
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`),
			id, tid, branchID, wingID, vaultEncryptField(db, tid, applicant), appliedFor,
			strValOrGo(b["section"], "A"), strValGo(b["rollNo"]), vaultEncryptField(db, tid, fatherName),
			strValOrGo(b["relation"], "Father"), vaultEncryptField(db, tid, strValGo(b["fatherCnic"])),
			vaultEncryptField(db, tid, strValGo(b["studentBForm"])), strValGo(b["dob"]),
			strValOrGo(b["gender"], "Male"), strValOrGo(b["bloodGroup"], "B+"),
			vaultEncryptField(db, tid, phone), vaultEncryptField(db, tid, strValGo(b["email"])),
			strValGo(b["fatherOccupation"]), vaultEncryptField(db, tid, strValGo(b["address"])),
			strValGo(b["previousSchool"]), vaultEncryptField(db, tid, strValGo(b["emergencyContact"])),
			strValOrGo(b["medicalNotes"], "None"), admFee, tuiFee, discount,
			strValOrGo(b["initialPaymentStatus"], "Paid"), strValOrGo(b["score"], "Pending Assessment"),
			initStatus, strValOrGo(b["source"], "School Office Direct"), initRemarks, date,
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		saved := fetchSingleAdmissionGo(db, tid, id, maps)
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "admission": saved})

	case http.MethodPut:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can update admissions.")
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Admission ID is required.")
			return
		}
		existing := fetchSingleAdmissionGo(db, tid, itemID, maps)
		if existing == nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Admission application not found")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, strValGo(existing["branchId"]), strValGo(existing["wingId"])); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		var encApp, encFname, encPhone string
		if a := strValGo(b["applicant"]); a != "" {
			encApp = vaultEncryptField(db, tid, a)
		}
		if f := strValGo(b["fatherName"]); f != "" {
			encFname = vaultEncryptField(db, tid, f)
		}
		if p := strValGo(b["phone"]); p != "" {
			encPhone = vaultEncryptField(db, tid, p)
		}
		_, err = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_admissions SET
				branch_id = COALESCE(NULLIF(?, ''), branch_id),
				wing_id = COALESCE(NULLIF(?, ''), wing_id),
				applicant = COALESCE(NULLIF(?, ''), applicant),
				applied_for = COALESCE(NULLIF(?, ''), applied_for),
				section = COALESCE(NULLIF(?, ''), section),
				father_name = COALESCE(NULLIF(?, ''), father_name),
				phone = COALESCE(NULLIF(?, ''), phone),
				status = COALESCE(NULLIF(?, ''), status),
				score = COALESCE(NULLIF(?, ''), score),
				decision_remarks = COALESCE(NULLIF(?, ''), decision_remarks)
			WHERE id = ? AND tenant_id = ?
		`),
			normalizeSchoolScopeVal(strValOrGo(b["branchId"], strValGo(b["branch_id"]))),
			normalizeSchoolScopeVal(strValOrGo(b["wingId"], strValGo(b["wing_id"]))),
			encApp, strValGo(b["appliedFor"]), strValGo(b["section"]),
			encFname, encPhone, strValGo(b["status"]), strValGo(b["score"]), strValGo(b["decisionRemarks"]),
			itemID, tid,
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		updated := fetchSingleAdmissionGo(db, tid, itemID, maps)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "admission": updated})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Admission ID is required.")
			return
		}
		existing := fetchSingleAdmissionGo(db, tid, itemID, maps)
		if existing == nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Admission application not found")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, strValGo(existing["branchId"]), strValGo(existing["wingId"])); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_admissions WHERE id = ? AND tenant_id = ?`), itemID, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}
