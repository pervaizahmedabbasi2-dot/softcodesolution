package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	school "scs-backend/backend/school_business"
)

func TestPostgresSQLRebindAndSchemaDDL(t *testing.T) {
	rawSQL := "SELECT * FROM local_school_live_rooms WHERE tenant_id = ? AND status = '?' AND title != 'what''?' AND scheduled_date = ?"
	pgSQL := school.RebindSQL(true, rawSQL)
	expected := "SELECT * FROM local_school_live_rooms WHERE tenant_id = $1 AND status = '?' AND title != 'what''?' AND scheduled_date = $2"
	if pgSQL != expected {
		t.Fatalf("unexpected RebindSQL output:\n got: %s\nwant: %s", pgSQL, expected)
	}
	if unchanged := school.RebindSQL(false, rawSQL); unchanged != rawSQL {
		t.Fatalf("sqlite RebindSQL should be no-op, got %s", unchanged)
	}

	ddl := school.LiveClassesSchemaDDL(true)
	for _, required := range []string{
		"local_school_live_rooms",
		"local_school_live_participants",
		"local_school_live_recordings",
		"local_school_live_chat_logs",
		"local_school_live_policies",
		"local_school_attendance",
		"local_school_audit_logs",
		"TIMESTAMP WITH TIME ZONE",
		"DOUBLE PRECISION",
	} {
		if !strings.Contains(ddl, required) {
			t.Fatalf("PostgreSQL DDL missing expected fragment %q", required)
		}
	}

	if !school.GradesMatchScope("Class 10", "Grade 10") {
		t.Fatalf("expected Class 10 to match Grade 10")
	}
	if school.GradesMatchScope("Class 8", "Class 10") {
		t.Fatalf("expected Class 8 not to match Class 10")
	}
	if !school.GradesMatchScope("Class 9", "All Classes") {
		t.Fatalf("expected All Classes to match any student grade")
	}
	if school.NormalizeSafeMediaURL("javascript:alert(1)") != "" {
		t.Fatalf("expected unsafe javascript: media URL to be rejected")
	}
	if school.NormalizeSafeMediaURL("https://vault.softcodesolution.pk/lec-1.mp4") == "" {
		t.Fatalf("expected https media URL to be preserved")
	}
}

