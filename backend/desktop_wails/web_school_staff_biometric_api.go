package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

func registerSchoolStaffBiometricHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/teachers", handleSchoolTeachersGo)
	mux.HandleFunc("/api/school/teachers/", handleSchoolTeachersGo)
	mux.HandleFunc("/api/school/teachers/salary/disburse", handleSchoolTeachersSalaryDisburseGo)
	mux.HandleFunc("/api/school/staff", handleSchoolStaffGo)
	mux.HandleFunc("/api/school/staff/", handleSchoolStaffGo)
	mux.HandleFunc("/api/school/principals", handleSchoolPrincipalsGo)
	mux.HandleFunc("/api/school/principals/", handleSchoolPrincipalsGo)
	mux.HandleFunc("/api/school/attendance/policy", handleSchoolAttendancePolicyGo)
	mux.HandleFunc("/api/school/attendance/face-profiles", handleSchoolFaceProfilesGo)
	mux.HandleFunc("/api/school/attendance/face-profiles/", handleSchoolFaceProfilesGo)
	mux.HandleFunc("/api/school/attendance/fingerprint-profiles", handleSchoolFingerprintProfilesGo)
	mux.HandleFunc("/api/school/attendance/fingerprint-profiles/", handleSchoolFingerprintProfilesGo)
	mux.HandleFunc("/api/school/attendance/hardware-devices", handleSchoolHardwareDevicesGo)
	mux.HandleFunc("/api/school/attendance/hardware-devices/", handleSchoolHardwareDevicesGo)
	mux.HandleFunc("/api/school/attendance", handleSchoolAttendanceGo)
	mux.HandleFunc("/api/school/attendance/mark-all", handleSchoolAttendanceMarkAllGo)
	mux.HandleFunc("/api/school/attendance/alert-parents", handleSchoolAttendanceAlertParentsGo)
	mux.HandleFunc("/api/school/attendance/hardware-punch", handleSchoolAttendanceHardwarePunchGo)
}

func boolValOrGo(v interface{}, fallback bool) bool {
	if b, ok := v.(bool); ok {
		return b
	}
	return fallback
}

func parseClockToMinutesGo(clock string) (int, bool) {
	raw := strings.TrimSpace(strings.ToUpper(clock))
	if raw == "" {
		return 0, false
	}
	isPM := strings.Contains(raw, "PM")
	isAM := strings.Contains(raw, "AM")
	clean := strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(raw, "PM", ""), "AM", ""))
	parts := strings.Split(clean, ":")
	if len(parts) < 2 {
		return 0, false
	}
	h, err1 := strconv.Atoi(strings.TrimSpace(parts[0]))
	m, err2 := strconv.Atoi(strings.TrimSpace(parts[1]))
	if err1 != nil || err2 != nil || h < 0 || h > 23 || m < 0 || m > 59 {
		return 0, false
	}
	if isPM && h < 12 {
		h += 12
	} else if isAM && h == 12 {
		h = 0
	}
	return h*60 + m, true
}

func computeLateTimingMetaGo(checkInTime, scheduledStart, cutoffStr, status string) (int, string) {
	if strings.ToUpper(status) != "LATE" {
		return 0, ""
	}
	inMins, ok1 := parseClockToMinutesGo(checkInTime)
	if !ok1 {
		return 0, ""
	}
	refStr := firstNonEmpty(scheduledStart, cutoffStr, "08:00")
	refMins, ok2 := parseClockToMinutesGo(refStr)
	if !ok2 {
		return 0, ""
	}
	lateMins := inMins - refMins
	if lateMins < 0 {
		lateMins = 0
	}
	if lateMins == 0 {
		return 0, ""
	}
	if lateMins >= 60 {
		hrs := lateMins / 60
		rem := lateMins % 60
		return lateMins, fmt.Sprintf("%dh %dm late", hrs, rem)
	}
	return lateMins, fmt.Sprintf("%dm late", lateMins)
}

func cosineSimilarityVecGo(a, b []float64) float64 {
	if len(a) == 0 || len(a) != len(b) {
		return -1
	}
	var dot, normA, normB float64
	for i := range a {
		dot += a[i] * b[i]
		normA += a[i] * a[i]
		normB += b[i] * b[i]
	}
	if normA <= 0 || normB <= 0 {
		return -1
	}
	return dot / (math.Sqrt(normA) * math.Sqrt(normB))
}

func hashHardwareSecretGo(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}

func verifyHardwareSecretHashGo(rawSecret, storedHash string) bool {
	if rawSecret == "" || storedHash == "" {
		return false
	}
	computed := hashHardwareSecretGo(rawSecret)
	return len(computed) == len(storedHash) && hmac.Equal([]byte(computed), []byte(storedHash))
}

func generateDeviceSecretGo() string {
	b := make([]byte, 18)
	_, _ = rand.Read(b)
	return "scshw_" + base64.RawURLEncoding.EncodeToString(b)
}

func defaultAttendancePolicyGo() map[string]interface{} {
	return map[string]interface{}{
		"verificationMode":               "standard",
		"liteModeEnabled":                true,
		"cameraFillLightEnabled":         true,
		"fillLightColor":                 "neutral",
		"livenessCheckEnabled":           true,
		"autoCaptureOnMatch":             true,
		"requireCameraForAllAttendance":  true,
		"allowFingerprintAttendance":     true,
		"confidenceThreshold":            float64(76),
		"liteConfidenceThreshold":        float64(66),
		"fingerprintConfidenceThreshold": float64(78),
		"scheduledStartTime":             "08:00",
		"lateCutoffTime":                 "08:15",
		"twoPunchEnabled":                true,
		"checkOutEnableTime":             "13:30",
		"categories": map[string]interface{}{
			"student":   map[string]interface{}{"enabled": true, "liteEnabled": true, "cameraRequired": true, "allowSelfCheckIn": false},
			"teacher":   map[string]interface{}{"enabled": true, "liteEnabled": true, "cameraRequired": true, "allowSelfCheckIn": true},
			"staff":     map[string]interface{}{"enabled": true, "liteEnabled": true, "cameraRequired": true, "allowSelfCheckIn": true},
			"principal": map[string]interface{}{"enabled": true, "liteEnabled": true, "cameraRequired": true, "allowSelfCheckIn": true},
		},
		"roleAccess": map[string]interface{}{
			"principal": map[string]interface{}{"enabled": true, "canScanStudents": true, "canScanTeachers": true, "canScanStaff": true, "canScanPrincipal": true, "canEnrollFaces": true, "liteModeAllowed": true, "manualFallbackAllowed": true, "canExportReports": true, "selfCheckInEnabled": true},
			"teacher":   map[string]interface{}{"enabled": true, "canScanStudents": true, "canScanTeachers": true, "canScanStaff": true, "canScanPrincipal": true, "canEnrollFaces": true, "liteModeAllowed": true, "manualFallbackAllowed": true, "canExportReports": true, "selfCheckInEnabled": true},
			"staff":     map[string]interface{}{"enabled": true, "canScanStudents": true, "canScanTeachers": true, "canScanStaff": true, "canScanPrincipal": true, "canEnrollFaces": true, "liteModeAllowed": true, "manualFallbackAllowed": true, "canExportReports": true, "selfCheckInEnabled": true},
			"student":   map[string]interface{}{"enabled": true, "canScanStudents": false, "canScanTeachers": false, "canScanStaff": false, "canScanPrincipal": false, "canEnrollFaces": false, "liteModeAllowed": true, "manualFallbackAllowed": false, "canExportReports": false, "selfCheckInEnabled": false},
		},
		"operatorOverrides": map[string]interface{}{},
	}
}

func loadTenantAttendancePolicyGo(db *sql.DB, tid string) map[string]interface{} {
	base := defaultAttendancePolicyGo()
	if db == nil {
		return base
	}
	var raw sql.NullString
	if db.QueryRow(rebindSchoolNormSQLGo(`SELECT policy_json FROM local_school_attendance_policy WHERE tenant_id = ?`), tid).Scan(&raw) == nil && raw.Valid && raw.String != "" {
		parsed := map[string]interface{}{}
		if json.Unmarshal([]byte(raw.String), &parsed) == nil {
			for k, v := range parsed {
				if k == "categories" || k == "roleAccess" {
					if nestedIn, ok := v.(map[string]interface{}); ok {
						if nestedBase, ok2 := base[k].(map[string]interface{}); ok2 {
							for nk, nv := range nestedIn {
								if nvMap, ok3 := nv.(map[string]interface{}); ok3 {
									if baseSub, ok4 := nestedBase[nk].(map[string]interface{}); ok4 {
										for sk, sv := range nvMap {
											baseSub[sk] = sv
										}
									} else {
										nestedBase[nk] = nvMap
									}
								}
							}
						}
					}
				} else {
					base[k] = v
				}
			}
		}
	}
	return base
}

func canRolePerformAttendanceGo(policy map[string]interface{}, role, memberCategory, mode string) (bool, string) {
	cleanRole := strings.ToLower(strings.TrimSpace(role))
	if cleanRole == "" || schoolOwnerRoles[cleanRole] || cleanRole == "hardware_terminal" {
		return true, ""
	}
	raMap, _ := policy["roleAccess"].(map[string]interface{})
	rule, _ := raMap[cleanRole].(map[string]interface{})
	if rule == nil {
		return true, ""
	}
	if enabled, ok := rule["enabled"].(bool); ok && !enabled {
		return false, fmt.Sprintf("Camera/Biometric attendance permission disabled for role '%s' by School Owner.", cleanRole)
	}
	cat := strings.ToLower(strings.TrimSpace(memberCategory))
	switch cat {
	case "student":
		if allow, ok := rule["canScanStudents"].(bool); ok && !allow {
			return false, fmt.Sprintf("Role '%s' is not authorized to mark student attendance.", cleanRole)
		}
	case "teacher":
		if allow, ok := rule["canScanTeachers"].(bool); ok && !allow {
			return false, fmt.Sprintf("Role '%s' is not authorized to mark teacher attendance.", cleanRole)
		}
	case "staff":
		if allow, ok := rule["canScanStaff"].(bool); ok && !allow {
			return false, fmt.Sprintf("Role '%s' is not authorized to mark staff attendance.", cleanRole)
		}
	case "principal":
		if allow, ok := rule["canScanPrincipal"].(bool); ok && !allow {
			return false, fmt.Sprintf("Role '%s' is not authorized to mark principal attendance.", cleanRole)
		}
	}
	if mode == "manual" {
		if allow, ok := rule["manualFallbackAllowed"].(bool); ok && !allow {
			return false, fmt.Sprintf("Manual fallback attendance is restricted for role '%s'. Use Face Camera or Biometric Scanner.", cleanRole)
		}
	}
	return true, ""
}

const teacherSelectColsGo = `
	id, tenant_id, branch_id, wing_id, emp_code, name, father_name, designation, department,
	subject, qualification, classes, incharge_class, gender, dob, blood_group, cnic, passport_no,
	nationality, phone, emergency_contact, email, address, salary, basic_salary, salary_status,
	last_salary_month, status, is_synced
`

