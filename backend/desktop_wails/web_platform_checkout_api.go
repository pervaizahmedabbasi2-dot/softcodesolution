package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

var suitePricingPKRGo = map[string]float64{
	"accounting_tax":           13000,
	"agriculture_farming":      9500,
	"auto_workshop":            12500,
	"clinic_healthcare":        14000,
	"hospital_management":      24000,
	"dental_clinic":            11000,
	"pharmacy_medical":         15000,
	"school_college":           12000,
	"coaching_academy":         8000,
	"ecommerce_fulfillment":    16000,
	"retail_store":             10000,
	"supermarket_grocery":      15500,
	"wholesale_distribution":   17000,
	"restaurant_cafe":          13500,
	"pizza_fastfood":           12500,
	"hotel_hospitality":        19000,
	"travel_tourism":           18000,
	"beauty_salon":             9000,
	"gym_fitness":              8500,
	"real_estate_agency":       16500,
	"construction_contractor":  21000,
	"manufacturing_plant":      26000,
	"logistics_courier":        19500,
	"event_management":         14500,
	"hr_payroll":               11500,
	"law_firm":                 17500,
	"ngo_nonprofit":            7500,
	"home_maintenance":         10500,
	"cleaning_janitorial":      9000,
	"digital_marketing_agency": 18500,
}

var titleToSuiteSlugGo = map[string]string{
	"accounting & tax services":    "accounting_tax",
	"agriculture & farming":        "agriculture_farming",
	"auto workshop & garage":       "auto_workshop",
	"clinic / healthcare center":   "clinic_healthcare",
	"hospital management":          "hospital_management",
	"dental clinic":                "dental_clinic",
	"pharmacy & medical store":     "pharmacy_medical",
	"school / college management":  "school_college",
	"coaching & training center":   "coaching_academy",
	"ecommerce / online store":     "ecommerce_fulfillment",
	"retail shop & point of sale":  "retail_store",
	"super mart & grocery":         "supermarket_grocery",
	"wholesale & distribution":     "wholesale_distribution",
	"restaurant & fine dine":       "restaurant_cafe",
	"pizza & fast food pos":        "pizza_fastfood",
	"hotel & hospitality":          "hotel_hospitality",
	"travel & tourism agency":      "travel_tourism",
	"beauty salon & spa":           "beauty_salon",
	"gym & fitness center":         "gym_fitness",
	"property & real estate":       "real_estate_agency",
	"construction business":        "construction_contractor",
	"manufacturing & factory":      "manufacturing_plant",
	"logistics & transport":        "logistics_courier",
	"event management":             "event_management",
	"hr & payroll services":        "hr_payroll",
	"legal firm / law office":      "law_firm",
	"ngo / nonprofit organization": "ngo_nonprofit",
	"home & maintenance services":  "home_maintenance",
	"cleaning services":            "cleaning_janitorial",
	"media & marketing agency":     "digital_marketing_agency",
}

var checkoutEmailRegexGo = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)
var safeHostRegexGo = regexp.MustCompile(`^[a-zA-Z0-9.\-:\[\]]+$`)

type platformPricingGo struct {
	Slug          string
	PlanID        string
	BillingCycle  string
	Currency      string
	MonthlyPKR    float64
	AmountNumeric float64
	AmountDisplay string
}

type platformGatewayEntryGo struct {
	ID                      string   `json:"id"`
	Name                    string   `json:"name"`
	Type                    string   `json:"type"`
	Currency                string   `json:"currency"`
	Enabled                 bool     `json:"enabled"`
	TestMode                bool     `json:"testMode"`
	PublishableKey          string   `json:"publishableKey,omitempty"`
	MerchantID              string   `json:"merchantId,omitempty"`
	Configured              bool     `json:"configured"`
	SecretKeyConfigured     bool     `json:"secretKeyConfigured"`
	WebhookSecretConfigured bool     `json:"webhookSecretConfigured"`
	BankName                string   `json:"bankName,omitempty"`
	AccountTitle            string   `json:"accountTitle,omitempty"`
	IBAN                    string   `json:"iban,omitempty"`
	AccountNumber           string   `json:"accountNumber,omitempty"`
	SwiftCode               string   `json:"swiftCode,omitempty"`
	FeePercent              float64  `json:"feePercent"`
	FeeFixed                float64  `json:"feeFixed"`
	AcceptedMethods         []string `json:"acceptedMethods"`
	Description             string   `json:"description"`
}

type platformTxGo struct {
	ID                   string  `json:"id"`
	InvoiceNumber        string  `json:"invoiceNumber"`
	TenantID             string  `json:"tenantId"`
	BusinessType         string  `json:"businessType"`
	PlanID               string  `json:"planId,omitempty"`
	CustomerName         string  `json:"customerName"`
	CustomerEmail        string  `json:"customerEmail"`
	CustomerPhone        string  `json:"customerPhone"`
	SoftwareTitle        string  `json:"softwareTitle"`
	BillingCycle         string  `json:"billingCycle"`
	Currency             string  `json:"currency"`
	Amount               string  `json:"amount"`
	AmountNumeric        float64 `json:"amountNumeric"`
	GatewayID            string  `json:"gatewayId"`
	PaymentMethod        string  `json:"paymentMethod"`
	Status               string  `json:"status"`
	SlipReference        string  `json:"slipReference"`
	GatewaySessionID     string  `json:"gatewaySessionId"`
	GatewayPaymentIntent string  `json:"gatewayPaymentIntent"`
	PaidAt               string  `json:"paidAt,omitempty"`
	CreatedAt            string  `json:"createdAt"`
}

var schoolPlanFallbackPKRGo = map[string]struct{ monthly, yearly float64 }{
	"starter":    {monthly: 4500, yearly: 43200},
	"pro":        {monthly: 9500, yearly: 91200},
	"enterprise": {monthly: 16500, yearly: 158400},
}

func resolveSuitePricingGo(businessType, softwareTitle, billingCycle string) platformPricingGo {
	cycle := "monthly"
	if strings.EqualFold(strings.TrimSpace(billingCycle), "yearly") {
		cycle = "yearly"
	}
	normSlug := strings.ToLower(strings.TrimSpace(businessType))
	normTitle := strings.ToLower(strings.TrimSpace(softwareTitle))
	slug := ""
	if _, ok := suitePricingPKRGo[normSlug]; ok {
		slug = normSlug
	} else if mapped, ok := titleToSuiteSlugGo[normTitle]; ok {
		slug = mapped
	} else {
		slug = "retail_store"
	}
	monthly := suitePricingPKRGo[slug]
	if monthly <= 0 {
		monthly = 12000
	}
	total := monthly
	if cycle == "yearly" {
		total = math.Round(monthly * 12 * 0.8)
	}
	return platformPricingGo{
		Slug:          slug,
		PlanID:        "pro",
		BillingCycle:  cycle,
		Currency:      "PKR",
		MonthlyPKR:    monthly,
		AmountNumeric: total,
		AmountDisplay: fmt.Sprintf("RS %d", int64(total)),
	}
}

func resolveSuitePricingWithPlanGo(ctx context.Context, db *sql.DB, businessType, softwareTitle, rawPlanID, billingCycle string) platformPricingGo {
	base := resolveSuitePricingGo(businessType, softwareTitle, billingCycle)
	cleanPlan := strings.ToLower(strings.TrimSpace(rawPlanID))
	if cleanPlan != "starter" && cleanPlan != "pro" && cleanPlan != "enterprise" {
		return base
	}
	base.PlanID = cleanPlan

	if db != nil {
		pg := isPostgresDriverConfigured()
		var mPrice, yPrice sql.NullFloat64
		if db.QueryRowContext(ctx, rebindHybridSQL(`
			SELECT monthly_price, yearly_price
			FROM business_plan_matrix
			WHERE business_type = ? AND plan_id = ? AND status = 'active'
			LIMIT 1
		`, pg), base.Slug, cleanPlan).Scan(&mPrice, &yPrice) == nil {
			total := mPrice.Float64
			if base.BillingCycle == "yearly" && yPrice.Float64 > 0 {
				total = yPrice.Float64
			} else if base.BillingCycle == "yearly" && mPrice.Float64 > 0 {
				total = math.Round(mPrice.Float64 * 12 * 0.8)
			}
			if total > 0 {
				base.MonthlyPKR = mPrice.Float64
				base.AmountNumeric = total
				base.AmountDisplay = fmt.Sprintf("RS %d", int64(math.Round(total)))
				return base
			}
		}
	}

	if base.Slug == "school_college" {
		if tier, ok := schoolPlanFallbackPKRGo[cleanPlan]; ok {
			total := tier.monthly
			if base.BillingCycle == "yearly" {
				total = tier.yearly
			}
			base.MonthlyPKR = tier.monthly
			base.AmountNumeric = total
			base.AmountDisplay = fmt.Sprintf("RS %d", int64(total))
			return base
		}
	}
	return base
}

