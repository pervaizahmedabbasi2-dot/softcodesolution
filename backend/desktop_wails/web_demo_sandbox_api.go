package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	demoTTL                = 60 * time.Minute
	demoRateWindow         = 15 * time.Minute
	demoMaxStartsPerWindow = 30
	demoRestartCooldown    = 4 * time.Second
	demoTokenPrefix        = "scs_demo_v1."
)

type demoTokenPayloadGo struct {
	SID    string `json:"sid"`
	Suite  string `json:"suite"`
	PlanID string `json:"planId"`
	Role   string `json:"role"`
	IPHash string `json:"ipHash,omitempty"`
	IAT    int64  `json:"iat"`
	EXP    int64  `json:"exp"`
}

type demoSessionGo struct {
	SID         string
	Suite       string
	PlanID      string
	Role        string
	IPHash      string
	IAT         int64
	EXP         int64
	Mu          sync.Mutex
	Collections map[string][]map[string]interface{}
	Objects     map[string]interface{}
	LivePolicy  map[string]interface{}
}

type demoRateBucketGo struct {
	Timestamps  []int64
	LastStartAt int64
}

var (
	demoMu             sync.Mutex
	demoSessionsGo     = make(map[string]*demoSessionGo)
	demoRateBucketsGo  = make(map[string]*demoRateBucketGo)
	demoFallbackOnce   sync.Once
	demoFallbackSecret string
	demoSweeperOnce    sync.Once
	demoNowFn          = time.Now
)

func startDemoSweeperOnceGo() {
	demoSweeperOnce.Do(func() {
		go func() {
			ticker := time.NewTicker(60 * time.Second)
			defer ticker.Stop()
			for range ticker.C {
				demoMu.Lock()
				pruneExpiredDemoLocked(demoNowFn().UnixMilli())
				demoMu.Unlock()
			}
		}()
	})
}

func getActiveDemoCountGo() int {
	demoMu.Lock()
	defer demoMu.Unlock()
	pruneExpiredDemoLocked(demoNowFn().UnixMilli())
	return len(demoSessionsGo)
}

var validDemoPlansGo = map[string]bool{
	"starter":    true,
	"pro":        true,
	"enterprise": true,
}

var validDemoRolesGo = map[string]bool{
	"owner":      true,
	"principal":  true,
	"teacher":    true,
	"student":    true,
	"parent":     true,
	"accountant": true,
}

var demoOwnerRolesGo = map[string]bool{
	"owner":        true,
	"client_admin": true,
	"super_admin":  true,
	"admin":        true,
}

func demoHMACKeyGo() []byte {
	seed := strings.TrimSpace(os.Getenv("SCS_SESSION_SECRET"))
	if seed == "" {
		seed = strings.TrimSpace(os.Getenv("SCS_BLIND_INDEX_KEY"))
	}
	if seed == "" {
		demoFallbackOnce.Do(func() {
			raw := make([]byte, 32)
			if _, err := rand.Read(raw); err == nil {
				demoFallbackSecret = hex.EncodeToString(raw)
			} else {
				demoFallbackSecret = "scs-ephemeral-demo-fallback-seed-2026"
			}
		})
		seed = demoFallbackSecret
	}
	mac := hmac.New(sha256.New, []byte(seed))
	_, _ = mac.Write([]byte("scs-ephemeral-demo-v1"))
	return mac.Sum(nil)
}

func demoHashIPGo(ip string) string {
	mac := hmac.New(sha256.New, demoHMACKeyGo())
	_, _ = mac.Write([]byte(strings.TrimSpace(ip)))
	sum := hex.EncodeToString(mac.Sum(nil))
	if len(sum) > 24 {
		return sum[:24]
	}
	return sum
}

func normalizeDemoSuiteGo(raw string) string {
	clean := strings.ToLower(strings.TrimSpace(raw))
	if clean == "" || clean == "school" || clean == "school_business" || clean == "school_college" {
		return "school_college"
	}
	return clean
}

func sanitizeDemoTenantSlugGo(sid string) string {
	var b strings.Builder
	for _, r := range sid {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		} else {
			b.WriteRune('_')
		}
	}
	if b.Len() == 0 {
		return "demo_school_sandbox"
	}
	return b.String()
}

func cloneDemoMapGo(src map[string]interface{}) map[string]interface{} {
	if src == nil {
		return map[string]interface{}{}
	}
	raw, err := json.Marshal(src)
	if err != nil {
		out := make(map[string]interface{}, len(src))
		for k, v := range src {
			out[k] = v
		}
		return out
	}
	var out map[string]interface{}
	if err := json.Unmarshal(raw, &out); err != nil || out == nil {
		return map[string]interface{}{}
	}
	return out
}

func asDemoMapGo(v interface{}) map[string]interface{} {
	if m, ok := v.(map[string]interface{}); ok && m != nil {
		return m
	}
	return map[string]interface{}{}
}

func asDemoBoolGo(v interface{}) bool {
	if b, ok := v.(bool); ok {
		return b
	}
	if s, ok := v.(string); ok {
		low := strings.ToLower(strings.TrimSpace(s))
		return low == "true" || low == "1" || low == "yes"
	}
	return false
}

func asDemoFloatGo(v interface{}) float64 {
	switch val := v.(type) {
	case float64:
		return val
	case float32:
		return float64(val)
	case int:
		return float64(val)
	case int64:
		return float64(val)
	case string:
		f, _ := strconv.ParseFloat(strings.TrimSpace(val), 64)
		return f
	default:
		return 0
	}
}

func getDefaultQrScannerAccessPolicyGo() map[string]interface{} {
	return map[string]interface{}{
		"ownerLockedControl":        true,
		"antiFakeStrictMode":        true,
		"duplicateScanAlertEnabled": true,
		"roles": map[string]interface{}{
			"owner":      map[string]interface{}{"enabled": true, "canScanCamera": true, "canFileScan": true, "canViewLedger": true, "canJumpToRecord": true, "canRevokePrints": true},
			"principal":  map[string]interface{}{"enabled": false, "canScanCamera": true, "canFileScan": true, "canViewLedger": true, "canJumpToRecord": true, "canRevokePrints": false},
			"teacher":    map[string]interface{}{"enabled": false, "canScanCamera": true, "canFileScan": true, "canViewLedger": false, "canJumpToRecord": true, "canRevokePrints": false},
			"accountant": map[string]interface{}{"enabled": false, "canScanCamera": true, "canFileScan": true, "canViewLedger": true, "canJumpToRecord": true, "canRevokePrints": false},
			"staff":      map[string]interface{}{"enabled": false, "canScanCamera": true, "canFileScan": false, "canViewLedger": false, "canJumpToRecord": false, "canRevokePrints": false},
		},
		"allowedUserNames": []interface{}{},
		"updatedBy":        "School Owner",
		"updatedAt":        demoNowFn().UTC().Format(time.RFC3339),
	}
}

func getDefaultAcademicDocPolicyDemoGo() map[string]interface{} {
	return map[string]interface{}{
		"roleAccess": map[string]interface{}{
			"principal":  map[string]interface{}{"canIssueResultCard": false, "canIssueMarksheet": false, "canCustomize": false},
			"teacher":    map[string]interface{}{"canIssueResultCard": false, "canIssueMarksheet": false, "canCustomize": false},
			"staff":      map[string]interface{}{"canIssueResultCard": false, "canIssueMarksheet": false, "canCustomize": false},
			"accountant": map[string]interface{}{"canIssueResultCard": false, "canIssueMarksheet": false, "canCustomize": false},
			"student":    map[string]interface{}{"canIssueResultCard": false, "canIssueMarksheet": false, "canCustomize": false},
			"parent":     map[string]interface{}{"canIssueResultCard": false, "canIssueMarksheet": false, "canCustomize": false},
		},
		"marksheetConfig": map[string]interface{}{
			"docTitle":                "Official Marksheet (DMC)",
			"subtitle":                "Detail Marks Certificate — Official Academic Record",
			"examTitle":               "Annual Examination 2026",
			"sessionLabel":            "2025 - 2026",
			"serialPrefix":            "DMC-2026",
			"accentColor":             "#0f2e63",
			"showSubjectCode":         true,
			"showTheoryPractical":     true,
			"showPassingMarks":        true,
			"passingPercent":          40,
			"showGpa":                 true,
			"showStudentPhoto":        true,
			"showQrBarcode":           true,
			"showWatermark":           true,
			"controllerName":          "Controller of Examinations",
			"controllerTitle":         "Controller of Examinations",
			"secondarySignatoryTitle": "Principal / Head of Institution",
			"footerNote":              "This Official Detail Marks Certificate (DMC) is a computer-generated academic record verified by QR/Barcode. Any alteration invalidates this document.",
			"logoDataUrl":             "",
		},
		"resultCardConfig": map[string]interface{}{
			"docTitle":               "Student Result Card",
			"subtitle":               "Terminal Progress & Overall Performance Report",
			"termTitle":              "Annual Term Assessment 2026",
			"sessionLabel":           "2025 - 2026",
			"serialPrefix":           "RC-2026",
			"accentColor":            "#4338ca",
			"showAttendance":         true,
			"showClassPosition":      true,
			"showGpa":                true,
			"showConductRatings":     true,
			"showTeacherRemarks":     true,
			"showPrincipalRemarks":   true,
			"showPromotionStatus":    true,
			"showParentSignature":    true,
			"showStudentPhoto":       true,
			"showQrBarcode":          true,
			"defaultTeacherRemark":   "Shows consistent academic dedication, punctual attendance, and positive classroom participation.",
			"defaultPrincipalRemark": "Commendable overall performance. Keep striving for excellence in the next term.",
			"classTeacherTitle":      "Class Teacher",
			"principalTitle":         "Principal",
			"parentTitle":            "Parent / Guardian",
			"footerNote":             "Progress Result Card issued for parents & student review. For official board/transfer marks verification, obtain an Official Marksheet (DMC).",
			"logoDataUrl":            "",
		},
		"certificateConfig": map[string]interface{}{
			"layoutStyle":             "classic_double",
			"docTitle":                "Official School Leaving & Character Certificate",
			"subtitle":                "Migration, Academic Standing & Conduct Clearance",
			"schoolNameOverride":      "",
			"registrationHeader":      "",
			"campusAddressLine":       "",
			"serialPrefix":            "SLC-2026",
			"accentColor":             "#1e1b4b",
			"secondaryColor":          "#047857",
			"watermarkText":           "",
			"showLogo":                true,
			"showWatermark":           true,
			"showSecurityHash":        true,
			"showClearanceBox":        true,
			"showDigitalSeal":         true,
			"showQrBarcode":           true,
			"registrarTitle":          "Registrar / Incharge Admissions",
			"registrarSubtitle":       "Academic Records Section",
			"principalSignatoryTitle": "Principal & Academic Director",
			"sealLabel":               "VERIFIED",
			"footerNote":              "",
			"logoDataUrl":             "",
		},
		"characterCertConfig": map[string]interface{}{
			"layoutStyle":             "royal_emblem",
			"docTitle":                "Official Character & Conduct Certificate",
			"subtitle":                "Moral Standing, Discipline & Co-Curricular Excellence",
			"schoolNameOverride":      "",
			"registrationHeader":      "",
			"campusAddressLine":       "",
			"serialPrefix":            "CHR-2026",
			"accentColor":             "#0f766e",
			"secondaryColor":          "#047857",
			"watermarkText":           "",
			"showLogo":                true,
			"showWatermark":           true,
			"showSecurityHash":        true,
			"showClearanceBox":        false,
			"showDigitalSeal":         true,
			"showQrBarcode":           true,
			"registrarTitle":          "Student Affairs / Proctor",
			"registrarSubtitle":       "Discipline & Character Board",
			"principalSignatoryTitle": "Principal & Head of Institution",
			"sealLabel":               "CHARACTER",
			"footerNote":              "",
			"logoDataUrl":             "",
		},
		"bonafideCertConfig": map[string]interface{}{
			"layoutStyle":             "modern_minimal",
			"docTitle":                "Official Bonafide & Transfer Certificate",
			"subtitle":                "Verified Student Enrollment, Dues & Migration Standing",
			"schoolNameOverride":      "",
			"registrationHeader":      "",
			"campusAddressLine":       "",
			"serialPrefix":            "BNF-2026",
			"accentColor":             "#1d4ed8",
			"secondaryColor":          "#0f766e",
			"watermarkText":           "",
			"showLogo":                true,
			"showWatermark":           true,
			"showSecurityHash":        true,
			"showClearanceBox":        true,
			"showDigitalSeal":         true,
			"showQrBarcode":           true,
			"registrarTitle":          "Admissions & Registration Office",
			"registrarSubtitle":       "Institutional Records Desk",
			"principalSignatoryTitle": "Principal & Academic Director",
			"sealLabel":               "BONAFIDE",
			"footerNote":              "",
			"logoDataUrl":             "",
		},
	}
}

func getDefaultComplianceProfileDemoGo() map[string]interface{} {
	return map[string]interface{}{
		"requireBiometricConsentInIntl": true,
		"allowFaceBiometrics":           true,
		"allowFingerprintBiometrics":    true,
		"ferpaDirectoryOptOutEnabled":   true,
		"gdprRetentionDays":             1825,
		"academicScale":                 "AUTO",
		"ssoProviders": map[string]interface{}{
			"googleWorkspace": map[string]interface{}{"enabled": false, "domain": "", "clientId": ""},
			"microsoftEntra":  map[string]interface{}{"enabled": false, "tenantDomain": "", "clientId": ""},
			"samlClever":      map[string]interface{}{"enabled": false, "entityId": "", "ssoUrl": ""},
		},
		"studentConsents": map[string]interface{}{},
	}
}

func getDefaultAttendancePolicyDemoGo() map[string]interface{} {
	return map[string]interface{}{
		"verificationMode":               "standard",
		"liteModeEnabled":                true,
		"cameraFillLightEnabled":         true,
		"fillLightColor":                 "neutral",
		"livenessCheckEnabled":           true,
		"autoCaptureOnMatch":             true,
		"requireCameraForAllAttendance":  true,
		"allowFingerprintAttendance":     true,
		"confidenceThreshold":            76,
		"liteConfidenceThreshold":        66,
		"fingerprintConfidenceThreshold": 78,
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
			"principal": map[string]interface{}{
				"enabled": true, "canScanStudents": true, "canScanTeachers": true, "canScanStaff": true, "canScanPrincipal": true,
				"canEnrollFaces": true, "liteModeAllowed": true, "manualFallbackAllowed": true, "canExportReports": true, "selfCheckInEnabled": true,
			},
			"teacher": map[string]interface{}{
				"enabled": true, "canScanStudents": true, "canScanTeachers": true, "canScanStaff": true, "canScanPrincipal": true,
				"canEnrollFaces": true, "liteModeAllowed": true, "manualFallbackAllowed": true, "canExportReports": true, "selfCheckInEnabled": true,
			},
			"staff": map[string]interface{}{
				"enabled": true, "canScanStudents": true, "canScanTeachers": true, "canScanStaff": true, "canScanPrincipal": true,
				"canEnrollFaces": true, "liteModeAllowed": true, "manualFallbackAllowed": true, "canExportReports": true, "selfCheckInEnabled": true,
			},
			"student": map[string]interface{}{
				"enabled": true, "canScanStudents": false, "canScanTeachers": false, "canScanStaff": false, "canScanPrincipal": false,
				"canEnrollFaces": false, "liteModeAllowed": true, "manualFallbackAllowed": false, "selfCheckInEnabled": false, "canExportReports": false,
			},
		},
		"operatorOverrides": map[string]interface{}{},
	}
}

func getDefaultLiveClassPolicyDemoGo() map[string]interface{} {
	return map[string]interface{}{
		"campusOperatingMode":          "hybrid",
		"autoMarkAttendanceMinPct":     60,
		"requireFaceCheckOnJoin":       false,
		"allowOwnerStealthObserve":     true,
		"allowPrincipalStealthObserve": false,
		"defaultAllowStudentCam":       true,
		"defaultAllowStudentChat":      true,
		"feeDefaulterLivePolicy":       "banner_warn",
		"teacherLateAlertMinutes":      5,
		"mediaTransport": map[string]interface{}{
			"preferredProvider":  "auto",
			"sfuAutoThreshold":   12,
			"iceTransportPolicy": "all",
			"turnUrls":           "",
			"turnUsername":       "",
			"hasTurnCredential":  false,
		},
		"recordingVault": map[string]interface{}{
			"autoUploadToServer":     false,
			"retentionDays":          1,
			"maxStorageQuotaMb":      1024,
			"autoEvictOldestWhenFull": true,
		},
		"roleAccess": map[string]interface{}{
			"principal": map[string]interface{}{
				"enabled": true, "canHostMeetings": true, "canStartOrOverrideClass": true, "canSilentObserve": false,
				"canAssignLiveSubstitute": true, "canMuteOrEndRooms": true, "canApproveRecordings": true,
			},
			"teacher": map[string]interface{}{
				"enabled": true, "canGoLiveTimetable": true, "canScheduleExtraClass": true, "canHostParentPtm": true,
				"canRecordLecture": false, "canShareScreenAndWhiteboard": true, "canCommitVirtualAttendance": true,
			},
		},
		"operatorOverrides": map[string]interface{}{},
	}
}

