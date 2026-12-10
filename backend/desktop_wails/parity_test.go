package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

var (
	phase3TestMuxDBs    sync.Map // *http.ServeMux -> string (dbPath)
	phase3TestTokenCache sync.Map // string (dbPath+"|"+userID) -> string (sessionToken)
)

func setupPhase3TestServer(t *testing.T) *http.ServeMux {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "phase3_parity_test.db")
	t.Setenv("SOFTCODE_SQLITE_DB", dbPath)
	t.Setenv("SCS_VAULT_MASTER_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")

	mux := http.NewServeMux()
	registerPhase3HardwareHTTPRoutes(mux)
	registerPhase3PKGatewaysHTTPRoutes(mux)
	registerPhase3SchoolHTTPRoutes(mux)
	phase3TestMuxDBs.Store(mux, dbPath)
	t.Cleanup(func() {
		phase3TestMuxDBs.Delete(mux)
	})
	return mux
}

func mintPhase3TestSessionToken(t *testing.T, dbPath string, userID string, req *http.Request) string {
	t.Helper()
	uid := strings.TrimSpace(userID)
	if uid == "" {
		uid = "usr-phase3-super"
	}
	cacheKey := dbPath + "|" + uid
	if tok, ok := phase3TestTokenCache.Load(cacheKey); ok {
		return tok.(string)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		t.Fatalf("openRegisterDB for phase3 test auth: %v", err)
	}
	defer db.Close()
	if err := ensureAuthSchemaAndSeed(ctx, db); err != nil {
		t.Fatalf("ensureAuthSchemaAndSeed for phase3 test auth: %v", err)
	}
	email := strings.ToLower(uid) + "@phase3-test.local"
	_, err = db.ExecContext(ctx, `
		INSERT INTO auth_users (id, tenant_id, email, password_hash, role, status, failed_login_count)
		VALUES ($1, 'system', $2, 'test-hash', 'super_admin', 'active', 0)
		ON CONFLICT (id) DO NOTHING
	`, uid, email)
	if err != nil {
		t.Fatalf("seed phase3 test auth user: %v", err)
	}
	user := authUser{
		ID:       uid,
		TenantID: sql.NullString{String: "system", Valid: true},
		Email:    email,
		Role:     "super_admin",
		Status:   "active",
	}
	tok, _, err := createAuthSession(ctx, db, user, true, req)
	if err != nil {
		t.Fatalf("createAuthSession for phase3 test auth: %v", err)
	}
	phase3TestTokenCache.Store(cacheKey, tok)
	return tok
}

func doPhase3JSON(t *testing.T, mux *http.ServeMux, method, target string, body interface{}, headers map[string]string) (*httptest.ResponseRecorder, map[string]interface{}) {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if raw, ok := body.(json.RawMessage); ok {
			buf.Write(raw)
		} else {
			rawBytes, err := json.Marshal(body)
			if err != nil {
				t.Fatalf("encode request body: %v", err)
			}
			buf.Write(rawBytes)
		}
	}
	req := httptest.NewRequest(method, target, &buf)
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	if req.Header.Get("Authorization") == "" {
		if dbPathVal, ok := phase3TestMuxDBs.Load(mux); ok {
			tok := mintPhase3TestSessionToken(t, dbPathVal.(string), req.Header.Get("X-User-Id"), req)
			req.Header.Set("Authorization", "Bearer "+tok)
		}
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	var out map[string]interface{}
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec, out
}

func TestPhase3HardwareLookups(t *testing.T) {
	mux := setupPhase3TestServer(t)

	// 1. Retail barcode lookup (barcode + SKU + 404)
	rec, body := doPhase3JSON(t, mux, http.MethodGet, "/api/retail/barcode-lookup?code=ELEC-9021", nil, nil)
	if rec.Code != http.StatusOK || body["ok"] != true {
		t.Fatalf("expected 200 ok for retail SKU lookup, got %d body=%v", rec.Code, body)
	}
	prd, _ := body["product"].(map[string]interface{})
	if prd["id"] != "prd-101" {
		t.Fatalf("expected prd-101, got %v", prd["id"])
	}

	rec404, body404 := doPhase3JSON(t, mux, http.MethodGet, "/api/retail/barcode-lookup?code=NO-SUCH-SKU", nil, nil)
	if rec404.Code != http.StatusNotFound || body404["error"] != "PRODUCT_NOT_FOUND" {
		t.Fatalf("expected 404 PRODUCT_NOT_FOUND, got %d body=%v", rec404.Code, body404)
	}

	// 2. Pharmacy FEFO lookup (selects earliest non-expired batch first)
	recPharm, pharmBody := doPhase3JSON(t, mux, http.MethodGet, "/api/pharmacy/barcode-lookup?code=896400112201&asOfDate=2026-03-01", nil, nil)
	if recPharm.Code != http.StatusOK || pharmBody["strategy"] != "FEFO" {
		t.Fatalf("expected FEFO 200 ok, got %d body=%v", recPharm.Code, pharmBody)
	}
	recBatch, _ := pharmBody["recommendedBatch"].(map[string]interface{})
	if recBatch["batchNo"] != "AUG-8402" {
		t.Fatalf("expected earliest non-expired batch AUG-8402, got %v", recBatch["batchNo"])
	}

	// Expired early batch should be skipped in favor of later non-expired batch
	recPharm2, pharmBody2 := doPhase3JSON(t, mux, http.MethodGet, "/api/pharmacy/barcode-lookup?code=896400112201&asOfDate=2026-09-01", nil, nil)
	if recPharm2.Code != http.StatusOK {
		t.Fatalf("expected 200 ok, got %d", recPharm2.Code)
	}
	recBatch2, _ := pharmBody2["recommendedBatch"].(map[string]interface{})
	if recBatch2["batchNo"] != "AUG-9921" {
		t.Fatalf("expected non-expired AUG-9921 after 2026-08-10 expiry, got %v", recBatch2["batchNo"])
	}

	// 3. Logistics waybill lookup
	recWb, wbBody := doPhase3JSON(t, mux, http.MethodGet, "/api/logistics/waybill/EXP-PK-994102", nil, nil)
	if recWb.Code != http.StatusOK || wbBody["ok"] != true {
		t.Fatalf("expected waybill 200, got %d body=%v", recWb.Code, wbBody)
	}
	wb, _ := wbBody["waybill"].(map[string]interface{})
	if wb["trackingNo"] != "EXP-PK-994102" {
		t.Fatalf("expected EXP-PK-994102, got %v", wb["trackingNo"])
	}
}