func TestSchoolLiveClassesParityAndDualDB(t *testing.T) {
	mux := setupPhase3TestServer(t)
	tid := "tenant-go-live-test"
	today := time.Now().UTC().Format("2006-01-02")

	ownerHdr := map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "owner",
		"X-User-Name": "Malik Sahib",
	}
	principalHdr := map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "principal",
		"X-User-Id":   "PRN-01",
		"X-User-Name": "Dr. Tariq",
	}

	// 1. Default policy fetch + non-owner blocked + owner updates mode
	rec, body := doPhase3JSON(t, mux, http.MethodGet, "/api/school/live-classes/policy", nil, ownerHdr)
	if rec.Code != http.StatusOK || body["ok"] != true {
		t.Fatalf("expected 200 on live policy GET, got %d body=%v", rec.Code, body)
	}
	polMap, _ := body["policy"].(map[string]interface{})
	if polMap["campusOperatingMode"] != "hybrid" || polMap["allowOwnerStealthObserve"] != true || polMap["allowPrincipalStealthObserve"] != false {
		t.Fatalf("unexpected default live policy: %v", polMap)
	}

	recForbidden, _ := doPhase3JSON(t, mux, http.MethodPut, "/api/school/live-classes/policy", map[string]interface{}{
		"campusOperatingMode": "full_remote",
	}, principalHdr)
	if recForbidden.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-owner policy update, got %d", recForbidden.Code)
	}

	recUpd, updBody := doPhase3JSON(t, mux, http.MethodPut, "/api/school/live-classes/policy", map[string]interface{}{
		"campusOperatingMode":     "full_remote",
		"teacherLateAlertMinutes": 4,
	}, ownerHdr)
	if recUpd.Code != http.StatusOK {
		t.Fatalf("expected 200 on owner policy PUT, got %d body=%v", recUpd.Code, updBody)
	}
	updPol, _ := updBody["policy"].(map[string]interface{})
	if updPol["campusOperatingMode"] != "full_remote" {
		t.Fatalf("expected full_remote mode after update, got %v", updPol["campusOperatingMode"])
	}

	// 2. Sync timetable (idempotent)
	syncPayload := map[string]interface{}{
		"scheduledDate": today,
		"timetables": []map[string]interface{}{
			{
				"id":        "TT-PHY-10A",
				"period":    "Period 1",
				"time":      "08:00 AM - 08:45 AM",
				"grade":     "Class 10",
				"section":   "A",
				"subject":   "Physics",
				"teacherId": "TCH-01",
				"teacher":   "Prof. Rehan Alvi",
			},
			{
				"id":        "TT-MTH-08B",
				"period":    "Period 2",
				"time":      "09:00 AM - 09:45 AM",
				"grade":     "Class 8",
				"section":   "B",
				"subject":   "Mathematics",
				"teacherId": "TCH-02",
				"teacher":   "Ms. Ayesha Khan",
			},
		},
	}
	recSync, syncBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/sync-timetable", syncPayload, ownerHdr)
	if recSync.Code != http.StatusCreated || syncBody["createdCount"] != float64(2) {
		t.Fatalf("expected 201 with createdCount=2, got %d body=%v", recSync.Code, syncBody)
	}
	roomsRaw, _ := syncBody["rooms"].([]interface{})
	var physicsRoomID string
	for _, item := range roomsRaw {
		rm, _ := item.(map[string]interface{})
		if rm["subject"] == "Physics" {
			physicsRoomID, _ = rm["id"].(string)
		}
	}
	if physicsRoomID == "" {
		t.Fatalf("expected synced Physics room id")
	}

	recSyncAgain, syncAgainBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/sync-timetable", syncPayload, ownerHdr)
	if recSyncAgain.Code != http.StatusCreated || syncAgainBody["createdCount"] != float64(0) {
		t.Fatalf("expected idempotent 0 createdCount on second sync, got %d body=%v", recSyncAgain.Code, syncAgainBody)
	}

	// 3. Dynamic Owner Delegation ("Filhal Access")
	recLockTch, _ := doPhase3JSON(t, mux, http.MethodPut, "/api/school/live-classes/access-control", map[string]interface{}{
		"roleAccess": map[string]interface{}{
			"teacher": map[string]bool{
				"enabled":               false,
				"canGoLiveTimetable":    false,
				"canScheduleExtraClass": false,
			},
		},
	}, ownerHdr)
	if recLockTch.Code != http.StatusOK {
		t.Fatalf("expected 200 locking teacher access, got %d", recLockTch.Code)
	}

	tch1Hdr := map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "teacher",
		"X-User-Id":   "TCH-01",
		"X-User-Name": "Prof. Rehan Alvi",
	}
	tch2Hdr := map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "teacher",
		"X-User-Id":   "TCH-02",
		"X-User-Name": "Ms. Ayesha Khan",
	}

	recBlockedCreate, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms", map[string]interface{}{
		"title":       "Extra Optics",
		"roomType":    "extra_class",
		"targetGrade": "Class 10",
		"subject":     "Physics",
	}, tch1Hdr)
	if recBlockedCreate.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when global teacher live access disabled, got %d", recBlockedCreate.Code)
	}

	// Grant Filhal override to TCH-01 valid for 2 hours
	recGrant, _ := doPhase3JSON(t, mux, http.MethodPut, "/api/school/live-classes/access-control", map[string]interface{}{
		"userOverride": map[string]interface{}{
			"userId":    "TCH-01",
			"userName":  "Prof. Rehan Alvi",
			"role":      "teacher",
			"enabled":   true,
			"preset":    "filhal_full",
			"expiresAt": time.Now().UTC().Add(2 * time.Hour).Format(time.RFC3339),
			"permissions": map[string]bool{
				"enabled":                    true,
				"canGoLiveTimetable":         true,
				"canScheduleExtraClass":      true,
				"canHostParentPtm":           false,
				"canRecordLecture":           true,
				"canCommitVirtualAttendance": true,
			},
		},
	}, ownerHdr)
	if recGrant.Code != http.StatusOK {
		t.Fatalf("expected 200 granting Filhal override, got %d", recGrant.Code)
	}

	recStart, startBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/start", map[string]interface{}{}, tch1Hdr)
	if recStart.Code != http.StatusOK {
		t.Fatalf("expected TCH-01 with Filhal access to start room, got %d body=%v", recStart.Code, startBody)
	}
	startedRoom, _ := startBody["room"].(map[string]interface{})
	if startedRoom["status"] != "live" {
		t.Fatalf("expected status=live, got %v", startedRoom["status"])
	}

	recTch2Blocked, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms", map[string]interface{}{
		"title":       "Math Drill",
		"roomType":    "extra_class",
		"targetGrade": "Class 8",
	}, tch2Hdr)
	if recTch2Blocked.Code != http.StatusForbidden {
		t.Fatalf("expected TCH-02 to stay blocked, got %d", recTch2Blocked.Code)
	}

	// Expired Filhal grant for TCH-03 -> LIVE_ACCESS_EXPIRED
	_, _ = doPhase3JSON(t, mux, http.MethodPut, "/api/school/live-classes/access-control", map[string]interface{}{
		"userOverride": map[string]interface{}{
			"userId":      "TCH-03",
			"userName":    "Sir Bilal",
			"role":        "teacher",
			"enabled":     true,
			"expiresAt":   time.Now().UTC().Add(-2 * time.Minute).Format(time.RFC3339),
			"permissions": map[string]bool{"enabled": true, "canGoLiveTimetable": true},
		},
	}, ownerHdr)
	recExpired, expBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/live-classes/rooms", nil, map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "teacher",
		"X-User-Id":   "TCH-03",
		"X-User-Name": "Sir Bilal",
	})
	if recExpired.Code != http.StatusForbidden || expBody["error"] != "LIVE_ACCESS_EXPIRED" {
		t.Fatalf("expected 403 LIVE_ACCESS_EXPIRED, got %d body=%v", recExpired.Code, expBody)
	}

	// 4. Student class scope & silent observe restriction + Parent read-only status
	recStu10, stu10Body := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/join-token", map[string]interface{}{
		"grade": "Class 10",
	}, map[string]string{
		"X-Tenant-Id":     tid,
		"X-User-Role":     "student",
		"X-User-Id":       "STU-1001",
		"X-User-Name":     "Zayan Ahmed",
		"X-Student-Grade": "Class 10",
	})
	if recStu10.Code != http.StatusOK || stu10Body["isStealthObserver"] != false {
		t.Fatalf("expected Class 10 student join token, got %d body=%v", recStu10.Code, stu10Body)
	}
	if tok, _ := stu10Body["joinToken"].(string); tok == "" {
		t.Fatalf("expected non-empty student joinToken")
	}

	recStu8, stu8Body := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/join-token", map[string]interface{}{
		"grade": "Class 8",
	}, map[string]string{
		"X-Tenant-Id":     tid,
		"X-User-Role":     "student",
		"X-User-Id":       "STU-8001",
		"X-User-Name":     "Hamza Ali",
		"X-Student-Grade": "Class 8",
	})
	if recStu8.Code != http.StatusForbidden || stu8Body["error"] != "CLASS_SCOPE_FORBIDDEN" {
		t.Fatalf("expected 403 CLASS_SCOPE_FORBIDDEN, got %d body=%v", recStu8.Code, stu8Body)
	}

	recStuStealth, stuStealthBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/join-token", map[string]interface{}{
		"observeMode": "silent",
	}, map[string]string{
		"X-Tenant-Id":     tid,
		"X-User-Role":     "student",
		"X-User-Id":       "STU-1001",
		"X-User-Name":     "Zayan Ahmed",
		"X-Student-Grade": "Class 10",
	})
	if recStuStealth.Code != http.StatusForbidden || stuStealthBody["error"] != "STEALTH_OBSERVE_FORBIDDEN" {
		t.Fatalf("expected 403 STEALTH_OBSERVE_FORBIDDEN, got %d body=%v", recStuStealth.Code, stuStealthBody)
	}

	recParRooms, parBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/live-classes/rooms", nil, map[string]string{
		"X-Tenant-Id":     tid,
		"X-User-Role":     "parent",
		"X-User-Id":       "PAR-1001",
		"X-Student-Grade": "Class 10",
		"X-Child-Id":      "STU-1001",
		"X-Child-Name":    "Zayan Ahmed",
	})
	if recParRooms.Code != http.StatusOK {
		t.Fatalf("expected 200 on parent rooms GET, got %d body=%v", recParRooms.Code, parBody)
	}
	wardList, _ := parBody["childClassStatuses"].([]interface{})
	foundWardJoined := false
	for _, entry := range wardList {
		m, _ := entry.(map[string]interface{})
		if m["roomId"] == physicsRoomID && m["childJoined"] == true {
			foundWardJoined = true
		}
	}
	if !foundWardJoined {
		t.Fatalf("expected parent childClassStatuses to show childJoined=true for %s, got %v", physicsRoomID, wardList)
	}

	recParJoin, parJoinBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/join-token", map[string]interface{}{}, map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "parent",
		"X-User-Id":   "PAR-1001",
	})
	if recParJoin.Code != http.StatusForbidden || parJoinBody["error"] != "PARENT_ROOM_FORBIDDEN" {
		t.Fatalf("expected 403 PARENT_ROOM_FORBIDDEN, got %d body=%v", recParJoin.Code, parJoinBody)
	}

	// 5. Owner stealth join succeeds; Principal stealth blocked by default
	recOwnStealth, ownStealthBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/join-token", map[string]interface{}{
		"observeMode": "silent",
	}, ownerHdr)
	if recOwnStealth.Code != http.StatusOK || ownStealthBody["isStealthObserver"] != true || ownStealthBody["canPublish"] != false {
		t.Fatalf("expected Owner stealth observe 200, got %d body=%v", recOwnStealth.Code, ownStealthBody)
	}

	recPrnStealth, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/join-token", map[string]interface{}{
		"observeMode": "silent",
	}, principalHdr)
	if recPrnStealth.Code != http.StatusForbidden {
		t.Fatalf("expected Principal stealth to be blocked by default policy, got %d", recPrnStealth.Code)
	}

	// 6. Owner meeting cannot be controlled by a teacher
	recOwnRoom, ownRoomBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms", map[string]interface{}{
		"title":            "Principals Council",
		"roomType":         "owner_meeting",
		"targetRole":       "principal",
		"startImmediately": true,
	}, ownerHdr)
	if recOwnRoom.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating owner meeting, got %d body=%v", recOwnRoom.Code, ownRoomBody)
	}
	ownMeeting, _ := ownRoomBody["room"].(map[string]interface{})
	ownMeetingID, _ := ownMeeting["id"].(string)

	recTchCtrlOther, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+ownMeetingID+"/controls", map[string]interface{}{
		"action": "end_room",
	}, tch1Hdr)
	if recTchCtrlOther.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when teacher tries to control another host room, got %d", recTchCtrlOther.Code)
	}

	// 7. Substitute + attendance commit + recording approval + lock/end + Kill-Switch
	recSub, subBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/substitute", map[string]interface{}{
		"substituteTeacherId":   "TCH-09",
		"substituteTeacherName": "Dr. Salman Raza",
	}, principalHdr)
	if recSub.Code != http.StatusOK {
		t.Fatalf("expected 200 assigning substitute, got %d body=%v", recSub.Code, subBody)
	}
	subRoom, _ := subBody["room"].(map[string]interface{})
	if subRoom["hostName"] != "Dr. Salman Raza" {
		t.Fatalf("expected hostName Dr. Salman Raza, got %v", subRoom["hostName"])
	}

	recAtt, attBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/attendance-commit", map[string]interface{}{}, tch1Hdr)
	if recAtt.Code != http.StatusOK || attBody["committedCount"] != float64(1) {
		t.Fatalf("expected committedCount=1 on attendance-commit, got %d body=%v", recAtt.Code, attBody)
	}

	recPostRec, postRecBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/recordings", map[string]interface{}{
		"roomId":          physicsRoomID,
		"title":           "Class 10 Physics Lecture 1",
		"grade":           "Class 10",
		"subject":         "Physics",
		"durationSeconds": 2400,
		"fileUrl":         "https://vault.softcodesolution.pk/lec-1.mp4",
	}, tch1Hdr)
	if recPostRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 recording upload, got %d body=%v", recPostRec.Code, postRecBody)
	}
	recObj, _ := postRecBody["recording"].(map[string]interface{})
	recID, _ := recObj["id"].(string)
	if recObj["approvalStatus"] != "pending" {
		t.Fatalf("expected pending approvalStatus for teacher recording, got %v", recObj["approvalStatus"])
	}

	_, stuRecBefore := doPhase3JSON(t, mux, http.MethodGet, "/api/school/live-classes/recordings", nil, map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "student",
	})
	if recsBefore, _ := stuRecBefore["recordings"].([]interface{}); len(recsBefore) != 0 {
		t.Fatalf("expected 0 student recordings before approval, got %d", len(recsBefore))
	}

	recApprove, _ := doPhase3JSON(t, mux, http.MethodPatch, "/api/school/live-classes/recordings/"+recID, map[string]interface{}{
		"approvalStatus": "approved",
	}, ownerHdr)
	if recApprove.Code != http.StatusOK {
		t.Fatalf("expected 200 on owner recording approval, got %d", recApprove.Code)
	}

	_, stuRecAfter := doPhase3JSON(t, mux, http.MethodGet, "/api/school/live-classes/recordings", nil, map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "student",
	})
	if recsAfter, _ := stuRecAfter["recordings"].([]interface{}); len(recsAfter) != 1 {
		t.Fatalf("expected 1 student recording after approval, got %d", len(recsAfter))
	}

	recLock, lockBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/controls", map[string]interface{}{
		"action": "lock",
	}, ownerHdr)
	if recLock.Code != http.StatusOK {
		t.Fatalf("expected 200 locking room, got %d", recLock.Code)
	}
	if rm, _ := lockBody["room"].(map[string]interface{}); rm["isLocked"] != true {
		t.Fatalf("expected isLocked=true, got %v", rm["isLocked"])
	}

	recEnd, endBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+physicsRoomID+"/controls", map[string]interface{}{
		"action": "end_room",
	}, ownerHdr)
	if recEnd.Code != http.StatusOK {
		t.Fatalf("expected 200 ending room, got %d", recEnd.Code)
	}
	if rm, _ := endBody["room"].(map[string]interface{}); rm["status"] != "ended" {
		t.Fatalf("expected status=ended, got %v", rm["status"])
	}

	// Emergency Kill Switch revokes all delegated access + clears Filhal overrides
	recKill, killBody := doPhase3JSON(t, mux, http.MethodPut, "/api/school/live-classes/access-control", map[string]interface{}{
		"revokeAllDelegated": true,
	}, ownerHdr)
	if recKill.Code != http.StatusOK || killBody["revokedAll"] != true {
		t.Fatalf("expected 200 kill-switch, got %d body=%v", recKill.Code, killBody)
	}

	recAfterKill, _ := doPhase3JSON(t, mux, http.MethodGet, "/api/school/live-classes/rooms", nil, tch1Hdr)
	if recAfterKill.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for teacher after kill switch, got %d", recAfterKill.Code)
	}
}

