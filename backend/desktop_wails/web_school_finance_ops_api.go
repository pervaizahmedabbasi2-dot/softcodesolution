package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

func registerSchoolFinanceOpsHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/fees", handleSchoolFeesGo)
	mux.HandleFunc("/api/school/fees/", handleSchoolFeesGo)
	mux.HandleFunc("/api/school/fees/bulk-generate", handleSchoolFeesBulkGenerateGo)
	mux.HandleFunc("/api/school/fees/collect", handleSchoolFeesCollectGo)
	mux.HandleFunc("/api/school/reconciliation", handleSchoolReconciliationGo)
	mux.HandleFunc("/api/school/reconciliation/", handleSchoolReconciliationGo)
	mux.HandleFunc("/api/school/petty-vouchers", handleSchoolPettyVouchersGo)
	mux.HandleFunc("/api/school/petty-vouchers/", handleSchoolPettyVouchersGo)
	mux.HandleFunc("/api/school/master-invoices", handleSchoolMasterInvoicesGo)
	mux.HandleFunc("/api/school/master-invoices/", handleSchoolMasterInvoicesGo)
	mux.HandleFunc("/api/school/promissory-bonds", handleSchoolPromissoryBondsGo)
	mux.HandleFunc("/api/school/promissory-bonds/", handleSchoolPromissoryBondsGo)
	mux.HandleFunc("/api/school/finance/monitoring", handleSchoolFinanceMonitoringGo)
	mux.HandleFunc("/api/school/infra/status", handleSchoolInfraStatusGo)
}

const feeSelectColsGo = `
	id, tenant_id, branch_id, wing_id, challan_no, student_id, student_name, roll_no, grade, month,
	tuition, lab_fee, discount, total, paid_amount, status, payment_mode, resource_reference,
	collected_by, collector_role, notes, due_date, paid_date, is_synced
`

func scanAndMapFeeRowGo(rows *sql.Rows, db *sql.DB, tid string, maps schoolNameMaps) (map[string]interface{}, error) {
	var (
		id, rtid, bid, wid, chNo, sID, sName, rollNo, grade, month sql.NullString
		st, pMode, resRef, colBy, colRole, notes, dueDate, paidDt  sql.NullString
		tuition, lab, disc, total, paid                            sql.NullFloat64
		isSynced                                                   sql.NullInt64
	)
	if err := rows.Scan(
		&id, &rtid, &bid, &wid, &chNo, &sID, &sName, &rollNo, &grade, &month,
		&tuition, &lab, &disc, &total, &paid, &st, &pMode, &resRef,
		&colBy, &colRole, &notes, &dueDate, &paidDt, &isSynced,
	); err != nil {
		return nil, err
	}
	rowTid := firstNonEmpty(nullStrVal(rtid), tid)
	branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
	wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
	tot := nullFloatVal(total, 0)
	paidVal := nullFloatVal(paid, 0)
	status := firstNonEmpty(nullStrVal(st), "PENDING")
	if strings.EqualFold(status, "PAID") && paidVal == 0 {
		paidVal = tot
	}
	return map[string]interface{}{
		"id":                nullStrVal(id),
		"tenantId":          rowTid,
		"branchId":          branchID,
		"branchName":        maps.branchName(branchID),
		"wingId":            wingID,
		"wingName":          maps.wingName(wingID),
		"challanNo":         nullStrVal(chNo),
		"studentId":         nullStrVal(sID),
		"studentName":       vaultDecryptField(db, rowTid, nullStrVal(sName)),
		"rollNo":            nullStrVal(rollNo),
		"grade":             nullStrVal(grade),
		"month":             nullStrVal(month),
		"tuition":           nullFloatVal(tuition, 0),
		"labFee":            nullFloatVal(lab, 0),
		"discount":          nullFloatVal(disc, 0),
		"total":             tot,
		"paidAmount":        paidVal,
		"status":            status,
		"paymentMode":       nullStrVal(pMode),
		"resourceReference": nullStrVal(resRef),
		"collectedBy":       nullStrVal(colBy),
		"collectorRole":     firstNonEmpty(nullStrVal(colRole), "owner"),
		"notes":             nullStrVal(notes),
		"dueDate":           nullStrVal(dueDate),
		"paidDate":          nullStrVal(paidDt),
		"isSynced":          nullIntVal(isSynced, 0) == 1,
	}, nil
}

func fetchSingleFeeGo(db *sql.DB, tid, id string, maps schoolNameMaps) map[string]interface{} {
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+feeSelectColsGo+` FROM local_school_fees WHERE id = ? AND tenant_id = ? LIMIT 1`), id, tid)
	if err != nil {
		return nil
	}
	defer rows.Close()
	if rows.Next() {
		obj, err := scanAndMapFeeRowGo(rows, db, tid, maps)
		if err == nil {
			return obj
		}
	}
	return nil
}

func handleSchoolFeesGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/fees")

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

	switch r.Method {
	case http.MethodGet:
		iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
		if iso.IsStrictTeacher {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Teachers cannot access student financial fee ledgers.")
			return
		}
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+feeSelectColsGo+` FROM local_school_fees WHERE tenant_id = ?`+scSQL+` ORDER BY created_at DESC LIMIT 500`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		fees := []map[string]interface{}{}
		for rows.Next() {
			obj, sErr := scanAndMapFeeRowGo(rows, db, tid, maps)
			if sErr != nil {
				continue
			}
			if iso.IsStrictSelfStudentOrParent && !iso.isStudentAllowed(strValGo(obj["studentId"]), strValGo(obj["rollNo"])) {
				continue
			}
			fees = append(fees, obj)
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "fees": fees})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to issue fee challans.")
			return
		}
		sName := strValGo(b["studentName"])
		month := strValGo(b["month"])
		if sName == "" || month == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "studentName and month are required.")
			return
		}
		tuition := floatValGo(b["tuition"])
		lab := floatValGo(b["labFee"])
		disc := floatValGo(b["discount"])
		tot := floatValGo(b["total"])
		if tot <= 0 {
			tot = math.Max(0, tuition+lab-disc)
		}
		if tot < 0 || tuition < 0 || lab < 0 || disc < 0 {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Fee amounts cannot be negative.")
			return
		}
		id := makeSchoolNormIDGo("FEE", strValGo(b["id"]))
		chNo := strValOrGo(b["challanNo"], fmt.Sprintf("CHLN-%s-%s", time.Now().UTC().Format("2006"), strings.ToUpper(randomHexToken(2))))
		status := strings.ToUpper(strValOrGo(b["status"], "PENDING"))
		paidAmt := floatValGo(b["paidAmount"])
		if status == "PAID" && paidAmt == 0 {
			paidAmt = tot
		}
		paidDate := strValGo(b["paidDate"])
		if status == "PAID" && paidDate == "" {
			paidDate = time.Now().UTC().Format("2006-01-02")
		}
		colRole := firstNonEmpty(role, "owner")
		colBy := strValGo(b["collectedBy"])
		if status == "PAID" && colBy == "" {
			colBy = strValOrGo(r.Header.Get("X-User-Name"), colRole)
		}
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_fees (
				id, tenant_id, branch_id, wing_id, challan_no, student_id, student_name, roll_no, grade, month,
				tuition, lab_fee, discount, total, paid_amount, status, payment_mode, resource_reference,
				collected_by, collector_role, notes, due_date, paid_date, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
		`),
			id, tid, branchID, wingID, chNo, strValGo(b["studentId"]), vaultEncryptField(db, tid, sName),
			strValGo(b["rollNo"]), strValGo(b["grade"]), month, tuition, lab, disc, tot, paidAmt, status,
			strValOrGo(b["paymentMode"], "Pending"), strValGo(b["resourceReference"]), colBy, colRole,
			strValGo(b["notes"]), strValOrGo(b["dueDate"], time.Now().UTC().Add(10*24*time.Hour).Format("2006-01-02")), paidDate,
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		recordSchoolAudit(db, tid, branchID, wingID, strValOrGo(r.Header.Get("X-User-Name"), colRole), colRole,
			"Fee Challan Generated", "Financial", chNo, fmt.Sprintf("%s · %s (PKR %.0f)", sName, month, tot), "", "Normal Audit")
		saved := fetchSingleFeeGo(db, tid, id, maps)
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "fee": saved})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		if itemID == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Fee ID is required.")
			return
		}
		existing := fetchSingleFeeGo(db, tid, itemID, maps)
		if existing == nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Fee challan not found for this tenant")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, strValGo(existing["branchId"]), strValGo(existing["wingId"])); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_fees WHERE id = ? AND tenant_id = ?`), itemID, tid)
		recordSchoolAudit(db, tid, strValGo(existing["branchId"]), strValGo(existing["wingId"]),
			strValOrGo(r.Header.Get("X-User-Name"), "Campus Owner"), role, "Fee Record Deletion", "Financial",
			itemID, fmt.Sprintf("Deleted challan %s (%s)", strValGo(existing["challanNo"]), strValGo(existing["studentName"])), "", "Compliance Flag")
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolFeesBulkGenerateGo(w http.ResponseWriter, r *http.Request) {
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
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to bulk-generate challans.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	scope := resolveSchoolScope(r, strValOrGo(b["branchId"], strValGo(b["branch_id"])), strValOrGo(b["wingId"], strValGo(b["wing_id"])))
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	month := strValGo(b["month"])
	if month == "" {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Target month is required.")
		return
	}
	dueDate := strValOrGo(b["dueDate"], time.Now().UTC().Add(10*24*time.Hour).Format("2006-01-02"))
	labFee := floatValGo(b["labFee"])
	gradeFilter := strValGo(b["grade"])

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	maps := getSchoolBranchWingMaps(db, tid)

	scSQL, scArgs := buildSchoolScopeSQL(scope)
	args := append([]interface{}{tid}, scArgs...)
	rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+studentSelectColsGo+` FROM local_school_students WHERE tenant_id = ?`+scSQL+` AND status = 'ACTIVE'`), args...)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer rows.Close()

	var students []map[string]interface{}
	for rows.Next() {
		stu, sErr := scanAndMapStudentRowGo(rows, db, tid, maps)
		if sErr != nil {
			continue
		}
		if gradeFilter != "" && !strings.EqualFold(gradeFilter, "All") && !strings.EqualFold(strValGo(stu["grade"]), gradeFilter) {
			continue
		}
		students = append(students, stu)
	}

	generated := []map[string]interface{}{}
	for _, stu := range students {
		roll := strValGo(stu["rollNo"])
		var exists int
		_ = db.QueryRow(rebindSchoolNormSQLGo(`SELECT COUNT(*) FROM local_school_fees WHERE tenant_id = ? AND roll_no = ? AND month = ?`), tid, roll, month).Scan(&exists)
		if exists > 0 {
			continue
		}
		tuition := floatValGo(stu["feeAmount"])
		if tuition <= 0 {
			tuition = 18000
		}
		tot := tuition + labFee
		feeID := makeSchoolNormIDGo("FEE", "")
		chNo := fmt.Sprintf("CHLN-%s-%s", time.Now().UTC().Format("2006"), strings.ToUpper(randomHexToken(2)))
		branchID := strValOrGo(stu["branchId"], school.DefaultBranchID)
		wingID := strValOrGo(stu["wingId"], school.DefaultWingID)
		sName := strValGo(stu["fullName"])

		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_fees (
				id, tenant_id, branch_id, wing_id, challan_no, student_id, student_name, roll_no, grade, month,
				tuition, lab_fee, discount, total, paid_amount, status, payment_mode, resource_reference,
				collected_by, collector_role, notes, due_date, paid_date, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 'PENDING', 'Pending', '', '', ?, '', ?, '', 0)
		`), feeID, tid, branchID, wingID, chNo, strValGo(stu["id"]), vaultEncryptField(db, tid, sName),
			roll, strValGo(stu["grade"]), month, tuition, labFee, tot, firstNonEmpty(role, "owner"), dueDate)

		if item := fetchSingleFeeGo(db, tid, feeID, maps); item != nil {
			generated = append(generated, item)
		}
	}
	recordSchoolAudit(db, tid, strValOrGo(scope.WriteBranchID, school.DefaultBranchID), strValOrGo(scope.WriteWingID, school.DefaultWingID),
		strValOrGo(r.Header.Get("X-User-Name"), role), firstNonEmpty(role, "owner"), "Bulk Challan Generation", "Financial",
		"BULK-"+month, fmt.Sprintf("Generated %d challans for %s", len(generated), month), "", "Normal Audit")

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":        true,
		"message":   fmt.Sprintf("Generated %d challans for %s.", len(generated), month),
		"count":     len(generated),
		"generated": generated,
	})
}

func handleSchoolFeesCollectGo(w http.ResponseWriter, r *http.Request) {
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
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to collect fees.")
		return
	}
	b := decodeJSONBodyMapGo(r)
	tid := resolveSchoolTenantID(r, strValGo(b["tenantId"]))
	scope := resolveSchoolScope(r, strValOrGo(b["branchId"], strValGo(b["branch_id"])), strValOrGo(b["wingId"], strValGo(b["wing_id"])))
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	feeID := strValGo(b["id"])
	paymentMode := strValOrGo(b["paymentMode"], "Cash")
	resRef := strValGo(b["resourceReference"])
	colRole := firstNonEmpty(role, "owner")
	colBy := strValOrGo(b["collectedBy"], strValOrGo(r.Header.Get("X-User-Name"), "Accounts Desk"))
	paidDate := strValOrGo(b["paidDate"], time.Now().UTC().Format("2006-01-02"))
	notes := strValGo(b["notes"])

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	maps := getSchoolBranchWingMaps(db, tid)

	if feeID != "" {
		existing := fetchSingleFeeGo(db, tid, feeID, maps)
		if existing == nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Fee challan not found for this tenant")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, strValGo(existing["branchId"]), strValGo(existing["wingId"])); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		total := floatValGo(existing["total"])
		prevPaid := floatValGo(existing["paidAmount"])
		incomingAmt := floatValGo(b["amount"])
		var newPaid float64
		if incomingAmt > 0 {
			newPaid = math.Min(total, prevPaid+incomingAmt)
		} else {
			newPaid = total
		}
		newStatus := "PAID"
		if newPaid < total {
			newStatus = "PARTIAL"
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_fees SET
				status = ?, paid_amount = ?, payment_mode = ?, resource_reference = ?,
				collected_by = ?, collector_role = ?, paid_date = ?, notes = COALESCE(NULLIF(?, ''), notes), is_synced = 0
			WHERE id = ? AND tenant_id = ?
		`), newStatus, newPaid, paymentMode, resRef, colBy, colRole, paidDate, notes, feeID, tid)

		if sid := strValGo(existing["studentId"]); sid != "" {
			paidDelta := incomingAmt
			if paidDelta <= 0 {
				paidDelta = math.Max(0, total-prevPaid)
			}
			var dueBak sql.NullFloat64
			if db.QueryRow(rebindSchoolNormSQLGo(`SELECT due_bakaya FROM local_school_students WHERE id = ? AND tenant_id = ?`), sid, tid).Scan(&dueBak) == nil {
				rem := math.Max(0, nullFloatVal(dueBak, 0)-paidDelta)
				stFeeStatus := "PAID"
				if rem > 0 {
					stFeeStatus = "PARTIAL"
				}
				_, _ = db.Exec(rebindSchoolNormSQLGo(`UPDATE local_school_students SET due_bakaya = ?, fee_status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?`), rem, stFeeStatus, sid, tid)
			}
		}

		updated := fetchSingleFeeGo(db, tid, feeID, maps)
		paidApplied := incomingAmt
		if paidApplied <= 0 {
			paidApplied = math.Max(0, total-prevPaid)
		}
		recordSchoolAudit(db, tid, strValGo(updated["branchId"]), strValGo(updated["wingId"]), colBy, colRole,
			"Fee Collection Receipt", "Financial", strValGo(updated["challanNo"]),
			fmt.Sprintf("%s · %s (PKR %.0f via %s)", strValGo(updated["studentName"]), strValGo(updated["month"]), paidApplied, paymentMode), notes, "Normal Audit")
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "message": "Payment recorded", "fee": updated})
		return
	}

	// Quick/direct counter receipt without pre-existing challan ID
	sName := strValGo(b["studentName"])
	amt := floatValGo(b["amount"])
	if sName == "" || amt <= 0 {
		writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Challan id or valid studentName & positive amount are required.")
		return
	}
	newID := makeSchoolNormIDGo("FEE", "")
	chNo := strValOrGo(b["challanNo"], fmt.Sprintf("CHLN-%s-%s", time.Now().UTC().Format("2006"), strings.ToUpper(randomHexToken(2))))
	month := strValOrGo(b["month"], time.Now().UTC().Format("January 2006"))
	branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
	wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

	_, err = db.Exec(rebindSchoolNormSQLGo(`
		INSERT INTO local_school_fees (
			id, tenant_id, branch_id, wing_id, challan_no, student_id, student_name, roll_no, grade, month,
			tuition, lab_fee, discount, total, paid_amount, status, payment_mode, resource_reference,
			collected_by, collector_role, notes, due_date, paid_date, is_synced
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'PAID', ?, ?, ?, ?, ?, ?, ?, 0)
	`), newID, tid, branchID, wingID, chNo, strValGo(b["studentId"]), vaultEncryptField(db, tid, sName),
		strValOrGo(b["rollNo"], "WALK-IN"), strValOrGo(b["grade"], "Campus"), month, amt, amt, amt,
		paymentMode, resRef, colBy, colRole, notes, paidDate, paidDate)
	if err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	saved := fetchSingleFeeGo(db, tid, newID, maps)
	writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "message": "Instant payment receipt issued", "fee": saved})
}