func ensurePlatformBillingSchemaGo(ctx context.Context, db *sql.DB) error {
	if db == nil {
		return nil
	}
	var stmts []string
	var alterStmts []string
	if isPostgresDriverConfigured() {
		stmts = []string{
			`CREATE TABLE IF NOT EXISTS platform_invoices (
				id VARCHAR(128) PRIMARY KEY,
				invoice_no VARCHAR(128) UNIQUE NOT NULL,
				tenant_id VARCHAR(128),
				transaction_id VARCHAR(128),
				client_name TEXT NOT NULL,
				customer_email TEXT,
				amount TEXT NOT NULL,
				currency VARCHAR(16) DEFAULT 'PKR',
				subtotal DOUBLE PRECISION DEFAULT 0,
				discount_amount DOUBLE PRECISION DEFAULT 0,
				coupon_code VARCHAR(64),
				tax_name VARCHAR(64) DEFAULT 'Tax',
				tax_rate DOUBLE PRECISION DEFAULT 0,
				tax_amount DOUBLE PRECISION DEFAULT 0,
				total_numeric DOUBLE PRECISION DEFAULT 0,
				status VARCHAR(64) DEFAULT 'PENDING',
				plan_name TEXT,
				billing_cycle VARCHAR(32) DEFAULT 'monthly',
				payment_method TEXT,
				issued_date TEXT,
				due_date TEXT,
				paid_at TEXT,
				line_items_json TEXT,
				notes TEXT,
				created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
				updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_payment_gateways (
				id VARCHAR(64) PRIMARY KEY,
				name TEXT NOT NULL,
				gateway_type VARCHAR(64) NOT NULL,
				currency VARCHAR(64) NOT NULL,
				enabled INTEGER DEFAULT 1,
				test_mode INTEGER DEFAULT 1,
				config_json TEXT,
				updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_transactions (
				id VARCHAR(128) PRIMARY KEY,
				invoice_number VARCHAR(128) UNIQUE NOT NULL,
				tenant_id VARCHAR(128),
				business_type VARCHAR(128),
				customer_name TEXT NOT NULL,
				customer_email TEXT,
				customer_phone TEXT,
				software_title TEXT NOT NULL,
				billing_cycle VARCHAR(32) DEFAULT 'monthly',
				currency VARCHAR(16) DEFAULT 'PKR',
				amount TEXT NOT NULL,
				amount_numeric DOUBLE PRECISION DEFAULT 0,
				gateway_id VARCHAR(64) NOT NULL,
				payment_method TEXT NOT NULL,
				status VARCHAR(64) DEFAULT 'PENDING_PAYMENT',
				slip_reference TEXT,
				rejection_reason TEXT,
				gateway_session_id TEXT,
				gateway_payment_intent TEXT,
				paid_at TEXT,
				metadata_json TEXT,
				created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
				updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_subscriptions (
				tenant_id VARCHAR(128) PRIMARY KEY,
				plan_id VARCHAR(128) DEFAULT 'enterprise',
				status VARCHAR(64) DEFAULT 'pending_payment',
				billing_cycle VARCHAR(32) DEFAULT 'yearly',
				amount DOUBLE PRECISION DEFAULT 0,
				updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_webhook_events (
				event_id VARCHAR(255) PRIMARY KEY,
				provider VARCHAR(64) NOT NULL,
				txn_id VARCHAR(128),
				status VARCHAR(64) NOT NULL,
				payload_hash TEXT,
				processed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_wallets (
				tenant_id VARCHAR(128) PRIMARY KEY,
				balance DOUBLE PRECISION DEFAULT 0,
				currency VARCHAR(16) DEFAULT 'PKR',
				updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_wallet_transactions (
				id VARCHAR(128) PRIMARY KEY,
				tenant_id VARCHAR(128) NOT NULL,
				txn_type VARCHAR(32) NOT NULL,
				amount DOUBLE PRECISION NOT NULL,
				balance_after DOUBLE PRECISION NOT NULL,
				currency VARCHAR(16) DEFAULT 'PKR',
				reference TEXT,
				created_by TEXT,
				created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_coupons (
				id VARCHAR(128) PRIMARY KEY,
				code VARCHAR(64) UNIQUE NOT NULL,
				type VARCHAR(32) NOT NULL DEFAULT 'percentage',
				value DOUBLE PRECISION NOT NULL,
				currency VARCHAR(16) DEFAULT 'PKR',
				max_uses INTEGER DEFAULT 0,
				current_uses INTEGER DEFAULT 0,
				min_amount DOUBLE PRECISION DEFAULT 0,
				applicable_plans TEXT,
				valid_from TEXT,
				valid_until TEXT,
				status VARCHAR(32) DEFAULT 'active',
				created_by TEXT,
				created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
				updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_coupon_redemptions (
				id VARCHAR(128) PRIMARY KEY,
				coupon_id VARCHAR(128) NOT NULL,
				coupon_code VARCHAR(64) NOT NULL,
				tenant_id VARCHAR(128),
				invoice_number VARCHAR(128),
				discount_amount DOUBLE PRECISION DEFAULT 0,
				redeemed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_tax_rules (
				id VARCHAR(128) PRIMARY KEY,
				country VARCHAR(128) NOT NULL,
				state VARCHAR(128) DEFAULT 'All',
				tax_name VARCHAR(128) NOT NULL,
				tax_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
				status VARCHAR(32) DEFAULT 'active',
				created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
				updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
				UNIQUE(country, state, tax_name)
			);`,
			`CREATE TABLE IF NOT EXISTS platform_notification_logs (
				id VARCHAR(128) PRIMARY KEY,
				tenant_id VARCHAR(128),
				batch_id VARCHAR(128),
				channel VARCHAR(32) NOT NULL,
				target VARCHAR(64) NOT NULL,
				recipient TEXT NOT NULL,
				recipient_name TEXT,
				subject TEXT,
				message TEXT NOT NULL,
				status VARCHAR(32) DEFAULT 'PENDING',
				provider VARCHAR(64),
				provider_message_id VARCHAR(255),
				error_message TEXT,
				category VARCHAR(64),
				created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
			);`,
		}
		alterStmts = []string{
			`ALTER TABLE platform_transactions ADD COLUMN IF NOT EXISTS rejection_reason TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(128)`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(128)`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS customer_email TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS subtotal DOUBLE PRECISION DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS discount_amount DOUBLE PRECISION DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(64)`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS tax_name VARCHAR(64) DEFAULT 'Tax'`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS tax_rate DOUBLE PRECISION DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS tax_amount DOUBLE PRECISION DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS total_numeric DOUBLE PRECISION DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(32) DEFAULT 'monthly'`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS payment_method TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS paid_at TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS line_items_json TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS notes TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP`,
			`ALTER TABLE platform_notification_logs ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(128)`,
			`ALTER TABLE platform_notification_logs ADD COLUMN IF NOT EXISTS provider VARCHAR(64)`,
			`ALTER TABLE platform_notification_logs ADD COLUMN IF NOT EXISTS provider_message_id VARCHAR(255)`,
			`ALTER TABLE platform_notification_logs ADD COLUMN IF NOT EXISTS error_message TEXT`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_tx_invoice ON platform_transactions(invoice_number)`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_tx_session ON platform_transactions(gateway_session_id)`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_tx_tenant ON platform_transactions(tenant_id)`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_invoices_tenant ON platform_invoices(tenant_id)`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_invoices_status ON platform_invoices(status)`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_wallet_tx_tenant ON platform_wallet_transactions(tenant_id, created_at DESC)`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_coupon_redemptions_code ON platform_coupon_redemptions(coupon_code, tenant_id)`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_notif_tenant ON platform_notification_logs(tenant_id, created_at DESC)`,
			`CREATE INDEX IF NOT EXISTS idx_pg_platform_notif_msg ON platform_notification_logs(provider_message_id)`,
		}
	} else {
		stmts = []string{
			`CREATE TABLE IF NOT EXISTS platform_invoices (
				id TEXT PRIMARY KEY,
				invoice_no TEXT UNIQUE NOT NULL,
				tenant_id TEXT,
				transaction_id TEXT,
				client_name TEXT NOT NULL,
				customer_email TEXT,
				amount TEXT NOT NULL,
				currency TEXT DEFAULT 'PKR',
				subtotal REAL DEFAULT 0,
				discount_amount REAL DEFAULT 0,
				coupon_code TEXT,
				tax_name TEXT DEFAULT 'Tax',
				tax_rate REAL DEFAULT 0,
				tax_amount REAL DEFAULT 0,
				total_numeric REAL DEFAULT 0,
				status TEXT DEFAULT 'PENDING',
				plan_name TEXT,
				billing_cycle TEXT DEFAULT 'monthly',
				payment_method TEXT,
				issued_date TEXT,
				due_date TEXT,
				paid_at TEXT,
				line_items_json TEXT,
				notes TEXT,
				created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
				updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_payment_gateways (
				id TEXT PRIMARY KEY,
				name TEXT NOT NULL,
				gateway_type TEXT NOT NULL,
				currency TEXT NOT NULL,
				enabled INTEGER DEFAULT 1,
				test_mode INTEGER DEFAULT 1,
				config_json TEXT,
				updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_transactions (
				id TEXT PRIMARY KEY,
				invoice_number TEXT UNIQUE NOT NULL,
				tenant_id TEXT,
				business_type TEXT,
				customer_name TEXT NOT NULL,
				customer_email TEXT,
				customer_phone TEXT,
				software_title TEXT NOT NULL,
				billing_cycle TEXT DEFAULT 'monthly',
				currency TEXT DEFAULT 'PKR',
				amount TEXT NOT NULL,
				amount_numeric REAL DEFAULT 0,
				gateway_id TEXT NOT NULL,
				payment_method TEXT NOT NULL,
				status TEXT DEFAULT 'PENDING_PAYMENT',
				slip_reference TEXT,
				rejection_reason TEXT,
				gateway_session_id TEXT,
				gateway_payment_intent TEXT,
				paid_at TEXT,
				metadata_json TEXT,
				created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
				updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_subscriptions (
				tenant_id TEXT PRIMARY KEY,
				plan_id TEXT DEFAULT 'enterprise',
				status TEXT DEFAULT 'pending_payment',
				billing_cycle TEXT DEFAULT 'yearly',
				amount REAL DEFAULT 0,
				updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_webhook_events (
				event_id TEXT PRIMARY KEY,
				provider TEXT NOT NULL,
				txn_id TEXT,
				status TEXT NOT NULL,
				payload_hash TEXT,
				processed_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_wallets (
				tenant_id TEXT PRIMARY KEY,
				balance REAL DEFAULT 0,
				currency TEXT DEFAULT 'PKR',
				updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_wallet_transactions (
				id TEXT PRIMARY KEY,
				tenant_id TEXT NOT NULL,
				txn_type TEXT NOT NULL,
				amount REAL NOT NULL,
				balance_after REAL NOT NULL,
				currency TEXT DEFAULT 'PKR',
				reference TEXT,
				created_by TEXT,
				created_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_coupons (
				id TEXT PRIMARY KEY,
				code TEXT UNIQUE NOT NULL,
				type TEXT NOT NULL DEFAULT 'percentage',
				value REAL NOT NULL,
				currency TEXT DEFAULT 'PKR',
				max_uses INTEGER DEFAULT 0,
				current_uses INTEGER DEFAULT 0,
				min_amount REAL DEFAULT 0,
				applicable_plans TEXT,
				valid_from TEXT,
				valid_until TEXT,
				status TEXT DEFAULT 'active',
				created_by TEXT,
				created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
				updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_coupon_redemptions (
				id TEXT PRIMARY KEY,
				coupon_id TEXT NOT NULL,
				coupon_code TEXT NOT NULL,
				tenant_id TEXT,
				invoice_number TEXT,
				discount_amount REAL DEFAULT 0,
				redeemed_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
			`CREATE TABLE IF NOT EXISTS platform_tax_rules (
				id TEXT PRIMARY KEY,
				country TEXT NOT NULL,
				state TEXT DEFAULT 'All',
				tax_name TEXT NOT NULL,
				tax_rate REAL NOT NULL DEFAULT 0,
				status TEXT DEFAULT 'active',
				created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
				updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
				UNIQUE(country, state, tax_name)
			);`,
			`CREATE TABLE IF NOT EXISTS platform_notification_logs (
				id TEXT PRIMARY KEY,
				tenant_id TEXT,
				batch_id TEXT,
				channel TEXT NOT NULL,
				target TEXT NOT NULL,
				recipient TEXT NOT NULL,
				recipient_name TEXT,
				subject TEXT,
				message TEXT NOT NULL,
				status TEXT DEFAULT 'PENDING',
				provider TEXT,
				provider_message_id TEXT,
				error_message TEXT,
				category TEXT,
				created_at DATETIME DEFAULT CURRENT_TIMESTAMP
			);`,
		}
		alterStmts = []string{
			`ALTER TABLE platform_transactions ADD COLUMN rejection_reason TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN tenant_id TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN transaction_id TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN customer_email TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN subtotal REAL DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN discount_amount REAL DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN coupon_code TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN tax_name TEXT DEFAULT 'Tax'`,
			`ALTER TABLE platform_invoices ADD COLUMN tax_rate REAL DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN tax_amount REAL DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN total_numeric REAL DEFAULT 0`,
			`ALTER TABLE platform_invoices ADD COLUMN billing_cycle TEXT DEFAULT 'monthly'`,
			`ALTER TABLE platform_invoices ADD COLUMN payment_method TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN paid_at TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN line_items_json TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN notes TEXT`,
			`ALTER TABLE platform_invoices ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP`,
			`ALTER TABLE platform_notification_logs ADD COLUMN tenant_id TEXT`,
			`ALTER TABLE platform_notification_logs ADD COLUMN provider TEXT`,
			`ALTER TABLE platform_notification_logs ADD COLUMN provider_message_id TEXT`,
			`ALTER TABLE platform_notification_logs ADD COLUMN error_message TEXT`,
			`CREATE INDEX IF NOT EXISTS idx_platform_tx_invoice ON platform_transactions(invoice_number)`,
			`CREATE INDEX IF NOT EXISTS idx_platform_tx_session ON platform_transactions(gateway_session_id)`,
			`CREATE INDEX IF NOT EXISTS idx_platform_tx_tenant ON platform_transactions(tenant_id)`,
			`CREATE INDEX IF NOT EXISTS idx_platform_invoices_tenant ON platform_invoices(tenant_id)`,
			`CREATE INDEX IF NOT EXISTS idx_platform_invoices_status ON platform_invoices(status)`,
			`CREATE INDEX IF NOT EXISTS idx_platform_wallet_tx_tenant ON platform_wallet_transactions(tenant_id, created_at DESC)`,
			`CREATE INDEX IF NOT EXISTS idx_platform_coupon_redemptions_code ON platform_coupon_redemptions(coupon_code, tenant_id)`,
			`CREATE INDEX IF NOT EXISTS idx_platform_notif_tenant ON platform_notification_logs(tenant_id, created_at DESC)`,
			`CREATE INDEX IF NOT EXISTS idx_platform_notif_msg ON platform_notification_logs(provider_message_id)`,
		}
	}
	for _, stmt := range stmts {
		if _, err := db.ExecContext(ctx, stmt); err != nil {
			return err
		}
	}
	for _, stmt := range alterStmts {
		_, _ = db.ExecContext(ctx, stmt)
	}

	nowIso := time.Now().UTC().Format(time.RFC3339)
	var couponCnt int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_coupons`).Scan(&couponCnt); err == nil && couponCnt == 0 {
		_, _ = db.ExecContext(ctx, `
			INSERT INTO platform_coupons (id, code, type, value, currency, max_uses, current_uses, min_amount, valid_from, valid_until, status, created_by, created_at, updated_at)
			VALUES ('cpn-seed-enterprise', 'ENTERPRISE2026', 'percentage', 20, 'PKR', 500, 0, 5000, $1, '2027-12-31T23:59:59Z', 'active', 'system', $2, $3)
			ON CONFLICT (code) DO NOTHING
		`, nowIso, nowIso, nowIso)
	}

	var taxCnt int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_tax_rules`).Scan(&taxCnt); err == nil && taxCnt == 0 {
		taxSeeds := []struct {
			id, country, state, name string
			rate                     float64
		}{
			{"tax-pk-pra", "Pakistan", "Punjab", "PRA Sales Tax (Services)", 16},
			{"tax-pk-srb", "Pakistan", "Sindh", "SRB Sales Tax", 13},
			{"tax-pk-all", "Pakistan", "All", "Withholding GST", 0},
			{"tax-ae-vat", "United Arab Emirates", "All", "UAE VAT", 5},
			{"tax-gb-vat", "United Kingdom", "All", "UK VAT", 20},
		}
		for _, ts := range taxSeeds {
			_, _ = db.ExecContext(ctx, `
				INSERT INTO platform_tax_rules (id, country, state, tax_name, tax_rate, status, created_at, updated_at)
				VALUES ($1, $2, $3, $4, $5, 'active', $6, $7)
				ON CONFLICT (id) DO NOTHING
			`, ts.id, ts.country, ts.state, ts.name, ts.rate, nowIso, nowIso)
		}
	}
	return nil
}

func requirePlatformSuperadminGo(ctx context.Context, w http.ResponseWriter, r *http.Request) (*sql.DB, authUser, bool) {
	if extractDemoTokenGo(r) != "" {
		writeAPIError(w, http.StatusForbidden, "DEMO_ACTION_BLOCKED", "SuperAdmin governance routes are disabled in Live Demo.")
		return nil, authUser{}, false
	}
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database connection failed")
		return nil, authUser{}, false
	}
	if err := ensureAuthSchemaAndSeed(ctx, db); err != nil {
		_ = db.Close()
		writeAPIError(w, http.StatusInternalServerError, "AUTH_SCHEMA_FAILED", "Authentication subsystem unavailable.")
		return nil, authUser{}, false
	}
	user, err := userFromRequestSession(ctx, db, r)
	if err != nil {
		_ = db.Close()
		writeAPIError(w, http.StatusUnauthorized, "SESSION_REQUIRED", "Valid authenticated session is required.")
		return nil, authUser{}, false
	}
	if !strings.EqualFold(strings.TrimSpace(user.Role), "super_admin") {
		_ = db.Close()
		writeAPIError(w, http.StatusForbidden, "FORBIDDEN", "Superadmin only")
		return nil, authUser{}, false
	}
	return db, user, true
}

type gatewayOverrideGo struct {
	Name     string
	Enabled  bool
	TestMode bool
	Config   map[string]interface{}
}

func loadGatewayDBOverridesGo(ctx context.Context, db *sql.DB) map[string]gatewayOverrideGo {
	out := make(map[string]gatewayOverrideGo)
	if db == nil {
		return out
	}
	rows, err := db.QueryContext(ctx, `SELECT id, name, enabled, test_mode, config_json FROM platform_payment_gateways`)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var id, name string
		var enabledInt, testModeInt int
		var configJSON sql.NullString
		if err := rows.Scan(&id, &name, &enabledInt, &testModeInt, &configJSON); err != nil {
			continue
		}
		cfg := make(map[string]interface{})
		if configJSON.Valid && strings.TrimSpace(configJSON.String) != "" {
			_ = json.Unmarshal([]byte(configJSON.String), &cfg)
		}
		out[id] = gatewayOverrideGo{
			Name:     name,
			Enabled:  enabledInt != 0,
			TestMode: testModeInt != 0,
			Config:   cfg,
		}
	}
	return out
}

func mapStringFieldGo(m map[string]interface{}, key string) string {
	if m == nil {
		return ""
	}
	if v, ok := m[key].(string); ok {
		return strings.TrimSpace(v)
	}
	return ""
}

func mapFloatFieldGo(m map[string]interface{}, key string, fallback float64) float64 {
	if m == nil {
		return fallback
	}
	switch v := m[key].(type) {
	case float64:
		return v
	case int:
		return float64(v)
	case string:
		if parsed, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil {
			return parsed
		}
	}
	return fallback
}

func buildGatewayRegistryGo(ctx context.Context, db *sql.DB) []platformGatewayEntryGo {
	overrides := loadGatewayDBOverridesGo(ctx, db)

	stripeSecret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	stripePub := strings.TrimSpace(os.Getenv("STRIPE_PUBLISHABLE_KEY"))
	stripeWebhookSecret := strings.TrimSpace(os.Getenv("STRIPE_WEBHOOK_SECRET"))
	stripeOvr, hasStripeOvr := overrides["stripe"]

	jcMerchant := strings.TrimSpace(os.Getenv("JAZZCASH_MERCHANT_ID"))
	jcPassword := strings.TrimSpace(os.Getenv("JAZZCASH_PASSWORD"))
	jcSalt := strings.TrimSpace(os.Getenv("JAZZCASH_INTEGRITY_SALT"))
	jcOvr, hasJcOvr := overrides["jazzcash"]

	epStore := strings.TrimSpace(os.Getenv("EASYPAISA_STORE_ID"))
	epHash := strings.TrimSpace(os.Getenv("EASYPAISA_HASH_KEY"))
	epOvr, hasEpOvr := overrides["easypaisa"]

	bankOvr, hasBankOvr := overrides["bank_transfer"]

	stripeName := "Stripe Payments (Global Cards)"
	stripeCurrency := "PKR, USD, EUR, GBP"
	stripeEnabled := true
	stripeFeePct := 2.9
	stripeFeeFix := 0.3
	if hasStripeOvr {
		if stripeOvr.Name != "" {
			stripeName = stripeOvr.Name
		}
		if c := mapStringFieldGo(stripeOvr.Config, "currency"); c != "" {
			stripeCurrency = c
		}
		stripeEnabled = stripeOvr.Enabled
		stripeFeePct = mapFloatFieldGo(stripeOvr.Config, "feePercent", stripeFeePct)
		stripeFeeFix = mapFloatFieldGo(stripeOvr.Config, "feeFixed", stripeFeeFix)
		if stripePub == "" {
			stripePub = mapStringFieldGo(stripeOvr.Config, "publishableKey")
		}
	}
	stripeTestMode := true
	if stripeSecret != "" {
		stripeTestMode = strings.HasPrefix(stripeSecret, "sk_test_")
	} else if stripePub != "" {
		stripeTestMode = strings.HasPrefix(stripePub, "pk_test_")
	}

	jcName := "JazzCash Mobile Account"
	jcCurrency := "PKR"
	jcEnabled := true
	jcFeePct := 1.5
	jcFeeFix := 0.0
	if hasJcOvr {
		if jcOvr.Name != "" {
			jcName = jcOvr.Name
		}
		if c := mapStringFieldGo(jcOvr.Config, "currency"); c != "" {
			jcCurrency = c
		}
		jcEnabled = jcOvr.Enabled
		jcFeePct = mapFloatFieldGo(jcOvr.Config, "feePercent", jcFeePct)
		jcFeeFix = mapFloatFieldGo(jcOvr.Config, "feeFixed", jcFeeFix)
		if jcMerchant == "" {
			jcMerchant = mapStringFieldGo(jcOvr.Config, "merchantId")
		}
	}

	epName := "EasyPaisa Merchant Gateway"
	epCurrency := "PKR"
	epEnabled := true
	epFeePct := 1.5
	epFeeFix := 0.0
	if hasEpOvr {
		if epOvr.Name != "" {
			epName = epOvr.Name
		}
		if c := mapStringFieldGo(epOvr.Config, "currency"); c != "" {
			epCurrency = c
		}
		epEnabled = epOvr.Enabled
		epFeePct = mapFloatFieldGo(epOvr.Config, "feePercent", epFeePct)
		epFeeFix = mapFloatFieldGo(epOvr.Config, "feeFixed", epFeeFix)
		if epStore == "" {
			epStore = mapStringFieldGo(epOvr.Config, "merchantId")
		}
	}

	bankName := "Direct Bank Wire (Meezan / HBL / Raast)"
	bankCurrency := "PKR, USD"
	bankEnabled := true
	bankInstName := getenvDefault("SCS_BANK_NAME", "Meezan Bank Limited")
	bankTitle := getenvDefault("SCS_BANK_ACCOUNT_TITLE", "SoftCodeSolution Tech Pvt Ltd")
	bankIBAN := getenvDefault("SCS_BANK_IBAN", "PK42MEZN0001090123456789")
	bankAcc := getenvDefault("SCS_BANK_ACCOUNT_NUMBER", "01090123456789")
	bankSwift := getenvDefault("SCS_BANK_SWIFT", "MEZNPKKA")
	bankFeePct := 0.0
	if hasBankOvr {
		if bankOvr.Name != "" {
			bankName = bankOvr.Name
		}
		if c := mapStringFieldGo(bankOvr.Config, "currency"); c != "" {
			bankCurrency = c
		}
		bankEnabled = bankOvr.Enabled
		if v := mapStringFieldGo(bankOvr.Config, "bankName"); v != "" {
			bankInstName = v
		}
		if v := mapStringFieldGo(bankOvr.Config, "accountTitle"); v != "" {
			bankTitle = v
		}
		if v := mapStringFieldGo(bankOvr.Config, "iban"); v != "" {
			bankIBAN = v
		}
		if v := mapStringFieldGo(bankOvr.Config, "accountNumber"); v != "" {
			bankAcc = v
		}
		if v := mapStringFieldGo(bankOvr.Config, "swiftCode"); v != "" {
			bankSwift = v
		}
		bankFeePct = mapFloatFieldGo(bankOvr.Config, "feePercent", bankFeePct)
	}

	return []platformGatewayEntryGo{
		{
			ID:                      "stripe",
			Name:                    stripeName,
			Type:                    "CREDIT_CARD",
			Currency:                stripeCurrency,
			Enabled:                 stripeEnabled,
			TestMode:                stripeTestMode,
			PublishableKey:          stripePub,
			Configured:              stripeSecret != "",
			SecretKeyConfigured:     stripeSecret != "",
			WebhookSecretConfigured: stripeWebhookSecret != "",
			FeePercent:              stripeFeePct,
			FeeFixed:                stripeFeeFix,
			AcceptedMethods:         []string{"Visa", "MasterCard", "American Express", "Apple Pay", "Google Pay"},
			Description:             "Hosted Stripe Checkout processing with 3D Secure and cryptographic webhook settlement.",
		},
		{
			ID:                      "jazzcash",
			Name:                    jcName,
			Type:                    "MOBILE_WALLET",
			Currency:                jcCurrency,
			Enabled:                 jcEnabled,
			TestMode:                strings.Contains(os.Getenv("JAZZCASH_CHECKOUT_URL"), "sandbox"),
			MerchantID:              jcMerchant,
			Configured:              jcMerchant != "" && jcPassword != "" && jcSalt != "",
			SecretKeyConfigured:     jcMerchant != "" && jcPassword != "" && jcSalt != "",
			WebhookSecretConfigured: jcSalt != "",
			FeePercent:              jcFeePct,
			FeeFixed:                jcFeeFix,
			AcceptedMethods:         []string{"JazzCash Wallet", "Voucher Payment", "Debit Card"},
			Description:             "Hosted JazzCash payment gateway with HMAC-SHA256 signed request and IPN callback.",
		},
		{
			ID:                      "easypaisa",
			Name:                    epName,
			Type:                    "MOBILE_WALLET",
			Currency:                epCurrency,
			Enabled:                 epEnabled,
			TestMode:                strings.Contains(os.Getenv("EASYPAISA_CHECKOUT_URL"), "stg"),
			MerchantID:              epStore,
			Configured:              epStore != "" && epHash != "",
			SecretKeyConfigured:     epStore != "" && epHash != "",
			WebhookSecretConfigured: epHash != "",
			FeePercent:              epFeePct,
			FeeFixed:                epFeeFix,
			AcceptedMethods:         []string{"EasyPaisa Wallet", "QR Code Scan", "OTC Tokens"},
			Description:             "Hosted EasyPaisa merchant checkout with HMAC-SHA256 postback signature verification.",
		},
		{
			ID:                      "bank_transfer",
			Name:                    bankName,
			Type:                    "MANUAL_BANK",
			Currency:                bankCurrency,
			Enabled:                 bankEnabled,
			TestMode:                false,
			Configured:              true,
			SecretKeyConfigured:     true,
			WebhookSecretConfigured: true,
			BankName:                bankInstName,
			AccountTitle:            bankTitle,
			IBAN:                    bankIBAN,
			AccountNumber:           bankAcc,
			SwiftCode:               bankSwift,
			FeePercent:              bankFeePct,
			FeeFixed:                0,
			AcceptedMethods:         []string{"Online Banking", "ATM Transfer", "Raast Instant ID", "Cheque Deposit"},
			Description:             "Direct wire transfer. Client uploads deposit slip reference, queued for SuperAdmin approval.",
		},
	}
}

func resolvePublicAppBaseURLGo(r *http.Request) string {
	if configured := strings.TrimSpace(os.Getenv("SCS_PUBLIC_APP_URL")); configured != "" {
		if parsed, err := url.Parse(configured); err == nil && (parsed.Scheme == "https" || parsed.Scheme == "http") && parsed.Host != "" {
			return parsed.Scheme + "://" + parsed.Host
		}
	}
	forwardedProto := strings.ToLower(strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Proto"), ",")[0]))
	proto := "http"
	if forwardedProto == "https" || r.TLS != nil {
		proto = "https"
	}
	rawHost := strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Host"), ",")[0])
	if rawHost == "" {
		rawHost = strings.TrimSpace(strings.Split(r.Host, ",")[0])
	}
	if rawHost == "" || !safeHostRegexGo.MatchString(rawHost) {
		rawHost = "127.0.0.1:3000"
	}
	return proto + "://" + rawHost
}

func computeJazzCashSecureHashGo(fields map[string]string, integritySalt string) string {
	var keys []string
	for k, v := range fields {
		if k == "pp_SecureHash" {
			continue
		}
		if (strings.HasPrefix(k, "pp_") || strings.HasPrefix(k, "ppmpf_")) && strings.TrimSpace(v) != "" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, strings.TrimSpace(fields[k]))
	}
	payload := integritySalt + "&" + strings.Join(parts, "&")
	mac := hmac.New(sha256.New, []byte(integritySalt))
	_, _ = mac.Write([]byte(payload))
	return strings.ToUpper(hex.EncodeToString(mac.Sum(nil)))
}

func computeEasyPaisaHashGo(fields map[string]string, hashKey string) string {
	var keys []string
	for k, v := range fields {
		if k == "merchantHashedReq" || k == "secureHash" || k == "hash" {
			continue
		}
		if strings.TrimSpace(v) != "" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, k+"="+strings.TrimSpace(fields[k]))
	}
	canonical := strings.Join(parts, "&")
	mac := hmac.New(sha256.New, []byte(hashKey))
	_, _ = mac.Write([]byte(canonical))
	return strings.ToUpper(hex.EncodeToString(mac.Sum(nil)))
}

func timingSafeHexEqualGo(a, b string) bool {
	na := strings.ToLower(strings.TrimSpace(a))
	nb := strings.ToLower(strings.TrimSpace(b))
	if na == "" || nb == "" || len(na) != len(nb) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(na), []byte(nb)) == 1
}

func verifyStripeWebhookSignatureGo(rawPayload, sigHeader, webhookSecret string, toleranceSec int64) (bool, string) {
	if sigHeader == "" || webhookSecret == "" || rawPayload == "" {
		return false, "MISSING_SIGNATURE_OR_SECRET"
	}
	var timestamp string
	var v1Sigs []string
	for _, part := range strings.Split(sigHeader, ",") {
		part = strings.TrimSpace(part)
		idx := strings.IndexByte(part, '=')
		if idx == -1 {
			continue
		}
		k := strings.TrimSpace(part[:idx])
		v := strings.TrimSpace(part[idx+1:])
		if k == "t" {
			timestamp = v
		} else if k == "v1" && v != "" {
			v1Sigs = append(v1Sigs, v)
		}
	}
	tsNum, err := strconv.ParseInt(timestamp, 10, 64)
	if timestamp == "" || err != nil || len(v1Sigs) == 0 {
		return false, "MALFORMED_SIGNATURE_HEADER"
	}
	nowSec := time.Now().Unix()
	diff := nowSec - tsNum
	if diff < 0 {
		diff = -diff
	}
	if toleranceSec > 0 && diff > toleranceSec {
		return false, "SIGNATURE_TIMESTAMP_EXPIRED"
	}
	signedPayload := timestamp + "." + rawPayload
	mac := hmac.New(sha256.New, []byte(webhookSecret))
	_, _ = mac.Write([]byte(signedPayload))
	expected := hex.EncodeToString(mac.Sum(nil))
	for _, sig := range v1Sigs {
		if timingSafeHexEqualGo(sig, expected) {
			return true, ""
		}
	}
	return false, "SIGNATURE_MISMATCH"
}

func findPlatformTransactionGo(ctx context.Context, db *sql.DB, txID, invoiceNumber, sessionID string) (*platformTxGo, error) {
	if db == nil {
		return nil, sql.ErrNoRows
	}
	const rootTid = "tenant-root-platform"
	cols := `id, invoice_number, tenant_id, business_type, customer_name, customer_email, customer_phone,
		software_title, billing_cycle, currency, amount, amount_numeric, gateway_id, payment_method,
		status, slip_reference, gateway_session_id, gateway_payment_intent, paid_at, metadata_json, created_at`

	var row *sql.Row
	switch {
	case strings.TrimSpace(txID) != "":
		row = db.QueryRowContext(ctx, "SELECT "+cols+" FROM platform_transactions WHERE id = $1 LIMIT 1", strings.TrimSpace(txID))
	case strings.TrimSpace(invoiceNumber) != "":
		row = db.QueryRowContext(ctx, "SELECT "+cols+" FROM platform_transactions WHERE invoice_number = $1 LIMIT 1", strings.TrimSpace(invoiceNumber))
	case strings.TrimSpace(sessionID) != "":
		row = db.QueryRowContext(ctx, "SELECT "+cols+" FROM platform_transactions WHERE gateway_session_id = $1 LIMIT 1", strings.TrimSpace(sessionID))
	default:
		return nil, sql.ErrNoRows
	}

	var tx platformTxGo
	var tID, bType, cName, cEmail, cPhone, slip, gSess, gPI, paidAt, metaJSON, createdAt sql.NullString
	if err := row.Scan(
		&tx.ID, &tx.InvoiceNumber, &tID, &bType, &cName, &cEmail, &cPhone,
		&tx.SoftwareTitle, &tx.BillingCycle, &tx.Currency, &tx.Amount, &tx.AmountNumeric,
		&tx.GatewayID, &tx.PaymentMethod, &tx.Status, &slip, &gSess, &gPI, &paidAt, &metaJSON, &createdAt,
	); err != nil {
		return nil, err
	}
	tx.TenantID = tID.String
	tx.BusinessType = bType.String
	tx.CustomerName = vaultDecryptField(db, rootTid, cName.String)
	tx.CustomerEmail = vaultDecryptField(db, rootTid, cEmail.String)
	tx.CustomerPhone = vaultDecryptField(db, rootTid, cPhone.String)
	tx.SlipReference = vaultDecryptField(db, rootTid, slip.String)
	tx.GatewaySessionID = gSess.String
	tx.GatewayPaymentIntent = gPI.String
	tx.PaidAt = paidAt.String
	tx.CreatedAt = createdAt.String
	if metaJSON.Valid && strings.TrimSpace(metaJSON.String) != "" {
		var metaMap map[string]interface{}
		if json.Unmarshal([]byte(metaJSON.String), &metaMap) == nil {
			if p, ok := metaMap["planId"].(string); ok && strings.TrimSpace(p) != "" {
				tx.PlanID = strings.ToLower(strings.TrimSpace(p))
			}
		}
	}
	return &tx, nil
}

func settlePlatformTransactionGo(ctx context.Context, db *sql.DB, txID, invoiceNumber, sessionID, paymentIntent, provider, webhookEventID, payloadHash string) (found bool, alreadyPaid bool, duplicateEvent bool, updated *platformTxGo, err error) {
	txRecord, err := findPlatformTransactionGo(ctx, db, txID, invoiceNumber, sessionID)
	if err == sql.ErrNoRows {
		return false, false, false, nil, nil
	}
	if err != nil {
		return false, false, false, nil, err
	}

	if webhookEventID != "" {
		var existingEvent string
		err := db.QueryRowContext(ctx, `SELECT event_id FROM platform_webhook_events WHERE event_id = $1 LIMIT 1`, webhookEventID).Scan(&existingEvent)
		if err == nil && existingEvent != "" {
			return true, txRecord.Status == "PAID", true, txRecord, nil
		}
	}

	nowIso := time.Now().UTC().Format(time.RFC3339)
	dbTx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return true, false, false, nil, err
	}
	defer dbTx.Rollback()

	if webhookEventID != "" {
		prov := provider
		if prov == "" {
			prov = txRecord.GatewayID
		}
		_, err = dbTx.ExecContext(ctx, `
			INSERT INTO platform_webhook_events (event_id, provider, txn_id, status, payload_hash, processed_at)
			VALUES ($1, $2, $3, 'PAID', $4, $5)
			ON CONFLICT (event_id) DO NOTHING
		`, webhookEventID, prov, txRecord.ID, payloadHash, nowIso)
		if err != nil {
			return true, false, false, nil, err
		}
	}

	if txRecord.Status != "PAID" {
		_, err = dbTx.ExecContext(ctx, `
			UPDATE platform_transactions
			SET status = 'PAID',
				gateway_payment_intent = COALESCE(NULLIF($1, ''), gateway_payment_intent),
				paid_at = COALESCE(NULLIF(paid_at, ''), $2),
				updated_at = $3
			WHERE id = $4
		`, paymentIntent, nowIso, nowIso, txRecord.ID)
		if err != nil {
			return true, false, false, nil, err
		}

		_, _ = dbTx.ExecContext(ctx, `
			UPDATE platform_invoices
			SET status = 'PAID',
				paid_at = COALESCE(NULLIF(paid_at, ''), $1),
				updated_at = $2
			WHERE invoice_no = $3 OR transaction_id = $4
		`, nowIso, nowIso, txRecord.InvoiceNumber, txRecord.ID)
	}

	if strings.TrimSpace(txRecord.TenantID) != "" {
		planSlug := strings.ToLower(strings.TrimSpace(txRecord.PlanID))
		if planSlug != "starter" && planSlug != "pro" && planSlug != "enterprise" {
			planSlug = txRecord.BusinessType
		}
		if planSlug == "" {
			planSlug = txRecord.SoftwareTitle
		}
		if planSlug == "" {
			planSlug = "enterprise"
		}
		cycle := txRecord.BillingCycle
		if cycle == "" {
			cycle = "monthly"
		}
		_, err = dbTx.ExecContext(ctx, `
			INSERT INTO platform_subscriptions (tenant_id, plan_id, status, billing_cycle, amount, updated_at)
			VALUES ($1, $2, 'active', $3, $4, $5)
			ON CONFLICT (tenant_id) DO UPDATE SET
				plan_id = excluded.plan_id,
				status = 'active',
				billing_cycle = excluded.billing_cycle,
				amount = excluded.amount,
				updated_at = excluded.updated_at
		`, txRecord.TenantID, planSlug, cycle, txRecord.AmountNumeric, nowIso)
		if err != nil {
			return true, false, false, nil, err
		}

		if isPostgresDriverConfigured() {
			_, _ = dbTx.ExecContext(ctx, `SAVEPOINT sp_tenant_activate`)
			if _, tErr := dbTx.ExecContext(ctx, `
				UPDATE client_business_register
				SET status = 'ACTIVE',
					business_type = COALESCE(NULLIF($1, ''), business_type),
					updated_at = $2
				WHERE tenant_id = $3 OR id = $4
			`, txRecord.BusinessType, nowIso, txRecord.TenantID, txRecord.TenantID); tErr != nil {
				_, _ = dbTx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT sp_tenant_activate`)
			} else {
				_, _ = dbTx.ExecContext(ctx, `RELEASE SAVEPOINT sp_tenant_activate`)
			}
			_, _ = dbTx.ExecContext(ctx, `SAVEPOINT sp_auth_activate`)
			if _, aErr := dbTx.ExecContext(ctx, `
				UPDATE auth_users SET status = 'active', updated_at = NOW() WHERE tenant_id = $1
			`, txRecord.TenantID); aErr != nil {
				_, _ = dbTx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT sp_auth_activate`)
			} else {
				_, _ = dbTx.ExecContext(ctx, `RELEASE SAVEPOINT sp_auth_activate`)
			}
		} else {
			_, _ = dbTx.ExecContext(ctx, `
				UPDATE local_tenants
				SET status = 'ACTIVE',
					business_type = COALESCE(NULLIF($1, ''), business_type),
					updated_at = $2
				WHERE tenant_id = $3 OR id = $4
			`, txRecord.BusinessType, nowIso, txRecord.TenantID, txRecord.TenantID)
			_, _ = dbTx.ExecContext(ctx, `
				UPDATE auth_users SET status = 'active', updated_at = $1 WHERE tenant_id = $2
			`, nowIso, txRecord.TenantID)
		}

		// Sync tenant_subscriptions & tenant_modules cleanly when entitlement tables exist
		if planSlug == "starter" || planSlug == "pro" || planSlug == "enterprise" {
			_, _ = dbTx.ExecContext(ctx, `
				INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, billing_cycle, amount, updated_at)
				VALUES ($1, $2, 'active', $3, $4, $5)
				ON CONFLICT (tenant_id) DO UPDATE SET
					plan_id = excluded.plan_id,
					status = 'active',
					billing_cycle = excluded.billing_cycle,
					amount = excluded.amount,
					updated_at = excluded.updated_at
			`, txRecord.TenantID, planSlug, cycle, txRecord.AmountNumeric, nowIso)
			if txRecord.BusinessType != "" {
				_, _ = dbTx.ExecContext(ctx, `
					INSERT INTO tenant_modules (tenant_id, module_id, enabled, source, updated_at)
					SELECT $1, bpm.module_id, true, 'plan', $2
					FROM business_plan_modules bpm
					WHERE bpm.business_type = $3 AND bpm.plan_id = $4
					ON CONFLICT (tenant_id, module_id) DO UPDATE SET
						enabled = true,
						source = 'plan',
						updated_at = excluded.updated_at
				`, txRecord.TenantID, nowIso, txRecord.BusinessType, planSlug)
			}
		}
	}

	if err = dbTx.Commit(); err != nil {
		return true, false, false, nil, err
	}

	afterTx, err := findPlatformTransactionGo(ctx, db, txRecord.ID, "", "")
	if err != nil {
		afterTx = txRecord
		afterTx.Status = "PAID"
	}
	return true, txRecord.Status == "PAID", false, afterTx, nil
}

func markPlatformTransactionFailedGo(ctx context.Context, db *sql.DB, txID, invoiceNumber, sessionID, provider, webhookEventID, payloadHash, status, reason string) (found bool, finalStatus string) {
	txRecord, err := findPlatformTransactionGo(ctx, db, txID, invoiceNumber, sessionID)
	if err != nil || txRecord == nil {
		return false, ""
	}
	nowIso := time.Now().UTC().Format(time.RFC3339)
	dbTx, txErr := db.BeginTx(ctx, nil)
	if txErr != nil {
		return true, txRecord.Status
	}
	defer dbTx.Rollback()

	if webhookEventID != "" {
		prov := provider
		if prov == "" {
			prov = txRecord.GatewayID
		}
		_, _ = dbTx.ExecContext(ctx, `
			INSERT INTO platform_webhook_events (event_id, provider, txn_id, status, payload_hash, processed_at)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (event_id) DO NOTHING
		`, webhookEventID, prov, txRecord.ID, status, payloadHash, nowIso)
	}
	if txRecord.Status != "PAID" {
		_, _ = dbTx.ExecContext(ctx, `
			UPDATE platform_transactions
			SET status = $1, rejection_reason = COALESCE(NULLIF($2, ''), rejection_reason), updated_at = $3
			WHERE id = $4
		`, status, strings.TrimSpace(reason), nowIso, txRecord.ID)

		_, _ = dbTx.ExecContext(ctx, `
			UPDATE platform_invoices SET status = $1, updated_at = $2 WHERE invoice_no = $3 OR transaction_id = $4
		`, status, nowIso, txRecord.InvoiceNumber, txRecord.ID)

		if strings.TrimSpace(txRecord.TenantID) != "" {
			subStatus := "payment_failed"
			if status == "REJECTED" {
				subStatus = "rejected"
			}
			_, _ = dbTx.ExecContext(ctx, `
				UPDATE platform_subscriptions
				SET status = CASE WHEN status = 'active' THEN 'active' ELSE $1 END, updated_at = $2
				WHERE tenant_id = $3
			`, subStatus, nowIso, txRecord.TenantID)
		}

		redRows, qErr := dbTx.QueryContext(ctx, `SELECT id, coupon_id FROM platform_coupon_redemptions WHERE invoice_number = $1`, txRecord.InvoiceNumber)
		if qErr == nil {
			type redItem struct{ id, couponID string }
			var reds []redItem
			for redRows.Next() {
				var it redItem
				if redRows.Scan(&it.id, &it.couponID) == nil {
					reds = append(reds, it)
				}
			}
			redRows.Close()
			for _, red := range reds {
				_, _ = dbTx.ExecContext(ctx, `UPDATE platform_coupons SET current_uses = CASE WHEN current_uses > 0 THEN current_uses - 1 ELSE 0 END, updated_at = $1 WHERE id = $2`, nowIso, red.couponID)
				_, _ = dbTx.ExecContext(ctx, `DELETE FROM platform_coupon_redemptions WHERE id = $1`, red.id)
			}
		}

		if err := dbTx.Commit(); err == nil {
			return true, status
		}
		return true, status
	}
	return true, "PAID"
}

func handlePaymentGatewaysListGo(w http.ResponseWriter, r *http.Request) {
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
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "gateways": buildGatewayRegistryGo(ctx, nil)})
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":       true,
		"gateways": buildGatewayRegistryGo(ctx, db),
	})
}

