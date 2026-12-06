package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var nonCouponCharRegexGo = regexp.MustCompile(`[^A-Z0-9_-]`)

type platformCouponGo struct {
	ID              string  `json:"id"`
	Code            string  `json:"code"`
	Type            string  `json:"type"`
	Value           float64 `json:"value"`
	Discount        string  `json:"discount,omitempty"`
	Currency        string  `json:"currency"`
	MaxUses         int     `json:"max_uses"`
	CurrentUses     int     `json:"current_uses"`
	MinAmount       float64 `json:"min_amount"`
	ApplicablePlans string  `json:"applicable_plans,omitempty"`
	ValidFrom       string  `json:"valid_from,omitempty"`
	ValidUntil      string  `json:"valid_until,omitempty"`
	ValidTill       string  `json:"validTill,omitempty"`
	Status          string  `json:"status"`
}

type couponEvalResultGo struct {
	OK             bool
	HTTPStatus     int
	Code           string
	Message        string
	Coupon         *platformCouponGo
	DiscountAmount float64
	FinalAmount    float64
}

type platformTaxRuleResultGo struct {
	TaxName string
	TaxRate float64
	Country string
	State   string
}

func formatMoneyDisplayGo(amount float64, currency string) string {
	cur := strings.ToUpper(strings.TrimSpace(currency))
	if cur == "" {
		cur = "PKR"
	}
	rounded := math.Round(amount*100) / 100
	if math.Abs(rounded-math.Round(rounded)) < 0.005 {
		return fmt.Sprintf("%s %d", cur, int64(math.Round(rounded)))
	}
	return fmt.Sprintf("%s %.2f", cur, rounded)
}

func evaluateCouponForOrderGo(ctx context.Context, db *sql.DB, codeRaw string, amount float64, tenantID, planSlug string) couponEvalResultGo {
	code := strings.ToUpper(strings.TrimSpace(codeRaw))
	if code == "" {
		return couponEvalResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "MISSING_COUPON_CODE", Message: "Coupon code is required."}
	}
	if db == nil {
		return couponEvalResultGo{OK: false, HTTPStatus: http.StatusServiceUnavailable, Code: "DB_UNAVAILABLE", Message: "Coupon store unavailable."}
	}

	var c platformCouponGo
	var appPlans, vFrom, vUntil sql.NullString
	err := db.QueryRowContext(ctx, `
		SELECT id, code, type, value, currency, max_uses, current_uses, min_amount, applicable_plans, valid_from, valid_until, status
		FROM platform_coupons
		WHERE UPPER(code) = $1
		LIMIT 1
	`, code).Scan(
		&c.ID, &c.Code, &c.Type, &c.Value, &c.Currency, &c.MaxUses, &c.CurrentUses, &c.MinAmount, &appPlans, &vFrom, &vUntil, &c.Status,
	)
	if err == sql.ErrNoRows {
		return couponEvalResultGo{OK: false, HTTPStatus: http.StatusNotFound, Code: "COUPON_NOT_FOUND", Message: "Coupon code not found."}
	}
	if err != nil {
		return couponEvalResultGo{OK: false, HTTPStatus: http.StatusInternalServerError, Code: "DB_ERROR", Message: "Failed to verify coupon."}
	}
	c.ApplicablePlans = appPlans.String
	c.ValidFrom = vFrom.String
	c.ValidUntil = vUntil.String
	if len(c.ValidUntil) >= 10 {
		c.ValidTill = c.ValidUntil[:10]
	}

	if !strings.EqualFold(strings.TrimSpace(c.Status), "active") {
		return couponEvalResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "COUPON_INACTIVE", Message: "This coupon is currently inactive."}
	}
	if c.MaxUses > 0 && c.CurrentUses >= c.MaxUses {
		return couponEvalResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "COUPON_LIMIT_REACHED", Message: "This coupon has reached its maximum usage limit."}
	}
	nowUTC := time.Now().UTC()
	if strings.TrimSpace(c.ValidFrom) != "" {
		if t, parseErr := time.Parse(time.RFC3339, strings.TrimSpace(c.ValidFrom)); parseErr == nil && nowUTC.Before(t) {
			return couponEvalResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "COUPON_NOT_STARTED", Message: "This coupon is not valid yet."}
		}
	}
	if strings.TrimSpace(c.ValidUntil) != "" {
		if t, parseErr := time.Parse(time.RFC3339, strings.TrimSpace(c.ValidUntil)); parseErr == nil && nowUTC.After(t) {
			return couponEvalResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "COUPON_EXPIRED", Message: "This coupon has expired."}
		} else if t2, parseErr2 := time.Parse("2006-01-02", strings.TrimSpace(c.ValidUntil)); parseErr2 == nil && nowUTC.After(t2.Add(24*time.Hour)) {
			return couponEvalResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "COUPON_EXPIRED", Message: "This coupon has expired."}
		}
	}
	if c.MinAmount > 0 && amount > 0 && amount < c.MinAmount {
		return couponEvalResultGo{
			OK:         false,
			HTTPStatus: http.StatusBadRequest,
			Code:       "COUPON_MIN_AMOUNT",
			Message:    fmt.Sprintf("Minimum order of %s %.0f required for this coupon.", c.Currency, c.MinAmount),
		}
	}
	if strings.TrimSpace(c.ApplicablePlans) != "" && strings.TrimSpace(planSlug) != "" {
		var plans []string
		if json.Unmarshal([]byte(c.ApplicablePlans), &plans) == nil && len(plans) > 0 {
			matched := false
			for _, p := range plans {
				if strings.EqualFold(strings.TrimSpace(p), strings.TrimSpace(planSlug)) {
					matched = true
					break
				}
			}
			if !matched {
				return couponEvalResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "COUPON_PLAN_MISMATCH", Message: "Coupon does not apply to the selected software suite."}
			}
		}
	}
	if strings.TrimSpace(tenantID) != "" {
		var priorID string
		if db.QueryRowContext(ctx, `SELECT id FROM platform_coupon_redemptions WHERE UPPER(coupon_code) = $1 AND tenant_id = $2 LIMIT 1`, code, strings.TrimSpace(tenantID)).Scan(&priorID) == nil && priorID != "" {
			return couponEvalResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "COUPON_ALREADY_USED", Message: "This coupon has already been redeemed by your workspace."}
		}
	}

	discount := 0.0
	if strings.EqualFold(c.Type, "percentage") {
		discount = math.Round(amount * (c.Value / 100.0))
	} else {
		discount = c.Value
	}
	if amount > 0 && discount > amount {
		discount = amount
	}
	if discount < 0 || math.IsNaN(discount) {
		discount = 0
	}
	finalAmt := math.Max(0, math.Round((amount-discount)*100)/100)

	return couponEvalResultGo{
		OK:             true,
		HTTPStatus:     http.StatusOK,
		Coupon:         &c,
		DiscountAmount: discount,
		FinalAmount:    finalAmt,
	}
}

func resolveRegionalTaxRuleGo(ctx context.Context, db *sql.DB, countryRaw, stateRaw string) platformTaxRuleResultGo {
	country := strings.TrimSpace(countryRaw)
	state := strings.TrimSpace(stateRaw)
	if state == "" {
		state = "All"
	}
	if db == nil || country == "" {
		return platformTaxRuleResultGo{TaxName: "Tax", TaxRate: 0, Country: "Global", State: state}
	}
	var res platformTaxRuleResultGo
	err := db.QueryRowContext(ctx, `
		SELECT country, state, tax_name, tax_rate
		FROM platform_tax_rules
		WHERE LOWER(country) = LOWER($1) AND LOWER(state) = LOWER($2) AND status = 'active'
		LIMIT 1
	`, country, state).Scan(&res.Country, &res.State, &res.TaxName, &res.TaxRate)
	if err == nil {
		return res
	}
	err = db.QueryRowContext(ctx, `
		SELECT country, state, tax_name, tax_rate
		FROM platform_tax_rules
		WHERE LOWER(country) = LOWER($1) AND status = 'active'
		ORDER BY CASE WHEN LOWER(state) = 'all' THEN 0 ELSE 1 END
		LIMIT 1
	`, country).Scan(&res.Country, &res.State, &res.TaxName, &res.TaxRate)
	if err == nil {
		return res
	}
	return platformTaxRuleResultGo{TaxName: "Tax (0%)", TaxRate: 0, Country: country, State: state}
}