func scanReconciliationRowsGo(rows *sql.Rows, tid string, maps schoolNameMaps) []map[string]interface{} {
	list := []map[string]interface{}{}
	for rows.Next() {
		var (
			id, rtid, bid, wid, dt, status, cashier, verifier, subRole, slip, appStat, rem, appBy, appAt, notes sql.NullString
			cash, meezan, hbl, digital, billed, actual, variance, pCol, aCol, oCol, openV, petty, closeV         sql.NullFloat64
		)
		if rows.Scan(
			&id, &rtid, &bid, &wid, &dt, &cash, &meezan, &hbl, &digital, &billed, &actual, &variance,
			&status, &cashier, &verifier, &subRole, &pCol, &aCol, &oCol, &openV, &petty, &closeV,
			&slip, &appStat, &rem, &appBy, &appAt, &notes,
		) != nil {
			continue
		}
		branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
		wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
		list = append(list, map[string]interface{}{
			"id":                  nullStrVal(id),
			"tenantId":            firstNonEmpty(nullStrVal(rtid), tid),
			"branchId":            branchID,
			"branchName":          maps.branchName(branchID),
			"wingId":              wingID,
			"wingName":            maps.wingName(wingID),
			"date":                nullStrVal(dt),
			"counterCash":         nullFloatVal(cash, 0),
			"bankMeezan":          nullFloatVal(meezan, 0),
			"bankHbl":             nullFloatVal(hbl, 0),
			"onlineDigital":       nullFloatVal(digital, 0),
			"totalBilled":         nullFloatVal(billed, 0),
			"actualCollected":     nullFloatVal(actual, 0),
			"varianceAmount":      nullFloatVal(variance, 0),
			"status":              firstNonEmpty(nullStrVal(status), "Balanced & Cleared"),
			"cashierName":         nullStrVal(cashier),
			"verifiedByAuditor":   nullStrVal(verifier),
			"submittedByRole":     firstNonEmpty(nullStrVal(subRole), "accountant"),
			"principalCollected":  nullFloatVal(pCol, 0),
			"accountantCollected": nullFloatVal(aCol, 0),
			"onlineCollected":     nullFloatVal(oCol, 0),
			"openingVaultCash":    nullFloatVal(openV, 0),
			"pettyExpenses":       nullFloatVal(petty, 0),
			"closingVaultCash":    nullFloatVal(closeV, 0),
			"bankDepositSlipNo":   nullStrVal(slip),
			"ownerApprovalStatus": firstNonEmpty(nullStrVal(appStat), "Pending Owner Review"),
			"ownerRemarks":        nullStrVal(rem),
			"approvedBy":          nullStrVal(appBy),
			"approvedAt":          nullStrVal(appAt),
			"notes":               nullStrVal(notes),
		})
	}
	return list
}

const reconSelectColsGo = `
	id, tenant_id, branch_id, wing_id, date, counter_cash, bank_meezan, bank_hbl, online_digital,
	total_billed, actual_collected, variance_amount, status, cashier_name, verified_by_auditor,
	submitted_by_role, principal_collected, accountant_collected, online_collected,
	opening_vault_cash, petty_expenses, closing_vault_cash, bank_deposit_slip_no,
	owner_approval_status, owner_remarks, approved_by, approved_at, notes
`

func handleSchoolReconciliationGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	rest := schoolNormItemIDGo(r.URL.Path, "/api/school/reconciliation")
	parts := strings.Split(rest, "/")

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

	// PUT /api/school/reconciliation/{id}/verify
	if len(parts) == 2 && parts[1] == "verify" && r.Method == http.MethodPut {
		if !isSchoolNormRoleAllowedGo(role, "principal") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner or Principal can verify daily closings.")
			return
		}
		itemID := parts[0]
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+reconSelectColsGo+` FROM local_school_reconciliation WHERE id = ? AND tenant_id = ? LIMIT 1`), itemID, tid)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		list := scanReconciliationRowsGo(rows, tid, maps)
		rows.Close()
		if len(list) == 0 {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Reconciliation closing not found")
			return
		}
		rec := list[0]
		if st, code, msg := assertSchoolRecordScope(scope, strValGo(rec["branchId"]), strValGo(rec["wingId"])); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		decision := strValOrGo(b["decision"], strValOrGo(b["ownerApprovalStatus"], "Approved by Owner"))
		remarks := strValGo(b["remarks"])
		if remarks == "" {
			remarks = strValGo(b["ownerRemarks"])
		}
		approvedBy := strValOrGo(r.Header.Get("X-User-Name"), firstNonEmpty(role, "Campus Owner"))
		approvedAt := time.Now().UTC().Format(time.RFC3339)

		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_reconciliation SET owner_approval_status = ?, owner_remarks = ?, approved_by = ?, approved_at = ?
			WHERE id = ? AND tenant_id = ?
		`), decision, remarks, approvedBy, approvedAt, itemID, tid)

		rec["ownerApprovalStatus"] = decision
		rec["ownerRemarks"] = remarks
		rec["approvedBy"] = approvedBy
		rec["approvedAt"] = approvedAt

		sev := "Authorized Override"
		if strings.Contains(strings.ToLower(decision), "flag") {
			sev = "Compliance Flag"
		}
		recordSchoolAudit(db, tid, strValGo(rec["branchId"]), strValGo(rec["wingId"]), approvedBy, firstNonEmpty(role, "owner"),
			"Daily Closing Verification: "+decision, "Financial", itemID,
			fmt.Sprintf("Closing %s (%s) marked %s", itemID, strValGo(rec["date"]), decision), remarks, sev)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "message": "Closing "+decision, "reconciliation": rec})
		return
	}

	switch r.Method {
	case http.MethodGet:
		iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
		if iso.IsStrictSelfStudentOrParent || iso.IsStrictTeacher {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to inspect daily fee reconciliation closings.")
			return
		}
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+reconSelectColsGo+` FROM local_school_reconciliation WHERE tenant_id = ?`+scSQL+` ORDER BY date DESC, created_at DESC LIMIT 200`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		list := scanReconciliationRowsGo(rows, tid, maps)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "reconciliations": list})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to submit daily reconciliation closings.")
			return
		}
		cash := floatValGo(b["counterCash"])
		meezan := floatValGo(b["bankMeezan"])
		hbl := floatValGo(b["bankHbl"])
		online := floatValGo(b["onlineDigital"])
		actual := cash + meezan + hbl + online
		if _, hasActual := b["actualCollected"]; hasActual && actual == 0 {
			actual = floatValGo(b["actualCollected"])
		}
		billed := floatValGo(b["totalBilled"])
		if _, hasBilled := b["totalBilled"]; !hasBilled {
			billed = actual
		}
		variance := actual - billed
		petty := math.Max(0, floatValGo(b["pettyExpenses"]))
		openVault := math.Max(0, floatValGo(b["openingVaultCash"]))
		closeVault := floatValGo(b["closingVaultCash"])
		if _, hasClose := b["closingVaultCash"]; !hasClose {
			closeVault = math.Max(0, openVault+cash-petty)
		}
		status := strValGo(b["status"])
		if status == "" {
			if math.Abs(variance) > 0.01 {
				status = "Variance Flagged"
			} else {
				status = "Balanced & Cleared"
			}
		}
		subRole := firstNonEmpty(role, "accountant")
		appStat := "Pending Owner Review"
		appBy := ""
		appAt := ""
		if subRole == "owner" || schoolOwnerRoles[subRole] {
			appStat = strValOrGo(b["ownerApprovalStatus"], "Approved by Owner")
			appBy = strValOrGo(r.Header.Get("X-User-Name"), "School Owner")
			appAt = time.Now().UTC().Format(time.RFC3339)
		}
		id := makeSchoolNormIDGo("REC", strValGo(b["id"]))
		dt := strValOrGo(b["date"], time.Now().UTC().Format("2006-01-02"))
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)
		accCol := floatValGo(b["accountantCollected"])
		if _, hasAcc := b["accountantCollected"]; !hasAcc {
			accCol = actual
		}

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_reconciliation (
				id, tenant_id, branch_id, wing_id, date, counter_cash, bank_meezan, bank_hbl, online_digital,
				total_billed, actual_collected, variance_amount, status, cashier_name, verified_by_auditor,
				submitted_by_role, principal_collected, accountant_collected, online_collected,
				opening_vault_cash, petty_expenses, closing_vault_cash, bank_deposit_slip_no,
				owner_approval_status, owner_remarks, approved_by, approved_at, notes
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`),
			id, tid, branchID, wingID, dt, cash, meezan, hbl, online, billed, actual, variance, status,
			strValOrGo(b["cashierName"], strValOrGo(r.Header.Get("X-User-Name"), "Accounts Desk")),
			strValGo(b["verifiedByAuditor"]), subRole, floatValGo(b["principalCollected"]), accCol,
			floatValGo(b["onlineCollected"]), openVault, petty, closeVault, strValGo(b["bankDepositSlipNo"]),
			appStat, strValGo(b["ownerRemarks"]), appBy, appAt, strValGo(b["notes"]),
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		recordSchoolAudit(db, tid, branchID, wingID, strValOrGo(r.Header.Get("X-User-Name"), subRole), subRole,
			"Daily EOD Closing Submitted", "Financial", id,
			fmt.Sprintf("Closing %s — Collected PKR %.0f, Cash PKR %.0f, Petty PKR %.0f", dt, actual, cash, petty), "", "Normal Audit")

		rows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+reconSelectColsGo+` FROM local_school_reconciliation WHERE id = ? AND tenant_id = ? LIMIT 1`), id, tid)
		var saved map[string]interface{}
		if rows != nil {
			list := scanReconciliationRowsGo(rows, tid, maps)
			rows.Close()
			if len(list) > 0 {
				saved = list[0]
			}
		}
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "reconciliation": saved})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolPettyVouchersGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/petty-vouchers")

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

	switch r.Method {
	case http.MethodGet:
		iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
		if iso.IsStrictSelfStudentOrParent || iso.IsStrictTeacher {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to inspect petty cash vouchers.")
			return
		}
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT id, tenant_id, branch_id, wing_id, voucher_no, date, category, description, amount, paid_to, recorded_by, collector_role, closing_id FROM local_school_petty_vouchers WHERE tenant_id = ?`+scSQL+` ORDER BY date DESC, created_at DESC LIMIT 300`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		vouchers := []map[string]interface{}{}
		for rows.Next() {
			var id, rtid, bid, wid, vno, dt, cat, desc, paidTo, recBy, cRole, cID sql.NullString
			var amt sql.NullFloat64
			if rows.Scan(&id, &rtid, &bid, &wid, &vno, &dt, &cat, &desc, &amt, &paidTo, &recBy, &cRole, &cID) == nil {
				branchID := firstNonEmpty(nullStrVal(bid), school.DefaultBranchID)
				wingID := firstNonEmpty(nullStrVal(wid), school.DefaultWingID)
				vouchers = append(vouchers, map[string]interface{}{
					"id": nullStrVal(id), "tenantId": firstNonEmpty(nullStrVal(rtid), tid),
					"branchId": branchID, "branchName": maps.branchName(branchID),
					"wingId": wingID, "wingName": maps.wingName(wingID),
					"voucherNo": nullStrVal(vno), "date": nullStrVal(dt),
					"category": nullStrVal(cat), "description": nullStrVal(desc),
					"amount": nullFloatVal(amt, 0), "paidTo": nullStrVal(paidTo),
					"recordedBy": nullStrVal(recBy), "collectorRole": firstNonEmpty(nullStrVal(cRole), "accountant"),
					"closingId": nullStrVal(cID),
				})
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "vouchers": vouchers})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to record petty cash vouchers.")
			return
		}
		desc := strValGo(b["description"])
		amt := floatValGo(b["amount"])
		if desc == "" || amt <= 0 {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Voucher description and positive amount are required.")
			return
		}
		id := makeSchoolNormIDGo("PV", strValGo(b["id"]))
		vno := strValOrGo(b["voucherNo"], "PV-"+strings.ToUpper(randomHexToken(3)))
		dt := strValOrGo(b["date"], time.Now().UTC().Format("2006-01-02"))
		cat := strValOrGo(b["category"], "Campus Maintenance")
		paidTo := strValGo(b["paidTo"])
		recBy := strValOrGo(b["recordedBy"], strValOrGo(r.Header.Get("X-User-Name"), "Accounts Desk"))
		cRole := firstNonEmpty(role, "accountant")
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_petty_vouchers (
				id, tenant_id, branch_id, wing_id, voucher_no, date, category, description, amount, paid_to, recorded_by, collector_role, closing_id
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`), id, tid, branchID, wingID, vno, dt, cat, desc, amt, paidTo, recBy, cRole, strValGo(b["closingId"]))
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		recordSchoolAudit(db, tid, branchID, wingID, recBy, cRole, "Petty Cash Voucher", "Financial", vno,
			fmt.Sprintf("%s: %s (PKR %.0f)", cat, desc, amt), "", "Normal Audit")
		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"voucher": map[string]interface{}{
				"id": id, "tenantId": tid, "branchId": branchID, "branchName": maps.branchName(branchID),
				"wingId": wingID, "wingName": maps.wingName(wingID), "voucherNo": vno, "date": dt,
				"category": cat, "description": desc, "amount": amt, "paidTo": paidTo, "recordedBy": recBy, "collectorRole": cRole,
			},
		})

	case http.MethodDelete:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to delete petty cash vouchers.")
			return
		}
		var exB, exW sql.NullString
		err := db.QueryRow(rebindSchoolNormSQLGo(`SELECT branch_id, wing_id FROM local_school_petty_vouchers WHERE id = ? AND tenant_id = ?`), itemID, tid).Scan(&exB, &exW)
		if err != nil {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Petty voucher not found")
			return
		}
		if st, code, msg := assertSchoolRecordScope(scope, nullStrVal(exB), nullStrVal(exW)); st != 0 {
			writePhase3Error(w, st, code, msg)
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_petty_vouchers WHERE id = ? AND tenant_id = ?`), itemID, tid)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func scanMasterInvoiceRowsGo(rows *sql.Rows, db *sql.DB, tid string) []map[string]interface{} {
	list := []map[string]interface{}{}
	for rows.Next() {
		var (
			id, rtid, bid, wid, invNo, title, itype, rName, rRole, due, st, pMethod, txRef, liJSON, notes sql.NullString
			amt, disc, tax, net                                                                             sql.NullFloat64
		)
		if rows.Scan(&id, &rtid, &bid, &wid, &invNo, &title, &itype, &rName, &rRole, &amt, &disc, &tax, &net, &due, &st, &pMethod, &txRef, &liJSON, &notes) != nil {
			continue
		}
		rowTid := firstNonEmpty(nullStrVal(rtid), tid)
		lineItems := []interface{}{}
		_ = json.Unmarshal([]byte(firstNonEmpty(nullStrVal(liJSON), "[]")), &lineItems)
		amount := nullFloatVal(amt, 0)
		discount := nullFloatVal(disc, 0)
		taxVal := nullFloatVal(tax, 0)
		netPay := nullFloatVal(net, amount-discount+taxVal)
		list = append(list, map[string]interface{}{
			"id": nullStrVal(id), "tenantId": rowTid,
			"branchId": firstNonEmpty(nullStrVal(bid), school.DefaultBranchID),
			"wingId":   firstNonEmpty(nullStrVal(wid), school.DefaultWingID),
			"invoiceNo": firstNonEmpty(nullStrVal(invNo), nullStrVal(id)),
			"title": nullStrVal(title), "type": firstNonEmpty(nullStrVal(itype), "Vendor"),
			"recipientName": vaultDecryptField(db, rowTid, nullStrVal(rName)),
			"recipientRole": firstNonEmpty(nullStrVal(rRole), "Vendor"),
			"amount": amount, "discount": discount, "tax": taxVal, "netPayable": netPay,
			"dueDate": nullStrVal(due), "status": firstNonEmpty(nullStrVal(st), "UNPAID"),
			"paymentMethod": nullStrVal(pMethod), "transactionRef": nullStrVal(txRef),
			"lineItems": lineItems, "notes": nullStrVal(notes),
		})
	}
	return list
}

const masterInvSelectColsGo = `
	id, tenant_id, branch_id, wing_id, invoice_no, title, type, recipient_name, recipient_role,
	amount, discount, tax, net_payable, due_date, status, payment_method, transaction_ref, line_items_json, notes
`

func handleSchoolMasterInvoicesGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/master-invoices")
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

	switch r.Method {
	case http.MethodGet:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant", "teacher", "staff") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to inspect master invoices.")
			return
		}
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+masterInvSelectColsGo+` FROM local_school_master_invoices WHERE tenant_id = ?`+scSQL+` ORDER BY created_at DESC LIMIT 300`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "invoices": scanMasterInvoiceRowsGo(rows, db, tid)})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to create master invoices.")
			return
		}
		title := strValGo(b["title"])
		if title == "" {
			writePhase3Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invoice title is required.")
			return
		}
		id := makeSchoolNormIDGo("INV", strValGo(b["id"]))
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)
		amt := floatValGo(b["amount"])
		disc := floatValGo(b["discount"])
		tax := floatValGo(b["tax"])
		net := amt - disc + tax
		liRaw := "[]"
		if li, ok := b["lineItems"]; ok && li != nil {
			if raw, e := json.Marshal(li); e == nil {
				liRaw = string(raw)
			}
		}
		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_master_invoices (
				id, tenant_id, branch_id, wing_id, invoice_no, title, type, recipient_name, recipient_role,
				amount, discount, tax, net_payable, due_date, status, payment_method, transaction_ref, line_items_json, notes, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
		`), id, tid, branchID, wingID, id, title, strValOrGo(b["type"], "Vendor"),
			vaultEncryptField(db, tid, strValOrGo(b["recipientName"], "Recipient")), strValOrGo(b["recipientRole"], "Vendor"),
			amt, disc, tax, net, strValGo(b["dueDate"]), strValOrGo(b["status"], "UNPAID"),
			strValGo(b["paymentMethod"]), strValGo(b["transactionRef"]), liRaw, strValGo(b["notes"]))
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		rows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+masterInvSelectColsGo+` FROM local_school_master_invoices WHERE tenant_id = ? AND id = ?`), tid, id)
		var saved map[string]interface{}
		if rows != nil {
			l := scanMasterInvoiceRowsGo(rows, db, tid)
			rows.Close()
			if len(l) > 0 {
				saved = l[0]
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "netPayable": net, "invoice": saved})

	case http.MethodPut:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to update master invoices.")
			return
		}
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+masterInvSelectColsGo+` FROM local_school_master_invoices WHERE tenant_id = ? AND id = ?`), tid, itemID)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		existingList := scanMasterInvoiceRowsGo(rows, db, tid)
		rows.Close()
		if len(existingList) == 0 {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Invoice not found.")
			return
		}
		ex := existingList[0]
		amt := floatValGo(ex["amount"])
		if _, ok := b["amount"]; ok {
			amt = floatValGo(b["amount"])
		}
		disc := floatValGo(ex["discount"])
		if _, ok := b["discount"]; ok {
			disc = floatValGo(b["discount"])
		}
		tax := floatValGo(ex["tax"])
		if _, ok := b["tax"]; ok {
			tax = floatValGo(b["tax"])
		}
		net := amt - disc + tax
		liRaw, _ := json.Marshal(ex["lineItems"])
		if li, ok := b["lineItems"]; ok && li != nil {
			if raw, e := json.Marshal(li); e == nil {
				liRaw = raw
			}
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_master_invoices SET
				status = COALESCE(NULLIF(?, ''), status),
				payment_method = COALESCE(NULLIF(?, ''), payment_method),
				transaction_ref = COALESCE(NULLIF(?, ''), transaction_ref),
				amount = ?, discount = ?, tax = ?, net_payable = ?,
				due_date = COALESCE(NULLIF(?, ''), due_date),
				notes = COALESCE(NULLIF(?, ''), notes),
				line_items_json = ?,
				is_synced = 0
			WHERE tenant_id = ? AND id = ?
		`), strValGo(b["status"]), strValGo(b["paymentMethod"]), strValGo(b["transactionRef"]),
			amt, disc, tax, net, strValGo(b["dueDate"]), strValGo(b["notes"]), string(liRaw), tid, itemID)

		uRows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+masterInvSelectColsGo+` FROM local_school_master_invoices WHERE tenant_id = ? AND id = ?`), tid, itemID)
		var updated map[string]interface{}
		if uRows != nil {
			l := scanMasterInvoiceRowsGo(uRows, db, tid)
			uRows.Close()
			if len(l) > 0 {
				updated = l[0]
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "invoice": updated})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_master_invoices WHERE tenant_id = ? AND id = ?`), tid, itemID)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