func handlePaymentGatewayMutationGo(w http.ResponseWriter, r *http.Request) {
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
	if err := ensurePlatformBillingSchemaGo(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_SCHEMA_ERROR", "Platform billing schema unavailable")
		return
	}

	rel := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/payment-gateways/"), "/")
	isToggle := false
	gwID := rel
	if strings.HasSuffix(rel, "/toggle") {
		isToggle = true
		gwID = strings.TrimSuffix(rel, "/toggle")
	}
	gwID = strings.TrimSpace(gwID)

	registry := buildGatewayRegistryGo(ctx, db)
	var current *platformGatewayEntryGo
	for i := range registry {
		if registry[i].ID == gwID {
			current = &registry[i]
			break
		}
	}
	if current == nil {
		writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Gateway not found")
		return
	}

	nowIso := time.Now().UTC().Format(time.RFC3339)
	if isToggle {
		nextEnabled := 1
		if current.Enabled {
			nextEnabled = 0
		}
		testModeInt := 0
		if current.TestMode {
			testModeInt = 1
		}
		cfgBytes, _ := json.Marshal(map[string]interface{}{
			"feePercent":     current.FeePercent,
			"feeFixed":       current.FeeFixed,
			"currency":       current.Currency,
			"publishableKey": current.PublishableKey,
			"merchantId":     current.MerchantID,
			"bankName":       current.BankName,
			"accountTitle":   current.AccountTitle,
			"iban":           current.IBAN,
		})
		_, err := db.ExecContext(ctx, `
			INSERT INTO platform_payment_gateways (id, name, gateway_type, currency, enabled, test_mode, config_json, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at
		`, current.ID, current.Name, current.Type, current.Currency, nextEnabled, testModeInt, string(cfgBytes), nowIso)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to toggle gateway")
			return
		}
		updated := buildGatewayRegistryGo(ctx, db)
		for _, g := range updated {
			if g.ID == gwID {
				stateLabel := "Disabled"
				if g.Enabled {
					stateLabel = "Enabled"
				}
				writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "gateway": g, "message": g.Name + " is now " + stateLabel})
				return
			}
		}
		return
	}

	var body map[string]interface{}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	nextName := current.Name
	if v, ok := body["name"].(string); ok && strings.TrimSpace(v) != "" {
		nextName = strings.TrimSpace(v)
	}
	nextEnabled := current.Enabled
	if v, ok := body["enabled"].(bool); ok {
		nextEnabled = v
	}
	nextTestMode := current.TestMode
	if v, ok := body["testMode"].(bool); ok {
		nextTestMode = v
	}

	nextCfg := map[string]interface{}{
		"currency":       current.Currency,
		"feePercent":     mapFloatFieldGo(body, "feePercent", current.FeePercent),
		"feeFixed":       mapFloatFieldGo(body, "feeFixed", current.FeeFixed),
		"publishableKey": current.PublishableKey,
		"merchantId":     current.MerchantID,
		"bankName":       current.BankName,
		"accountTitle":   current.AccountTitle,
		"iban":           current.IBAN,
	}
	for _, k := range []string{"currency", "publishableKey", "merchantId", "bankName", "accountTitle", "iban"} {
		if v, ok := body[k].(string); ok && strings.TrimSpace(v) != "" {
			nextCfg[k] = strings.TrimSpace(v)
		}
	}
	cfgBytes, _ := json.Marshal(nextCfg)
	enInt := 0
	if nextEnabled {
		enInt = 1
	}
	tmInt := 0
	if nextTestMode {
		tmInt = 1
	}
	_, err := db.ExecContext(ctx, `
		INSERT INTO platform_payment_gateways (id, name, gateway_type, currency, enabled, test_mode, config_json, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (id) DO UPDATE SET
			name = excluded.name,
			currency = excluded.currency,
			enabled = excluded.enabled,
			test_mode = excluded.test_mode,
			config_json = excluded.config_json,
			updated_at = excluded.updated_at
	`, current.ID, nextName, current.Type, nextCfg["currency"], enInt, tmInt, string(cfgBytes), nowIso)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to update gateway")
		return
	}
	for _, g := range buildGatewayRegistryGo(ctx, db) {
		if g.ID == gwID {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "gateway": g, "message": "Gateway display configuration updated successfully"})
			return
		}
	}
}