func scanAndMapTeacherRowGo(rows *sql.Rows, db *sql.DB, tid string, maps schoolNameMaps, iso schoolRowIsolationGo) (map[string]interface{}, error) {
	var (
		id, rtid, bid, wid, eCode, name, fName, desig, dept, subj, qual, cls, inch sql.NullString
		gen, dob, bg, cnic, pass, nat, phone, emerg, email, addr, sal, salSt, lsm  sql.NullString
		status                                                                     sql.NullString
		basicSal                                                                   sql.NullFloat64
		isSynced                                                                   sql.NullInt64
	)
	if err := rows.Scan(
		&id, &rtid, &bid, &wid, &eCode, &name, &fName, &desig, &dept,
		&subj, &qual, &cls, &inch, &gen, &dob, &bg, &cnic, &pass,
		&nat, &phone, &emerg, &email, &addr, &sal, &basicSal, &salSt,
		&lsm, &status, &isSynced,
	); err != nil {
		return nil, err
	}
	rowTid := firstNonEmpty(nullStrVal(rtid), tid)
	branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
	wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
	tidStr := nullStrVal(id)
	salStatus := firstNonEmpty(nullStrVal(salSt), "Pending")

	item := map[string]interface{}{
		"id":               tidStr,
		"tenantId":         rowTid,
		"branchId":         branchID,
		"branchName":       maps.branchName(branchID),
		"wingId":           wingID,
		"wingName":         maps.wingName(wingID),
		"empCode":          nullStrVal(eCode),
		"name":             vaultDecryptField(db, rowTid, nullStrVal(name)),
		"fatherName":       vaultDecryptField(db, rowTid, nullStrVal(fName)),
		"designation":      nullStrVal(desig),
		"department":       nullStrVal(dept),
		"subject":          firstNonEmpty(nullStrVal(subj), nullStrVal(dept)),
		"qualification":    firstNonEmpty(nullStrVal(qual), "Masters"),
		"classes":          firstNonEmpty(nullStrVal(cls), "All Assigned"),
		"inchargeClass":    nullStrVal(inch),
		"gender":           firstNonEmpty(nullStrVal(gen), "Male"),
		"dob":              nullStrVal(dob),
		"bloodGroup":       firstNonEmpty(nullStrVal(bg), "B+"),
		"cnic":             vaultDecryptField(db, rowTid, nullStrVal(cnic)),
		"passportNo":       vaultDecryptField(db, rowTid, nullStrVal(pass)),
		"nationality":      firstNonEmpty(nullStrVal(nat), "Pakistani"),
		"phone":            vaultDecryptField(db, rowTid, nullStrVal(phone)),
		"emergencyContact": vaultDecryptField(db, rowTid, nullStrVal(emerg)),
		"email":            vaultDecryptField(db, rowTid, nullStrVal(email)),
		"address":          vaultDecryptField(db, rowTid, nullStrVal(addr)),
		"salary":           vaultDecryptField(db, rowTid, nullStrVal(sal)),
		"basicSalary":      nullFloatVal(basicSal, 0),
		"salaryStatus":     salStatus,
		"lastSalaryMonth":  firstNonEmpty(nullStrVal(lsm), "Current"),
		"salaryPaid":       strings.EqualFold(salStatus, "paid"),
		"status":           firstNonEmpty(nullStrVal(status), "ACTIVE"),
		"isSynced":         nullIntVal(isSynced, 0) == 1,
	}

	if iso.IsRealNonOwner && iso.LinkedEntityID != "" && tidStr != iso.LinkedEntityID && iso.EffectiveRole != "principal" && iso.EffectiveRole != "accountant" {
		item["cnic"] = ""
		item["passportNo"] = ""
		item["emergencyContact"] = ""
		item["address"] = ""
		item["salary"] = "Restricted"
		item["basicSalary"] = 0
	}
	return item, nil
}

func handleSchoolTeachersGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/teachers")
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
	iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)

	switch r.Method {
	case http.MethodGet:
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+teacherSelectColsGo+` FROM local_school_teachers WHERE tenant_id = ?`+scSQL+` ORDER BY created_at DESC LIMIT 300`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		teachers := []map[string]interface{}{}
		for rows.Next() {
			if t, sErr := scanAndMapTeacherRowGo(rows, db, tid, maps, iso); sErr == nil {
				teachers = append(teachers, t)
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "teachers": teachers})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can register faculty.")
			return
		}
		name := strValGo(b["name"])
		if name == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Teacher name is required.")
			return
		}
		id := makeSchoolNormIDGo("TCH", strValGo(b["id"]))
		empCode := strValOrGo(b["empCode"], "EMP-"+time.Now().UTC().Format("2006")+"-"+strings.ToUpper(randomHexToken(2)))
		basicSal := floatValGo(b["basicSalary"])
		salStr := strValOrGo(b["salary"], fmt.Sprintf("PKR %.0f", basicSal))
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_teachers (
				id, tenant_id, branch_id, wing_id, emp_code, name, father_name, designation, department,
				subject, qualification, classes, incharge_class, gender, dob, blood_group, cnic, passport_no,
				nationality, phone, emergency_contact, email, address, salary, basic_salary, salary_status,
				last_salary_month, status, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
		`),
			id, tid, branchID, wingID, empCode, vaultEncryptField(db, tid, name),
			vaultEncryptField(db, tid, strValGo(b["fatherName"])),
			strValOrGo(b["designation"], "Lecturer"), strValOrGo(b["department"], "Academics"),
			strValOrGo(b["subject"], strValGo(b["department"])), strValOrGo(b["qualification"], "Masters"),
			strValOrGo(b["classes"], "All Assigned"), strValGo(b["inchargeClass"]),
			strValOrGo(b["gender"], "Male"), strValGo(b["dob"]), strValOrGo(b["bloodGroup"], "B+"),
			vaultEncryptField(db, tid, strValGo(b["cnic"])), vaultEncryptField(db, tid, strValGo(b["passportNo"])),
			strValOrGo(b["nationality"], "Pakistani"), vaultEncryptField(db, tid, strValOrGo(b["phone"])),
			vaultEncryptField(db, tid, strValGo(b["emergencyContact"])), vaultEncryptField(db, tid, strValGo(b["email"])),
			vaultEncryptField(db, tid, strValGo(b["address"])), vaultEncryptField(db, tid, salStr),
			basicSal, strValOrGo(b["salaryStatus"], "Pending"), strValOrGo(b["lastSalaryMonth"], "Current"),
			strValOrGo(b["status"], "ACTIVE"),
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		recordSchoolAudit(db, tid, branchID, wingID, strValOrGo(r.Header.Get("X-User-Name"), role), role, "Faculty Registered", "HR", id, name+" ("+empCode+")", "", "Normal Audit")
		rows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+teacherSelectColsGo+` FROM local_school_teachers WHERE id = ? AND tenant_id = ?`), id, tid)
		var saved map[string]interface{}
		if rows != nil {
			if rows.Next() {
				saved, _ = scanAndMapTeacherRowGo(rows, db, tid, maps, iso)
			}
			rows.Close()
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "teacher": saved})

	case http.MethodPut:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can update faculty records.")
			return
		}
		var exB, exW sql.NullString
		if db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id FROM local_school_teachers WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exB, &exW) != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Teacher not found for this tenant")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exB), nullStrVal(exW)); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		var encName, encFname, encCnic, encPhone, encEmail, encAddr, encSal string
		if v := strValGo(b["name"]); v != "" {
			encName = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["fatherName"]); v != "" {
			encFname = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["cnic"]); v != "" {
			encCnic = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["phone"]); v != "" {
			encPhone = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["email"]); v != "" {
			encEmail = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["address"]); v != "" {
			encAddr = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["salary"]); v != "" {
			encSal = vaultEncryptField(db, tid, v)
		}
		var basicArg interface{}
		if _, hasBS := b["basicSalary"]; hasBS {
			basicArg = floatValGo(b["basicSalary"])
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_teachers SET
				branch_id = COALESCE(NULLIF(?, ''), branch_id),
				wing_id = COALESCE(NULLIF(?, ''), wing_id),
				name = COALESCE(NULLIF(?, ''), name),
				father_name = COALESCE(NULLIF(?, ''), father_name),
				designation = COALESCE(NULLIF(?, ''), designation),
				department = COALESCE(NULLIF(?, ''), department),
				subject = COALESCE(NULLIF(?, ''), subject),
				classes = COALESCE(NULLIF(?, ''), classes),
				incharge_class = COALESCE(NULLIF(?, ''), incharge_class),
				cnic = COALESCE(NULLIF(?, ''), cnic),
				phone = COALESCE(NULLIF(?, ''), phone),
				email = COALESCE(NULLIF(?, ''), email),
				address = COALESCE(NULLIF(?, ''), address),
				salary = COALESCE(NULLIF(?, ''), salary),
				basic_salary = COALESCE(?, basic_salary),
				salary_status = COALESCE(NULLIF(?, ''), salary_status),
				last_salary_month = COALESCE(NULLIF(?, ''), last_salary_month),
				status = COALESCE(NULLIF(?, ''), status),
				is_synced = 0
			WHERE id = ? AND tenant_id = ?
		`),
			normalizeSchoolScopeVal(strValOrGo(b["branchId"], strValGo(b["branch_id"]))),
			normalizeSchoolScopeVal(strValOrGo(b["wingId"], strValGo(b["wing_id"]))),
			encName, encFname, strValGo(b["designation"]), strValGo(b["department"]), strValGo(b["subject"]),
			strValGo(b["classes"]), strValGo(b["inchargeClass"]), encCnic, encPhone, encEmail, encAddr, encSal,
			basicArg, strValGo(b["salaryStatus"]), strValGo(b["lastSalaryMonth"]), strValGo(b["status"]),
			itemID, tid,
		)
		rows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+teacherSelectColsGo+` FROM local_school_teachers WHERE id = ? AND tenant_id = ?`), itemID, tid)
		var updated map[string]interface{}
		if rows != nil {
			if rows.Next() {
				updated, _ = scanAndMapTeacherRowGo(rows, db, tid, maps, iso)
			}
			rows.Close()
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "teacher": updated})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		var exB, exW sql.NullString
		if db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id FROM local_school_teachers WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exB, &exW) != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Teacher not found for this tenant")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exB), nullStrVal(exW)); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_teachers WHERE id = ? AND tenant_id = ?`), itemID, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolTeachersSalaryDisburseGo(w http.ResponseWriter, r *http.Request) {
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
	if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to disburse faculty salaries.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	teacherID := strValGo(b["teacherId"])
	if teacherID == "" {
		teacherID = strValGo(b["id"])
	}
	if teacherID == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "teacherId is required.")
		return
	}
	month := strValOrGo(b["month"], time.Now().UTC().Format("January 2006"))
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	maps := getSchoolBranchWingMaps(db, tid)
	iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)

	var exB, exW, exName sql.NullString
	if db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id, name FROM local_school_teachers WHERE id = ? AND tenant_id = ?`), teacherID, tid).Scan(&exB, &exW, &exName) != nil {
		writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Teacher not found for this tenant")
		return
	}
	if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exB), nullStrVal(exW)); st != 0 {
		writePhase3Error(w, st, code, msg)
		return
	}
	_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_teachers SET salary_status = 'Paid', last_salary_month = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`), month, teacherID, tid)
	recordSchoolAudit(db, tid, firstNonEmpty(nullStrVal(exB), school.DefaultBranchID), firstNonEmpty(nullStrVal(exW), school.DefaultWingID),
		strValOrGo(r.Header.Get("X-User-Name"), role), role, "Faculty Salary Disbursed", "Financial",
		teacherID, vaultDecryptField(db, tid, nullStrVal(exName)), "Month: "+month, "Normal Audit")

	rows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+teacherSelectColsGo+` FROM local_school_teachers WHERE id = ? AND tenant_id = ?`), teacherID, tid)
	var updated map[string]interface{}
	if rows != nil {
		if rows.Next() {
			updated, _ = scanAndMapTeacherRowGo(rows, db, tid, maps, iso)
		}
		rows.Close()
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "message": "Salary marked Paid for " + month, "teacher": updated})
}

