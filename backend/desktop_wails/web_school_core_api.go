package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

func registerSchoolCoreHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/branches", handleSchoolBranchesGo)
	mux.HandleFunc("/api/school/wings", handleSchoolWingsGo)
	mux.HandleFunc("/api/school/students", handleSchoolStudentsGo)
	mux.HandleFunc("/api/school/students/", handleSchoolStudentsGo)
	mux.HandleFunc("/api/school/admissions", handleSchoolAdmissionsGo)
	mux.HandleFunc("/api/school/admissions/", handleSchoolAdmissionsGo)
	mux.HandleFunc("/api/school/fees", handleSchoolFeesGo)
	mux.HandleFunc("/api/school/fees/", handleSchoolFeesGo)
	mux.HandleFunc("/api/school/fees/bulk-generate", handleSchoolFeesBulkGenerateGo)
	mux.HandleFunc("/api/school/fees/collect", handleSchoolFeesCollectGo)
	mux.HandleFunc("/api/school/reconciliation", handleSchoolReconciliationGo)
	mux.HandleFunc("/api/school/petty-vouchers", handleSchoolPettyVouchersGo)
	mux.HandleFunc("/api/school/master-invoices", handleSchoolMasterInvoicesGo)
	mux.HandleFunc("/api/school/master-invoices/", handleSchoolMasterInvoicesGo)
	mux.HandleFunc("/api/school/promissory-bonds", handleSchoolPromissoryBondsGo)
	mux.HandleFunc("/api/school/promissory-bonds/", handleSchoolPromissoryBondsGo)
	mux.HandleFunc("/api/school/teachers", handleSchoolTeachersGo)
	mux.HandleFunc("/api/school/teachers/", handleSchoolTeachersGo)
	mux.HandleFunc("/api/school/staff", handleSchoolStaffGo)
	mux.HandleFunc("/api/school/staff/", handleSchoolStaffGo)
	mux.HandleFunc("/api/school/principals", handleSchoolPrincipalsGo)
	mux.HandleFunc("/api/school/principals/", handleSchoolPrincipalsGo)
	mux.HandleFunc("/api/school/attendance", handleSchoolAttendanceGo)
	mux.HandleFunc("/api/school/attendance/hardware-punch", handleSchoolAttendanceHardwarePunchGo)
}

func handleSchoolBranchesGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, _ := openSchoolDBWithScopeGo(ctx, tid)
	if db != nil {
		defer db.Close()
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":       true,
		"tenantId": tid,
		"branches": school.DefaultBranches(),
	})
}

func handleSchoolWingsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":       true,
		"tenantId": tid,
		"wings":    school.DefaultWings(),
	})
}

