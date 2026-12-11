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
	"strings"
	"sync"
	"time"
)

const (
	demoTTL                = 60 * time.Minute
	demoRateWindow         = 15 * time.Minute
	demoMaxStartsPerWindow = 8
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
	demoNowFn          = time.Now
)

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

func createInitialSchoolDemoCollectionsGo() (map[string][]map[string]interface{}, map[string]interface{}) {
	nowDate := demoNowFn().UTC().Format("2006-01-02")
	cols := make(map[string][]map[string]interface{})
	cols["branches"] = []map[string]interface{}{
		{
			"id":              "BR-LHR-01",
			"code":            "MAIN-01",
			"name":            "Main Executive Campus",
			"city":            "Lahore",
			"address":         "14-B Model Town Link Road",
			"phone":           "+92 42 35881200",
			"principalName":   "Prof. Tariq Mahmood",
			"accountantName":  "Bilal Ahmed",
			"establishedYear": "2016",
			"status":          "ACTIVE",
		},
	}
	cols["wings"] = []map[string]interface{}{
		{"id": "WNG-LHR-JR", "branchId": "BR-LHR-01", "code": "JR", "name": "Junior Wing (PG - Grade 5)", "wingType": "Junior", "gradeRange": "PG - Grade 5", "headName": "Ms. Ayesha Khan", "status": "ACTIVE"},
		{"id": "WNG-LHR-SR", "branchId": "BR-LHR-01", "code": "SR", "name": "Senior Wing (Grade 6 - Matric)", "wingType": "Senior", "gradeRange": "Grade 6 - Grade 10", "headName": "Sir Kamran Siddiqui", "status": "ACTIVE"},
	}
	cols["students"] = []map[string]interface{}{
		{"id": "STU-DEMO-101", "rollNo": "SCH-2026-01", "name": "Daniyal Raza", "grade": "Grade 10", "section": "A", "guardian": "Raza ul Haq", "guardianPhone": "+92 300 1234567", "monthlyFee": 18000, "status": "Active", "attendance": "96%"},
		{"id": "STU-DEMO-102", "rollNo": "SCH-2026-02", "name": "Hania Fatima", "grade": "Grade 9", "section": "B", "guardian": "Imran Qureshi", "guardianPhone": "+92 321 4455667", "monthlyFee": 16500, "status": "Active", "attendance": "98%"},
		{"id": "STU-DEMO-103", "rollNo": "SCH-2026-03", "name": "Zainab Tariq", "grade": "Grade 5", "section": "A", "guardian": "Tariq Jamil", "guardianPhone": "+92 333 9988776", "monthlyFee": 14000, "status": "Active", "attendance": "94%"},
	}
	cols["admissions"] = []map[string]interface{}{
		{"id": "ADM-DEMO-01", "applicant": "Hamza Bilal", "appliedFor": "Grade 8", "section": "A", "fatherName": "Bilal Saeed", "phone": "+92 301 5544332", "score": "Pending Assessment", "status": "Pending", "date": nowDate},
		{"id": "ADM-DEMO-02", "applicant": "Amina Usman", "appliedFor": "Grade 3", "section": "B", "fatherName": "Usman Khalid", "phone": "+92 302 7788990", "score": "89% Passed", "status": "Approved", "date": nowDate},
	}
	cols["teachers"] = []map[string]interface{}{
		{"id": "TCH-DEMO-01", "name": "Farhan Ali", "subject": "Mathematics & Physics", "qualification": "M.Phil Physics", "phone": "+92 300 7766554", "salary": 65000, "status": "Active"},
		{"id": "TCH-DEMO-02", "name": "Sana Mir", "subject": "English & Literature", "qualification": "MA English", "phone": "+92 322 1122334", "salary": 58000, "status": "Active"},
	}
	cols["fees"] = []map[string]interface{}{
		{"id": "FEE-DEMO-01", "challanNo": "CH-2026-8801", "studentId": "STU-DEMO-101", "studentName": "Daniyal Raza", "grade": "Grade 10", "month": "Current Month", "amount": 18000, "status": "PAID", "paidDate": nowDate},
		{"id": "FEE-DEMO-02", "challanNo": "CH-2026-8802", "studentId": "STU-DEMO-102", "studentName": "Hania Fatima", "grade": "Grade 9", "month": "Current Month", "amount": 16500, "status": "PENDING", "paidDate": ""},
	}
	cols["attendance"] = []map[string]interface{}{
		{"id": "ATT-DEMO-01", "studentId": "STU-DEMO-101", "rollNo": "SCH-2026-01", "studentName": "Daniyal Raza", "grade": "Grade 10", "status": "Present", "date": nowDate, "checkInTime": "07:55 AM"},
		{"id": "ATT-DEMO-02", "studentId": "STU-DEMO-102", "rollNo": "SCH-2026-02", "studentName": "Hania Fatima", "grade": "Grade 9", "status": "Present", "date": nowDate, "checkInTime": "07:58 AM"},
	}
	cols["expenses"] = []map[string]interface{}{
		{"id": "EXP-DEMO-01", "title": "Science Lab Consumables", "category": "Academics", "amount": 12500, "date": nowDate, "recordedBy": "Bilal Ahmed"},
	}
	cols["exams"] = []map[string]interface{}{
		{"id": "EXM-DEMO-01", "title": "Mid-Term Examination 2026", "grade": "Grade 10", "subject": "Mathematics", "totalMarks": 100, "date": nowDate, "status": "Published"},
	}
	cols["timetables"] = []map[string]interface{}{
		{"id": "TT-DEMO-01", "grade": "Grade 10", "day": "Monday", "period": "Period 1 (08:00 - 08:45)", "subject": "Mathematics", "teacher": "Farhan Ali", "room": "Room 101"},
	}
	cols["homework"] = []map[string]interface{}{
		{"id": "HW-DEMO-01", "title": "Quadratic Equations Worksheet #4", "grade": "Grade 10", "subject": "Mathematics", "teacherName": "Farhan Ali", "dueDate": nowDate, "status": "Assigned"},
	}
	cols["announcements"] = []map[string]interface{}{
		{"id": "ANN-DEMO-01", "title": "Welcome to 1-Hour Interactive Campus Sandbox", "body": "Switch between Starter, Pro Campus, and Enterprise or preview any role portal. Changes stay ephemeral for this 1-hour session.", "audience": "All Portals", "date": nowDate},
	}
	cols["portalUsers"] = []map[string]interface{}{
		{"id": "usr-demo-principal", "name": "Prof. Tariq Mahmood", "email": "principal@campus.edu", "role": "principal", "status": "ACTIVE", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR"},
		{"id": "usr-demo-teacher", "name": "Farhan Ali", "email": "farhan@school.edu", "role": "teacher", "status": "ACTIVE", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR"},
		{"id": "usr-demo-accountant", "name": "Bilal Ahmed", "email": "accountant@campus.edu", "role": "accountant", "status": "ACTIVE", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR"},
		{"id": "usr-demo-student", "name": "Daniyal Raza", "email": "SCH-2026-01", "role": "student", "status": "ACTIVE", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR"},
		{"id": "usr-demo-parent", "name": "Raza ul Haq", "email": "+92 300 1234567", "role": "parent", "status": "ACTIVE", "branchId": "BR-LHR-01", "wingId": "WNG-LHR-SR"},
	}
	cols["liveRooms"] = []map[string]interface{}{
		{"id": "ROOM-DEMO-01", "title": "Grade 10 Physics Live Studio", "subject": "Physics", "grade": "Grade 10", "hostName": "Farhan Ali", "status": "SCHEDULED", "startedAt": ""},
	}
	livePolicy := map[string]interface{}{
		"allowStudentAudio": true,
		"allowStudentVideo": false,
		"allowWhiteboard":   true,
		"allowRecording":    false,
	}
	return cols, livePolicy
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
	cols, pol := createInitialSchoolDemoCollectionsGo()
	sess := &demoSessionGo{
		SID:         p.SID,
		Suite:       normalizeDemoSuiteGo(p.Suite),
		PlanID:      planID,
		Role:        role,
		IPHash:      p.IPHash,
		IAT:         p.IAT,
		EXP:         p.EXP,
		Collections: cols,
		LivePolicy:  pol,
	}
	demoSessionsGo[p.SID] = sess
	return sess
}

func isDemoBlockedPathGo(pathname, method, contentType string) (bool, string) {
	p := strings.ToLower(strings.TrimSpace(pathname))
	m := strings.ToUpper(strings.TrimSpace(method))
	ct := strings.ToLower(strings.TrimSpace(contentType))

	if strings.HasPrefix(p, "/api/superadmin") {
		return true, "SuperAdmin governance routes are disabled in Live Demo."
	}
	if strings.HasPrefix(p, "/api/public/checkout") || strings.HasPrefix(p, "/api/payment-gateways") || strings.HasPrefix(p, "/api/billing") || strings.HasPrefix(p, "/api/wallet") || strings.HasPrefix(p, "/api/webhooks") {
		return true, "Payment execution and financial webhooks are disabled in Live Demo."
	}
	if strings.HasPrefix(p, "/api/support") || strings.HasPrefix(p, "/api/notifications") || strings.HasPrefix(p, "/api/sms") || strings.HasPrefix(p, "/api/whatsapp") {
		return true, "External messaging (SMS, WhatsApp, Email, Support) is disabled in Live Demo."
	}
	if strings.HasPrefix(p, "/api/school/payment-gateways") || strings.HasPrefix(p, "/api/school/webhooks") || strings.HasPrefix(p, "/api/school/reminders/dispatch") || strings.HasPrefix(p, "/api/school/whatsapp") || strings.HasPrefix(p, "/api/school/sms") || strings.HasPrefix(p, "/api/school/email") {
		return true, "Live payment gateways and external SMS/Email dispatch are disabled in Live Demo."
	}
	if strings.Contains(p, "/recordings/upload") || strings.Contains(p, "/upload") || (m != http.MethodGet && strings.Contains(ct, "multipart/form-data")) {
		return true, "Persistent file uploads are disabled in Live Demo."
	}
	if m != http.MethodGet && m != http.MethodHead && m != http.MethodOptions && !strings.HasPrefix(p, "/api/school") && !strings.HasPrefix(p, "/api/public/demo") {
		return true, "Real database mutations outside the School Live Demo sandbox are disabled."
	}
	return false, ""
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
		colKeyRaw = parts[0]
	}
	itemID := ""
	if len(parts) > 1 {
		if unesc, err := url.PathUnescape(parts[1]); err == nil {
			itemID = unesc
		} else {
			itemID = parts[1]
		}
	}

	keyMap := map[string]string{
		"branches":      "branches",
		"wings":         "wings",
		"students":      "students",
		"admissions":    "admissions",
		"teachers":      "teachers",
		"fees":          "fees",
		"challans":      "fees",
		"attendance":    "attendance",
		"expenses":      "expenses",
		"exams":         "exams",
		"timetables":    "timetables",
		"homework":      "homework",
		"announcements": "announcements",
		"portal-users":  "portalUsers",
		"live-classes":  "liveRooms",
	}

	sess.Mu.Lock()
	defer sess.Mu.Unlock()

	if colKeyRaw == "my-portal-profile" {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":      true,
			"sandbox": true,
			"profile": map[string]interface{}{
				"id":       "usr-demo-" + sess.Role,
				"role":     sess.Role,
				"tenantId": sess.SID,
				"planId":   sess.PlanID,
			},
		})
		return
	}

	if colKeyRaw == "live-classes" && len(parts) > 1 && parts[1] == "policy" {
		if r.Method == http.MethodGet {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok":      true,
				"sandbox": true,
				"policy":  sess.LivePolicy,
			})
			return
		}
		bodyMap := decodeJSONBodyMapGo(r)
		for k, v := range bodyMap {
			sess.LivePolicy[k] = v
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":      true,
			"sandbox": true,
			"policy":  sess.LivePolicy,
		})
		return
	}

	if colKeyRaw == "live-classes" && len(parts) > 1 && parts[1] == "recordings" {
		if r.Method == http.MethodGet {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok":         true,
				"sandbox":    true,
				"recordings": []interface{}{},
			})
			return
		}
		writeAPIJSON(w, http.StatusForbidden, map[string]interface{}{
			"ok":      false,
			"code":    "DEMO_ACTION_BLOCKED",
			"message": "Recording persistence is disabled in Live Demo.",
		})
		return
	}

	colName, ok := keyMap[colKeyRaw]
	if !ok {
		cleanKey := strings.Map(func(r rune) rune {
			if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
				return r
			}
			return '_'
		}, colKeyRaw)
		colName = "custom_" + cleanKey
	}

	items := sess.Collections[colName]
	if items == nil {
		items = []map[string]interface{}{}
		sess.Collections[colName] = items
	}

	method := strings.ToUpper(r.Method)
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
				"ok":       true,
				"sandbox":  true,
				"tenantId": sess.SID,
				"item":     found,
				colName:    items,
			})
			return
		}
		resp := map[string]interface{}{
			"ok":       true,
			"sandbox":  true,
			"tenantId": sess.SID,
			"planId":   sess.PlanID,
			"role":     sess.Role,
			"items":    items,
			"records":  items,
			colName:    items,
		}
		if colName == "liveRooms" {
			resp["rooms"] = items
		}
		writeAPIJSON(w, http.StatusOK, resp)
		return

	case http.MethodPost:
		payload := decodeJSONBodyMapGo(r)
		newID := ""
		if v, ok := payload["id"].(string); ok && strings.TrimSpace(v) != "" {
			newID = strings.TrimSpace(v)
		} else {
			prefix := strings.ToUpper(colName)
			if len(prefix) > 4 {
				prefix = prefix[:4]
			}
			newID = prefix + "-" + randomHexToken(3)
		}
		payload["id"] = newID
		payload["tenantId"] = sess.SID
		payload["sandbox"] = true
		payload["createdAt"] = demoNowFn().UTC().Format(time.RFC3339)

		updated := make([]map[string]interface{}, 0, len(items)+1)
		updated = append(updated, payload)
		updated = append(updated, items...)
		sess.Collections[colName] = updated

		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":        true,
			"sandbox":   true,
			"ephemeral": true,
			"id":        newID,
			"item":      payload,
			"record":    payload,
			colName:     updated,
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
						"ok":        true,
						"sandbox":   true,
						"ephemeral": true,
						"item":      items[i],
						colName:     items,
					})
					return
				}
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":        true,
			"sandbox":   true,
			"ephemeral": true,
			colName:     items,
		})
		return

	case http.MethodDelete:
		if itemID != "" {
			filtered := make([]map[string]interface{}, 0, len(items))
			for _, it := range items {
				if idStr, _ := it["id"].(string); idStr != itemID {
					filtered = append(filtered, it)
				}
			}
			sess.Collections[colName] = filtered
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{
				"ok":        true,
				"sandbox":   true,
				"ephemeral": true,
				"deletedId": itemID,
				colName:     filtered,
			})
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":        true,
			"sandbox":   true,
			"ephemeral": true,
		})
		return

	default:
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":        true,
			"sandbox":   true,
			"ephemeral": true,
		})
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
				"demoToken":        existingToken,
				"suite":            sess.Suite,
				"planId":           sess.PlanID,
				"role":             sess.Role,
				"startedAt":        sess.IAT,
				"expiresAt":        sess.EXP,
				"ttlSeconds":       int64(demoTTL / time.Second),
				"remainingSeconds": remSec,
			})
			return
		}
	}

	ipHash := demoHashIPGo(clientIPFromRequest(r))
	nowMs := demoNowFn().UnixMilli()
	disableRate := truthy(os.Getenv("SCS_DEMO_DISABLE_RATE_LIMIT"))

	demoMu.Lock()
	pruneExpiredDemoLocked(nowMs)

	if !forceNew {
		for _, existing := range demoSessionsGo {
			if existing != nil && existing.IPHash == ipHash && existing.Suite == suite && existing.EXP > nowMs+60000 {
				tok := signDemoTokenGo(demoTokenPayloadGo{
					SID:    existing.SID,
					Suite:  existing.Suite,
					PlanID: existing.PlanID,
					Role:   existing.Role,
					IPHash: existing.IPHash,
					IAT:    existing.IAT,
					EXP:    existing.EXP,
				})
				remSec := (existing.EXP - nowMs + 999) / 1000
				demoMu.Unlock()
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{
					"ok":               true,
					"reused":           true,
					"sandbox":          true,
					"demoToken":        tok,
					"suite":            existing.Suite,
					"planId":           existing.PlanID,
					"role":             existing.Role,
					"startedAt":        existing.IAT,
					"expiresAt":        existing.EXP,
					"ttlSeconds":       int64(demoTTL / time.Second),
					"remainingSeconds": remSec,
				})
				return
			}
		}
	}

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
	cols, pol := createInitialSchoolDemoCollectionsGo()
	sess := &demoSessionGo{
		SID:         sid,
		Suite:       suite,
		PlanID:      requestedPlan,
		Role:        requestedRole,
		IPHash:      ipHash,
		IAT:         nowMs,
		EXP:         expMs,
		Collections: cols,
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
		"demoToken":        tok,
		"suite":            suite,
		"planId":           requestedPlan,
		"role":             requestedRole,
		"startedAt":        nowMs,
		"expiresAt":        expMs,
		"ttlSeconds":       int64(demoTTL / time.Second),
		"remainingSeconds": int64(demoTTL / time.Second),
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
		"suite":            sess.Suite,
		"planId":           sess.PlanID,
		"role":             sess.Role,
		"startedAt":        sess.IAT,
		"expiresAt":        sess.EXP,
		"remainingSeconds": remSec,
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
		"ok":      true,
		"ended":   true,
		"sandbox": true,
	})
}

func registerDemoSandboxHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/public/demo/start", handlePublicDemoStartGo)
	mux.HandleFunc("/api/public/demo/session", handlePublicDemoSessionGo)
	mux.HandleFunc("/api/public/demo/end", handlePublicDemoEndGo)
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