func handlePublicCheckoutTransactionsGo(w http.ResponseWriter, r *http.Request) {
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

	rows, err := db.QueryContext(ctx, `
		SELECT id, invoice_number, tenant_id, business_type, customer_name, customer_email, customer_phone,
			software_title, billing_cycle, currency, amount, amount_numeric, gateway_id, payment_method,
			status, slip_reference, gateway_session_id, gateway_payment_intent, paid_at, created_at
		FROM platform_transactions ORDER BY created_at DESC LIMIT 100
	`)
	if err != nil {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "transactions": []platformTxGo{}})
		return
	}
	defer rows.Close()
	const rootTid = "tenant-root-platform"
	results := make([]platformTxGo, 0)
	for rows.Next() {
		var tx platformTxGo
		var tID, bType, cName, cEmail, cPhone, slip, gSess, gPI, paidAt, createdAt sql.NullString
		if err := rows.Scan(
			&tx.ID, &tx.InvoiceNumber, &tID, &bType, &cName, &cEmail, &cPhone,
			&tx.SoftwareTitle, &tx.BillingCycle, &tx.Currency, &tx.Amount, &tx.AmountNumeric,
			&tx.GatewayID, &tx.PaymentMethod, &tx.Status, &slip, &gSess, &gPI, &paidAt, &createdAt,
		); err != nil {
			continue
		}
		tx.TenantID = tID.String
		tx.BusinessType = bType.String
		tx.CustomerName = vaultDecryptField(db, rootTid, cName.String)
		tx.CustomerEmail = vaultDecryptField(db, rootTid, cEmail.String)
		tx.CustomerPhone = vaultDecryptField(db, rootTid, cPhone.String)
		tx.SlipReference = vaultDecryptField(db, rootTid, slip.String)
		tx.GatewaySessionID = gSess.String
		tx.GatewayPaymentIntent = gPI.String
		tx.PaidAt = paidAt.String
		tx.CreatedAt = createdAt.String
		results = append(results, tx)
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "transactions": results})
}