func getDefaultSchoolGatewaySettingsDemoGo() map[string]interface{} {
	return map[string]interface{}{
		"currency":                  "PKR",
		"allowOnlineStudentPayment": true,
		"allowOnlineParentPayment":  true,
		"allowPartialOnlinePayment": false,
		"requireProofReference":     true,
		"autoIssueReceiptOnVerify":  true,
		"oneBillPrefix":             "10089",
		"lateFeeGraceDays":          5,
		"lateFeeFinePkr":            500,
		"receiptFooterNote":         "Authorized by School Owner. Valid across JazzCash, Easypaisa, Raast, 1Bill & Bank Counters.",
		"ownerNotifyOnPayment":      true,
		"customPolicyFields":        []interface{}{},
	}
}

func getDefaultSchoolPaymentGatewaysDemoGo(sid string) []map[string]interface{} {
	safeTid := sanitizeDemoTenantSlugGo(sid)
	allPortals := []string{"owner", "principal", "accountant", "student", "parent"}
	rows := []map[string]interface{}{
		{
			"id": "PGW-" + safeTid + "-raast", "providerKey": "raast", "displayName": "Raast Instant IBFT", "category": "raast_ibft",
			"accountTitle": "SoftCode International School", "accountNumber": "0300-8451920", "iban": "PK36MEZN0001020105829102", "raastId": "03008451920",
			"bankName": "State Bank Raast (Meezan Linked)", "branchCode": "0102", "tillId": "", "billerCode": "", "merchantId": "RAAST-PK-01", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "slip_review",
			"instructions": "Zero-fee instant State Bank Raast transfer from any Pakistani bank app using Raast ID or IBAN. Submit TRX ID below.",
			"allowedPortals": allPortals, "isEnabled": true, "isDefault": true, "sortOrder": 10,
		},
		{
			"id": "PGW-" + safeTid + "-jazzcash", "providerKey": "jazzcash", "displayName": "JazzCash Merchant & Wallet", "category": "mobile_wallet",
			"accountTitle": "SoftCode International School", "accountNumber": "0300-8451920", "iban": "", "raastId": "03008451920",
			"bankName": "JazzCash Mobilink Microfinance", "branchCode": "", "tillId": "982140", "billerCode": "", "merchantId": "JC-PK-8820", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "slip_review",
			"instructions": "Open JazzCash App -> Till Pay (Till # 982140) or Send Money to 0300-8451920 -> Enter 11-digit TID below.",
			"allowedPortals": allPortals, "isEnabled": true, "isDefault": false, "sortOrder": 20,
		},
		{
			"id": "PGW-" + safeTid + "-easypaisa", "providerKey": "easypaisa", "displayName": "Easypaisa Merchant & QR", "category": "mobile_wallet",
			"accountTitle": "SoftCode International School", "accountNumber": "0345-9182736", "iban": "", "raastId": "03459182736",
			"bankName": "Easypaisa Telenor Microfinance", "branchCode": "", "tillId": "441098", "billerCode": "", "merchantId": "EP-PK-4410", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "slip_review",
			"instructions": "Open Easypaisa App -> Send Money / QR Pay to 0345-9182736 -> Enter TRX ID in payment form.",
			"allowedPortals": allPortals, "isEnabled": true, "isDefault": false, "sortOrder": 30,
		},
		{
			"id": "PGW-" + safeTid + "-onebill", "providerKey": "onebill", "displayName": "1Link / 1Bill Fee Voucher (KuickPay)", "category": "1link_1bill",
			"accountTitle": "SoftCode Fee Collection", "accountNumber": "10089", "iban": "", "raastId": "",
			"bankName": "1Link / KuickPay All PK Banks", "branchCode": "1LINK", "tillId": "", "billerCode": "10089", "merchantId": "KP-10089", "webhookUrl": "",
			"feeType": "fixed", "feeValue": 50, "verificationMode": "webhook_verified",
			"instructions": "Pay from any Pakistani bank app via Bill Payment -> 1Bill Invoice / KuickPay using Biller Prefix 10089 + Challan Number.",
			"allowedPortals": allPortals, "isEnabled": true, "isDefault": false, "sortOrder": 40,
		},
		{
			"id": "PGW-" + safeTid + "-meezan", "providerKey": "meezan_bank", "displayName": "Meezan Bank (Islamic Banking)", "category": "bank_challan",
			"accountTitle": "SoftCode International School", "accountNumber": "0102-0105829102", "iban": "PK36MEZN0001020105829102", "raastId": "",
			"bankName": "Meezan Bank Limited", "branchCode": "0102", "tillId": "", "billerCode": "", "merchantId": "MEZN-0102", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "slip_review",
			"instructions": "Deposit 3-Copy Bank Challan at any Meezan Bank branch counter or transfer via Meezan Mobile App and enter Bank Slip / IBFT Ref.",
			"allowedPortals": allPortals, "isEnabled": true, "isDefault": false, "sortOrder": 50,
		},
		{
			"id": "PGW-" + safeTid + "-hbl", "providerKey": "hbl_bank", "displayName": "HBL (Habib Bank Limited)", "category": "bank_challan",
			"accountTitle": "SoftCode International School", "accountNumber": "0042-799102938", "iban": "PK48HABB0000427991029380", "raastId": "",
			"bankName": "Habib Bank Limited (HBL)", "branchCode": "0042", "tillId": "", "billerCode": "", "merchantId": "HBL-0042", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "slip_review",
			"instructions": "Deposit fee challan at HBL Branch or transfer via HBL Mobile / Konnect and submit Reference #.",
			"allowedPortals": allPortals, "isEnabled": true, "isDefault": false, "sortOrder": 60,
		},
		{
			"id": "PGW-" + safeTid + "-sadapay", "providerKey": "sadapay_nayapay", "displayName": "SadaPay / NayaPay Wallet", "category": "mobile_wallet",
			"accountTitle": "SoftCode Accounts Desk", "accountNumber": "0312-7744110", "iban": "PK22SADA0000003127744110", "raastId": "03127744110",
			"bankName": "SadaPay / NayaPay PK", "branchCode": "", "tillId": "", "billerCode": "", "merchantId": "SP-NP-PK", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "slip_review",
			"instructions": "Send instant Raast or IBFT transfer from SadaPay / NayaPay and enter Transaction Ref #.",
			"allowedPortals": allPortals, "isEnabled": true, "isDefault": false, "sortOrder": 70,
		},
		{
			"id": "PGW-" + safeTid + "-cash", "providerKey": "cash_counter", "displayName": "Cash at School Fee Counter", "category": "cash_counter",
			"accountTitle": "School Bursar / Accounts Counter", "accountNumber": "COUNTER-DESK", "iban": "", "raastId": "",
			"bankName": "Campus Cash Desk", "branchCode": "DESK-01", "tillId": "", "billerCode": "", "merchantId": "CASH-DESK", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "counter_cash",
			"instructions": "Pay cash directly at School Accountant or Principal Fee Desk and collect stamped official receipt.",
			"allowedPortals": []string{"owner", "principal", "accountant"}, "regionScope": "GLOBAL", "currency": "PKR", "taxRate": 0,
			"isEnabled": true, "isDefault": false, "sortOrder": 80,
		},
		{
			"id": "PGW-" + safeTid + "-stripe", "providerKey": "stripe", "displayName": "Stripe · Cards, Apple Pay & Google Pay", "category": "card_gateway",
			"accountTitle": "SoftCode International School", "accountNumber": "acct_live_intl_01", "iban": "", "raastId": "",
			"bankName": "Stripe Connect Global", "branchCode": "US-EU-UK", "tillId": "", "billerCode": "", "merchantId": "pk_live_school_stripe", "webhookUrl": "",
			"feeType": "percent", "feeValue": 2.9, "verificationMode": "webhook_verified",
			"instructions": "Pay securely using Visa, MasterCard, American Express, Apple Pay, or Google Pay (USD / EUR / GBP / AED).",
			"allowedPortals": allPortals, "regionScope": "INTL", "currency": "USD", "taxRate": 0, "isEnabled": true, "isDefault": false, "sortOrder": 90,
		},
		{
			"id": "PGW-" + safeTid + "-paypal", "providerKey": "paypal", "displayName": "PayPal Checkout & PayLater", "category": "card_gateway",
			"accountTitle": "billing@softcodeschool.edu", "accountNumber": "PAYPAL-MERCHANT-01", "iban": "", "raastId": "",
			"bankName": "PayPal Commerce Platform", "branchCode": "INTL", "tillId": "", "billerCode": "", "merchantId": "PP-EDU-9912", "webhookUrl": "",
			"feeType": "percent", "feeValue": 2.5, "verificationMode": "webhook_verified",
			"instructions": "Instant tuition checkout via PayPal balance, Venmo (US), or Pay in 4 / PayLater.",
			"allowedPortals": allPortals, "regionScope": "INTL", "currency": "USD", "taxRate": 0, "isEnabled": true, "isDefault": false, "sortOrder": 100,
		},
		{
			"id": "PGW-" + safeTid + "-ach_sepa", "providerKey": "ach_sepa", "displayName": "ACH / SEPA Bank Direct Debit", "category": "bank_challan",
			"accountTitle": "SoftCode Education Trust", "accountNumber": "ACH-021000021", "iban": "DE89370400440532013000", "raastId": "",
			"bankName": "JPMorgan Chase / Deutsche SEPA Rail", "branchCode": "021000021", "tillId": "", "billerCode": "", "merchantId": "ACH-SEPA-01", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "slip_review",
			"instructions": "Zero-surcharge direct bank transfer via US ACH Routing # or European SEPA IBAN. Enter confirmation reference below.",
			"allowedPortals": allPortals, "regionScope": "INTL", "currency": "EUR", "taxRate": 0, "isEnabled": true, "isDefault": false, "sortOrder": 110,
		},
		{
			"id": "PGW-" + safeTid + "-swift_wire", "providerKey": "swift_wire", "displayName": "SWIFT / International Wire & Mada IBAN", "category": "bank_challan",
			"accountTitle": "SoftCode International Academy", "accountNumber": "WIRE-INTL-882019", "iban": "GB29NWBK60161331926819", "raastId": "",
			"bankName": "NatWest / Emirates NBD / Al Rajhi Global", "branchCode": "NWBKGB2L", "tillId": "", "billerCode": "", "merchantId": "SWIFT-WIRE-01", "webhookUrl": "",
			"feeType": "none", "feeValue": 0, "verificationMode": "slip_review",
			"instructions": "Send international SWIFT wire, UK Faster Payments, or GCC IBAN transfer and attach wire confirmation reference.",
			"allowedPortals": allPortals, "regionScope": "INTL", "currency": "GBP", "taxRate": 0, "isEnabled": true, "isDefault": false, "sortOrder": 120,
		},
	}
	for _, g := range rows {
		g["tenantId"] = sid
		g["branchId"] = "ALL"
		g["branchName"] = "All Campus Branches"
		g["wingId"] = "ALL"
		g["wingName"] = "All Academic Wings"
		g["hasMerchantSecret"] = false
		g["hasIntegritySalt"] = false
		g["merchantSecretHint"] = ""
		g["integritySaltHint"] = ""
	}
	return rows
}

func getDefaultSchoolComplianceItemsDemoGo() []map[string]interface{} {
	return []map[string]interface{}{
		{"id": "CMP-1", "area": "Board Affiliation", "title": "Federal Board (FBISE) / Cambridge Affiliation Code", "standard": "Valid Session 2026-27 (Code: FBISE-ISB-8921)", "status": "Compliant & Verified", "responsiblePerson": "Registrar Academic", "lastCheckedDate": "2026-09-01", "nextRenewalDate": "2027-08-31", "notes": "Renewed for all Science and Computer groups."},
		{"id": "CMP-2", "area": "Safety & Emergency", "title": "Campus Fire Hydrant & Evacuation Drill Audit", "standard": "Civil Defence Regulation NFPA-101", "status": "Compliant & Verified", "responsiblePerson": "Campus Security Incharge", "lastCheckedDate": "2026-10-10", "nextRenewalDate": "2026-12-10", "notes": "48 fire extinguishers inspected; pressure green."},
		{"id": "CMP-3", "area": "Financial Integrity", "title": "Bilingual Fee Vouchers & GST Exemption Registry", "standard": "FBR SRO 1145(I)/2022 Educational Exemption", "status": "Compliant & Verified", "responsiblePerson": "Head of Accounts", "lastCheckedDate": "2026-10-01", "nextRenewalDate": "2027-06-30", "notes": "Exemption certificates filed with tax authority."},
		{"id": "CMP-4", "area": "Student Documentation", "title": "NADRA B-Form & Father CNIC Verification", "standard": "Ministry of Education Enrolment Mandate", "status": "Action Required", "responsiblePerson": "Admissions Office", "lastCheckedDate": "2026-10-20", "nextRenewalDate": "2026-11-05", "notes": "Pending B-Form copies from recently admitted primary students."},
		{"id": "CMP-5", "area": "Transport Fleet", "title": "School Bus Fitness & Speed Governor Inspection", "standard": "Motorway Police & Traffic Safety Rules", "status": "Compliant & Verified", "responsiblePerson": "Transport Supervisor", "lastCheckedDate": "2026-10-15", "nextRenewalDate": "2026-11-15", "notes": "All buses equipped with active GPS and first-aid kits."},
	}
}