const bondSelectColsGo = `
	id, tenant_id, branch_id, wing_id, bond_no, student_id, roll_no, student_name, grade,
	guardian_name, guardian_phone, cnic_no, total_remaining_bakaya, down_payment, waiver_amount,
	installments_count, installments_json, status, notes
`

func scanPromissoryBondRowsGo(rows *sql.Rows, db *sql.DB, tid string) []map[string]interface{} {
	list := []map[string]interface{}{}
	for rows.Next() {
		var (
			id, rtid, bid, wid, bno, sid, roll, sname, grade, gname, gphone, cnic, instJSON, st, notes sql.NullString
			remBak, downPay, waiver                                                                     sql.NullFloat64
			instCnt                                                                                     sql.NullInt64
		)
		if rows.Scan(&id, &rtid, &bid, &wid, &bno, &sid, &roll, &sname, &grade, &gname, &gphone, &cnic, &remBak, &downPay, &waiver, &instCnt, &instJSON, &st, &notes) != nil {
			continue
		}
		rowTid := firstNonEmpty(nullStrVal(rtid), tid)
		inst := []interface{}{}
		_ = json.Unmarshal([]byte(firstNonEmpty(nullStrVal(instJSON), "[]")), &inst)
		list = append(list, map[string]interface{}{
			"id": nullStrVal(id), "tenantId": rowTid,
			"branchId": firstNonEmpty(nullStrVal(bid), school.DefaultBranchID),
			"wingId":   firstNonEmpty(nullStrVal(wid), school.DefaultWingID),
			"bondNo": firstNonEmpty(nullStrVal(bno), nullStrVal(id)),
			"studentId": nullStrVal(sid), "rollNo": nullStrVal(roll),
			"studentName": vaultDecryptField(db, rowTid, nullStrVal(sname)),
			"grade": nullStrVal(grade),
			"guardianName": vaultDecryptField(db, rowTid, nullStrVal(gname)),
			"guardianPhone": vaultDecryptField(db, rowTid, nullStrVal(gphone)),
			"cnicNo": vaultDecryptField(db, rowTid, nullStrVal(cnic)),
			"totalRemainingBakaya": nullFloatVal(remBak, 0),
			"downPayment": nullFloatVal(downPay, 0),
			"waiverAmount": nullFloatVal(waiver, 0),
			"installmentsCount": nullIntVal(instCnt, 1),
			"installments": inst,
			"status": firstNonEmpty(nullStrVal(st), "ACTIVE"),
			"notes": nullStrVal(notes),
		})
	}
	return list
}

func handleSchoolPromissoryBondsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	tid := resolveSchoolTenantID(r, "")
	itemID := schoolNormItemIDGo(r.URL.Path, "/api/school/promissory-bonds")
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

	switch r.Method {
	case http.MethodGet:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant", "teacher", "staff") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to inspect promissory bonds.")
			return
		}
		scSQL, scArgs := buildSchoolScopeSQL(scope)
		args := append([]interface{}{tid}, scArgs...)
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+bondSelectColsGo+` FROM local_school_promissory_bonds WHERE tenant_id = ?`+scSQL+` ORDER BY created_at DESC LIMIT 300`), args...)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		defer rows.Close()
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "bonds": scanPromissoryBondRowsGo(rows, db, tid)})

	case http.MethodPost:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to create promissory bonds.")
			return
		}
		id := makeSchoolNormIDGo("BND", strValGo(b["id"]))
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)
		instRaw := "[]"
		if inst, ok := b["installments"]; ok && inst != nil {
			if raw, e := json.Marshal(inst); e == nil {
				instRaw = string(raw)
			}
		}
		instCnt := int(floatValGo(b["installmentsCount"]))
		if instCnt <= 0 {
			instCnt = 1
		}
		_, err = db.Exec(rebindSchoolNormSQLGo(`
			INSERT INTO local_school_promissory_bonds (
				id, tenant_id, branch_id, wing_id, bond_no, student_id, roll_no, student_name, grade,
				guardian_name, guardian_phone, cnic_no, total_remaining_bakaya, down_payment, waiver_amount,
				installments_count, installments_json, status, notes, is_synced
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
		`),
			id, tid, branchID, wingID, id, strValGo(b["studentId"]), strValGo(b["rollNo"]),
			vaultEncryptField(db, tid, strValOrGo(b["studentName"], "Student")), strValGo(b["grade"]),
			vaultEncryptField(db, tid, strValGo(b["guardianName"])), vaultEncryptField(db, tid, strValGo(b["guardianPhone"])),
			vaultEncryptField(db, tid, strValGo(b["cnicNo"])), floatValGo(b["totalRemainingBakaya"]),
			floatValGo(b["downPayment"]), floatValGo(b["waiverAmount"]), instCnt, instRaw,
			strValOrGo(b["status"], "ACTIVE"), strValGo(b["notes"]),
		)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		rows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+bondSelectColsGo+` FROM local_school_promissory_bonds WHERE tenant_id = ? AND id = ?`), tid, id)
		var saved map[string]interface{}
		if rows != nil {
			l := scanPromissoryBondRowsGo(rows, db, tid)
			rows.Close()
			if len(l) > 0 {
				saved = l[0]
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "bond": saved})

	case http.MethodPut:
		if !isSchoolNormRoleAllowedGo(role, "principal", "accountant") {
			writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to update promissory bonds.")
			return
		}
		rows, err := db.Query(rebindSchoolNormSQLGo(`SELECT `+bondSelectColsGo+` FROM local_school_promissory_bonds WHERE tenant_id = ? AND id = ?`), tid, itemID)
		if err != nil {
			writePhase3Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
			return
		}
		exList := scanPromissoryBondRowsGo(rows, db, tid)
		rows.Close()
		if len(exList) == 0 {
			writePhase3Error(w, http.StatusNotFound, "NOT_FOUND", "Bond not found.")
			return
		}
		ex := exList[0]
		instRaw, _ := json.Marshal(ex["installments"])
		if inst, ok := b["installments"]; ok && inst != nil {
			if raw, e := json.Marshal(inst); e == nil {
				instRaw = raw
			}
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`
			UPDATE local_school_promissory_bonds SET
				status = COALESCE(NULLIF(?, ''), status),
				notes = COALESCE(NULLIF(?, ''), notes),
				installments_json = ?,
				is_synced = 0
			WHERE tenant_id = ? AND id = ?
		`), strValGo(b["status"]), strValGo(b["notes"]), string(instRaw), tid, itemID)

		uRows, _ := db.Query(rebindSchoolNormSQLGo(`SELECT `+bondSelectColsGo+` FROM local_school_promissory_bonds WHERE tenant_id = ? AND id = ?`), tid, itemID)
		var updated map[string]interface{}
		if uRows != nil {
			l := scanPromissoryBondRowsGo(uRows, db, tid)
			uRows.Close()
			if len(l) > 0 {
				updated = l[0]
			}
		}
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "bond": updated})

	case http.MethodDelete:
		if !requireSchoolOwnerRole(w, r) {
			return
		}
		_, _ = db.Exec(rebindSchoolNormSQLGo(`DELETE FROM local_school_promissory_bonds WHERE tenant_id = ? AND id = ?`), tid, itemID)
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deleted": true, "id": itemID})

	default:
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Unsupported HTTP method.")
	}
}

func handleSchoolFinanceMonitoringGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use GET.")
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
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable")
		return
	}
	defer db.Close()
	iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
	if iso.IsStrictTeacher || iso.IsStrictSelfStudentOrParent {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to view campus-wide finance monitoring.")
		return
	}
	maps := getSchoolBranchWingMaps(db, tid)
	scSQL, scArgs := buildSchoolScopeSQL(scope)
	args := append([]interface{}{tid}, scArgs...)

	fees := []map[string]interface{}{}
	if rows, qErr := db.Query(rebindSchoolNormSQLGo(`SELECT `+feeSelectColsGo+` FROM local_school_fees WHERE tenant_id = ?`+scSQL+` ORDER BY created_at DESC`), args...); qErr == nil {
		for rows.Next() {
			if obj, e := scanAndMapFeeRowGo(rows, db, tid, maps); e == nil {
				fees = append(fees, obj)
			}
		}
		rows.Close()
	}

	students := []map[string]interface{}{}
	if rows, qErr := db.Query(rebindSchoolNormSQLGo(`SELECT `+studentSelectColsGo+` FROM local_school_students WHERE tenant_id = ?`+scSQL), args...); qErr == nil {
		for rows.Next() {
			if obj, e := scanAndMapStudentRowGo(rows, db, tid, maps); e == nil {
				students = append(students, obj)
			}
		}
		rows.Close()
	}

	reconciliations := []map[string]interface{}{}
	if rows, qErr := db.Query(rebindSchoolNormSQLGo(`SELECT `+reconSelectColsGo+` FROM local_school_reconciliation WHERE tenant_id = ?`+scSQL+` ORDER BY date DESC, created_at DESC LIMIT 100`), args...); qErr == nil {
		reconciliations = scanReconciliationRowsGo(rows, tid, maps)
		rows.Close()
	}

	pettyVouchers := []map[string]interface{}{}
	var pettyTotal float64
	if rows, qErr := db.Query(rebindSchoolNormSQLGo(`SELECT id, voucher_no, date, category, description, amount FROM local_school_petty_vouchers WHERE tenant_id = ?`+scSQL+` ORDER BY date DESC LIMIT 200`), args...); qErr == nil {
		for rows.Next() {
			var id, vno, dt, cat, desc sql.NullString
			var amt sql.NullFloat64
			if rows.Scan(&id, &vno, &dt, &cat, &desc, &amt) == nil {
				val := nullFloatVal(amt, 0)
				pettyTotal += val
				pettyVouchers = append(pettyVouchers, map[string]interface{}{
					"id": nullStrVal(id), "voucherNo": nullStrVal(vno), "date": nullStrVal(dt),
					"category": nullStrVal(cat), "description": nullStrVal(desc), "amount": val,
				})
			}
		}
		rows.Close()
	}

	var staffPayrollOutflow float64
	if rows, qErr := db.Query(rebindSchoolNormSQLGo(`SELECT salary_status, basic_salary FROM local_school_teachers WHERE tenant_id = ?`+scSQL), args...); qErr == nil {
		for rows.Next() {
			var st sql.NullString
			var bs sql.NullFloat64
			if rows.Scan(&st, &bs) == nil && strings.EqualFold(nullStrVal(st), "paid") {
				staffPayrollOutflow += nullFloatVal(bs, 0)
			}
		}
		rows.Close()
	}

	var accCol, priCol, ownCol float64
	var accCnt, priCnt, ownCnt int
	var cashIn, meezanIn, hblIn, digitalIn float64

	type dayAgg struct {
		Date, Label                               string
		AccRev, PriRev, OnlineRev, TotRev, Petty  float64
		ReceiptsCount                             int
	}
	dayMap := map[string]*dayAgg{}
	ensureDay := func(dk string) *dayAgg {
		if d, ok := dayMap[dk]; ok {
			return d
		}
		lbl := dk
		if len(dk) >= 10 {
			lbl = dk[5:10]
		}
		d := &dayAgg{Date: dk, Label: lbl}
		dayMap[dk] = d
		return d
	}

	for _, f := range fees {
		st := strings.ToUpper(strValGo(f["status"]))
		if st != "PAID" && st != "PARTIAL" {
			continue
		}
		amt := floatValGo(f["paidAmount"])
		if st != "PARTIAL" && amt == 0 {
			amt = floatValGo(f["total"])
		}
		cRole := strings.ToLower(strValGo(f["collectorRole"]))
		cBy := strings.ToLower(strValGo(f["collectedBy"]))
		dk := strValGo(f["paidDate"])
		if len(dk) >= 10 {
			dk = dk[:10]
		} else {
			dk = time.Now().UTC().Format("2006-01-02")
		}
		day := ensureDay(dk)
		day.ReceiptsCount++
		day.TotRev += amt

		if cRole == "accountant" || strings.Contains(cBy, "accountant") || strings.Contains(cBy, "fee clerk") {
			accCol += amt
			accCnt++
			day.AccRev += amt
		} else if cRole == "principal" || strings.Contains(cBy, "principal") {
			priCol += amt
			priCnt++
			day.PriRev += amt
		} else {
			ownCol += amt
			ownCnt++
			day.OnlineRev += amt
		}

		mode := strings.ToLower(strValGo(f["paymentMode"]))
		switch {
		case strings.Contains(mode, "meezan"):
			meezanIn += amt
		case strings.Contains(mode, "hbl"):
			hblIn += amt
		case strings.Contains(mode, "jazz") || strings.Contains(mode, "easy") || strings.Contains(mode, "kuick") ||
			strings.Contains(mode, "1bill") || strings.Contains(mode, "1link") || strings.Contains(mode, "raast") ||
			strings.Contains(mode, "sadapay") || strings.Contains(mode, "nayapay") || strings.Contains(mode, "online") ||
			strings.Contains(mode, "gateway"):
			digitalIn += amt
		default:
			cashIn += amt
		}
	}

	var closingPetty, openingVault float64
	var pendingRevCnt, flaggedCnt, approvedCnt int
	var latestClosing interface{}
	if len(reconciliations) > 0 {
		latestClosing = reconciliations[0]
		openingVault = floatValGo(reconciliations[0]["openingVaultCash"])
	}
	for _, r := range reconciliations {
		closingPetty += floatValGo(r["pettyExpenses"])
		appSt := strValGo(r["ownerApprovalStatus"])
		if appSt == "Pending Owner Review" {
			pendingRevCnt++
		} else if appSt == "Flagged by Owner" {
			flaggedCnt++
		} else {
			approvedCnt++
		}
		dk := strValGo(r["date"])
		if len(dk) >= 10 {
			d := ensureDay(dk[:10])
			d.Petty = math.Max(d.Petty, floatValGo(r["pettyExpenses"]))
		}
	}

	pettyOutflow := math.Max(pettyTotal, closingPetty)
	grossRev := accCol + priCol + ownCol
	netCash := openingVault + grossRev - pettyOutflow

	type gradeDue struct {
		Grade         string  `json:"grade"`
		DueAmount     float64 `json:"dueAmount"`
		StudentsCount int     `json:"studentsCount"`
	}
	gradeDues := map[string]*gradeDue{}
	var totalDueBakaya float64
	var defaulterCnt int
	for _, st := range students {
		due := floatValGo(st["dueBakaya"])
		fst := strings.ToUpper(strValGo(st["feeStatus"]))
		if due > 0 || fst == "PENDING" || fst == "OVERDUE" || fst == "PARTIAL" {
			eff := due
			if eff <= 0 {
				eff = floatValGo(st["feeAmount"])
			}
			if eff > 0 {
				defaulterCnt++
				totalDueBakaya += eff
				gr := strValOrGo(st["grade"], "Campus")
				gd, ok := gradeDues[gr]
				if !ok {
					gd = &gradeDue{Grade: gr}
					gradeDues[gr] = gd
				}
				gd.DueAmount += eff
				gd.StudentsCount++
			}
		}
	}
	byGradeList := make([]gradeDue, 0, len(gradeDues))
	for _, g := range gradeDues {
		byGradeList = append(byGradeList, *g)
	}
	sort.Slice(byGradeList, func(i, j int) bool { return byGradeList[i].DueAmount > byGradeList[j].DueAmount })

	var pendingChallans, overdueChallans int
	for _, f := range fees {
		st := strings.ToUpper(strValGo(f["status"]))
		if st == "PENDING" || st == "PARTIAL" {
			pendingChallans++
		} else if st == "OVERDUE" {
			overdueChallans++
		}
	}
	totalExp := grossRev + totalDueBakaya
	recoveryPct := 100.0
	if totalExp > 0 {
		recoveryPct = math.Round((grossRev / totalExp) * 100)
	}

	var pgPendingCnt, pgVerifiedCnt int
	var pgPendingAmt, pgVerifiedAmt float64
	if rows, qErr := db.Query(rebindSchoolNormSQLGo(`SELECT status, total_amount FROM local_school_payment_transactions WHERE tenant_id = ?`+scSQL), args...); qErr == nil {
		for rows.Next() {
			var st sql.NullString
			var ta sql.NullFloat64
			if rows.Scan(&st, &ta) == nil {
				up := strings.ToUpper(nullStrVal(st))
				val := nullFloatVal(ta, 0)
				if up == "PENDING_VERIFICATION" {
					pgPendingCnt++
					pgPendingAmt += val
				} else if up == "VERIFIED" || up == "SETTLED" {
					pgVerifiedCnt++
					pgVerifiedAmt += val
				}
			}
		}
		rows.Close()
	}

	dayList := make([]map[string]interface{}, 0, len(dayMap))
	dayKeys := make([]string, 0, len(dayMap))
	for k := range dayMap {
		dayKeys = append(dayKeys, k)
	}
	sort.Strings(dayKeys)
	if len(dayKeys) > 30 {
		dayKeys = dayKeys[len(dayKeys)-30:]
	}
	for _, k := range dayKeys {
		d := dayMap[k]
		dayList = append(dayList, map[string]interface{}{
			"date": d.Date, "label": d.Label,
			"accountantRevenue": d.AccRev, "principalRevenue": d.PriRev, "onlineRevenue": d.OnlineRev,
			"totalRevenue": d.TotRev, "pettyOutflow": d.Petty, "netCashFlow": d.TotRev - d.Petty,
			"receiptsCount": d.ReceiptsCount,
		})
	}

	bFilter := firstNonEmpty(scope.BranchFilter, "ALL")
	wFilter := firstNonEmpty(scope.WingFilter, "ALL")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok": true, "tenantId": tid, "branchId": bFilter, "branchName": maps.branchName(bFilter),
		"wingId": wFilter, "wingName": maps.wingName(wFilter),
		"summary": map[string]interface{}{
			"cashFlow": map[string]interface{}{
				"openingVaultCash": openingVault, "cashInflow": cashIn, "bankMeezanInflow": meezanIn,
				"bankHblInflow": hblIn, "digitalInflow": digitalIn, "grossRevenue": grossRev,
				"pettyExpensesOutflow": pettyOutflow, "staffPayrollOutflow": staffPayrollOutflow, "netCashPosition": netCash,
			},
			"collectorBreakdown": map[string]interface{}{
				"accountantCollected": accCol, "accountantReceiptsCount": accCnt,
				"principalCollected": priCol, "principalReceiptsCount": priCnt,
				"ownerOnlineCollected": ownCol, "ownerReceiptsCount": ownCnt,
			},
			"channelMix": map[string]interface{}{"cash": cashIn, "meezan": meezanIn, "hbl": hblIn, "digital": digitalIn},
			"pendingDues": map[string]interface{}{
				"totalDueBakaya": totalDueBakaya, "defaulterStudentsCount": defaulterCnt,
				"pendingChallansCount": pendingChallans, "overdueChallansCount": overdueChallans,
				"recoveryRatePct": recoveryPct, "byGrade": byGradeList,
			},
			"dailyRevenueSeries": dayList,
			"closingsSummary": map[string]interface{}{
				"totalClosings": len(reconciliations), "pendingOwnerReviewCount": pendingRevCnt,
				"flaggedCount": flaggedCnt, "approvedCount": approvedCnt, "latestClosing": latestClosing,
			},
			"paymentGateways": map[string]interface{}{
				"pendingVerificationCount": pgPendingCnt, "pendingVerificationAmount": pgPendingAmt,
				"verifiedGatewayCount": pgVerifiedCnt, "verifiedGatewayAmount": pgVerifiedAmt,
			},
			"pettyVouchers": pettyVouchers,
		},
	})
}

func handleSchoolInfraStatusGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if role != "" && !schoolOwnerRoles[role] && role != "principal" && role != "teacher" {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to inspect campus infrastructure status.")
		return
	}
	livekitURL := strings.TrimSpace(os.Getenv("LIVEKIT_URL"))
	livekitKey := strings.TrimSpace(os.Getenv("LIVEKIT_API_KEY"))
	livekitSecret := strings.TrimSpace(os.Getenv("LIVEKIT_API_SECRET"))
	livekitConfigured := livekitURL != "" && livekitKey != "" && livekitSecret != ""
	turnURL := strings.TrimSpace(os.Getenv("TURN_URLS"))
	if turnURL == "" {
		turnURL = strings.TrimSpace(os.Getenv("NEXT_PUBLIC_TURN_URL"))
	}
	smtpHost := strings.TrimSpace(os.Getenv("SMTP_HOST"))
	smtpUser := strings.TrimSpace(os.Getenv("SMTP_USER"))
	smtpConfigured := smtpHost != "" && smtpUser != ""
	webhookSecretConfigured := strings.TrimSpace(os.Getenv("PAYMENT_WEBHOOK_HMAC_SECRET")) != ""
	isPG := isPostgresDriverConfigured()
	sqlitePath := getenvDefault("SOFTCODE_SQLITE_DB", "./softcode_local.sqlite")

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok": true,
		"infra": map[string]interface{}{
			"livekit": map[string]interface{}{
				"configured": livekitConfigured,
				"url":        livekitURL,
				"mode":       map[bool]string{true: "sfu_livekit", false: "mesh_webrtc_fallback"}[livekitConfigured],
			},
			"turn": map[string]interface{}{
				"configured": turnURL != "",
				"hasStaticCreds": strings.TrimSpace(os.Getenv("TURN_USERNAME")) != "" || strings.TrimSpace(os.Getenv("TURN_SECRET")) != "",
			},
			"smtp": map[string]interface{}{
				"configured": smtpConfigured,
				"host":       smtpHost,
				"from":       firstNonEmpty(strings.TrimSpace(os.Getenv("SMTP_FROM")), smtpUser),
			},
			"paymentWebhook": map[string]interface{}{
				"hmacSecretConfigured": webhookSecretConfigured,
			},
			"database": map[string]interface{}{
				"engine":     map[bool]string{true: "postgresql", false: "sqlite"}[isPG],
				"sqlitePath": sqlitePath,
				"pgReady":    isPG,
			},
			"localVaultDir": getenvDefault("SCS_RECORDING_VAULT_DIR", "./data/live-recordings"),
		},
	})
}