func handlePublicCheckoutStatusGo(w http.ResponseWriter, r *http.Request) {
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
	invoice := strings.TrimSpace(r.URL.Query().Get("invoice"))
	sessionID := strings.TrimSpace(r.URL.Query().Get("session_id"))
	if invoice == "" && sessionID == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_REFERENCE", "invoice or session_id is required.")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	txRecord, err := findPlatformTransactionGo(ctx, db, "", invoice, sessionID)
	if err != nil || txRecord == nil {
		writeAPIError(w, http.StatusNotFound, "ORDER_NOT_FOUND", "Checkout transaction not found.")
		return
	}

	stripeSecret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
	if txRecord.Status == "PENDING_PAYMENT" && txRecord.GatewayID == "stripe" && sessionID != "" && sessionID == txRecord.GatewaySessionID && stripeSecret != "" {
		stripeBaseURL := strings.TrimRight(getenvDefault("SCS_STRIPE_CHECKOUT_API_URL", "https://api.stripe.com/v1/checkout/sessions"), "/")
		req, reqErr := http.NewRequestWithContext(ctx, http.MethodGet, stripeBaseURL+"/"+url.PathEscape(sessionID), nil)
		if reqErr == nil {
			req.Header.Set("Authorization", "Bearer "+stripeSecret)
			client := &http.Client{Timeout: 10 * time.Second}
			if resp, respErr := client.Do(req); respErr == nil {
				func() {
					defer resp.Body.Close()
					if resp.StatusCode >= 200 && resp.StatusCode < 300 {
						var sess struct {
							PaymentStatus string  `json:"payment_status"`
							Status        string  `json:"status"`
							PaymentIntent string  `json:"payment_intent"`
							AmountTotal   float64 `json:"amount_total"`
						}
						if json.NewDecoder(resp.Body).Decode(&sess) == nil {
							expectedMinor := math.Round(txRecord.AmountNumeric * 100)
							amountMatches := expectedMinor <= 0 || math.Abs(sess.AmountTotal-expectedMinor) <= 100
							if strings.EqualFold(sess.PaymentStatus, "paid") && strings.EqualFold(sess.Status, "complete") && amountMatches {
								if _, _, _, settledTx, settleErr := settlePlatformTransactionGo(ctx, db, txRecord.ID, "", sessionID, sess.PaymentIntent, "stripe", "", ""); settleErr == nil && settledTx != nil {
									txRecord = settledTx
								}
							}
						}
					}
				}()
			}
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":              true,
		"status":          txRecord.Status,
		"tenantActivated": txRecord.Status == "PAID" && txRecord.TenantID != "",
		"transaction": map[string]interface{}{
			"id":            txRecord.ID,
			"invoiceNumber": txRecord.InvoiceNumber,
			"softwareTitle": txRecord.SoftwareTitle,
			"billingCycle":  txRecord.BillingCycle,
			"currency":      txRecord.Currency,
			"amount":        txRecord.Amount,
			"gatewayId":     txRecord.GatewayID,
			"paymentMethod": txRecord.PaymentMethod,
			"status":        txRecord.Status,
			"paidAt":        txRecord.PaidAt,
			"createdAt":     txRecord.CreatedAt,
		},
	})
}