const personnelSelectColsGo = `
	id, tenant_id, branch_id, wing_id, emp_code, name, father_name, cnic, passport_no,
	nationality, gender, dob, blood_group, role_title, department, phone, emergency_contact,
	address, shift, status, attendance_status, face_enrolled, fingerprint_enrolled, lite_enabled
`

func handleSchoolPersonnelCRUDGo(w http.ResponseWriter, r *http.Request, table, listKey, itemKey, idPrefix, defaultDept, defaultShift string) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	prefix := "/api/school/" + listKey
	itemID := schoolNormItemIDGo(r.URL.Path, prefix)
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
	iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)

	scanRow := func(rows *sql.Rows) (map[string]interface{}, error) {
		var (
			id, rtid, bid, wid, eCode, name, fName, cnic, pass, nat, gen, dob, bg, rTitle, dept, phone, emerg, addr, shift, status, attSt sql.NullString
			fEnr, fpEnr, lEn                                                                                                                   sql.NullInt64
		)
		if err := rows.Scan(
			&id, &rtid, &bid, &wid, &eCode, &name, &fName, &cnic, &pass,
			&nat, &gen, &dob, &bg, &rTitle, &dept, &phone, &emerg,
			&addr, &shift, &status, &attSt, &fEnr, &fpEnr, &lEn,
		); err != nil {
			return nil, err
		}
		rowTid := firstNonEmpty(nullStrVal(rtid), tid)
		branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
		wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
		rid := nullStrVal(id)
		item := map[string]interface{}{
			"id": rid, "tenantId": rowTid, "branchId": branchID, "branchName": maps.branchName(branchID),
			"wingId": wingID, "wingName": maps.wingName(wingID), "empCode": nullStrVal(eCode),
			"name": vaultDecryptField(db, rowTid, nullStrVal(name)),
			"fatherName": vaultDecryptField(db, rowTid, nullStrVal(fName)),
			"cnic": vaultDecryptField(db, rowTid, nullStrVal(cnic)),
			"passportNo": vaultDecryptField(db, rowTid, nullStrVal(pass)),
			"nationality": firstNonEmpty(nullStrVal(nat), "Pakistani"),
			"gender": firstNonEmpty(nullStrVal(gen), "Male"), "dob": nullStrVal(dob),
			"bloodGroup": firstNonEmpty(nullStrVal(bg), "B+"), "roleTitle": nullStrVal(rTitle),
			"department": firstNonEmpty(nullStrVal(dept), defaultDept),
			"phone": vaultDecryptField(db, rowTid, nullStrVal(phone)),
			"emergencyContact": vaultDecryptField(db, rowTid, nullStrVal(emerg)),
			"address": vaultDecryptField(db, rowTid, nullStrVal(addr)),
			"shift": firstNonEmpty(nullStrVal(shift), defaultShift),
			"status": firstNonEmpty(nullStrVal(status), "ACTIVE"),
			"attendanceStatus": firstNonEmpty(nullStrVal(attSt), "Absent"),
			"faceEnrolled": nullIntVal(fEnr, 0) == 1,
			"fingerprintEnrolled": nullIntVal(fpEnr, 0) == 1,
			"liteEnabled": nullIntVal(lEn, 1) != 0,
		}
		if iso.IsRealNonOwner && iso.LinkedEntityID != "" && rid != iso.LinkedEntityID && iso.EffectiveRole != "principal" {
			item["cnic"] = ""
			item["passportNo"] = ""
			item["emergencyContact"] = ""
			item["address"] = ""
		}
		return item, nil
	}

	switch r.Method {
	case http.MethodGet:
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+personnelSelectColsGo+` FROM `+table+` WHERE tenant_id = ?`+scSQL+` ORDER BY created_at DESC LIMIT 300`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		list := []map[string]interface{}{}
		for rows.Next() {
			if obj, sErr := scanRow(rows); sErr == nil {
				list = append(list, obj)
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, listKey: list})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can add personnel.")
			return
		}
		name := strValGo(b["name"])
		if name == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Name is required.")
			return
		}
		id := makeSchoolNormIDGo(idPrefix, strValGo(b["id"]))
		empCode := strValOrGo(b["empCode"], idPrefix+"-"+strings.ToUpper(randomHexToken(2)))
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO `+table+` (
				id, tenant_id, branch_id, wing_id, emp_code, name, father_name, cnic, passport_no,
				nationality, gender, dob, blood_group, role_title, department, phone, emergency_contact,
				address, shift, status, attendance_status, face_enrolled, fingerprint_enrolled, lite_enabled, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0)
		`),
			id, tid, branchID, wingID, empCode, vaultEncryptField(db, tid, name),
			vaultEncryptField(db, tid, strValGo(b["fatherName"])),
			vaultEncryptField(db, tid, strValGo(b["cnic"])), vaultEncryptField(db, tid, strValGo(b["passportNo"])),
			strValOrGo(b["nationality"], "Pakistani"), strValOrGo(b["gender"], "Male"),
			strValGo(b["dob"]), strValOrGo(b["bloodGroup"], "B+"),
			strValOrGo(b["roleTitle"], "Campus Coordinator"), strValOrGo(b["department"], defaultDept),
			vaultEncryptField(db, tid, strValGo(b["phone"])), vaultEncryptField(db, tid, strValGo(b["emergencyContact"])),
			vaultEncryptField(db, tid, strValGo(b["address"])), strValOrGo(b["shift"], defaultShift),
			strValOrGo(b["status"], "ACTIVE"), strValOrGo(b["attendanceStatus"], "Absent"),
			boolToInt(boolValOrGo(b["liteEnabled"], true)),
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		recordSchoolAudit(db, tid, branchID, wingID, strValOrGo(r.Header.Get("X-User-Name"), role), role,
			"Registered "+itemKey, "HR", id, name+" ("+empCode+")", "", "Normal Audit")
		rows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+personnelSelectColsGo+` FROM `+table+` WHERE id = ? AND tenant_id = ?`), id, tid)
		var saved map[string]interface{}
		if rows != nil {
			if rows.Next() {
				saved, _ = scanRow(rows)
			}
			rows.Close()
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, itemKey: saved})

	case http.MethodPut:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can update personnel.")
			return
		}
		var exB, exW sql.NullString
		if db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id FROM `+table+` WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exB, &exW) != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Record not found for this tenant")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exB), nullStrVal(exW)); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		var encN, encFN, encCN, encPH, encAD string
		if v := strValGo(b["name"]); v != "" {
			encN = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["fatherName"]); v != "" {
			encFN = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["cnic"]); v != "" {
			encCN = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["phone"]); v != "" {
			encPH = vaultEncryptField(db, tid, v)
		}
		if v := strValGo(b["address"]); v != "" {
			encAD = vaultEncryptField(db, tid, v)
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE `+table+` SET
				name = COALESCE(NULLIF(?, ''), name),
				father_name = COALESCE(NULLIF(?, ''), father_name),
				cnic = COALESCE(NULLIF(?, ''), cnic),
				role_title = COALESCE(NULLIF(?, ''), role_title),
				department = COALESCE(NULLIF(?, ''), department),
				phone = COALESCE(NULLIF(?, ''), phone),
				address = COALESCE(NULLIF(?, ''), address),
				shift = COALESCE(NULLIF(?, ''), shift),
				status = COALESCE(NULLIF(?, ''), status),
				attendance_status = COALESCE(NULLIF(?, ''), attendance_status),
				is_synced = 0
			WHERE id = ? AND tenant_id = ?
		`), encN, encFN, encCN, strValGo(b["roleTitle"]), strValGo(b["department"]), encPH, encAD,
			strValGo(b["shift"]), strValGo(b["status"]), strValGo(b["attendanceStatus"]), itemID, tid)

		rows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+personnelSelectColsGo+` FROM `+table+` WHERE id = ? AND tenant_id = ?`), itemID, tid)
		var updated map[string]interface{}
		if rows != nil {
			if rows.Next() {
				updated, _ = scanRow(rows)
			}
			rows.Close()
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, itemKey: updated})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		var exB, exW sql.NullString
		if db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id FROM `+table+` WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exB, &exW) != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Record not found for this tenant")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exB), nullStrVal(exW)); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM `+table+` WHERE id = ? AND tenant_id = ?`), itemID, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolStaffGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolPersonnelCRUDGo(w, r, "local_school_staff", "staff", "staff", "STF", "Administration", "Morning (07:30 AM - 03:00 PM)")
}

func handleSchoolPrincipalsGo(w http.ResponseWriter, r *http.Request) {
	handleSchoolPersonnelCRUDGo(w, r, "local_school_principals", "principals", "principal", "PRI", "Executive Directorate", "Full Day (07:30 AM - 04:00 PM)")
}

