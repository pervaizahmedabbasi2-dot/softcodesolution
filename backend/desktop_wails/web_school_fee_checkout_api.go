package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	school "scs-backend/backend/school_business"
)

// registerSchoolFeeCheckoutHTTPRoutesGo wires Step 3.2 real school fee gateway
// checkout initiation and hardened webhook IPN verification for both PostgreSQL and SQLite.
func registerSchoolFeeCheckoutHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/payment-transactions/checkout", handleSchoolFeeCheckoutInitiationGo)
	mux.HandleFunc("/api/school/payment-gateways/webhook", handleSchoolFeeGatewayWebhookGo)
	mux.HandleFunc("/api/school/payment-gateways/webhook/", handleSchoolFeeGatewayWebhookGo)
}

func normalizeSchoolVerificationModeGo(raw string, fallback string) string {
	clean := strings.ToLower(strings.TrimSpace(raw))
	switch clean {
	case "auto_instant", "webhook_verified":
		return "webhook_verified"
	case "counter_cash":
		return "counter_cash"
	case "slip_review":
		return "slip_review"
	default:
		if fallback != "" {
			return fallback
		}
		return "slip_review"
	}
}

func ensureSchoolFeeCheckoutSchemaGo(db *sql.DB) {
	if db == nil {
		return
	}
	if isPostgresDriverConfigured() {
		_, _ = db.Exec(`ALTER TABLE local_school_payment_transactions ADD COLUMN IF NOT EXISTS provider_session_id VARCHAR(255) DEFAULT ''`)
		_, _ = db.Exec(`ALTER TABLE local_school_payment_transactions ADD COLUMN IF NOT EXISTS checkout_url TEXT DEFAULT ''`)
		_, _ = db.Exec(`ALTER TABLE local_school_payment_transactions ADD COLUMN IF NOT EXISTS checkout_mode VARCHAR(64) DEFAULT 'manual_slip'`)
		_, _ = db.Exec(`
			CREATE TABLE IF NOT EXISTS local_school_webhook_events (
				event_id VARCHAR(255) PRIMARY KEY,
				tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
				provider_key VARCHAR(128) NOT NULL,
				txn_id VARCHAR(128) DEFAULT '',
				txn_ref VARCHAR(128) DEFAULT '',
				event_status VARCHAR(64) DEFAULT '',
				amount DOUBLE PRECISION DEFAULT 0,
				processed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			)`)
		_, _ = db.Exec(`UPDATE local_school_payment_gateways SET verification_mode = 'webhook_verified' WHERE LOWER(COALESCE(verification_mode, '')) = 'auto_instant'`)
		return
	}
	_, _ = db.Exec(`ALTER TABLE local_school_payment_transactions ADD COLUMN provider_session_id TEXT DEFAULT ''`)
	_, _ = db.Exec(`ALTER TABLE local_school_payment_transactions ADD COLUMN checkout_url TEXT DEFAULT ''`)
	_, _ = db.Exec(`ALTER TABLE local_school_payment_transactions ADD COLUMN checkout_mode TEXT DEFAULT 'manual_slip'`)
	_, _ = db.Exec(`
		CREATE TABLE IF NOT EXISTS local_school_webhook_events (
			event_id TEXT PRIMARY KEY,
			tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
			provider_key TEXT NOT NULL,
			txn_id TEXT DEFAULT '',
			txn_ref TEXT DEFAULT '',
			event_status TEXT DEFAULT '',
			amount REAL DEFAULT 0,
			processed_at DATETIME DEFAULT CURRENT_TIMESTAMP
		)`)
	_, _ = db.Exec(`UPDATE local_school_payment_gateways SET verification_mode = 'webhook_verified' WHERE LOWER(COALESCE(verification_mode, '')) = 'auto_instant'`)
}

func rebindSchoolFeeSQLGo(query string) string {
	if !isPostgresDriverConfigured() {
		return query
	}
	var out strings.Builder
	idx := 1
	for _, ch := range query {
		if ch == '?' {
			out.WriteString(fmt.Sprintf("$%d", idx))
			idx++
		} else {
			out.WriteRune(ch)
		}
	}
	return out.String()
}

func validateSafeSchoolReturnURLGo(raw, fallback string) (string, bool) {
	clean := strings.TrimSpace(raw)
	if clean == "" {
		return fallback, true
	}
	parsed, err := url.Parse(clean)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return "", false
	}
	return parsed.String(), true
}

func signSchoolJazzCashFieldsGo(fields map[string]string, salt string) string {
	keys := make([]string, 0, len(fields))
	for k, v := range fields {
		if strings.HasPrefix(k, "pp_") && k != "pp_SecureHash" && strings.TrimSpace(v) != "" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys)+1)
	parts = append(parts, salt)
	for _, k := range keys {
		parts = append(parts, fields[k])
	}
	mac := hmac.New(sha256.New, []byte(salt))
	_, _ = mac.Write([]byte(strings.Join(parts, "&")))
	return strings.ToUpper(hex.EncodeToString(mac.Sum(nil)))
}