func handlePublicCheckoutGo(w http.ResponseWriter, r *http.Request) {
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
	if extractDemoTokenGo(r) != "" {
		writeAPIError(w, http.StatusForbidden, "DEMO_ACTION_BLOCKED", "Real payment checkout is disabled inside the ephemeral Live Demo sandbox.")
		return
	}

	var body struct {
		CustomerName  string `json:"customerName"`
		CustomerEmail string `json:"customerEmail"`
		CustomerPhone string `json:"customerPhone"`
		SoftwareTitle string `json:"softwareTitle"`
		BillingCycle  string `json:"billingCycle"`
		PlanID        string `json:"planId"`
		PlanIDAlt     string `json:"plan_id"`
		GatewayID     string `json:"gatewayId"`
		PaymentMethod string `json:"paymentMethod"`
		SlipReference string `json:"slipReference"`
		TenantID      string `json:"tenantId"`
		BusinessType  string `json:"businessType"`
		CouponCode    string `json:"couponCode"`
		CouponCodeAlt string `json:"coupon_code"`
		Country       string `json:"country"`
		TaxCountry    string `json:"taxCountry"`
		State         string `json:"state"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	customerName := strings.TrimSpace(body.CustomerName)
	customerEmail := strings.TrimSpace(body.CustomerEmail)
	customerPhone := strings.TrimSpace(body.CustomerPhone)
	softwareTitle := strings.TrimSpace(body.SoftwareTitle)
	if softwareTitle == "" {
		softwareTitle = "Enterprise Software Suite"
	}
	gatewayID := strings.ToLower(strings.TrimSpace(body.GatewayID))
	if gatewayID == "" {
		gatewayID = "stripe"
	}
	slipRef := strings.TrimSpace(body.SlipReference)
	requestedTenantID := strings.TrimSpace(body.TenantID)
	couponCode := strings.ToUpper(strings.TrimSpace(body.CouponCode))
	if couponCode == "" {
		couponCode = strings.ToUpper(strings.TrimSpace(body.CouponCodeAlt))
	}
	taxCountry := strings.TrimSpace(body.Country)
	if taxCountry == "" {
		taxCountry = strings.TrimSpace(body.TaxCountry)
	}
	taxState := strings.TrimSpace(body.State)
	if taxState == "" {
		taxState = "All"
	}

	if len(customerName) < 2 {
		writeAPIError(w, http.StatusBadRequest, "INVALID_CUSTOMER_NAME", "Please provide your full name.")
		return
	}
	if customerEmail == "" || !checkoutEmailRegexGo.MatchString(customerEmail) {
		writeAPIError(w, http.StatusBadRequest, "INVALID_CUSTOMER_EMAIL", "Please provide a valid email address.")
		return
	}
	if gatewayID != "stripe" && gatewayID != "jazzcash" && gatewayID != "easypaisa" && gatewayID != "bank_transfer" {
		writeAPIError(w, http.StatusBadRequest, "UNSUPPORTED_GATEWAY", "Unsupported payment gateway: "+gatewayID)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	if err := ensurePlatformBillingSchemaGo(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_SCHEMA_ERROR", "Platform billing schema unavailable")
		return
	}

	var gwEntry *platformGatewayEntryGo
	for _, g := range buildGatewayRegistryGo(ctx, db) {
		if g.ID == gatewayID {
			copyG := g
			gwEntry = &copyG
			break
		}
	}
	if gwEntry != nil && !gwEntry.Enabled {
		writeAPIError(w, http.StatusBadRequest, "GATEWAY_DISABLED", gwEntry.Name+" is currently disabled.")
		return
	}

	effectiveTenantID := ""
	callerUser, callerErr := userFromRequestSession(ctx, db, r)
	if requestedTenantID != "" {
		if callerErr == nil {
			isSuper := strings.EqualFold(callerUser.Role, "super_admin")
			if !isSuper && nullStringValue(callerUser.TenantID) != requestedTenantID {
				writeAPIError(w, http.StatusForbidden, "TENANT_FORBIDDEN", "Cannot bind checkout to a different tenant workspace.")
				return
			}
			effectiveTenantID = requestedTenantID
		} else {
			effectiveTenantID = requestedTenantID
		}
	} else if callerErr == nil && strings.TrimSpace(nullStringValue(callerUser.TenantID)) != "" {
		effectiveTenantID = strings.TrimSpace(nullStringValue(callerUser.TenantID))
	}

	rawPlanID := strings.TrimSpace(body.PlanID)
	if rawPlanID == "" {
		rawPlanID = strings.TrimSpace(body.PlanIDAlt)
	}
	pricing := resolveSuitePricingWithPlanGo(ctx, db, body.BusinessType, softwareTitle, rawPlanID, body.BillingCycle)
	subtotal := pricing.AmountNumeric
	discountAmount := 0.0
	var appliedCoupon *platformCouponGo
	if couponCode != "" {
		evalRes := evaluateCouponForOrderGo(ctx, db, couponCode, subtotal, effectiveTenantID, pricing.Slug)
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
	if taxCountry != "" {
		taxRule := resolveRegionalTaxRuleGo(ctx, db, taxCountry, taxState)
		taxName = taxRule.TaxName
		taxRate = taxRule.TaxRate
	}
	taxAmount := math.Round(taxableBase*(taxRate/100)*100) / 100
	finalAmountNumeric := math.Round((taxableBase+taxAmount)*100) / 100
	finalAmountDisplay := pricing.AmountDisplay
	if discountAmount != 0 || taxAmount != 0 {
		finalAmountDisplay = fmt.Sprintf("RS %d", int64(math.Round(finalAmountNumeric)))
	}

	txID := fmt.Sprintf("tx-%d-%s", time.Now().UnixMilli(), randomHexToken(3))
	tsDigits := strconv.FormatInt(time.Now().UnixMilli(), 10)
	if len(tsDigits) > 6 {
		tsDigits = tsDigits[len(tsDigits)-6:]
	}
	invoiceNumber := "INV-" + tsDigits + "-" + strings.ToUpper(randomHexToken(2))
	nowUTC := time.Now().UTC()
	nowIso := nowUTC.Format(time.RFC3339)
	dueDate := nowUTC.Add(14 * 24 * time.Hour).Format("2006-01-02")
	appBaseURL := resolvePublicAppBaseURLGo(r)

	status := "PENDING_PAYMENT"
	gatewaySessionID := ""
	checkoutURL := ""
	var redirectForm map[string]interface{}

	switch gatewayID {
	case "stripe":
		stripeSecret := strings.TrimSpace(os.Getenv("STRIPE_SECRET_KEY"))
		if stripeSecret == "" {
			writeAPIJSON(w, http.StatusServiceUnavailable, map[string]interface{}{
				"ok":        false,
				"code":      "GATEWAY_NOT_CONFIGURED",
				"gatewayId": "stripe",
				"message":   "Stripe payment gateway is not configured on this server (STRIPE_SECRET_KEY missing).",
			})
			return
		}
		form := url.Values{}
		form.Set("mode", "payment")
		form.Set("client_reference_id", txID)
		form.Set("customer_email", customerEmail)
		form.Set("success_url", appBaseURL+"/?checkout_status=success&gateway=stripe&invoice="+url.QueryEscape(invoiceNumber)+"&session_id={CHECKOUT_SESSION_ID}#store")
		form.Set("cancel_url", appBaseURL+"/?checkout_status=cancelled&gateway=stripe&invoice="+url.QueryEscape(invoiceNumber)+"#store")
		form.Set("line_items[0][quantity]", "1")
		form.Set("line_items[0][price_data][currency]", "pkr")
		form.Set("line_items[0][price_data][unit_amount]", strconv.FormatInt(int64(math.Round(finalAmountNumeric*100)), 10))
		form.Set("line_items[0][price_data][product_data][name]", fmt.Sprintf("%s (%s)", softwareTitle, pricing.BillingCycle))
		form.Set("metadata[tx_id]", txID)
		form.Set("metadata[invoice_number]", invoiceNumber)
		form.Set("metadata[tenant_id]", effectiveTenantID)
		form.Set("metadata[business_type]", pricing.Slug)
		form.Set("metadata[billing_cycle]", pricing.BillingCycle)
		if appliedCoupon != nil {
			form.Set("metadata[coupon_code]", appliedCoupon.Code)
		}

		stripeEndpoint := getenvDefault("SCS_STRIPE_CHECKOUT_API_URL", "https://api.stripe.com/v1/checkout/sessions")
		req, _ := http.NewRequestWithContext(ctx, http.MethodPost, stripeEndpoint, strings.NewReader(form.Encode()))
		req.Header.Set("Authorization", "Bearer "+stripeSecret)
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		req.Header.Set("Idempotency-Key", txID)
		client := &http.Client{Timeout: 12 * time.Second}
		resp, respErr := client.Do(req)
		if respErr != nil {
			writeAPIError(w, http.StatusBadGateway, "STRIPE_UPSTREAM_UNREACHABLE", "Unable to reach Stripe Checkout API right now.")
			return
		}
		defer resp.Body.Close()
		var stripeBody struct {
			ID    string `json:"id"`
			URL   string `json:"url"`
			Error *struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.NewDecoder(resp.Body).Decode(&stripeBody)
		if resp.StatusCode < 200 || resp.StatusCode >= 300 || stripeBody.ID == "" || stripeBody.URL == "" {
			msg := "Unable to initialize Stripe Checkout session."
			if stripeBody.Error != nil && stripeBody.Error.Message != "" {
				msg = stripeBody.Error.Message
			}
			writeAPIError(w, http.StatusBadGateway, "STRIPE_SESSION_FAILED", msg)
			return
		}
		gatewaySessionID = stripeBody.ID
		checkoutURL = stripeBody.URL

	case "jazzcash":
		jcMerchant := strings.TrimSpace(os.Getenv("JAZZCASH_MERCHANT_ID"))
		jcPassword := strings.TrimSpace(os.Getenv("JAZZCASH_PASSWORD"))
		jcSalt := strings.TrimSpace(os.Getenv("JAZZCASH_INTEGRITY_SALT"))
		if jcMerchant == "" || jcPassword == "" || jcSalt == "" {
			writeAPIJSON(w, http.StatusServiceUnavailable, map[string]interface{}{
				"ok":        false,
				"code":      "GATEWAY_NOT_CONFIGURED",
				"gatewayId": "jazzcash",
				"message":   "JazzCash merchant gateway is not configured on this server (JAZZCASH_* credentials missing).",
			})
			return
		}
		expiryUTC := nowUTC.Add(1 * time.Hour)
		txnRefNo := "T" + nowUTC.Format("20060102150405") + strings.ToUpper(randomHexToken(2))
		desc := fmt.Sprintf("%s (%s)", softwareTitle, pricing.BillingCycle)
		if len(desc) > 120 {
			desc = desc[:120]
		}
		fields := map[string]string{
			"pp_Version":           "1.1",
			"pp_TxnType":           "MWALLET",
			"pp_Language":          "EN",
			"pp_MerchantID":        jcMerchant,
			"pp_Password":          jcPassword,
			"pp_TxnRefNo":          txnRefNo,
			"pp_Amount":            strconv.FormatInt(int64(math.Round(finalAmountNumeric*100)), 10),
			"pp_TxnCurrency":       "PKR",
			"pp_TxnDateTime":       nowUTC.Format("20060102150405"),
			"pp_BillReference":     invoiceNumber,
			"pp_Description":       desc,
			"pp_TxnExpiryDateTime": expiryUTC.Format("20060102150405"),
			"pp_ReturnURL":         appBaseURL + "/api/webhooks/jazzcash",
			"ppmpf_1":              txID,
			"ppmpf_2":              effectiveTenantID,
		}
		fields["pp_SecureHash"] = computeJazzCashSecureHashGo(fields, jcSalt)
		gatewaySessionID = txnRefNo
		redirectForm = map[string]interface{}{
			"actionUrl": getenvDefault("JAZZCASH_CHECKOUT_URL", "https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/"),
			"method":    "POST",
			"fields":    fields,
		}

	case "easypaisa":
		epStore := strings.TrimSpace(os.Getenv("EASYPAISA_STORE_ID"))
		epHash := strings.TrimSpace(os.Getenv("EASYPAISA_HASH_KEY"))
		if epStore == "" || epHash == "" {
			writeAPIJSON(w, http.StatusServiceUnavailable, map[string]interface{}{
				"ok":        false,
				"code":      "GATEWAY_NOT_CONFIGURED",
				"gatewayId": "easypaisa",
				"message":   "EasyPaisa merchant gateway is not configured on this server (EASYPAISA_STORE_ID / EASYPAISA_HASH_KEY missing).",
			})
			return
		}
		expiryUTC := nowUTC.Add(1 * time.Hour)
		fields := map[string]string{
			"storeId":       epStore,
			"amount":        fmt.Sprintf("%.2f", finalAmountNumeric),
			"postBackURL":   appBaseURL + "/api/webhooks/easypaisa",
			"orderRefNum":   invoiceNumber,
			"expiryDate":    expiryUTC.Format("20060102150405"),
			"autoRedirect":  "1",
			"paymentMethod": "MA_PAYMENT_METHOD",
			"emailAddr":     customerEmail,
			"mobileNum":     customerPhone,
		}
		fields["merchantHashedReq"] = computeEasyPaisaHashGo(fields, epHash)
		gatewaySessionID = invoiceNumber
		redirectForm = map[string]interface{}{
			"actionUrl": getenvDefault("EASYPAISA_CHECKOUT_URL", "https://easypay.easypaisa.com.pk/easypay/Index.jsf"),
			"method":    "POST",
			"fields":    fields,
		}

	case "bank_transfer":
		if len(slipRef) < 4 {
			writeAPIError(w, http.StatusBadRequest, "MISSING_SLIP_REFERENCE", "Please provide your Bank Transaction ID or Deposit Slip Reference (at least 4 characters).")
			return
		}
		status = "PENDING_APPROVAL"
	}

	paymentMethodLabel := strings.TrimSpace(body.PaymentMethod)
	if paymentMethodLabel == "" && gwEntry != nil {
		paymentMethodLabel = gwEntry.Name
	}
	if paymentMethodLabel == "" {
		paymentMethodLabel = gatewayID
	}

	const rootTid = "tenant-root-platform"
	appliedCodeStr := ""
	if appliedCoupon != nil {
		appliedCodeStr = appliedCoupon.Code
	}
	metaBytes, _ := json.Marshal(map[string]interface{}{
		"source":         "public_checkout",
		"cycle":          pricing.BillingCycle,
		"planId":         pricing.PlanID,
		"subtotal":       subtotal,
		"discountAmount": discountAmount,
		"couponCode":     appliedCodeStr,
		"taxName":        taxName,
		"taxRate":        taxRate,
		"taxAmount":      taxAmount,
	})
	lineItemsBytes, _ := json.Marshal([]map[string]interface{}{
		{
			"description": fmt.Sprintf("%s (%s)", softwareTitle, pricing.BillingCycle),
			"quantity":    1,
			"unitPrice":   subtotal,
			"total":       subtotal,
		},
	})

	var tenantNull, sessNull, couponNull sql.NullString
	if effectiveTenantID != "" {
		tenantNull = sql.NullString{String: effectiveTenantID, Valid: true}
	}
	if gatewaySessionID != "" {
		sessNull = sql.NullString{String: gatewaySessionID, Valid: true}
	}
	if appliedCodeStr != "" {
		couponNull = sql.NullString{String: appliedCodeStr, Valid: true}
	}
	encName := vaultEncryptField(db, rootTid, customerName)
	encEmail := vaultEncryptField(db, rootTid, customerEmail)
	encPhone := vaultEncryptField(db, rootTid, customerPhone)
	encSlip := vaultEncryptField(db, rootTid, slipRef)

	dbTx, txErr := db.BeginTx(ctx, nil)
	if txErr != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to start checkout transaction")
		return
	}
	defer dbTx.Rollback()

	_, err = dbTx.ExecContext(ctx, `
		INSERT INTO platform_transactions
		(id, invoice_number, tenant_id, business_type, customer_name, customer_email, customer_phone, software_title, billing_cycle, currency, amount, amount_numeric, gateway_id, payment_method, status, slip_reference, gateway_session_id, metadata_json, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
	`,
		txID, invoiceNumber, tenantNull, pricing.Slug,
		encName, encEmail, encPhone,
		softwareTitle, pricing.BillingCycle, pricing.Currency, finalAmountDisplay, finalAmountNumeric,
		gatewayID, paymentMethodLabel, status, encSlip, sessNull, string(metaBytes), nowIso, nowIso,
	)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to create checkout transaction")
		return
	}

	_, err = dbTx.ExecContext(ctx, `
		INSERT INTO platform_invoices
		(id, invoice_no, tenant_id, transaction_id, client_name, customer_email, amount, currency, subtotal, discount_amount, coupon_code, tax_name, tax_rate, tax_amount, total_numeric, status, plan_name, billing_cycle, payment_method, issued_date, due_date, line_items_json, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
	`,
		"inv-"+txID, invoiceNumber, tenantNull, txID, encName, encEmail,
		finalAmountDisplay, pricing.Currency, subtotal, discountAmount, couponNull,
		taxName, taxRate, taxAmount, finalAmountNumeric, status, softwareTitle,
		pricing.BillingCycle, paymentMethodLabel, nowIso[:10], dueDate, string(lineItemsBytes), nowIso, nowIso,
	)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to create checkout invoice")
		return
	}

	if appliedCoupon != nil {
		redTenant := effectiveTenantID
		if redTenant == "" {
			redTenant = strings.ToLower(customerEmail)
		}
		_, err = dbTx.ExecContext(ctx, `
			INSERT INTO platform_coupon_redemptions (id, coupon_id, coupon_code, tenant_id, invoice_number, discount_amount, redeemed_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, fmt.Sprintf("red-%d-%s", nowUTC.UnixMilli(), randomHexToken(2)), appliedCoupon.ID, appliedCoupon.Code, redTenant, invoiceNumber, discountAmount, nowIso)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to record coupon redemption")
			return
		}
		_, err = dbTx.ExecContext(ctx, `UPDATE platform_coupons SET current_uses = current_uses + 1, updated_at = $1 WHERE id = $2`, nowIso, appliedCoupon.ID)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to increment coupon usage")
			return
		}
	}

	if effectiveTenantID != "" {
		pendingSubStatus := "pending_payment"
		if status == "PENDING_APPROVAL" {
			pendingSubStatus = "pending_approval"
		}
		subPlanSlug := pricing.PlanID
		if subPlanSlug == "" {
			subPlanSlug = pricing.Slug
		}
		_, _ = dbTx.ExecContext(ctx, `
			INSERT INTO platform_subscriptions (tenant_id, plan_id, status, billing_cycle, amount, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (tenant_id) DO UPDATE SET
				plan_id = excluded.plan_id,
				status = CASE WHEN platform_subscriptions.status = 'active' THEN 'active' ELSE excluded.status END,
				billing_cycle = excluded.billing_cycle,
				amount = excluded.amount,
				updated_at = excluded.updated_at
		`, effectiveTenantID, subPlanSlug, pendingSubStatus, pricing.BillingCycle, finalAmountNumeric, nowIso)
	}

	if err = dbTx.Commit(); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to commit checkout transaction")
		return
	}

	msg := "Checkout session initialized. Complete payment on the secure gateway to activate your workspace."
	if status == "PENDING_APPROVAL" {
		msg = "Order submitted! Your bank deposit reference is queued for SuperAdmin approval."
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":              true,
		"message":         msg,
		"status":          status,
		"checkoutUrl":     checkoutURL,
		"sessionId":       gatewaySessionID,
		"redirectForm":    redirectForm,
		"tenantActivated": false,
		"tenantId":        effectiveTenantID,
		"planId":          pricing.PlanID,
		"billingCycle":    pricing.BillingCycle,
		"transaction": map[string]interface{}{
			"id":               txID,
			"invoiceNumber":    invoiceNumber,
			"customerName":     customerName,
			"customerEmail":    customerEmail,
			"customerPhone":    customerPhone,
			"softwareTitle":    softwareTitle,
			"billingCycle":     pricing.BillingCycle,
			"planId":           pricing.PlanID,
			"currency":         pricing.Currency,
			"subtotal":         subtotal,
			"discountAmount":   discountAmount,
			"couponCode":       appliedCodeStr,
			"taxName":          taxName,
			"taxRate":          taxRate,
			"taxAmount":        taxAmount,
			"amount":           finalAmountDisplay,
			"amountNumeric":    finalAmountNumeric,
			"gatewayId":        gatewayID,
			"paymentMethod":    paymentMethodLabel,
			"status":           status,
			"slipReference":    slipRef,
			"gatewaySessionId": gatewaySessionID,
			"tenantId":         effectiveTenantID,
			"businessType":     pricing.Slug,
			"createdAt":        nowIso,
		},
	})
}

