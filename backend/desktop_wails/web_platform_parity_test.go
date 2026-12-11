package main

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"database/sql"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

var (
	platformParityDBs        sync.Map // *http.ServeMux -> string (dbPath)
	platformParityTokenCache sync.Map // string (dbPath+"|"+uid) -> string
)

func setupPlatformParityServer(t *testing.T) *http.ServeMux {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "platform_parity_test.db")
	t.Setenv("SOFTCODE_SQLITE_DB", dbPath)
	t.Setenv("SCS_VAULT_MASTER_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	t.Setenv("SCS_BLIND_INDEX_KEY", "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789")
	t.Setenv("SCS_BOT_SECRET", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	t.Setenv("ARGON2_MEMORY_KB", "16384")
	t.Setenv("ARGON2_VIP_MEMORY_KB", "8192")

	mux := http.NewServeMux()
	registerPlatformCoreHTTPRoutesGo(mux)
	registerLicensesHTTPRoutesGo(mux)
	registerI18nHTTPRoutesGo(mux)
	registerSupportHTTPRoutesGo(mux)
	registerAuthSecurityHTTPRoutesGo(mux)
	registerPhase3HardwareHTTPRoutes(mux)
	registerBusinessVerticalsHTTPRoutesGo(mux)
	platformParityDBs.Store(mux, dbPath)
	t.Cleanup(func() {
		platformParityDBs.Delete(mux)
	})
	return mux
}

func mintPlatformParityToken(t *testing.T, dbPath string, userID string, req *http.Request) string {
	t.Helper()
	uid := strings.TrimSpace(userID)
	if uid == "" {
		uid = "usr-platform-super"
	}
	cacheKey := dbPath + "|" + uid
	if tok, ok := platformParityTokenCache.Load(cacheKey); ok {
		return tok.(string)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		t.Fatalf("openRegisterDB: %v", err)
	}
	defer db.Close()
	if err := ensureAuthSchemaAndSeed(ctx, db); err != nil {
		t.Fatalf("ensureAuthSchemaAndSeed: %v", err)
	}

	email := strings.ToLower(uid) + "@softcode-parity.local"
	_, err = db.ExecContext(ctx, `
		INSERT INTO auth_users (id, tenant_id, email, password_hash, role, status, failed_login_count)
		VALUES ($1, 'tenant-root-platform', $2, 'test-hash', 'super_admin', 'active', 0)
		ON CONFLICT (id) DO NOTHING
	`, uid, email)
	if err != nil {
		t.Fatalf("seed parity auth_users: %v", err)
	}

	user := authUser{
		ID:       uid,
		TenantID: sql.NullString{String: "tenant-root-platform", Valid: true},
		Email:    email,
		Role:     "super_admin",
		Status:   "active",
	}
	tok, _, err := createAuthSession(ctx, db, user, true, req)
	if err != nil {
		t.Fatalf("createAuthSession: %v", err)
	}
	platformParityTokenCache.Store(cacheKey, tok)
	return tok
}

func doPlatformParityJSON(t *testing.T, mux *http.ServeMux, method, target string, body interface{}, headers map[string]string, withAuth bool) (*httptest.ResponseRecorder, map[string]interface{}) {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		rawBytes, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		buf.Write(rawBytes)
	}
	req := httptest.NewRequest(method, target, &buf)
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	if withAuth && req.Header.Get("Authorization") == "" {
		if dbPathVal, ok := platformParityDBs.Load(mux); ok {
			tok := mintPlatformParityToken(t, dbPathVal.(string), req.Header.Get("X-User-Id"), req)
			req.Header.Set("Authorization", "Bearer "+tok)
		}
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	var out map[string]interface{}
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec, out
}

func TestPlatformCoreG1Parity(t *testing.T) {
	mux := setupPlatformParityServer(t)

	for _, ep := range []string{
		"/api/health",
		"/api/platform/health",
		"/api/modules",
		"/api/platform/modules",
		"/api/database/status",
		"/api/business-types",
		"/api/public/business-types",
		"/api/public/business-plan-matrix",
		"/api/services/catalog",
	} {
		rec, out := doPlatformParityJSON(t, mux, http.MethodGet, ep, nil, nil, false)
		if rec.Code != http.StatusOK || out["ok"] != true {
			t.Fatalf("%s expected 200 ok=true, got %d: %s", ep, rec.Code, rec.Body.String())
		}
	}

	recToggle, outToggle := doPlatformParityJSON(t, mux, http.MethodPost, "/api/services/toggle", map[string]interface{}{
		"serviceKey": "svc-auth",
		"enabled":    false,
	}, nil, true)
	if recToggle.Code != http.StatusOK || outToggle["ok"] != true {
		t.Fatalf("services toggle failed: %d %s", recToggle.Code, recToggle.Body.String())
	}

	recInvite, outInvite := doPlatformParityJSON(t, mux, http.MethodPost, "/api/team/invite", map[string]interface{}{
		"name":  "Sara Ahmed",
		"email": "sara.parity@softcode.local",
		"role":  "SUPPORT_LEAD",
	}, nil, true)
	if recInvite.Code != http.StatusOK || outInvite["ok"] != true {
		t.Fatalf("team invite failed: %d %s", recInvite.Code, recInvite.Body.String())
	}
	member, _ := outInvite["member"].(map[string]interface{})
	memberID, _ := member["id"].(string)
	if memberID == "" {
		t.Fatalf("missing member id: %#v", outInvite)
	}

	recMembers, outMembers := doPlatformParityJSON(t, mux, http.MethodGet, "/api/team/members", nil, nil, true)
	if recMembers.Code != http.StatusOK || outMembers["ok"] != true {
		t.Fatalf("team members list failed: %d %s", recMembers.Code, recMembers.Body.String())
	}

	recDel, outDel := doPlatformParityJSON(t, mux, http.MethodDelete, "/api/team/members/"+memberID, nil, nil, true)
	if recDel.Code != http.StatusOK || outDel["ok"] != true {
		t.Fatalf("team delete failed: %d %s", recDel.Code, recDel.Body.String())
	}
}

func TestLicensesAndI18nG2Parity(t *testing.T) {
	mux := setupPlatformParityServer(t)

	recPub, outPub := doPlatformParityJSON(t, mux, http.MethodGet, "/api/license/public-key", nil, nil, false)
	if recPub.Code != http.StatusOK || outPub["ok"] != true || strings.TrimSpace(outPub["ed25519PublicKey"].(string)) == "" {
		t.Fatalf("license public-key failed: %d %s", recPub.Code, recPub.Body.String())
	}

	recGen, outGen := doPlatformParityJSON(t, mux, http.MethodPost, "/api/license/generate", map[string]interface{}{
		"clientName":          "Parity Academy",
		"companyName":         "Parity Academy Pvt Ltd",
		"tier":                "ENTERPRISE_UNLIMITED",
		"maxDevices":          25,
		"hardwareFingerprint": "hw_parity_001",
	}, nil, true)
	if recGen.Code != http.StatusOK || outGen["ok"] != true {
		t.Fatalf("license generate failed: %d %s", recGen.Code, recGen.Body.String())
	}
	licMap, _ := outGen["license"].(map[string]interface{})
	licKey, _ := licMap["key"].(string)
	if licKey == "" {
		t.Fatalf("generated license missing key: %#v", outGen)
	}

	recVerify, outVerify := doPlatformParityJSON(t, mux, http.MethodPost, "/api/license/verify", map[string]interface{}{
		"key":                 licKey,
		"hardwareFingerprint": "hw_parity_001",
	}, nil, false)
	if recVerify.Code != http.StatusOK || outVerify["ok"] != true || outVerify["valid"] != true {
		t.Fatalf("license verify failed: %d %s", recVerify.Code, recVerify.Body.String())
	}

	recRevoke, outRevoke := doPlatformParityJSON(t, mux, http.MethodPost, "/api/license/revoke", map[string]interface{}{
		"key": licKey,
	}, nil, true)
	if recRevoke.Code != http.StatusOK || outRevoke["ok"] != true {
		t.Fatalf("license revoke failed: %d %s", recRevoke.Code, recRevoke.Body.String())
	}

	// i18n pack import + retrieval + local curated glossary translation (offline deterministic)
	recImport, outImport := doPlatformParityJSON(t, mux, http.MethodPost, "/api/i18n/pack/import", map[string]interface{}{
		"lang": "fr",
		"entries": map[string]string{
			"Fee Voucher": "Bon de frais",
		},
	}, nil, true)
	if recImport.Code != http.StatusOK || outImport["ok"] != true {
		t.Fatalf("i18n import failed: %d %s", recImport.Code, recImport.Body.String())
	}

	recPack, outPack := doPlatformParityJSON(t, mux, http.MethodGet, "/api/i18n/pack/fr", nil, nil, false)
	if recPack.Code != http.StatusOK || outPack["ok"] != true {
		t.Fatalf("i18n pack get failed: %d %s", recPack.Code, recPack.Body.String())
	}

	recSummary, outSummary := doPlatformParityJSON(t, mux, http.MethodGet, "/api/i18n/packs/summary", nil, nil, false)
	if recSummary.Code != http.StatusOK || outSummary["ok"] != true {
		t.Fatalf("i18n summary failed: %d %s", recSummary.Code, recSummary.Body.String())
	}

	recTrans, outTrans := doPlatformParityJSON(t, mux, http.MethodPost, "/api/i18n/translate", map[string]interface{}{
		"targetLang": "fr",
		"texts":      []string{"Fee Voucher"},
	}, nil, false)
	if recTrans.Code != http.StatusOK || outTrans["ok"] != true {
		t.Fatalf("i18n translate failed: %d %s", recTrans.Code, recTrans.Body.String())
	}
}

func TestSupportDeskG4Parity(t *testing.T) {
	mux := setupPlatformParityServer(t)

	recTicket, outTicket := doPlatformParityJSON(t, mux, http.MethodPost, "/api/support/tickets", map[string]interface{}{
		"requesterName":   "Usman Tariq",
		"requesterEmail":  "usman@parity-school.edu.pk",
		"companyName":     "Parity Public School",
		"subjectCategory": "saas-rental",
		"subjectTitle":    "Need School ERP License Info",
		"message":         "Looking for SaaS pricing for 500 students.",
	}, nil, false)
	if recTicket.Code != http.StatusOK || outTicket["ok"] != true {
		t.Fatalf("create ticket failed: %d %s", recTicket.Code, recTicket.Body.String())
	}
	tObj, _ := outTicket["ticket"].(map[string]interface{})
	ticketID, _ := tObj["id"].(string)
	ticketNo, _ := tObj["ticketNo"].(string)
	trackingPin, _ := outTicket["trackingPin"].(string)
	if ticketID == "" || ticketNo == "" || trackingPin == "" {
		t.Fatalf("incomplete ticket response: %#v", outTicket)
	}

	recTrack, outTrack := doPlatformParityJSON(t, mux, http.MethodGet, "/api/support/tickets/track?ticketNo="+ticketNo+"&pin="+trackingPin, nil, nil, false)
	if recTrack.Code != http.StatusOK || outTrack["ok"] != true {
		t.Fatalf("track ticket failed: %d %s", recTrack.Code, recTrack.Body.String())
	}

	recPubReply, outPubReply := doPlatformParityJSON(t, mux, http.MethodPost, "/api/support/tickets/public-reply", map[string]interface{}{
		"ticketNo": ticketNo,
		"pin":      trackingPin,
		"message":  "Please send invoice PDF.",
	}, nil, false)
	if recPubReply.Code != http.StatusOK || outPubReply["ok"] != true {
		t.Fatalf("public reply failed: %d %s", recPubReply.Code, recPubReply.Body.String())
	}

	recList, outList := doPlatformParityJSON(t, mux, http.MethodGet, "/api/support/tickets", nil, nil, true)
	if recList.Code != http.StatusOK || outList["ok"] != true {
		t.Fatalf("support tickets list failed: %d %s", recList.Code, recList.Body.String())
	}

	recAdminReply, outAdminReply := doPlatformParityJSON(t, mux, http.MethodPost, "/api/support/tickets/"+ticketID+"/reply", map[string]interface{}{
		"message": "Invoice PDF attached.",
	}, nil, true)
	if recAdminReply.Code != http.StatusOK || outAdminReply["ok"] != true {
		t.Fatalf("admin reply failed: %d %s", recAdminReply.Code, recAdminReply.Body.String())
	}

	recStatus, outStatus := doPlatformParityJSON(t, mux, http.MethodPut, "/api/support/tickets/"+ticketID+"/status", map[string]interface{}{
		"status": "RESOLVED",
	}, nil, true)
	if recStatus.Code != http.StatusOK || outStatus["ok"] != true {
		t.Fatalf("status update failed: %d %s", recStatus.Code, recStatus.Body.String())
	}

	recChat, outChat := doPlatformParityJSON(t, mux, http.MethodPost, "/api/support/chat", map[string]interface{}{
		"message": "What is your SaaS rental pricing?",
	}, nil, false)
	if recChat.Code != http.StatusOK || outChat["ok"] != true {
		t.Fatalf("support chat failed: %d %s", recChat.Code, recChat.Body.String())
	}

	recBot, outBot := doPlatformParityJSON(t, mux, http.MethodGet, "/api/support/bot-config", nil, nil, true)
	if recBot.Code != http.StatusOK || outBot["ok"] != true {
		t.Fatalf("bot-config get failed: %d %s", recBot.Code, recBot.Body.String())
	}

	recSmtp, outSmtp := doPlatformParityJSON(t, mux, http.MethodGet, "/api/support/smtp-settings", nil, nil, true)
	if recSmtp.Code != http.StatusOK || outSmtp["ok"] != true {
		t.Fatalf("smtp-settings get failed: %d %s", recSmtp.Code, recSmtp.Body.String())
	}
}

func TestAuthSecurityAndPasskeysG5Parity(t *testing.T) {
	mux := setupPlatformParityServer(t)

	// 1. Challenge endpoint
	recChal, outChal := doPlatformParityJSON(t, mux, http.MethodGet, "/api/auth/challenge?mode=register_puzzle", nil, nil, false)
	if recChal.Code != http.StatusOK || outChal["ok"] != true || outChal["challengeToken"] == "" {
		t.Fatalf("auth challenge failed: %d %s", recChal.Code, recChal.Body.String())
	}
	if _, hasPuzzle := outChal["puzzle"].(map[string]interface{}); !hasPuzzle {
		t.Fatalf("expected puzzle in register_puzzle challenge: %#v", outChal)
	}

	// 2. Intruder snapshot + security intruders/lock/unlock/reset
	recSnap, outSnap := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/record-intruder-snapshot", map[string]interface{}{
		"email":    "intruder.test@softcode.local",
		"snapshot": "data:image/png;base64,TESTSNAP",
		"browser":  "Chrome",
		"city":     "Lahore",
	}, nil, false)
	if recSnap.Code != http.StatusOK || outSnap["ok"] != true {
		t.Fatalf("record-intruder-snapshot failed: %d %s", recSnap.Code, recSnap.Body.String())
	}

	recIntruders, outIntruders := doPlatformParityJSON(t, mux, http.MethodGet, "/api/auth/security/intruders", nil, nil, true)
	if recIntruders.Code != http.StatusOK || outIntruders["ok"] != true {
		t.Fatalf("security intruders failed: %d %s", recIntruders.Code, recIntruders.Body.String())
	}
	intrudersSlice, _ := outIntruders["intruders"].([]interface{})
	if len(intrudersSlice) == 0 {
		t.Fatalf("expected at least 1 intruder log")
	}
	firstIntruder, _ := intrudersSlice[0].(map[string]interface{})
	if firstIntruder["email"] != "intruder.test@softcode.local" {
		t.Fatalf("expected decrypted intruder email, got %v", firstIntruder["email"])
	}

	recLock, outLock := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/security/lock", map[string]interface{}{
		"email": "intruder.test@softcode.local",
	}, nil, true)
	if recLock.Code != http.StatusOK || outLock["ok"] != true {
		t.Fatalf("security lock failed: %d %s", recLock.Code, recLock.Body.String())
	}

	recUnlock, outUnlock := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/security/unlock", map[string]interface{}{
		"email": "intruder.test@softcode.local",
	}, nil, true)
	if recUnlock.Code != http.StatusOK || outUnlock["ok"] != true {
		t.Fatalf("security unlock failed: %d %s", recUnlock.Code, recUnlock.Body.String())
	}

	recReset, outReset := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/security/reset-password", map[string]interface{}{
		"email": "intruder.test@softcode.local",
	}, nil, true)
	if recReset.Code != http.StatusOK || outReset["ok"] != true || outReset["tempPassword"] == "" {
		t.Fatalf("security reset-password failed: %d %s", recReset.Code, recReset.Body.String())
	}

	// 3. Vault status, public-keys, VIP enable/lock/unlock, crypto-shred
	recVaultPub, outVaultPub := doPlatformParityJSON(t, mux, http.MethodGet, "/api/auth/vault/public-keys", nil, nil, false)
	if recVaultPub.Code != http.StatusOK || outVaultPub["ok"] != true {
		t.Fatalf("vault public-keys failed: %d %s", recVaultPub.Code, recVaultPub.Body.String())
	}

	recVaultStatus, outVaultStatus := doPlatformParityJSON(t, mux, http.MethodGet, "/api/auth/vault/status", nil, nil, true)
	if recVaultStatus.Code != http.StatusOK || outVaultStatus["ok"] != true {
		t.Fatalf("vault status failed: %d %s", recVaultStatus.Code, recVaultStatus.Body.String())
	}

	recVipEnable, outVipEnable := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/vault/vip-enable", map[string]interface{}{
		"tenantId":      "tenant-vip-parity",
		"vipPassphrase": "StrongVipPassword#2026",
	}, nil, true)
	if recVipEnable.Code != http.StatusOK || outVipEnable["ok"] != true {
		t.Fatalf("vip-enable failed: %d %s", recVipEnable.Code, recVipEnable.Body.String())
	}

	recVipLock, _ := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/vault/vip-lock", map[string]interface{}{
		"tenantId": "tenant-vip-parity",
	}, nil, true)
	if recVipLock.Code != http.StatusOK {
		t.Fatalf("vip-lock failed: %d", recVipLock.Code)
	}

	recVipWrong, _ := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/vault/vip-unlock", map[string]interface{}{
		"tenantId":      "tenant-vip-parity",
		"vipPassphrase": "WrongPassword123",
	}, nil, true)
	if recVipWrong.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on wrong VIP passphrase, got %d", recVipWrong.Code)
	}

	recVipOk, outVipOk := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/vault/vip-unlock", map[string]interface{}{
		"tenantId":      "tenant-vip-parity",
		"vipPassphrase": "StrongVipPassword#2026",
	}, nil, true)
	if recVipOk.Code != http.StatusOK || outVipOk["ok"] != true {
		t.Fatalf("vip-unlock failed: %d %s", recVipOk.Code, recVipOk.Body.String())
	}

	recShred, outShred := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/vault/crypto-shred", map[string]interface{}{
		"tenantId": "tenant-vip-parity",
	}, nil, true)
	if recShred.Code != http.StatusOK || outShred["ok"] != true {
		t.Fatalf("crypto-shred failed: %d %s", recShred.Code, recShred.Body.String())
	}

	// 4. WebAuthn Passkey end-to-end (ECDSA P-256)
	privKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("generate ecdsa key: %v", err)
	}
	spkiDer, err := x509.MarshalPKIXPublicKey(&privKey.PublicKey)
	if err != nil {
		t.Fatalf("marshal spki: %v", err)
	}
	spkiB64u := base64.RawURLEncoding.EncodeToString(spkiDer)
	credIDB64u := base64.RawURLEncoding.EncodeToString([]byte("cred-parity-ecdsa-01"))

	recRegOpts, outRegOpts := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/passkey/register-options", map[string]interface{}{
		"email":    "usr-platform-super@softcode-parity.local",
		"fullName": "Super Admin",
	}, nil, true)
	if recRegOpts.Code != http.StatusOK || outRegOpts["ok"] != true {
		t.Fatalf("passkey register-options failed: %d %s", recRegOpts.Code, recRegOpts.Body.String())
	}
	regChallenge, _ := outRegOpts["challenge"].(string)
	regChalToken, _ := outRegOpts["challengeToken"].(string)

	regClientDataBytes, _ := json.Marshal(map[string]string{
		"type":      "webauthn.create",
		"challenge": regChallenge,
		"origin":    "http://localhost:3000",
	})
	recEnroll, outEnroll := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/passkey/enroll", map[string]interface{}{
		"email":          "usr-platform-super@softcode-parity.local",
		"challengeToken": regChalToken,
		"clientDataJSON": base64.RawURLEncoding.EncodeToString(regClientDataBytes),
		"credentialId":   credIDB64u,
		"publicKeySpki":  spkiB64u,
		"deviceLabel":    "Parity Test Key",
	}, map[string]string{"Origin": "http://localhost:3000"}, true)
	if recEnroll.Code != http.StatusOK || outEnroll["ok"] != true {
		t.Fatalf("passkey enroll failed: %d %s", recEnroll.Code, recEnroll.Body.String())
	}
	pkObj, _ := outEnroll["passkey"].(map[string]interface{})
	pkID, _ := pkObj["id"].(string)

	recPkList, outPkList := doPlatformParityJSON(t, mux, http.MethodGet, "/api/auth/passkey/list?email=usr-platform-super@softcode-parity.local", nil, nil, true)
	if recPkList.Code != http.StatusOK || outPkList["ok"] != true {
		t.Fatalf("passkey list failed: %d %s", recPkList.Code, recPkList.Body.String())
	}
	pkItems, _ := outPkList["passkeys"].([]interface{})
	if len(pkItems) == 0 {
		t.Fatalf("expected enrolled passkey in list")
	}

	recLogOpts, outLogOpts := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/passkey/login-options", map[string]interface{}{
		"email": "usr-platform-super@softcode-parity.local",
	}, nil, false)
	if recLogOpts.Code != http.StatusOK || outLogOpts["ok"] != true {
		t.Fatalf("passkey login-options failed: %d %s", recLogOpts.Code, recLogOpts.Body.String())
	}
	logChallenge, _ := outLogOpts["challenge"].(string)
	logChalToken, _ := outLogOpts["challengeToken"].(string)

	logClientDataBytes, _ := json.Marshal(map[string]string{
		"type":      "webauthn.get",
		"challenge": logChallenge,
		"origin":    "http://localhost:3000",
	})
	rpHash := sha256.Sum256([]byte("localhost"))
	authData := make([]byte, 37)
	copy(authData[:32], rpHash[:])
	authData[32] = 0x05 // UP + UV
	binary.BigEndian.PutUint32(authData[33:37], 1)

	cdHash := sha256.Sum256(logClientDataBytes)
	signedPayload := append(append([]byte{}, authData...), cdHash[:]...)
	digest := sha256.Sum256(signedPayload)
	sigBytes, err := ecdsa.SignASN1(rand.Reader, privKey, digest[:])
	if err != nil {
		t.Fatalf("sign assertion: %v", err)
	}

	recLogVerify, outLogVerify := doPlatformParityJSON(t, mux, http.MethodPost, "/api/auth/passkey/login-verify", map[string]interface{}{
		"challengeToken":    logChalToken,
		"credentialId":      credIDB64u,
		"clientDataJSON":    base64.RawURLEncoding.EncodeToString(logClientDataBytes),
		"authenticatorData": base64.RawURLEncoding.EncodeToString(authData),
		"signature":         base64.RawURLEncoding.EncodeToString(sigBytes),
	}, map[string]string{"Origin": "http://localhost:3000"}, false)
	if recLogVerify.Code != http.StatusOK || outLogVerify["ok"] != true || strings.TrimSpace(outLogVerify["token"].(string)) == "" {
		t.Fatalf("passkey login-verify failed: %d %s", recLogVerify.Code, recLogVerify.Body.String())
	}

	if pkID != "" {
		recDelPk, outDelPk := doPlatformParityJSON(t, mux, http.MethodDelete, "/api/auth/passkey/"+pkID, nil, nil, true)
		if recDelPk.Code != http.StatusOK || outDelPk["ok"] != true {
			t.Fatalf("passkey delete failed: %d %s", recDelPk.Code, recDelPk.Body.String())
		}
	}
}