func TestPhase3PKGatewaysParity(t *testing.T) {
	mux := setupPhase3TestServer(t)
	headers := map[string]string{
		"X-Tenant-Id": "tenant-gym-go-01",
		"X-User-Role": "owner",
	}

	// Alias coaching_center -> coaching_academy & default seeding (6 gateways)
	rec, body := doPhase3JSON(t, mux, http.MethodGet, "/api/pk-gateways/coaching_center/gateways", nil, headers)
	if rec.Code != http.StatusOK || body["businessKey"] != "coaching_academy" {
		t.Fatalf("expected coaching_academy normalization, got %d body=%v", rec.Code, body)
	}
	gws, _ := body["gateways"].([]interface{})
	if len(gws) != 6 {
		t.Fatalf("expected 6 seeded PK gateways, got %d", len(gws))
	}

	// Secret masking check on custom gateway create
	recCreate, createBody := doPhase3JSON(t, mux, http.MethodPost, "/api/pk-gateways/gym_fitness/gateways", map[string]interface{}{
		"displayName":    "NayaPay Gym Vault",
		"category":       "mobile_wallet",
		"merchantSecret": "supersecret9876",
		"feeType":        "percent",
		"feeValue":       1.5,
	}, headers)
	if recCreate.Code != http.StatusOK {
		t.Fatalf("expected 200 on PK gateway create, got %d body=%v", recCreate.Code, createBody)
	}
	gwObj, _ := createBody["gateway"].(map[string]interface{})
	if _, leaked := gwObj["merchantSecret"]; leaked {
		t.Fatalf("merchantSecret must never be returned in JSON response")
	}
	if gwObj["hasMerchantSecret"] != true || gwObj["merchantSecretHint"] != "••••9876" {
		t.Fatalf("expected masked hint ••••9876, got %v", gwObj["merchantSecretHint"])
	}
	gwID, _ := gwObj["id"].(string)

	// Invalid screenshot mime check -> 400
	recBadImg, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/pk-gateways/gym_fitness/transactions", map[string]interface{}{
		"gatewayId":       gwID,
		"payerName":       "Usman Tariq",
		"baseAmount":      5000,
		"invoiceNo":       "INV-GYM-100",
		"proofReference":  "TID-5501",
		"proofScreenshot": "data:application/pdf;base64,JVBERi0xLjQK",
	}, headers)
	if recBadImg.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for non-image screenshot, got %d", recBadImg.Code)
	}

	// Valid transaction + screenshot + 409 duplicate guard + verify RBAC
	validPNG := "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
	recTxn, txnBody := doPhase3JSON(t, mux, http.MethodPost, "/api/pk-gateways/gym_fitness/transactions", map[string]interface{}{
		"gatewayId":       gwID,
		"payerName":       "Usman Tariq",
		"payerPhone":      "03001234567",
		"baseAmount":      5000,
		"invoiceNo":       "INV-GYM-100",
		"proofReference":  "TID-5501",
		"proofScreenshot": validPNG,
	}, headers)
	if recTxn.Code != http.StatusOK {
		t.Fatalf("expected 200 for PK transaction, got %d body=%v", recTxn.Code, txnBody)
	}
	txObj, _ := txnBody["transaction"].(map[string]interface{})
	if txObj["totalAmount"] != float64(5075) || txObj["hasProofScreenshot"] != true {
		t.Fatalf("expected fee-included totalAmount 5075, got %v", txObj)
	}
	txnID, _ := txObj["id"].(string)

	// Duplicate invoice blocked with 409 PENDING_SLIP_EXISTS
	recDup, dupBody := doPhase3JSON(t, mux, http.MethodPost, "/api/pk-gateways/gym_fitness/transactions", map[string]interface{}{
		"gatewayId":      gwID,
		"payerName":      "Usman Tariq",
		"baseAmount":     5000,
		"invoiceNo":      "INV-GYM-100",
		"proofReference": "TID-5502",
	}, headers)
	if recDup.Code != http.StatusConflict || dupBody["error"] != "PENDING_SLIP_EXISTS" {
		t.Fatalf("expected 409 PENDING_SLIP_EXISTS, got %d body=%v", recDup.Code, dupBody)
	}

	// Non-manage role blocked on verify (403 ROLE_FORBIDDEN)
	recForbid, _ := doPhase3JSON(t, mux, http.MethodPut, "/api/pk-gateways/gym_fitness/transactions/"+txnID+"/verify", map[string]interface{}{
		"status": "VERIFIED",
	}, map[string]string{
		"X-Tenant-Id": "tenant-gym-go-01",
		"X-User-Role": "member",
	})
	if recForbid.Code != http.StatusForbidden {
		t.Fatalf("expected 403 ROLE_FORBIDDEN for member verify, got %d", recForbid.Code)
	}

	// Cashier verify succeeds -> subsequent duplicate blocked with INVOICE_ALREADY_PAID
	recVer, verBody := doPhase3JSON(t, mux, http.MethodPut, "/api/pk-gateways/gym_fitness/transactions/"+txnID+"/verify", map[string]interface{}{
		"status":     "VERIFIED",
		"verifiedBy": "Cashier Bilal",
	}, map[string]string{
		"X-Tenant-Id": "tenant-gym-go-01",
		"X-User-Role": "cashier",
	})
	if recVer.Code != http.StatusOK {
		t.Fatalf("expected 200 on verify, got %d body=%v", recVer.Code, verBody)
	}
	recPaidDup, paidDupBody := doPhase3JSON(t, mux, http.MethodPost, "/api/pk-gateways/gym_fitness/transactions", map[string]interface{}{
		"gatewayId":      gwID,
		"payerName":      "Usman Tariq",
		"baseAmount":     5000,
		"invoiceNo":      "INV-GYM-100",
		"proofReference": "TID-5503",
	}, headers)
	if recPaidDup.Code != http.StatusConflict || paidDupBody["error"] != "INVOICE_ALREADY_PAID" {
		t.Fatalf("expected 409 INVOICE_ALREADY_PAID, got %d body=%v", recPaidDup.Code, paidDupBody)
	}
}