func handleStripeWebhookGo(w http.ResponseWriter, r *http.Request) {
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

	webhookSecret := strings.TrimSpace(os.Getenv("STRIPE_WEBHOOK_SECRET"))
	if webhookSecret == "" {
		writeAPIError(w, http.StatusServiceUnavailable, "WEBHOOK_NOT_CONFIGURED", "STRIPE_WEBHOOK_SECRET is not configured on this server.")
		return
	}

	rawBytes, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_BODY", "Unable to read webhook body")
		return
	}
	rawPayload := string(rawBytes)
	sigHeader := r.Header.Get("Stripe-Signature")
	if valid, reason := verifyStripeWebhookSignatureGo(rawPayload, sigHeader, webhookSecret, 300); !valid {
		writeAPIJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"ok":      false,
			"code":    "INVALID_WEBHOOK_SIGNATURE",
			"reason":  reason,
			"message": "Stripe webhook signature verification failed.",
		})
		return
	}

	var event struct {
		ID   string `json:"id"`
		Type string `json:"type"`
		Data struct {
			Object struct {
				ID                string            `json:"id"`
				ClientReferenceID string            `json:"client_reference_id"`
				PaymentStatus     string            `json:"payment_status"`
				PaymentIntent     string            `json:"payment_intent"`
				AmountTotal       *float64          `json:"amount_total"`
				Metadata          map[string]string `json:"metadata"`
			} `json:"object"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rawBytes, &event); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_WEBHOOK_JSON", "Invalid Stripe webhook JSON.")
		return
	}
	if strings.TrimSpace(event.ID) == "" || strings.TrimSpace(event.Type) == "" {
		writeAPIError(w, http.StatusBadRequest, "INVALID_WEBHOOK_EVENT", "Missing Stripe event id or type.")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	sum := sha256.Sum256(rawBytes)
	payloadHash := hex.EncodeToString(sum[:])
	obj := event.Data.Object
	txID := strings.TrimSpace(obj.Metadata["tx_id"])
	if txID == "" {
		txID = strings.TrimSpace(obj.ClientReferenceID)
	}
	invoiceNumber := strings.TrimSpace(obj.Metadata["invoice_number"])
	sessionID := strings.TrimSpace(obj.ID)

	if event.Type == "checkout.session.completed" || event.Type == "checkout.session.async_payment_succeeded" {
		if !strings.EqualFold(obj.PaymentStatus, "paid") {
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "received": true, "settled": false, "reason": "PAYMENT_STATUS_NOT_PAID"})
			return
		}
		if existingTx, findErr := findPlatformTransactionGo(ctx, db, txID, invoiceNumber, sessionID); findErr == nil && existingTx != nil && obj.AmountTotal != nil && existingTx.AmountNumeric > 0 {
			expectedMinor := math.Round(existingTx.AmountNumeric * 100)
			if math.Abs(*obj.AmountTotal-expectedMinor) > 100 {
				writeAPIError(w, http.StatusBadRequest, "AMOUNT_MISMATCH", "Paid amount does not match invoice total.")
				return
			}
		}
		found, _, dup, updated, settleErr := settlePlatformTransactionGo(ctx, db, txID, invoiceNumber, sessionID, obj.PaymentIntent, "stripe", "stripe:"+event.ID, payloadHash)
		if settleErr != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to settle webhook transaction")
			return
		}
		var outStatus interface{}
		if updated != nil {
			outStatus = updated.Status
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":        true,
			"received":  true,
			"settled":   found,
			"duplicate": dup,
			"status":    outStatus,
		})
		return
	}

	if event.Type == "checkout.session.expired" || event.Type == "payment_intent.payment_failed" {
		_, finalStatus := markPlatformTransactionFailedGo(ctx, db, txID, invoiceNumber, sessionID, "stripe", "stripe:"+event.ID, payloadHash, "FAILED", "")
		if finalStatus == "" {
			finalStatus = "FAILED"
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "received": true, "settled": false, "status": finalStatus})
		return
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "received": true, "ignoredEventType": event.Type})
}

func readWebhookFormOrJSONGo(r *http.Request) (map[string]string, error) {
	ct := strings.ToLower(r.Header.Get("Content-Type"))
	rawBytes, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		return nil, err
	}
	fields := make(map[string]string)
	if strings.Contains(ct, "application/x-www-form-urlencoded") {
		vals, parseErr := url.ParseQuery(string(rawBytes))
		if parseErr != nil {
			return nil, parseErr
		}
		for k, v := range vals {
			if len(v) > 0 {
				fields[k] = v[0]
			}
		}
		return fields, nil
	}
	var rawMap map[string]interface{}
	if err := json.Unmarshal(rawBytes, &rawMap); err != nil {
		return nil, err
	}
	for k, v := range rawMap {
		if v != nil {
			fields[k] = fmt.Sprintf("%v", v)
		}
	}
	return fields, nil
}

func handleJazzCashWebhookGo(w http.ResponseWriter, r *http.Request) {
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

	salt := strings.TrimSpace(os.Getenv("JAZZCASH_INTEGRITY_SALT"))
	if salt == "" {
		writeAPIError(w, http.StatusServiceUnavailable, "WEBHOOK_NOT_CONFIGURED", "JAZZCASH_INTEGRITY_SALT is not configured on this server.")
		return
	}

	fields, err := readWebhookFormOrJSONGo(r)
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_PAYLOAD", "Invalid JazzCash webhook payload.")
		return
	}

	providedHash := strings.TrimSpace(fields["pp_SecureHash"])
	expectedHash := computeJazzCashSecureHashGo(fields, salt)
	if providedHash == "" || !timingSafeHexEqualGo(providedHash, expectedHash) {
		writeAPIError(w, http.StatusUnauthorized, "INVALID_WEBHOOK_SIGNATURE", "JazzCash pp_SecureHash verification failed.")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	txnRefNo := strings.TrimSpace(fields["pp_TxnRefNo"])
	invoiceNumber := strings.TrimSpace(fields["pp_BillReference"])
	txID := strings.TrimSpace(fields["ppmpf_1"])
	responseCode := strings.TrimSpace(fields["pp_ResponseCode"])
	retrievalRef := strings.TrimSpace(fields["pp_RetreivalReferenceNo"])
	if retrievalRef == "" {
		retrievalRef = txnRefNo
	}
	refKey := txnRefNo
	if refKey == "" {
		refKey = invoiceNumber
	}
	eventID := "jazzcash:" + refKey + ":" + responseCode
	rawJSON, _ := json.Marshal(fields)
	sum := sha256.Sum256(rawJSON)
	payloadHash := hex.EncodeToString(sum[:])

	isSuccess := responseCode == "000"
	var settledFound, duplicateEvent bool
	var settledTx *platformTxGo
	if isSuccess {
		if existingTx, findErr := findPlatformTransactionGo(ctx, db, txID, invoiceNumber, txnRefNo); findErr == nil && existingTx != nil && strings.TrimSpace(fields["pp_Amount"]) != "" && existingTx.AmountNumeric > 0 {
			paidMinor, parseErr := strconv.ParseFloat(strings.TrimSpace(fields["pp_Amount"]), 64)
			expectedMinor := math.Round(existingTx.AmountNumeric * 100)
			if parseErr != nil || math.Abs(paidMinor-expectedMinor) > 100 {
				writeAPIError(w, http.StatusBadRequest, "AMOUNT_MISMATCH", "JazzCash paid amount does not match invoice total.")
				return
			}
		}
		settledFound, _, duplicateEvent, settledTx, _ = settlePlatformTransactionGo(ctx, db, txID, invoiceNumber, txnRefNo, retrievalRef, "jazzcash", eventID, payloadHash)
	} else {
		markPlatformTransactionFailedGo(ctx, db, txID, invoiceNumber, txnRefNo, "jazzcash", eventID, payloadHash, "FAILED", "")
	}

	if strings.Contains(r.Header.Get("Accept"), "text/html") && !strings.Contains(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
		appBaseURL := resolvePublicAppBaseURLGo(r)
		statusStr := "failed"
		if isSuccess {
			statusStr = "success"
		}
		invOut := invoiceNumber
		if invOut == "" && settledTx != nil {
			invOut = settledTx.InvoiceNumber
		}
		qs := url.Values{}
		qs.Set("checkout_status", statusStr)
		qs.Set("gateway", "jazzcash")
		qs.Set("invoice", invOut)
		http.Redirect(w, r, appBaseURL+"/?"+qs.Encode()+"#store", http.StatusFound)
		return
	}

	outStatus := "FAILED"
	if isSuccess {
		outStatus = "PAID"
		if settledTx != nil {
			outStatus = settledTx.Status
		}
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":        true,
		"received":  true,
		"settled":   isSuccess && settledFound,
		"duplicate": duplicateEvent,
		"status":    outStatus,
	})
}

func handleEasyPaisaWebhookGo(w http.ResponseWriter, r *http.Request) {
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

	hashKey := strings.TrimSpace(os.Getenv("EASYPAISA_HASH_KEY"))
	if hashKey == "" {
		writeAPIError(w, http.StatusServiceUnavailable, "WEBHOOK_NOT_CONFIGURED", "EASYPAISA_HASH_KEY is not configured on this server.")
		return
	}

	fields, err := readWebhookFormOrJSONGo(r)
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_PAYLOAD", "Invalid EasyPaisa webhook payload.")
		return
	}

	providedHash := strings.TrimSpace(fields["secureHash"])
	if providedHash == "" {
		providedHash = strings.TrimSpace(fields["merchantHashedReq"])
	}
	if providedHash == "" {
		providedHash = strings.TrimSpace(fields["hash"])
	}
	expectedHash := computeEasyPaisaHashGo(fields, hashKey)
	if providedHash == "" || !timingSafeHexEqualGo(providedHash, expectedHash) {
		writeAPIError(w, http.StatusUnauthorized, "INVALID_WEBHOOK_SIGNATURE", "EasyPaisa signature verification failed.")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	orderRefNum := strings.TrimSpace(fields["orderRefNum"])
	if orderRefNum == "" {
		orderRefNum = strings.TrimSpace(fields["orderId"])
	}
	transactionID := strings.TrimSpace(fields["transactionId"])
	if transactionID == "" {
		transactionID = strings.TrimSpace(fields["authToken"])
	}
	rawStatus := strings.ToUpper(strings.TrimSpace(fields["status"]))
	if rawStatus == "" {
		rawStatus = strings.ToUpper(strings.TrimSpace(fields["responseCode"]))
	}
	isSuccess := rawStatus == "0000" || rawStatus == "PAID" || rawStatus == "SUCCESS"
	eventID := "easypaisa:" + orderRefNum + ":" + rawStatus
	rawJSON, _ := json.Marshal(fields)
	sum := sha256.Sum256(rawJSON)
	payloadHash := hex.EncodeToString(sum[:])

	var settledFound, duplicateEvent bool
	var settledTx *platformTxGo
	if isSuccess {
		rawAmt := strings.TrimSpace(fields["amount"])
		if rawAmt == "" {
			rawAmt = strings.TrimSpace(fields["transactionAmount"])
		}
		if existingTx, findErr := findPlatformTransactionGo(ctx, db, "", orderRefNum, orderRefNum); findErr == nil && existingTx != nil && rawAmt != "" && existingTx.AmountNumeric > 0 {
			paidAmt, parseErr := strconv.ParseFloat(rawAmt, 64)
			if parseErr != nil || math.Abs(paidAmt-existingTx.AmountNumeric) > 1 {
				writeAPIError(w, http.StatusBadRequest, "AMOUNT_MISMATCH", "EasyPaisa paid amount does not match invoice total.")
				return
			}
		}
		settledFound, _, duplicateEvent, settledTx, _ = settlePlatformTransactionGo(ctx, db, "", orderRefNum, orderRefNum, transactionID, "easypaisa", eventID, payloadHash)
	} else {
		markPlatformTransactionFailedGo(ctx, db, "", orderRefNum, orderRefNum, "easypaisa", eventID, payloadHash, "FAILED", "")
	}

	if strings.Contains(r.Header.Get("Accept"), "text/html") && !strings.Contains(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
		appBaseURL := resolvePublicAppBaseURLGo(r)
		statusStr := "failed"
		if isSuccess {
			statusStr = "success"
		}
		qs := url.Values{}
		qs.Set("checkout_status", statusStr)
		qs.Set("gateway", "easypaisa")
		qs.Set("invoice", orderRefNum)
		http.Redirect(w, r, appBaseURL+"/?"+qs.Encode()+"#store", http.StatusFound)
		return
	}

	outStatus := "FAILED"
	if isSuccess {
		outStatus = "PAID"
		if settledTx != nil {
			outStatus = settledTx.Status
		}
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":        true,
		"received":  true,
		"settled":   isSuccess && settledFound,
		"duplicate": duplicateEvent,
		"status":    outStatus,
	})
}

func registerPlatformCheckoutHTTPRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/payment-gateways", handlePaymentGatewaysListGo)
	mux.HandleFunc("/api/payment-gateways/", handlePaymentGatewayMutationGo)
	mux.HandleFunc("/api/public/checkout", handlePublicCheckoutGo)
	mux.HandleFunc("/api/public/checkout/status", handlePublicCheckoutStatusGo)
	mux.HandleFunc("/api/public/checkout/transactions", handlePublicCheckoutTransactionsGo)
	mux.HandleFunc("/api/webhooks/stripe", handleStripeWebhookGo)
	mux.HandleFunc("/api/webhooks/jazzcash", handleJazzCashWebhookGo)
	mux.HandleFunc("/api/webhooks/easypaisa", handleEasyPaisaWebhookGo)
}
