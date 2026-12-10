package main

import (
	"net/http"
	"strings"
	"testing"
)

func TestSchoolCoreBranchesWingsStudentsAdmissionsParity(t *testing.T) {
	mux := setupPhase3TestServer(t)
	ownerHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-core-01",
		"X-User-Role": "owner",
		"X-User-Name": "Campus Owner",
	}

	// 1. Branches CRUD & last-branch protection
	recBrList, brListBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/branches", nil, ownerHdrs)
	if recBrList.Code != http.StatusOK || brListBody["ok"] != true {
		t.Fatalf("expected 200 branches list, got %d body=%v", recBrList.Code, brListBody)
	}
	branches, _ := brListBody["branches"].([]interface{})
	if len(branches) == 0 {
		t.Fatalf("expected seeded default branch, got 0")
	}

	recBrPost, brPostBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/branches", map[string]interface{}{
		"id":   "BR-ISB-TEST-04",
		"code": "ISB-04",
		"name": "Islamabad F-8 Campus",
		"city": "Islamabad",
	}, ownerHdrs)
	if recBrPost.Code != http.StatusCreated || brPostBody["ok"] != true {
		t.Fatalf("expected 201 creating branch, got %d body=%v", recBrPost.Code, brPostBody)
	}

	recBrPut, brPutBody := doPhase3JSON(t, mux, http.MethodPut, "/api/school/branches/BR-ISB-TEST-04", map[string]interface{}{
		"principalName": "Dr. Tariq Mahmood",
	}, ownerHdrs)
	if recBrPut.Code != http.StatusOK || brPutBody["ok"] != true {
		t.Fatalf("expected 200 updating branch, got %d body=%v", recBrPut.Code, brPutBody)
	}

	// 2. Wings CRUD against created branch
	recWgPost, wgPostBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/wings", map[string]interface{}{
		"id":         "WNG-ISB-JR-TEST",
		"branchId":   "BR-ISB-TEST-04",
		"code":       "ISB-JR",
		"name":       "Junior Section",
		"type":       "Junior",
		"gradeRange": "Grade 1 - Grade 5",
	}, ownerHdrs)
	if recWgPost.Code != http.StatusCreated || wgPostBody["ok"] != true {
		t.Fatalf("expected 201 creating wing, got %d body=%v", recWgPost.Code, wgPostBody)
	}
	recWgDel, _ := doPhase3JSON(t, mux, http.MethodDelete, "/api/school/wings/WNG-ISB-JR-TEST", nil, ownerHdrs)
	if recWgDel.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting wing, got %d", recWgDel.Code)
	}
	recBrDel, _ := doPhase3JSON(t, mux, http.MethodDelete, "/api/school/branches/BR-ISB-TEST-04", nil, ownerHdrs)
	if recBrDel.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting secondary branch, got %d", recBrDel.Code)
	}

	// 3. Students CRUD + CryptoVault round-trip + Promote + SLC
	recStuPost, stuPostBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/students", map[string]interface{}{
		"id":           "STD-CORE-1",
		"fullName":     "Zainab Raza",
		"grade":        "Grade 8",
		"rollNo":       "08-104",
		"guardianName": "Salman Raza",
		"phone":        "03011234567",
		"feeAmount":    18000,
		"dueBakaya":    18000,
	}, ownerHdrs)
	if recStuPost.Code != http.StatusCreated || stuPostBody["ok"] != true {
		t.Fatalf("expected 201 creating student, got %d body=%v", recStuPost.Code, stuPostBody)
	}
	createdStu, _ := stuPostBody["student"].(map[string]interface{})
	if createdStu["fullName"] != "Zainab Raza" || createdStu["dueBakaya"] != float64(18000) {
		t.Fatalf("expected decrypted fullName Zainab Raza and dueBakaya 18000, got %v", createdStu)
	}

	recStuSearch, stuSearchBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/students?search=zainab", nil, ownerHdrs)
	if recStuSearch.Code != http.StatusOK {
		t.Fatalf("expected 200 searching students, got %d", recStuSearch.Code)
	}
	stuList, _ := stuSearchBody["students"].([]interface{})
	if len(stuList) != 1 {
		t.Fatalf("expected 1 student matching zainab, got %d", len(stuList))
	}

	recProm, promBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/students/promote", map[string]interface{}{
		"studentIds": []string{"STD-CORE-1"},
		"toGrade":    "Grade 9",
	}, ownerHdrs)
	if recProm.Code != http.StatusOK || promBody["count"] != float64(1) {
		t.Fatalf("expected 1 promoted student, got %d body=%v", recProm.Code, promBody)
	}

	recSLC, slcBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/students/slc", map[string]interface{}{
		"studentId": "STD-CORE-1",
		"reason":    "Graduated",
	}, ownerHdrs)
	if recSLC.Code != http.StatusOK {
		t.Fatalf("expected 200 issuing SLC, got %d body=%v", recSLC.Code, slcBody)
	}
	slcStu, _ := slcBody["student"].(map[string]interface{})
	if slcStu["status"] != "ALUMNI / SLC ISSUED" || !strings.HasPrefix(strValGo(slcStu["slcSerial"]), "SLC-") {
		t.Fatalf("expected SLC serial and ALUMNI status, got %v", slcStu)
	}

	// 4. Admissions CRUD + Approve enrollment
	recAdm, admBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/admissions", map[string]interface{}{
		"id":                   "ADM-CORE-1",
		"applicant":            "Hamza Khalid",
		"appliedFor":           "Grade 6",
		"fatherName":           "Khalid Mehmood",
		"phone":                "03219876543",
		"tuitionFee":           20000,
		"discount":             2500,
		"initialPaymentStatus": "Pending",
	}, ownerHdrs)
	if recAdm.Code != http.StatusCreated || admBody["ok"] != true {
		t.Fatalf("expected 201 creating admission, got %d body=%v", recAdm.Code, admBody)
	}

	recApp, appBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/admissions/ADM-CORE-1/approve", map[string]interface{}{
		"remarks": "Cleared Admission Test",
	}, ownerHdrs)
	if recApp.Code != http.StatusOK || appBody["ok"] != true {
		t.Fatalf("expected 200 approving admission, got %d body=%v", recApp.Code, appBody)
	}
	enrolled, _ := appBody["student"].(map[string]interface{})
	if enrolled["fullName"] != "Hamza Khalid" || enrolled["feeAmount"] != float64(17500) {
		t.Fatalf("expected enrolled student Hamza Khalid with feeAmount 17500, got %v", enrolled)
	}
}