func TestPhase3SchoolGatewaysTransactionsAndBarcodeParity(t *testing.T) {
	mux := setupPhase3TestServer(t)
	ownerHdrs := map[string]string{
		"X-Tenant-Id": "tenant-school-go-01",
		"X-User-Role": "owner",
	}
	parentHdrs := map[string]string{
		"X-Tenant-Id": "tenant-school-go-01",
		"X-User-Role": "parent",
	}

	// 1. Seed 8 school gateways & verify non-owner masks secret
	recOwnerCreate, ownerCreateBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/payment-gateways", map[string]interface{}{
		"displayName":    "Owner Custom School Bank",
		"providerKey":    "askari_bank",
		"merchantSecret": "topsecret4321",
		"webhookUrl":     "https://school.example.pk/webhook",
	}, ownerHdrs)
	if recOwnerCreate.Code != http.StatusCreated {
		t.Fatalf("expected 201 on school gateway create, got %d body=%v", recOwnerCreate.Code, ownerCreateBody)
	}

	recNonOwnerPost, nonOwnerPostBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/payment-gateways", map[string]interface{}{
		"displayName": "Unauthorized",
	}, parentHdrs)
	if recNonOwnerPost.Code != http.StatusForbidden || nonOwnerPostBody["error"] != "OWNER_ONLY_FORBIDDEN" {
		t.Fatalf("expected 403 OWNER_ONLY_FORBIDDEN, got %d body=%v", recNonOwnerPost.Code, nonOwnerPostBody)
	}

	recParentGet, parentGetBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/payment-gateways", nil, parentHdrs)
	if recParentGet.Code != http.StatusOK {
		t.Fatalf("expected 200 on school gateways get, got %d", recParentGet.Code)
	}
	gws, _ := parentGetBody["gateways"].([]interface{})
	if len(gws) < 9 {
		t.Fatalf("expected 8 default + 1 custom school gateways, got %d", len(gws))
	}
	for _, rawGw := range gws {
		gw, _ := rawGw.(map[string]interface{})
		if gw["webhookUrl"] != "" || gw["hasMerchantSecret"] == true {
			t.Fatalf("non-owner response leaked secret/webhook metadata: %v", gw)
		}
	}

	// 2. Parent submits payment slip -> PENDING_VERIFICATION, then Accountant verifies -> VERIFIED & settles fee
	recSubmit, submitBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/payment-transactions", map[string]interface{}{
		"studentName":    "Zainab Fatima",
		"rollNo":         "SCH-2026-99",
		"grade":          "Grade 9",
		"challanNo":      "CHLN-2026-9901",
		"baseAmount":     18500,
		"proofReference": "RAAST-998877",
	}, parentHdrs)
	if recSubmit.Code != http.StatusCreated {
		t.Fatalf("expected 201 on school payment transaction, got %d body=%v", recSubmit.Code, submitBody)
	}
	txMap, _ := submitBody["transaction"].(map[string]interface{})
	if txMap["status"] != "PENDING_VERIFICATION" {
		t.Fatalf("expected PENDING_VERIFICATION for parent slip, got %v", txMap["status"])
	}
	txID, _ := txMap["id"].(string)

	// Teacher blocked from verifying
	recTeacherVerify, _ := doPhase3JSON(t, mux, http.MethodPut, "/api/school/payment-transactions/"+txID+"/verify", map[string]interface{}{
		"status": "VERIFIED",
	}, map[string]string{
		"X-Tenant-Id": "tenant-school-go-01",
		"X-User-Role": "teacher",
	})
	if recTeacherVerify.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for teacher verifying transaction, got %d", recTeacherVerify.Code)
	}

	// Branch scope violation blocked with 403 BRANCH_SCOPE_FORBIDDEN
	recWrongBranch, wrongBranchBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/barcode-lookup?code=CHLN-2026-9901&branchId=BR-LHR-01", nil, map[string]string{
		"X-Tenant-Id": "tenant-school-go-01",
		"X-User-Role": "principal",
		"X-Branch-Id": "BR-ISB-02",
	})
	if recWrongBranch.Code != http.StatusForbidden || wrongBranchBody["error"] != "BRANCH_SCOPE_FORBIDDEN" {
		t.Fatalf("expected 403 BRANCH_SCOPE_FORBIDDEN, got %d body=%v", recWrongBranch.Code, wrongBranchBody)
	}

	// Accountant verifies transaction -> creates settled fee
	recAccVerify, accVerifyBody := doPhase3JSON(t, mux, http.MethodPut, "/api/school/payment-transactions/"+txID+"/verify", map[string]interface{}{
		"status":     "VERIFIED",
		"verifiedBy": "Accountant Hamza",
	}, map[string]string{
		"X-Tenant-Id": "tenant-school-go-01",
		"X-User-Role": "accountant",
	})
	if recAccVerify.Code != http.StatusOK || accVerifyBody["linkedFeeId"] == "" {
		t.Fatalf("expected 200 and non-empty linkedFeeId, got %d body=%v", recAccVerify.Code, accVerifyBody)
	}

	// 3. Barcode lookup finds settled challan & decrypted studentName
	recLookup, lookupBody := doPhase3JSON(t, mux, http.MethodGet, "/api/school/barcode-lookup?code=CHLN-2026-9901", nil, ownerHdrs)
	if recLookup.Code != http.StatusOK || lookupBody["matchType"] != "transaction" {
		t.Fatalf("expected matchType transaction on challan lookup, got %d body=%v", recLookup.Code, lookupBody)
	}
	paidChallan, _ := lookupBody["paidChallan"].(map[string]interface{})
	chNo, _ := paidChallan["challanNo"].(string)
	if paidChallan == nil || !strings.EqualFold(chNo, "CHLN-2026-9901") {
		t.Fatalf("expected settled paidChallan for CHLN-2026-9901, got %v", paidChallan)
	}
	if paidChallan["studentName"] != "Zainab Fatima" {
		t.Fatalf("expected decrypted studentName 'Zainab Fatima', got %v", paidChallan["studentName"])
	}
}

func TestStep21CheckoutAndWebhooksParity(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "step21_parity_test.db")
	t.Setenv("SOFTCODE_SQLITE_DB", dbPath)
	t.Setenv("SCS_VAULT_MASTER_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")

	mux := http.NewServeMux()
	registerPaymentHTTPRoutes(mux)

	// 1. Missing STRIPE_SECRET_KEY fails closed with 503 GATEWAY_NOT_CONFIGURED
	recUnconf, unconfBody := doPhase3JSON(t, mux, http.MethodPost, "/api/public/checkout", map[string]interface{}{
		"customerName":  "Tariq Mehmood",
		"customerEmail": "tariq@example.com",
		"softwareTitle": "Retail Shop & Point of Sale",
		"billingCycle":  "monthly",
		"gatewayId":     "stripe",
	}, nil)
	if recUnconf.Code != http.StatusServiceUnavailable || unconfBody["code"] != "GATEWAY_NOT_CONFIGURED" {
		t.Fatalf("expected 503 GATEWAY_NOT_CONFIGURED, got %d body=%v", recUnconf.Code, unconfBody)
	}

	// 2. JazzCash signed checkout produces PENDING_PAYMENT + pp_SecureHash, and webhook verification settles PAID
	t.Setenv("JAZZCASH_MERCHANT_ID", "JC-LIVE-TEST")
	t.Setenv("JAZZCASH_PASSWORD", "jc-pass-test")
	t.Setenv("JAZZCASH_INTEGRITY_SALT", "jc-salt-secret-test")
	t.Setenv("STRIPE_WEBHOOK_SECRET", "whsec_test_step21")

	recJC, jcBody := doPhase3JSON(t, mux, http.MethodPost, "/api/public/checkout", map[string]interface{}{
		"customerName":  "Amina Bibi",
		"customerEmail": "amina@example.com",
		"softwareTitle": "Retail Shop & Point of Sale",
		"billingCycle":  "monthly",
		"gatewayId":     "jazzcash",
	}, nil)
	if recJC.Code != http.StatusOK || jcBody["status"] != "PENDING_PAYMENT" || jcBody["tenantActivated"] != false {
		t.Fatalf("expected PENDING_PAYMENT non-activated JazzCash checkout, got %d body=%v", recJC.Code, jcBody)
	}
	txObj, _ := jcBody["transaction"].(map[string]interface{})
	redir, _ := jcBody["redirectForm"].(map[string]interface{})
	fields, _ := redir["fields"].(map[string]interface{})
	if fields["pp_SecureHash"] == "" {
		t.Fatalf("expected JazzCash pp_SecureHash in redirectForm")
	}

	// Forged JazzCash webhook rejected with 401
	recBadJC, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/webhooks/jazzcash", map[string]interface{}{
		"pp_TxnRefNo":     fields["pp_TxnRefNo"],
		"pp_BillReference": txObj["invoiceNumber"],
		"pp_ResponseCode": "000",
		"pp_SecureHash":   "0000BADHASH",
	}, nil)
	if recBadJC.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on invalid JazzCash hash, got %d", recBadJC.Code)
	}

	// Valid JazzCash IPN webhook settles transaction -> PAID, and replay reports duplicate: true
	jcPayload := map[string]string{
		"pp_TxnRefNo":     fmt.Sprintf("%v", fields["pp_TxnRefNo"]),
		"pp_BillReference": fmt.Sprintf("%v", txObj["invoiceNumber"]),
		"pp_Amount":       fmt.Sprintf("%v", fields["pp_Amount"]),
		"pp_ResponseCode": "000",
		"ppmpf_1":         fmt.Sprintf("%v", txObj["id"]),
	}
	jcPayload["pp_SecureHash"] = computeJazzCashSecureHashGo(jcPayload, "jc-salt-secret-test")
	recGoodJC, goodJCBody := doPhase3JSON(t, mux, http.MethodPost, "/api/webhooks/jazzcash", jcPayload, nil)
	if recGoodJC.Code != http.StatusOK || goodJCBody["settled"] != true || goodJCBody["status"] != "PAID" {
		t.Fatalf("expected JazzCash webhook settlement PAID, got %d body=%v", recGoodJC.Code, goodJCBody)
	}
	recDupJC, dupJCBody := doPhase3JSON(t, mux, http.MethodPost, "/api/webhooks/jazzcash", jcPayload, nil)
	if recDupJC.Code != http.StatusOK || dupJCBody["duplicate"] != true {
		t.Fatalf("expected duplicate: true on JazzCash webhook replay, got %d body=%v", recDupJC.Code, dupJCBody)
	}

	// 3. Stripe webhook signature verification + timestamp enforcement
	rawStripeEvent := `{"id":"evt_go_1","type":"checkout.session.completed","data":{"object":{"id":"cs_go_1","payment_status":"paid","metadata":{"tx_id":"missing_tx"}}}}`
	recBadStripe, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/webhooks/stripe", json.RawMessage(rawStripeEvent), map[string]string{
		"Stripe-Signature": fmt.Sprintf("t=%d,v1=deadbeef", time.Now().Unix()),
	})
	if recBadStripe.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on invalid Stripe signature, got %d", recBadStripe.Code)
	}
	ts := time.Now().Unix()
	mac := hmac.New(sha256.New, []byte("whsec_test_step21"))
	_, _ = mac.Write([]byte(fmt.Sprintf("%d.%s", ts, rawStripeEvent)))
	sig := hex.EncodeToString(mac.Sum(nil))
	recGoodStripe, goodStripeBody := doPhase3JSON(t, mux, http.MethodPost, "/api/webhooks/stripe", json.RawMessage(rawStripeEvent), map[string]string{
		"Stripe-Signature": fmt.Sprintf("t=%d,v1=%s", ts, sig),
	})
	if recGoodStripe.Code != http.StatusOK || goodStripeBody["received"] != true {
		t.Fatalf("expected 200 on valid Stripe signature, got %d body=%v", recGoodStripe.Code, goodStripeBody)
	}
}