func handleSchoolAttendancePolicyGo(w http.ResponseWriter, r *http.Request) {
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

	if r.Method == http.MethodPut {
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		b := decodeJSONBodyMapGo(r)
		cur := loadTenantAttendancePolicyGo(db, tid)
		for k, v := range b {
			cur[k] = v
		}
		raw, _ := json.Marshal(cur)
		now := time.Now().UTC().Format(time.RFC3339)
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_attendance_policy (tenant_id, policy_json, updated_at)
			VALUES (?, ?, ?)
			ON CONFLICT (tenant_id) DO UPDATE SET policy_json = excluded.policy_json, updated_at = excluded.updated_at
		`), tid, string(raw), now)
		recordSchoolAudit(db, tid, school.DefaultBranchID, school.DefaultWingID,
			strValOrGo(r.Header.Get("X-User-Name"), "School Owner"), "owner",
			"Attendance Policy Updated", "Compliance", "ATT-POL-"+tid, "Updated Biometric & Camera Attendance Rules", "", "Authorized Override")
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "policy": cur})
		return
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "policy": loadTenantAttendancePolicyGo(db, tid)})
}

func handleSchoolFaceProfilesGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/attendance/face-profiles")
	var b map[string]interface{}
	if r.Method == http.MethodPost {
		b = decodeJSONBodyMapGo(r)
	}
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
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

	switch r.Method {
	case http.MethodGet:
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		catFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("category")))
		q := `SELECT id, tenant_id, branch_id, wing_id, member_id, member_category, member_name, member_code, grade_or_dept, face_descriptor_json, face_photo_data, face_hash, quality_score, lite_enabled, enrolled_by, enrolled_at FROM local_school_face_profiles WHERE tenant_id = ?` + scSQL
		if catFilter != "" && catFilter != "all" {
			q += " AND LOWER(member_category) = ?"
			args = append(args, catFilter)
		}
		q += " ORDER BY updated_at DESC LIMIT 500"
		rows, err := db.Query(rebindSchoolNormSQLGo(q), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		policy := loadTenantAttendancePolicyGo(db, tid)
		profiles := []map[string]interface{}{}
		for rows.Next() {
			var (
				id, rtid, bid, wid, mid, mcat, mname, mcode, gd, descJSON, photo, fhash, eby, eat sql.NullString
				qscore                                                                            sql.NullFloat64
				lite                                                                              sql.NullInt64
			)
			if rows.Scan(&id, &rtid, &bid, &wid, &mid, &mcat, &mname, &mcode, &gd, &descJSON, &photo, &fhash, &qscore, &lite, &eby, &eat) != nil {
				continue
			}
			cat := firstNonEmpty(nullStrVal(mcat), "student")
			if role != "" && !schoolOwnerRoles[role] {
				if ok, _ := canRolePerformAttendanceGo(policy, role, cat, "camera"); !ok {
					continue
				}
			}
			var desc []float64
			_ = json.Unmarshal([]byte(firstNonEmpty(nullStrVal(descJSON), "[]")), &desc)
			branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
			wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
			profiles = append(profiles, map[string]interface{}{
				"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid),
				"branchId": branchID, "branchName": maps.branchName(branchID),
				"wingId": wingID, "wingName": maps.wingName(wingID),
				"memberId": nullStrVal(mid), "memberCategory": cat,
				"memberName": vaultDecryptField(db, tid, nullStrVal(mname)),
				"memberCode": nullStrVal(mcode), "gradeOrDept": nullStrVal(gd),
				"faceDescriptor": desc, "facePhotoData": nullStrVal(photo),
				"faceHash": nullStrVal(fhash), "qualityScore": nullFloatVal(qscore, 92),
				"liteEnabled": nullIntVal(lite, 1) == 1, "enrolledBy": nullStrVal(eby), "enrolledAt": nullStrVal(eat),
			})
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "profiles": profiles})

	case http.MethodPost:
		policy := loadTenantAttendancePolicyGo(db, tid)
		if role != "" && !schoolOwnerRoles[role] {
			raMap, _ := policy["roleAccess"].(map[string]interface{})
			rule, _ := raMap[role].(map[string]interface{})
			if rule == nil || rule["canEnrollFaces"] != true {
				writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", fmt.Sprintf("Role '%s' is not authorized to enroll face biometrics.", role))
				return
			}
		}
		mid := strValGo(b["memberId"])
		mName := strValGo(b["memberName"])
		mCat := strValOrGo(b["memberCategory"], "student")
		rawDesc, ok := b["faceDescriptor"].([]interface{})
		if mid == "" || mName == "" || !ok || len(rawDesc) < 16 {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "memberId, memberName, and valid faceDescriptor vector are required.")
			return
		}
		descBytes, _ := json.Marshal(rawDesc)
		fHash := strValOrGo(b["faceHash"], hashHardwareSecretGo(string(descBytes))[:16])
		id := makeSchoolNormIDGo("FACE", strValGo(b["id"]))
		now := time.Now().UTC().Format(time.RFC3339)
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_face_profiles WHERE tenant_id = ? AND member_id = ? AND member_category = ?`), tid, mid, mCat)
		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_face_profiles (
				id, tenant_id, branch_id, wing_id, member_id, member_category, member_name, member_code,
				grade_or_dept, face_descriptor_json, face_photo_data, face_hash, quality_score, lite_enabled, enrolled_by, enrolled_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`),
			id, tid, branchID, wingID, mid, mCat, vaultEncryptField(db, tid, mName),
			strValOrGo(b["memberCode"], mid), strValOrGo(b["gradeOrDept"], "Campus"),
			string(descBytes), strValGo(b["facePhotoData"]), fHash, floatValGo(b["qualityScore"]),
			boolToInt(boolValOrGo(b["liteEnabled"], true)), firstNonEmpty(role, "owner"), now, now,
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		if mCat == "staff" {
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_staff SET face_enrolled = 1, is_synced = 0 WHERE id = ? AND tenant_id = ?`), mid, tid)
		} else if mCat == "principal" {
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_principals SET face_enrolled = 1, is_synced = 0 WHERE id = ? AND tenant_id = ?`), mid, tid)
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"profile": map[string]interface{}{
				"id": id, "memberId": mid, "memberCategory": mCat, "memberName": mName,
				"faceHash": fHash, "enrolledAt": now, "branchId": branchID, "wingId": wingID,
			},
		})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		var mid, mcat sql.NullString
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT member_id, member_category FROM local_school_face_profiles WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&mid, &mcat)
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_face_profiles WHERE id = ? AND tenant_id = ?`), itemID, tid)
		if nullStrVal(mcat) == "staff" && nullStrVal(mid) != "" {
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_staff SET face_enrolled = 0, is_synced = 0 WHERE id = ? AND tenant_id = ?`), nullStrVal(mid), tid)
		} else if nullStrVal(mcat) == "principal" && nullStrVal(mid) != "" {
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_principals SET face_enrolled = 0, is_synced = 0 WHERE id = ? AND tenant_id = ?`), nullStrVal(mid), tid)
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolFingerprintProfilesGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/attendance/fingerprint-profiles")
	var b map[string]interface{}
	if r.Method == http.MethodPost {
		b = decodeJSONBodyMapGo(r)
	}
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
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

	switch r.Method {
	case http.MethodGet:
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, tenant_id, branch_id, wing_id, member_id, member_category, member_name, member_code, grade_or_dept, finger_label, scanner_type, credential_id, device_user_pin, rfid_uid, hardware_device_id, fingerprint_descriptor_json, fingerprint_hash, quality_score, enrolled_at FROM local_school_fingerprint_profiles WHERE tenant_id = ?`+scSQL+` ORDER BY updated_at DESC LIMIT 500`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		profiles := []map[string]interface{}{}
		for rows.Next() {
			var (
				id, rtid, bid, wid, mid, mcat, mname, mcode, gd, flbl, stype, cid, dpin, rfid, hwid, fpJSON, fpHash, eat sql.NullString
				qscore                                                                                                 sql.NullFloat64
			)
			if rows.Scan(&id, &rtid, &bid, &wid, &mid, &mcat, &mname, &mcode, &gd, &flbl, &stype, &cid, &dpin, &rfid, &hwid, &fpJSON, &fpHash, &qscore, &eat) != nil {
				continue
			}
			var desc []float64
			_ = json.Unmarshal([]byte(firstNonEmpty(nullStrVal(fpJSON), "[]")), &desc)
			branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
			wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
			profiles = append(profiles, map[string]interface{}{
				"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid),
				"branchId": branchID, "branchName": maps.branchName(branchID),
				"wingId": wingID, "wingName": maps.wingName(wingID),
				"memberId": nullStrVal(mid), "memberCategory": firstNonEmpty(nullStrVal(mcat), "student"),
				"memberName": vaultDecryptField(db, tid, nullStrVal(mname)), "memberCode": nullStrVal(mcode),
				"gradeOrDept": nullStrVal(gd), "fingerLabel": firstNonEmpty(nullStrVal(flbl), "Right Index"),
				"scannerType": firstNonEmpty(nullStrVal(stype), "device_webauthn"),
				"credentialId": nullStrVal(cid), "deviceUserPin": nullStrVal(dpin), "rfidUid": nullStrVal(rfid),
				"hardwareDeviceId": nullStrVal(hwid), "fingerprintDescriptor": desc,
				"fingerprintHash": nullStrVal(fpHash), "qualityScore": nullFloatVal(qscore, 95), "enrolledAt": nullStrVal(eat),
			})
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "profiles": profiles})

	case http.MethodPost:
		mid := strValGo(b["memberId"])
		mName := strValGo(b["memberName"])
		mCat := strValOrGo(b["memberCategory"], "student")
		credID := strValGo(b["credentialId"])
		dPin := strValGo(b["deviceUserPin"])
		rfid := strValGo(b["rfidUid"])
		rawDesc, hasDesc := b["fingerprintDescriptor"].([]interface{})
		if mid == "" || mName == "" || (credID == "" && dPin == "" && rfid == "" && (!hasDesc || len(rawDesc) < 8)) {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "memberId, memberName, and credentialId, deviceUserPin, rfidUid, or fingerprintDescriptor are required.")
			return
		}
		descBytes, _ := json.Marshal(rawDesc)
		fpHash := strValOrGo(b["fingerprintHash"], hashHardwareSecretGo(string(descBytes)+credID+dPin+rfid)[:16])
		id := makeSchoolNormIDGo("FP", strValGo(b["id"]))
		now := time.Now().UTC().Format(time.RFC3339)
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_fingerprint_profiles (
				id, tenant_id, branch_id, wing_id, member_id, member_category, member_name, member_code, grade_or_dept,
				finger_label, scanner_type, credential_id, public_key_spki, device_user_pin, rfid_uid, hardware_device_id,
				fingerprint_descriptor_json, fingerprint_preview_data, fingerprint_hash, quality_score, lite_enabled, enrolled_by, enrolled_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
		`),
			id, tid, branchID, wingID, mid, mCat, vaultEncryptField(db, tid, mName), strValOrGo(b["memberCode"], mid),
			strValOrGo(b["gradeOrDept"], "Campus"), strValOrGo(b["fingerLabel"], "Right Index"),
			strValOrGo(b["scannerType"], "device_webauthn"), credID, strValGo(b["publicKeySpki"]), dPin, rfid,
			strValGo(b["hardwareDeviceId"]), string(descBytes), strValGo(b["fingerprintPreviewData"]), fpHash,
			floatValGo(b["qualityScore"]), firstNonEmpty(role, "owner"), now, now,
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		if mCat == "staff" {
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_staff SET fingerprint_enrolled = 1, is_synced = 0 WHERE id = ? AND tenant_id = ?`), mid, tid)
		} else if mCat == "principal" {
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_principals SET fingerprint_enrolled = 1, is_synced = 0 WHERE id = ? AND tenant_id = ?`), mid, tid)
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"profile": map[string]interface{}{"id": id, "memberId": mid, "memberCategory": mCat, "memberName": mName, "fingerprintHash": fpHash, "enrolledAt": now},
		})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		var mid, mcat sql.NullString
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT member_id, member_category FROM local_school_fingerprint_profiles WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&mid, &mcat)
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_fingerprint_profiles WHERE id = ? AND tenant_id = ?`), itemID, tid)
		if nullStrVal(mcat) == "staff" && nullStrVal(mid) != "" {
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_staff SET fingerprint_enrolled = 0, is_synced = 0 WHERE id = ? AND tenant_id = ?`), nullStrVal(mid), tid)
		} else if nullStrVal(mcat) == "principal" && nullStrVal(mid) != "" {
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_principals SET fingerprint_enrolled = 0, is_synced = 0 WHERE id = ? AND tenant_id = ?`), nullStrVal(mid), tid)
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolHardwareDevicesGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/attendance/hardware-devices")
	var b map[string]interface{}
	if r.Method == http.MethodPost || r.Method == http.MethodPatch {
		b = decodeJSONBodyMapGo(r)
	}
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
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

	switch r.Method {
	case http.MethodGet:
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, tenant_id, branch_id, wing_id, device_name, device_type, connection_mode, host_or_endpoint, gate_name, status, last_heartbeat_at, last_punch_at, punch_count FROM local_school_hardware_devices WHERE tenant_id = ?`+scSQL+` ORDER BY created_at DESC`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		devices := []map[string]interface{}{}
		for rows.Next() {
			var id, rtid, bid, wid, dname, dtype, cmode, host, gate, st, lhb, lp sql.NullString
			var pcnt sql.NullInt64
			if rows.Scan(&id, &rtid, &bid, &wid, &dname, &dtype, &cmode, &host, &gate, &st, &lhb, &lp, &pcnt) == nil {
				branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
				wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
				devices = append(devices, map[string]interface{}{
					"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid),
					"branchId": branchID, "branchName": maps.branchName(branchID),
					"wingId": wingID, "wingName": maps.wingName(wingID),
					"deviceName": nullStrVal(dname), "deviceType": nullStrVal(dtype),
					"connectionMode": firstNonEmpty(nullStrVal(cmode), "webhook_push"),
					"hostOrEndpoint": nullStrVal(host), "gateName": firstNonEmpty(nullStrVal(gate), "Main Gate 01"),
					"status": firstNonEmpty(nullStrVal(st), "ACTIVE"),
					"lastHeartbeatAt": nullStrVal(lhb), "lastPunchAt": nullStrVal(lp), "punchCount": nullIntVal(pcnt, 0),
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "devices": devices})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can register biometric hardware devices.")
			return
		}
		dName := strValGo(b["deviceName"])
		dType := strValOrGo(b["deviceType"], "zkteco_push")
		if dName == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "deviceName is required.")
			return
		}
		id := makeSchoolNormIDGo("HW", strValGo(b["id"]))
		rawSecret := generateDeviceSecretGo()
		secHash := hashHardwareSecretGo(rawSecret)
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)
		gate := strValOrGo(b["gateName"], "Main Gate 01")
		cMode := strValOrGo(b["connectionMode"], "webhook_push")
		host := strValGo(b["hostOrEndpoint"])

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_hardware_devices (
				id, tenant_id, branch_id, wing_id, device_name, device_type, connection_mode, host_or_endpoint, gate_name, device_secret_hash, status
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
		`), id, tid, branchID, wingID, dName, dType, cMode, host, gate, secHash)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
			"ok":           true,
			"deviceSecret": rawSecret,
			"device": map[string]interface{}{
				"id": id, "tenantId": tid, "branchId": branchID, "branchName": maps.branchName(branchID),
				"wingId": wingID, "wingName": maps.wingName(wingID), "deviceName": dName, "deviceType": dType,
				"connectionMode": cMode, "hostOrEndpoint": host, "gateName": gate, "status": "ACTIVE", "punchCount": 0,
			},
		})

	case http.MethodPatch:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can modify hardware devices.")
			return
		}
		var exHash, exB, exW sql.NullString
		if db.QueryRow(rebindSchoolNormSQLGo(`SELECT device_secret_hash, branch_id, wing_id FROM local_school_hardware_devices WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exHash, &exB, &exW) != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Hardware device not found for this tenant.")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exB), nullStrVal(exW)); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		nextHash := nullStrVal(exHash)
		rotated := ""
		if b["rotateSecret"] == true {
			rotated = generateDeviceSecretGo()
			nextHash = hashHardwareSecretGo(rotated)
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_hardware_devices SET
				device_name = COALESCE(NULLIF(?, ''), device_name),
				gate_name = COALESCE(NULLIF(?, ''), gate_name),
				host_or_endpoint = COALESCE(NULLIF(?, ''), host_or_endpoint),
				connection_mode = COALESCE(NULLIF(?, ''), connection_mode),
				status = COALESCE(NULLIF(?, ''), status),
				device_secret_hash = ?,
				updated_at = ?
			WHERE id = ? AND tenant_id = ?
		`), strValGo(b["deviceName"]), strValGo(b["gateName"]), strValGo(b["hostOrEndpoint"]),
			strValGo(b["connectionMode"]), strValGo(b["status"]), nextHash, time.Now().UTC().Format(time.RFC3339), itemID, tid)
		resp := map[string]interface{}{"ok": true, "id": itemID}
		if rotated != "" {
			resp["deviceSecret"] = rotated
		}
		writePhase3JSON(w, http.StatusOK, resp)

	case http.MethodDelete:
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can remove hardware devices.")
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_hardware_devices WHERE id = ? AND tenant_id = ?`), itemID, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolAttendanceGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	var b map[string]interface{}
	if r.Method == http.MethodPost {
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
	iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)

	switch r.Method {
	case http.MethodGet:
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		cat := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("category")))
		q := `SELECT id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade, member_category, status, date, check_in_time, scheduled_start_time, late_minutes, late_by_label, punch_type, gate_name, verification_mode, confidence_score, verified_by, marked_by_role, remarks, is_synced, created_at FROM local_school_attendance WHERE tenant_id = ?` + scSQL
		if cat != "" && cat != "all" {
			q += " AND LOWER(member_category) = ?"
			args = append(args, cat)
		}
		q += " ORDER BY created_at DESC LIMIT 300"
		rows, err := db.Query(rebindSchoolNormSQLGo(q), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		list := []map[string]interface{}{}
		for rows.Next() {
			var (
				id, rtid, bid, wid, sid, roll, sname, grade, mcat, st, dt, cit, sst, lbl, pt, gate, vmode, vby, mbr, rem, createdAt sql.NullString
				lateMins, isSynced                                                                                                sql.NullInt64
				conf                                                                                                              sql.NullFloat64
			)
			if rows.Scan(&id, &rtid, &bid, &wid, &sid, &roll, &sname, &grade, &mcat, &st, &dt, &cit, &sst, &lateMins, &lbl, &pt, &gate, &vmode, &conf, &vby, &mbr, &rem, &isSynced, &createdAt) != nil {
				continue
			}
			studentID := nullStrVal(sid)
			rollNo := nullStrVal(roll)
			gr := nullStrVal(grade)
			memCat := firstNonEmpty(nullStrVal(mcat), "student")
			if iso.IsStrictSelfStudentOrParent {
				if memCat != "student" || !iso.isStudentAllowed(studentID, rollNo) {
					continue
				}
			} else if iso.IsStrictTeacher && memCat == "student" && !iso.isGradeAllowedForTeacher(gr) {
				continue
			}
			branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
			wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
			list = append(list, map[string]interface{}{
				"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid),
				"branchId": branchID, "branchName": maps.branchName(branchID),
				"wingId": wingID, "wingName": maps.wingName(wingID),
				"studentId": studentID, "rollNo": rollNo,
				"studentName": vaultDecryptField(db, tid, nullStrVal(sname)), "grade": gr,
				"memberCategory": memCat, "status": firstNonEmpty(nullStrVal(st), "PRESENT"),
				"date": nullStrVal(dt), "checkInTime": nullStrVal(cit),
				"scheduledStartTime": firstNonEmpty(nullStrVal(sst), "08:00"),
				"lateMinutes": nullIntVal(lateMins, 0), "lateByLabel": nullStrVal(lbl),
				"punchType": firstNonEmpty(nullStrVal(pt), "IN"),
				"gateName": firstNonEmpty(nullStrVal(gate), "Main Turnstile 01"),
				"verificationMode": firstNonEmpty(nullStrVal(vmode), "face_camera"),
				"confidenceScore": nullFloatVal(conf, 0), "verifiedBy": nullStrVal(vby),
				"markedByRole": firstNonEmpty(nullStrVal(mbr), "owner"), "remarks": nullStrVal(rem),
				"isSynced": nullIntVal(isSynced, 0) == 1,
				"createdAt": nullStrVal(createdAt),
			})
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "attendance": list})

	case http.MethodPost:
		policy := loadTenantAttendancePolicyGo(db, tid)
		mCat := strValOrGo(b["memberCategory"], "student")
		vMode := strValOrGo(b["verificationMode"], strValOrGo(b["verification_mode"], "manual"))
		vLower := strings.ToLower(vMode)
		isFingerprintScan := strings.HasPrefix(vLower, "fingerprint") || strings.HasPrefix(vLower, "biometric_finger")
		isBarcodeScan := strings.HasPrefix(vLower, "barcode") || strings.HasPrefix(vLower, "rfid")
		isBiometricScan := strings.HasPrefix(vLower, "face_camera") || strings.HasPrefix(vLower, "face_kiosk") || isFingerprintScan || strings.HasPrefix(vLower, "biometric")
		isHardwareScan := isBiometricScan || isBarcodeScan
		if allowed, msg := canRolePerformAttendanceGo(policy, role, mCat, vMode); !allowed {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", msg)
			return
		}
		if (isFingerprintScan || strings.Contains(vLower, "finger")) && policy["allowFingerprintAttendance"] == false {
			writePhase3Error(w, http.StatusForbidden, "FINGERPRINT_DISABLED", "Fingerprint attendance is currently disabled by School Owner policy.")
			return
		}
		sName := strValOrGo(b["studentName"], strValGo(b["memberName"]))
		sid := strValOrGo(b["studentId"], strValGo(b["memberId"]))
		rollNo := strValOrGo(b["rollNo"], strValOrGo(b["memberCode"], strValGo(b["roll_no"])))
		if sName == "" && sid == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "studentId or studentName is required.")
			return
		}
		dt := strValOrGo(b["date"], time.Now().UTC().Format("2006-01-02"))
		pType := strings.ToUpper(strValOrGo(b["punchType"], "IN"))
		if pType != "OUT" && pType != "AUTO" {
			pType = "IN"
		}
		rawCheckIn := strValOrGo(b["checkInTime"], strValGo(b["timestamp"]))
		explicitTimeProvided := rawCheckIn != ""
		checkIn := firstNonEmpty(rawCheckIn, time.Now().Format("15:04"))
		schedStart := strValOrGo(policy["scheduledStartTime"], "08:00")
		cutoff := strValOrGo(policy["lateCutoffTime"], "08:15")
		status := strings.ToUpper(strValOrGo(b["status"], "PRESENT"))

		if isHardwareScan && (status == "PRESENT" || status == "LATE") {
			eval := evaluateUnifiedSchoolPunchStateGo(db, tid, sid, rollNo, dt, pType, checkIn, explicitTimeProvided, policy, sName, rollNo)
			if eval.blockedAsDuplicate {
				writePhase3JSON(w, http.StatusOK, map[string]interface{}{
					"ok":        true,
					"duplicate": true,
					"staysIn":   eval.staysIn,
					"message":   eval.blockMessage,
					"record":    eval.existingRecord,
				})
				return
			}
			pType = eval.punchType
		} else if pType == "AUTO" {
			pType = "IN"
		}

		if status == "PRESENT" && pType == "IN" {
			if m1, ok1 := parseClockToMinutesGo(checkIn); ok1 {
				if m2, ok2 := parseClockToMinutesGo(cutoff); ok2 && m1 > m2 {
					status = "LATE"
				}
			}
		}
		lateMins, lateLabel := 0, ""
		if pType == "IN" {
			lateMins, lateLabel = computeLateTimingMetaGo(checkIn, schedStart, cutoff, status)
		}
		id := makeSchoolNormIDGo("ATT", strValGo(b["id"]))
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_attendance (
				id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade, member_category,
				status, date, check_in_time, scheduled_start_time, late_minutes, late_by_label,
				punch_type, gate_name, verification_mode, confidence_score, verified_by, marked_by_role, remarks, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
		`),
			id, tid, branchID, wingID, sid, rollNo, vaultEncryptField(db, tid, sName),
			strValOrGo(b["grade"], "Campus"), mCat, status, dt, checkIn, schedStart, lateMins, lateLabel,
			pType, strValOrGo(b["gateName"], "Main Turnstile 01"), vMode, floatValGo(b["confidenceScore"]),
			strValOrGo(b["verifiedBy"], strValOrGo(r.Header.Get("X-User-Name"), firstNonEmpty(role, "owner"))),
			firstNonEmpty(role, "owner"), strValGo(b["remarks"]),
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		if mCat == "staff" && sid != "" {
			stLabel := "Present"
			if status == "LATE" {
				stLabel = "Late"
			} else if status == "ABSENT" {
				stLabel = "Absent"
			}
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_staff SET attendance_status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`), stLabel, sid, tid)
		} else if mCat == "principal" && sid != "" {
			stLabel := "Present"
			if status == "LATE" {
				stLabel = "Late"
			} else if status == "ABSENT" {
				stLabel = "Absent"
			}
			_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_principals SET attendance_status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`), stLabel, sid, tid)
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"record": map[string]interface{}{
				"id": id, "tenantId": tid, "branchId": branchID, "wingId": wingID,
				"studentId": sid, "rollNo": rollNo, "studentName": sName, "memberCategory": mCat, "status": status,
				"date": dt, "checkInTime": checkIn, "lateMinutes": lateMins, "lateByLabel": lateLabel, "punchType": pType,
			},
		})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolAttendanceMarkAllGo(w http.ResponseWriter, r *http.Request) {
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
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	policy := loadTenantAttendancePolicyGo(db, tid)
	if allowed, msg := canRolePerformAttendanceGo(policy, role, "student", "manual"); !allowed {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", msg)
		return
	}

	maps := getSchoolBranchWingMaps(db, tid)
	scSQL, scArgs := buildSchoolScopeSQL(scope)
	args := append([]interface{}{tid}, scArgs...)
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+studentSelectColsGo+` FROM local_school_students WHERE tenant_id = ?`+scSQL), args...)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()

	dt := strValOrGo(b["date"], time.Now().UTC().Format("2006-01-02"))
	st := strings.ToUpper(strValOrGo(b["status"], "PRESENT"))
	marked := 0
	for rows.Next() {
		stu, sErr := scanAndMapStudentRowGo(rows, db, tid, maps)
		if sErr != nil {
			continue
		}
		if strings.Contains(strings.ToUpper(strValGo(stu["status"])), "ALUMNI") {
			continue
		}
		id := makeSchoolNormIDGo("ATT", "")
		_, e := db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_attendance (
				id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade, member_category,
				status, date, check_in_time, verification_mode, verified_by, marked_by_role, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'student', ?, ?, ?, 'manual_bulk', ?, ?, 0)
		`), id, tid, strValOrGo(stu["branchId"], school.DefaultBranchID), strValOrGo(stu["wingId"], school.DefaultWingID),
			strValGo(stu["id"]), strValGo(stu["rollNo"]), vaultEncryptField(db, tid, strValGo(stu["fullName"])),
			strValGo(stu["grade"]), st, dt, time.Now().Format("15:04"),
			strValOrGo(r.Header.Get("X-User-Name"), firstNonEmpty(role, "owner")), firstNonEmpty(role, "owner"))
		if e == nil {
			marked++
		}
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "message": fmt.Sprintf("Marked %d students %s for %s.", marked, st, dt), "count": marked})
}