func TestBusinessVerticals32G6Parity(t *testing.T) {
	mux := setupPlatformParityServer(t)

	// 1. Verify Zero-Trust auth session enforcement across vertical endpoints
	recUnauth, _ := doPlatformParityJSON(t, mux, http.MethodGet, "/api/accounting/vouchers", nil, nil, false)
	if recUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauthenticated vertical request, got %d", recUnauth.Code)
	}

	// 2. Smoke check all GET endpoints across the 32 preserved business verticals & aliases
	getChecks := []struct {
		path string
		key  string
	}{
		{"/api/accounting/vouchers", "vouchers"},
		{"/api/auto/jobs", "jobs"},
		{"/api/auto/fleet", "fleet"},
		{"/api/bakery/batches", "batches"},
		{"/api/salon/appointments", "appointments"},
		{"/api/car-rental/rentals", "rentals"},
		{"/api/catering/orders", "orders"},
		{"/api/cleaning/schedules", "schedules"},
		{"/api/coaching/batches", "batches"},
		{"/api/construction/projects", "projects"},
		{"/api/dental/procedures", "procedures"},
		{"/api/diagnostic-lab/reports", "reports"},
		{"/api/marketing/campaigns", "campaigns"},
		{"/api/ecommerce/fulfillment", "parcels"},
		{"/api/ecommerce/pick-queue", "queue"},
		{"/api/fulfillment/pick-queue", "queue"},
		{"/api/events/bookings", "events"},
		{"/api/gym/members", "members"},
		{"/api/gym/checkins", "checkins"},
		{"/api/clinic/patients", "patients"},
		{"/api/clinic/appointments", "appointments"},
		{"/api/clinic/prescriptions", "prescriptions"},
		{"/api/hospital/patients", "patients"},
		{"/api/hospital/doctors", "doctors"},
		{"/api/hospital/appointments", "appointments"},
		{"/api/hospital/lab-tests", "tests"},
		{"/api/hotel/rooms", "rooms"},
		{"/api/hotel/reservations", "reservations"},
		{"/api/hotel/bookings", "bookings"},
		{"/api/hotel/housekeeping", "housekeeping"},
		{"/api/law-firm/cases", "cases"},
		{"/api/legal/cases", "cases"},
		{"/api/logistics/shipments", "shipments"},
		{"/api/logistics/waybill/EXP-PK-994102", "waybill"},
		{"/api/cargo/shipments", "shipments"},
		{"/api/cargo/waybill/EXP-PK-994102", "waybill"},
		{"/api/manufacturing/production-lines", "lines"},
		{"/api/ngo/campaigns", "campaigns"},
		{"/api/ngo/donations", "donations"},
		{"/api/ngo/beneficiaries", "beneficiaries"},
		{"/api/pharmacy/medicines", "medicines"},
		{"/api/pharmacy/barcode-lookup?code=896400112201", "recommendedBatch"},
		{"/api/pharmacy/sales", "sales"},
		{"/api/media-studio/shoots", "shoots"},
		{"/api/properties", "properties"},
		{"/api/properties/properties", "properties"},
		{"/api/properties/leases", "leases"},
		{"/api/properties/maintenance", "tickets"},
		{"/api/properties/payments", "payments"},
		{"/api/properties/rent-ledger", "ledger"},
		{"/api/realty/properties", "properties"},
		{"/api/real-estate/properties", "properties"},
		{"/api/realty/agreements", "agreements"},
		{"/api/realty/listings", "listings"},
		{"/api/realty/installments", "installments"},
		{"/api/restaurant/tables", "tables"},
		{"/api/restaurant/menu", "menu"},
		{"/api/restaurant/kds", "tickets"},
		{"/api/retail/products", "products"},
		{"/api/retail/barcode-lookup?code=890123456789", "product"},
		{"/api/retail/orders", "orders"},
		{"/api/solar/installations", "installations"},
		{"/api/supermarket/inventory", "items"},
		{"/api/travel/visas", "visas"},
		{"/api/travel/packages", "packages"},
		{"/api/travel/bookings", "bookings"},
		{"/api/travel/hotels", "hotels"},
		{"/api/travel/hotel-bookings", "bookings"},
		{"/api/veterinary/pets", "pets"},
		{"/api/vocational/courses", "courses"},
		{"/api/wholesale/orders", "orders"},
	}
	for _, tc := range getChecks {
		rec, out := doPlatformParityJSON(t, mux, http.MethodGet, tc.path, nil, nil, true)
		if rec.Code != http.StatusOK || out["ok"] != true {
			t.Fatalf("GET %s failed: %d %s", tc.path, rec.Code, rec.Body.String())
		}
		if _, exists := out[tc.key]; !exists {
			t.Fatalf("GET %s missing expected key %q: %v", tc.path, tc.key, out)
		}
	}

	// 3. Retail POS checkout + local_pos_orders encrypted persistence & decryption
	recChk, outChk := doPlatformParityJSON(t, mux, http.MethodPost, "/api/retail/checkout", map[string]interface{}{
		"items":         []map[string]interface{}{{"id": "prd-101", "qty": 2}},
		"total":         179.98,
		"paymentMethod": "Card",
		"customerName":  "Tariq Mahmood",
		"cashier":       "Cashier Ayesha",
	}, nil, true)
	if recChk.Code != http.StatusOK || outChk["ok"] != true || strings.TrimSpace(outChk["receiptNo"].(string)) == "" {
		t.Fatalf("retail checkout failed: %d %s", recChk.Code, recChk.Body.String())
	}

	// 4. Pharmacy dispense + local_pharmacy_sales persistence
	recDisp, outDisp := doPlatformParityJSON(t, mux, http.MethodPost, "/api/pharmacy/dispense", map[string]interface{}{
		"patient":     "Bilal Hussain",
		"doctor":      "Dr. Kamran",
		"totalAmount": 32.5,
		"itemsCount":  2,
	}, nil, true)
	if recDisp.Code != http.StatusOK || outDisp["ok"] != true {
		t.Fatalf("pharmacy dispense failed: %d %s", recDisp.Code, recDisp.Body.String())
	}

	// 5. Travel visa with linked hotel booking + status mutation
	recVisa, outVisa := doPlatformParityJSON(t, mux, http.MethodPost, "/api/travel/visas", map[string]interface{}{
		"clientName":          "Hina Qureshi",
		"country":             "Saudi Arabia",
		"includeHotelBooking": true,
		"hotelId":             "th-1",
		"hotelNights":         5,
	}, nil, true)
	if recVisa.Code != http.StatusOK || outVisa["ok"] != true {
		t.Fatalf("travel visa create failed: %d %s", recVisa.Code, recVisa.Body.String())
	}
	visaObj, _ := outVisa["visa"].(map[string]interface{})
	visaID, _ := visaObj["id"].(string)
	if visaID != "" {
		recVisaSt, outVisaSt := doPlatformParityJSON(t, mux, http.MethodPost, "/api/travel/visas/"+visaID+"/status", map[string]interface{}{
			"status": "APPROVED",
		}, nil, true)
		if recVisaSt.Code != http.StatusOK || outVisaSt["ok"] != true {
			t.Fatalf("travel visa status update failed: %d %s", recVisaSt.Code, recVisaSt.Body.String())
		}
	}

	// 6. Real estate property create + maintenance status update + NGO campaign + Clinic appointment + Hotel checkin/checkout
	recProp, outProp := doPlatformParityJSON(t, mux, http.MethodPost, "/api/properties", map[string]interface{}{
		"title":       "Gulberg Sky Office 9A",
		"monthlyRent": 3200,
	}, nil, true)
	if recProp.Code != http.StatusOK || outProp["ok"] != true {
		t.Fatalf("properties create failed: %d %s", recProp.Code, recProp.Body.String())
	}
	recMnt, outMnt := doPlatformParityJSON(t, mux, http.MethodPost, "/api/properties/maintenance/mnt-1/status", map[string]interface{}{
		"status": "RESOLVED",
	}, nil, true)
	if recMnt.Code != http.StatusOK || outMnt["ok"] != true {
		t.Fatalf("property maintenance status failed: %d %s", recMnt.Code, recMnt.Body.String())
	}
	recClinicApt, outClinicApt := doPlatformParityJSON(t, mux, http.MethodPost, "/api/clinic/appointments/apt-1/status", map[string]interface{}{
		"status": "COMPLETED",
	}, nil, true)
	if recClinicApt.Code != http.StatusOK || outClinicApt["ok"] != true {
		t.Fatalf("clinic appointment status failed: %d %s", recClinicApt.Code, recClinicApt.Body.String())
	}
	recHtlIn, outHtlIn := doPlatformParityJSON(t, mux, http.MethodPost, "/api/hotel/checkin", map[string]interface{}{
		"guestName": "Usman Tariq",
		"roomNo":    "102",
		"nights":    3,
	}, nil, true)
	if recHtlIn.Code != http.StatusOK || outHtlIn["ok"] != true {
		t.Fatalf("hotel checkin failed: %d %s", recHtlIn.Code, recHtlIn.Body.String())
	}
	folioObj, _ := outHtlIn["folio"].(map[string]interface{})
	folioNo, _ := folioObj["folioNo"].(string)
	if folioNo != "" {
		recHtlOut, outHtlOut := doPlatformParityJSON(t, mux, http.MethodPost, "/api/hotel/checkout", map[string]interface{}{
			"folioNo": folioNo,
		}, nil, true)
		if recHtlOut.Code != http.StatusOK || outHtlOut["ok"] != true {
			t.Fatalf("hotel checkout failed: %d %s", recHtlOut.Code, recHtlOut.Body.String())
		}
	}

	// 7. Legal, Auto, Salon, Gym, Restaurant, Logistics & NGO mutations
	for _, mut := range []struct {
		path string
		body map[string]interface{}
	}{
		{"/api/legal/cases", map[string]interface{}{"title": "Commercial Lease Dispute"}},
		{"/api/auto/jobs", map[string]interface{}{"vehicle": "Toyota Prado"}},
		{"/api/auto/jobs/job-1/status", map[string]interface{}{"status": "COMPLETED"}},
		{"/api/salon/appointments", map[string]interface{}{"client": "Zara Khan"}},
		{"/api/salon/appointments/sln-1/status", map[string]interface{}{"status": "COMPLETED"}},
		{"/api/gym/members", map[string]interface{}{"name": "Saad Ali"}},
		{"/api/gym/checkin", map[string]interface{}{"memberId": "gym-1"}},
		{"/api/restaurant/tables/T-02/status", map[string]interface{}{"status": "OCCUPIED", "guests": 2}},
		{"/api/restaurant/kds/KDS-301/status", map[string]interface{}{"status": "READY"}},
		{"/api/logistics/shipments", map[string]interface{}{"sender": "Karachi Port", "consignee": "Islamabad Hub"}},
		{"/api/logistics/shipments/crg-1/status", map[string]interface{}{"status": "DELIVERED"}},
		{"/api/ngo/campaigns", map[string]interface{}{"title": "Winter Blanket Drive"}},
		{"/api/ngo/donations", map[string]interface{}{"donorName": "Hassan Raza", "amount": 500, "campaign": "Winter Blanket Drive"}},
	} {
		recMut, outMut := doPlatformParityJSON(t, mux, http.MethodPost, mut.path, mut.body, nil, true)
		if recMut.Code != http.StatusOK || outMut["ok"] != true {
			t.Fatalf("POST %s failed: %d %s", mut.path, recMut.Code, recMut.Body.String())
		}
	}
}