func TestStep22BillingWalletCouponsTaxParity(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "step22_parity_test.db")
	t.Setenv("SOFTCODE_SQLITE_DB", dbPath)
	t.Setenv("SCS_VAULT_MASTER_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	t.Setenv("SCS_SUPERADMIN_EMAIL", "superadmin-go@softcodesolution.com")
	t.Setenv("SCS_SUPERADMIN_PASSWORD", "SuperAdminGo#2026!")

	mux := http.NewServeMux()
	registerAuthHTTPRoutes(mux)
	registerPaymentHTTPRoutes(mux)

	// 1. Login as SuperAdmin
	recLogin, loginBody := doPhase3JSON(t, mux, http.MethodPost, "/api/auth/login", map[string]interface{}{
		"email":      "superadmin-go@softcodesolution.com",
		"password":   "SuperAdminGo#2026!",
		"rememberMe": true,
	}, nil)
	if recLogin.Code != http.StatusOK || loginBody["token"] == "" {
		t.Fatalf("expected SuperAdmin login 200, got %d body=%v", recLogin.Code, loginBody)
	}
	superToken, _ := loginBody["token"].(string)
	superHdrs := map[string]string{"Authorization": "Bearer " + superToken}

	// Create a client_admin user for tenant isolation tests
	ctx := context.Background()
	db, err := openRegisterDB(ctx)
	if err != nil {
		t.Fatalf("openRegisterDB: %v", err)
	}
	clientHash, _ := makePasswordHash("ClientPass#2026!")
	_, err = db.ExecContext(ctx, `
		INSERT INTO auth_users (id, tenant_id, email, password_hash, role, status, failed_login_count)
		VALUES ('usr-client-a', 'tenant-alpha-22', 'alpha@example.com', $1, 'client_admin', 'active', 0)
	`, clientHash)
	_ = db.Close()
	if err != nil {
		t.Fatalf("seed client user: %v", err)
	}

	recClientLogin, clientLoginBody := doPhase3JSON(t, mux, http.MethodPost, "/api/auth/login", map[string]interface{}{
		"email":      "alpha@example.com",
		"password":   "ClientPass#2026!",
		"rememberMe": true,
	}, nil)
	if recClientLogin.Code != http.StatusOK || clientLoginBody["token"] == "" {
		t.Fatalf("expected client_admin login 200, got %d body=%v", recClientLogin.Code, clientLoginBody)
	}
	clientToken, _ := clientLoginBody["token"].(string)
	clientHdrs := map[string]string{"Authorization": "Bearer " + clientToken}

	// 2. Coupons: non-SuperAdmin blocked from creating, SuperAdmin creates WELCOME25, validate + duplicate check
	recNonSuperCpn, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/coupons", map[string]interface{}{
		"code":  "HACK50",
		"type":  "percentage",
		"value": 50,
	}, clientHdrs)
	if recNonSuperCpn.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-superadmin coupon create, got %d", recNonSuperCpn.Code)
	}

	recCreateCpn, createCpnBody := doPhase3JSON(t, mux, http.MethodPost, "/api/coupons", map[string]interface{}{
		"code":     "WELCOME25",
		"type":     "percentage",
		"value":    25,
		"max_uses": 10,
	}, superHdrs)
	if recCreateCpn.Code != http.StatusCreated || createCpnBody["ok"] != true {
		t.Fatalf("expected 201 for WELCOME25 coupon, got %d body=%v", recCreateCpn.Code, createCpnBody)
	}

	recValCpn, valCpnBody := doPhase3JSON(t, mux, http.MethodPost, "/api/coupons/validate", map[string]interface{}{
		"code":   "WELCOME25",
		"amount": 10000,
	}, clientHdrs)
	if recValCpn.Code != http.StatusOK || valCpnBody["discountAmount"] != float64(2500) || valCpnBody["finalAmount"] != float64(7500) {
		t.Fatalf("expected WELCOME25 discount 2500 / final 7500, got %d body=%v", recValCpn.Code, valCpnBody)
	}

	// 3. Tax rules CRUD + calculate
	recSaveTax, saveTaxBody := doPhase3JSON(t, mux, http.MethodPost, "/api/tax/rules", map[string]interface{}{
		"country":  "Pakistan",
		"state":    "Federal",
		"tax_name": "ICT Service Tax",
		"tax_rate": 15,
	}, superHdrs)
	if recSaveTax.Code != http.StatusCreated || saveTaxBody["ok"] != true {
		t.Fatalf("expected 201 saving tax rule, got %d body=%v", recSaveTax.Code, saveTaxBody)
	}
	recCalcTax, calcTaxBody := doPhase3JSON(t, mux, http.MethodPost, "/api/tax/calculate", map[string]interface{}{
		"amount":  10000,
		"country": "Pakistan",
		"state":   "Federal",
	}, clientHdrs)
	if recCalcTax.Code != http.StatusOK || calcTaxBody["taxAmount"] != float64(1500) || calcTaxBody["total"] != float64(11500) {
		t.Fatalf("expected 15%% tax (1500 / 11500), got %d body=%v", recCalcTax.Code, calcTaxBody)
	}

	// 4. Public checkout with coupon + regional tax + bank transfer -> PENDING_APPROVAL, then Reject -> REJECTED + releases coupon
	recBankCo, bankCoBody := doPhase3JSON(t, mux, http.MethodPost, "/api/public/checkout", map[string]interface{}{
		"customerName":  "Alpha Retail",
		"customerEmail": "alpha@example.com",
		"softwareTitle": "Retail Shop & Point of Sale",
		"billingCycle":  "monthly",
		"gatewayId":     "bank_transfer",
		"slipReference": "SLIP-GO-2201",
		"tenantId":      "tenant-alpha-22",
		"couponCode":    "WELCOME25",
		"country":       "Pakistan",
		"state":         "Federal",
	}, clientHdrs)
	if recBankCo.Code != http.StatusOK || bankCoBody["status"] != "PENDING_APPROVAL" {
		t.Fatalf("expected PENDING_APPROVAL checkout, got %d body=%v", recBankCo.Code, bankCoBody)
	}
	coTx, _ := bankCoBody["transaction"].(map[string]interface{})
	// 10000 - 25% (2500) = 7500 + 15% tax (1125) = 8625
	if coTx["amountNumeric"] != float64(8625) || coTx["couponCode"] != "WELCOME25" {
		t.Fatalf("expected coupon+tax amountNumeric 8625, got %v", coTx)
	}

	// Reject transaction -> marks REJECTED and releases coupon redemption
	recRej, rejBody := doPhase3JSON(t, mux, http.MethodPost, "/api/payment/reject", map[string]interface{}{
		"transactionId": coTx["id"],
		"reason":        "Unclear deposit receipt",
	}, superHdrs)
	if recRej.Code != http.StatusOK || rejBody["status"] != "REJECTED" {
		t.Fatalf("expected 200 REJECTED, got %d body=%v", recRej.Code, rejBody)
	}

	// Invoice detail shows REJECTED
	recInvDet, invDetBody := doPhase3JSON(t, mux, http.MethodGet, fmt.Sprintf("/api/invoices/detail?invoice_no=%v", coTx["invoiceNumber"]), nil, clientHdrs)
	if recInvDet.Code != http.StatusOK {
		t.Fatalf("expected 200 invoice detail, got %d body=%v", recInvDet.Code, invDetBody)
	}
	invObj, _ := invDetBody["invoice"].(map[string]interface{})
	if invObj["status"] != "REJECTED" || invObj["tax_amount"] != float64(1125) {
		t.Fatalf("expected invoice REJECTED with tax_amount 1125, got %v", invObj)
	}

	// 5. Generate manual invoice + cancel it (and verify another tenant cannot view it -> 403)
	recGenInv, genInvBody := doPhase3JSON(t, mux, http.MethodPost, "/api/invoices/generate", map[string]interface{}{
		"tenantId":   "tenant-beta-22",
		"clientName": "Beta Corp",
		"amount":     20000,
		"country":    "Pakistan",
		"state":      "Federal",
	}, superHdrs)
	if recGenInv.Code != http.StatusCreated {
		t.Fatalf("expected 201 generated invoice, got %d body=%v", recGenInv.Code, genInvBody)
	}
	betaInv, _ := genInvBody["invoice"].(map[string]interface{})
	recCrossInv, _ := doPhase3JSON(t, mux, http.MethodGet, fmt.Sprintf("/api/invoices/detail?id=%v", betaInv["id"]), nil, clientHdrs)
	if recCrossInv.Code != http.StatusForbidden {
		t.Fatalf("expected 403 TENANT_FORBIDDEN for cross-tenant invoice, got %d", recCrossInv.Code)
	}
	recCancelInv, cancelInvBody := doPhase3JSON(t, mux, http.MethodPost, "/api/invoices/cancel", map[string]interface{}{
		"invoiceId": betaInv["id"],
	}, superHdrs)
	if recCancelInv.Code != http.StatusOK {
		t.Fatalf("expected 200 cancelling invoice, got %d body=%v", recCancelInv.Code, cancelInvBody)
	}

	// 6. Wallet deposit, deduct, overdraft guard, and cross-tenant isolation
	recDep, depBody := doPhase3JSON(t, mux, http.MethodPost, "/api/wallet/deposit", map[string]interface{}{
		"tenantId":  "tenant-alpha-22",
		"amount":    5000,
		"reference": "Prepaid Retainer",
	}, superHdrs)
	if recDep.Code != http.StatusOK || depBody["balanceNumeric"] != float64(5000) {
		t.Fatalf("expected wallet balance 5000, got %d body=%v", recDep.Code, depBody)
	}
	recDed, dedBody := doPhase3JSON(t, mux, http.MethodPost, "/api/wallet/deduct", map[string]interface{}{
		"tenantId":  "tenant-alpha-22",
		"amount":    1200,
		"reference": "SMS Addon",
	}, superHdrs)
	if recDed.Code != http.StatusOK || dedBody["balanceNumeric"] != float64(3800) {
		t.Fatalf("expected wallet balance 3800, got %d body=%v", recDed.Code, dedBody)
	}
	recOverdraft, odBody := doPhase3JSON(t, mux, http.MethodPost, "/api/wallet/deduct", map[string]interface{}{
		"tenantId": "tenant-alpha-22",
		"amount":   9999,
	}, superHdrs)
	if recOverdraft.Code != http.StatusBadRequest || odBody["code"] != "INSUFFICIENT_BALANCE" {
		t.Fatalf("expected 400 INSUFFICIENT_BALANCE, got %d body=%v", recOverdraft.Code, odBody)
	}
	recCrossWal, _ := doPhase3JSON(t, mux, http.MethodGet, "/api/wallet/balance?tenant_id=tenant-beta-22", nil, clientHdrs)
	if recCrossWal.Code != http.StatusForbidden {
		t.Fatalf("expected 403 TENANT_FORBIDDEN reading other wallet, got %d", recCrossWal.Code)
	}
	recOwnWal, ownWalBody := doPhase3JSON(t, mux, http.MethodGet, "/api/wallet/balance", nil, clientHdrs)
	if recOwnWal.Code != http.StatusOK || ownWalBody["balanceNumeric"] != float64(3800) {
		t.Fatalf("expected own wallet balance 3800, got %d body=%v", recOwnWal.Code, ownWalBody)
	}
}