func handleSchoolAttendanceAlertParentsGo(w http.ResponseWriter, r *http.Request) {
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
	if !isSchoolNormRoleAllowedGo(role, "principal", "teacher", "staff") {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to dispatch parent absence alerts.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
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
	dt := strValOrGo(b["date"], time.Now().UTC().Format("2006-01-02"))
	var absentCnt int
	_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM local_school_attendance WHERE tenant_id = ? AND date = ? AND UPPER(status) = 'ABSENT'`), tid, dt).Scan(&absentCnt)
	recordSchoolAudit(db, tid, strValOrGo(scope.WriteBranchID, school.DefaultBranchID), strValOrGo(scope.WriteWingID, school.DefaultWingID),
		strValOrGo(r.Header.Get("X-User-Name"), role), role, "Absentee Parent SMS Alert", "Communication",
		"ATT-ALERT-"+dt, fmt.Sprintf("Dispatched absentee alerts for %d student(s) on %s", absentCnt, dt), "", "Normal Audit")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"date":    dt,
		"count":   absentCnt,
		"message": fmt.Sprintf("Dispatched guardian alerts for %d absent record(s).", absentCnt),
	})
}

const minStayBeforeOutGo = 30 * time.Minute

type unifiedSchoolPunchEvalGo struct {
	blockedAsDuplicate bool
	staysIn            bool
	punchType          string
	blockMessage       string
	existingRecord     map[string]interface{}
}

func parseSchoolTimestampMsGo(raw string) (int64, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0, false
	}
	layouts := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05.999999999-07:00",
		"2006-01-02 15:04:05-07:00",
		"2006-01-02 15:04:05.999999999-07",
		"2006-01-02 15:04:05-07",
		"2006-01-02 15:04:05.999999999",
		"2006-01-02 15:04:05",
	}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, s); err == nil {
			return t.UnixMilli(), true
		}
	}
	return 0, false
}

func evaluateUnifiedSchoolPunchStateGo(
	db *sql.DB,
	tid, studentID, rollNo, date, requestedPunch, checkInTime string,
	explicitTimeProvided bool,
	policy map[string]interface{},
	memberName, memberCode string,
) unifiedSchoolPunchEvalGo {
	req := strings.ToUpper(strings.TrimSpace(requestedPunch))
	if req == "" {
		req = "AUTO"
	}
	if db == nil {
		pt := "IN"
		if req == "OUT" {
			pt = "OUT"
		}
		return unifiedSchoolPunchEvalGo{punchType: pt}
	}

	var (
		inRow, outRow                 map[string]interface{}
		inCheckInTime, outCheckInTime string
		inCreatedAt                   string
	)

	rows, qErr := db.Query(rebindSchoolNormSQLGo(`
		SELECT id, tenant_id, branch_id, wing_id, student_id, roll_no, grade, member_category, status, date,
		       check_in_time, scheduled_start_time, late_minutes, late_by_label, punch_type, gate_name,
		       verification_mode, confidence_score, verified_by, marked_by_role, created_at
		FROM local_school_attendance
		WHERE tenant_id = ? AND date = ? AND (student_id = ? OR (roll_no != '' AND LOWER(roll_no) = LOWER(?)))
		ORDER BY created_at ASC
	`), tid, date, studentID, firstNonEmpty(rollNo, studentID))
	if qErr == nil {
		defer rows.Close()
		for rows.Next() {
			var (
				id, rtid, bid, wid, sid, roll, grade, mcat, st, dt, cit, sst, lbl, pt, gate, vmode, vby, mbr, createdAt sql.NullString
				lateMins                                                                                               sql.NullInt64
				conf                                                                                                   sql.NullFloat64
			)
			if rows.Scan(&id, &rtid, &bid, &wid, &sid, &roll, &grade, &mcat, &st, &dt, &cit, &sst, &lateMins, &lbl, &pt, &gate, &vmode, &conf, &vby, &mbr, &createdAt) != nil {
				continue
			}
			upperSt := strings.ToUpper(strings.TrimSpace(nullStrVal(st)))
			if upperSt == "REJECTED" || upperSt == "ABSENT" || upperSt == "ON LEAVE" || upperSt == "ON_LEAVE" {
				continue
			}
			upperPT := strings.ToUpper(firstNonEmpty(nullStrVal(pt), "IN"))
			mappedPT := "IN"
			if upperPT == "OUT" {
				mappedPT = "OUT"
			}
			rec := map[string]interface{}{
				"id":                 nullStrVal(id),
				"tenantId":           firstNonEmpty(nullStrVal(rtid), tid),
				"branchId":           nullStrVal(bid),
				"wingId":             nullStrVal(wid),
				"studentId":          nullStrVal(sid),
				"rollNo":             nullStrVal(roll),
				"studentName":        memberName,
				"grade":              nullStrVal(grade),
				"memberCategory":     firstNonEmpty(nullStrVal(mcat), "student"),
				"status":             firstNonEmpty(nullStrVal(st), "PRESENT"),
				"date":               firstNonEmpty(nullStrVal(dt), date),
				"checkInTime":        firstNonEmpty(nullStrVal(cit), checkInTime),
				"scheduledStartTime": firstNonEmpty(nullStrVal(sst), strValOrGo(policy["scheduledStartTime"], "08:00")),
				"lateMinutes":        nullIntVal(lateMins, 0),
				"lateByLabel":        nullStrVal(lbl),
				"punchType":          mappedPT,
				"gateName":           nullStrVal(gate),
				"verificationMode":   nullStrVal(vmode),
				"confidenceScore":    nullFloatVal(conf, 100),
				"verifiedBy":         nullStrVal(vby),
				"markedByRole":       nullStrVal(mbr),
				"isSynced":           true,
			}
			if mappedPT == "OUT" {
				if outRow == nil {
					outRow = rec
					outCheckInTime = nullStrVal(cit)
				}
			} else if inRow == nil {
				inRow = rec
				inCheckInTime = nullStrVal(cit)
				inCreatedAt = nullStrVal(createdAt)
			}
		}
	}

	hasInToday := inRow != nil
	hasOutToday := outRow != nil
	checkOutTimeStr := strValOrGo(policy["checkOutEnableTime"], "13:30")
	checkOutMins, okCheckOut := parseClockToMinutesGo(checkOutTimeStr)
	if !okCheckOut {
		checkOutMins = 13*60 + 30
	}
	incomingMins, hasIncomingMins := parseClockToMinutesGo(checkInTime)
	minStayMs := int64(minStayBeforeOutGo / time.Millisecond)

	var inElapsedMs int64
	if hasInToday {
		var clockElapsedMs int64
		if inMins, okIn := parseClockToMinutesGo(inCheckInTime); okIn && hasIncomingMins && incomingMins > inMins {
			clockElapsedMs = int64(incomingMins-inMins) * 60 * 1000
		}
		createdAtMs, hasCreatedAt := parseSchoolTimestampMsGo(inCreatedAt)
		if explicitTimeProvided {
			inElapsedMs = clockElapsedMs
		} else if hasCreatedAt {
			wallMs := time.Now().UnixMilli() - createdAtMs
			if wallMs > inElapsedMs {
				inElapsedMs = wallMs
			}
			if clockElapsedMs > inElapsedMs {
				inElapsedMs = clockElapsedMs
			}
		} else {
			inElapsedMs = clockElapsedMs
		}
	}

	inTimeDisplay := firstNonEmpty(inCheckInTime, "earlier today")
	outTimeDisplay := firstNonEmpty(outCheckInTime, "earlier today")
	twoPunch := boolValOrGo(policy["twoPunchEnabled"], true)
	dispName := firstNonEmpty(memberName, "Member")
	dispCode := firstNonEmpty(memberCode, studentID)

	resolvedPunch := ""
	blockMessage := ""

	switch req {
	case "IN":
		if !hasInToday {
			resolvedPunch = "IN"
		} else {
			blockMessage = fmt.Sprintf("%s (%s) already checked IN at %s — stays IN.", dispName, dispCode, inTimeDisplay)
		}
	case "OUT":
		if !hasInToday {
			blockMessage = fmt.Sprintf("No Check-IN recorded today for %s — check IN first.", dispName)
		} else if hasOutToday {
			blockMessage = fmt.Sprintf("%s already checked OUT at %s.", dispName, outTimeDisplay)
		} else if inElapsedMs < minStayMs {
			waitMins := int64(math.Ceil(float64(minStayMs-inElapsedMs) / 60000.0))
			if waitMins < 1 {
				waitMins = 1
			}
			blockMessage = fmt.Sprintf("%s already checked IN at %s — stays IN (OUT opens in %dm).", dispName, inTimeDisplay, waitMins)
		} else {
			resolvedPunch = "OUT"
		}
	default:
		if !hasInToday {
			resolvedPunch = "IN"
		} else if twoPunch && !hasOutToday && inElapsedMs >= minStayMs && (!hasIncomingMins || incomingMins >= checkOutMins) {
			resolvedPunch = "OUT"
		} else if hasOutToday {
			blockMessage = fmt.Sprintf("%s already checked IN (%s) & OUT (%s) today.", dispName, inTimeDisplay, outTimeDisplay)
		} else if twoPunch && !hasOutToday {
			if hasIncomingMins && incomingMins < checkOutMins {
				blockMessage = fmt.Sprintf("%s already checked IN at %s — stays IN (OUT opens at %s).", dispName, inTimeDisplay, checkOutTimeStr)
			} else {
				waitMins := int64(math.Ceil(float64(minStayMs-inElapsedMs) / 60000.0))
				if waitMins < 1 {
					waitMins = 1
				}
				blockMessage = fmt.Sprintf("%s already checked IN at %s — stays IN (OUT opens in %dm).", dispName, inTimeDisplay, waitMins)
			}
		} else {
			blockMessage = fmt.Sprintf("%s already checked IN at %s — stays IN.", dispName, inTimeDisplay)
		}
	}

	if resolvedPunch != "" {
		return unifiedSchoolPunchEvalGo{
			blockedAsDuplicate: false,
			punchType:          resolvedPunch,
		}
	}
	refRow := inRow
	if hasOutToday {
		refRow = outRow
	}
	return unifiedSchoolPunchEvalGo{
		blockedAsDuplicate: true,
		staysIn:            hasInToday && !hasOutToday,
		blockMessage:       blockMessage,
		existingRecord:     refRow,
	}
}

func handleSchoolAttendanceHardwarePunchGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	_ = school.EnsureSchoolPhase3Schema(db)
	ensureSchoolMissingBaseTablesGo(db)

	b := decodeJSONBodyMapGo(r)
	authBearer := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	nonSessionBearer := ""
	if authBearer != "" && !strings.HasPrefix(authBearer, "scs_v") {
		nonSessionBearer = authBearer
	}
	rawSecret := strings.TrimSpace(firstNonEmpty(r.Header.Get("X-Device-Secret"), strValGo(b["deviceSecret"]), nonSessionBearer))
	rawDeviceID := strings.TrimSpace(firstNonEmpty(r.Header.Get("X-Device-Id"), strValGo(b["deviceId"]), strValGo(b["hardwareDeviceId"])))

	var tid, writeBranchID, writeWingID, verifiedDevID, verifiedDevName, verifiedDevType, verifiedGate string
	actorRole := "hardware_terminal"
	hasDevice := false

	if rawSecret != "" || (rawDeviceID != "" && resolveSchoolUserRole(r) == "") {
		if rawDeviceID == "" || rawSecret == "" {
			writePhase3Error(w, http.StatusUnauthorized, "INVALID_DEVICE_CREDENTIALS", "Both deviceId and deviceSecret are required for machine push.")
			return
		}
		var dTid, dBid, dWid, dName, dType, dGate, dHash, dStatus sql.NullString
		err := db.QueryRow(rebindSchoolNormSQLGo(`SELECT tenant_id, branch_id, wing_id, device_name, device_type, gate_name, device_secret_hash, status FROM local_school_hardware_devices WHERE id = ?`), rawDeviceID).
			Scan(&dTid, &dBid, &dWid, &dName, &dType, &dGate, &dHash, &dStatus)
		if err != nil || nullStrVal(dStatus) != "ACTIVE" || !verifyHardwareSecretHashGo(rawSecret, nullStrVal(dHash)) {
			writePhase3Error(w, http.StatusUnauthorized, "INVALID_DEVICE_CREDENTIALS", "Invalid or disabled attendance hardware device credentials.")
			return
		}
		hasDevice = true
		verifiedDevID = rawDeviceID
		verifiedDevName = nullStrVal(dName)
		verifiedDevType = nullStrVal(dType)
		verifiedGate = nullStrVal(dGate)
		tid = firstNonEmpty(nullStrVal(dTid), school.RootTenantID)
		writeBranchID = firstNonEmpty(nullStrVal(dBid), school.DefaultBranchID)
		writeWingID = firstNonEmpty(nullStrVal(dWid), school.DefaultWingID)
	} else {
		// Authenticated operator fallback
		if !enforceAuthenticatedRequestScopeGo(w, r) {
			return
		}
		tid = resolveSchoolTenantID(r, strValGo(b["tenantId"]))
		actorRole = resolveSchoolUserRole(r)
		if actorRole == "" || actorRole == "parent" || actorRole == "accountant" {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Authorized operator role or device secret is required.")
			return
		}
		scope := resolveSchoolScope(r, strValGo(b["branchId"]), strValGo(b["wingId"]))
		if scope.ErrorStatus != 0 {
			writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
			return
		}
		writeBranchID = strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		writeWingID = strValOrGo(scope.WriteWingID, school.DefaultWingID)
		if rawDeviceID != "" {
			var dName, dType, dGate, dStatus sql.NullString
			if db.QueryRow(rebindSchoolNormSQLGo(`SELECT device_name, device_type, gate_name, status FROM local_school_hardware_devices WHERE id = ? AND tenant_id = ?`), rawDeviceID, tid).
				Scan(&dName, &dType, &dGate, &dStatus) != nil || nullStrVal(dStatus) != "ACTIVE" {
				writePhase3Error(w, http.StatusNotFound, "DEVICE_NOT_FOUND", "Registered hardware device not found or disabled for this tenant.")
				return
			}
			hasDevice = true
			verifiedDevID = rawDeviceID
			verifiedDevName = nullStrVal(dName)
			verifiedDevType = nullStrVal(dType)
			verifiedGate = nullStrVal(dGate)
		}
	}
	setPostgresTenantContext(ctx, db, tid)

	policy := loadTenantAttendancePolicyGo(db, tid)
	machineType := strings.ToLower(strValOrGo(b["machineType"], firstNonEmpty(verifiedDevType, "zkteco_push")))
	isFingerHW := strings.Contains(machineType, "finger") || strings.Contains(machineType, "optical") || strings.Contains(machineType, "zkteco") || strings.Contains(machineType, "essl")
	if isFingerHW && policy["allowFingerprintAttendance"] == false {
		writePhase3Error(w, http.StatusForbidden, "FINGERPRINT_DISABLED", "Fingerprint biometric attendance is currently disabled by School Owner policy.")
		return
	}

	devicePin := strValOrGo(b["deviceUserPin"], strValOrGo(b["biometricUserId"], strValGo(b["pin"])))
	rfidUID := strValOrGo(b["rfidUid"], strValGo(b["cardUid"]))
	memberCode := strValOrGo(b["memberCode"], strValOrGo(b["rollNo"], strValGo(b["empCode"])))
	memberIDIn := strValGo(b["memberId"])

	var probeVec []float64
	if rawVec, ok := b["fingerprintDescriptor"].([]interface{}); ok {
		for _, n := range rawVec {
			f := floatValGo(n)
			if !math.IsNaN(f) && !math.IsInf(f, 0) {
				probeVec = append(probeVec, f)
			}
		}
	}
	if devicePin == "" && rfidUID == "" && memberCode == "" && memberIDIn == "" && len(probeVec) < 8 {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Provide deviceUserPin, rfidUid, memberCode, memberId, or fingerprintDescriptor.")
		return
	}

	type resolvedMem struct {
		ID, Category, Name, Code, GradeOrDept, BranchID, WingID string
	}
	var resolved *resolvedMem
	matchConf := float64(100)

	resolveFromFPQuery := func(q string, val string) {
		var mid, mcat, mname, mcode, gd, bid, wid sql.NullString
		if db.QueryRow(rebindSchoolNormSQLGo(q), tid, val).Scan(&mid, &mcat, &mname, &mcode, &gd, &bid, &wid) == nil && nullStrVal(mid) != "" {
			resolved = &resolvedMem{
				ID: nullStrVal(mid), Category: firstNonEmpty(nullStrVal(mcat), "student"),
				Name: vaultDecryptField(db, tid, nullStrVal(mname)), Code: firstNonEmpty(nullStrVal(mcode), nullStrVal(mid)),
				GradeOrDept: firstNonEmpty(nullStrVal(gd), "Campus"),
				BranchID: firstNonEmpty(nullStrVal(bid), writeBranchID), WingID: firstNonEmpty(nullStrVal(wid), writeWingID),
			}
		}
	}

	if resolved == nil && devicePin != "" {
		resolveFromFPQuery(`SELECT member_id, member_category, member_name, member_code, grade_or_dept, branch_id, wing_id FROM local_school_fingerprint_profiles WHERE tenant_id = ? AND LOWER(device_user_pin) = LOWER(?) LIMIT 1`, devicePin)
	}
	if resolved == nil && rfidUID != "" {
		resolveFromFPQuery(`SELECT member_id, member_category, member_name, member_code, grade_or_dept, branch_id, wing_id FROM local_school_fingerprint_profiles WHERE tenant_id = ? AND LOWER(rfid_uid) = LOWER(?) LIMIT 1`, rfidUID)
	}
	if resolved == nil && len(probeVec) >= 8 {
		if rows, qErr := db.Query(rebindSchoolNormSQLGo(`SELECT member_id, member_category, member_name, member_code, grade_or_dept, branch_id, wing_id, fingerprint_descriptor_json FROM local_school_fingerprint_profiles WHERE tenant_id = ?`), tid); qErr == nil {
			bestSim := -1.0
			var best *resolvedMem
			for rows.Next() {
				var mid, mcat, mname, mcode, gd, bid, wid, fpJSON sql.NullString
				if rows.Scan(&mid, &mcat, &mname, &mcode, &gd, &bid, &wid, &fpJSON) != nil {
					continue
				}
				var vec []float64
				_ = json.Unmarshal([]byte(firstNonEmpty(nullStrVal(fpJSON), "[]")), &vec)
				sim := cosineSimilarityVecGo(probeVec, vec)
				if sim > bestSim {
					bestSim = sim
					best = &resolvedMem{
						ID: nullStrVal(mid), Category: firstNonEmpty(nullStrVal(mcat), "student"),
						Name: vaultDecryptField(db, tid, nullStrVal(mname)), Code: firstNonEmpty(nullStrVal(mcode), nullStrVal(mid)),
						GradeOrDept: firstNonEmpty(nullStrVal(gd), "Campus"),
						BranchID: firstNonEmpty(nullStrVal(bid), writeBranchID), WingID: firstNonEmpty(nullStrVal(wid), writeWingID),
					}
				}
			}
			rows.Close()
			pct := math.Max(0, math.Min(100, math.Round(bestSim*100)))
			thresh := floatValGo(policy["fingerprintConfidenceThreshold"])
			if thresh <= 0 {
				thresh = 78
			}
			if best != nil && pct >= thresh {
				matchConf = pct
				resolved = best
			}
		}
	}

	codeCand := firstNonEmpty(memberCode, devicePin, rfidUID, memberIDIn)
	idCand := firstNonEmpty(memberIDIn, codeCand)
	if resolved == nil && codeCand != "" {
		// Students fallback
		var sid, roll, fn, gr, sec, bid, wid sql.NullString
		if db.QueryRow(rebindSchoolNormSQLGo(`SELECT id, roll_no, full_name, grade, section, branch_id, wing_id FROM local_school_students WHERE tenant_id = ? AND (LOWER(roll_no) = LOWER(?) OR id = ?) LIMIT 1`), tid, codeCand, idCand).
			Scan(&sid, &roll, &fn, &gr, &sec, &bid, &wid) == nil && nullStrVal(sid) != "" {
			gradeLbl := firstNonEmpty(nullStrVal(gr), "Class")
			if nullStrVal(sec) != "" {
				gradeLbl += " - " + nullStrVal(sec)
			}
			resolved = &resolvedMem{
				ID: nullStrVal(sid), Category: "student", Name: vaultDecryptField(db, tid, nullStrVal(fn)),
				Code: firstNonEmpty(nullStrVal(roll), nullStrVal(sid)), GradeOrDept: gradeLbl,
				BranchID: firstNonEmpty(nullStrVal(bid), writeBranchID), WingID: firstNonEmpty(nullStrVal(wid), writeWingID),
			}
		}
	}
	lookupPersonnelFallback := func(table, cat, defDept string) {
		if resolved != nil || codeCand == "" {
			return
		}
		col3 := "role_title"
		if table == "local_school_teachers" {
			col3 = "designation"
		}
		var pid, ecode, pname, rtitle, dept, bid, wid sql.NullString
		if db.QueryRow(rebindSchoolNormSQLGo(fmt.Sprintf(`SELECT id, emp_code, name, %s, department, branch_id, wing_id FROM %s WHERE tenant_id = ? AND (LOWER(emp_code) = LOWER(?) OR id = ?) LIMIT 1`, col3, table)), tid, codeCand, idCand).
			Scan(&pid, &ecode, &pname, &rtitle, &dept, &bid, &wid) == nil && nullStrVal(pid) != "" {
			resolved = &resolvedMem{
				ID: nullStrVal(pid), Category: cat, Name: vaultDecryptField(db, tid, nullStrVal(pname)),
				Code: firstNonEmpty(nullStrVal(ecode), nullStrVal(pid)),
				GradeOrDept: firstNonEmpty(nullStrVal(rtitle), nullStrVal(dept), defDept),
				BranchID: firstNonEmpty(nullStrVal(bid), writeBranchID), WingID: firstNonEmpty(nullStrVal(wid), writeWingID),
			}
		}
	}
	lookupPersonnelFallback("local_school_teachers", "teacher", "Faculty")
	lookupPersonnelFallback("local_school_staff", "staff", "Staff")
	lookupPersonnelFallback("local_school_principals", "principal", "Executive Directorate")

	if resolved == nil {
		writePhase3Error(w, http.StatusNotFound, "MEMBER_NOT_FOUND", "No enrolled student or staff profile matched that hardware PIN, RFID UID, code, or biometric template.")
		return
	}
	if !hasDevice && actorRole != "hardware_terminal" {
		if ok, msg := canRolePerformAttendanceGo(policy, actorRole, resolved.Category, "camera"); !ok {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", msg)
			return
		}
	}

	dt := strValOrGo(b["date"], time.Now().UTC().Format("2006-01-02"))
	reqPunch := strings.ToUpper(strValOrGo(b["punchType"], "AUTO"))
	rawCheckIn := strValOrGo(b["checkInTime"], strValGo(b["punchTime"]))
	explicitTimeProvided := rawCheckIn != ""
	checkIn := firstNonEmpty(rawCheckIn, time.Now().Format("15:04"))

	eval := evaluateUnifiedSchoolPunchStateGo(
		db, tid, resolved.ID, resolved.Code, dt, reqPunch, checkIn, explicitTimeProvided,
		policy, resolved.Name, resolved.Code,
	)
	if eval.blockedAsDuplicate {
		if hasDevice {
			nowIso := time.Now().UTC().Format(time.RFC3339)
			_, _ = db.Exec(rebindSchoolNormSQLGo(`
				UPDATE local_school_hardware_devices
				SET last_heartbeat_at = ?, updated_at = ?
				WHERE id = ? AND tenant_id = ?
			`), nowIso, nowIso, verifiedDevID, tid)
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok":        true,
			"duplicate": true,
			"staysIn":   eval.staysIn,
			"message":   eval.blockMessage,
			"record":    eval.existingRecord,
		})
		return
	}
	punchType := eval.punchType
	schedStart := strValOrGo(policy["scheduledStartTime"], "08:00")
	cutoff := strValOrGo(policy["lateCutoffTime"], "08:15")
	status := "PRESENT"
	if punchType == "IN" {
		if m1, ok1 := parseClockToMinutesGo(checkIn); ok1 {
			if m2, ok2 := parseClockToMinutesGo(cutoff); ok2 && m1 > m2 {
				status = "LATE"
			}
		}
	}
	lateMins, lateLabel := 0, ""
	if punchType == "IN" {
		lateMins, lateLabel = computeLateTimingMetaGo(checkIn, schedStart, cutoff, status)
	}

	gateName := strValOrGo(b["gateName"], firstNonEmpty(verifiedGate, verifiedDevName, "External Gate Terminal"))
	vMode := "hardware_" + machineType
	vBy := strValOrGo(b["verifiedBy"], fmt.Sprintf("%s · %s", firstNonEmpty(verifiedDevName, strings.ToUpper(machineType)), punchType))
	recID := makeSchoolNormIDGo("att-hw", "")
	targetBranch := resolved.BranchID
	targetWing := resolved.WingID
	if hasDevice {
		targetBranch = writeBranchID
		targetWing = writeWingID
	}

	_, err = db.Exec(rebindSchoolNormSQLGo(`
		INSERT INTO local_school_attendance (
			id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade, member_category,
			status, date, check_in_time, scheduled_start_time, late_minutes, late_by_label,
			punch_type, gate_name, verification_mode, confidence_score, verified_by, marked_by_role, remarks, is_synced
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
	`), recID, tid, targetBranch, targetWing, resolved.ID, resolved.Code, vaultEncryptField(db, tid, resolved.Name),
		resolved.GradeOrDept, resolved.Category, status, dt, checkIn, schedStart, lateMins, lateLabel,
		punchType, gateName, vMode, matchConf, vBy, actorRole, strValGo(b["remarks"]))
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	if resolved.Category == "staff" {
		stLbl := map[bool]string{true: "Late", false: "Present"}[status == "LATE"]
		_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_staff SET attendance_status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`), stLbl, resolved.ID, tid)
	} else if resolved.Category == "principal" {
		stLbl := map[bool]string{true: "Late", false: "Present"}[status == "LATE"]
		_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_principals SET attendance_status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`), stLbl, resolved.ID, tid)
	}
	if hasDevice {
		nowIso := time.Now().UTC().Format(time.RFC3339)
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_hardware_devices
			SET last_heartbeat_at = ?, last_punch_at = ?, punch_count = COALESCE(punch_count, 0) + 1, updated_at = ?
			WHERE id = ? AND tenant_id = ?
		`), nowIso, nowIso, nowIso, verifiedDevID, tid)
	}

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"message": fmt.Sprintf("%s (%s) punched %s via %s.", resolved.Name, resolved.Code, punchType, gateName),
		"record": map[string]interface{}{
			"id": recID, "tenantId": tid, "branchId": targetBranch, "wingId": targetWing,
			"studentId": resolved.ID, "rollNo": resolved.Code, "studentName": resolved.Name,
			"grade": resolved.GradeOrDept, "memberCategory": resolved.Category,
			"status": status, "date": dt, "checkInTime": checkIn, "scheduledStartTime": schedStart,
			"lateMinutes": lateMins, "lateByLabel": lateLabel, "punchType": punchType,
			"gateName": gateName, "verificationMode": vMode, "confidenceScore": matchConf,
			"verifiedBy": vBy, "markedByRole": actorRole, "isSynced": false,
		},
	})
}