func TestDemoSandboxAndActivationGateParity(t *testing.T) {
	t.Setenv("SCS_DEMO_DISABLE_RATE_LIMIT", "")
	dbPath := filepath.Join(t.TempDir(), "demo_activation_parity.db")
	t.Setenv("SOFTCODE_SQLITE_DB", dbPath)
	t.Setenv("SCS_VAULT_MASTER_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	t.Setenv("SCS_BLIND_INDEX_KEY", "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789")
	t.Setenv("SCS_SESSION_SECRET", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	t.Setenv("ARGON2_MEMORY_KB", "16384")
	t.Setenv("ARGON2_VIP_MEMORY_KB", "8192")

	mux := http.NewServeMux()
	registerAuthHTTPRoutes(mux)
	registerSuperadminHTTPRoutes(mux)
	registerPlatformCoreHTTPRoutesGo(mux)
	registerPlatformCheckoutHTTPRoutes(mux)
	registerSchoolCoreHTTPRoutesGo(mux)
	registerBusinessVerticalsHTTPRoutesGo(mux)
	registerDemoSandboxHTTPRoutesGo(mux)
	mux.HandleFunc("/api/register", handleRegister)
	handler := withDemoSandboxMiddlewareGo(mux)

	doJSON := func(method, target string, body interface{}, headers map[string]string) (*httptest.ResponseRecorder, map[string]interface{}) {
		var buf bytes.Buffer
		if body != nil {
			b, _ := json.Marshal(body)
			buf.Write(b)
		}
		req := httptest.NewRequest(method, target, &buf)
		req.Header.Set("Content-Type", "application/json")
		req.RemoteAddr = "203.0.113.45:41000"
		for k, v := range headers {
			req.Header.Set(k, v)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		var out map[string]interface{}
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec, out
	}

	// 1. Start ephemeral 1-hour Live Demo session
	recStart, outStart := doJSON(http.MethodPost, "/api/public/demo/start", map[string]interface{}{
		"suite":  "school_college",
		"planId": "starter",
		"role":   "owner",
	}, nil)
	if recStart.Code != http.StatusOK || outStart["ok"] != true {
		t.Fatalf("demo/start failed: %d %s", recStart.Code, recStart.Body.String())
	}
	demoToken, _ := outStart["demoToken"].(string)
	if demoToken == "" {
		t.Fatalf("expected non-empty demoToken")
	}
	demoHdr := map[string]string{"X-SCS-Demo-Token": demoToken}

	// 2. Mutations in demo mode stay strictly in-memory & never persist to SQLite
	recDemoPost, outDemoPost := doJSON(http.MethodPost, "/api/school/students", map[string]interface{}{
		"name":  "Ephemeral Demo Student",
		"grade": "Grade 10",
	}, demoHdr)
	if recDemoPost.Code != http.StatusOK || outDemoPost["ephemeral"] != true {
		t.Fatalf("demo school student POST failed: %d %s", recDemoPost.Code, recDemoPost.Body.String())
	}

	// Switch plan & role in demo session
	recPatch, outPatch := doJSON(http.MethodPatch, "/api/public/demo/session", map[string]interface{}{
		"planId": "enterprise",
		"role":   "principal",
	}, demoHdr)
	if recPatch.Code != http.StatusOK || outPatch["planId"] != "enterprise" || outPatch["role"] != "principal" {
		t.Fatalf("demo session PATCH failed: %d %s", recPatch.Code, recPatch.Body.String())
	}

	// 2b. Real School ERP endpoints return exact production keys in Demo mode (including read-only payment gateways)
	for _, schoolPath := range []string{
		"/api/school/workspace",
		"/api/school/staff",
		"/api/school/principals",
		"/api/school/branches",
		"/api/school/wings",
		"/api/school/attendance/policy",
		"/api/school/qr-scanner/access",
		"/api/school/academic-docs/policy",
		"/api/school/finance/monitoring",
		"/api/school/compliance-profile",
		"/api/school/payment-gateways",
	} {
		recS, outS := doJSON(http.MethodGet, schoolPath, nil, demoHdr)
		if recS.Code != http.StatusOK || outS["ok"] != true || outS["sandbox"] != true {
			t.Fatalf("expected 200 sandbox response for %s, got %d %s", schoolPath, recS.Code, recS.Body.String())
		}
	}

	// 3. ALL non-school endpoints (GET & write) plus real checkout, gateway mutations, dispatch, and uploads are blocked
	for _, blocked := range []struct {
		method string
		path   string
		body   interface{}
	}{
		{http.MethodGet, "/api/superadmin/clients", nil},
		{http.MethodGet, "/api/clinic/patients", nil},
		{http.MethodGet, "/api/properties", nil},
		{http.MethodPost, "/api/public/checkout", map[string]interface{}{"customerName": "Test", "customerEmail": "a@b.com", "gatewayId": "bank_transfer", "slipReference": "SLIP123"}},
		{http.MethodPost, "/api/school/payment-gateways/init", map[string]interface{}{"amount": 500}},
		{http.MethodPost, "/api/support/tickets", map[string]interface{}{"message": "hi"}},
		{http.MethodPost, "/api/school/live-classes/recordings/upload", map[string]interface{}{"title": "rec"}},
	} {
		recB, outB := doJSON(blocked.method, blocked.path, blocked.body, demoHdr)
		if recB.Code != http.StatusForbidden || outB["code"] != "DEMO_ACTION_BLOCKED" {
			t.Fatalf("expected 403 DEMO_ACTION_BLOCKED on %s %s, got %d %s", blocked.method, blocked.path, recB.Code, recB.Body.String())
		}
	}

	// 4. Rapid restart hits cooldown rate limit (429 DEMO_RATE_LIMITED)
	recRate, outRate := doJSON(http.MethodPost, "/api/public/demo/start", map[string]interface{}{
		"suite":    "school_college",
		"forceNew": true,
	}, nil)
	if recRate.Code != http.StatusTooManyRequests || outRate["code"] != "DEMO_RATE_LIMITED" {
		t.Fatalf("expected 429 DEMO_RATE_LIMITED on forceNew cooldown, got %d %s", recRate.Code, recRate.Body.String())
	}

	// 4b. Second concurrent visitor from the EXACT same IP gets a distinct isolated Demo ID with zero mixing
	recVisitor2, outVisitor2 := doJSON(http.MethodPost, "/api/public/demo/start", map[string]interface{}{
		"suite":  "school_college",
		"planId": "pro",
		"role":   "teacher",
	}, nil)
	if recVisitor2.Code != http.StatusOK || outVisitor2["ok"] != true {
		t.Fatalf("second concurrent demo/start failed: %d %s", recVisitor2.Code, recVisitor2.Body.String())
	}
	demoID1, _ := outStart["demoId"].(string)
	demoID2, _ := outVisitor2["demoId"].(string)
	demoToken2, _ := outVisitor2["demoToken"].(string)
	if demoID1 == "" || demoID2 == "" || demoID1 == demoID2 {
		t.Fatalf("expected distinct non-empty demoIds across concurrent visitors, got %q and %q", demoID1, demoID2)
	}
	recListV2, outListV2 := doJSON(http.MethodGet, "/api/school/students", nil, map[string]string{"X-SCS-Demo-Token": demoToken2})
	if recListV2.Code != http.StatusOK {
		t.Fatalf("visitor 2 students GET failed: %d %s", recListV2.Code, recListV2.Body.String())
	}
	if stuSlice, ok := outListV2["students"].([]interface{}); ok {
		for _, item := range stuSlice {
			if m, ok := item.(map[string]interface{}); ok && m["name"] == "Ephemeral Demo Student" {
				t.Fatalf("visitor 2 observed visitor 1 ephemeral mutation")
			}
		}
	}

	// End both concurrent demos and verify active demo count naturally drops to 0
	doJSON(http.MethodPost, "/api/public/demo/end", nil, demoHdr)
	doJSON(http.MethodPost, "/api/public/demo/end", nil, map[string]string{"X-SCS-Demo-Token": demoToken2})
	recStatus, outStatus := doJSON(http.MethodGet, "/api/public/demo/status", nil, nil)
	if recStatus.Code != http.StatusOK || outStatus["activeCount"] != float64(0) {
		t.Fatalf("expected activeCount=0 after ending sessions, got %d %#v", recStatus.Code, outStatus)
	}

	// 5. Expired demo token fails closed with 410 DEMO_SESSION_EXPIRED
	expiredTok := signDemoTokenGo(demoTokenPayloadGo{
		SID:    "demo-expired-01",
		Suite:  "school_college",
		PlanID: "starter",
		Role:   "owner",
		IAT:    time.Now().Add(-2 * time.Hour).UnixMilli(),
		EXP:    time.Now().Add(-1 * time.Hour).UnixMilli(),
	})
	recExp, outExp := doJSON(http.MethodGet, "/api/school/students", nil, map[string]string{"X-SCS-Demo-Token": expiredTok})
	if recExp.Code != http.StatusGone || outExp["code"] != "DEMO_SESSION_EXPIRED" {
		t.Fatalf("expected 410 DEMO_SESSION_EXPIRED, got %d %s", recExp.Code, recExp.Body.String())
	}

	// 6. Pending account registration -> allowed to log in -> blocked from ERP (402) -> checkout & settlement unlocks
	regEmail := "unpaid.go.school@example.com"
	regPass := "StrongPass#2026!"
	recReg, outReg := doJSON(http.MethodPost, "/api/register", map[string]interface{}{
		"fullName":      "Hafiz Bilal",
		"email":         regEmail,
		"phone":         "3001234567",
		"companyName":   "Apex Grammar School",
		"businessType":  "school_college",
		"businessSize":  "Medium",
		"country":       "Pakistan",
		"city":          "Lahore",
		"state":         "Punjab",
		"address":       "Model Town",
		"password":      regPass,
		"termsAccepted": true,
	}, nil)
	if (recReg.Code != http.StatusCreated && recReg.Code != http.StatusAccepted) || outReg["requiresActivation"] != true {
		t.Fatalf("register pending failed: %d %s", recReg.Code, recReg.Body.String())
	}

	recLogin, outLogin := doJSON(http.MethodPost, "/api/auth/login", map[string]interface{}{
		"email":    regEmail,
		"password": regPass,
	}, nil)
	if recLogin.Code != http.StatusOK || outLogin["requiresActivation"] != true || outLogin["hasActiveSubscription"] != false {
		t.Fatalf("pending login failed: %d %s", recLogin.Code, recLogin.Body.String())
	}
	userTok, _ := outLogin["token"].(string)
	authHdr := map[string]string{"Authorization": "Bearer " + userTok}

	// Unpaid tenant cannot access School or vertical ERP routes
	recLockSchool, outLockSchool := doJSON(http.MethodGet, "/api/school/branches", nil, authHdr)
	if recLockSchool.Code != http.StatusPaymentRequired || outLockSchool["code"] != "SUBSCRIPTION_ACTIVATION_REQUIRED" {
		t.Fatalf("expected 402 on unpaid school branches, got %d %s", recLockSchool.Code, recLockSchool.Body.String())
	}
	recLockRetail, outLockRetail := doJSON(http.MethodGet, "/api/retail/products", nil, authHdr)
	if recLockRetail.Code != http.StatusPaymentRequired || outLockRetail["code"] != "SUBSCRIPTION_ACTIVATION_REQUIRED" {
		t.Fatalf("expected 402 on unpaid retail products, got %d %s", recLockRetail.Code, recLockRetail.Body.String())
	}

	// Bank transfer checkout creates PENDING_APPROVAL order for Pro plan
	recBank, outBank := doJSON(http.MethodPost, "/api/public/checkout", map[string]interface{}{
		"customerName":  "Hafiz Bilal",
		"customerEmail": regEmail,
		"softwareTitle": "School / College Management",
		"businessType":  "school_college",
		"planId":        "pro",
		"billingCycle":  "yearly",
		"gatewayId":     "bank_transfer",
		"slipReference": "MEZN-99887766",
	}, authHdr)
	if recBank.Code != http.StatusOK || outBank["status"] != "PENDING_APPROVAL" || outBank["planId"] != "pro" {
		t.Fatalf("bank transfer checkout failed: %d %s", recBank.Code, recBank.Body.String())
	}
	txMap, _ := outBank["transaction"].(map[string]interface{})
	txID, _ := txMap["id"].(string)

	// /api/auth/me reflects pendingPaymentApproval = true while still locked
	recMePending, outMePending := doJSON(http.MethodGet, "/api/auth/me", nil, authHdr)
	if recMePending.Code != http.StatusOK || outMePending["pendingPaymentApproval"] != true || outMePending["accountStatus"] != "PAYMENT_VERIFICATION_PENDING" {
		t.Fatalf("expected pendingPaymentApproval on /api/auth/me, got %d %s", recMePending.Code, recMePending.Body.String())
	}

	// Settlement unlocks tenant & enables access
	db, err := openRegisterDB(context.Background())
	if err != nil {
		t.Fatalf("openRegisterDB: %v", err)
	}
	defer db.Close()
	if _, _, _, _, sErr := settlePlatformTransactionGo(context.Background(), db, txID, "", "", "APPROVE-01", "bank_transfer", "", ""); sErr != nil {
		t.Fatalf("settlePlatformTransactionGo: %v", sErr)
	}

	recMeActive, outMeActive := doJSON(http.MethodGet, "/api/auth/me", nil, authHdr)
	if recMeActive.Code != http.StatusOK || outMeActive["hasActiveSubscription"] != true || outMeActive["planId"] != "pro" {
		t.Fatalf("expected active Pro subscription after settlement, got %d %s", recMeActive.Code, recMeActive.Body.String())
	}

	recUnlocked, outUnlocked := doJSON(http.MethodGet, "/api/school/branches", nil, authHdr)
	if recUnlocked.Code != http.StatusOK || outUnlocked["ok"] != true {
		t.Fatalf("expected 200 unlocked /api/school/branches, got %d %s", recUnlocked.Code, recUnlocked.Body.String())
	}
}