func TestSchoolFinanceOpsFullParity(t *testing.T) {
	mux := setupPhase3TestServer(t)
	ownerHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-fin-01",
		"X-User-Role": "owner",
		"X-User-Name": "School Owner",
	}
	acctHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-fin-01",
		"X-User-Role": "accountant",
		"X-User-Name": "Fee Clerk Usman",
	}
	teacherHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-fin-01",
		"X-User-Role": "teacher",
	}

	// Seed student for bulk challan + partial fee collection
	_, _ = doPhase3JSON(t, mux, http.MethodPost, "/api/school/students", map[string]interface{}{
		"id":        "STD-FIN-1",
		"fullName":  "Bilal Ahmed",
		"grade":     "Grade 7",
		"rollNo":    "07-011",
		"feeAmount": 15000,
		"dueBakaya": 15000,
	}, ownerHdrs)

	// Teacher must be blocked from student financial ledger (403)
	recTchForbid, _ := doPhase3JSON(t, mux, http.MethodGet, "/api/school/fees", nil, teacherHdrs)
	if recTchForbid.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for teacher accessing fees, got %d", recTchForbid.Code)
	}

	// Bulk generate monthly challans
	recBulk, bulkBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/fees/bulk-generate", map[string]interface{}{
		"month":  "April 2026",
		"labFee": 1000,
	}, acctHdrs)
	if recBulk.Code != http.StatusOK || bulkBody["count"] != float64(1) {
		t.Fatalf("expected 1 bulk generated challan, got %d body=%v", recBulk.Code, bulkBody)
	}
	genList, _ := bulkBody["generated"].([]interface{})
	firstFee, _ := genList[0].(map[string]interface{})
	feeID := strValGo(firstFee["id"])
	if firstFee["total"] != float64(16000) {
		t.Fatalf("expected bulk challan total 16000, got %v", firstFee["total"])
	}

	// Partial fee collection updates challan status to PARTIAL & reduces student due_bakaya
	recCol, colBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/fees/collect", map[string]interface{}{
		"id":          feeID,
		"amount":      10000,
		"paymentMode": "Bank Meezan",
		"paidDate":    "2026-04-05",
	}, acctHdrs)
	if recCol.Code != http.StatusOK {
		t.Fatalf("expected 200 collecting partial fee, got %d body=%v", recCol.Code, colBody)
	}
	colFee, _ := colBody["fee"].(map[string]interface{})
	if colFee["status"] != "PARTIAL" || colFee["paidAmount"] != float64(10000) {
		t.Fatalf("expected PARTIAL challan with paidAmount 10000, got %v", colFee)
	}

	// Walk-in instant payment receipt (without challan id)
	recWalkIn, walkInBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/fees/collect", map[string]interface{}{
		"studentName": "Walk-In Parent",
		"amount":      2500,
		"paymentMode": "JazzCash Online",
		"paidDate":    "2026-04-05",
	}, acctHdrs)
	if recWalkIn.Code != http.StatusCreated || walkInBody["ok"] != true {
		t.Fatalf("expected 201 walk-in fee receipt, got %d body=%v", recWalkIn.Code, walkInBody)
	}

	// Daily Reconciliation (Accountant submits -> Owner verifies)
	recRecon, reconBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/reconciliation", map[string]interface{}{
		"id":               "REC-FIN-1",
		"date":             "2026-04-05",
		"counterCash":      5000,
		"bankMeezan":       10000,
		"onlineDigital":    2500,
		"totalBilled":      17500,
		"openingVaultCash": 2000,
		"pettyExpenses":    1200,
	}, acctHdrs)
	if recRecon.Code != http.StatusCreated {
		t.Fatalf("expected 201 reconciliation, got %d body=%v", recRecon.Code, reconBody)
	}
	savedRecon, _ := reconBody["reconciliation"].(map[string]interface{})
	if savedRecon["ownerApprovalStatus"] != "Pending Owner Review" || savedRecon["closingVaultCash"] != float64(5800) {
		t.Fatalf("expected Pending Owner Review and closingVaultCash 5800, got %v", savedRecon)
	}

	recVerify, verifyBody := doPhase3JSON(t, mux, http.MethodPut, "/api/school/reconciliation/REC-FIN-1/verify", map[string]interface{}{
		"decision": "Approved by Owner",
		"remarks":  "Vault counted and verified",
	}, ownerHdrs)
	if recVerify.Code != http.StatusOK {
		t.Fatalf("expected 200 verifying reconciliation, got %d body=%v", recVerify.Code, verifyBody)
	}
	verRecon, _ := verifyBody["reconciliation"].(map[string]interface{})
	if verRecon["ownerApprovalStatus"] != "Approved by Owner" {
		t.Fatalf("expected Approved by Owner, got %v", verRecon["ownerApprovalStatus"])
	}

	// Petty Vouchers CRUD
	recPV, pvBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/petty-vouchers", map[string]interface{}{
		"id":          "PV-FIN-1",
		"description": "Generator Diesel",
		"amount":      1200,
		"category":    "Utilities",
	}, acctHdrs)
	if recPV.Code != http.StatusCreated || pvBody["ok"] != true {
		t.Fatalf("expected 201 petty voucher, got %d body=%v", recPV.Code, pvBody)
	}

	// Finance Monitoring aggregation & Infra Status
	recMon, monBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/finance/monitoring", nil, ownerHdrs)
	if recMon.Code != http.StatusOK || monBody["ok"] != true {
		t.Fatalf("expected 200 finance monitoring, got %d body=%v", recMon.Code, monBody)
	}
	summary, _ := monBody["summary"].(map[string]interface{})
	cashFlow, _ := summary["cashFlow"].(map[string]interface{})
	if cashFlow["grossRevenue"] != float64(12500) || cashFlow["bankMeezanInflow"] != float64(10000) || cashFlow["digitalInflow"] != float64(2500) {
		t.Fatalf("unexpected cashFlow aggregation: %v", cashFlow)
	}

	recInfra, infraBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/infra/status", nil, ownerHdrs)
	if recInfra.Code != http.StatusOK || infraBody["infra"] == nil {
		t.Fatalf("expected 200 infra status, got %d body=%v", recInfra.Code, infraBody)
	}

	// Cleanup petty voucher
	recPVDel, _ := doPhase3JSON(t, mux, http.MethodDelete, "/api/school/petty-vouchers/PV-FIN-1", nil, acctHdrs)
	if recPVDel.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting petty voucher, got %d", recPVDel.Code)
	}
}