func createInitialSchoolDemoCollectionsGo(sid string) (map[string][]map[string]interface{}, map[string]interface{}, map[string]interface{}) {
	if strings.TrimSpace(sid) == "" {
		sid = "demo-school-sandbox"
	}
	nowDate := demoNowFn().UTC().Format("2006-01-02")
	cols := make(map[string][]map[string]interface{})

	cols["branches"] = []map[string]interface{}{
		{"id": "BR-LHR-01", "tenantId": sid, "code": "LHR-01", "name": "Lahore Main Campus", "city": "Lahore", "address": "Gulberg III Main Boulevard, Lahore", "phone": "+92 42 35761201", "principalName": "Prof. Dr. Tahir Mahmood Malik", "accountantName": "Muhammad Rizwan", "establishedYear": "2016", "status": "ACTIVE"},
		{"id": "BR-ISB-02", "tenantId": sid, "code": "ISB-02", "name": "Islamabad F-10 Campus", "city": "Islamabad", "address": "Sector F-10/3 Markaz Road, Islamabad", "phone": "+92 51 9283741", "principalName": "Ms. Ayesha Siddiqa", "accountantName": "Usman Tariq", "establishedYear": "2019", "status": "ACTIVE"},
		{"id": "BR-KHI-03", "tenantId": sid, "code": "KHI-03", "name": "Karachi Clifton Campus", "city": "Karachi", "address": "Block 4 Clifton Marine Drive, Karachi", "phone": "+92 21 35834410", "principalName": "Prof. Tariq Javed", "accountantName": "Salman Raza", "establishedYear": "2022", "status": "ACTIVE"},
	}

	cols["wings"] = []map[string]interface{}{
		{"id": "WNG-LHR-MON", "tenantId": sid, "branchId": "BR-LHR-01", "code": "LHR-MON", "name": "Montessori & Early Years Wing", "type": "Montessori", "gradeRange": "Playgroup - Prep", "headName": "Ms. Hina Naeem", "status": "ACTIVE"},
		{"id": "WNG-LHR-JNR", "tenantId": sid, "branchId": "BR-LHR-01", "code": "LHR-JNR", "name": "Junior Primary Wing", "type": "Junior", "gradeRange": "Class 1 - Class 5", "headName": "Ms. Amna Tariq", "status": "ACTIVE"},
		{"id": "WNG-LHR-MID", "tenantId": sid, "branchId": "BR-LHR-01", "code": "LHR-MID", "name": "Middle School Wing", "type": "Middle", "gradeRange": "Class 6 - Class 8", "headName": "Sir Farhan Iqbal", "status": "ACTIVE"},
		{"id": "WNG-LHR-SNR", "tenantId": sid, "branchId": "BR-LHR-01", "code": "LHR-SNR", "name": "Senior & O-Level Wing", "type": "Senior", "gradeRange": "Class 9 - Class 10 / O-Level", "headName": "Prof. Tariq Mehmood", "status": "ACTIVE"},
		{"id": "WNG-ISB-MON", "tenantId": sid, "branchId": "BR-ISB-02", "code": "ISB-MON", "name": "F-10 Montessori Wing", "type": "Montessori", "gradeRange": "Playgroup - KG", "headName": "Ms. Sana Khalid", "status": "ACTIVE"},
		{"id": "WNG-ISB-JNR", "tenantId": sid, "branchId": "BR-ISB-02", "code": "ISB-JNR", "name": "F-10 Junior Wing", "type": "Junior", "gradeRange": "Class 1 - Class 5", "headName": "Ms. Zunaira Raza", "status": "ACTIVE"},
		{"id": "WNG-ISB-GRL", "tenantId": sid, "branchId": "BR-ISB-02", "code": "ISB-GRL", "name": "F-10 Girls Wing", "type": "Girls", "gradeRange": "Class 6 - Class 10", "headName": "Ms. Sarah Jenkins", "status": "ACTIVE"},
		{"id": "WNG-ISB-SNR", "tenantId": sid, "branchId": "BR-ISB-02", "code": "ISB-SNR", "name": "F-10 Senior Science Wing", "type": "Senior", "gradeRange": "Class 9 - Class 10", "headName": "Dr. Rehan Alvi", "status": "ACTIVE"},
		{"id": "WNG-KHI-MON", "tenantId": sid, "branchId": "BR-KHI-03", "code": "KHI-MON", "name": "Clifton Early Years Wing", "type": "Montessori", "gradeRange": "Playgroup - Prep", "headName": "Ms. Mahnoor Shah", "status": "ACTIVE"},
		{"id": "WNG-KHI-JNR", "tenantId": sid, "branchId": "BR-KHI-03", "code": "KHI-JNR", "name": "Clifton Junior Wing", "type": "Junior", "gradeRange": "Class 1 - Class 5", "headName": "Ms. Rabia Qureshi", "status": "ACTIVE"},
		{"id": "WNG-KHI-MID", "tenantId": sid, "branchId": "BR-KHI-03", "code": "KHI-MID", "name": "Clifton Middle Wing", "type": "Middle", "gradeRange": "Class 6 - Class 8", "headName": "Engr. Bilal Hashmi", "status": "ACTIVE"},
		{"id": "WNG-KHI-SNR", "tenantId": sid, "branchId": "BR-KHI-03", "code": "KHI-SNR", "name": "Clifton Senior & Cambridge Wing", "type": "Senior", "gradeRange": "Class 9 - O-Level", "headName": "Prof. Asadullah Qazi", "status": "ACTIVE"},
	}

	cols["students"] = []map[string]interface{}{
		{"id": "ST-1001", "tenantId": sid, "branchId": "BR-LHR-01", "branchName": "Lahore Main Campus", "wingId": "WNG-LHR-SNR", "wingName": "Senior & O-Level Wing", "rollNo": "1001", "fullName": "Zayan Ahmed Khan", "name": "Zayan Ahmed Khan", "grade": "Class 10-A", "section": "Science", "gender": "Male", "dob": "2009-04-12", "bloodGroup": "B+", "guardianName": "Tariq Ahmed Khan", "guardian": "Tariq Ahmed Khan", "guardianRelation": "Father", "guardianPhone": "+92 300 8472910", "phone": "+92 300 8472910", "guardianEmail": "tariq.ahmed@gmail.com", "feeAmount": 28500, "dueBakaya": 0, "feeStatus": "PAID", "attendance": "98.5%", "attendanceRate": "98.5%", "status": "Present", "admissionDate": "2024-08-15"},
		{"id": "ST-1004", "tenantId": sid, "branchId": "BR-LHR-01", "branchName": "Lahore Main Campus", "wingId": "WNG-LHR-SNR", "wingName": "Senior & O-Level Wing", "rollNo": "1004", "fullName": "Fatima Zahra Abbasi", "name": "Fatima Zahra Abbasi", "grade": "Class 10-A", "section": "Science", "gender": "Female", "dob": "2009-09-18", "bloodGroup": "O+", "guardianName": "Pervaiz Ahmed Abbasi", "guardian": "Pervaiz Ahmed Abbasi", "guardianRelation": "Father", "guardianPhone": "+92 300 1234567", "phone": "+92 300 1234567", "guardianEmail": "p.abbasi@gmail.com", "feeAmount": 28500, "dueBakaya": 0, "feeStatus": "PAID", "attendance": "99.1%", "attendanceRate": "99.1%", "status": "Present", "admissionDate": "2024-08-15"},
		{"id": "ST-1002", "tenantId": sid, "branchId": "BR-ISB-02", "branchName": "Islamabad F-10 Campus", "wingId": "WNG-ISB-GRL", "wingName": "F-10 Girls Wing", "rollNo": "1102", "fullName": "Amna Salman", "name": "Amna Salman", "grade": "Class 9-C", "section": "General Science", "gender": "Female", "dob": "2010-03-22", "bloodGroup": "A+", "guardianName": "Dr. Salman Farooq", "guardian": "Dr. Salman Farooq", "guardianRelation": "Father", "guardianPhone": "+92 321 7654321", "phone": "+92 321 7654321", "guardianEmail": "salman.farooq@guardian.campus.edu", "feeAmount": 26000, "dueBakaya": 26000, "feeStatus": "PENDING", "attendance": "95.4%", "attendanceRate": "95.4%", "status": "Present", "admissionDate": "2025-04-01"},
		{"id": "ST-1003", "tenantId": sid, "branchId": "BR-KHI-03", "branchName": "Karachi Clifton Campus", "wingId": "WNG-KHI-MID", "wingName": "Clifton Middle Wing", "rollNo": "0903", "fullName": "Omar Farooq Malik", "name": "Omar Farooq Malik", "grade": "Class 8-B", "section": "General", "gender": "Male", "dob": "2011-07-11", "bloodGroup": "B+", "guardianName": "Mrs. Fatima Malik", "guardian": "Mrs. Fatima Malik", "guardianRelation": "Mother", "guardianPhone": "+92 333 4455667", "phone": "+92 333 4455667", "guardianEmail": "fatima.malik@guardian.campus.edu", "feeAmount": 26000, "dueBakaya": 52000, "feeStatus": "OVERDUE", "attendance": "91.2%", "attendanceRate": "91.2%", "status": "Absent", "admissionDate": "2024-09-10"},
		{"id": "ST-1005", "tenantId": sid, "branchId": "BR-LHR-01", "branchName": "Lahore Main Campus", "wingId": "WNG-LHR-MON", "wingName": "Montessori & Early Years Wing", "rollNo": "0005", "fullName": "Hamza Bilal Qureshi", "name": "Hamza Bilal Qureshi", "grade": "Class KG-A", "section": "Early Years", "gender": "Male", "dob": "2020-01-19", "bloodGroup": "O+", "guardianName": "Bilal Qureshi", "guardian": "Bilal Qureshi", "guardianRelation": "Father", "guardianPhone": "+92 312 7766554", "phone": "+92 312 7766554", "guardianEmail": "bilal.q@parent.pk", "feeAmount": 22000, "dueBakaya": 66000, "feeStatus": "OVERDUE", "attendance": "89.0%", "attendanceRate": "89.0%", "status": "Present", "admissionDate": "2025-08-20"},
	}

	cols["teachers"] = []map[string]interface{}{
		{"id": "TCH-001", "tenantId": sid, "branchId": "BR-LHR-01", "branchName": "Lahore Main Campus", "wingId": "WNG-LHR-SNR", "wingName": "Senior & O-Level Wing", "empCode": "EMP-2021-01", "name": "Prof. Tariq Mehmood", "designation": "Senior Faculty", "department": "Mathematics", "subject": "Advanced Mathematics", "qualification": "Ph.D. Applied Mathematics", "classes": "Class 9, 10", "assignedGrade": "Class 10", "inchargeClass": "Class 10-A", "email": "tariq.math@campus.edu", "phone": "+92 311 9988776", "salary": "PKR 185,000", "basicSalary": 185000, "monthlySalary": 185000, "salaryStatus": "Disbursed", "salaryPaid": true, "status": "Active"},
		{"id": "TCH-002", "tenantId": sid, "branchId": "BR-ISB-02", "branchName": "Islamabad F-10 Campus", "wingId": "WNG-ISB-GRL", "wingName": "F-10 Girls Wing", "empCode": "EMP-2020-02", "name": "Dr. Sarah Jenkins", "designation": "Head of English", "department": "Humanities", "subject": "English Literature & Rhetoric", "qualification": "M.Phil Oxford University", "classes": "Class 9, 10", "assignedGrade": "Class 9", "inchargeClass": "Class 9-C", "email": "sarah.eng@campus.edu", "phone": "+92 300 7766554", "salary": "PKR 165,000", "basicSalary": 165000, "monthlySalary": 165000, "salaryStatus": "Disbursed", "salaryPaid": true, "status": "Active"},
		{"id": "TCH-003", "tenantId": sid, "branchId": "BR-LHR-01", "branchName": "Lahore Main Campus", "wingId": "WNG-LHR-SNR", "wingName": "Senior & O-Level Wing", "empCode": "EMP-2022-03", "name": "Prof. Rehan Alvi", "designation": "Senior Lecturer", "department": "Physics", "subject": "Physics & Quantum Mechanics", "qualification": "M.S. Nuclear Physics", "classes": "Class 10", "assignedGrade": "Class 10", "inchargeClass": "Class 10-A Science", "email": "rehan.phy@campus.edu", "phone": "+92 321 4455667", "salary": "PKR 155,000", "basicSalary": 155000, "monthlySalary": 155000, "salaryStatus": "Pending Arrears", "salaryPaid": false, "remainingSalaryArrears": 155000, "status": "Active"},
		{"id": "TCH-004", "tenantId": sid, "branchId": "BR-LHR-01", "branchName": "Lahore Main Campus", "wingId": "WNG-LHR-MON", "wingName": "Montessori & Early Years Wing", "empCode": "EMP-2023-04", "name": "Ms. Hira Naeem", "designation": "Montessori Coordinator", "department": "Early Years", "subject": "Phonics, Numbers & Art", "qualification": "M.Ed Montessori AMI", "classes": "Nursery, KG", "assignedGrade": "Nursery", "inchargeClass": "Nursery", "email": "hira.mont@campus.edu", "phone": "+92 333 1122334", "salary": "PKR 140,000", "basicSalary": 140000, "monthlySalary": 140000, "salaryStatus": "Pending Arrears", "salaryPaid": false, "remainingSalaryArrears": 280000, "status": "Active"},
		{"id": "TCH-005", "tenantId": sid, "branchId": "BR-LHR-01", "branchName": "Lahore Main Campus", "wingId": "WNG-LHR-SNR", "wingName": "Senior & O-Level Wing", "empCode": "EMP-2019-05", "name": "Engr. Bilal Hashmi", "designation": "STEM Chair", "department": "Computer Science", "subject": "Computer Science & AI", "qualification": "M.S. Computer Science", "classes": "Class 10", "assignedGrade": "Class 10", "inchargeClass": "Class 10-B", "email": "bilal.cs@campus.edu", "phone": "+92 312 9900112", "salary": "PKR 175,000", "basicSalary": 175000, "monthlySalary": 175000, "salaryStatus": "Disbursed", "salaryPaid": true, "status": "Active"},
	}

	cols["staff"] = []map[string]interface{}{
		{"id": "STF-101", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "empCode": "STF-2022-01", "name": "Muhammad Rizwan", "roleTitle": "Accountant / Fee Clerk", "department": "Accounts & Fee Desk", "phone": "+92 300 4455661", "shift": "Morning (07:30 AM - 03:30 PM)", "status": "ACTIVE", "attendanceStatus": "Present", "faceEnrolled": false, "liteEnabled": true},
		{"id": "STF-102", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "empCode": "STF-2021-02", "name": "Kamran Siddiqui", "roleTitle": "Admin Coordinator", "department": "Campus Administration", "phone": "+92 321 4401928", "shift": "Morning (07:30 AM - 03:30 PM)", "status": "ACTIVE", "attendanceStatus": "Present", "faceEnrolled": false, "liteEnabled": true},
		{"id": "STF-103", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "empCode": "STF-2020-03", "name": "Tariq Mehmood", "roleTitle": "Gate Security Supervisor", "department": "Campus Security", "phone": "+92 333 7718291", "shift": "Shift A (06:30 AM - 02:30 PM)", "status": "ACTIVE", "attendanceStatus": "Present", "faceEnrolled": false, "liteEnabled": true},
		{"id": "STF-104", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "empCode": "STF-2023-04", "name": "Nadia Parveen", "roleTitle": "Science Lab Assistant", "department": "Physics & Chemistry Lab", "phone": "+92 312 8890123", "shift": "Morning (08:00 AM - 02:30 PM)", "status": "ACTIVE", "attendanceStatus": "Absent", "faceEnrolled": false, "liteEnabled": true},
		{"id": "STF-105", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "empCode": "STF-2021-05", "name": "Rashid Ali", "roleTitle": "Senior Library Assistant", "department": "Central Library", "phone": "+92 302 6612390", "shift": "Morning (07:45 AM - 03:00 PM)", "status": "ACTIVE", "attendanceStatus": "Absent", "faceEnrolled": false, "liteEnabled": true},
		{"id": "STF-106", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "empCode": "STF-2022-06", "name": "Sajid Hussain", "roleTitle": "Transport & Gate Attendant", "department": "Fleet & Gate Operations", "phone": "+92 345 1199882", "shift": "Shift A (06:30 AM - 02:30 PM)", "status": "ACTIVE", "attendanceStatus": "Absent", "faceEnrolled": false, "liteEnabled": true},
	}

	cols["principals"] = []map[string]interface{}{
		{"id": "PRI-101", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "empCode": "DIR-001", "name": "Prof. Dr. Tahir Malik", "roleTitle": "Principal & Academic Director", "department": "Executive Directorate", "phone": "+92 300 9876543", "email": "principal@campus.edu", "shift": "Full Day (07:30 AM - 04:00 PM)", "status": "ACTIVE", "attendanceStatus": "Absent", "faceEnrolled": false, "liteEnabled": true},
		{"id": "PRI-102", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "empCode": "DIR-002", "name": "Prof. Ayesha Siddiqua", "roleTitle": "Vice Principal & Academics Head", "department": "Academic Administration", "phone": "+92 321 9876501", "email": "vice.principal@campus.edu", "shift": "Full Day (07:30 AM - 03:30 PM)", "status": "ACTIVE", "attendanceStatus": "Absent", "faceEnrolled": false, "liteEnabled": true},
	}

	cols["admissions"] = []map[string]interface{}{
		{"id": "ADM-2026-091", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR", "applicant": "Rayyan Kashif", "appliedFor": "Grade 9 Computer Science", "section": "Science", "fatherName": "Kashif Mehmood", "phone": "+92 300 5544332", "score": "91% Entrance Assessment", "status": "Interview Scheduled", "date": "Oct 14, 2026", "admissionFee": 25000, "tuitionFee": 22000},
		{"id": "ADM-2026-092", "tenantId": sid, "branchId": "BR-ISB-02", "wingId": "WNG-ISB-GRL", "applicant": "Zoya Daniyal", "appliedFor": "Grade 11 Pre-Medical", "section": "Pre-Medical A", "fatherName": "Daniyal Arshad", "phone": "+92 321 8877662", "score": "96% Matric Board Merit (Top 1%)", "status": "Approved", "date": "Oct 13, 2026", "admissionFee": 30000, "tuitionFee": 26000},
	}

	cols["fees"] = []map[string]interface{}{
		{"id": "FIN-1049", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR", "challanNo": "CH-2026-8801", "studentId": "ST-1001", "studentName": "Zayan Ahmed Khan", "rollNo": "1001", "grade": "Class 10-A", "month": "October 2026", "tuition": 26000, "labFee": 2500, "discount": 0, "total": 28500, "paidAmount": 28500, "status": "PAID", "paymentMode": "Raast Instant IBFT", "resourceReference": "RAAST-88401", "collectedBy": "Muhammad Rizwan", "collectorRole": "accountant", "paidDate": nowDate, "dueDate": nowDate},
		{"id": "FIN-1050", "tenantId": sid, "branchId": "BR-ISB-02", "wingId": "WNG-ISB-GRL", "challanNo": "CH-2026-8802", "studentId": "ST-1002", "studentName": "Amna Salman", "rollNo": "1102", "grade": "Class 9-C", "month": "October 2026", "tuition": 23500, "labFee": 2500, "discount": 0, "total": 26000, "paidAmount": 0, "status": "PENDING", "paymentMode": "Pending", "resourceReference": "", "collectedBy": "", "collectorRole": "accountant", "paidDate": "", "dueDate": nowDate},
		{"id": "FEE-8803", "tenantId": sid, "branchId": "BR-KHI-03", "wingId": "WNG-KHI-MID", "challanNo": "CH-2026-8803", "studentId": "ST-1003", "studentName": "Omar Farooq Malik", "rollNo": "0903", "grade": "Class 8-B", "month": "October 2026", "tuition": 24000, "labFee": 2000, "discount": 0, "total": 26000, "paidAmount": 0, "status": "OVERDUE", "paymentMode": "Pending", "resourceReference": "", "collectedBy": "", "collectorRole": "accountant", "paidDate": "", "dueDate": nowDate},
	}

	cols["attendance"] = []map[string]interface{}{
		{"id": "ATT-2026-01", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR", "memberCategory": "student", "studentId": "ST-1001", "rollNo": "1001", "studentName": "Zayan Ahmed Khan", "grade": "Class 10-A", "status": "Present", "date": nowDate, "checkInTime": "07:54 AM", "punchType": "IN", "verificationMode": "face_camera", "confidenceScore": 96, "verifiedBy": "Main Gate Camera 01", "markedByRole": "owner"},
		{"id": "ATT-2026-02", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR", "memberCategory": "student", "studentId": "ST-1004", "rollNo": "1004", "studentName": "Fatima Zahra Abbasi", "grade": "Class 10-A", "status": "Present", "date": nowDate, "checkInTime": "07:57 AM", "punchType": "IN", "verificationMode": "face_camera", "confidenceScore": 95, "verifiedBy": "Main Gate Camera 01", "markedByRole": "owner"},
	}

	cols["portalUsers"] = []map[string]interface{}{
		{"id": "USR-601", "tenantId": sid, "name": "Prof. Dr. Tahir Malik", "email": "principal@campus.edu", "role": "principal", "status": "Active", "staffIdOrRoll": "PRI-101", "linkedEntity": "Academic Directorate & Examination Council", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR"},
		{"id": "USR-602", "tenantId": sid, "name": "Prof. Ayesha Siddiqua", "email": "viceprincipal@campus.edu.pk", "role": "principal", "status": "Active", "staffIdOrRoll": "PRI-102", "linkedEntity": "Islamabad F-10 Campus Directorate", "branchId": "BR-ISB-02", "wingId": "WNG-ISB-SNR"},
		{"id": "USR-501", "tenantId": sid, "name": "Muhammad Rizwan", "email": "accountant@campus.edu", "role": "accountant", "status": "Active", "staffIdOrRoll": "ACC-001", "linkedEntity": "Lahore Fee Counter, Challans & Daily Closing Desk", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR"},
		{"id": "USR-801", "tenantId": sid, "name": "Prof. Tariq Mehmood", "email": "tariq.math@campus.edu", "role": "teacher", "status": "Active", "staffIdOrRoll": "TCH-001", "linkedEntity": "Grade 10-A Mathematics", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR"},
		{"id": "USR-901", "tenantId": sid, "name": "Zayan Ahmed Khan", "email": "zayan.1001@student.campus.edu", "role": "student", "status": "Active", "staffIdOrRoll": "ST-1001", "linkedEntity": "Roll #1001 (Grade 10-A)", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR"},
		{"id": "USR-701", "tenantId": sid, "name": "Tariq Ahmed Khan", "email": "tariq.khan@guardian.campus.edu", "role": "parent", "status": "Active", "staffIdOrRoll": "GRD-701", "linkedEntity": "ST-1001", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR"},
	}

	cols["liveRooms"] = []map[string]interface{}{
		{
			"id": "ROOM-DEMO-01", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR",
			"title": "Class 10-A Advanced Mathematics Live Studio", "subject": "Advanced Mathematics", "grade": "Class 10-A",
			"teacherId": "TCH-001", "teacherName": "Prof. Tariq Mehmood", "hostName": "Prof. Tariq Mehmood",
			"deliveryMode": "hybrid", "status": "SCHEDULED", "startedAt": "",
			"whiteboardState": map[string]interface{}{"strokes": []interface{}{}},
		},
	}

	cols["auditLogs"] = []map[string]interface{}{
		{"id": "AUD-2026-901", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "timestamp": "2026-10-24 11:45:20", "operatorName": "Dr. Tahir Malik", "operatorRole": "Principal", "actionType": "Fee Waiver / Concession", "category": "Financial", "entityId": "ST-1008", "entityDescription": "Mustafa Ali Shah (Class 10-A, Roll #1008)", "details": "Authorized 20% sibling hardship concession on monthly tuition (PKR 28,500 to PKR 22,800).", "severity": "Authorized Override", "verifiedBy": "Board of Governors Audit Committee", "ipAddress": "192.168.10.4 (Principal Office)"},
		{"id": "AUD-2026-902", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "timestamp": "2026-10-24 10:15:00", "operatorName": "Prof. Tariq Mehmood", "operatorRole": "Examination Dean", "actionType": "Mark Moderation Lock", "category": "Academic", "entityId": "EXM-MAT-10A", "entityDescription": "Terminal Mathematics Assessment Class 10-A", "details": "Moderation applied for Question 4 grading curve (+2 marks standard error).", "severity": "Normal Audit", "verifiedBy": "Controller of Examinations", "ipAddress": "192.168.10.15 (Faculty Lab)"},
		{"id": "AUD-2026-903", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "timestamp": "2026-10-23 16:30:12", "operatorName": "Ch. Aslam Javed", "operatorRole": "Accounts Controller", "actionType": "Fee Voucher Deletion", "category": "Financial", "entityId": "CH-2026-8809", "entityDescription": "Duplicate Challan generated for Hamza Bilal (Roll #1003)", "details": "Voided duplicate tuition voucher #CH-2026-8809.", "severity": "Compliance Flag", "verifiedBy": "External Chartered Auditor", "ipAddress": "192.168.10.22 (Bursar Counter)"},
	}

	cols["reconciliations"] = []map[string]interface{}{
		{"id": "REC-2026-W42", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR", "date": "2026-10-24", "counterCashReceived": 342000, "bankDepositedMeezan": 855000, "bankDepositedHBL": 620000, "onlineDigitalKuickPay": 418000, "totalSystemBilled": 2235000, "actualCollected": 2235000, "varianceAmount": 0, "reconciliationStatus": "Balanced & Cleared", "cashierName": "Muhammad Rizwan (Senior Bursar)", "verifiedByAuditor": "External Audit Partner", "submittedByRole": "accountant", "ownerApprovalStatus": "Verified & Approved by Owner", "approvedBy": "School Owner Executive"},
	}

	cols["pettyVouchers"] = []map[string]interface{}{}
	cols["paymentGateways"] = getDefaultSchoolPaymentGatewaysDemoGo(sid)
	cols["paymentTransactions"] = []map[string]interface{}{
		{
			"id": "PTX-DEMO-101", "tenantId": sid, "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SNR",
			"txnRef": "TXN-88401", "challanNo": "CH-2026-8801", "studentId": "ST-1001", "studentName": "Zayan Ahmed Khan",
			"rollNo": "1001", "grade": "Class 10-A", "gatewayId": "PGW-" + sanitizeDemoTenantSlugGo(sid) + "-raast",
			"providerKey": "raast", "gatewayName": "Raast Instant IBFT", "baseAmount": 28500, "gatewayFee": 0,
			"totalAmount": 28500, "currency": "PKR", "status": "VERIFIED", "verificationMode": "slip_review",
			"proofReference": "RAAST-88401", "submittedByName": "Tariq Ahmed Khan", "submittedByRole": "parent",
			"verifiedBy": "Muhammad Rizwan", "verifiedAt": nowDate, "createdAt": nowDate,
		},
	}

	for _, emptyCol := range []string{
		"expenses", "exams", "results", "timetables", "homework", "homeworkSubmissions",
		"studyMaterials", "messages", "leaves", "concessions", "complaints", "lessonPlans",
		"substitutions", "masterInvoices", "promissoryBonds", "announcements", "faceProfiles",
		"fingerprintProfiles", "hardwareDevices", "printVerifications", "qrScanLogs",
		"academicDocIssuances", "transportRoutes", "libraryBooks", "libraryCirculation",
		"hostelRooms", "payroll", "alumni", "visitorPasses", "medicalRecords",
		"disciplinaryIncidents", "assets", "stockLogs", "events", "campusFeed",
		"inspections", "syllabus", "promotionLogs",
	} {
		cols[emptyCol] = []map[string]interface{}{}
	}

	livePolicy := getDefaultLiveClassPolicyDemoGo()
	objects := map[string]interface{}{
		"workspace": map[string]interface{}{
			"tenantId":   sid,
			"schoolName": "Al-Huda International Academy",
			"settingsForm": map[string]interface{}{
				"schoolName": "Al-Huda International Academy",
				"city":       "Lahore",
				"phone":      "+92 42 35761201",
				"currency":   "PKR",
			},
			"tableSchemas": map[string]interface{}{},
		},
		"printBranding":     nil,
		"gatewaySettings":   getDefaultSchoolGatewaySettingsDemoGo(),
		"attendancePolicy":  getDefaultAttendancePolicyDemoGo(),
		"livePolicy":        livePolicy,
		"qrScannerAccess":   getDefaultQrScannerAccessPolicyGo(),
		"academicDocPolicy": getDefaultAcademicDocPolicyDemoGo(),
		"complianceProfile": getDefaultComplianceProfileDemoGo(),
		"tableSchemas":      map[string]interface{}{},
	}

	return cols, objects, livePolicy
}

func pruneExpiredDemoLocked(nowMs int64) {
	for sid, sess := range demoSessionsGo {
		if sess == nil || sess.EXP <= nowMs {
			delete(demoSessionsGo, sid)
		}
	}
	windowMs := int64(demoRateWindow / time.Millisecond)
	for ipKey, bucket := range demoRateBucketsGo {
		if bucket == nil {
			delete(demoRateBucketsGo, ipKey)
			continue
		}
		kept := bucket.Timestamps[:0]
		for _, ts := range bucket.Timestamps {
			if nowMs-ts < windowMs {
				kept = append(kept, ts)
			}
		}
		bucket.Timestamps = kept
		if len(bucket.Timestamps) == 0 && nowMs-bucket.LastStartAt > windowMs {
			delete(demoRateBucketsGo, ipKey)
		}
	}
}

func signDemoTokenGo(p demoTokenPayloadGo) string {
	raw, _ := json.Marshal(p)
	bodyB64 := base64.RawURLEncoding.EncodeToString(raw)
	mac := hmac.New(sha256.New, demoHMACKeyGo())
	_, _ = mac.Write([]byte(bodyB64))
	macB64 := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return demoTokenPrefix + bodyB64 + "." + macB64
}

func verifyDemoTokenGo(rawToken string) (demoTokenPayloadGo, string, bool) {
	raw := strings.TrimSpace(rawToken)
	if !strings.HasPrefix(raw, demoTokenPrefix) {
		return demoTokenPayloadGo{}, "DEMO_TOKEN_INVALID", false
	}
	parts := strings.Split(raw, ".")
	if len(parts) != 3 {
		return demoTokenPayloadGo{}, "DEMO_TOKEN_INVALID", false
	}
	bodyB64 := parts[1]
	macB64 := parts[2]
	mac := hmac.New(sha256.New, demoHMACKeyGo())
	_, _ = mac.Write([]byte(bodyB64))
	expectedMac := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if len(macB64) != len(expectedMac) || !hmac.Equal([]byte(macB64), []byte(expectedMac)) {
		return demoTokenPayloadGo{}, "DEMO_TOKEN_INVALID", false
	}
	decodedBytes, err := base64.RawURLEncoding.DecodeString(bodyB64)
	if err != nil {
		return demoTokenPayloadGo{}, "DEMO_TOKEN_INVALID", false
	}
	var payload demoTokenPayloadGo
	if err := json.Unmarshal(decodedBytes, &payload); err != nil || payload.SID == "" || payload.EXP == 0 {
		return demoTokenPayloadGo{}, "DEMO_TOKEN_INVALID", false
	}
	nowMs := demoNowFn().UnixMilli()
	if nowMs >= payload.EXP {
		demoMu.Lock()
		delete(demoSessionsGo, payload.SID)
		demoMu.Unlock()
		return payload, "DEMO_SESSION_EXPIRED", false
	}
	return payload, "", true
}

func extractDemoTokenGo(r *http.Request) string {
	if r == nil {
		return ""
	}
	if tok := strings.TrimSpace(r.Header.Get("X-SCS-Demo-Token")); tok != "" {
		return tok
	}
	if tok := strings.TrimSpace(r.URL.Query().Get("demoToken")); tok != "" {
		return tok
	}
	authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(authHeader, "Demo ") {
		return strings.TrimSpace(authHeader[5:])
	}
	return ""
}

func ensureInMemoryDemoSessionGo(p demoTokenPayloadGo) *demoSessionGo {
	demoMu.Lock()
	defer demoMu.Unlock()
	if sess, ok := demoSessionsGo[p.SID]; ok && sess != nil {
		return sess
	}
	planID := "starter"
	if validDemoPlansGo[strings.ToLower(strings.TrimSpace(p.PlanID))] {
		planID = strings.ToLower(strings.TrimSpace(p.PlanID))
	}
	role := "owner"
	if validDemoRolesGo[strings.ToLower(strings.TrimSpace(p.Role))] {
		role = strings.ToLower(strings.TrimSpace(p.Role))
	}
	cols, objs, pol := createInitialSchoolDemoCollectionsGo(p.SID)
	sess := &demoSessionGo{
		SID:         p.SID,
		Suite:       normalizeDemoSuiteGo(p.Suite),
		PlanID:      planID,
		Role:        role,
		IPHash:      p.IPHash,
		IAT:         p.IAT,
		EXP:         p.EXP,
		Collections: cols,
		Objects:     objs,
		LivePolicy:  pol,
	}
	demoSessionsGo[p.SID] = sess
	return sess
}

func isDemoBlockedPathGo(pathname, method, contentType string) (bool, string) {
	p := strings.ToLower(strings.TrimSpace(pathname))
	m := strings.ToUpper(strings.TrimSpace(method))
	ct := strings.ToLower(strings.TrimSpace(contentType))
	isReadMethod := m == http.MethodGet || m == http.MethodHead || m == http.MethodOptions

	// Strictly School-only Demo API allowlist (read & write non-school routes blocked)
	if strings.HasPrefix(p, "/api/public/demo/") {
		return false, ""
	}
	if isReadMethod && (p == "/api/health" || p == "/api/public/business-plan-matrix" || p == "/api/public/business-types" || p == "/api/public/plans") {
		return false, ""
	}
	if p != "/api/school" && !strings.HasPrefix(p, "/api/school/") {
		return true, "Only School ERP API routes are enabled inside the Live Demo sandbox."
	}

	// Within /api/school/*: allow read-only gateways/transactions/schedules; block uploads, gateway mutations & external dispatches
	if strings.Contains(p, "/recordings/upload") || strings.Contains(p, "/upload") || (!isReadMethod && strings.Contains(ct, "multipart/form-data")) {
		return true, "Persistent file uploads are disabled in Live Demo."
	}
	if !isReadMethod && (strings.HasPrefix(p, "/api/school/payment-gateways") ||
		strings.HasPrefix(p, "/api/school/payment-transactions/checkout") ||
		strings.HasPrefix(p, "/api/school/payment-transactions/verify") ||
		strings.HasPrefix(p, "/api/school/webhooks") ||
		strings.HasPrefix(p, "/api/school/reminders/dispatch") ||
		strings.HasPrefix(p, "/api/school/fees/reminders/dispatch") ||
		strings.HasPrefix(p, "/api/school/attendance/alert-parents") ||
		strings.HasPrefix(p, "/api/school/library-circulation/remind") ||
		strings.HasPrefix(p, "/api/school/whatsapp") ||
		strings.HasPrefix(p, "/api/school/sms") ||
		strings.HasPrefix(p, "/api/school/email")) {
		return true, "Live payment gateways, webhooks, and external SMS/Email dispatch are disabled in Live Demo."
	}
	return false, ""
}

func demoUnescapeSegGo(seg string) string {
	if unesc, err := url.PathUnescape(seg); err == nil {
		return unesc
	}
	return seg
}

func demoMakeIDGo(prefix string) string {
	ts := strconv.FormatInt(demoNowFn().UnixMilli(), 10)
	if len(ts) > 6 {
		ts = ts[len(ts)-6:]
	}
	return prefix + "-" + ts + "-" + randomHexToken(2)
}

func handleDemoSchoolMuxGo(w http.ResponseWriter, r *http.Request, sess *demoSessionGo) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	phase3CORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	subPath := strings.TrimPrefix(r.URL.Path, "/api/school")
	subPath = strings.Trim(subPath, "/")
	parts := []string{}
	for _, seg := range strings.Split(subPath, "/") {
		if strings.TrimSpace(seg) != "" {
			parts = append(parts, seg)
		}
	}
	colKeyRaw := "workspace"
	if len(parts) > 0 {
		colKeyRaw = strings.ToLower(parts[0])
	}
	itemID := ""
	if len(parts) > 1 {
		itemID = demoUnescapeSegGo(parts[1])
	}
	method := strings.ToUpper(r.Method)

	sess.Mu.Lock()
	defer sess.Mu.Unlock()

	if sess.Collections == nil || sess.Objects == nil {
		cols, objs, pol := createInitialSchoolDemoCollectionsGo(sess.SID)
		if sess.Collections == nil {
			sess.Collections = cols
		}
		if sess.Objects == nil {
			sess.Objects = objs
		}
		if sess.LivePolicy == nil {
			sess.LivePolicy = pol
		}
	}

	reqRole := strings.ToLower(strings.TrimSpace(r.Header.Get("X-User-Role")))
	if reqRole == "" {
		reqRole = sess.Role
	}
	if reqRole == "" {
		reqRole = "owner"
	}
	isOwner := demoOwnerRolesGo[reqRole]
	actorName := strings.TrimSpace(r.Header.Get("X-User-Name"))
	if actorName == "" {
		if isOwner {
			actorName = "School Owner"
		} else {
			actorName = reqRole
		}
	}

	ensureList := func(name string) []map[string]interface{} {
		list, ok := sess.Collections[name]
		if !ok || list == nil {
			list = []map[string]interface{}{}
			sess.Collections[name] = list
		}
		return list
	}

	// 1. Portal profile & hybrid sync status
	if colKeyRaw == "my-portal-profile" {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":      true,
			"sandbox": true,
			"demoId":  sess.SID,
			"profile": map[string]interface{}{
				"id":       "usr-demo-" + sess.Role,
				"role":     reqRole,
				"tenantId": sess.SID,
				"demoId":   sess.SID,
				"planId":   sess.PlanID,
			},
		})
		return
	}

	if colKeyRaw == "sync-status" || colKeyRaw == "sync-now" {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":        true,
			"sandbox":   true,
			"ephemeral": true,
			"tenantId":  sess.SID,
			"mode":      "DEMO_EPHEMERAL_MEMORY",
			"pushed":    0,
			"pulled":    0,
			"conflicts": 0,
			"summary": map[string]interface{}{
				"pendingTotal":    0,
				"retryQueueCount": 0,
				"conflictCount":   0,
			},
			"targets": map[string]interface{}{
				"sqliteConnected":   false,
				"postgresConnected": false,
				"firebaseConnected": false,
			},
		})
		return
	}

	// 2. Workspace & Print Branding
	if colKeyRaw == "workspace" {
		sub := ""
		if len(parts) > 1 {
			sub = strings.ToLower(parts[1])
		}
		if sub == "normalized-summary" {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok":       true,
				"sandbox":  true,
				"tenantId": sess.SID,
				"summary": map[string]interface{}{
					"timetablesCount":         len(ensureList("timetables")),
					"transportRoutesCount":    len(ensureList("transportRoutes")),
					"libraryBooksCount":       len(ensureList("libraryBooks")),
					"libraryCirculationCount": len(ensureList("libraryCirculation")),
					"hostelRoomsCount":        len(ensureList("hostelRooms")),
					"payrollCount":            len(ensureList("payroll")),
					"expensesCount":           len(ensureList("expenses")),
					"alumniCount":             len(ensureList("alumni")),
					"visitorPassesCount":      len(ensureList("visitorPasses")),
				},
			})
			return
		}
		if sub == "migrate-normalized" {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok":       true,
				"sandbox":  true,
				"tenantId": sess.SID,
				"migrated": map[string]interface{}{"ok": true, "sandbox": true},
			})
			return
		}
		ws := cloneDemoMapGo(asDemoMapGo(sess.Objects["workspace"]))
		schemas := cloneDemoMapGo(asDemoMapGo(sess.Objects["tableSchemas"]))
		if method == http.MethodGet || method == http.MethodHead {
			ws["tenantId"] = sess.SID
			ws["tableSchemas"] = schemas
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok":        true,
				"sandbox":   true,
				"tenantId":  sess.SID,
				"workspace": ws,
			})
			return
		}
		b := decodeJSONBodyMapGo(r)
		for k, v := range b {
			ws[k] = v
		}
		ws["tenantId"] = sess.SID
		ws["updatedAt"] = demoNowFn().UTC().Format(time.RFC3339)
		if ts, ok := b["tableSchemas"].(map[string]interface{}); ok {
			merged := asDemoMapGo(sess.Objects["tableSchemas"])
			for k, v := range ts {
				merged[k] = v
			}
			sess.Objects["tableSchemas"] = merged
		}
		if pb, hasPB := b["printBranding"]; hasPB {
			sess.Objects["printBranding"] = pb
		}
		sess.Objects["workspace"] = ws
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":        true,
			"sandbox":   true,
			"ephemeral": true,
			"tenantId":  sess.SID,
			"workspace": ws,
		})
		return
	}

	if colKeyRaw == "print-branding" {
		ws := asDemoMapGo(sess.Objects["workspace"])
		schoolName, _ := ws["schoolName"].(string)
		if schoolName == "" {
			schoolName = "Al-Huda International Academy"
		}
		if method == http.MethodGet || method == http.MethodHead {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok":            true,
				"sandbox":       true,
				"tenantId":      sess.SID,
				"schoolName":    schoolName,
				"printBranding": sess.Objects["printBranding"],
			})
			return
		}
		if method == http.MethodDelete {
			sess.Objects["printBranding"] = nil
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok": true, "sandbox": true, "ephemeral": true, "tenantId": sess.SID, "reset": true,
			})
			return
		}
		b := decodeJSONBodyMapGo(r)
		incoming := b
		if nested, ok := b["printBranding"].(map[string]interface{}); ok {
			incoming = nested
		}
		saved := cloneDemoMapGo(incoming)
		saved["updatedAt"] = demoNowFn().UTC().Format(time.RFC3339)
		sess.Objects["printBranding"] = saved
		if sn, ok := saved["schoolName"].(string); ok && strings.TrimSpace(sn) != "" {
			ws["schoolName"] = sn
			sess.Objects["workspace"] = ws
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":            true,
			"sandbox":       true,
			"ephemeral":     true,
			"tenantId":      sess.SID,
			"printBranding": saved,
		})
		return
	}

	// 3. Dynamic Table Schemas
	if colKeyRaw == "table-schemas" {
		schemas := asDemoMapGo(sess.Objects["tableSchemas"])
		sess.Objects["tableSchemas"] = schemas
		if method == http.MethodGet || method == http.MethodHead {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "schemas": schemas})
			return
		}
		tableID := itemID
		if tableID == "" {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "schemas": schemas})
			return
		}
		if _, exists := schemas[tableID]; !exists {
			schemas[tableID] = map[string]interface{}{
				"tableId":               tableID,
				"customTitle":           "",
				"hiddenColumns":         []interface{}{},
				"hiddenColumnLabels":    []interface{}{},
				"hiddenFormFields":      []interface{}{},
				"renamedHeaders":        map[string]interface{}{},
				"renamedHeadersByLabel": map[string]interface{}{},
				"customColumns":         []interface{}{},
				"customRows":            []interface{}{},
				"customCells":           map[string]interface{}{},
				"cellMeta":              map[string]interface{}{},
			}
		}
		tSchema := asDemoMapGo(schemas[tableID])
		sub2 := ""
		if len(parts) > 2 {
			sub2 = strings.ToLower(parts[2])
		}
		if sub2 == "columns" && len(parts) > 3 && method == http.MethodDelete {
			colID := demoUnescapeSegGo(parts[3])
			kept := []interface{}{}
			if colsSlice, ok := tSchema["customColumns"].([]interface{}); ok {
				for _, c := range colsSlice {
					cm := asDemoMapGo(c)
					if idStr, _ := cm["id"].(string); idStr != colID {
						kept = append(kept, c)
					}
				}
			}
			tSchema["customColumns"] = kept
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "schema": tSchema, "schemas": schemas})
			return
		}
		if sub2 == "rows" {
			rowKey := demoMakeIDGo("ROW")
			if len(parts) > 3 {
				rowKey = demoUnescapeSegGo(parts[3])
			}
			b := decodeJSONBodyMapGo(r)
			rowsSlice, _ := tSchema["customRows"].([]interface{})
			if method == http.MethodPost {
				newRow := map[string]interface{}{
					"rowKey":          rowKey,
					"rowLabel":        b["rowLabel"],
					"values":          asDemoMapGo(b["values"]),
					"submittedByName": actorName,
					"submittedByRole": reqRole,
					"createdAt":       demoNowFn().UTC().Format(time.RFC3339),
				}
				tSchema["customRows"] = append([]interface{}{newRow}, rowsSlice...)
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "row": newRow, "schema": tSchema, "schemas": schemas})
				return
			}
			if method == http.MethodPut {
				updated := make([]interface{}, 0, len(rowsSlice))
				for _, raw := range rowsSlice {
					rm := cloneDemoMapGo(asDemoMapGo(raw))
					if rk, _ := rm["rowKey"].(string); rk == rowKey {
						for k, v := range b {
							rm[k] = v
						}
						rm["rowKey"] = rowKey
					}
					updated = append(updated, rm)
				}
				tSchema["customRows"] = updated
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "schema": tSchema, "schemas": schemas})
				return
			}
			if method == http.MethodDelete {
				filtered := make([]interface{}, 0, len(rowsSlice))
				for _, raw := range rowsSlice {
					rm := asDemoMapGo(raw)
					if rk, _ := rm["rowKey"].(string); rk != rowKey {
						filtered = append(filtered, raw)
					}
				}
				tSchema["customRows"] = filtered
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "schema": tSchema, "schemas": schemas})
				return
			}
		}
		if sub2 == "cells" && len(parts) > 4 && method == http.MethodDelete {
			rk := demoUnescapeSegGo(parts[3])
			ck := demoUnescapeSegGo(parts[4])
			cells := asDemoMapGo(tSchema["customCells"])
			if rowCells, ok := cells[rk].(map[string]interface{}); ok {
				delete(rowCells, ck)
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "schema": tSchema, "schemas": schemas})
			return
		}
		if method == http.MethodDelete {
			delete(schemas, tableID)
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "deleted": tableID, "schemas": schemas})
			return
		}
		if method == http.MethodPut {
			b := decodeJSONBodyMapGo(r)
			for k, v := range b {
				tSchema[k] = v
			}
			tSchema["tableId"] = tableID
			schemas[tableID] = tSchema
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "schema": tSchema, "schemas": schemas})
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "schemas": schemas})
		return
	}

	// 4. Governance & Access Control Policies
	if colKeyRaw == "qr-scanner" && len(parts) > 1 && strings.ToLower(parts[1]) == "access" {
		current := asDemoMapGo(sess.Objects["qrScannerAccess"])
		if len(current) == 0 {
			current = getDefaultQrScannerAccessPolicyGo()
		}
		if method == http.MethodGet || method == http.MethodHead {
			rolesMap := asDemoMapGo(current["roles"])
			roleCfg := asDemoMapGo(rolesMap[reqRole])
			if len(roleCfg) == 0 {
				roleCfg = map[string]interface{}{"enabled": isOwner}
			}
			allowed := isOwner || asDemoBoolGo(roleCfg["enabled"])
			perms := roleCfg
			if isOwner {
				perms = asDemoMapGo(rolesMap["owner"])
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok": true, "sandbox": true, "tenantId": sess.SID, "allowed": allowed, "permissions": perms, "policy": current,
			})
			return
		}
		if !isOwner {
			writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{"ok": false, "error": "ROLE_FORBIDDEN", "message": "Only School Owner can modify QR scanner access."})
			return
		}
		b := decodeJSONBodyMapGo(r)
		next := cloneDemoMapGo(current)
		rolesMap := cloneDemoMapGo(asDemoMapGo(current["roles"]))
		for k, v := range b {
			if k == "roles" {
				if inRoles, ok := v.(map[string]interface{}); ok {
					for rk, rv := range inRoles {
						rolesMap[rk] = rv
					}
				}
			} else {
				next[k] = v
			}
		}
		next["roles"] = rolesMap
		next["updatedBy"] = actorName
		next["updatedAt"] = demoNowFn().UTC().Format(time.RFC3339)
		sess.Objects["qrScannerAccess"] = next
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "tenantId": sess.SID, "policy": next})
		return
	}

	if colKeyRaw == "print-verifications" {
		list := ensureList("printVerifications")
		if method == http.MethodGet || method == http.MethodHead {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "verifications": list, "scanLogs": ensureList("qrScanLogs")})
			return
		}
		if len(parts) > 2 && strings.ToLower(parts[2]) == "revoke" && itemID != "" {
			b := decodeJSONBodyMapGo(r)
			var matched map[string]interface{}
			for i, p := range list {
				idStr, _ := p["id"].(string)
				pStr, _ := p["printId"].(string)
				if idStr == itemID || pStr == itemID {
					list[i]["status"] = "REVOKED"
					reason, _ := b["reason"].(string)
					if reason == "" {
						reason = "Revoked in Demo"
					}
					list[i]["revokeReason"] = reason
					list[i]["revokedBy"] = actorName
					list[i]["revokedAt"] = demoNowFn().UTC().Format(time.RFC3339)
					matched = list[i]
					break
				}
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "verification": matched})
			return
		}
		b := decodeJSONBodyMapGo(r)
		pID, _ := b["printId"].(string)
		if pID == "" {
			pID = demoMakeIDGo("PRT")
		}
		qrToken, _ := b["qrToken"].(string)
		if qrToken == "" {
			qrToken = "SCS|" + pID + "|DEMO"
		}
		rec := cloneDemoMapGo(b)
		rec["id"] = demoMakeIDGo("PV")
		rec["printId"] = pID
		rec["tenantId"] = sess.SID
		rec["status"] = "ACTIVE"
		rec["scanCount"] = 0
		rec["generatedBy"] = actorName
		rec["generatedByRole"] = reqRole
		rec["qrToken"] = qrToken
		rec["printedAt"] = demoNowFn().UTC().Format(time.RFC3339)
		sess.Collections["printVerifications"] = append([]map[string]interface{}{rec}, list...)
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "verification": rec})
		return
	}

	if colKeyRaw == "qr-verify" {
		b := decodeJSONBodyMapGo(r)
		code, _ := b["code"].(string)
		if code == "" {
			code, _ = b["qrToken"].(string)
		}
		code = strings.TrimSpace(code)
		verifications := ensureList("printVerifications")
		var matched map[string]interface{}
		for i, v := range verifications {
			pID, _ := v["printId"].(string)
			qTok, _ := v["qrToken"].(string)
			if (pID != "" && (pID == code || strings.Contains(code, pID))) || (qTok != "" && qTok == code) {
				verifications[i]["scanCount"] = int(asDemoFloatGo(verifications[i]["scanCount"])) + 1
				verifications[i]["lastScannedAt"] = demoNowFn().UTC().Format(time.RFC3339)
				matched = verifications[i]
				break
			}
		}
		verdict := "UNREGISTERED_OR_DEMO"
		isReal := false
		if matched != nil {
			if st, _ := matched["status"].(string); st == "REVOKED" {
				verdict = "REVOKED"
			} else {
				verdict = "VERIFIED_AUTHENTIC"
				isReal = true
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "sandbox": true, "verdict": verdict, "isReal": isReal, "verification": matched,
			"scanLog": map[string]interface{}{"id": demoMakeIDGo("QSL"), "scannedCode": code, "verdict": verdict, "createdAt": demoNowFn().UTC().Format(time.RFC3339)},
		})
		return
	}

	if colKeyRaw == "barcode-lookup" {
		q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("code")))
		if q == "" {
			q = strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
		}
		var matchObj interface{}
		for _, s := range ensureList("students") {
			idStr, _ := s["id"].(string)
			rollStr, _ := s["rollNo"].(string)
			if q != "" && (strings.ToLower(idStr) == q || strings.ToLower(rollStr) == q) {
				matchObj = map[string]interface{}{"type": "student", "record": s}
				break
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "match": matchObj})
		return
	}

	if colKeyRaw == "academic-docs" {
		policy := asDemoMapGo(sess.Objects["academicDocPolicy"])
		if len(policy) == 0 {
			policy = getDefaultAcademicDocPolicyDemoGo()
		}
		effFor := func(roleKey string) map[string]interface{} {
			if isOwner {
				return map[string]interface{}{"isOwner": true, "canIssueResultCard": true, "canIssueMarksheet": true, "canCustomize": true, "canDelegateAccess": true}
			}
			roleAccessMap := asDemoMapGo(policy["roleAccess"])
			rp := asDemoMapGo(roleAccessMap[roleKey])
			return map[string]interface{}{
				"isOwner":            false,
				"canIssueResultCard": asDemoBoolGo(rp["canIssueResultCard"]),
				"canIssueMarksheet":  asDemoBoolGo(rp["canIssueMarksheet"]),
				"canCustomize":       asDemoBoolGo(rp["canCustomize"]),
				"canDelegateAccess":  false,
			}
		}
		sub := ""
		if len(parts) > 1 {
			sub = strings.ToLower(parts[1])
		}
		if sub == "policy" {
			if method == http.MethodGet || method == http.MethodHead {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "policy": policy, "effective": effFor(reqRole)})
				return
			}
			b := decodeJSONBodyMapGo(r)
			if _, hasRA := b["roleAccess"]; hasRA && !isOwner {
				writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{"ok": false, "error": "ROLE_FORBIDDEN", "message": "Only School Owner can grant or revoke Result Card / Marksheet access."})
				return
			}
			nextPolicy := cloneDemoMapGo(policy)
			for k, v := range b {
				if subMap, isMap := v.(map[string]interface{}); isMap {
					existingSub := cloneDemoMapGo(asDemoMapGo(nextPolicy[k]))
					for sk, sv := range subMap {
						existingSub[sk] = sv
					}
					nextPolicy[k] = existingSub
				} else {
					nextPolicy[k] = v
				}
			}
			sess.Objects["academicDocPolicy"] = nextPolicy
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "tenantId": sess.SID, "policy": nextPolicy, "effective": effFor(reqRole)})
			return
		}
		issuances := ensureList("academicDocIssuances")
		if sub == "issuances" && len(parts) > 3 && strings.ToLower(parts[3]) == "release" {
			targetID := demoUnescapeSegGo(parts[2])
			b := decodeJSONBodyMapGo(r)
			rel := asDemoBoolGo(b["releasedToFamily"])
			for i, d := range issuances {
				if idStr, _ := d["id"].(string); idStr == targetID {
					issuances[i]["releasedToFamily"] = rel
					break
				}
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "id": targetID, "releasedToFamily": rel})
			return
		}
		if sub == "issuances" && (method == http.MethodGet || method == http.MethodHead) {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "issuances": issuances})
			return
		}
		if sub == "issue" && method == http.MethodPost {
			b := decodeJSONBodyMapGo(r)
			prefix := "RC"
			if dt, _ := b["docType"].(string); dt == "marksheet" {
				prefix = "DMC"
			}
			rec := cloneDemoMapGo(b)
			rec["id"] = demoMakeIDGo(prefix)
			rec["tenantId"] = sess.SID
			rec["issuedByRole"] = reqRole
			rec["issuedByName"] = actorName
			rec["releasedToFamily"] = isOwner && asDemoBoolGo(b["releasedToFamily"])
			rec["createdAt"] = demoNowFn().UTC().Format(time.RFC3339)
			sess.Collections["academicDocIssuances"] = append([]map[string]interface{}{rec}, issuances...)
			writeAPIJSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "issuance": rec})
			return
		}
	}

	if colKeyRaw == "compliance-profile" {
		current := asDemoMapGo(sess.Objects["complianceProfile"])
		if len(current) == 0 {
			current = getDefaultComplianceProfileDemoGo()
		}
		if method == http.MethodGet || method == http.MethodHead {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "profile": current})
			return
		}
		b := decodeJSONBodyMapGo(r)
		next := cloneDemoMapGo(current)
		sso := cloneDemoMapGo(asDemoMapGo(current["ssoProviders"]))
		for k, v := range b {
			if k == "ssoProviders" {
				if inSso, ok := v.(map[string]interface{}); ok {
					for sk, sv := range inSso {
						sso[sk] = sv
					}
				}
			} else {
				next[k] = v
			}
		}
		next["ssoProviders"] = sso
		sess.Objects["complianceProfile"] = next
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "profile": next})
		return
	}

	if colKeyRaw == "compliance-consent" {
		b := decodeJSONBodyMapGo(r)
		sidTarget, _ := b["studentId"].(string)
		sidTarget = strings.TrimSpace(sidTarget)
		if sidTarget == "" {
			writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{"ok": false, "message": "studentId is required."})
			return
		}
		current := cloneDemoMapGo(asDemoMapGo(sess.Objects["complianceProfile"]))
		consents := cloneDemoMapGo(asDemoMapGo(current["studentConsents"]))
		guardianSigned, _ := b["guardianSignedBy"].(string)
		if strings.TrimSpace(guardianSigned) == "" {
			guardianSigned = "Guardian / Parent"
		}
		consentObj := map[string]interface{}{
			"biometricGranted": asDemoBoolGo(b["biometricGranted"]),
			"directoryOptOut":  asDemoBoolGo(b["directoryOptOut"]),
			"guardianSignedBy": guardianSigned,
			"updatedAt":        demoNowFn().UTC().Format(time.RFC3339),
		}
		consents[sidTarget] = consentObj
		current["studentConsents"] = consents
		sess.Objects["complianceProfile"] = current
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "consent": consentObj, "profile": current})
		return
	}

	if colKeyRaw == "dsar-export" {
		sidTarget := itemID
		if sidTarget == "" {
			sidTarget = "ST-1001"
		}
		current := asDemoMapGo(sess.Objects["complianceProfile"])
		consents := asDemoMapGo(current["studentConsents"])
		var stuProfile interface{}
		for _, s := range ensureList("students") {
			if s["id"] == sidTarget || s["rollNo"] == sidTarget {
				stuProfile = s
				break
			}
		}
		feeLedger := []map[string]interface{}{}
		for _, f := range ensureList("fees") {
			if f["studentId"] == sidTarget || f["rollNo"] == sidTarget {
				feeLedger = append(feeLedger, f)
			}
		}
		ptxList := []map[string]interface{}{}
		for _, t := range ensureList("paymentTransactions") {
			if t["studentId"] == sidTarget || t["rollNo"] == sidTarget {
				ptxList = append(ptxList, t)
			}
		}
		attHist := []map[string]interface{}{}
		for _, a := range ensureList("attendance") {
			if a["studentId"] == sidTarget || a["rollNo"] == sidTarget {
				attHist = append(attHist, a)
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":                  true,
			"sandbox":             true,
			"exportedAt":          demoNowFn().UTC().Format(time.RFC3339),
			"standard":            "GDPR Art. 15 & US FERPA Subject Access Package",
			"tenantId":            sess.SID,
			"studentId":           sidTarget,
			"consentRecord":       consents[sidTarget],
			"studentProfile":      stuProfile,
			"feeLedger":           feeLedger,
			"paymentTransactions": ptxList,
			"attendanceHistory":   attHist,
		})
		return
	}

	// 5. Attendance sub-routes
	if colKeyRaw == "attendance" && len(parts) > 1 {
		sub := strings.ToLower(parts[1])
		if sub == "policy" {
			current := asDemoMapGo(sess.Objects["attendancePolicy"])
			if len(current) == 0 {
				current = getDefaultAttendancePolicyDemoGo()
			}
			if method == http.MethodGet || method == http.MethodHead {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "policy": current})
				return
			}
			b := decodeJSONBodyMapGo(r)
			next := cloneDemoMapGo(current)
			for k, v := range b {
				if subMap, isMap := v.(map[string]interface{}); isMap {
					existing := cloneDemoMapGo(asDemoMapGo(next[k]))
					for sk, sv := range subMap {
						existing[sk] = sv
					}
					next[k] = existing
				} else {
					next[k] = v
				}
			}
			sess.Objects["attendancePolicy"] = next
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "tenantId": sess.SID, "policy": next})
			return
		}
		if sub == "face-profiles" || sub == "fingerprint-profiles" {
			listKey := "faceProfiles"
			prefix := "FP"
			if sub == "fingerprint-profiles" {
				listKey = "fingerprintProfiles"
				prefix = "FG"
			}
			profiles := ensureList(listKey)
			if method == http.MethodGet || method == http.MethodHead {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "profiles": profiles})
				return
			}
			if method == http.MethodDelete && len(parts) > 2 {
				delID := demoUnescapeSegGo(parts[2])
				kept := make([]map[string]interface{}, 0, len(profiles))
				for _, p := range profiles {
					if idStr, _ := p["id"].(string); idStr != delID {
						kept = append(kept, p)
					}
				}
				sess.Collections[listKey] = kept
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "id": delID, "profiles": kept})
				return
			}
			b := decodeJSONBodyMapGo(r)
			rec := cloneDemoMapGo(b)
			if idStr, _ := rec["id"].(string); idStr == "" {
				rec["id"] = demoMakeIDGo(prefix)
			}
			rec["tenantId"] = sess.SID
			rec["updatedAt"] = demoNowFn().UTC().Format(time.RFC3339)
			updatedIdx := -1
			for i, p := range profiles {
				if p["id"] == rec["id"] {
					profiles[i] = rec
					updatedIdx = i
					break
				}
			}
			if updatedIdx == -1 {
				profiles = append([]map[string]interface{}{rec}, profiles...)
				sess.Collections[listKey] = profiles
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "profile": rec, "profiles": profiles})
			return
		}
		if sub == "hardware-devices" {
			devices := ensureList("hardwareDevices")
			if method == http.MethodGet || method == http.MethodHead {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "devices": devices})
				return
			}
			if method == http.MethodDelete && len(parts) > 2 {
				delID := demoUnescapeSegGo(parts[2])
				kept := make([]map[string]interface{}, 0, len(devices))
				for _, d := range devices {
					if idStr, _ := d["id"].(string); idStr != delID {
						kept = append(kept, d)
					}
				}
				sess.Collections["hardwareDevices"] = kept
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "id": delID, "devices": kept})
				return
			}
			if method == http.MethodPatch && len(parts) > 2 {
				updID := demoUnescapeSegGo(parts[2])
				b := decodeJSONBodyMapGo(r)
				var updatedDev map[string]interface{}
				for i, d := range devices {
					if idStr, _ := d["id"].(string); idStr == updID {
						for k, v := range b {
							devices[i][k] = v
						}
						updatedDev = devices[i]
						break
					}
				}
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "device": updatedDev, "devices": devices})
				return
			}
			b := decodeJSONBodyMapGo(r)
			dev := cloneDemoMapGo(b)
			dev["id"] = demoMakeIDGo("DEV")
			dev["tenantId"] = sess.SID
			dev["status"] = "ONLINE"
			devices = append([]map[string]interface{}{dev}, devices...)
			sess.Collections["hardwareDevices"] = devices
			writeAPIJSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "device": dev, "devices": devices})
			return
		}
		if sub == "mark-all" && method == http.MethodPost {
			b := decodeJSONBodyMapGo(r)
			list := ensureList("attendance")
			dateStr, _ := b["date"].(string)
			if dateStr == "" {
				dateStr = demoNowFn().UTC().Format("2006-01-02")
			}
			statusStr, _ := b["status"].(string)
			if statusStr == "" {
				statusStr = "Present"
			}
			gradeFilter, _ := b["grade"].(string)
			students := ensureList("students")
			for i, st := range students {
				stGrade, _ := st["grade"].(string)
				if gradeFilter == "" || gradeFilter == "All" || stGrade == gradeFilter {
					students[i]["status"] = statusStr
					stuName, _ := st["name"].(string)
					if stuName == "" {
						stuName, _ = st["fullName"].(string)
					}
					list = append([]map[string]interface{}{
						{
							"id": demoMakeIDGo("ATT"), "tenantId": sess.SID, "memberCategory": "student",
							"studentId": st["id"], "rollNo": st["rollNo"], "studentName": stuName,
							"grade": stGrade, "status": statusStr, "date": dateStr, "checkInTime": "08:00 AM", "markedByRole": reqRole,
						},
					}, list...)
				}
			}
			sess.Collections["attendance"] = list
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "attendance": list})
			return
		}
		if sub == "hardware-punch" && method == http.MethodPost {
			b := decodeJSONBodyMapGo(r)
			rec := cloneDemoMapGo(b)
			rec["id"] = demoMakeIDGo("ATT")
			rec["tenantId"] = sess.SID
			rec["date"] = demoNowFn().UTC().Format("2006-01-02")
			rec["checkInTime"] = demoNowFn().UTC().Format("15:04")
			rec["status"] = "Present"
			rec["verificationMode"] = "hardware_rfid"
			sess.Collections["attendance"] = append([]map[string]interface{}{rec}, ensureList("attendance")...)
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "attendance": rec})
			return
		}
	}

	// 6. Payment Gateways & Transactions (Read-Only in Demo)
	if colKeyRaw == "payment-gateways" {
		settings := asDemoMapGo(sess.Objects["gatewaySettings"])
		if len(settings) == 0 {
			settings = getDefaultSchoolGatewaySettingsDemoGo()
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "sandbox": true, "tenantId": sess.SID, "canManage": isOwner,
			"gateways": ensureList("paymentGateways"), "settings": settings,
		})
		return
	}
	if colKeyRaw == "payment-transactions" {
		txns := ensureList("paymentTransactions")
		totalCollected := 0.0
		pendingVerCount := 0
		for _, t := range txns {
			st, _ := t["status"].(string)
			if st == "VERIFIED" || st == "SETTLED" {
				totalCollected += asDemoFloatGo(t["totalAmount"])
			}
			if st == "PENDING_VERIFICATION" {
				pendingVerCount++
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "sandbox": true, "tenantId": sess.SID, "transactions": txns,
			"summary": map[string]interface{}{"totalCount": len(txns), "totalCollected": totalCollected, "pendingVerificationCount": pendingVerCount},
		})
		return
	}

	// 7. Finance & Fees sub-routes
	if colKeyRaw == "finance" && len(parts) > 1 && strings.ToLower(parts[1]) == "monitoring" {
		fees := ensureList("fees")
		students := ensureList("students")
		reconciliations := ensureList("reconciliations")
		pettyVouchers := ensureList("pettyVouchers")
		grossRevenue := 0.0
		pendingChallans := 0
		overdueChallans := 0
		for _, f := range fees {
			stUpper := strings.ToUpper(func() string { v, _ := f["status"].(string); return v }())
			if stUpper == "PAID" {
				amt := asDemoFloatGo(f["paidAmount"])
				if amt == 0 {
					amt = asDemoFloatGo(f["total"])
				}
				grossRevenue += amt
			} else if stUpper == "PENDING" {
				pendingChallans++
			} else if stUpper == "OVERDUE" {
				overdueChallans++
			}
		}
		totalDueBakaya := 0.0
		defaultersCount := 0
		for _, st := range students {
			due := asDemoFloatGo(st["dueBakaya"])
			totalDueBakaya += due
			if due > 0 {
				defaultersCount++
			}
		}
		pettyOut := 0.0
		for _, v := range pettyVouchers {
			pettyOut += asDemoFloatGo(v["amount"])
		}
		netCash := grossRevenue - pettyOut
		if netCash < 0 {
			netCash = 0
		}
		var latestClosing interface{}
		if len(reconciliations) > 0 {
			latestClosing = reconciliations[0]
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "sandbox": true, "tenantId": sess.SID,
			"branchId": "ALL", "branchName": "All Campus Branches", "wingId": "ALL", "wingName": "All Academic Wings",
			"summary": map[string]interface{}{
				"cashFlow": map[string]interface{}{
					"openingVaultCash": 0, "cashInflow": 0, "bankMeezanInflow": 0, "bankHblInflow": 0,
					"digitalInflow": grossRevenue, "grossRevenue": grossRevenue, "pettyExpensesOutflow": pettyOut,
					"staffPayrollOutflow": 0, "netCashPosition": netCash,
				},
				"collectorBreakdown": map[string]interface{}{
					"accountantCollected": grossRevenue, "accountantReceiptsCount": 1,
					"principalCollected": 0, "principalReceiptsCount": 0,
					"ownerOnlineCollected": 0, "ownerReceiptsCount": 0,
				},
				"channelMix": map[string]interface{}{"cash": 0, "meezan": 0, "hbl": 0, "digital": grossRevenue},
				"pendingDues": map[string]interface{}{
					"totalDueBakaya": totalDueBakaya, "defaulterStudentsCount": defaultersCount,
					"pendingChallansCount": pendingChallans, "overdueChallansCount": overdueChallans,
					"recoveryRatePct": 84, "byGrade": []interface{}{},
				},
				"dailyRevenueSeries": []interface{}{},
				"closingsSummary": map[string]interface{}{
					"totalClosings": len(reconciliations), "pendingOwnerReviewCount": 0, "flaggedCount": 0,
					"approvedCount": len(reconciliations), "latestClosing": latestClosing,
				},
				"paymentGateways": map[string]interface{}{
					"pendingVerificationCount": 0, "pendingVerificationAmount": 0, "verifiedGatewayCount": 1, "verifiedGatewayAmount": grossRevenue,
				},
				"pettyVouchers": pettyVouchers,
			},
		})
		return
	}

	if colKeyRaw == "fees" && len(parts) > 1 {
		sub := strings.ToLower(parts[1])
		fees := ensureList("fees")
		if sub == "collect" && method == http.MethodPost {
			b := decodeJSONBodyMapGo(r)
			feeID, _ := b["id"].(string)
			if feeID == "" {
				feeID, _ = b["feeId"].(string)
			}
			challanNo, _ := b["challanNo"].(string)
			payAmt := asDemoFloatGo(b["amount"])
			if payAmt == 0 {
				payAmt = asDemoFloatGo(b["paidAmount"])
			}
			var target map[string]interface{}
			todayStr := demoNowFn().UTC().Format("2006-01-02")
			for i, f := range fees {
				fid, _ := f["id"].(string)
				fc, _ := f["challanNo"].(string)
				if (feeID != "" && fid == feeID) || (challanNo != "" && fc == challanNo) {
					if payAmt == 0 {
						payAmt = asDemoFloatGo(f["total"])
					}
					pm, _ := b["paymentMode"].(string)
					if pm == "" {
						pm = "Cash Counter"
					}
					fees[i]["status"] = "PAID"
					fees[i]["paidAmount"] = payAmt
					fees[i]["paymentMode"] = pm
					fees[i]["paidDate"] = todayStr
					fees[i]["collectedBy"] = actorName
					target = fees[i]
					break
				}
			}
			if target == nil {
				target = cloneDemoMapGo(b)
				target["id"] = demoMakeIDGo("FEE")
				target["tenantId"] = sess.SID
				if challanNo == "" {
					challanNo = demoMakeIDGo("CH")
				}
				target["challanNo"] = challanNo
				target["total"] = payAmt
				target["paidAmount"] = payAmt
				target["status"] = "PAID"
				target["paidDate"] = todayStr
				target["collectedBy"] = actorName
				target["collectorRole"] = reqRole
				sess.Collections["fees"] = append([]map[string]interface{}{target}, fees...)
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "message": "Fee collected in sandbox.", "fee": target})
			return
		}
		if sub == "bulk-generate" && method == http.MethodPost {
			b := decodeJSONBodyMapGo(r)
			monthStr, _ := b["month"].(string)
			if monthStr == "" {
				monthStr = "Next Month"
			}
			labFee := 1500.0
			if _, hasLab := b["labFee"]; hasLab {
				labFee = asDemoFloatGo(b["labFee"])
			}
			dueDate, _ := b["dueDate"].(string)
			if dueDate == "" {
				dueDate = demoNowFn().UTC().Format("2006-01-02")
			}
			generated := []map[string]interface{}{}
			for _, st := range ensureList("students") {
				tuition := asDemoFloatGo(st["feeAmount"])
				if tuition == 0 {
					tuition = 20000
				}
				stuName, _ := st["name"].(string)
				if stuName == "" {
					stuName, _ = st["fullName"].(string)
				}
				rollStr, _ := st["rollNo"].(string)
				ch := map[string]interface{}{
					"id": demoMakeIDGo("FEE"), "tenantId": sess.SID, "branchId": st["branchId"], "wingId": st["wingId"],
					"challanNo": "CHLN-" + rollStr, "studentId": st["id"], "studentName": stuName, "rollNo": rollStr,
					"grade": st["grade"], "month": monthStr, "tuition": tuition, "labFee": labFee, "discount": 0,
					"total": tuition + labFee, "paidAmount": 0, "status": "PENDING", "collectorRole": reqRole, "dueDate": dueDate,
				}
				fees = append([]map[string]interface{}{ch}, fees...)
				generated = append(generated, ch)
			}
			sess.Collections["fees"] = fees
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "count": len(generated), "generated": generated})
			return
		}
		if sub == "defaulters" {
			defaulters := []map[string]interface{}{}
			totalArrears := 0.0
			for _, st := range ensureList("students") {
				due := asDemoFloatGo(st["dueBakaya"])
				fs := strings.ToUpper(func() string { v, _ := st["feeStatus"].(string); return v }())
				if due > 0 || fs == "OVERDUE" || fs == "PENDING" {
					defaulters = append(defaulters, st)
					if due > 0 {
						totalArrears += due
					} else {
						totalArrears += asDemoFloatGo(st["feeAmount"])
					}
				}
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "count": len(defaulters), "totalArrears": totalArrears, "defaulters": defaulters})
			return
		}
		if sub == "reminders" {
			if len(parts) > 2 && strings.ToLower(parts[2]) == "logs" {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "logs": []interface{}{}})
				return
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok": true, "sandbox": true, "tenantId": sess.SID,
				"schedule": map[string]interface{}{"enabled": false, "channel": "WHATSAPP", "dayOfMonth": 10}, "reminders": []interface{}{},
			})
			return
		}
	}

	if colKeyRaw == "reconciliation" && itemID != "" && len(parts) > 2 && strings.ToLower(parts[2]) == "verify" && method == http.MethodPut {
		b := decodeJSONBodyMapGo(r)
		list := ensureList("reconciliations")
		var updated map[string]interface{}
		for i, rc := range list {
			if idStr, _ := rc["id"].(string); idStr == itemID {
				stStr, _ := b["ownerApprovalStatus"].(string)
				if stStr == "" {
					stStr = "Verified & Approved by Owner"
				}
				list[i]["ownerApprovalStatus"] = stStr
				list[i]["approvedBy"] = actorName
				list[i]["approvedAt"] = demoNowFn().UTC().Format(time.RFC3339)
				updated = list[i]
				break
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "reconciliation": updated})
		return
	}

	// 8. Live Classes
	if colKeyRaw == "live-classes" && len(parts) > 1 {
		sub := strings.ToLower(parts[1])
		if sub == "policy" || sub == "access-control" {
			current := sess.LivePolicy
			if current == nil {
				current = asDemoMapGo(sess.Objects["livePolicy"])
			}
			if len(current) == 0 {
				current = getDefaultLiveClassPolicyDemoGo()
			}
			roleAccessMap := asDemoMapGo(current["roleAccess"])
			rolePerm := roleAccessMap[reqRole]
			if isOwner {
				rolePerm = map[string]interface{}{
					"enabled": true, "canHostMeetings": true, "canStartOrOverrideClass": true, "canSilentObserve": true,
					"canAssignLiveSubstitute": true, "canMuteOrEndRooms": true, "canGoLiveTimetable": true,
					"canScheduleExtraClass": true, "canHostParentPtm": true, "canShareScreenAndWhiteboard": true, "canCommitVirtualAttendance": true,
				}
			} else if rolePerm == nil {
				rolePerm = map[string]interface{}{"enabled": true}
			}
			if method == http.MethodGet || method == http.MethodHead {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{
					"ok": true, "sandbox": true, "policy": current,
					"effectiveAccess": map[string]interface{}{
						"role": reqRole, "isOwner": isOwner, "allowed": true,
						"overrideActive": false, "overrideExpired": false, "expiresAt": "", "permissions": rolePerm,
					},
				})
				return
			}
			b := decodeJSONBodyMapGo(r)
			incoming := b
			if nested, ok := b["policy"].(map[string]interface{}); ok {
				incoming = nested
			}
			nextPolicy := cloneDemoMapGo(current)
			for k, v := range incoming {
				if k == "roleAccess" {
					if inRA, ok := v.(map[string]interface{}); ok {
						existingRA := cloneDemoMapGo(asDemoMapGo(nextPolicy["roleAccess"]))
						for rk, rv := range inRA {
							existingRA[rk] = rv
						}
						nextPolicy["roleAccess"] = existingRA
					}
				} else {
					nextPolicy[k] = v
				}
			}
			sess.LivePolicy = nextPolicy
			sess.Objects["livePolicy"] = nextPolicy
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "policy": nextPolicy})
			return
		}
		if sub == "recordings" {
			if method == http.MethodGet || method == http.MethodHead {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "recordings": []interface{}{}})
				return
			}
			writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{"ok": false, "code": "DEMO_ACTION_BLOCKED", "message": "Recording persistence is disabled in Live Demo."})
			return
		}
		if sub == "rooms" {
			rooms := ensureList("liveRooms")
			if len(parts) > 2 && strings.ToLower(parts[2]) == "sync-timetable" && method == http.MethodPost {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "syncedCount": len(rooms), "rooms": rooms})
				return
			}
			roomID := ""
			if len(parts) > 2 {
				roomID = demoUnescapeSegGo(parts[2])
			}
			roomAction := ""
			if len(parts) > 3 {
				roomAction = strings.ToLower(parts[3])
			}
			if roomID != "" && roomAction == "whiteboard" {
				var wb interface{} = map[string]interface{}{"strokes": []interface{}{}}
				for _, rm := range rooms {
					if rm["id"] == roomID && rm["whiteboardState"] != nil {
						wb = rm["whiteboardState"]
						break
					}
				}
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "whiteboardState": wb})
				return
			}
			if roomID != "" && (roomAction == "start" || roomAction == "join-token" || roomAction == "controls" || roomAction == "substitute" || roomAction == "attendance-commit") {
				var targetRoom map[string]interface{}
				for i, rm := range rooms {
					if rm["id"] == roomID {
						targetRoom = rooms[i]
						break
					}
				}
				if targetRoom == nil && len(rooms) > 0 {
					targetRoom = rooms[0]
				}
				b := decodeJSONBodyMapGo(r)
				if targetRoom != nil && roomAction == "start" {
					targetRoom["status"] = "LIVE"
					targetRoom["startedAt"] = demoNowFn().UTC().Format(time.RFC3339)
				}
				if targetRoom != nil && roomAction == "substitute" {
					if tn, ok := b["teacherName"].(string); ok && tn != "" {
						targetRoom["teacherName"] = tn
						targetRoom["hostName"] = tn
					}
				}
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{
					"ok": true, "sandbox": true, "ephemeral": true, "room": targetRoom,
					"joinToken": "demo-room-" + roomID + "-" + reqRole, "signalingUrl": "",
					"iceServers": []map[string]interface{}{{"urls": []string{"stun:stun.l.google.com:19302"}}},
				})
				return
			}
			if method == http.MethodGet || method == http.MethodHead {
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "rooms": rooms})
				return
			}
			if method == http.MethodPost {
				b := decodeJSONBodyMapGo(r)
				newRoom := cloneDemoMapGo(b)
				newRoom["id"] = demoMakeIDGo("ROOM")
				newRoom["tenantId"] = sess.SID
				if st, _ := newRoom["status"].(string); st == "" {
					newRoom["status"] = "SCHEDULED"
				}
				newRoom["createdAt"] = demoNowFn().UTC().Format(time.RFC3339)
				rooms = append([]map[string]interface{}{newRoom}, rooms...)
				sess.Collections["liveRooms"] = rooms
				writeAPIJSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "room": newRoom, "rooms": rooms})
				return
			}
		}
	}

	// 9. Students / Admissions / Teachers / Compliance Scan / Library Alerts
	if colKeyRaw == "students" && len(parts) > 1 {
		sub1 := strings.ToLower(parts[1])
		if sub1 == "promotions" && (method == http.MethodGet || method == http.MethodHead) {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "logs": ensureList("promotionLogs")})
			return
		}
		if (sub1 == "promote" || sub1 == "promote-batch") && method == http.MethodPost {
			b := decodeJSONBodyMapGo(r)
			toGrade, _ := b["toGrade"].(string)
			fromGrade, _ := b["fromGrade"].(string)
			idSet := map[string]bool{}
			if idsRaw, ok := b["studentIds"].([]interface{}); ok {
				for _, v := range idsRaw {
					if s, ok := v.(string); ok {
						idSet[s] = true
					}
				}
			}
			count := 0
			students := ensureList("students")
			for i, st := range students {
				sidVal, _ := st["id"].(string)
				sgVal, _ := st["grade"].(string)
				if idSet[sidVal] || (fromGrade != "" && sgVal == fromGrade) {
					if toGrade != "" {
						students[i]["grade"] = toGrade
					}
					count++
				}
			}
			promoLog := map[string]interface{}{"id": demoMakeIDGo("PRM"), "toGrade": toGrade, "count": count, "date": demoNowFn().UTC().Format(time.RFC3339), "by": actorName}
			sess.Collections["promotionLogs"] = append([]map[string]interface{}{promoLog}, ensureList("promotionLogs")...)
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "count": count, "message": "Promoted student(s)."})
			return
		}
		if len(parts) > 2 && strings.ToLower(parts[2]) == "slc" && itemID != "" && method == http.MethodPost {
			var found map[string]interface{}
			students := ensureList("students")
			for i, st := range students {
				if idStr, _ := st["id"].(string); idStr == itemID {
					students[i]["status"] = "ALUMNI"
					found = students[i]
					break
				}
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "student": found, "message": "SLC issued in Demo."})
			return
		}
	}

	if colKeyRaw == "admissions" && itemID != "" && len(parts) > 2 && strings.ToLower(parts[2]) == "approve" && method == http.MethodPost {
		admissions := ensureList("admissions")
		for i, adm := range admissions {
			if idStr, _ := adm["id"].(string); idStr == itemID {
				admissions[i]["status"] = "Approved"
				bID, _ := adm["branchId"].(string)
				if bID == "" {
					bID = "BR-LHR-01"
				}
				wID, _ := adm["wingId"].(string)
				if wID == "" {
					wID = "WNG-LHR-SR"
				}
				tuition := asDemoFloatGo(adm["tuitionFee"])
				if tuition == 0 {
					tuition = 20000
				}
				newStudent := map[string]interface{}{
					"id": demoMakeIDGo("ST"), "tenantId": sess.SID, "branchId": bID, "wingId": wID,
					"fullName": adm["applicant"], "name": adm["applicant"], "grade": adm["appliedFor"],
					"section": adm["section"], "guardianName": adm["fatherName"], "guardian": adm["fatherName"],
					"guardianPhone": adm["phone"], "phone": adm["phone"], "feeAmount": tuition,
					"dueBakaya": 0, "feeStatus": "PENDING", "status": "Present",
				}
				sess.Collections["students"] = append([]map[string]interface{}{newStudent}, ensureList("students")...)
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "admission": admissions[i], "student": newStudent})
				return
			}
		}
	}

	if colKeyRaw == "teachers" && len(parts) > 2 && strings.ToLower(parts[1]) == "salary" && strings.ToLower(parts[2]) == "disburse" && method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		tidTarget, _ := b["teacherId"].(string)
		tidTarget = strings.TrimSpace(tidTarget)
		var found map[string]interface{}
		teachers := ensureList("teachers")
		for i, t := range teachers {
			if idStr, _ := t["id"].(string); idStr == tidTarget {
				teachers[i]["salaryStatus"] = "Disbursed"
				teachers[i]["salaryPaid"] = true
				teachers[i]["remainingSalaryArrears"] = 0
				found = teachers[i]
				break
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "teacher": found})
		return
	}

	if colKeyRaw == "compliance-scan" {
		items := getDefaultSchoolComplianceItemsDemoGo()
		compliant := 0
		for _, it := range items {
			if st, _ := it["status"].(string); st == "Compliant & Verified" {
				compliant++
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "sandbox": true, "tenantId": sess.SID,
			"complianceScore": 98.4, "totalAuditItems": len(items),
			"compliantCount": compliant, "actionRequiredCount": len(items) - compliant, "complianceItems": items,
		})
		return
	}

	if colKeyRaw == "library-circulation" && len(parts) > 1 && strings.ToLower(parts[1]) == "alerts" {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "tenantId": sess.SID, "alerts": []interface{}{}})
		return
	}

	// 10. Canonical List/Item CRUD Mapping for all School resources
	type resMeta struct {
		store   string
		listKey string
		itemKey string
	}
	resourceMap := map[string]resMeta{
		"branches":               {"branches", "branches", "branch"},
		"wings":                  {"wings", "wings", "wing"},
		"students":               {"students", "students", "student"},
		"admissions":             {"admissions", "admissions", "admission"},
		"teachers":               {"teachers", "teachers", "teacher"},
		"staff":                  {"staff", "staff", "staffMember"},
		"principals":             {"principals", "principals", "principal"},
		"fees":                   {"fees", "fees", "fee"},
		"challans":               {"fees", "fees", "fee"},
		"attendance":             {"attendance", "attendance", "record"},
		"exams":                  {"exams", "exams", "exam"},
		"results":                {"results", "results", "result"},
		"homework":               {"homework", "homework", "homework"},
		"homework-submissions":   {"homeworkSubmissions", "submissions", "submission"},
		"study-materials":        {"studyMaterials", "materials", "material"},
		"messages":               {"messages", "messages", "message"},
		"leaves":                 {"leaves", "leaves", "leave"},
		"concessions":            {"concessions", "concessions", "concession"},
		"complaints":             {"complaints", "complaints", "complaint"},
		"lesson-plans":           {"lessonPlans", "lessonPlans", "lessonPlan"},
		"substitutions":          {"substitutions", "substitutions", "substitution"},
		"audit-logs":             {"auditLogs", "logs", "log"},
		"reconciliation":         {"reconciliations", "reconciliations", "reconciliation"},
		"petty-vouchers":         {"pettyVouchers", "vouchers", "voucher"},
		"master-invoices":        {"masterInvoices", "invoices", "invoice"},
		"promissory-bonds":       {"promissoryBonds", "bonds", "bond"},
		"announcements":          {"announcements", "announcements", "announcement"},
		"portal-users":           {"portalUsers", "users", "user"},
		"timetables":             {"timetables", "timetables", "timetable"},
		"transport-routes":       {"transportRoutes", "transportRoutes", "route"},
		"library-books":          {"libraryBooks", "libraryBooks", "book"},
		"library-circulation":    {"libraryCirculation", "libraryCirculations", "circulation"},
		"hostel-rooms":           {"hostelRooms", "hostelRooms", "room"},
		"payroll":                {"payroll", "staffPayrolls", "payroll"},
		"alumni":                 {"alumni", "alumniList", "alumnus"},
		"visitor-passes":         {"visitorPasses", "visitorGatePasses", "pass"},
		"medical-records":        {"medicalRecords", "studentMedicalRecords", "record"},
		"disciplinary-incidents": {"disciplinaryIncidents", "disciplinaryIncidents", "incident"},
		"assets":                 {"assets", "schoolAssets", "asset"},
		"stock-logs":             {"stockLogs", "stockInOutLogs", "stockLog"},
		"expenses":               {"expenses", "schoolExpenses", "expense"},
		"events":                 {"events", "schoolEventsList", "event"},
		"campus-feed":            {"campusFeed", "campusFeedPosts", "post"},
		"inspections":            {"inspections", "dailyInspectionLogs", "inspection"},
		"syllabus":               {"syllabus", "syllabusTracker", "syllabus"},
		"live-classes":           {"liveRooms", "rooms", "room"},
	}

	meta, ok := resourceMap[colKeyRaw]
	if !ok {
		meta = resMeta{
			store:   "custom_" + sanitizeDemoTenantSlugGo(colKeyRaw),
			listKey: "items",
			itemKey: "item",
		}
	}
	items := ensureList(meta.store)

	// Nested actions on homework / messages / results
	if colKeyRaw == "homework" && itemID != "" && len(parts) > 2 && strings.ToLower(parts[2]) == "submit" && method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		subRec := cloneDemoMapGo(b)
		subRec["id"] = demoMakeIDGo("HSUB")
		subRec["homeworkId"] = itemID
		subRec["tenantId"] = sess.SID
		subRec["submittedAt"] = demoNowFn().UTC().Format(time.RFC3339)
		sess.Collections["homeworkSubmissions"] = append([]map[string]interface{}{subRec}, ensureList("homeworkSubmissions")...)
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "submission": subRec})
		return
	}
	if colKeyRaw == "homework" && len(parts) > 3 && strings.ToLower(parts[1]) == "submissions" && strings.ToLower(parts[3]) == "review" && method == http.MethodPut {
		subID := demoUnescapeSegGo(parts[2])
		b := decodeJSONBodyMapGo(r)
		subs := ensureList("homeworkSubmissions")
		var updated map[string]interface{}
		for i, s := range subs {
			if idStr, _ := s["id"].(string); idStr == subID {
				for k, v := range b {
					subs[i][k] = v
				}
				subs[i]["reviewedBy"] = actorName
				updated = subs[i]
				break
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "submission": updated})
		return
	}
	if colKeyRaw == "messages" && itemID != "" && len(parts) > 2 && strings.ToLower(parts[2]) == "reply" && method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		rep, _ := b["reply"].(string)
		for i, m := range items {
			if idStr, _ := m["id"].(string); idStr == itemID {
				items[i]["reply"] = rep
				items[i]["replyBy"] = actorName
				items[i]["replyDate"] = demoNowFn().UTC().Format(time.RFC3339)
				items[i]["status"] = "Replied"
				break
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "id": itemID, "reply": rep, "replyBy": actorName, "status": "Replied"})
		return
	}
	if colKeyRaw == "results" && len(parts) > 1 && strings.ToLower(parts[1]) == "bulk" && method == http.MethodPost {
		b := decodeJSONBodyMapGo(r)
		entriesRaw, _ := b["entries"].([]interface{})
		saved := make([]map[string]interface{}, 0, len(entriesRaw))
		for _, e := range entriesRaw {
			em := cloneDemoMapGo(asDemoMapGo(e))
			em["id"] = demoMakeIDGo("RES")
			em["tenantId"] = sess.SID
			saved = append(saved, em)
		}
		sess.Collections[meta.store] = append(saved, items...)
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, "count": len(saved), "savedCount": len(saved), "results": saved})
		return
	}

	switch method {
	case http.MethodGet, http.MethodHead:
		if itemID != "" {
			var found map[string]interface{}
			for _, it := range items {
				if idStr, _ := it["id"].(string); idStr == itemID {
					found = it
					break
				}
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok": true, "sandbox": true, "tenantId": sess.SID,
				"item": found, meta.itemKey: found, meta.listKey: items,
			})
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "sandbox": true, "tenantId": sess.SID, "planId": sess.PlanID, "role": reqRole,
			"total": len(items), "items": items, "records": items, meta.listKey: items,
		})
		return

	case http.MethodPost:
		payload := decodeJSONBodyMapGo(r)
		newID := ""
		if v, ok := payload["id"].(string); ok && strings.TrimSpace(v) != "" {
			newID = strings.TrimSpace(v)
		} else {
			prefix := strings.ToUpper(meta.store)
			if len(prefix) > 4 {
				prefix = prefix[:4]
			}
			newID = demoMakeIDGo(prefix)
		}
		payload["id"] = newID
		payload["tenantId"] = sess.SID
		payload["sandbox"] = true
		payload["createdAt"] = demoNowFn().UTC().Format(time.RFC3339)

		updated := make([]map[string]interface{}, 0, len(items)+1)
		updated = append(updated, payload)
		updated = append(updated, items...)
		sess.Collections[meta.store] = updated

		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "sandbox": true, "ephemeral": true, "id": newID,
			"item": payload, "record": payload, meta.itemKey: payload, meta.listKey: updated,
		})
		return

	case http.MethodPut, http.MethodPatch:
		payload := decodeJSONBodyMapGo(r)
		targetID := itemID
		if targetID == "" {
			if v, ok := payload["id"].(string); ok {
				targetID = strings.TrimSpace(v)
			}
		}
		if targetID != "" {
			for i, it := range items {
				if idStr, _ := it["id"].(string); idStr == targetID {
					for k, v := range payload {
						items[i][k] = v
					}
					items[i]["id"] = targetID
					items[i]["updatedAt"] = demoNowFn().UTC().Format(time.RFC3339)
					writeAPIJSON(w, http.StatusOK, map[string]interface{}{
						"ok": true, "sandbox": true, "ephemeral": true,
						"item": items[i], meta.itemKey: items[i], meta.listKey: items,
					})
					return
				}
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true, meta.listKey: items})
		return

	case http.MethodDelete:
		if itemID != "" {
			filtered := make([]map[string]interface{}, 0, len(items))
			for _, it := range items {
				if idStr, _ := it["id"].(string); idStr != itemID {
					filtered = append(filtered, it)
				}
			}
			sess.Collections[meta.store] = filtered
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok": true, "sandbox": true, "ephemeral": true,
				"deleted": true, "id": itemID, "deletedId": itemID, meta.listKey: filtered,
			})
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true})
		return

	default:
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "sandbox": true, "ephemeral": true})
	}
}