func TestSchoolLiveRoomWebSocketSignaling(t *testing.T) {
	mux := setupPhase3TestServer(t)
	srv := httptest.NewServer(mux)
	defer srv.Close()

	tid := "tenant-go-ws-test"
	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws/live-room"

	// Create room and mint 3 tokens (teacher, student, owner stealth observer)
	recCreate, createBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms", map[string]interface{}{
		"title":            "Grade 10 Math Live",
		"roomType":         "scheduled_class",
		"targetGrade":      "Class 10",
		"startImmediately": true,
	}, map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "teacher",
		"X-User-Id":   "TCH-WS-1",
		"X-User-Name": "Sir Farhan",
	})
	if recCreate.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating live WS test room, got %d body=%v", recCreate.Code, createBody)
	}
	rm, _ := createBody["room"].(map[string]interface{})
	roomID, _ := rm["id"].(string)

	_, teacherJoin := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+roomID+"/join-token", map[string]interface{}{}, map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "teacher",
		"X-User-Id":   "TCH-WS-1",
		"X-User-Name": "Sir Farhan",
	})
	_, studentJoin := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+roomID+"/join-token", map[string]interface{}{
		"grade": "Class 10",
	}, map[string]string{
		"X-Tenant-Id":     tid,
		"X-User-Role":     "student",
		"X-User-Id":       "STU-WS-1",
		"X-User-Name":     "Zoya Ali",
		"X-Student-Grade": "Class 10",
	})
	_, stealthJoin := doPhase3JSON(t, mux, http.MethodPost, "/api/school/live-classes/rooms/"+roomID+"/join-token", map[string]interface{}{
		"observeMode": "silent",
	}, map[string]string{
		"X-Tenant-Id": tid,
		"X-User-Role": "owner",
		"X-User-Id":   "OWN-WS-1",
		"X-User-Name": "Malik Sahib",
	})

	teacherTok, _ := teacherJoin["joinToken"].(string)
	studentTok, _ := studentJoin["joinToken"].(string)
	stealthTok, _ := stealthJoin["joinToken"].(string)

	// 1. Invalid token must be rejected
	badConn, _, err := websocket.DefaultDialer.Dial(wsURL+"?token=bad.jwt.token", nil)
	if err == nil {
		defer badConn.Close()
		var errMsg map[string]interface{}
		_ = badConn.ReadJSON(&errMsg)
		if errMsg["type"] != "error" {
			t.Fatalf("expected error message before close on invalid token, got %v", errMsg)
		}
		_, _, readErr := badConn.ReadMessage()
		if readErr == nil {
			t.Fatalf("expected connection close on invalid token")
		}
	}

	dialWS := func(tok string) (*websocket.Conn, map[string]interface{}) {
		c, _, dErr := websocket.DefaultDialer.Dial(wsURL+"?token="+url.QueryEscape(tok), nil)
		if dErr != nil {
			t.Fatalf("dial ws: %v", dErr)
		}
		var state map[string]interface{}
		if rErr := c.ReadJSON(&state); rErr != nil {
			t.Fatalf("read initial room:state: %v", rErr)
		}
		if state["type"] != "room:state" {
			t.Fatalf("expected first ws message room:state, got %v", state)
		}
		return c, state
	}

	teacherConn, _ := dialWS(teacherTok)
	defer teacherConn.Close()

	studentConn, _ := dialWS(studentTok)
	defer studentConn.Close()

	stealthConn, stealthState := dialWS(stealthTok)
	defer stealthConn.Close()

	if stealthState["isStealthObserver"] != true {
		t.Fatalf("expected stealthState.isStealthObserver=true")
	}
	if roster, _ := stealthState["roster"].([]interface{}); len(roster) != 2 {
		t.Fatalf("expected 2 visible peers in stealth roster, got %d", len(roster))
	}

	// Teacher sends whiteboard stroke + chat; Stealth sends chat (must be blocked)
	_ = teacherConn.WriteJSON(map[string]interface{}{
		"type": "wb:stroke",
		"stroke": map[string]interface{}{
			"id":     "STRK-GO-1",
			"color":  "#111827",
			"width":  3,
			"points": [][]int{{10, 10}, {40, 50}},
		},
	})
	_ = teacherConn.WriteJSON(map[string]interface{}{
		"type":    "chat:send",
		"id":      "CHAT-GO-1",
		"message": "Welcome to Calculus Lesson 1",
	})
	_ = stealthConn.WriteJSON(map[string]interface{}{
		"type":    "chat:send",
		"message": "Should be blocked",
	})

	_ = studentConn.SetReadDeadline(time.Now().Add(2 * time.Second))
	sawStroke := false
	sawChat := false
	for i := 0; i < 6 && (!sawStroke || !sawChat); i++ {
		_, raw, rErr := studentConn.ReadMessage()
		if rErr != nil {
			break
		}
		var msg map[string]interface{}
		if json.Unmarshal(raw, &msg) == nil {
			if msg["type"] == "peer:joined" {
				if peer, _ := msg["peer"].(map[string]interface{}); peer["role"] == "owner" {
					t.Fatalf("student must never receive peer:joined for stealth observer")
				}
			}
			if msg["type"] == "wb:stroke" {
				if st, _ := msg["stroke"].(map[string]interface{}); st["id"] == "STRK-GO-1" {
					sawStroke = true
				}
			}
			if msg["type"] == "chat:message" {
				if ch, _ := msg["chat"].(map[string]interface{}); ch["message"] == "Welcome to Calculus Lesson 1" {
					sawChat = true
				}
			}
		}
	}
	if !sawStroke || !sawChat {
		t.Fatalf("student expected wb:stroke (%v) and chat:message (%v)", sawStroke, sawChat)
	}

	_ = stealthConn.SetReadDeadline(time.Now().Add(2 * time.Second))
	sawStealthBlocked := false
	for i := 0; i < 6 && !sawStealthBlocked; i++ {
		_, raw, rErr := stealthConn.ReadMessage()
		if rErr != nil {
			break
		}
		var msg map[string]interface{}
		if json.Unmarshal(raw, &msg) == nil {
			if msg["type"] == "error" && msg["error"] == "STEALTH_READONLY" {
				sawStealthBlocked = true
			}
		}
	}
	if !sawStealthBlocked {
		t.Fatalf("expected STEALTH_READONLY error when stealth observer tries to send chat")
	}
}