func handleSchoolStudentsGo(w http.ResponseWriter, r *http.Request) {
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

	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	db, err := openSchoolDBWithScopeGo(ctx, tid)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable.")
		return
	}
	defer db.Close()

	if r.Method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		stuID := strValOrGo(b["id"], fmt.Sprintf("STU-%d", time.Now().UnixMilli()))
		fullName := strValOrGo(b["fullName"], strValGo(b["name"]))
		rollNo := strValOrGo(b["rollNo"], "ROLL-01")
		grade := strValOrGo(b["grade"], "Grade 10")
		branchID := strValOrGo(scope.WriteBranchID, school.DefaultBranchID)
		wingID := strValOrGo(scope.WriteWingID, school.DefaultWingID)

		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_students (id, tenant_id, branch_id, wing_id, roll_no, name, grade, status, fee_status, fee_amount, due_bakaya, attendance_rate, gender, is_synced) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 'PENDING', 18000, 0, '96%', 'Male', 0)`),
			stuID, tid, branchID, wingID, rollNo, vaultEncryptField(db, tid, fullName), grade)

		writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"student": map[string]interface{}{
				"id":       stuID,
				"tenantId": tid,
				"branchId": branchID,
				"wingId":   wingID,
				"rollNo":   rollNo,
				"fullName": fullName,
				"name":     fullName,
				"grade":    grade,
			},
		})
		return
	}

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":       true,
		"tenantId": tid,
		"students": []interface{}{},
	})
}

func handleSchoolAdmissionsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "admissions": []interface{}{}})
}

func handleSchoolFeesGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "fees": []interface{}{}})
}

func handleSchoolFeesBulkGenerateGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "count": 0})
}

func handleSchoolFeesCollectGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true})
}

func handleSchoolReconciliationGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "reconciliations": []interface{}{}})
}

func handleSchoolPettyVouchersGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "vouchers": []interface{}{}})
}

func handleSchoolMasterInvoicesGo(w http.ResponseWriter, r *http.Request) {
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

	if r.Method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		id := strValOrGo(b["id"], fmt.Sprintf("INV-%d", time.Now().UnixMilli()))
		title := strValOrGo(b["title"], "Invoice")
		recName := strValOrGo(b["recipientName"], "Recipient")
		amount := floatValGo(b["amount"])
		discount := floatValGo(b["discount"])
		tax := floatValGo(b["tax"])
		netPayable := amount - discount + tax

		lineItemsBytes, _ := json.Marshal(b["lineItems"])
		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_master_invoices (id, tenant_id, branch_id, wing_id, invoice_no, title, type, recipient_name, recipient_role, amount, discount, tax, net_payable, due_date, status, payment_method, transaction_ref, line_items_json, notes, is_synced) VALUES (?, ?, 'BR-LHR-01', 'WNG-LHR-SR', ?, ?, 'Vendor', ?, 'Vendor', ?, ?, ?, ?, ?, 'UNPAID', '', '', ?, '', 0)`),
			id, tid, id, title, vaultEncryptField(db, tid, recName), amount, discount, tax, netPayable, strValGo(b["dueDate"]), string(lineItemsBytes))

		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok":         true,
			"id":         id,
			"netPayable": netPayable,
			"invoice": map[string]interface{}{
				"id":            id,
				"tenantId":      tid,
				"title":         title,
				"recipientName": recName,
				"amount":        amount,
				"discount":      discount,
				"netPayable":    netPayable,
			},
		})
		return
	}

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "invoices": []interface{}{}})
}

func handleSchoolPromissoryBondsGo(w http.ResponseWriter, r *http.Request) {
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

	if r.Method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		id := strValOrGo(b["id"], fmt.Sprintf("BND-%d", time.Now().UnixMilli()))
		stuName := strValOrGo(b["studentName"], "Student")
		rem := floatValGo(b["totalRemainingBakaya"])
		down := floatValGo(b["downPayment"])
		cnt := int(floatValGo(b["installmentsCount"]))

		instBytes, _ := json.Marshal(b["installments"])
		_, _ = db.Exec(rebindSchoolNormSQLGo(`INSERT INTO local_school_promissory_bonds (id, tenant_id, branch_id, wing_id, bond_no, student_id, roll_no, student_name, grade, guardian_name, guardian_phone, cnic_no, total_remaining_bakaya, down_payment, waiver_amount, installments_count, installments_json, status, notes, is_synced) VALUES (?, ?, 'BR-LHR-01', 'WNG-LHR-SR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'ACTIVE', '', 0)`),
			id, tid, id, strValGo(b["studentId"]), strValGo(b["rollNo"]), vaultEncryptField(db, tid, stuName), strValGo(b["grade"]),
			vaultEncryptField(db, tid, strValGo(b["guardianName"])), vaultEncryptField(db, tid, strValGo(b["guardianPhone"])), vaultEncryptField(db, tid, strValGo(b["cnicNo"])),
			rem, down, cnt, string(instBytes))

		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok": true,
			"id": id,
			"bond": map[string]interface{}{
				"id":                   id,
				"tenantId":             tid,
				"studentName":          stuName,
				"totalRemainingBakaya": rem,
				"installmentsCount":    cnt,
			},
		})
		return
	}

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "bonds": []interface{}{}})
}

func handleSchoolTeachersGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "teachers": []interface{}{}})
}

func handleSchoolStaffGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "staff": []interface{}{}})
}

func handleSchoolPrincipalsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "principals": []interface{}{}})
}

func handleSchoolAttendanceGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	tid := resolveSchoolTenantID(r, "")
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tenantId": tid, "attendance": []interface{}{}})
}

func handleSchoolAttendanceHardwarePunchGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{"ok": true, "punchStatus": "ACCEPTED"})
}