func TestSchoolStaffBiometricHardwareAndAcademicsParity(t *testing.T) {
	mux := setupPhase3TestServer(t)
	ownerHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-bio-01",
		"X-User-Role": "owner",
		"X-User-Name": "School Owner",
	}
	teacherHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-bio-01",
		"X-User-Role": "teacher",
		"X-User-Name": "Sir Kamran",
	}
	studentHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-bio-01",
		"X-User-Role": "student",
		"X-User-Name": "Fatima Ali",
	}

	// 1. Teachers + Salary Disbursement
	recTch, tchBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/teachers", map[string]interface{}{
		"id":          "TCH-BIO-1",
		"name":        "Kamran Siddiqui",
		"subject":     "Physics",
		"basicSalary": 65000,
	}, ownerHdrs)
	if recTch.Code != http.StatusCreated || tchBody["ok"] != true {
		t.Fatalf("expected 201 creating teacher, got %d body=%v", recTch.Code, tchBody)
	}

	recSal, salBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/teachers/salary/disburse", map[string]interface{}{
		"teacherId": "TCH-BIO-1",
		"month":     "April 2026",
	}, ownerHdrs)
	if recSal.Code != http.StatusOK {
		t.Fatalf("expected 200 salary disburse, got %d body=%v", recSal.Code, salBody)
	}
	salTch, _ := salBody["teacher"].(map[string]interface{})
	if salTch["salaryPaid"] != true || salTch["salaryStatus"] != "Paid" {
		t.Fatalf("expected Paid salary state, got %v", salTch)
	}

	// 2. Staff & Principals CRUD
	recStf, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/staff", map[string]interface{}{
		"id":   "STF-BIO-1",
		"name": "Imran Qureshi",
	}, ownerHdrs)
	if recStf.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating staff, got %d", recStf.Code)
	}
	recPri, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/principals", map[string]interface{}{
		"id":   "PRI-BIO-1",
		"name": "Mrs. Samina Tariq",
	}, ownerHdrs)
	if recPri.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating principal, got %d", recPri.Code)
	}

	// 3. Attendance Policy PUT preserves nested defaults
	recPolPut, polBody := doPhase3JSON(t, mux, http.MethodPut, "/api/school/attendance/policy", map[string]interface{}{
		"scheduledStartTime": "08:00",
		"lateCutoffTime":     "08:10",
		"twoPunchEnabled":    true,
	}, ownerHdrs)
	if recPolPut.Code != http.StatusOK {
		t.Fatalf("expected 200 updating attendance policy, got %d body=%v", recPolPut.Code, polBody)
	}

	// 4. Face & Fingerprint Profiles
	vec16 := make([]float64, 16)
	for i := range vec16 {
		vec16[i] = 0.5
	}
	recFace, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/attendance/face-profiles", map[string]interface{}{
		"id":             "FACE-1",
		"memberId":       "STF-BIO-1",
		"memberCategory": "staff",
		"memberName":     "Imran Qureshi",
		"faceDescriptor": vec16,
	}, ownerHdrs)
	if recFace.Code != http.StatusCreated {
		t.Fatalf("expected 201 enrolling face profile, got %d", recFace.Code)
	}

	fpVec := []float64{0.9, 0.1, 0.2, 0.8, 0.4, 0.6, 0.3, 0.7}
	recFP, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/attendance/fingerprint-profiles", map[string]interface{}{
		"id":                    "FP-1",
		"memberId":              "STF-BIO-1",
		"memberCategory":        "staff",
		"memberName":            "Imran Qureshi",
		"deviceUserPin":         "9001",
		"rfidUid":               "RFID-9001",
		"fingerprintDescriptor": fpVec,
	}, ownerHdrs)
	if recFP.Code != http.StatusCreated {
		t.Fatalf("expected 201 enrolling fingerprint profile, got %d", recFP.Code)
	}

	// 5. Hardware Device Register + Secret Rotation + Unauthenticated Machine Punch (Two-Punch IN -> OUT)
	recHW, hwBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/attendance/hardware-devices", map[string]interface{}{
		"id":         "HW-GATE-1",
		"deviceName": "ZKTeco Main Gate",
		"deviceType": "zkteco_push",
		"gateName":   "Gate A",
	}, ownerHdrs)
	if recHW.Code != http.StatusCreated {
		t.Fatalf("expected 201 registering hardware device, got %d body=%v", recHW.Code, hwBody)
	}
	devSecret := strValGo(hwBody["deviceSecret"])
	if !strings.HasPrefix(devSecret, "scshw_") {
		t.Fatalf("expected scshw_ device secret, got %q", devSecret)
	}

	// Machine push 1 (IN at 08:25 -> LATE 25m late) using ONLY device headers
	machineHdrs := map[string]string{
		"X-Device-Id":     "HW-GATE-1",
		"X-Device-Secret": devSecret,
	}
	recP1, p1Body := doPhase3JSON(t, mux, http.MethodPost, "/api/school/attendance/hardware-punch", map[string]interface{}{
		"deviceUserPin": "9001",
		"date":          "2026-04-06",
		"checkInTime":   "08:25",
	}, machineHdrs)
	if recP1.Code != http.StatusOK {
		t.Fatalf("expected 200 on machine punch 1, got %d body=%v", recP1.Code, p1Body)
	}
	r1, _ := p1Body["record"].(map[string]interface{})
	if r1["punchType"] != "IN" || r1["status"] != "LATE" || r1["lateMinutes"] != float64(25) {
		t.Fatalf("expected IN/LATE/25m punch 1, got %v", r1)
	}

	// Machine push 2 (same day -> auto two-punch OUT) using cosine similarity vector
	recP2, p2Body := doPhase3JSON(t, mux, http.MethodPost, "/api/school/attendance/hardware-punch", map[string]interface{}{
		"fingerprintDescriptor": fpVec,
		"date":                  "2026-04-06",
		"checkInTime":           "14:05",
	}, machineHdrs)
	if recP2.Code != http.StatusOK {
		t.Fatalf("expected 200 on machine punch 2, got %d body=%v", recP2.Code, p2Body)
	}
	r2, _ := p2Body["record"].(map[string]interface{})
	if r2["punchType"] != "OUT" {
		t.Fatalf("expected two-punch toggle OUT on 2nd punch, got %v", r2["punchType"])
	}

	// Rotate hardware secret invalidates old secret
	recRot, rotBody := doPhase3JSON(t, mux, http.MethodPatch, "/api/school/attendance/hardware-devices/HW-GATE-1", map[string]interface{}{
		"rotateSecret": true,
	}, ownerHdrs)
	if recRot.Code != http.StatusOK || !strings.HasPrefix(strValGo(rotBody["deviceSecret"]), "scshw_") {
		t.Fatalf("expected rotated secret, got %d body=%v", recRot.Code, rotBody)
	}
	recOldFail, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/attendance/hardware-punch", map[string]interface{}{
		"deviceUserPin": "9001",
	}, machineHdrs)
	if recOldFail.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 after secret rotation, got %d", recOldFail.Code)
	}

	// 6. Academics: Homework submit + GET submissions + PUT review + Study Material download + Simple Entities
	recHWK, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/homework", map[string]interface{}{
		"id":          "HW-SCI-1",
		"title":       "Newton Laws Worksheet",
		"subject":     "Physics",
		"grade":       "Grade 9",
		"description": "Solve Q1 to Q5",
		"maxMarks":    10,
	}, teacherHdrs)
	if recHWK.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating homework, got %d", recHWK.Code)
	}

	recSub, subBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/homework/HW-SCI-1/submit", map[string]interface{}{
		"studentId":   "STD-BIO-1",
		"studentName": "Fatima Ali",
		"grade":       "Grade 9",
		"answerText":  "F = m * a",
		"maxMarks":    10,
	}, studentHdrs)
	if recSub.Code != http.StatusCreated {
		t.Fatalf("expected 201 submitting homework, got %d body=%v", recSub.Code, subBody)
	}
	subID := strValGo(subBody["id"])

	recSubList, subListBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/homework/HW-SCI-1/submissions", nil, teacherHdrs)
	if recSubList.Code != http.StatusOK {
		t.Fatalf("expected 200 getting homework submissions, got %d body=%v", recSubList.Code, subListBody)
	}
	subs, _ := subListBody["submissions"].([]interface{})
	if len(subs) != 1 {
		t.Fatalf("expected 1 submission, got %d", len(subs))
	}

	recRev, revBody := doPhase3JSON(t, mux, http.MethodPut, "/api/school/homework/submissions/"+subID+"/review", map[string]interface{}{
		"status":         "Checked",
		"marksObtained":  9,
		"teacherRemarks": "Well explained",
	}, teacherHdrs)
	if recRev.Code != http.StatusOK || revBody["ok"] != true {
		t.Fatalf("expected 200 reviewing submission, got %d body=%v", recRev.Code, revBody)
	}

	recMat, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/study-materials", map[string]interface{}{
		"id":      "MAT-1",
		"title":   "Physics Ch 1 PDF",
		"subject": "Physics",
		"grade":   "Grade 9",
	}, teacherHdrs)
	if recMat.Code != http.StatusOK {
		t.Fatalf("expected 200 creating study material, got %d", recMat.Code)
	}
	recMatDL, _ := doPhase3JSON(t, mux, http.MethodPut, "/api/school/study-materials/MAT-1/download", nil, studentHdrs)
	if recMatDL.Code != http.StatusOK {
		t.Fatalf("expected 200 incrementing material downloads, got %d", recMatDL.Code)
	}

	// Simple entity PII CryptoVault round-trip on messages
	_, _ = doPhase3JSON(t, mux, http.MethodPost, "/api/school/messages", map[string]interface{}{
		"id":          "MSG-BIO-1",
		"sender":      "Mrs. Ali",
		"recipient":   "Principal",
		"studentName": "Fatima Ali",
		"subject":     "Fee Query",
		"message":     "Checking sibling discount",
	}, studentHdrs)
	recMsg, msgBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/messages", nil, ownerHdrs)
	if recMsg.Code != http.StatusOK {
		t.Fatalf("expected 200 listing messages, got %d", recMsg.Code)
	}
	msgs, _ := msgBody["messages"].([]interface{})
	if len(msgs) != 1 {
		t.Fatalf("expected 1 message, got %d", len(msgs))
	}
	m0, _ := msgs[0].(map[string]interface{})
	if m0["sender"] != "Mrs. Ali" || m0["studentName"] != "Fatima Ali" || m0["subject"] != "Fee Query" {
		t.Fatalf("expected decrypted message fields, got %v", m0)
	}

	// 7. Hybrid Sync endpoints
	recSyncSt, syncStBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/sync-status", nil, ownerHdrs)
	if recSyncSt.Code != http.StatusOK || syncStBody["ok"] != true {
		t.Fatalf("expected 200 sync-status, got %d body=%v", recSyncSt.Code, syncStBody)
	}
	recSyncNow, syncNowBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/sync-now", map[string]interface{}{}, ownerHdrs)
	if recSyncNow.Code != http.StatusOK || syncNowBody["ok"] != true {
		t.Fatalf("expected 200 sync-now, got %d body=%v", recSyncNow.Code, syncNowBody)
	}
}