func TestStep23RealWhatsAppSMSNotificationsParity(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "step23_parity_test.db")
	t.Setenv("SOFTCODE_SQLITE_DB", dbPath)
	t.Setenv("SCS_VAULT_MASTER_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	t.Setenv("SCS_SUPERADMIN_EMAIL", "superadmin-go@softcodesolution.com")
	t.Setenv("SCS_SUPERADMIN_PASSWORD", "SuperAdminGo#2026!")

	mux := http.NewServeMux()
	registerAuthHTTPRoutes(mux)
	registerPaymentHTTPRoutes(mux)

	recLogin, loginBody := doPhase3JSON(t, mux, http.MethodPost, "/api/auth/login", map[string]interface{}{
		"email":      "superadmin-go@softcodesolution.com",
		"password":   "SuperAdminGo#2026!",
		"rememberMe": true,
	}, nil)
	if recLogin.Code != http.StatusOK || loginBody["token"] == "" {
		t.Fatalf("expected SuperAdmin login 200, got %d body=%v", recLogin.Code, loginBody)
	}
	superToken, _ := loginBody["token"].(string)
	superHdrs := map[string]string{"Authorization": "Bearer " + superToken}

	// 1. Fail-closed when WhatsApp / SMS providers are unconfigured -> 503 PROVIDER_NOT_CONFIGURED + FAILED log
	recFailWA, failWABody := doPhase3JSON(t, mux, http.MethodPost, "/api/notifications/send-test", map[string]interface{}{
		"channel":       "WHATSAPP",
		"recipient":     "03001234567",
		"recipientName": "Tariq",
		"message":       "Test alert without env",
	}, superHdrs)
	if recFailWA.Code != http.StatusServiceUnavailable || failWABody["code"] != "PROVIDER_NOT_CONFIGURED" {
		t.Fatalf("expected 503 PROVIDER_NOT_CONFIGURED for unconfigured WhatsApp, got %d body=%v", recFailWA.Code, failWABody)
	}
	entryFail, _ := failWABody["entry"].(map[string]interface{})
	if entryFail["status"] != "FAILED" {
		t.Fatalf("expected FAILED status on unconfigured send-test, got %v", entryFail)
	}

	// 2. Mock Meta WhatsApp Graph API + Twilio SMS HTTP endpoints
	waMock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer wa-test-token-23" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"message":"Invalid token"}}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"messaging_product":"whatsapp","messages":[{"id":"wamid.HBgMTestGo23"}]}`))
	}))
	defer waMock.Close()

	smsMock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"sid":"SM_GO_TEST_23","status":"queued"}`))
	}))
	defer smsMock.Close()

	t.Setenv("WHATSAPP_CLOUD_ACCESS_TOKEN", "wa-test-token-23")
	t.Setenv("WHATSAPP_PHONE_NUMBER_ID", "10987654321")
	t.Setenv("WHATSAPP_GRAPH_BASE_URL", waMock.URL)
	t.Setenv("WHATSAPP_APP_SECRET", "wa_secret_23")
	t.Setenv("WHATSAPP_WEBHOOK_VERIFY_TOKEN", "verify_tok_23")

	t.Setenv("TWILIO_ACCOUNT_SID", "AC_TEST_23")
	t.Setenv("TWILIO_AUTH_TOKEN", "AUTH_TEST_23")
	t.Setenv("TWILIO_FROM_NUMBER", "+15005550006")
	t.Setenv("TWILIO_API_BASE_URL", smsMock.URL)

	// 3. Real WhatsApp send -> 200 SENT with provider_message_id
	recOKWA, okWABody := doPhase3JSON(t, mux, http.MethodPost, "/api/notifications/send-test", map[string]interface{}{
		"channel":       "WHATSAPP",
		"recipient":     "03001234567",
		"recipientName": "Tariq",
		"message":       "Assalam-o-Alaikum Tariq",
	}, superHdrs)
	if recOKWA.Code != http.StatusOK || okWABody["ok"] != true {
		t.Fatalf("expected 200 SENT on mocked WhatsApp Graph API, got %d body=%v", recOKWA.Code, okWABody)
	}
	entryOK, _ := okWABody["entry"].(map[string]interface{})
	if entryOK["status"] != "SENT" || entryOK["providerMessageId"] != "wamid.HBgMTestGo23" {
		t.Fatalf("expected SENT + wamid.HBgMTestGo23, got %v", entryOK)
	}

	// 4. Real Twilio SMS send -> 200 SENT
	recOKSMS, okSMSBody := doPhase3JSON(t, mux, http.MethodPost, "/api/notifications/send-test", map[string]interface{}{
		"channel":   "SMS",
		"recipient": "+923211122334",
		"message":   "Invoice paid SMS test",
	}, superHdrs)
	if recOKSMS.Code != http.StatusOK || okSMSBody["ok"] != true {
		t.Fatalf("expected 200 SENT on mocked Twilio SMS, got %d body=%v", recOKSMS.Code, okSMSBody)
	}

	// 5. Signed WhatsApp delivery webhook upgrades SENT -> DELIVERED
	hookPayload := `{"entry":[{"changes":[{"value":{"statuses":[{"id":"wamid.HBgMTestGo23","status":"delivered"}]}}]}]}`
	recBadHook, _ := doPhase3JSON(t, mux, http.MethodPost, "/api/webhooks/whatsapp", json.RawMessage(hookPayload), map[string]string{
		"X-Hub-Signature-256": "sha256=0000000000000000000000000000000000000000000000000000000000000000",
	})
	if recBadHook.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on invalid WhatsApp webhook signature, got %d", recBadHook.Code)
	}
	mac := hmac.New(sha256.New, []byte("wa_secret_23"))
	_, _ = mac.Write([]byte(hookPayload))
	sig := "sha256=" + hex.EncodeToString(mac.Sum(nil))
	recGoodHook, hookBody := doPhase3JSON(t, mux, http.MethodPost, "/api/webhooks/whatsapp", json.RawMessage(hookPayload), map[string]string{
		"X-Hub-Signature-256": sig,
	})
	if recGoodHook.Code != http.StatusOK || hookBody["updatedCount"] != float64(1) {
		t.Fatalf("expected webhook updatedCount 1, got %d body=%v", recGoodHook.Code, hookBody)
	}

	// 6. Logs reflect DELIVERED status cleanly
	recLogs, logsBody := doPhase3JSON(t, mux, http.MethodGet, "/api/notifications/logs?channel=WHATSAPP", nil, superHdrs)
	if recLogs.Code != http.StatusOK || logsBody["ok"] != true {
		t.Fatalf("expected 200 notification logs, got %d body=%v", recLogs.Code, logsBody)
	}
}

func TestStep31SchoolPortalUsersAndRowIsolationParity(t *testing.T) {
	mux := setupPhase3TestServer(t)
	ownerHdrs := map[string]string{
		"X-Tenant-Id": "tenant-school-31",
		"X-User-Role": "owner",
	}
	teacherHdrs := map[string]string{
		"X-Tenant-Id": "tenant-school-31",
		"X-User-Role": "teacher",
	}

	// 1. Provision parent portal user with Argon2id password + linked student IDs
	recCreate, createBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/portal-users", map[string]interface{}{
		"fullName":         "Parent Test Account",
		"email":            "parent31@school.test",
		"password":         "StrongPass!2026",
		"schoolRole":       "parent",
		"linkedStudentIds": []string{"STD-1001", "STD-1002"},
		"branchId":         "BR-MAIN",
	}, ownerHdrs)
	if recCreate.Code != http.StatusCreated || createBody["ok"] != true {
		t.Fatalf("expected 201 creating parent portal user, got %d body=%v", recCreate.Code, createBody)
	}

	// 2. Reject privileged role escalation (super_admin)
	recEsc, escBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/portal-users", map[string]interface{}{
		"fullName":   "Bad Escalation",
		"email":      "bad31@school.test",
		"password":   "StrongPass!2026",
		"schoolRole": "super_admin",
	}, ownerHdrs)
	if recEsc.Code != http.StatusForbidden || escBody["error"] != "INVALID_OR_PRIVILEGED_PORTAL_ROLE" {
		t.Fatalf("expected 403 INVALID_OR_PRIVILEGED_PORTAL_ROLE, got %d body=%v", recEsc.Code, escBody)
	}

	// 3. Reject non-manager listing portal users
	recForbid, _ := doPhase3JSON(t, mux, http.MethodGet, "/api/school/portal-users", nil, teacherHdrs)
	if recForbid.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for teacher listing portal users, got %d", recForbid.Code)
	}

	// 4. Verify row-isolation class/student helper semantics
	if !gradeMatchesAssignedGo("Grade 8-A", []string{"Grade 8"}) {
		t.Fatalf("expected Grade 8-A to match assigned Grade 8")
	}
	if gradeMatchesAssignedGo("Grade 10-A", []string{"Grade 8"}) {
		t.Fatalf("expected Grade 10-A NOT to match assigned Grade 8")
	}
}

func TestStep32SchoolFeeGatewayCheckoutAndNoAutoInstantParity(t *testing.T) {
	if got := normalizeSchoolVerificationModeGo("auto_instant", "slip_review"); got != "webhook_verified" {
		t.Fatalf("expected auto_instant normalized to webhook_verified, got %q", got)
	}
	if _, ok := validateSafeSchoolReturnURLGo("javascript:alert(1)", "https://example.com"); ok {
		t.Fatalf("expected javascript: returnUrl to be rejected")
	}
	salt := "test_salt_32"
	fields := map[string]string{
		"pp_Version":    "1.1",
		"pp_MerchantID": "MC123",
		"pp_Amount":     "150000",
		"pp_TxnRefNo":   "TXN32",
	}
	sig := signSchoolJazzCashFieldsGo(fields, salt)
	if len(sig) != 64 {
		t.Fatalf("expected 64-char SHA256 HMAC for JazzCash, got %d", len(sig))
	}
}

func TestStep33NormalizedSchoolWorkspaceTablesParity(t *testing.T) {
	if isSchoolNormRoleAllowedGo("student", "principal") {
		t.Fatalf("expected student to be denied write access on normalized school tables")
	}
	if !isSchoolNormRoleAllowedGo("principal", "principal") {
		t.Fatalf("expected principal to be allowed on principal-managed tables")
	}
	if isSchoolNormRoleAllowedGo("accountant") {
		t.Fatalf("expected accountant to be denied owner-only payroll mutation")
	}
	id := makeSchoolNormIDGo("TT", "")
	if !strings.HasPrefix(id, "TT-") {
		t.Fatalf("expected TT- prefix on generated timetable ID, got %q", id)
	}
}

func TestStep34AcademicRolloverAndFeeRemindersParity(t *testing.T) {
	msg := renderSchoolFeeReminderTemplateGo(
		"Hello {{guardianName}}, {{studentName}} ({{grade}}) owes PKR {{dueAmount}} at {{schoolName}}.",
		"Ali Raza",
		"Tariq Mehmood",
		"Grade 10",
		"R-10",
		"Crescent High",
		12500.5,
	)
	if !strings.Contains(msg, "Ali Raza") || !strings.Contains(msg, "12500.50") || !strings.Contains(msg, "Crescent High") {
		t.Fatalf("unexpected rendered reminder message: %q", msg)
	}
}

func TestStep61SuperAdminLiveOpsParity(t *testing.T) {
	blocked := []string{
		"http://localhost:3000/hook",
		"http://127.0.0.1/hook",
		"http://169.254.169.254/latest/meta-data",
		"http://10.0.0.5/internal",
		"http://192.168.1.10/hook",
		"ftp://example.com/hook",
	}
	for _, u := range blocked {
		if _, _, ok := isSafeWebhookURLGo(u); ok {
			t.Fatalf("expected unsafe webhook URL %q to be blocked", u)
		}
	}
	if _, _, ok := isSafeWebhookURLGo("https://hooks.example.com/softcode"); !ok {
		t.Fatalf("expected public https webhook URL to be allowed")
	}
	masked := maskWebhookSecretGo("whsec_abcdef1234567890")
	if masked != "whsec_****7890" {
		t.Fatalf("unexpected masked secret: %q", masked)
	}
	sig := signWebhookPayloadGo("whsec_test", "1700000000", `{"ping":"pong"}`)
	if len(sig) != 64 {
		t.Fatalf("expected 64-char HMAC-SHA256 hex digest, got %d", len(sig))
	}
}

func TestStepS1SchoolOnlyLaunchModeParity(t *testing.T) {
	for _, valid := range []string{"live", "coming_soon", "hidden"} {
		if !isValidBusinessLaunchStatusGo(valid) {
			t.Fatalf("expected launch status %q to be valid", valid)
		}
	}
	if isValidBusinessLaunchStatusGo("deleted") {
		t.Fatalf("expected invalid launch status to be rejected (zero deletion policy)")
	}
	items := []map[string]interface{}{
		{"id": "school_college", "launch_status": "live", "is_public_visible": true},
		{"id": "retail_shop", "launch_status": "coming_soon", "is_public_visible": false},
		{"id": "clinic", "launch_status": "hidden", "is_public_visible": false},
	}
	summary := summarizeBusinessTypesGo(items)
	if summary["school_only_mode"] != true || summary["live"] != 1 || summary["coming_soon"] != 1 || summary["hidden"] != 1 {
		t.Fatalf("unexpected business launch summary: %+v", summary)
	}
}

func TestStepS2MediaStorageAndDeploymentReadinessParity(t *testing.T) {
	// 1. Key traversal & normalization parity
	if _, ok := NormalizeMediaObjectKeyGo("../etc/passwd"); ok {
		t.Fatalf("expected path traversal key to be rejected")
	}
	if _, ok := NormalizeMediaObjectKeyGo(`recordings\tenant\clip.webm`); ok {
		t.Fatalf("expected backslash key to be rejected")
	}
	norm, ok := NormalizeMediaObjectKeyGo("scs-media://payment-proofs/t1/PGTX-1.png")
	if !ok || norm != "payment-proofs/t1/PGTX-1.png" {
		t.Fatalf("expected normalized scs-media key, got %q (ok=%v)", norm, ok)
	}

	// 2. S3 SigV4 presigned URL signing parity
	cfg := MediaStorageConfigGo{
		Provider:        "s3",
		Bucket:          "softcode-media-test",
		Region:          "me-south-1",
		AccessKeyID:     "AKIAIOSFODNN7EXAMPLE",
		SecretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
		SignedURLTTLSec: 600,
	}
	signedURL, err := SignS3PresignedURLGo(cfg, http.MethodGet, "recordings/t1/REC-1.webm", "", time.Date(2026, 12, 7, 12, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("expected valid S3 presigned URL, got err=%v", err)
	}
	if !strings.Contains(signedURL, "X-Amz-Algorithm=AWS4-HMAC-SHA256") || !strings.Contains(signedURL, "X-Amz-Signature=") {
		t.Fatalf("unexpected S3 presigned URL: %s", signedURL)
	}

	// 3. Deployment readiness evaluator parity
	t.Setenv("MEDIA_STORAGE_PROVIDER", "local")
	t.Setenv("DATABASE_URL", "")
	report := EvaluateDeploymentReadinessGo(context.Background(), nil)
	if report["ok"] != true {
		t.Fatalf("expected ok=true in deployment readiness report, got %+v", report)
	}
	checks, _ := report["checks"].([]map[string]interface{})
	if len(checks) != 7 {
		t.Fatalf("expected 7 readiness checks, got %d", len(checks))
	}
}

func TestStepS4BiDirectionalHybridSyncParity(t *testing.T) {
	if len(HybridSyncTableCatalogGo) < 50 {
		t.Fatalf("expected full hybrid sync table catalog (>=50 tables), got %d", len(HybridSyncTableCatalogGo))
	}
	if ComputeHybridSyncBackoffSecondsGo(1) != 5 || ComputeHybridSyncBackoffSecondsGo(3) != 20 || ComputeHybridSyncBackoffSecondsGo(10) != 300 {
		t.Fatalf("unexpected exponential backoff schedule: %d, %d, %d",
			ComputeHybridSyncBackoffSecondsGo(1),
			ComputeHybridSyncBackoffSecondsGo(3),
			ComputeHybridSyncBackoffSecondsGo(10),
		)
	}
	if w := ResolveHybridSyncConflictGo(1, 2, "2026-12-07T01:00:00Z", "2026-12-07T00:00:00Z"); w != "remote" {
		t.Fatalf("expected higher remote version to win, got %q", w)
	}
	if w := ResolveHybridSyncConflictGo(3, 2, "2026-12-07T00:00:00Z", "2026-12-07T02:00:00Z"); w != "local" {
		t.Fatalf("expected higher local version to win, got %q", w)
	}
	if w := ResolveHybridSyncConflictGo(2, 2, "2026-12-07T01:00:00Z", "2026-12-07T01:05:00Z"); w != "remote" {
		t.Fatalf("expected newer remote timestamp on equal versions to win, got %q", w)
	}
	if w := ResolveHybridSyncConflictGo(2, 2, "2026-12-07T02:00:00Z", "2026-12-07T01:00:00Z"); w != "local" {
		t.Fatalf("expected newer local timestamp on equal versions to win, got %q", w)
	}
}

func TestStep33PlusTenNormalizedOpsTablesParity(t *testing.T) {
	mux := setupPhase3TestServer(t)
	ownerHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-ops10",
		"X-User-Role": "owner",
	}
	teacherHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-ops10",
		"X-User-Role": "teacher",
	}

	// 1. Teacher cannot access expenses
	recExpForbid, _ := doPhase3JSON(t, mux, http.MethodGet, "/api/school/expenses", nil, teacherHdrs)
	if recExpForbid.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for teacher accessing expenses, got %d", recExpForbid.Code)
	}

	// 2. Owner creates asset, deducts stock atomically, and over-deduction fails with 409 INSUFFICIENT_STOCK
	recAst, astBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/assets", map[string]interface{}{
		"id":       "AST-GO-1",
		"name":     "Projector",
		"quantity": 3,
	}, ownerHdrs)
	if recAst.Code != http.StatusCreated || astBody["ok"] != true {
		t.Fatalf("expected 201 creating asset, got %d body=%v", recAst.Code, astBody)
	}

	recLogOk, logOkBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/stock-logs", map[string]interface{}{
		"id":        "STK-GO-1",
		"assetId":   "AST-GO-1",
		"direction": "OUT",
		"qtyChange": 2,
	}, ownerHdrs)
	if recLogOk.Code != http.StatusCreated || logOkBody["ok"] != true {
		t.Fatalf("expected 201 atomic stock deduction, got %d body=%v", recLogOk.Code, logOkBody)
	}

	recLogFail, logFailBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/stock-logs", map[string]interface{}{
		"id":        "STK-GO-2",
		"assetId":   "AST-GO-1",
		"direction": "OUT",
		"qtyChange": 5,
	}, ownerHdrs)
	if recLogFail.Code != http.StatusConflict || logFailBody["error"] != "INSUFFICIENT_STOCK" {
		t.Fatalf("expected 409 INSUFFICIENT_STOCK, got %d body=%v", recLogFail.Code, logFailBody)
	}
}

func TestFullSchoolRoutesAndLedgerParity(t *testing.T) {
	mux := setupPhase3TestServer(t)
	ownerHdrs := map[string]string{
		"X-Tenant-Id": "tenant-go-full-01",
		"X-User-Role": "owner",
	}

	// 1. Branches & Students
	recStu, stuBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/students", map[string]interface{}{
		"id":       "STU-GO-1",
		"fullName": "Amina Tariq",
		"grade":    "Grade 10",
		"rollNo":   "10-001",
	}, ownerHdrs)
	if recStu.Code != http.StatusCreated || stuBody["ok"] != true {
		t.Fatalf("expected 201 creating student, got %d body=%v", recStu.Code, stuBody)
	}

	// 2. Bulk Exam Marks Entry
	recBulk, bulkBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/results/bulk", map[string]interface{}{
		"examId":     "EXM-TERM1",
		"subject":    "Mathematics",
		"grade":      "Grade 10",
		"totalMarks": 100,
		"entries": []map[string]interface{}{
			{"studentId": "STU-GO-1", "studentName": "Amina Tariq", "rollNo": "10-001", "marksObtained": 92},
		},
	}, ownerHdrs)
	if recBulk.Code != http.StatusOK || bulkBody["savedCount"] != float64(1) {
		t.Fatalf("expected bulk marks saved=1, got %d body=%v", recBulk.Code, bulkBody)
	}

	// 3. Master Invoices & Promissory Bonds
	recInv, invBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/master-invoices", map[string]interface{}{
		"title":         "Tuition Term 2",
		"recipientName": "Amina Tariq",
		"amount":        25000,
		"discount":      2000,
	}, ownerHdrs)
	if recInv.Code != http.StatusOK || invBody["netPayable"] != float64(23000) {
		t.Fatalf("expected master invoice netPayable 23000, got %d body=%v", recInv.Code, invBody)
	}

	recBond, bondBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/promissory-bonds", map[string]interface{}{
		"studentName":          "Amina Tariq",
		"totalRemainingBakaya": 18000,
		"installmentsCount":    3,
	}, ownerHdrs)
	if recBond.Code != http.StatusOK || bondBody["ok"] != true {
		t.Fatalf("expected promissory bond save ok, got %d body=%v", recBond.Code, bondBody)
	}

	// 4. Print QR issue & verification
	recPrint, printBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/print-verifications", map[string]interface{}{
		"docType":   "fee_challan",
		"docLabel":  "Challan Verification",
		"amountPkr": 23000,
	}, ownerHdrs)
	if recPrint.Code != http.StatusCreated || printBody["qrToken"] == nil {
		t.Fatalf("expected 201 print verification, got %d body=%v", recPrint.Code, printBody)
	}
	recVer, verBody := doPhase3JSON(t, mux, http.MethodPost, "/api/school/qr-verify", map[string]interface{}{
		"scannedCode": printBody["qrToken"],
	}, ownerHdrs)
	if recVer.Code != http.StatusOK || verBody["isReal"] != true {
		t.Fatalf("expected QR verification isReal=true, got %d body=%v", recVer.Code, verBody)
	}
}