func syncMissingTransactionInvoicesGo(ctx context.Context, db *sql.DB) {
	if db == nil {
		return
	}
	rows, err := db.QueryContext(ctx, `
		SELECT t.id, t.invoice_number, t.tenant_id, t.customer_name, t.customer_email,
			t.amount, t.currency, t.amount_numeric, t.status, t.software_title,
			t.billing_cycle, t.payment_method, t.gateway_id, t.paid_at, t.created_at, t.updated_at
		FROM platform_transactions t
		LEFT JOIN platform_invoices i ON i.invoice_no = t.invoice_number
		WHERE i.id IS NULL
		ORDER BY t.created_at DESC
		LIMIT 100
	`)
	if err != nil {
		return
	}
	defer rows.Close()
	type missingTx struct {
		id, invoiceNo, tenantID, clientName, customerEmail, amount, currency string
		amountNum                                                            float64
		status, softwareTitle, billingCycle, paymentMethod, gatewayID        string
		paidAt, createdAt, updatedAt                                         string
	}
	var list []missingTx
	for rows.Next() {
		var m missingTx
		var tID, cEmail, pm, paidAt, createdAt, updatedAt sql.NullString
		if rows.Scan(&m.id, &m.invoiceNo, &tID, &m.clientName, &cEmail, &m.amount, &m.currency, &m.amountNum, &m.status, &m.softwareTitle, &m.billingCycle, &pm, &m.gatewayID, &paidAt, &createdAt, &updatedAt) == nil {
			m.tenantID = tID.String
			m.customerEmail = cEmail.String
			m.paymentMethod = pm.String
			m.paidAt = paidAt.String
			m.createdAt = createdAt.String
			m.updatedAt = updatedAt.String
			list = append(list, m)
		}
	}
	for _, m := range list {
		created := m.createdAt
		if created == "" {
			created = time.Now().UTC().Format(time.RFC3339)
		}
		issuedDate := created
		if len(issuedDate) > 10 {
			issuedDate = issuedDate[:10]
		}
		dueDate := time.Now().UTC().Add(14 * 24 * time.Hour).Format("2006-01-02")
		if t, err := time.Parse(time.RFC3339, created); err == nil {
			dueDate = t.Add(14 * 24 * time.Hour).Format("2006-01-02")
		}
		pm := m.paymentMethod
		if pm == "" {
			pm = m.gatewayID
		}
		cur := m.currency
		if cur == "" {
			cur = "PKR"
		}
		cycle := m.billingCycle
		if cycle == "" {
			cycle = "monthly"
		}
		lineJSON, _ := json.Marshal([]map[string]interface{}{
			{"description": fmt.Sprintf("%s (%s)", m.softwareTitle, cycle), "quantity": 1, "unitPrice": m.amountNum, "total": m.amountNum},
		})
		var tenantNull, emailNull, paidNull sql.NullString
		if m.tenantID != "" {
			tenantNull = sql.NullString{String: m.tenantID, Valid: true}
		}
		if m.customerEmail != "" {
			emailNull = sql.NullString{String: m.customerEmail, Valid: true}
		}
		if m.paidAt != "" {
			paidNull = sql.NullString{String: m.paidAt, Valid: true}
		}
		updated := m.updatedAt
		if updated == "" {
			updated = created
		}
		_, _ = db.ExecContext(ctx, `
			INSERT INTO platform_invoices
			(id, invoice_no, tenant_id, transaction_id, client_name, customer_email, amount, currency, subtotal, discount_amount, tax_name, tax_rate, tax_amount, total_numeric, status, plan_name, billing_cycle, payment_method, issued_date, due_date, paid_at, line_items_json, created_at, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, 'Tax', 0, 0, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
			ON CONFLICT (invoice_no) DO NOTHING
		`, "inv-"+m.id, m.invoiceNo, tenantNull, m.id, m.clientName, emailNull, m.amount, cur, m.amountNum, m.amountNum, m.status, m.softwareTitle, cycle, pm, issuedDate, dueDate, paidNull, string(lineJSON), created, updated)
	}
}

func scanAndMapPlatformInvoiceRowGo(db *sql.DB, scanner interface {
	Scan(dest ...interface{}) error
}) (map[string]interface{}, error) {
	const rootTid = "tenant-root-platform"
	var id, invoiceNo, amount, status string
	var tenantID, txID, clientName, customerEmail, currency, couponCode, taxName, planName, billingCycle, paymentMethod, issuedDate, dueDate, paidAt, lineItemsJSON, notes, createdAt sql.NullString
	var subtotal, discountAmount, taxRate, taxAmount, totalNumeric sql.NullFloat64

	err := scanner.Scan(
		&id, &invoiceNo, &tenantID, &txID, &clientName, &customerEmail, &amount, &currency,
		&subtotal, &discountAmount, &couponCode, &taxName, &taxRate, &taxAmount, &totalNumeric,
		&status, &planName, &billingCycle, &paymentMethod, &issuedDate, &dueDate, &paidAt,
		&lineItemsJSON, &notes, &createdAt,
	)
	if err != nil {
		return nil, err
	}

	decClient := vaultDecryptField(db, rootTid, clientName.String)
	decEmail := vaultDecryptField(db, rootTid, customerEmail.String)
	tot := totalNumeric.Float64
	sub := subtotal.Float64
	if !subtotal.Valid || sub == 0 {
		sub = tot
	}
	cur := currency.String
	if cur == "" {
		cur = "PKR"
	}
	plan := planName.String
	if plan == "" {
		plan = "Enterprise Suite"
	}
	cycle := billingCycle.String
	if cycle == "" {
		cycle = "monthly"
	}
	tName := taxName.String
	if tName == "" {
		tName = "Tax"
	}
	pm := paymentMethod.String
	if pm == "" {
		pm = "Platform Billing"
	}
	dateStr := issuedDate.String
	if dateStr == "" && len(createdAt.String) >= 10 {
		dateStr = createdAt.String[:10]
	}

	var lineItems []map[string]interface{}
	if strings.TrimSpace(lineItemsJSON.String) != "" {
		_ = json.Unmarshal([]byte(lineItemsJSON.String), &lineItems)
	}
	if len(lineItems) == 0 {
		lineItems = []map[string]interface{}{
			{
				"description": fmt.Sprintf("%s (%s)", plan, cycle),
				"quantity":    1,
				"unitPrice":   sub,
				"total":       sub,
			},
		}
	}

	tOut := tenantID.String
	if tOut == "" {
		tOut = "Unassigned"
	}
	amtOut := amount
	if amtOut == "" {
		amtOut = formatMoneyDisplayGo(tot, cur)
	}
	var paidOut interface{}
	if paidAt.Valid && paidAt.String != "" {
		paidOut = paidAt.String
	}

	return map[string]interface{}{
		"id":              id,
		"invoice_number":  invoiceNo,
		"invoiceNo":       invoiceNo,
		"tenant_id":       tOut,
		"tenantId":        tenantID.String,
		"transaction_id":  txID.String,
		"client":          decClient,
		"client_name":     decClient,
		"customer_email":  decEmail,
		"plan":            plan,
		"plan_name":       plan,
		"billing_cycle":   cycle,
		"currency":        cur,
		"subtotal":        sub,
		"discount_amount": discountAmount.Float64,
		"coupon_code":     couponCode.String,
		"tax_name":        tName,
		"tax_rate":        taxRate.Float64,
		"tax_amount":      taxAmount.Float64,
		"total":           tot,
		"total_numeric":   tot,
		"amount":          amtOut,
		"status":          status,
		"payment_method":  pm,
		"date":            dateStr,
		"dueDate":         dueDate.String,
		"due_date":        dueDate.String,
		"paid_at":         paidOut,
		"line_items":      lineItems,
		"notes":           notes.String,
		"created_at":      createdAt.String,
	}, nil
}

const platformInvoiceSelectColsGo = `id, invoice_no, tenant_id, transaction_id, client_name, customer_email, amount, currency,
	subtotal, discount_amount, coupon_code, tax_name, tax_rate, tax_amount, total_numeric,
	status, plan_name, billing_cycle, payment_method, issued_date, due_date, paid_at,
	line_items_json, notes, created_at`

func handlePlatformInvoicesListGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)
	syncMissingTransactionInvoicesGo(ctx, db)

	isSuper := strings.EqualFold(strings.TrimSpace(user.Role), "super_admin")
	userTid := strings.TrimSpace(nullStringValue(user.TenantID))
	requestedTenant := strings.TrimSpace(r.URL.Query().Get("tenant_id"))
	if requestedTenant == "" {
		requestedTenant = strings.TrimSpace(r.URL.Query().Get("tenantId"))
	}
	if !isSuper && requestedTenant != "" && requestedTenant != userTid {
		writeAPIError(w, http.StatusForbidden, "TENANT_FORBIDDEN", "Cannot access another tenant invoices.")
		return
	}
	filterTid := userTid
	if isSuper {
		filterTid = requestedTenant
	}

	limit := 50
	if l, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && l > 0 && l <= 200 {
		limit = l
	}
	offset := 0
	if o, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil && o >= 0 {
		offset = o
	}

	var totalCount int
	var rows *sql.Rows
	var err error
	if filterTid != "" {
		_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_invoices WHERE tenant_id = $1`, filterTid).Scan(&totalCount)
		rows, err = db.QueryContext(ctx, `SELECT `+platformInvoiceSelectColsGo+` FROM platform_invoices WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`, filterTid, limit, offset)
	} else {
		_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_invoices`).Scan(&totalCount)
		rows, err = db.QueryContext(ctx, `SELECT `+platformInvoiceSelectColsGo+` FROM platform_invoices ORDER BY created_at DESC LIMIT $1 OFFSET $2`, limit, offset)
	}
	invoices := make([]map[string]interface{}, 0)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			if item, sErr := scanAndMapPlatformInvoiceRowGo(db, rows); sErr == nil {
				invoices = append(invoices, item)
			}
		}
	}

	var paidSum, pendingSum, overdueSum, mrrSum float64
	todayIso := time.Now().UTC().Format("2006-01-02")
	var statRows *sql.Rows
	if filterTid != "" {
		statRows, err = db.QueryContext(ctx, `SELECT status, total_numeric, billing_cycle, due_date FROM platform_invoices WHERE tenant_id = $1`, filterTid)
	} else {
		statRows, err = db.QueryContext(ctx, `SELECT status, total_numeric, billing_cycle, due_date FROM platform_invoices`)
	}
	if err == nil {
		defer statRows.Close()
		for statRows.Next() {
			var st string
			var amt float64
			var cycle, dDate sql.NullString
			if statRows.Scan(&st, &amt, &cycle, &dDate) == nil {
				uSt := strings.ToUpper(strings.TrimSpace(st))
				if uSt == "PAID" {
					paidSum += amt
					if strings.EqualFold(cycle.String, "yearly") {
						mrrSum += math.Round(amt / 12.0)
					} else {
						mrrSum += amt
					}
				} else if uSt == "PENDING" || uSt == "PENDING_PAYMENT" || uSt == "PENDING_APPROVAL" {
					pendingSum += amt
					if dDate.String != "" && dDate.String < todayIso {
						overdueSum += amt
					}
				}
			}
		}
	}

	var activeSubs int
	if isSuper {
		_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_subscriptions WHERE status = 'active'`).Scan(&activeSubs)
	} else if filterTid != "" {
		_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_subscriptions WHERE tenant_id = $1 AND status = 'active'`, filterTid).Scan(&activeSubs)
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":           true,
		"invoices":     invoices,
		"total":        totalCount,
		"totalPaid":    formatMoneyDisplayGo(paidSum, "PKR"),
		"totalPending": formatMoneyDisplayGo(pendingSum, "PKR"),
		"summary": map[string]interface{}{
			"collectedRevenueNumeric": paidSum,
			"collectedRevenueDisplay": formatMoneyDisplayGo(paidSum, "PKR"),
			"pendingNumeric":          pendingSum,
			"pendingDisplay":          formatMoneyDisplayGo(pendingSum, "PKR"),
			"overdueNumeric":          overdueSum,
			"overdueDisplay":          formatMoneyDisplayGo(overdueSum, "PKR"),
			"monthlyRecurringNumeric": mrrSum,
			"monthlyRecurringDisplay": formatMoneyDisplayGo(mrrSum, "PKR"),
			"activeSubscriptionsCount": activeSubs,
		},
	})
}

func handlePlatformInvoiceGenerateGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	if err := ensurePlatformBillingSchemaGo(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_SCHEMA_ERROR", "Platform billing schema unavailable")
		return
	}

	var body struct {
		TenantID      string  `json:"tenantId"`
		TenantIDAlt   string  `json:"tenant_id"`
		ClientName    string  `json:"clientName"`
		ClientNameAlt string  `json:"client_name"`
		CustomerEmail string  `json:"customerEmail"`
		CustomerEmAlt string  `json:"customer_email"`
		BusinessType  string  `json:"businessType"`
		BusTypeAlt    string  `json:"business_type"`
		PlanName      string  `json:"planName"`
		PlanNameAlt   string  `json:"plan_name"`
		SoftwareTitle string  `json:"softwareTitle"`
		BillingCycle  string  `json:"billingCycle"`
		BillCycleAlt  string  `json:"billing_cycle"`
		Currency      string  `json:"currency"`
		Country       string  `json:"country"`
		State         string  `json:"state"`
		CouponCode    string  `json:"couponCode"`
		CouponCodeAlt string  `json:"coupon_code"`
		Notes         string  `json:"notes"`
		DueDate       string  `json:"dueDate"`
		Amount        float64 `json:"amount"`
		LineItems     []struct {
			Description string  `json:"description"`
			Quantity    float64 `json:"quantity"`
			UnitPrice   float64 `json:"unitPrice"`
			Amount      float64 `json:"amount"`
		} `json:"lineItems"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	tenantID := strings.TrimSpace(body.TenantID)
	if tenantID == "" {
		tenantID = strings.TrimSpace(body.TenantIDAlt)
	}
	clientName := strings.TrimSpace(body.ClientName)
	if clientName == "" {
		clientName = strings.TrimSpace(body.ClientNameAlt)
	}
	customerEmail := strings.TrimSpace(body.CustomerEmail)
	if customerEmail == "" {
		customerEmail = strings.TrimSpace(body.CustomerEmAlt)
	}
	businessType := strings.TrimSpace(body.BusinessType)
	if businessType == "" {
		businessType = strings.TrimSpace(body.BusTypeAlt)
	}
	planName := strings.TrimSpace(body.PlanName)
	if planName == "" {
		planName = strings.TrimSpace(body.PlanNameAlt)
	}
	if planName == "" {
		planName = strings.TrimSpace(body.SoftwareTitle)
	}
	if planName == "" {
		planName = "Enterprise Software Suite"
	}
	cycleRaw := strings.TrimSpace(body.BillingCycle)
	if cycleRaw == "" {
		cycleRaw = strings.TrimSpace(body.BillCycleAlt)
	}
	billingCycle := "monthly"
	if strings.EqualFold(cycleRaw, "yearly") {
		billingCycle = "yearly"
	}
	currency := strings.ToUpper(strings.TrimSpace(body.Currency))
	if currency == "" {
		currency = "PKR"
	}
	country := strings.TrimSpace(body.Country)
	state := strings.TrimSpace(body.State)
	if state == "" {
		state = "All"
	}
	couponCode := strings.ToUpper(strings.TrimSpace(body.CouponCode))
	if couponCode == "" {
		couponCode = strings.ToUpper(strings.TrimSpace(body.CouponCodeAlt))
	}
	notes := strings.TrimSpace(body.Notes)

	if clientName == "" && tenantID == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_CLIENT", "tenantId or clientName is required.")
		return
	}
	if tenantID != "" && (clientName == "" || customerEmail == "") && !isPostgresDriverConfigured() {
		var comp, full, em, ctry sql.NullString
		if db.QueryRowContext(ctx, `SELECT company_name, full_name, email, country FROM local_tenants WHERE tenant_id = $1 OR id = $1 LIMIT 1`, tenantID).Scan(&comp, &full, &em, &ctry) == nil {
			if clientName == "" {
				if comp.String != "" {
					clientName = comp.String
				} else if full.String != "" {
					clientName = full.String
				}
			}
			if customerEmail == "" {
				customerEmail = em.String
			}
			if country == "" {
				country = ctry.String
			}
		}
	}
	if clientName == "" {
		clientName = tenantID
	}

	var lineItems []map[string]interface{}
	subtotal := 0.0
	if len(body.LineItems) > 0 {
		for _, item := range body.LineItems {
			qty := item.Quantity
			if qty < 1 {
				qty = 1
			}
			unit := item.UnitPrice
			if unit == 0 && item.Amount > 0 {
				unit = item.Amount
			}
			if unit < 0 || math.IsNaN(unit) {
				writeAPIError(w, http.StatusBadRequest, "INVALID_LINE_ITEM", "Invalid line item unit price.")
				return
			}
			desc := strings.TrimSpace(item.Description)
			if desc == "" {
				desc = planName
			}
			lineTotal := math.Round(qty*unit*100) / 100
			subtotal += lineTotal
			lineItems = append(lineItems, map[string]interface{}{
				"description": desc,
				"quantity":    qty,
				"unitPrice":   unit,
				"total":       lineTotal,
			})
		}
	} else if body.Amount > 0 {
		subtotal = body.Amount
		lineItems = []map[string]interface{}{
			{"description": fmt.Sprintf("%s (%s)", planName, billingCycle), "quantity": 1, "unitPrice": subtotal, "total": subtotal},
		}
	} else {
		pricing := resolveSuitePricingGo(businessType, planName, billingCycle)
		subtotal = pricing.AmountNumeric
		lineItems = []map[string]interface{}{
			{"description": fmt.Sprintf("%s (%s)", planName, pricing.BillingCycle), "quantity": 1, "unitPrice": subtotal, "total": subtotal},
		}
	}
	if subtotal <= 0 || math.IsNaN(subtotal) {
		writeAPIError(w, http.StatusBadRequest, "INVALID_AMOUNT", "Invoice amount must be greater than zero.")
		return
	}

	discountAmount := 0.0
	var appliedCoupon *platformCouponGo
	if couponCode != "" {
		evalRes := evaluateCouponForOrderGo(ctx, db, couponCode, subtotal, tenantID, businessType)
		if !evalRes.OK {
			writeAPIError(w, evalRes.HTTPStatus, evalRes.Code, evalRes.Message)
			return
		}
		discountAmount = evalRes.DiscountAmount
		appliedCoupon = evalRes.Coupon
	}

	taxableBase := math.Max(0, subtotal-discountAmount)
	taxName := "Tax"
	taxRate := 0.0
	if country != "" {
		taxRule := resolveRegionalTaxRuleGo(ctx, db, country, state)
		taxName = taxRule.TaxName
		taxRate = taxRule.TaxRate
	}
	taxAmount := math.Round(taxableBase*(taxRate/100)*100) / 100
	totalNumeric := math.Round((taxableBase+taxAmount)*100) / 100
	displayAmount := formatMoneyDisplayGo(totalNumeric, currency)

	nowUTC := time.Now().UTC()
	nowIso := nowUTC.Format(time.RFC3339)
	issuedDate := nowIso[:10]
	dueDate := strings.TrimSpace(body.DueDate)
	if dueDate == "" {
		dueDate = nowUTC.Add(14 * 24 * time.Hour).Format("2006-01-02")
	}
	invoiceID := fmt.Sprintf("inv-%d-%s", nowUTC.UnixMilli(), randomHexToken(3))
	invoiceNo := fmt.Sprintf("INV-%d-%s", nowUTC.Year(), strings.ToUpper(randomHexToken(3)))

	const rootTid = "tenant-root-platform"
	encClient := vaultEncryptField(db, rootTid, clientName)
	var encEmail, tenantNull, couponNull sql.NullString
	if customerEmail != "" {
		encEmail = sql.NullString{String: vaultEncryptField(db, rootTid, customerEmail), Valid: true}
	}
	if tenantID != "" {
		tenantNull = sql.NullString{String: tenantID, Valid: true}
	}
	if appliedCoupon != nil {
		couponNull = sql.NullString{String: appliedCoupon.Code, Valid: true}
	}
	lineJSON, _ := json.Marshal(lineItems)

	dbTx, txErr := db.BeginTx(ctx, nil)
	if txErr != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to start invoice transaction")
		return
	}
	defer dbTx.Rollback()

	_, err := dbTx.ExecContext(ctx, `
		INSERT INTO platform_invoices
		(id, invoice_no, tenant_id, client_name, customer_email, amount, currency, subtotal, discount_amount, coupon_code, tax_name, tax_rate, tax_amount, total_numeric, status, plan_name, billing_cycle, payment_method, issued_date, due_date, line_items_json, notes, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'PENDING', $15, $16, 'Invoice / Bank Wire', $17, $18, $19, $20, $21, $22)
	`, invoiceID, invoiceNo, tenantNull, encClient, encEmail, displayAmount, currency, subtotal, discountAmount, couponNull, taxName, taxRate, taxAmount, totalNumeric, planName, billingCycle, issuedDate, dueDate, string(lineJSON), notes, nowIso, nowIso)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "INVOICE_CREATE_FAILED", "Failed to generate invoice.")
		return
	}

	if appliedCoupon != nil {
		redTid := tenantID
		if redTid == "" {
			redTid = "direct"
		}
		_, _ = dbTx.ExecContext(ctx, `
			INSERT INTO platform_coupon_redemptions (id, coupon_id, coupon_code, tenant_id, invoice_number, discount_amount, redeemed_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, fmt.Sprintf("red-%d-%s", nowUTC.UnixMilli(), randomHexToken(2)), appliedCoupon.ID, appliedCoupon.Code, redTid, invoiceNo, discountAmount, nowIso)
		_, _ = dbTx.ExecContext(ctx, `UPDATE platform_coupons SET current_uses = current_uses + 1, updated_at = $1 WHERE id = $2`, nowIso, appliedCoupon.ID)
	}

	if err = dbTx.Commit(); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "INVOICE_CREATE_FAILED", "Failed to commit invoice.")
		return
	}

	row := db.QueryRowContext(ctx, `SELECT `+platformInvoiceSelectColsGo+` FROM platform_invoices WHERE id = $1 LIMIT 1`, invoiceID)
	inv, err := scanAndMapPlatformInvoiceRowGo(db, row)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Invoice created but failed to reload.")
		return
	}
	writeAPIJSON(w, http.StatusCreated, map[string]interface{}{
		"ok":      true,
		"invoice": inv,
		"message": fmt.Sprintf("Invoice %s generated.", invoiceNo),
	})
}

func handlePlatformInvoiceDetailGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)
	syncMissingTransactionInvoicesGo(ctx, db)

	ref := strings.TrimSpace(r.URL.Query().Get("invoice_id"))
	if ref == "" {
		ref = strings.TrimSpace(r.URL.Query().Get("invoice_no"))
	}
	if ref == "" {
		ref = strings.TrimSpace(r.URL.Query().Get("id"))
	}
	if ref == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_INVOICE_ID", "invoice_id is required.")
		return
	}

	row := db.QueryRowContext(ctx, `SELECT `+platformInvoiceSelectColsGo+` FROM platform_invoices WHERE id = $1 OR invoice_no = $2 LIMIT 1`, ref, ref)
	inv, err := scanAndMapPlatformInvoiceRowGo(db, row)
	if err == sql.ErrNoRows {
		writeAPIError(w, http.StatusNotFound, "INVOICE_NOT_FOUND", "Invoice not found.")
		return
	}
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to load invoice.")
		return
	}

	isSuper := strings.EqualFold(strings.TrimSpace(user.Role), "super_admin")
	invTenant, _ := inv["tenantId"].(string)
	if !isSuper && invTenant != strings.TrimSpace(nullStringValue(user.TenantID)) {
		writeAPIError(w, http.StatusForbidden, "TENANT_FORBIDDEN", "Access denied to another tenant invoice.")
		return
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "invoice": inv})
}

func handlePlatformInvoiceCancelGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		InvoiceID    string `json:"invoiceId"`
		InvoiceIDAlt string `json:"invoice_id"`
		InvoiceNo    string `json:"invoice_no"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	ref := strings.TrimSpace(body.InvoiceID)
	if ref == "" {
		ref = strings.TrimSpace(body.InvoiceIDAlt)
	}
	if ref == "" {
		ref = strings.TrimSpace(body.InvoiceNo)
	}
	if ref == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_INVOICE_ID", "invoice_id is required.")
		return
	}

	var id, invNo, status string
	err := db.QueryRowContext(ctx, `SELECT id, invoice_no, status FROM platform_invoices WHERE id = $1 OR invoice_no = $2 LIMIT 1`, ref, ref).Scan(&id, &invNo, &status)
	if err == sql.ErrNoRows {
		writeAPIError(w, http.StatusNotFound, "INVOICE_NOT_FOUND", "Invoice not found.")
		return
	}
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query invoice.")
		return
	}
	if strings.EqualFold(strings.TrimSpace(status), "PAID") {
		writeAPIError(w, http.StatusBadRequest, "INVALID_STATUS", "Cannot cancel an already paid invoice.")
		return
	}
	nowIso := time.Now().UTC().Format(time.RFC3339)
	if _, err := db.ExecContext(ctx, `UPDATE platform_invoices SET status = 'CANCELLED', updated_at = $1 WHERE id = $2`, nowIso, id); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to cancel invoice.")
		return
	}
	row := db.QueryRowContext(ctx, `SELECT `+platformInvoiceSelectColsGo+` FROM platform_invoices WHERE id = $1 LIMIT 1`, id)
	inv, _ := scanAndMapPlatformInvoiceRowGo(db, row)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"invoice": inv,
		"message": fmt.Sprintf("Invoice %s cancelled.", invNo),
	})
}

func handlePlatformPendingApprovalsGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	const rootTid = "tenant-root-platform"
	rows, err := db.QueryContext(ctx, `
		SELECT id, invoice_number, tenant_id, customer_name, payment_method, currency, amount, slip_reference, status, created_at
		FROM platform_transactions
		WHERE status = 'PENDING_APPROVAL'
		ORDER BY created_at DESC LIMIT 100
	`)
	results := make([]map[string]interface{}, 0)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var id, invNo, pm, cur, amt, st string
			var tID, cName, slip, createdAt sql.NullString
			if rows.Scan(&id, &invNo, &tID, &cName, &pm, &cur, &amt, &slip, &st, &createdAt) == nil {
				tidOut := tID.String
				if tidOut == "" {
					tidOut = invNo
				}
				results = append(results, map[string]interface{}{
					"id":           id,
					"tenant_id":    tidOut,
					"company_name": vaultDecryptField(db, rootTid, cName.String),
					"invoice_id":   invNo,
					"method":       pm,
					"currency":     cur,
					"amount":       amt,
					"proof_note":   vaultDecryptField(db, rootTid, slip.String),
					"status":       st,
					"created_at":   createdAt.String,
				})
			}
		}
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":           true,
		"approvals":    results,
		"transactions": results,
	})
}

func handlePlatformPaymentApproveGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		TransactionID    string `json:"transactionId"`
		TransactionIDAlt string `json:"transaction_id"`
		ID               string `json:"id"`
		InvoiceNumber    string `json:"invoiceNumber"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	txID := strings.TrimSpace(body.TransactionID)
	if txID == "" {
		txID = strings.TrimSpace(body.TransactionIDAlt)
	}
	if txID == "" {
		txID = strings.TrimSpace(body.ID)
	}
	invNo := strings.TrimSpace(body.InvoiceNumber)
	if txID == "" && invNo == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_TRANSACTION_ID", "transactionId is required.")
		return
	}

	existing, err := findPlatformTransactionGo(ctx, db, txID, invNo, "")
	if err == sql.ErrNoRows || existing == nil {
		writeAPIError(w, http.StatusNotFound, "TRANSACTION_NOT_FOUND", "Pending transaction not found.")
		return
	}
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query transaction.")
		return
	}
	if existing.Status == "FAILED" || existing.Status == "REJECTED" {
		writeAPIError(w, http.StatusBadRequest, "INVALID_STATUS", "Cannot approve a failed or rejected transaction.")
		return
	}
	if existing.Status == "PAID" {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":          true,
			"alreadyPaid": true,
			"message":     "Transaction already verified and approved",
			"transaction": existing,
		})
		return
	}
	prov := existing.GatewayID
	if prov == "" {
		prov = "bank_transfer"
	}
	pi := existing.SlipReference
	if pi == "" {
		pi = fmt.Sprintf("MANUAL_ADMIN_%d", time.Now().UnixMilli())
	}
	_, _, _, settledTx, settleErr := settlePlatformTransactionGo(ctx, db, existing.ID, "", "", pi, prov, "", "")
	if settleErr != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to approve transaction.")
		return
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":          true,
		"message":     "Transaction verified and approved",
		"transaction": settledTx,
	})
}

func handlePlatformPaymentRejectGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		TransactionID    string `json:"transactionId"`
		TransactionIDAlt string `json:"transaction_id"`
		ID               string `json:"id"`
		InvoiceNumber    string `json:"invoiceNumber"`
		Reason           string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	txID := strings.TrimSpace(body.TransactionID)
	if txID == "" {
		txID = strings.TrimSpace(body.TransactionIDAlt)
	}
	if txID == "" {
		txID = strings.TrimSpace(body.ID)
	}
	invNo := strings.TrimSpace(body.InvoiceNumber)
	reason := strings.TrimSpace(body.Reason)
	if reason == "" {
		reason = "Bank slip / payment reference could not be verified."
	}
	if len(reason) > 300 {
		reason = reason[:300]
	}
	if txID == "" && invNo == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_TRANSACTION_ID", "transactionId is required.")
		return
	}

	existing, err := findPlatformTransactionGo(ctx, db, txID, invNo, "")
	if err == sql.ErrNoRows || existing == nil {
		writeAPIError(w, http.StatusNotFound, "TRANSACTION_NOT_FOUND", "Transaction not found.")
		return
	}
	if existing.Status == "PAID" {
		writeAPIError(w, http.StatusBadRequest, "INVALID_STATUS", "Cannot reject a transaction that is already PAID.")
		return
	}
	if existing.Status == "REJECTED" || existing.Status == "FAILED" {
		writeAPIError(w, http.StatusBadRequest, "INVALID_STATUS", "Transaction is already rejected or failed.")
		return
	}
	prov := existing.GatewayID
	if prov == "" {
		prov = "bank_transfer"
	}
	_, finalStatus := markPlatformTransactionFailedGo(ctx, db, existing.ID, "", "", prov, "", "", "REJECTED", reason)
	updated, _ := findPlatformTransactionGo(ctx, db, existing.ID, "", "")
	if updated == nil {
		updated = existing
		updated.Status = finalStatus
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":          true,
		"message":     "Payment rejected and invoice marked REJECTED.",
		"status":      finalStatus,
		"transaction": updated,
	})
}

func queryWalletHistoryGo(ctx context.Context, db *sql.DB, targetTid string, limit, offset int) []map[string]interface{} {
	rows, err := db.QueryContext(ctx, `
		SELECT id, tenant_id, txn_type, amount, balance_after, currency, reference, created_by, created_at
		FROM platform_wallet_transactions
		WHERE tenant_id = $1
		ORDER BY created_at DESC
		LIMIT $2 OFFSET $3
	`, targetTid, limit, offset)
	out := make([]map[string]interface{}, 0)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var id, tid, tType, cur, createdAt string
		var amt, balAfter float64
		var ref, cBy sql.NullString
		if rows.Scan(&id, &tid, &tType, &amt, &balAfter, &cur, &ref, &cBy, &createdAt) == nil {
			out = append(out, map[string]interface{}{
				"id":            id,
				"tenant_id":     tid,
				"txn_type":      tType,
				"amount":        amt,
				"balance_after": balAfter,
				"currency":      cur,
				"reference":     ref.String,
				"created_by":    cBy.String,
				"created_at":    createdAt,
			})
		}
	}
	return out
}

func handlePlatformWalletBalanceGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	const rootTid = "tenant-root-platform"
	isSuper := strings.EqualFold(strings.TrimSpace(user.Role), "super_admin")
	userTid := strings.TrimSpace(nullStringValue(user.TenantID))
	if userTid == "" {
		userTid = rootTid
	}
	reqTid := strings.TrimSpace(r.URL.Query().Get("tenant_id"))
	if reqTid == "" {
		reqTid = strings.TrimSpace(r.URL.Query().Get("tenantId"))
	}
	if !isSuper && reqTid != "" && reqTid != userTid {
		writeAPIError(w, http.StatusForbidden, "TENANT_FORBIDDEN", "Cannot view another tenant wallet.")
		return
	}
	targetTid := userTid
	if isSuper {
		if reqTid != "" {
			targetTid = reqTid
		} else {
			targetTid = rootTid
		}
	}

	var balanceNumeric float64
	var currency, updatedAt sql.NullString
	_ = db.QueryRowContext(ctx, `SELECT balance, currency, updated_at FROM platform_wallets WHERE tenant_id = $1 LIMIT 1`, targetTid).Scan(&balanceNumeric, &currency, &updatedAt)
	cur := currency.String
	if cur == "" {
		cur = "PKR"
	}
	history := queryWalletHistoryGo(ctx, db, targetTid, 50, 0)
	var updOut interface{}
	if updatedAt.Valid && updatedAt.String != "" {
		updOut = updatedAt.String
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"tenantId":       targetTid,
		"balanceNumeric": balanceNumeric,
		"balance":        formatMoneyDisplayGo(balanceNumeric, cur),
		"currency":       cur,
		"updatedAt":      updOut,
		"transactions":   history,
		"ledger":         history,
	})
}

func handlePlatformWalletHistoryGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	const rootTid = "tenant-root-platform"
	isSuper := strings.EqualFold(strings.TrimSpace(user.Role), "super_admin")
	userTid := strings.TrimSpace(nullStringValue(user.TenantID))
	if userTid == "" {
		userTid = rootTid
	}
	reqTid := strings.TrimSpace(r.URL.Query().Get("tenant_id"))
	if reqTid == "" {
		reqTid = strings.TrimSpace(r.URL.Query().Get("tenantId"))
	}
	if !isSuper && reqTid != "" && reqTid != userTid {
		writeAPIError(w, http.StatusForbidden, "TENANT_FORBIDDEN", "Cannot view another tenant wallet history.")
		return
	}
	targetTid := userTid
	if isSuper {
		if reqTid != "" {
			targetTid = reqTid
		} else {
			targetTid = rootTid
		}
	}
	limit := 50
	if l, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && l > 0 && l <= 200 {
		limit = l
	}
	offset := 0
	if o, err := strconv.Atoi(r.URL.Query().Get("offset")); err == nil && o >= 0 {
		offset = o
	}
	rows := queryWalletHistoryGo(ctx, db, targetTid, limit, offset)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":           true,
		"tenantId":     targetTid,
		"transactions": rows,
		"data":         rows,
	})
}

func handlePlatformWalletDepositGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		TenantID    string  `json:"tenantId"`
		TenantIDAlt string  `json:"tenant_id"`
		Amount      float64 `json:"amount"`
		Currency    string  `json:"currency"`
		Reference   string  `json:"reference"`
		Method      string  `json:"method"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	const rootTid = "tenant-root-platform"
	tenantID := strings.TrimSpace(body.TenantID)
	if tenantID == "" {
		tenantID = strings.TrimSpace(body.TenantIDAlt)
	}
	if tenantID == "" {
		tenantID = rootTid
	}
	if body.Amount <= 0 || math.IsNaN(body.Amount) {
		writeAPIError(w, http.StatusBadRequest, "INVALID_AMOUNT", "Deposit amount must be greater than zero.")
		return
	}
	cur := strings.ToUpper(strings.TrimSpace(body.Currency))
	if cur == "" {
		cur = "PKR"
	}
	ref := strings.TrimSpace(body.Reference)
	if ref == "" {
		ref = strings.TrimSpace(body.Method)
	}
	if ref == "" {
		ref = "Manual SuperAdmin Wallet Credit"
	}
	if len(ref) > 200 {
		ref = ref[:200]
	}

	nowUTC := time.Now().UTC()
	nowIso := nowUTC.Format(time.RFC3339)
	ledgerID := fmt.Sprintf("wtx-%d-%s", nowUTC.UnixMilli(), randomHexToken(3))

	dbTx, err := db.BeginTx(ctx, nil)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to start deposit transaction")
		return
	}
	defer dbTx.Rollback()

	_, _ = dbTx.ExecContext(ctx, `
		INSERT INTO platform_wallets (tenant_id, balance, currency, updated_at)
		VALUES ($1, 0, $2, $3)
		ON CONFLICT (tenant_id) DO NOTHING
	`, tenantID, cur, nowIso)

	var curBal float64
	var curStr sql.NullString
	_ = dbTx.QueryRowContext(ctx, `SELECT balance, currency FROM platform_wallets WHERE tenant_id = $1`, tenantID).Scan(&curBal, &curStr)
	if curStr.String != "" {
		cur = curStr.String
	}
	newBalance := math.Round((curBal+body.Amount)*100) / 100
	if _, err := dbTx.ExecContext(ctx, `UPDATE platform_wallets SET balance = $1, updated_at = $2 WHERE tenant_id = $3`, newBalance, nowIso, tenantID); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "WALLET_DEPOSIT_FAILED", "Failed to credit wallet.")
		return
	}
	if _, err := dbTx.ExecContext(ctx, `
		INSERT INTO platform_wallet_transactions (id, tenant_id, txn_type, amount, balance_after, currency, reference, created_by, created_at)
		VALUES ($1, $2, 'CREDIT', $3, $4, $5, $6, $7, $8)
	`, ledgerID, tenantID, body.Amount, newBalance, cur, ref, user.Email, nowIso); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "WALLET_DEPOSIT_FAILED", "Failed to log wallet deposit.")
		return
	}
	if err := dbTx.Commit(); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "WALLET_DEPOSIT_FAILED", "Failed to commit wallet deposit.")
		return
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"tenantId":       tenantID,
		"balanceNumeric": newBalance,
		"balance":        formatMoneyDisplayGo(newBalance, cur),
		"currency":       cur,
		"message":        fmt.Sprintf("Deposited %s to %s", formatMoneyDisplayGo(body.Amount, cur), tenantID),
	})
}

func handlePlatformWalletDeductGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		TenantID    string  `json:"tenantId"`
		TenantIDAlt string  `json:"tenant_id"`
		Amount      float64 `json:"amount"`
		Reference   string  `json:"reference"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	const rootTid = "tenant-root-platform"
	tenantID := strings.TrimSpace(body.TenantID)
	if tenantID == "" {
		tenantID = strings.TrimSpace(body.TenantIDAlt)
	}
	if tenantID == "" {
		tenantID = rootTid
	}
	if body.Amount <= 0 || math.IsNaN(body.Amount) {
		writeAPIError(w, http.StatusBadRequest, "INVALID_AMOUNT", "Deduct amount must be greater than zero.")
		return
	}
	ref := strings.TrimSpace(body.Reference)
	if ref == "" {
		ref = "Manual SuperAdmin Wallet Debit"
	}
	if len(ref) > 200 {
		ref = ref[:200]
	}

	nowUTC := time.Now().UTC()
	nowIso := nowUTC.Format(time.RFC3339)
	ledgerID := fmt.Sprintf("wtx-%d-%s", nowUTC.UnixMilli(), randomHexToken(3))

	dbTx, err := db.BeginTx(ctx, nil)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to start deduct transaction")
		return
	}
	defer dbTx.Rollback()

	var curBal float64
	var curStr sql.NullString
	_ = dbTx.QueryRowContext(ctx, `SELECT balance, currency FROM platform_wallets WHERE tenant_id = $1`, tenantID).Scan(&curBal, &curStr)
	cur := curStr.String
	if cur == "" {
		cur = "PKR"
	}
	if curBal < body.Amount {
		writeAPIError(w, http.StatusBadRequest, "INSUFFICIENT_BALANCE", fmt.Sprintf("Insufficient wallet balance (%s).", formatMoneyDisplayGo(curBal, cur)))
		return
	}
	newBalance := math.Round((curBal-body.Amount)*100) / 100
	if _, err := dbTx.ExecContext(ctx, `UPDATE platform_wallets SET balance = $1, updated_at = $2 WHERE tenant_id = $3`, newBalance, nowIso, tenantID); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "WALLET_DEDUCT_FAILED", "Failed to debit wallet.")
		return
	}
	if _, err := dbTx.ExecContext(ctx, `
		INSERT INTO platform_wallet_transactions (id, tenant_id, txn_type, amount, balance_after, currency, reference, created_by, created_at)
		VALUES ($1, $2, 'DEBIT', $3, $4, $5, $6, $7, $8)
	`, ledgerID, tenantID, body.Amount, newBalance, cur, ref, user.Email, nowIso); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "WALLET_DEDUCT_FAILED", "Failed to log wallet deduction.")
		return
	}
	if err := dbTx.Commit(); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "WALLET_DEDUCT_FAILED", "Failed to commit wallet deduction.")
		return
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"tenantId":       tenantID,
		"balanceNumeric": newBalance,
		"balance":        formatMoneyDisplayGo(newBalance, cur),
		"currency":       cur,
		"message":        fmt.Sprintf("Deducted %s from %s", formatMoneyDisplayGo(body.Amount, cur), tenantID),
	})
}

func handlePlatformCouponsRootGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	if r.Method == http.MethodGet {
		db, user, ok := requireAuthSessionGo(ctx, w, r)
		if !ok {
			return
		}
		defer db.Close()
		_ = ensurePlatformBillingSchemaGo(ctx, db)
		isSuper := strings.EqualFold(strings.TrimSpace(user.Role), "super_admin")

		query := `SELECT id, code, type, value, currency, max_uses, current_uses, min_amount, valid_from, valid_until, status FROM platform_coupons`
		if !isSuper {
			query += ` WHERE status = 'active'`
		}
		query += ` ORDER BY created_at DESC LIMIT 100`
		rows, err := db.QueryContext(ctx, query)
		coupons := make([]platformCouponGo, 0)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var c platformCouponGo
				var vFrom, vUntil sql.NullString
				if rows.Scan(&c.ID, &c.Code, &c.Type, &c.Value, &c.Currency, &c.MaxUses, &c.CurrentUses, &c.MinAmount, &vFrom, &vUntil, &c.Status) == nil {
					if c.Type == "percentage" {
						c.Discount = fmt.Sprintf("%.0f%%", c.Value)
					} else {
						c.Discount = fmt.Sprintf("%s %.0f", c.Currency, c.Value)
					}
					c.ValidFrom = vFrom.String
					c.ValidUntil = vUntil.String
					if len(c.ValidUntil) >= 10 {
						c.ValidTill = c.ValidUntil[:10]
					}
					coupons = append(coupons, c)
				}
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "coupons": coupons})
		return
	}

	if r.Method == http.MethodPost {
		db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
		if !ok {
			return
		}
		defer db.Close()
		_ = ensurePlatformBillingSchemaGo(ctx, db)

		var body struct {
			Code               string   `json:"code"`
			Type               string   `json:"type"`
			Value              float64  `json:"value"`
			Currency           string   `json:"currency"`
			MaxUses            int      `json:"maxUses"`
			MaxUsesAlt         int      `json:"max_uses"`
			MinAmount          float64  `json:"minAmount"`
			MinAmountAlt       float64  `json:"min_amount"`
			ValidFrom          string   `json:"validFrom"`
			ValidFromAlt       string   `json:"valid_from"`
			ValidUntil         string   `json:"validUntil"`
			ValidUntilAlt      string   `json:"valid_until"`
			ApplicablePlans    []string `json:"applicablePlans"`
			ApplicablePlansAlt []string `json:"applicable_plans"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		code := nonCouponCharRegexGo.ReplaceAllString(strings.ToUpper(strings.TrimSpace(body.Code)), "")
		if len(code) < 3 {
			writeAPIError(w, http.StatusBadRequest, "INVALID_COUPON_CODE", "Coupon code must be at least 3 alphanumeric characters.")
			return
		}
		cType := "percentage"
		if strings.EqualFold(strings.TrimSpace(body.Type), "fixed") {
			cType = "fixed"
		}
		if body.Value <= 0 || math.IsNaN(body.Value) {
			writeAPIError(w, http.StatusBadRequest, "INVALID_COUPON_VALUE", "Coupon value must be greater than zero.")
			return
		}
		if cType == "percentage" && body.Value > 100 {
			writeAPIError(w, http.StatusBadRequest, "INVALID_COUPON_VALUE", "Percentage coupon cannot exceed 100%.")
			return
		}
		cur := strings.ToUpper(strings.TrimSpace(body.Currency))
		if cur == "" {
			cur = "PKR"
		}
		maxUses := body.MaxUses
		if maxUses == 0 {
			maxUses = body.MaxUsesAlt
		}
		if maxUses < 0 {
			maxUses = 0
		}
		minAmt := body.MinAmount
		if minAmt == 0 {
			minAmt = body.MinAmountAlt
		}
		if minAmt < 0 {
			minAmt = 0
		}
		nowIso := time.Now().UTC().Format(time.RFC3339)
		vFrom := strings.TrimSpace(body.ValidFrom)
		if vFrom == "" {
			vFrom = strings.TrimSpace(body.ValidFromAlt)
		}
		if vFrom == "" {
			vFrom = nowIso
		}
		vUntil := strings.TrimSpace(body.ValidUntil)
		if vUntil == "" {
			vUntil = strings.TrimSpace(body.ValidUntilAlt)
		}
		plans := body.ApplicablePlans
		if len(plans) == 0 {
			plans = body.ApplicablePlansAlt
		}
		plansJSON := ""
		if len(plans) > 0 {
			b, _ := json.Marshal(plans)
			plansJSON = string(b)
		}

		var existsID string
		if db.QueryRowContext(ctx, `SELECT id FROM platform_coupons WHERE UPPER(code) = $1 LIMIT 1`, code).Scan(&existsID) == nil && existsID != "" {
			writeAPIError(w, http.StatusConflict, "COUPON_EXISTS", fmt.Sprintf("Coupon %s already exists.", code))
			return
		}

		id := fmt.Sprintf("cpn-%d-%s", time.Now().UnixMilli(), randomHexToken(3))
		_, err := db.ExecContext(ctx, `
			INSERT INTO platform_coupons (id, code, type, value, currency, max_uses, current_uses, min_amount, applicable_plans, valid_from, valid_until, status, created_by, created_at, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9, $10, 'active', $11, $12, $13)
		`, id, code, cType, body.Value, cur, maxUses, minAmt, plansJSON, vFrom, vUntil, user.Email, nowIso, nowIso)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to create coupon.")
			return
		}
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"coupon": map[string]interface{}{
				"id":          id,
				"code":        code,
				"type":        cType,
				"value":       body.Value,
				"currency":    cur,
				"max_uses":    maxUses,
				"current_uses": 0,
				"min_amount":  minAmt,
				"valid_from":  vFrom,
				"valid_until": vUntil,
				"status":      "active",
			},
			"message": fmt.Sprintf("Coupon %s created.", code),
		})
		return
	}

	writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
}

func handlePlatformCouponValidateGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		Code         string  `json:"code"`
		BusinessType string  `json:"businessType"`
		PlanID       string  `json:"planId"`
		PlanIDAlt    string  `json:"plan_id"`
		Amount       float64 `json:"amount"`
		TenantID     string  `json:"tenantId"`
		TenantIDAlt  string  `json:"tenant_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	planSlug := strings.TrimSpace(body.BusinessType)
	if planSlug == "" {
		planSlug = strings.TrimSpace(body.PlanID)
	}
	if planSlug == "" {
		planSlug = strings.TrimSpace(body.PlanIDAlt)
	}
	isSuper := strings.EqualFold(strings.TrimSpace(user.Role), "super_admin")
	effectiveTid := strings.TrimSpace(nullStringValue(user.TenantID))
	if isSuper {
		effectiveTid = strings.TrimSpace(body.TenantID)
		if effectiveTid == "" {
			effectiveTid = strings.TrimSpace(body.TenantIDAlt)
		}
	}
	res := evaluateCouponForOrderGo(ctx, db, body.Code, body.Amount, effectiveTid, planSlug)
	if !res.OK {
		writeAPIJSON(w, res.HTTPStatus, map[string]interface{}{
			"ok":      false,
			"valid":   false,
			"code":    res.Code,
			"message": res.Message,
		})
		return
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"valid":          true,
		"coupon":         res.Coupon,
		"discount":       res.DiscountAmount,
		"discountAmount": res.DiscountAmount,
		"finalAmount":    res.FinalAmount,
	})
}

func handlePlatformCouponToggleGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		ID   string `json:"id"`
		Code string `json:"code"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	id := strings.TrimSpace(body.ID)
	code := strings.ToUpper(strings.TrimSpace(body.Code))
	if id == "" && code == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_COUPON", "Coupon id or code is required.")
		return
	}

	var existingID, existingCode, existingStatus string
	var err error
	if id != "" {
		err = db.QueryRowContext(ctx, `SELECT id, code, status FROM platform_coupons WHERE id = $1 LIMIT 1`, id).Scan(&existingID, &existingCode, &existingStatus)
	} else {
		err = db.QueryRowContext(ctx, `SELECT id, code, status FROM platform_coupons WHERE UPPER(code) = $1 LIMIT 1`, code).Scan(&existingID, &existingCode, &existingStatus)
	}
	if err == sql.ErrNoRows {
		writeAPIError(w, http.StatusNotFound, "COUPON_NOT_FOUND", "Coupon not found.")
		return
	}
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query coupon.")
		return
	}
	nextStatus := "active"
	if strings.HasSuffix(r.URL.Path, "/disable") || strings.EqualFold(existingStatus, "active") {
		nextStatus = "disabled"
	}
	nowIso := time.Now().UTC().Format(time.RFC3339)
	_, _ = db.ExecContext(ctx, `UPDATE platform_coupons SET status = $1, updated_at = $2 WHERE id = $3`, nextStatus, nowIso, existingID)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"coupon":  map[string]interface{}{"id": existingID, "code": existingCode, "status": nextStatus},
		"message": fmt.Sprintf("Coupon %s is now %s.", existingCode, nextStatus),
	})
}

func handlePlatformTaxRulesRootGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	if r.Method == http.MethodGet {
		db, _, ok := requireAuthSessionGo(ctx, w, r)
		if !ok {
			return
		}
		defer db.Close()
		_ = ensurePlatformBillingSchemaGo(ctx, db)

		rows, err := db.QueryContext(ctx, `SELECT id, country, state, tax_name, tax_rate, status, created_at, updated_at FROM platform_tax_rules ORDER BY country ASC, state ASC`)
		rules := make([]map[string]interface{}, 0)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id, country, state, taxName, status, createdAt, updatedAt string
				var taxRate float64
				if rows.Scan(&id, &country, &state, &taxName, &taxRate, &status, &createdAt, &updatedAt) == nil {
					rules = append(rules, map[string]interface{}{
						"id":         id,
						"country":    country,
						"state":      state,
						"tax_name":   taxName,
						"tax_rate":   taxRate,
						"status":     status,
						"created_at": createdAt,
						"updated_at": updatedAt,
					})
				}
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "rules": rules})
		return
	}

	if r.Method == http.MethodPost {
		db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
		if !ok {
			return
		}
		defer db.Close()
		_ = ensurePlatformBillingSchemaGo(ctx, db)

		var body struct {
			ID         string  `json:"id"`
			Country    string  `json:"country"`
			State      string  `json:"state"`
			TaxName    string  `json:"taxName"`
			TaxNameAlt string  `json:"tax_name"`
			TaxRate    float64 `json:"taxRate"`
			TaxRateAlt float64 `json:"tax_rate"`
			Status     string  `json:"status"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		country := strings.TrimSpace(body.Country)
		state := strings.TrimSpace(body.State)
		if state == "" {
			state = "All"
		}
		taxName := strings.TrimSpace(body.TaxName)
		if taxName == "" {
			taxName = strings.TrimSpace(body.TaxNameAlt)
		}
		taxRate := body.TaxRate
		if taxRate == 0 && body.TaxRateAlt != 0 {
			taxRate = body.TaxRateAlt
		}
		if country == "" || taxName == "" {
			writeAPIError(w, http.StatusBadRequest, "MISSING_TAX_FIELDS", "country and tax_name are required.")
			return
		}
		if math.IsNaN(taxRate) || taxRate < 0 || taxRate > 100 {
			writeAPIError(w, http.StatusBadRequest, "INVALID_TAX_RATE", "tax_rate must be between 0 and 100.")
			return
		}
		status := "active"
		if strings.EqualFold(strings.TrimSpace(body.Status), "disabled") {
			status = "disabled"
		}
		id := strings.TrimSpace(body.ID)
		if id == "" {
			id = fmt.Sprintf("tax-%d-%s", time.Now().UnixMilli(), randomHexToken(2))
		}
		nowIso := time.Now().UTC().Format(time.RFC3339)

		_, err := db.ExecContext(ctx, `
			INSERT INTO platform_tax_rules (id, country, state, tax_name, tax_rate, status, created_at, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (country, state, tax_name) DO UPDATE SET
				tax_rate = excluded.tax_rate,
				status = excluded.status,
				updated_at = excluded.updated_at
		`, id, country, state, taxName, taxRate, status, nowIso, nowIso)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save tax rule.")
			return
		}
		var outID, outStatus string
		_ = db.QueryRowContext(ctx, `SELECT id, status FROM platform_tax_rules WHERE country = $1 AND state = $2 AND tax_name = $3 LIMIT 1`, country, state, taxName).Scan(&outID, &outStatus)
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{
			"ok": true,
			"rule": map[string]interface{}{
				"id":       outID,
				"country":  country,
				"state":    state,
				"tax_name": taxName,
				"tax_rate": taxRate,
				"status":   outStatus,
			},
			"message": fmt.Sprintf("Tax rule %s (%s) saved.", taxName, country),
		})
		return
	}

	writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
}

func handlePlatformTaxRuleToggleGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPut {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	rel := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/tax/rules/"), "/")
	if !strings.HasSuffix(rel, "/toggle") {
		writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Endpoint not found.")
		return
	}
	id := strings.TrimSpace(strings.TrimSuffix(rel, "/toggle"))
	var country, taxName, status string
	err := db.QueryRowContext(ctx, `SELECT country, tax_name, status FROM platform_tax_rules WHERE id = $1 LIMIT 1`, id).Scan(&country, &taxName, &status)
	if err == sql.ErrNoRows {
		writeAPIError(w, http.StatusNotFound, "TAX_RULE_NOT_FOUND", "Tax rule not found.")
		return
	}
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query tax rule.")
		return
	}
	nextStatus := "active"
	if strings.EqualFold(status, "active") {
		nextStatus = "disabled"
	}
	nowIso := time.Now().UTC().Format(time.RFC3339)
	_, _ = db.ExecContext(ctx, `UPDATE platform_tax_rules SET status = $1, updated_at = $2 WHERE id = $3`, nextStatus, nowIso, id)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":      true,
		"rule":    map[string]interface{}{"id": id, "country": country, "tax_name": taxName, "status": nextStatus},
		"message": fmt.Sprintf("%s (%s) is now %s.", taxName, country, nextStatus),
	})
}

func handlePlatformTaxCalculateGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		Amount  float64 `json:"amount"`
		Country string  `json:"country"`
		State   string  `json:"state"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	if math.IsNaN(body.Amount) || body.Amount < 0 {
		writeAPIError(w, http.StatusBadRequest, "INVALID_AMOUNT", "Valid non-negative amount required.")
		return
	}
	taxInfo := resolveRegionalTaxRuleGo(ctx, db, body.Country, body.State)
	taxAmount := math.Round(body.Amount*(taxInfo.TaxRate/100)*100) / 100
	total := math.Round((body.Amount+taxAmount)*100) / 100
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":        true,
		"country":   taxInfo.Country,
		"state":     taxInfo.State,
		"taxName":   taxInfo.TaxName,
		"taxRate":   taxInfo.TaxRate,
		"taxAmount": taxAmount,
		"total":     total,
	})
}