func withDemoSandboxMiddlewareGo(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := strings.ToLower(strings.TrimSpace(r.URL.Path))
		if r.Method == http.MethodOptions || strings.HasPrefix(p, "/api/public/demo/") {
			next.ServeHTTP(w, r)
			return
		}
		rawToken := extractDemoTokenGo(r)
		if rawToken == "" {
			next.ServeHTTP(w, r)
			return
		}
		payload, errCode, ok := verifyDemoTokenGo(rawToken)
		if !ok {
			requestID := requestIDFrom(r)
			secureHeaders(w, requestID)
			phase3CORSHeaders(w)
			writeAPIJSON(w, http.StatusGone, map[string]interface{}{
				"ok":         false,
				"code":       errCode,
				"expired":    true,
				"redirectTo": "/#store",
				"message":    "Your 1-hour Live Demo session has expired. Redirecting back to the SoftCodeSolution Store.",
			})
			return
		}

		sess := ensureInMemoryDemoSessionGo(payload)
		if blocked, reason := isDemoBlockedPathGo(r.URL.Path, r.Method, r.Header.Get("Content-Type")); blocked {
			requestID := requestIDFrom(r)
			secureHeaders(w, requestID)
			phase3CORSHeaders(w)
			writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{
				"ok":      false,
				"code":    "DEMO_ACTION_BLOCKED",
				"sandbox": true,
				"message": reason,
			})
			return
		}

		if p == "/api/school" || strings.HasPrefix(p, "/api/school/") {
			handleDemoSchoolMuxGo(w, r, sess)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func handlePublicDemoStartGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only POST is allowed")
		return
	}

	body := decodeJSONBodyMapGo(r)
	suiteRaw, _ := body["suite"].(string)
	if suiteRaw == "" {
		suiteRaw, _ = body["businessType"].(string)
	}
	suite := normalizeDemoSuiteGo(suiteRaw)
	if suite != "school_college" {
		writeAPIJSON(w, http.StatusBadRequest, map[string]interface{}{
			"ok":      false,
			"code":    "DEMO_SUITE_UNAVAILABLE",
			"message": "Live Demo sandbox is currently enabled only for the School / College Management live suite.",
		})
		return
	}

	requestedPlan := "starter"
	if p, ok := body["planId"].(string); ok {
		cleanP := strings.ToLower(strings.TrimSpace(p))
		if validDemoPlansGo[cleanP] {
			requestedPlan = cleanP
		}
	}
	requestedRole := "owner"
	if rl, ok := body["role"].(string); ok {
		cleanR := strings.ToLower(strings.TrimSpace(rl))
		if validDemoRolesGo[cleanR] {
			requestedRole = cleanR
		}
	}
	forceNew := false
	if fn, ok := body["forceNew"].(bool); ok {
		forceNew = fn
	}

	existingToken := extractDemoTokenGo(r)
	if !forceNew && existingToken != "" {
		if p, _, ok := verifyDemoTokenGo(existingToken); ok && p.Suite == suite {
			sess := ensureInMemoryDemoSessionGo(p)
			nowMs := demoNowFn().UnixMilli()
			remSec := int64(0)
			if sess.EXP > nowMs {
				remSec = (sess.EXP - nowMs + 999) / 1000
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok":               true,
				"reused":           true,
				"sandbox":          true,
				"token":            existingToken,
				"demoToken":        existingToken,
				"sid":              sess.SID,
				"demoId":           sess.SID,
				"suite":            sess.Suite,
				"planId":           sess.PlanID,
				"role":             sess.Role,
				"iat":              sess.IAT,
				"exp":              sess.EXP,
				"startedAt":        sess.IAT,
				"expiresAt":        sess.EXP,
				"ttlSec":           int64(demoTTL / time.Second),
				"ttlSeconds":       int64(demoTTL / time.Second),
				"remainingSec":     remSec,
				"remainingSeconds": remSec,
				"serverNow":        nowMs,
			})
			return
		}
	}

	startDemoSweeperOnceGo()
	ipHash := demoHashIPGo(clientIPFromRequest(r))
	nowMs := demoNowFn().UnixMilli()
	disableRate := truthy(os.Getenv("SCS_DEMO_DISABLE_RATE_LIMIT"))

	demoMu.Lock()
	pruneExpiredDemoLocked(nowMs)

	if !disableRate {
		bucket := demoRateBucketsGo[ipHash]
		if bucket == nil {
			bucket = &demoRateBucketGo{}
			demoRateBucketsGo[ipHash] = bucket
		}
		cooldownMs := int64(demoRestartCooldown / time.Millisecond)
		if forceNew && bucket.LastStartAt > 0 && nowMs-bucket.LastStartAt < cooldownMs {
			retryAfter := (cooldownMs - (nowMs - bucket.LastStartAt) + 999) / 1000
			if retryAfter < 1 {
				retryAfter = 1
			}
			demoMu.Unlock()
			w.Header().Set("Retry-After", intToStringGo(retryAfter))
			writeAPIJSON(w, http.StatusTooManyRequests, map[string]interface{}{
				"ok":                false,
				"code":              "DEMO_RATE_LIMITED",
				"retryAfterSeconds": retryAfter,
				"message":           "Please wait a few seconds before starting another Live Demo sandbox.",
			})
			return
		}
		if len(bucket.Timestamps) >= demoMaxStartsPerWindow {
			oldest := bucket.Timestamps[0]
			windowMs := int64(demoRateWindow / time.Millisecond)
			retryAfter := (windowMs - (nowMs - oldest) + 999) / 1000
			if retryAfter < 1 {
				retryAfter = 1
			}
			demoMu.Unlock()
			w.Header().Set("Retry-After", intToStringGo(retryAfter))
			writeAPIJSON(w, http.StatusTooManyRequests, map[string]interface{}{
				"ok":                false,
				"code":              "DEMO_RATE_LIMITED",
				"retryAfterSeconds": retryAfter,
				"message":           "Live Demo sandbox rate limit reached. Please try again later.",
			})
			return
		}
		bucket.Timestamps = append(bucket.Timestamps, nowMs)
		bucket.LastStartAt = nowMs
	}

	sid := "demo-" + randomHexToken(8)
	expMs := nowMs + int64(demoTTL/time.Millisecond)
	cols, objs, pol := createInitialSchoolDemoCollectionsGo(sid)
	sess := &demoSessionGo{
		SID:         sid,
		Suite:       suite,
		PlanID:      requestedPlan,
		Role:        requestedRole,
		IPHash:      ipHash,
		IAT:         nowMs,
		EXP:         expMs,
		Collections: cols,
		Objects:     objs,
		LivePolicy:  pol,
	}
	demoSessionsGo[sid] = sess
	demoMu.Unlock()

	tok := signDemoTokenGo(demoTokenPayloadGo{
		SID:    sid,
		Suite:  suite,
		PlanID: requestedPlan,
		Role:   requestedRole,
		IPHash: ipHash,
		IAT:    nowMs,
		EXP:    expMs,
	})
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":               true,
		"reused":           false,
		"sandbox":          true,
		"token":            tok,
		"demoToken":        tok,
		"sid":              sid,
		"demoId":           sid,
		"suite":            suite,
		"planId":           requestedPlan,
		"role":             requestedRole,
		"iat":              nowMs,
		"exp":              expMs,
		"startedAt":        nowMs,
		"expiresAt":        expMs,
		"ttlSec":           int64(demoTTL / time.Second),
		"ttlSeconds":       int64(demoTTL / time.Second),
		"remainingSec":     int64(demoTTL / time.Second),
		"remainingSeconds": int64(demoTTL / time.Second),
		"serverNow":        nowMs,
	})
}

func handlePublicDemoSessionGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodPatch {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}

	rawToken := extractDemoTokenGo(r)
	if rawToken == "" {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "DEMO_TOKEN_REQUIRED",
			"message": "Active demo token is required.",
		})
		return
	}
	payload, errCode, ok := verifyDemoTokenGo(rawToken)
	if !ok {
		writeAPIJSON(w, http.StatusGone, map[string]interface{}{
			"ok":         false,
			"code":       errCode,
			"expired":    true,
			"redirectTo": "/#store",
			"message":    "Live Demo session expired.",
		})
		return
	}
	sess := ensureInMemoryDemoSessionGo(payload)
	if r.Method == http.MethodPatch {
		body := decodeJSONBodyMapGo(r)
		sess.Mu.Lock()
		if p, ok := body["planId"].(string); ok {
			cleanP := strings.ToLower(strings.TrimSpace(p))
			if validDemoPlansGo[cleanP] {
				sess.PlanID = cleanP
			}
		}
		if rl, ok := body["role"].(string); ok {
			cleanR := strings.ToLower(strings.TrimSpace(rl))
			if validDemoRolesGo[cleanR] {
				sess.Role = cleanR
			}
		}
		sess.Mu.Unlock()
	}

	nowMs := demoNowFn().UnixMilli()
	remSec := int64(0)
	if sess.EXP > nowMs {
		remSec = (sess.EXP - nowMs + 999) / 1000
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":               true,
		"sandbox":          true,
		"sid":              sess.SID,
		"demoId":           sess.SID,
		"suite":            sess.Suite,
		"planId":           sess.PlanID,
		"role":             sess.Role,
		"iat":              sess.IAT,
		"exp":              sess.EXP,
		"startedAt":        sess.IAT,
		"expiresAt":        sess.EXP,
		"remainingSec":     remSec,
		"remainingSeconds": remSec,
		"serverNow":        nowMs,
	})
}

func handlePublicDemoEndGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only POST is allowed")
		return
	}
	rawToken := extractDemoTokenGo(r)
	if rawToken != "" {
		if p, _, ok := verifyDemoTokenGo(rawToken); ok && p.SID != "" {
			demoMu.Lock()
			delete(demoSessionsGo, p.SID)
			demoMu.Unlock()
		}
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":          true,
		"ended":       true,
		"sandbox":     true,
		"activeCount": getActiveDemoCountGo(),
	})
}

func handlePublicDemoStatusGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only GET is allowed")
		return
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":          true,
		"sandbox":     true,
		"activeCount": getActiveDemoCountGo(),
		"ttlSec":      int64(demoTTL / time.Second),
		"persisted":   false,
	})
}

func registerDemoSandboxHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/public/demo/start", handlePublicDemoStartGo)
	mux.HandleFunc("/api/public/demo/session", handlePublicDemoSessionGo)
	mux.HandleFunc("/api/public/demo/end", handlePublicDemoEndGo)
	mux.HandleFunc("/api/public/demo/status", handlePublicDemoStatusGo)
}

func intToStringGo(v int64) string {
	if v == 0 {
		return "0"
	}
	neg := v < 0
	if neg {
		v = -v
	}
	var buf [20]byte
	pos := len(buf)
	for v > 0 {
		pos--
		buf[pos] = byte('0' + v%10)
		v /= 10
	}
	if neg {
		pos--
		buf[pos] = '-'
	}
	return string(buf[pos:])
}