func signSchoolEasyPaisaFieldsGo(fields map[string]string, hashKey string) string {
	keys := make([]string, 0, len(fields))
	for k, v := range fields {
		if k != "merchantHashedReq" && strings.TrimSpace(v) != "" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, fmt.Sprintf("%s=%s", k, fields[k]))
	}
	mac := hmac.New(sha256.New, []byte(hashKey))
	_, _ = mac.Write([]byte(strings.Join(parts, "&")))
	return strings.ToUpper(hex.EncodeToString(mac.Sum(nil)))
}

func verifySchoolStripeSigHeaderGo(sigHeader, rawPayload, webhookSecret string) bool {
	if sigHeader == "" || webhookSecret == "" {
		return false
	}
	var timestamp string
	var v1Sigs []string
	for _, part := range strings.Split(sigHeader, ",") {
		part = strings.TrimSpace(part)
		idx := strings.Index(part, "=")
		if idx <= 0 {
			continue
		}
		k := strings.TrimSpace(part[:idx])
		v := strings.TrimSpace(part[idx+1:])
		if k == "t" {
			timestamp = v
		} else if k == "v1" && v != "" {
			v1Sigs = append(v1Sigs, strings.ToLower(v))
		}
	}
	tsNum, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil || len(v1Sigs) == 0 {
		return false
	}
	diff := time.Now().Unix() - tsNum
	if diff < -300 || diff > 300 {
		return false
	}
	mac := hmac.New(sha256.New, []byte(webhookSecret))
	_, _ = mac.Write([]byte(timestamp + "." + rawPayload))
	expected := strings.ToLower(hex.EncodeToString(mac.Sum(nil)))
	for _, sig := range v1Sigs {
		if hmac.Equal([]byte(sig), []byte(expected)) {
			return true
		}
	}
	return false
}

func resolveSchoolProviderSecretEnvGo(providerKey string) string {
	switch strings.ToLower(strings.TrimSpace(providerKey)) {
	case "stripe":
		return strings.TrimSpace(os.Getenv("STRIPE_WEBHOOK_SECRET"))
	case "jazzcash":
		return strings.TrimSpace(os.Getenv("JAZZCASH_INTEGRITY_SALT"))
	case "easypaisa":
		return strings.TrimSpace(os.Getenv("EASYPAISA_HASH_KEY"))
	case "paypal":
		return strings.TrimSpace(os.Getenv("PAYPAL_WEBHOOK_ID"))
	default:
		return ""
	}
}

func handleSchoolFeeCheckoutInitiationGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only POST is allowed.")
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
	reqRole := strings.ToLower(strings.TrimSpace(resolveSchoolUserRole(r)))
	if reqRole == "" {
		reqRole = "owner"
	}
	if reqRole == "teacher" {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Teachers are not authorized to initiate student fee checkouts.")
		return
	}

	var body struct {
		GatewayID       string  `json:"gatewayId"`
		ProviderKey     string  `json:"providerKey"`
		StudentID       string  `json:"studentId"`
		StudentName     string  `json:"studentName"`
		RollNo          string  `json:"rollNo"`
		Grade           string  `json:"grade"`
		ChallanNo       string  `json:"challanNo"`
		Month           string  `json:"month"`
		BaseAmount      float64 `json:"baseAmount"`
		Amount          float64 `json:"amount"`
		Currency        string  `json:"currency"`
		ReturnURL       string  `json:"returnUrl"`
		CancelURL       string  `json:"cancelUrl"`
		PayerPhone      string  `json:"payerPhone"`
		PayerEmail      string  `json:"payerEmail"`
		SubmittedByName string  `json:"submittedByName"`
		BranchID        string  `json:"branchId"`
		WingID          string  `json:"wingId"`
		AllowDuplicate  bool    `json:"allowDuplicate"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		writePhase3Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload.")
		return
	}
	scope = resolveSchoolScope(r, body.BranchID, body.WingID)
	if scope.ErrorStatus != 0 {
		writePhase3Error(w, scope.ErrorStatus, scope.ErrorCode, scope.ErrorMessage)
		return
	}
	baseAmount := body.BaseAmount
	if baseAmount <= 0 {
		baseAmount = body.Amount
	}
	studentName := strings.TrimSpace(body.StudentName)
	if studentName == "" || math.IsNaN(baseAmount) || math.IsInf(baseAmount, 0) || baseAmount <= 0 {
		writePhase3Error(w, http.StatusBadRequest, "INVALID_AMOUNT", "Valid studentName and positive baseAmount are required.")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable.")
		return
	}
	defer db.Close()
	setPostgresTenantContext(ctx, db, tid)
	ensureSchoolFeeCheckoutSchemaGo(db)

	iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
	if iso.IsStrictSelfStudentOrParent && (strings.TrimSpace(body.StudentID) != "" || strings.TrimSpace(body.RollNo) != "") {
		if !iso.isStudentAllowed(body.StudentID, body.RollNo) {
			writePhase3Error(w, http.StatusForbidden, "ROW_SCOPE_FORBIDDEN", "You can only initiate fee checkout for your own linked student profile.")
			return
		}
	}

	var gwID, providerKey, displayName, merchantID, secretEnc, saltEnc, feeType, gwCurrency string
	var feeValue float64
	var isEnabled int
	if strings.TrimSpace(body.GatewayID) != "" {
		err = db.QueryRowContext(ctx, rebindSchoolFeeSQLGo(`
			SELECT id, provider_key, display_name, COALESCE(merchant_id,''), COALESCE(merchant_secret_enc,''),
			       COALESCE(integrity_salt_enc,''), COALESCE(fee_type,'none'), COALESCE(fee_value,0),
			       COALESCE(currency,'PKR'), COALESCE(is_enabled,1)
			FROM local_school_payment_gateways WHERE id = ? AND tenant_id = ? LIMIT 1
		`), strings.TrimSpace(body.GatewayID), tid).Scan(&gwID, &providerKey, &displayName, &merchantID, &secretEnc, &saltEnc, &feeType, &feeValue, &gwCurrency, &isEnabled)
	} else {
		err = db.QueryRowContext(ctx, rebindSchoolFeeSQLGo(`
			SELECT id, provider_key, display_name, COALESCE(merchant_id,''), COALESCE(merchant_secret_enc,''),
			       COALESCE(integrity_salt_enc,''), COALESCE(fee_type,'none'), COALESCE(fee_value,0),
			       COALESCE(currency,'PKR'), COALESCE(is_enabled,1)
			FROM local_school_payment_gateways WHERE LOWER(provider_key) = ? AND tenant_id = ? LIMIT 1
		`), strings.ToLower(strings.TrimSpace(body.ProviderKey)), tid).Scan(&gwID, &providerKey, &displayName, &merchantID, &secretEnc, &saltEnc, &feeType, &feeValue, &gwCurrency, &isEnabled)
	}
	if err != nil {
		writePhase3Error(w, http.StatusNotFound, "GATEWAY_NOT_FOUND", "Selected payment gateway not found.")
		return
	}
	if isEnabled == 0 {
		writePhase3Error(w, http.StatusBadRequest, "GATEWAY_DISABLED", displayName+" is currently disabled.")
		return
	}

	prov := strings.ToLower(strings.TrimSpace(providerKey))
	if prov != "stripe" && prov != "paypal" && prov != "jazzcash" && prov != "easypaisa" {
		writePhase3Error(w, http.StatusBadRequest, "CHECKOUT_NOT_SUPPORTED", displayName+" uses manual slip/biller submission.")
		return
	}

	challanNo := strings.TrimSpace(body.ChallanNo)
	if challanNo == "" {
		challanNo = fmt.Sprintf("CH-%d", time.Now().Unix()%100000)
	}
	if !body.AllowDuplicate {
		var dupID string
		if db.QueryRowContext(ctx, rebindSchoolFeeSQLGo(`SELECT id FROM local_school_payment_transactions WHERE tenant_id = ? AND challan_no = ? AND UPPER(status) IN ('VERIFIED','SETTLED') LIMIT 1`), tid, challanNo).Scan(&dupID) == nil {
			writePhase3Error(w, http.StatusConflict, "ALREADY_PAID", "Fee challan is already paid. Duplicate checkout blocked.")
			return
		}
	}

	publicBase := strings.TrimRight(strings.TrimSpace(os.Getenv("SCS_PUBLIC_APP_URL")), "/")
	if publicBase == "" {
		publicBase = "https://localhost:3000"
	}
	returnURL, okRet := validateSafeSchoolReturnURLGo(body.ReturnURL, publicBase+"/dashboard?feeCheckout=return")
	cancelURL, okCan := validateSafeSchoolReturnURLGo(body.CancelURL, publicBase+"/dashboard?feeCheckout=cancel")
	if !okRet || !okCan {
		writePhase3Error(w, http.StatusBadRequest, "INVALID_RETURN_URL", "returnUrl and cancelUrl must use http:// or https://.")
		return
	}

	gwFee := school.CalculateGatewayFee(feeType, feeValue, baseAmount)
	totalAmount := baseAmount + gwFee
	currency := strings.ToUpper(strings.TrimSpace(firstNonEmpty(body.Currency, gwCurrency, "PKR")))
	id := fmt.Sprintf("PGTX-%d-%s", time.Now().UnixMilli(), randomHexToken(2))
	provUpper := strings.ToUpper(prov)
	if len(provUpper) > 4 {
		provUpper = provUpper[:4]
	}
	txnRef := fmt.Sprintf("%s-%d-%s", provUpper, time.Now().UnixMilli(), strings.ToUpper(randomHexToken(2)))

	rowSecret := strings.TrimSpace(vaultDecryptField(db, tid, secretEnc))
	rowSalt := strings.TrimSpace(vaultDecryptField(db, tid, saltEnc))

	checkoutMode := "redirect_url"
	checkoutURL := ""
	providerSessionID := ""
	var redirectForm map[string]interface{}
	httpClient := &http.Client{Timeout: 12 * time.Second}

	switch prov {
	case "stripe":
		sk := rowSecret
		if !strings.HasPrefix(sk, "sk_") && !strings.HasPrefix(sk, "rk_") {
			sk = strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
		}
		if sk == "" {
			writePhase3Error(w, http.StatusServiceUnavailable, "GATEWAY_NOT_CONFIGURED", "Stripe live merchant credentials are not configured.")
			return
		}
		form := url.Values{}
		form.Set("mode", "payment")
		form.Set("success_url", returnURL)
		form.Set("cancel_url", cancelURL)
		form.Set("client_reference_id", txnRef)
		form.Set("line_items[0][price_data][currency]", strings.ToLower(currency))
		form.Set("line_items[0][price_data][unit_amount]", strconv.FormatInt(int64(math.Round(totalAmount*100)), 10))
		form.Set("line_items[0][price_data][product_data][name]", fmt.Sprintf("School Fee · %s (%s)", studentName, challanNo))
		form.Set("line_items[0][quantity]", "1")
		form.Set("metadata[tenant_id]", tid)
		form.Set("metadata[txn_id]", id)
		form.Set("metadata[txn_ref]", txnRef)
		form.Set("metadata[challan_no]", challanNo)
		req, _ := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.stripe.com/v1/checkout/sessions", strings.NewReader(form.Encode()))
		req.Header.Set("Authorization", "Bearer "+sk)
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		resp, reqErr := httpClient.Do(req)
		if reqErr != nil {
			writePhase3Error(w, http.StatusBadGateway, "GATEWAY_NETWORK_ERROR", "Stripe checkout request failed.")
			return
		}
		defer resp.Body.Close()
		var sOut struct {
			ID  string `json:"id"`
			URL string `json:"url"`
		}
		_ = json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&sOut)
		if resp.StatusCode < 200 || resp.StatusCode >= 300 || sOut.ID == "" || sOut.URL == "" {
			writePhase3Error(w, http.StatusBadGateway, "GATEWAY_UPSTREAM_ERROR", "Stripe Checkout session creation failed.")
			return
		}
		providerSessionID = sOut.ID
		checkoutURL = sOut.URL

	case "paypal":
		clientID := merchantID
		if clientID == "" || clientID == "PP-EDU-9912" {
			clientID = strings.TrimSpace(os.Getenv("PAYPAL_CLIENT_ID"))
		}
		clientSecret := firstNonEmpty(rowSecret, strings.TrimSpace(os.Getenv("PAYPAL_CLIENT_SECRET")))
		if clientID == "" || clientSecret == "" {
			writePhase3Error(w, http.StatusServiceUnavailable, "GATEWAY_NOT_CONFIGURED", "PayPal live merchant credentials are not configured.")
			return
		}
		ppBase := "https://api-m.sandbox.paypal.com"
		if strings.EqualFold(strings.TrimSpace(os.Getenv("PAYPAL_MODE")), "live") {
			ppBase = "https://api-m.paypal.com"
		}
		tokReq, _ := http.NewRequestWithContext(ctx, http.MethodPost, ppBase+"/v1/oauth2/token", strings.NewReader("grant_type=client_credentials"))
		tokReq.Header.Set("Authorization", "Basic "+base64.StdEncoding.EncodeToString([]byte(clientID+":"+clientSecret)))
		tokReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		tokResp, tokErr := httpClient.Do(tokReq)
		if tokErr != nil {
			writePhase3Error(w, http.StatusBadGateway, "GATEWAY_NETWORK_ERROR", "PayPal OAuth2 request failed.")
			return
		}
		defer tokResp.Body.Close()
		var tokOut struct {
			AccessToken string `json:"access_token"`
		}
		_ = json.NewDecoder(io.LimitReader(tokResp.Body, 1<<20)).Decode(&tokOut)
		if tokResp.StatusCode < 200 || tokResp.StatusCode >= 300 || tokOut.AccessToken == "" {
			writePhase3Error(w, http.StatusBadGateway, "GATEWAY_UPSTREAM_ERROR", "PayPal OAuth2 token acquisition failed.")
			return
		}
		orderBody, _ := json.Marshal(map[string]interface{}{
			"intent": "CAPTURE",
			"purchase_units": []map[string]interface{}{
				{
					"reference_id": challanNo,
					"invoice_id":   txnRef,
					"custom_id":    tid + ":" + id,
					"amount": map[string]string{
						"currency_code": currency,
						"value":         fmt.Sprintf("%.2f", totalAmount),
					},
				},
			},
			"application_context": map[string]string{
				"return_url": returnURL,
				"cancel_url": cancelURL,
			},
		})
		ordReq, _ := http.NewRequestWithContext(ctx, http.MethodPost, ppBase+"/v2/checkout/orders", bytes.NewReader(orderBody))
		ordReq.Header.Set("Authorization", "Bearer "+tokOut.AccessToken)
		ordReq.Header.Set("Content-Type", "application/json")
		ordResp, ordErr := httpClient.Do(ordReq)
		if ordErr != nil {
			writePhase3Error(w, http.StatusBadGateway, "GATEWAY_NETWORK_ERROR", "PayPal order request failed.")
			return
		}
		defer ordResp.Body.Close()
		var ordOut struct {
			ID    string `json:"id"`
			Links []struct {
				Href string `json:"href"`
				Rel  string `json:"rel"`
			} `json:"links"`
		}
		_ = json.NewDecoder(io.LimitReader(ordResp.Body, 1<<20)).Decode(&ordOut)
		for _, l := range ordOut.Links {
			if l.Rel == "approve" || l.Rel == "payer-action" {
				checkoutURL = l.Href
				break
			}
		}
		if ordResp.StatusCode < 200 || ordResp.StatusCode >= 300 || ordOut.ID == "" || checkoutURL == "" {
			writePhase3Error(w, http.StatusBadGateway, "GATEWAY_UPSTREAM_ERROR", "PayPal order creation failed.")
			return
		}
		providerSessionID = ordOut.ID

	case "jazzcash":
		mid := merchantID
		if mid == "" || strings.HasPrefix(mid, "JC-DEMO") {
			mid = strings.TrimSpace(os.Getenv("JAZZCASH_MERCHANT_ID"))
		}
		pw := firstNonEmpty(rowSecret, strings.TrimSpace(os.Getenv("JAZZCASH_PASSWORD")))
		salt := firstNonEmpty(rowSalt, strings.TrimSpace(os.Getenv("JAZZCASH_INTEGRITY_SALT")))
		if mid == "" || pw == "" || salt == "" {
			writePhase3Error(w, http.StatusServiceUnavailable, "GATEWAY_NOT_CONFIGURED", "JazzCash live merchant credentials are not configured.")
			return
		}
		actionURL := firstNonEmpty(strings.TrimSpace(os.Getenv("JAZZCASH_CHECKOUT_URL")), "https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/")
		nowUTC := time.Now().UTC()
		shortRef := strings.ReplaceAll(txnRef, "-", "")
		if len(shortRef) > 20 {
			shortRef = shortRef[:20]
		}
		fields := map[string]string{
			"pp_Version":            "1.1",
			"pp_TxnType":            "MWALLET",
			"pp_Language":           "EN",
			"pp_MerchantID":         mid,
			"pp_Password":           pw,
			"pp_TxnRefNo":           shortRef,
			"pp_Amount":             strconv.FormatInt(int64(math.Round(totalAmount*100)), 10),
			"pp_TxnCurrency":        "PKR",
			"pp_TxnDateTime":        nowUTC.Format("20060102150405"),
			"pp_BillReference":      challanNo,
			"pp_Description":        "School Fee " + challanNo,
			"pp_TxnExpiryDateTime":  nowUTC.Add(time.Hour).Format("20060102150405"),
			"pp_ReturnURL":          returnURL,
			"ppmpf_1":               tid,
			"ppmpf_2":               id,
		}
		fields["pp_SecureHash"] = signSchoolJazzCashFieldsGo(fields, salt)
		checkoutMode = "redirect_form"
		checkoutURL = actionURL
		providerSessionID = shortRef
		redirectForm = map[string]interface{}{"method": "POST", "actionUrl": actionURL, "fields": fields}

	case "easypaisa":
		storeID := merchantID
		if storeID == "" || strings.HasPrefix(storeID, "EP-DEMO") {
			storeID = strings.TrimSpace(os.Getenv("EASYPAISA_STORE_ID"))
		}
		hashKey := firstNonEmpty(rowSalt, rowSecret, strings.TrimSpace(os.Getenv("EASYPAISA_HASH_KEY")))
		if storeID == "" || hashKey == "" {
			writePhase3Error(w, http.StatusServiceUnavailable, "GATEWAY_NOT_CONFIGURED", "EasyPaisa live merchant credentials are not configured.")
			return
		}
		actionURL := firstNonEmpty(strings.TrimSpace(os.Getenv("EASYPAISA_CHECKOUT_URL")), "https://easypay.easypaisa.com.pk/easypay/Index.jsf")
		fields := map[string]string{
			"storeId":      storeID,
			"amount":       fmt.Sprintf("%.1f", totalAmount),
			"postBackURL":  returnURL,
			"orderRefNum":  txnRef,
			"expiryDate":   time.Now().UTC().Add(time.Hour).Format("20060102150405"),
			"autoRedirect": "1",
			"emailAddr":    strings.TrimSpace(body.PayerEmail),
			"mobileNum":    strings.TrimSpace(body.PayerPhone),
		}
		fields["merchantHashedReq"] = signSchoolEasyPaisaFieldsGo(fields, hashKey)
		checkoutMode = "redirect_form"
		checkoutURL = actionURL
		providerSessionID = txnRef
		redirectForm = map[string]interface{}{"method": "POST", "actionUrl": actionURL, "fields": fields}
	}

	now := time.Now().UTC().Format(time.RFC3339)
	branchID := firstNonEmpty(strings.TrimSpace(body.BranchID), scope.WriteBranchID, school.DefaultBranchID)
	wingID := firstNonEmpty(strings.TrimSpace(body.WingID), scope.WriteWingID, school.DefaultWingID)
	submittedBy := firstNonEmpty(strings.TrimSpace(body.SubmittedByName), studentName)
	monthLabel := firstNonEmpty(strings.TrimSpace(body.Month), "Current Session Fee")

	_, insErr := db.ExecContext(ctx, rebindSchoolFeeSQLGo(`
		INSERT INTO local_school_payment_transactions (
			id, tenant_id, branch_id, wing_id, txn_ref, challan_no, gateway_id, gateway_name, provider_key,
			student_id, student_name, roll_no, grade, month, base_amount, gateway_fee, total_amount, currency,
			status, verification_mode, proof_reference, proof_notes, submitted_by_name, submitted_by_role,
			provider_session_id, checkout_url, checkout_mode, is_synced, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION', 'webhook_verified', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
	`), id, tid, branchID, wingID, txnRef, challanNo, gwID, displayName, prov,
		strings.TrimSpace(body.StudentID), vaultEncryptField(db, tid, studentName), strings.TrimSpace(body.RollNo),
		firstNonEmpty(strings.TrimSpace(body.Grade), "Campus"), monthLabel, baseAmount, gwFee, totalAmount, currency,
		providerSessionID, "Online checkout initiated via "+displayName+". Awaiting verified webhook settlement.",
		submittedBy, reqRole, providerSessionID, checkoutURL, checkoutMode, now, now)
	if insErr != nil {
		writePhase3Error(w, http.StatusInternalServerError, "DB_INSERT_FAILED", "Could not persist pending checkout transaction.")
		return
	}

	writePhase3JSON(w, http.StatusCreated, map[string]interface{}{
		"ok":                true,
		"checkoutMode":      checkoutMode,
		"checkoutUrl":       checkoutURL,
		"providerSessionId": providerSessionID,
		"redirectForm":      redirectForm,
		"transaction": map[string]interface{}{
			"id":                id,
			"tenantId":          tid,
			"txnRef":            txnRef,
			"challanNo":         challanNo,
			"gatewayId":         gwID,
			"gatewayName":       displayName,
			"providerKey":       prov,
			"studentId":         strings.TrimSpace(body.StudentID),
			"studentName":       studentName,
			"baseAmount":        baseAmount,
			"gatewayFee":        gwFee,
			"totalAmount":       totalAmount,
			"currency":          currency,
			"status":            "PENDING_VERIFICATION",
			"verificationMode":  "webhook_verified",
			"providerSessionId": providerSessionID,
			"checkoutUrl":       checkoutURL,
			"checkoutMode":      checkoutMode,
		},
	})
}

func handleSchoolFeeTransactionStatusGo(w http.ResponseWriter, r *http.Request, id string) {
	tid := resolveSchoolTenantID(r, "")
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable.")
		return
	}
	defer db.Close()
	setPostgresTenantContext(ctx, db, tid)
	ensureSchoolFeeCheckoutSchemaGo(db)

	iso := resolveSchoolRowIsolationGo(ctx, db, r, tid)
	if iso.IsStrictTeacher {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Teachers cannot inspect student fee gateway transaction status.")
		return
	}

	var txnRef, status, linkedFeeID, studentID, rollNo, providerSessionID string
	var totalAmount float64
	err = db.QueryRowContext(ctx, rebindSchoolFeeSQLGo(`
		SELECT txn_ref, COALESCE(status,'PENDING_VERIFICATION'), COALESCE(linked_fee_id,''),
		       COALESCE(student_id,''), COALESCE(roll_no,''), COALESCE(provider_session_id,''), COALESCE(total_amount,0)
		FROM local_school_payment_transactions WHERE id = ? AND tenant_id = ? LIMIT 1
	`), id, tid).Scan(&txnRef, &status, &linkedFeeID, &studentID, &rollNo, &providerSessionID, &totalAmount)
	if err != nil {
		writePhase3Error(w, http.StatusNotFound, "TXN_NOT_FOUND", "Payment transaction not found.")
		return
	}
	if iso.IsStrictSelfStudentOrParent && !iso.isStudentAllowed(studentID, rollNo) {
		writePhase3Error(w, http.StatusForbidden, "ROW_SCOPE_FORBIDDEN", "You can only view payment status for your own linked student profile.")
		return
	}

	upperStatus := strings.ToUpper(strings.TrimSpace(status))
	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":                true,
		"verified":          upperStatus == "VERIFIED" || upperStatus == "SETTLED",
		"status":            upperStatus,
		"linkedFeeId":       linkedFeeID,
		"txnRef":            txnRef,
		"providerSessionId": providerSessionID,
		"totalAmount":       totalAmount,
	})
}

func handleSchoolFeeGatewayWebhookGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Only POST is allowed.")
		return
	}
	rawBytes, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		writePhase3Error(w, http.StatusBadRequest, "INVALID_BODY", "Could not read webhook body.")
		return
	}
	rawStr := string(rawBytes)
	var payload map[string]interface{}
	if err := json.Unmarshal(rawBytes, &payload); err != nil {
		writePhase3Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid webhook JSON payload.")
		return
	}
	rel := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/school/payment-gateways/webhook"), "/")
	providerKeyParam := strings.ToLower(strings.TrimSpace(firstNonEmpty(rel, asStringGo(payload["providerKey"]), asStringGo(payload["provider"]))))

	txnID := strings.TrimSpace(firstNonEmpty(asStringGo(payload["transactionId"]), asStringGo(payload["ppmpf_2"])))
	txnRef := strings.TrimSpace(firstNonEmpty(asStringGo(payload["txnRef"]), asStringGo(payload["transactionRef"]), asStringGo(payload["pp_TxnRefNo"]), asStringGo(payload["orderRefNum"]), asStringGo(payload["orderId"])))
	eventID := strings.TrimSpace(firstNonEmpty(asStringGo(payload["eventId"]), strings.TrimSpace(r.Header.Get("X-Webhook-Event-Id"))))
	var reportedAmount *float64
	rawStatus := strings.ToUpper(strings.TrimSpace(firstNonEmpty(asStringGo(payload["status"]), asStringGo(payload["paymentStatus"]), asStringGo(payload["pp_ResponseCode"]))))

	if providerKeyParam == "stripe" {
		if dataMap, ok := payload["data"].(map[string]interface{}); ok {
			if objMap, ok := dataMap["object"].(map[string]interface{}); ok {
				if meta, ok := objMap["metadata"].(map[string]interface{}); ok {
					txnID = firstNonEmpty(txnID, asStringGo(meta["txn_id"]))
					txnRef = firstNonEmpty(txnRef, asStringGo(meta["txn_ref"]))
				}
				txnRef = firstNonEmpty(txnRef, asStringGo(objMap["client_reference_id"]))
				if amtMinor, ok := objMap["amount_total"].(float64); ok {
					v := amtMinor / 100.0
					reportedAmount = &v
				}
				evType := asStringGo(payload["type"])
				if evType == "checkout.session.completed" && strings.EqualFold(asStringGo(objMap["payment_status"]), "paid") {
					rawStatus = "PAID"
				}
				eventID = firstNonEmpty(eventID, asStringGo(payload["id"]))
			}
		}
	}
	if reportedAmount == nil {
		if ppAmt := strings.TrimSpace(asStringGo(payload["pp_Amount"])); ppAmt != "" {
			if parsed, pErr := strconv.ParseFloat(ppAmt, 64); pErr == nil {
				v := parsed / 100.0
				reportedAmount = &v
			}
		} else if aVal, ok := payload["amount"].(float64); ok {
			v := aVal
			reportedAmount = &v
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database unavailable.")
		return
	}
	defer db.Close()
	ensureSchoolFeeCheckoutSchemaGo(db)

	var foundID, foundTID, foundTxnRef, foundGatewayID, foundProvider, foundStatus, foundLinkedFee string
	var expectedTotal float64
	if txnID != "" {
		err = db.QueryRowContext(ctx, rebindSchoolFeeSQLGo(`
			SELECT id, tenant_id, txn_ref, gateway_id, provider_key, COALESCE(status,''), COALESCE(linked_fee_id,''), COALESCE(total_amount,0)
			FROM local_school_payment_transactions WHERE id = ? LIMIT 1
		`), txnID).Scan(&foundID, &foundTID, &foundTxnRef, &foundGatewayID, &foundProvider, &foundStatus, &foundLinkedFee, &expectedTotal)
	} else {
		err = db.QueryRowContext(ctx, rebindSchoolFeeSQLGo(`
			SELECT id, tenant_id, txn_ref, gateway_id, provider_key, COALESCE(status,''), COALESCE(linked_fee_id,''), COALESCE(total_amount,0)
			FROM local_school_payment_transactions WHERE txn_ref = ? OR provider_session_id = ? LIMIT 1
		`), txnRef, txnRef).Scan(&foundID, &foundTID, &foundTxnRef, &foundGatewayID, &foundProvider, &foundStatus, &foundLinkedFee, &expectedTotal)
	}
	if err != nil {
		writePhase3Error(w, http.StatusNotFound, "TXN_NOT_FOUND", "Matching payment transaction not found.")
		return
	}
	setPostgresTenantContext(ctx, db, foundTID)
	resolvedProvider := firstNonEmpty(providerKeyParam, strings.ToLower(foundProvider))

	var gwDisplay, secretEnc, saltEnc string
	if gErr := db.QueryRowContext(ctx, rebindSchoolFeeSQLGo(`
		SELECT display_name, COALESCE(merchant_secret_enc,''), COALESCE(integrity_salt_enc,'')
		FROM local_school_payment_gateways WHERE id = ? AND tenant_id = ? LIMIT 1
	`), foundGatewayID, foundTID).Scan(&gwDisplay, &secretEnc, &saltEnc); gErr != nil {
		writePhase3Error(w, http.StatusNotFound, "GATEWAY_NOT_FOUND", "Configured payment gateway not found.")
		return
	}

	signingSecret := firstNonEmpty(
		strings.TrimSpace(vaultDecryptField(db, foundTID, saltEnc)),
		strings.TrimSpace(vaultDecryptField(db, foundTID, secretEnc)),
		resolveSchoolProviderSecretEnvGo(resolvedProvider),
	)
	if signingSecret == "" {
		writePhase3Error(w, http.StatusUnauthorized, "WEBHOOK_SECRET_REQUIRED", "Gateway integrity salt or webhook signing secret is required.")
		return
	}

	sigValid := false
	stripeSig := strings.TrimSpace(r.Header.Get("Stripe-Signature"))
	if resolvedProvider == "stripe" && stripeSig != "" {
		sigValid = verifySchoolStripeSigHeaderGo(stripeSig, rawStr, signingSecret)
	} else if resolvedProvider == "jazzcash" && asStringGo(payload["pp_SecureHash"]) != "" {
		strMap := make(map[string]string, len(payload))
		for k, v := range payload {
			strMap[k] = asStringGo(v)
		}
		expected := strings.ToLower(signSchoolJazzCashFieldsGo(strMap, signingSecret))
		incoming := strings.ToLower(strings.TrimSpace(strMap["pp_SecureHash"]))
		sigValid = hmac.Equal([]byte(incoming), []byte(expected))
	} else {
		incoming := strings.ToLower(strings.TrimSpace(firstNonEmpty(
			r.Header.Get("X-Webhook-Signature"),
			r.Header.Get("X-Signature"),
			asStringGo(payload["signature"]),
		)))
		mac := hmac.New(sha256.New, []byte(signingSecret))
		_, _ = mac.Write(rawBytes)
		expectedAlt := strings.ToLower(hex.EncodeToString(mac.Sum(nil)))
		sigValid = incoming != "" && hmac.Equal([]byte(incoming), []byte(expectedAlt))
	}
	if !sigValid {
		writePhase3Error(w, http.StatusUnauthorized, "INVALID_WEBHOOK_SIGNATURE", "Merchant webhook HMAC signature verification failed.")
		return
	}

	if rawStatus == "" {
		rawStatus = "PAID"
	}
	isPaid := rawStatus == "PAID" || rawStatus == "SUCCESS" || rawStatus == "SUCCEEDED" || rawStatus == "VERIFIED" || rawStatus == "SETTLED" || rawStatus == "COMPLETED" || rawStatus == "000" || rawStatus == "0000"
	isFailed := rawStatus == "FAILED" || rawStatus == "REJECTED" || rawStatus == "CANCELLED" || rawStatus == "DECLINED" || rawStatus == "EXPIRED"
	nextStatus := foundStatus
	if isPaid {
		nextStatus = "VERIFIED"
	} else if isFailed {
		nextStatus = "REJECTED"
	}

	if isPaid && reportedAmount != nil && math.Abs(*reportedAmount-expectedTotal) > 0.01 {
		writePhase3Error(w, http.StatusBadRequest, "AMOUNT_MISMATCH", "Webhook paid amount does not match expected transaction total.")
		return
	}

	webhookKey := fmt.Sprintf("%s:%s", resolvedProvider, firstNonEmpty(eventID, foundID+":"+nextStatus))
	var seenKey string
	if db.QueryRowContext(ctx, rebindSchoolFeeSQLGo(`SELECT event_id FROM local_school_webhook_events WHERE event_id = ? LIMIT 1`), webhookKey).Scan(&seenKey) == nil && (foundStatus == nextStatus || foundLinkedFee != "") {
		writePhase3JSON(w, http.StatusOK, map[string]interface{}{
			"ok":          true,
			"idempotent":  true,
			"status":      foundStatus,
			"linkedFeeId": foundLinkedFee,
		})
		return
	}

	tx, txErr := db.BeginTx(ctx, nil)
	if txErr != nil {
		writePhase3Error(w, http.StatusInternalServerError, "TX_BEGIN_FAILED", "Could not start atomic webhook settlement transaction.")
		return
	}
	defer func() { _ = tx.Rollback() }()

	now := time.Now().UTC().Format(time.RFC3339)
	verifierLabel := gwDisplay + " Webhook"
	amtRecord := expectedTotal
	if reportedAmount != nil {
		amtRecord = *reportedAmount
	}
	_, _ = tx.ExecContext(ctx, rebindSchoolFeeSQLGo(`
		UPDATE local_school_payment_transactions
		SET status = ?, verified_by = ?, verified_at = ?, is_synced = 0, updated_at = ?
		WHERE id = ? AND tenant_id = ?
	`), nextStatus, verifierLabel, now, now, foundID, foundTID)
	if isPostgresDriverConfigured() {
		_, _ = tx.ExecContext(ctx, rebindSchoolFeeSQLGo(`
			INSERT INTO local_school_webhook_events (event_id, tenant_id, provider_key, txn_id, txn_ref, event_status, amount, processed_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (event_id) DO NOTHING
		`), webhookKey, foundTID, resolvedProvider, foundID, foundTxnRef, nextStatus, amtRecord, now)
	} else {
		_, _ = tx.ExecContext(ctx, `
			INSERT OR IGNORE INTO local_school_webhook_events (event_id, tenant_id, provider_key, txn_id, txn_ref, event_status, amount, processed_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		`, webhookKey, foundTID, resolvedProvider, foundID, foundTxnRef, nextStatus, amtRecord, now)
	}
	if err := tx.Commit(); err != nil {
		writePhase3Error(w, http.StatusInternalServerError, "TX_COMMIT_FAILED", "Could not commit webhook settlement.")
		return
	}

	writePhase3JSON(w, http.StatusOK, map[string]interface{}{
		"ok":          true,
		"idempotent":  false,
		"status":      nextStatus,
		"linkedFeeId": foundLinkedFee,
	})
}

func asStringGo(v interface{}) string {
	if v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return t
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	case bool:
		return strconv.FormatBool(t)
	default:
		return fmt.Sprintf("%v", t)
	}
}
