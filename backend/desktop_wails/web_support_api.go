package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"fmt"
	"html"
	"math/big"
	"net/http"
	"net/smtp"
	"os"
	"strconv"
	"strings"
	"time"
)

const supportRootTenantIDGo = "tenant-root-platform"

type supportBotRuleGo struct {
	ID            string   `json:"id"`
	Category      string   `json:"category"`
	Keywords      []string `json:"keywords"`
	Title         string   `json:"title"`
	ReplyTemplate string   `json:"replyTemplate"`
	Priority      string   `json:"priority"`
}

type supportBotConfigGo struct {
	ID           string             `json:"id"`
	BotEnabled   bool               `json:"botEnabled"`
	AutoAckEmail bool               `json:"autoAckEmail"`
	AutoReplyChat bool              `json:"autoReplyChat"`
	BotName      string             `json:"botName"`
	BotSignature string             `json:"botSignature"`
	SLAMinutes   int                `json:"slaMinutes"`
	Rules        []supportBotRuleGo `json:"rules"`
}

type supportSmtpConfigGo struct {
	Host         string `json:"smtpHost"`
	Port         int    `json:"smtpPort"`
	User         string `json:"smtpUser"`
	Pass         string `json:"-"`
	HasPassword  bool   `json:"hasPassword"`
	Secure       bool   `json:"smtpSecure"`
	FromEmail    string `json:"fromEmail"`
	FromName     string `json:"fromName"`
	SupportEmail string `json:"supportEmail"`
	Configured   bool   `json:"configured"`
}

type supportTicketGo struct {
	ID                string `json:"id"`
	TicketNo          string `json:"ticketNo"`
	TenantID          string `json:"tenantId"`
	CompanyName       string `json:"companyName"`
	RequesterName     string `json:"requesterName"`
	RequesterEmail    string `json:"requesterEmail"`
	RequesterPhone    string `json:"requesterPhone"`
	SubjectCategory   string `json:"subjectCategory"`
	SubjectTitle      string `json:"subjectTitle"`
	SourceChannel     string `json:"sourceChannel"`
	Priority          string `json:"priority"`
	Status            string `json:"status"`
	AssignedTeamID    string `json:"assignedTeamId"`
	AssignedTeamName  string `json:"assignedTeamName"`
	AssignedTeamRole  string `json:"assignedTeamRole"`
	LastRepliedByType string `json:"lastRepliedByType"`
	LastRepliedByName string `json:"lastRepliedByName"`
	LastReplyAt       string `json:"lastReplyAt"`
	UnreadByAdmin     bool   `json:"unreadByAdmin"`
	CreatedAt         string `json:"createdAt"`
	UpdatedAt         string `json:"updatedAt"`
}

type supportMessageGo struct {
	ID                  string `json:"id"`
	TicketID            string `json:"ticketId"`
	SenderType          string `json:"senderType"`
	SenderName          string `json:"senderName"`
	SenderEmail         string `json:"senderEmail"`
	SenderRole          string `json:"senderRole"`
	TeamMemberID        string `json:"teamMemberId"`
	MessageBody         string `json:"messageBody"`
	DeliveryChannel     string `json:"deliveryChannel"`
	EmailDeliveryStatus string `json:"emailDeliveryStatus"`
	EmailMessageID      string `json:"emailMessageId"`
	CreatedAt           string `json:"createdAt"`
}

type supportEmailResultGo struct {
	DeliveryStatus string `json:"deliveryStatus"`
	DeliveryMode   string `json:"deliveryMode"`
	MessageID      string `json:"messageId"`
	TransportError string `json:"transportError"`
	SmtpConfigured bool   `json:"smtpConfigured"`
}

var defaultSupportBotRulesGo = []supportBotRuleGo{
	{
		ID:       "rule-saas",
		Category: "saas-rental",
		Keywords: []string{"saas", "rental", "subscription", "plan", "module", "license", "pricing", "price", "demo"},
		Title:    "SaaS Module & Rental Inquiry",
		ReplyTemplate: "Thank you for contacting SoftCodeSolution! Your inquiry has been logged under SaaS Software Rentals. All 33+ enterprise business suites (School ERP, Retail POS, Clinic, Real Estate, Restaurant, Pharmacy, and more) are available with offline-first SQLite + Cloud Firestore sync. An Account Architect will follow up within 30 minutes with tailored deployment options.",
		Priority: "NORMAL",
	},
	{
		ID:       "rule-custom",
		Category: "custom-dev",
		Keywords: []string{"custom", "architecture", "api", "integration", "erp", "enterprise", "migration"},
		Title:    "Custom Platform Engineering",
		ReplyTemplate: "Your custom engineering brief is queued with our Solutions Architecture Desk. Please share any target workflows, user volume, or third-party integrations on this thread so our lead engineer can prepare a technical scoping call.",
		Priority: "HIGH",
	},
	{
		ID:       "rule-hardware",
		Category: "hardware-pos",
		Keywords: []string{"hardware", "printer", "thermal", "barcode", "biometric", "scanner", "driver", "pos", "kiosk", "camera"},
		Title:    "Hardware & POS Drivers Support",
		ReplyTemplate: "Our Hardware & Device Integration team has received your ticket. For thermal printers, barcode scanners, or biometric attendance terminals, ensure your local SoftCode Desktop Bridge / USB driver service is running. A technical engineer will verify your device model shortly.",
		Priority: "HIGH",
	},
	{
		ID:       "rule-billing",
		Category: "billing",
		Keywords: []string{"billing", "invoice", "payment", "refund", "renewal", "card", "jazzcash", "easypaisa"},
		Title:    "Billing & Account Reconciliation",
		ReplyTemplate: "Your billing request has been routed to our Finance & Accounts Desk. If you are confirming a manual transfer, please keep your slip reference handy on this thread so our team can verify and activate your license immediately.",
		Priority: "HIGH",
	},
	{
		ID:       "rule-deposit",
		Category: "deposit",
		Keywords: []string{"deposit", "pending", "slip", "wallet", "balance", "topup"},
		Title:    "Deposit & Settlement Verification",
		ReplyTemplate: "We have prioritized your deposit verification inquiry. Our Settlement Team audits incoming receipts continuously and will update your wallet/invoice status directly on this ticket and via email.",
		Priority: "URGENT",
	},
	{
		ID:       "rule-chat",
		Category: "chat-issue",
		Keywords: []string{"chat", "login", "password", "error", "bug", "issue", "slow", "sync", "down", "help"},
		Title:    "Technical Troubleshooting & Live Issue",
		ReplyTemplate: "SoftCode Care Bot has flagged your technical issue for priority review. If you are experiencing login, sync, or dashboard errors, our NOC engineering team has been alerted and will reply on this thread and to your email shortly.",
		Priority: "HIGH",
	},
}

var supportSubjectLabelsGo = map[string]string{
	"saas-rental":   "SCS Software Rentals",
	"custom-dev":    "Custom Platform Development",
	"hardware-pos":  "Hardware & Drivers Setup",
	"billing":       "Billing / Account Inquiry",
	"deposit":       "Deposit Issues",
	"technical-bug": "Technical Incident / Bug",
	"chat-issue":    "Live Chat Support Inquiry",
	"other":         "General Enterprise Inquiry",
}

func registerSupportHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/support/tickets", handleSupportTicketsCollectionGo)
	mux.HandleFunc("/api/support/tickets/track", handleSupportTicketsTrackGo)
	mux.HandleFunc("/api/support/tickets/public-reply", handleSupportTicketsPublicReplyGo)
	mux.HandleFunc("/api/support/tickets/", handleSupportTicketItemSubtreeGo)
	mux.HandleFunc("/api/support/chat", handleSupportChatGo)
	mux.HandleFunc("/api/support/client-tickets", handleSupportClientTicketsGo)
	mux.HandleFunc("/api/support/bot-config", handleSupportBotConfigGo)
	mux.HandleFunc("/api/support/campaigns", handleSupportCampaignsListGo)
	mux.HandleFunc("/api/support/campaigns/send", handleSupportCampaignsSendGo)
	mux.HandleFunc("/api/support/smtp-settings", handleSupportSmtpSettingsGo)
	mux.HandleFunc("/api/support/smtp-test", handleSupportSmtpTestGo)
}

func random4DigitCodeGo() int {
	n, err := rand.Int(rand.Reader, big.NewInt(9000))
	if err != nil {
		return 1000 + int(time.Now().UnixNano()%9000)
	}
	return 1000 + int(n.Int64())
}

func sanitizeEmailHeaderGo(v string) string {
	return strings.NewReplacer("\r", "", "\n", "").Replace(strings.TrimSpace(v))
}

func ensureSupportSchemaGo(ctx context.Context, db *sql.DB) {
	if db == nil {
		return
	}
	tsCol := "DATETIME DEFAULT CURRENT_TIMESTAMP"
	if isPostgresDriverConfigured() {
		tsCol = "TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP"
	}

	_, _ = db.ExecContext(ctx, fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS platform_support_tickets (
			id TEXT PRIMARY KEY,
			ticket_no TEXT UNIQUE NOT NULL,
			tenant_id TEXT DEFAULT 'public-visitor',
			company_name TEXT DEFAULT '',
			requester_name TEXT NOT NULL,
			requester_email TEXT NOT NULL,
			requester_phone TEXT DEFAULT '',
			subject_category TEXT NOT NULL,
			subject_title TEXT NOT NULL,
			source_channel TEXT DEFAULT 'WEB_FORM',
			priority TEXT DEFAULT 'NORMAL',
			status TEXT DEFAULT 'OPEN',
			assigned_team_id TEXT DEFAULT '',
			assigned_team_name TEXT DEFAULT '',
			assigned_team_role TEXT DEFAULT '',
			last_replied_by_type TEXT DEFAULT 'CUSTOMER',
			last_replied_by_name TEXT DEFAULT '',
			last_reply_at TEXT,
			unread_by_admin INTEGER DEFAULT 1,
			is_synced INTEGER DEFAULT 0,
			created_at %s,
			updated_at %s
		)
	`, tsCol, tsCol))

	_, _ = db.ExecContext(ctx, fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS platform_support_messages (
			id TEXT PRIMARY KEY,
			ticket_id TEXT NOT NULL,
			sender_type TEXT NOT NULL,
			sender_name TEXT NOT NULL,
			sender_email TEXT DEFAULT '',
			sender_role TEXT DEFAULT '',
			team_member_id TEXT DEFAULT '',
			message_body TEXT NOT NULL,
			delivery_channel TEXT DEFAULT 'EMAIL_AND_PORTAL',
			email_delivery_status TEXT DEFAULT 'NONE',
			email_message_id TEXT DEFAULT '',
			created_at %s
		)
	`, tsCol))

	_, _ = db.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS platform_support_bot_config (
			id TEXT PRIMARY KEY,
			bot_enabled INTEGER DEFAULT 1,
			auto_ack_email INTEGER DEFAULT 1,
			auto_reply_chat INTEGER DEFAULT 1,
			bot_name TEXT DEFAULT 'SoftCode Care Bot',
			bot_signature TEXT DEFAULT 'SoftCodeSolution Automated Support Desk',
			sla_minutes INTEGER DEFAULT 30,
			rules_json TEXT DEFAULT '[]',
			updated_at TEXT
		)
	`)

	_, _ = db.ExecContext(ctx, fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS platform_email_campaigns (
			id TEXT PRIMARY KEY,
			campaign_type TEXT DEFAULT 'PROMO_CAMPAIGN',
			audience_segment TEXT DEFAULT 'ALL_CLIENTS',
			template_key TEXT DEFAULT 'custom',
			subject TEXT NOT NULL,
			body_html TEXT NOT NULL,
			body_text TEXT NOT NULL,
			sender_type TEXT DEFAULT 'SUPER_ADMIN',
			sender_name TEXT DEFAULT 'SoftCode SuperAdmin',
			sender_email TEXT DEFAULT '',
			recipients_count INTEGER DEFAULT 1,
			recipients_json TEXT DEFAULT '[]',
			delivery_mode TEXT DEFAULT 'OUTBOX_SIMULATED',
			status TEXT DEFAULT 'SENT',
			created_at %s
		)
	`, tsCol))

	_, _ = db.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS platform_smtp_settings (
			id TEXT PRIMARY KEY,
			smtp_host TEXT DEFAULT '',
			smtp_port INTEGER DEFAULT 587,
			smtp_user TEXT DEFAULT '',
			smtp_pass_enc TEXT DEFAULT '',
			smtp_secure INTEGER DEFAULT 0,
			from_email TEXT DEFAULT 'support@softcodesolution.com',
			from_name TEXT DEFAULT 'SoftCodeSolution Support Desk',
			support_email TEXT DEFAULT 'support@softcodesolution.com',
			updated_at TEXT
		)
	`)

	_, _ = db.ExecContext(ctx, fmt.Sprintf(`
		CREATE TABLE IF NOT EXISTS platform_notification_logs (
			id TEXT PRIMARY KEY,
			tenant_id TEXT DEFAULT 'system',
			batch_id TEXT DEFAULT '',
			channel TEXT NOT NULL,
			target TEXT DEFAULT 'CUSTOMER',
			recipient TEXT NOT NULL,
			recipient_name TEXT DEFAULT '',
			subject TEXT DEFAULT '',
			message TEXT NOT NULL,
			status TEXT DEFAULT 'SENT',
			provider TEXT DEFAULT '',
			provider_message_id TEXT DEFAULT '',
			error_message TEXT DEFAULT '',
			category TEXT DEFAULT 'GENERAL',
			created_at %s
		)
	`, tsCol))

	ensureSeedSupportTicketsGo(ctx, db)
}

func ensureSeedSupportTicketsGo(ctx context.Context, db *sql.DB) {
	if db == nil {
		return
	}
	var cnt int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_support_tickets`).Scan(&cnt); err != nil || cnt > 0 {
		return
	}
	now := time.Now().UTC()
	t1Created := now.Add(-5 * time.Hour).Format(time.RFC3339)
	t1Reply := now.Add(-4 * time.Hour).Format(time.RFC3339)
	t2Created := now.Add(-2 * time.Hour).Format(time.RFC3339)
	t2Reply := now.Add(-90 * time.Minute).Format(time.RFC3339)
	isPG := isPostgresDriverConfigured()

	qTkt := rebindHybridSQL(`
		INSERT INTO platform_support_tickets
		(id, ticket_no, tenant_id, company_name, requester_name, requester_email, requester_phone, subject_category, subject_title, source_channel, priority, status, assigned_team_id, assigned_team_name, assigned_team_role, last_replied_by_type, last_replied_by_name, last_reply_at, unread_by_admin, is_synced, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
		ON CONFLICT (id) DO NOTHING
	`, isPG)

	_, _ = db.ExecContext(ctx, qTkt,
		"tkt-seed-1001", "SCS-TKT-2026-1001", "tenant-apex-fin", "Apex Financial Holdings",
		vaultEncryptField(db, supportRootTenantIDGo, "David Sterling"),
		vaultEncryptField(db, supportRootTenantIDGo, "admin@apexholdings.com"),
		vaultEncryptField(db, supportRootTenantIDGo, "+1-555-0192"),
		"hardware-pos", "Hardware & Drivers Setup — Thermal POS Printer Bridge", "CLIENT_PORTAL",
		"HIGH", "IN_PROGRESS", "tm-3", "Marcus Vance", "Global Systems DevOps",
		"TEAM_MEMBER", "Marcus Vance", t1Reply, 0, t1Created, t1Reply,
	)

	_, _ = db.ExecContext(ctx, qTkt,
		"tkt-seed-1002", "SCS-TKT-2026-1002", "public-visitor", "Crescent Retail Group",
		vaultEncryptField(db, supportRootTenantIDGo, "Bilal Ahmed"),
		vaultEncryptField(db, supportRootTenantIDGo, "bilal@crescentretail.pk"),
		vaultEncryptField(db, supportRootTenantIDGo, "+92-300-4455667"),
		"saas-rental", "SCS Software Rentals — Multi-Branch Retail + Warehouse Pricing", "WEB_FORM",
		"NORMAL", "BOT_REPLIED", "", "", "",
		"AUTO_BOT", "SoftCode Care Bot", t2Reply, 1, t2Created, t2Reply,
	)

	qMsg := rebindHybridSQL(`
		INSERT INTO platform_support_messages
		(id, ticket_id, sender_type, sender_name, sender_email, sender_role, team_member_id, message_body, delivery_channel, email_delivery_status, email_message_id, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (id) DO NOTHING
	`, isPG)

	_, _ = db.ExecContext(ctx, qMsg,
		"msg-seed-1001-a", "tkt-seed-1001", "CUSTOMER",
		vaultEncryptField(db, supportRootTenantIDGo, "David Sterling"),
		vaultEncryptField(db, supportRootTenantIDGo, "admin@apexholdings.com"),
		"Tenant Admin", "",
		"We deployed two new Epson 80mm thermal receipt printers at Branch #3. Need confirmation on USB-Serial driver bridge parameters for Wails Desktop.",
		"WEB_PORTAL", "NONE", "", t1Created,
	)
	_, _ = db.ExecContext(ctx, qMsg,
		"msg-seed-1001-b", "tkt-seed-1001", "TEAM_MEMBER",
		vaultEncryptField(db, supportRootTenantIDGo, "Marcus Vance"),
		vaultEncryptField(db, supportRootTenantIDGo, "marcus.v@enterprise.softcode.com"),
		"Global Systems DevOps", "tm-3",
		"Hi David, we have enabled raw ESC/POS spooling on your tenant profile. Please restart the SoftCode Hardware Bridge and test a receipt print. Let us know if you need live screen support.",
		"EMAIL_AND_PORTAL", "OUTBOX_SAVED", "scs-seed-mail-1001", t1Reply,
	)
	_, _ = db.ExecContext(ctx, qMsg,
		"msg-seed-1002-a", "tkt-seed-1002", "CUSTOMER",
		vaultEncryptField(db, supportRootTenantIDGo, "Bilal Ahmed"),
		vaultEncryptField(db, supportRootTenantIDGo, "bilal@crescentretail.pk"),
		"Prospective Client", "",
		"We operate 6 grocery branches and want a quote for Retail POS + Wholesale Distribution with offline SQLite backup.",
		"WEB_PORTAL", "NONE", "", t2Created,
	)
	_, _ = db.ExecContext(ctx, qMsg,
		"msg-seed-1002-b", "tkt-seed-1002", "AUTO_BOT",
		vaultEncryptField(db, supportRootTenantIDGo, "SoftCode Care Bot"),
		vaultEncryptField(db, supportRootTenantIDGo, "support@softcodesolution.com"),
		"Automated Assistant", "",
		defaultSupportBotRulesGo[0].ReplyTemplate,
		"EMAIL_AND_PORTAL", "OUTBOX_SAVED", "scs-seed-mail-1002", t2Reply,
	)
}

func getSupportSmtpConfigGo(ctx context.Context, db *sql.DB) supportSmtpConfigGo {
	var host, user, passEnc, fromEmail, fromName, supportEmail sql.NullString
	var portNull, secureNull sql.NullInt64
	hasRow := false

	if db != nil {
		err := db.QueryRowContext(ctx, `
			SELECT smtp_host, smtp_port, smtp_user, smtp_pass_enc, smtp_secure, from_email, from_name, support_email
			FROM platform_smtp_settings WHERE id = 'default' LIMIT 1
		`).Scan(&host, &portNull, &user, &passEnc, &secureNull, &fromEmail, &fromName, &supportEmail)
		if err == nil {
			hasRow = true
		}
	}

	outHost := strings.TrimSpace(host.String)
	if outHost == "" {
		outHost = strings.TrimSpace(os.Getenv("SMTP_HOST"))
	}
	outPort := int(nullIntVal(portNull, 0))
	if outPort <= 0 {
		if envP, err := strconv.Atoi(strings.TrimSpace(os.Getenv("SMTP_PORT"))); err == nil && envP > 0 {
			outPort = envP
		} else {
			outPort = 587
		}
	}
	outUser := strings.TrimSpace(user.String)
	if outUser == "" {
		outUser = strings.TrimSpace(os.Getenv("SMTP_USER"))
	}
	outPass := ""
	if strings.TrimSpace(passEnc.String) != "" {
		dec := vaultDecryptField(db, supportRootTenantIDGo, passEnc.String)
		if dec != "[ENCRYPTED_PROTECTED]" && dec != "[LOCKED_VIP_VAULT]" {
			outPass = dec
		}
	}
	if outPass == "" {
		outPass = strings.TrimSpace(os.Getenv("SMTP_PASS"))
	}
	outSecure := strings.EqualFold(strings.TrimSpace(os.Getenv("SMTP_SECURE")), "true")
	if hasRow {
		outSecure = nullIntVal(secureNull, 0) == 1
	}
	outFrom := strings.TrimSpace(fromEmail.String)
	if outFrom == "" {
		outFrom = strings.TrimSpace(os.Getenv("SMTP_FROM"))
	}
	if outFrom == "" {
		outFrom = outUser
	}
	if outFrom == "" {
		outFrom = "support@softcodesolution.com"
	}
	outFromName := strings.TrimSpace(fromName.String)
	if outFromName == "" {
		outFromName = "SoftCodeSolution Support Desk"
	}
	outSupportEmail := strings.TrimSpace(supportEmail.String)
	if outSupportEmail == "" {
		outSupportEmail = "support@softcodesolution.com"
	}

	return supportSmtpConfigGo{
		Host:         outHost,
		Port:         outPort,
		User:         outUser,
		Pass:         outPass,
		HasPassword:  outPass != "",
		Secure:       outSecure,
		FromEmail:    outFrom,
		FromName:     outFromName,
		SupportEmail: outSupportEmail,
		Configured:   outHost != "" && outUser != "" && outPass != "",
	}
}

func getSupportBotConfigGo(ctx context.Context, db *sql.DB) supportBotConfigGo {
	defaults := supportBotConfigGo{
		ID:            "default",
		BotEnabled:    true,
		AutoAckEmail:  true,
		AutoReplyChat: true,
		BotName:       "SoftCode Care Bot",
		BotSignature:  "SoftCodeSolution Automated Support Desk · 24/7 SLA Routing",
		SLAMinutes:    30,
		Rules:         defaultSupportBotRulesGo,
	}
	if db == nil {
		return defaults
	}

	var id, botName, botSig, rulesJSON string
	var enabledInt, ackInt, chatInt, sla int
	err := db.QueryRowContext(ctx, `
		SELECT id, COALESCE(bot_enabled, 1), COALESCE(auto_ack_email, 1), COALESCE(auto_reply_chat, 1),
		       COALESCE(bot_name, 'SoftCode Care Bot'), COALESCE(bot_signature, ''), COALESCE(sla_minutes, 30), COALESCE(rules_json, '[]')
		FROM platform_support_bot_config WHERE id = 'default' LIMIT 1
	`).Scan(&id, &enabledInt, &ackInt, &chatInt, &botName, &botSig, &sla, &rulesJSON)
	if err != nil {
		rulesBytes, _ := json.Marshal(defaults.Rules)
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO platform_support_bot_config
			(id, bot_enabled, auto_ack_email, auto_reply_chat, bot_name, bot_signature, sla_minutes, rules_json, updated_at)
			VALUES (?, 1, 1, 1, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO NOTHING
		`, isPostgresDriverConfigured()), "default", defaults.BotName, defaults.BotSignature, defaults.SLAMinutes, string(rulesBytes), time.Now().UTC().Format(time.RFC3339))
		return defaults
	}

	rules := defaultSupportBotRulesGo
	var parsed []supportBotRuleGo
	if json.Unmarshal([]byte(rulesJSON), &parsed) == nil && len(parsed) > 0 {
		rules = parsed
	}
	if strings.TrimSpace(botName) == "" {
		botName = defaults.BotName
	}
	if sla <= 0 {
		sla = 30
	}
	return supportBotConfigGo{
		ID:            id,
		BotEnabled:    enabledInt != 0,
		AutoAckEmail:  ackInt != 0,
		AutoReplyChat: chatInt != 0,
		BotName:       botName,
		BotSignature:  botSig,
		SLAMinutes:    sla,
		Rules:         rules,
	}
}

func evaluateSupportBotResponseGo(category, message string, cfg supportBotConfigGo) (string, string, string) {
	text := strings.ToLower(message)
	var matched *supportBotRuleGo
	for i := range cfg.Rules {
		r := &cfg.Rules[i]
		for _, kw := range r.Keywords {
			if kw != "" && strings.Contains(text, strings.ToLower(kw)) {
				matched = r
				break
			}
		}
		if matched != nil {
			break
		}
	}
	if matched == nil && category != "" {
		for i := range cfg.Rules {
			if cfg.Rules[i].Category == category {
				matched = &cfg.Rules[i]
				break
			}
		}
	}
	if matched == nil {
		return "Standard Engineering Triage", "NORMAL", "Thank you for reaching out to SoftCodeSolution! Your ticket has been registered with our Engineering Support Desk. A support specialist or SuperAdmin will review your request and reply directly to your email and ticket thread within our 30-minute SLA."
	}
	prio := matched.Priority
	if prio == "" {
		prio = "NORMAL"
	}
	return matched.Title, prio, matched.ReplyTemplate
}

func buildSupportBrandedEmailHTMLGo(subject, recipientName, ticketNo, messageBody, senderType, senderName, senderRole string, isPromo bool, ctaLabel, ctaUrl string) string {
	badgeLabel := "SoftCodeSolution Executive Desk"
	if senderType == "AUTO_BOT" {
		badgeLabel = "Automated Support Assistant"
	} else if senderType == "TEAM_MEMBER" {
		r := senderRole
		if r == "" {
			r = "Specialist"
		}
		badgeLabel = "Support Team · " + r
	}
	safeBody := strings.ReplaceAll(html.EscapeString(messageBody), "\n", "<br/>")
	ticketPart := ""
	if ticketNo != "" {
		ticketPart = " · Ticket " + html.EscapeString(ticketNo)
	}
	greetPart := ""
	if recipientName != "" {
		greetPart = fmt.Sprintf(`<p style="margin:0 0 14px;font-size:15px;font-weight:600;color:#0f172a;">Hello %s,</p>`, html.EscapeString(recipientName))
	}
	ctaPart := ""
	if ctaLabel != "" && ctaUrl != "" {
		ctaPart = fmt.Sprintf(`<div style="margin-top:24px;"><a href="%s" style="display:inline-block;padding:12px 22px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;font-size:13px;">%s</a></div>`, html.EscapeString(ctaUrl), html.EscapeString(ctaLabel))
	}
	footerNote := " Reply directly or track your ticket in the SoftCodeSolution portal."
	if isPromo {
		footerNote = " You are receiving this update as a registered SoftCodeSolution contact."
	}
	return fmt.Sprintf(`<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>%s</title></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%%;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
        <tr><td style="padding:24px 28px;background:#0f172a;color:#ffffff;">
          <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;">SoftCode<span style="color:#818cf8;">Solution</span></div>
          <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">%s%s</div>
        </td></tr>
        <tr><td style="padding:28px;">%s<div style="font-size:14px;line-height:1.65;color:#334155;">%s</div>%s
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px;">
          <p style="margin:0;font-size:12px;color:#64748b;">Sent by <strong>%s</strong> (%s) via SoftCodeSolution Platform.%s</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`,
		html.EscapeString(subject),
		html.EscapeString(badgeLabel), ticketPart,
		greetPart, safeBody, ctaPart,
		html.EscapeString(senderName), html.EscapeString(badgeLabel), footerNote,
	)
}

func dispatchSupportEmailGo(
	ctx context.Context, db *sql.DB,
	toEmail, toName, subject, messageBody, htmlOverride, ticketNo, senderType, senderName, senderEmail, senderRole, campaignType, audienceSegment, templateKey string,
	isPromo bool,
) supportEmailResultGo {
	smtpCfg := getSupportSmtpConfigGo(ctx, db)
	bodyHTML := htmlOverride
	if bodyHTML == "" {
		bodyHTML = buildSupportBrandedEmailHTMLGo(subject, toName, ticketNo, messageBody, senderType, senderName, senderRole, isPromo, "", "")
	}

	deliveryStatus := "OUTBOX_SAVED"
	deliveryMode := "OUTBOX_SIMULATED"
	messageID := fmt.Sprintf("scs-outbox-%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(3))
	transportError := ""

	fullSubject := subject
	if ticketNo != "" {
		fullSubject = fmt.Sprintf("[%s] %s", ticketNo, subject)
	}

	if smtpCfg.Configured && strings.TrimSpace(toEmail) != "" {
		addr := fmt.Sprintf("%s:%d", smtpCfg.Host, smtpCfg.Port)
		auth := smtp.PlainAuth("", smtpCfg.User, smtpCfg.Pass, smtpCfg.Host)
		fromDisp := sanitizeEmailHeaderGo(senderName)
		if fromDisp == "" {
			fromDisp = sanitizeEmailHeaderGo(smtpCfg.FromName)
		}
		replyTo := sanitizeEmailHeaderGo(senderEmail)
		if replyTo == "" {
			replyTo = sanitizeEmailHeaderGo(smtpCfg.SupportEmail)
		}
		rawHeaders := strings.Join([]string{
			fmt.Sprintf(`From: "%s" <%s>`, fromDisp, sanitizeEmailHeaderGo(smtpCfg.FromEmail)),
			fmt.Sprintf(`Reply-To: %s`, replyTo),
			fmt.Sprintf(`To: %s`, sanitizeEmailHeaderGo(toEmail)),
			fmt.Sprintf(`Subject: %s`, sanitizeEmailHeaderGo(fullSubject)),
			`MIME-Version: 1.0`,
			`Content-Type: text/html; charset="UTF-8"`,
			``,
			bodyHTML,
		}, "\r\n")
		if err := smtp.SendMail(addr, auth, smtpCfg.FromEmail, []string{toEmail}, []byte(rawHeaders)); err != nil {
			transportError = err.Error()
			deliveryStatus = "OUTBOX_SAVED"
			deliveryMode = "OUTBOX_FALLBACK"
		} else {
			deliveryStatus = "SENT_SMTP"
			deliveryMode = "SMTP_LIVE"
		}
	}

	now := time.Now().UTC().Format(time.RFC3339)
	notifStatus := "QUEUED_OUTBOX"
	if deliveryStatus == "SENT_SMTP" {
		notifStatus = "DELIVERED"
	}
	recName := toName
	if recName == "" {
		recName = toEmail
	}

	persistNotificationLogGo(ctx, db, &notifEntryGo{
		ID:                "notif-email-" + fmt.Sprintf("%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(2)),
		TenantID:          supportRootTenantIDGo,
		Channel:           "EMAIL",
		Target:            "CUSTOMER",
		Recipient:         vaultEncryptField(db, supportRootTenantIDGo, toEmail),
		RecipientName:     vaultEncryptField(db, supportRootTenantIDGo, recName),
		Subject:           fullSubject,
		Message:           vaultEncryptField(db, supportRootTenantIDGo, messageBody),
		Status:            notifStatus,
		Provider:          deliveryMode,
		ProviderMessageID: messageID,
		ErrorMessage:      transportError,
		Category:          campaignType,
		Timestamp:         now,
	})

	if db != nil && campaignType != "CAMPAIGN_PER_RECIPIENT" {
		recJSON, _ := json.Marshal([]map[string]string{{"email": toEmail, "name": toName}})
		sEmail := senderEmail
		if sEmail == "" {
			sEmail = smtpCfg.FromEmail
		}
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO platform_email_campaigns
			(id, campaign_type, audience_segment, template_key, subject, body_html, body_text, sender_type, sender_name, sender_email, recipients_count, recipients_json, delivery_mode, status, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
		`, isPostgresDriverConfigured()),
			fmt.Sprintf("cmp-%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(2)),
			campaignType, audienceSegment, templateKey, fullSubject, bodyHTML, messageBody,
			senderType, senderName, sEmail, string(recJSON), deliveryMode, deliveryStatus, now,
		)
	}

	return supportEmailResultGo{
		DeliveryStatus: deliveryStatus,
		DeliveryMode:   deliveryMode,
		MessageID:      messageID,
		TransportError: transportError,
		SmtpConfigured: smtpCfg.Configured,
	}
}

func scanSupportTicketRowsGo(rows *sql.Rows, db *sql.DB) []supportTicketGo {
	out := make([]supportTicketGo, 0)
	for rows.Next() {
		var t supportTicketGo
		var reqNameEnc, reqEmailEnc, reqPhoneEnc string
		var unreadInt int
		if err := rows.Scan(
			&t.ID, &t.TicketNo, &t.TenantID, &t.CompanyName,
			&reqNameEnc, &reqEmailEnc, &reqPhoneEnc,
			&t.SubjectCategory, &t.SubjectTitle, &t.SourceChannel, &t.Priority, &t.Status,
			&t.AssignedTeamID, &t.AssignedTeamName, &t.AssignedTeamRole,
			&t.LastRepliedByType, &t.LastRepliedByName, &t.LastReplyAt,
			&unreadInt, &t.CreatedAt, &t.UpdatedAt,
		); err == nil {
			t.RequesterName = vaultDecryptField(db, supportRootTenantIDGo, reqNameEnc)
			t.RequesterEmail = vaultDecryptField(db, supportRootTenantIDGo, reqEmailEnc)
			t.RequesterPhone = vaultDecryptField(db, supportRootTenantIDGo, reqPhoneEnc)
			t.UnreadByAdmin = unreadInt == 1
			if t.LastReplyAt == "" {
				t.LastReplyAt = t.CreatedAt
			}
			out = append(out, t)
		}
	}
	return out
}

const supportTicketSelectColsGo = `
	id, ticket_no, COALESCE(tenant_id, 'public-visitor'), COALESCE(company_name, ''),
	requester_name, requester_email, COALESCE(requester_phone, ''),
	subject_category, subject_title, COALESCE(source_channel, 'WEB_FORM'), COALESCE(priority, 'NORMAL'), COALESCE(status, 'OPEN'),
	COALESCE(assigned_team_id, ''), COALESCE(assigned_team_name, ''), COALESCE(assigned_team_role, ''),
	COALESCE(last_replied_by_type, 'CUSTOMER'), COALESCE(last_replied_by_name, ''), COALESCE(last_reply_at, ''),
	COALESCE(unread_by_admin, 0), COALESCE(CAST(created_at AS TEXT), ''), COALESCE(CAST(updated_at AS TEXT), '')
`

func loadSupportTicketByQueryGo(ctx context.Context, db *sql.DB, whereClause string, arg interface{}) *supportTicketGo {
	rows, err := db.QueryContext(ctx, rebindHybridSQL(`SELECT `+supportTicketSelectColsGo+` FROM platform_support_tickets WHERE `+whereClause+` LIMIT 1`, isPostgresDriverConfigured()), arg)
	if err != nil {
		return nil
	}
	defer rows.Close()
	list := scanSupportTicketRowsGo(rows, db)
	if len(list) == 0 {
		return nil
	}
	cp := list[0]
	return &cp
}

func loadSupportMessagesGo(ctx context.Context, db *sql.DB, ticketID string) []supportMessageGo {
	rows, err := db.QueryContext(ctx, rebindHybridSQL(`
		SELECT id, ticket_id, sender_type, sender_name, COALESCE(sender_email, ''), COALESCE(sender_role, ''),
		       COALESCE(team_member_id, ''), message_body, COALESCE(delivery_channel, 'EMAIL_AND_PORTAL'),
		       COALESCE(email_delivery_status, 'NONE'), COALESCE(email_message_id, ''), COALESCE(CAST(created_at AS TEXT), '')
		FROM platform_support_messages WHERE ticket_id = ? ORDER BY created_at ASC
	`, isPostgresDriverConfigured()), ticketID)
	if err != nil {
		return []supportMessageGo{}
	}
	defer rows.Close()
	out := make([]supportMessageGo, 0)
	for rows.Next() {
		var m supportMessageGo
		var sNameEnc, sEmailEnc string
		if scanErr := rows.Scan(
			&m.ID, &m.TicketID, &m.SenderType, &sNameEnc, &sEmailEnc, &m.SenderRole,
			&m.TeamMemberID, &m.MessageBody, &m.DeliveryChannel, &m.EmailDeliveryStatus,
			&m.EmailMessageID, &m.CreatedAt,
		); scanErr == nil {
			m.SenderName = vaultDecryptField(db, supportRootTenantIDGo, sNameEnc)
			m.SenderEmail = vaultDecryptField(db, supportRootTenantIDGo, sEmailEnc)
			out = append(out, m)
		}
	}
	return out
}

func insertSupportMessageGo(ctx context.Context, db *sql.DB, m *supportMessageGo) {
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		INSERT INTO platform_support_messages
		(id, ticket_id, sender_type, sender_name, sender_email, sender_role, team_member_id, message_body, delivery_channel, email_delivery_status, email_message_id, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, isPostgresDriverConfigured()),
		m.ID, m.TicketID, m.SenderType,
		vaultEncryptField(db, supportRootTenantIDGo, m.SenderName),
		vaultEncryptField(db, supportRootTenantIDGo, m.SenderEmail),
		m.SenderRole, m.TeamMemberID, m.MessageBody,
		m.DeliveryChannel, m.EmailDeliveryStatus, m.EmailMessageID, m.CreatedAt,
	)
}

func handleSupportTicketsCollectionGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	switch r.Method {
	case http.MethodGet:
		handleSupportTicketsInboxListGo(w, r)
	case http.MethodPost:
		handleSupportTicketSubmitGo(w, r)
	default:
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
	}
}

func handleSupportTicketSubmitGo(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	var b struct {
		Name            string `json:"name"`
		RequesterName   string `json:"requesterName"`
		Email           string `json:"email"`
		RequesterEmail  string `json:"requesterEmail"`
		Phone           string `json:"phone"`
		RequesterPhone  string `json:"requesterPhone"`
		CompanyName     string `json:"companyName"`
		Company         string `json:"company"`
		Subject         string `json:"subject"`
		SubjectCategory string `json:"subjectCategory"`
		SubjectTitle    string `json:"subjectTitle"`
		Message         string `json:"message"`
		SourceChannel   string `json:"sourceChannel"`
		TenantID        string `json:"tenantId"`
		Priority        string `json:"priority"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	name := strings.TrimSpace(firstNonEmpty(b.Name, b.RequesterName))
	email := strings.ToLower(strings.TrimSpace(firstNonEmpty(b.Email, b.RequesterEmail)))
	phone := strings.TrimSpace(firstNonEmpty(b.Phone, b.RequesterPhone))
	companyName := strings.TrimSpace(firstNonEmpty(b.CompanyName, b.Company))
	subjectCategory := strings.TrimSpace(firstNonEmpty(b.Subject, b.SubjectCategory, "saas-rental"))
	message := strings.TrimSpace(b.Message)
	sourceChannel := strings.ToUpper(strings.TrimSpace(firstNonEmpty(b.SourceChannel, "WEB_FORM")))

	if len(name) < 2 || !strings.Contains(email, "@") || len(message) < 10 {
		writeAPIError(w, http.StatusBadRequest, "VALIDATION_FAILED", "Please provide a valid name, email address, and message (at least 10 characters).")
		return
	}

	tenantID := strings.TrimSpace(firstNonEmpty(b.TenantID, r.Header.Get("X-Tenant-ID"), "public-visitor"))
	if caller, sErr := userFromRequestSession(ctx, db, r); sErr == nil && strings.ToLower(caller.Role) != "super_admin" {
		if caller.TenantID.Valid && strings.TrimSpace(caller.TenantID.String) != "" {
			tenantID = strings.TrimSpace(caller.TenantID.String)
		}
	}

	botCfg := getSupportBotConfigGo(ctx, db)
	ruleTitle, suggestedPrio, replyText := evaluateSupportBotResponseGo(subjectCategory, message, botCfg)
	priority := strings.ToUpper(strings.TrimSpace(b.Priority))
	if priority != "LOW" && priority != "NORMAL" && priority != "HIGH" && priority != "URGENT" {
		priority = suggestedPrio
	}

	nowUTC := time.Now().UTC()
	nowMs := nowUTC.UnixMilli()
	now := nowUTC.Add(-5 * time.Millisecond).Format(time.RFC3339)
	ticketID := fmt.Sprintf("tkt-%d-%s", nowMs, randomHexToken(2))
	ticketNo := fmt.Sprintf("SCS-TKT-%d-%d", nowUTC.Year(), random4DigitCodeGo())
	catLabel := supportSubjectLabelsGo[subjectCategory]
	if catLabel == "" {
		catLabel = "Technical Support"
	}
	subjectTitle := strings.TrimSpace(b.SubjectTitle)
	if subjectTitle == "" {
		subjectTitle = fmt.Sprintf("%s — %s", catLabel, name)
	}

	status := "OPEN"
	lastType := "CUSTOMER"
	lastName := name
	lastReplyAt := now

	senderRole := "Visitor"
	if tenantID != "public-visitor" {
		senderRole = "Client Tenant"
	}
	custMsg := supportMessageGo{
		ID: fmt.Sprintf("msg-%d-c", nowMs), TicketID: ticketID, SenderType: "CUSTOMER",
		SenderName: name, SenderEmail: email, SenderRole: senderRole,
		MessageBody: message, DeliveryChannel: "WEB_PORTAL", EmailDeliveryStatus: "NONE", CreatedAt: now,
	}
	createdMsgs := []supportMessageGo{custMsg}
	var botReply *supportMessageGo
	var emailResult *supportEmailResultGo

	if botCfg.BotEnabled {
		status = "BOT_REPLIED"
		lastType = "AUTO_BOT"
		lastName = botCfg.BotName
		botTime := time.Now().UTC().Format(time.RFC3339)
		lastReplyAt = botTime

		if botCfg.AutoAckEmail {
			resMail := dispatchSupportEmailGo(
				ctx, db, email, name, "Ticket Received: "+catLabel,
				fmt.Sprintf("%s\n\nReference Ticket: %s\nCategory: %s\nPriority: %s\n\nYour original inquiry:\n\"%s\"", replyText, ticketNo, catLabel, priority, message),
				"", ticketNo, "AUTO_BOT", botCfg.BotName, "", "Automated Assistant", "BOT_AUTO_REPLY", "INDIVIDUAL", "bot-auto-ack", false,
			)
			emailResult = &resMail
		}
		delChan := "WEB_PORTAL"
		if botCfg.AutoAckEmail {
			delChan = "EMAIL_AND_PORTAL"
		}
		emStatus := "NONE"
		emID := ""
		if emailResult != nil {
			emStatus = emailResult.DeliveryStatus
			emID = emailResult.MessageID
		}
		bMsg := supportMessageGo{
			ID: fmt.Sprintf("msg-%d-b", time.Now().UTC().UnixMilli()), TicketID: ticketID,
			SenderType: "AUTO_BOT", SenderName: botCfg.BotName,
			SenderEmail: getSupportSmtpConfigGo(ctx, db).SupportEmail,
			SenderRole:  "Automated Assistant · " + ruleTitle,
			MessageBody: replyText, DeliveryChannel: delChan,
			EmailDeliveryStatus: emStatus, EmailMessageID: emID, CreatedAt: botTime,
		}
		botReply = &bMsg
		createdMsgs = append(createdMsgs, bMsg)
	}

	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		INSERT INTO platform_support_tickets
		(id, ticket_no, tenant_id, company_name, requester_name, requester_email, requester_phone, subject_category, subject_title, source_channel, priority, status, assigned_team_id, assigned_team_name, assigned_team_role, last_replied_by_type, last_replied_by_name, last_reply_at, unread_by_admin, is_synced, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', ?, ?, ?, 1, 0, ?, ?)
	`, isPostgresDriverConfigured()),
		ticketID, ticketNo, tenantID, companyName,
		vaultEncryptField(db, supportRootTenantIDGo, name),
		vaultEncryptField(db, supportRootTenantIDGo, email),
		vaultEncryptField(db, supportRootTenantIDGo, phone),
		subjectCategory, subjectTitle, sourceChannel, priority, status,
		lastType, lastName, lastReplyAt, now, lastReplyAt,
	)

	for i := range createdMsgs {
		insertSupportMessageGo(ctx, db, &createdMsgs[i])
	}

	tkt := supportTicketGo{
		ID: ticketID, TicketNo: ticketNo, TenantID: tenantID, CompanyName: companyName,
		RequesterName: name, RequesterEmail: email, RequesterPhone: phone,
		SubjectCategory: subjectCategory, SubjectTitle: subjectTitle, SourceChannel: sourceChannel,
		Priority: priority, Status: status, LastRepliedByType: lastType, LastRepliedByName: lastName,
		LastReplyAt: lastReplyAt, UnreadByAdmin: true, CreatedAt: now, UpdatedAt: lastReplyAt,
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":          true,
		"message":     fmt.Sprintf("Support ticket %s submitted successfully.", ticketNo),
		"ticket":      tkt,
		"messages":    createdMsgs,
		"botReply":    botReply,
		"emailStatus": emailResult,
		"request_id":  requestIDFrom(r),
	})
}

func handleSupportChatGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()

	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	var b struct {
		TicketID        string `json:"ticketId"`
		Name            string `json:"name"`
		Email           string `json:"email"`
		Phone           string `json:"phone"`
		CompanyName     string `json:"companyName"`
		Message         string `json:"message"`
		EscalateToHuman bool   `json:"escalateToHuman"`
		SubjectCategory string `json:"subjectCategory"`
		TenantID        string `json:"tenantId"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	ticketID := strings.TrimSpace(b.TicketID)
	name := strings.TrimSpace(firstNonEmpty(b.Name, "Website Visitor"))
	email := strings.ToLower(strings.TrimSpace(firstNonEmpty(b.Email, "visitor@softcodesolution.local")))
	message := strings.TrimSpace(b.Message)
	subjectCategory := strings.TrimSpace(firstNonEmpty(b.SubjectCategory, "chat-issue"))
	tenantID := strings.TrimSpace(firstNonEmpty(b.TenantID, "public-visitor"))

	if message == "" && !b.EscalateToHuman {
		writeAPIError(w, http.StatusBadRequest, "MISSING_MESSAGE", "Message text is required.")
		return
	}

	botCfg := getSupportBotConfigGo(ctx, db)
	nowMs := time.Now().UTC().UnixMilli()
	now := time.Now().UTC().Add(-5 * time.Millisecond).Format(time.RFC3339)

	var active *supportTicketGo
	if ticketID != "" {
		active = loadSupportTicketByQueryGo(ctx, db, "id = ?", ticketID)
	}
	if active == nil {
		newID := fmt.Sprintf("tkt-%d-%s", nowMs, randomHexToken(2))
		ticketNo := fmt.Sprintf("SCS-CHAT-%d", random4DigitCodeGo())
		prio, st := "NORMAL", "BOT_REPLIED"
		if b.EscalateToHuman {
			prio, st = "HIGH", "OPEN"
		}
		t := supportTicketGo{
			ID: newID, TicketNo: ticketNo, TenantID: tenantID, CompanyName: strings.TrimSpace(b.CompanyName),
			RequesterName: name, RequesterEmail: email, RequesterPhone: strings.TrimSpace(b.Phone),
			SubjectCategory: subjectCategory, SubjectTitle: "Live Chat Support — " + name,
			SourceChannel: "CHAT_WIDGET", Priority: prio, Status: st,
			LastRepliedByType: "CUSTOMER", LastRepliedByName: name, LastReplyAt: now,
			UnreadByAdmin: true, CreatedAt: now, UpdatedAt: now,
		}
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO platform_support_tickets
			(id, ticket_no, tenant_id, company_name, requester_name, requester_email, requester_phone, subject_category, subject_title, source_channel, priority, status, assigned_team_id, assigned_team_name, assigned_team_role, last_replied_by_type, last_replied_by_name, last_reply_at, unread_by_admin, is_synced, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CHAT_WIDGET', ?, ?, '', '', '', ?, ?, ?, 1, 0, ?, ?)
		`, isPostgresDriverConfigured()),
			t.ID, t.TicketNo, t.TenantID, t.CompanyName,
			vaultEncryptField(db, supportRootTenantIDGo, t.RequesterName),
			vaultEncryptField(db, supportRootTenantIDGo, t.RequesterEmail),
			vaultEncryptField(db, supportRootTenantIDGo, t.RequesterPhone),
			t.SubjectCategory, t.SubjectTitle, t.Priority, t.Status,
			t.LastRepliedByType, t.LastRepliedByName, now, now, now,
		)
		active = &t
	}

	if message != "" {
		custMsg := supportMessageGo{
			ID: fmt.Sprintf("msg-%d-%s", nowMs, randomHexToken(2)), TicketID: active.ID,
			SenderType: "CUSTOMER", SenderName: name, SenderEmail: email, SenderRole: "Chat User",
			MessageBody: message, DeliveryChannel: "CHAT_AND_EMAIL", EmailDeliveryStatus: "NONE", CreatedAt: now,
		}
		insertSupportMessageGo(ctx, db, &custMsg)
	}

	humanAssigned := active.LastRepliedByType == "TEAM_MEMBER" || active.LastRepliedByType == "SUPER_ADMIN"
	if b.EscalateToHuman {
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`UPDATE platform_support_tickets SET status = 'OPEN', priority = 'HIGH', unread_by_admin = 1, updated_at = ? WHERE id = ?`, isPostgresDriverConfigured()), now, active.ID)
		escMsg := supportMessageGo{
			ID: fmt.Sprintf("msg-%d-esc", nowMs), TicketID: active.ID,
			SenderType: "AUTO_BOT", SenderName: botCfg.BotName,
			SenderEmail: getSupportSmtpConfigGo(ctx, db).SupportEmail, SenderRole: "Escalation Router",
			MessageBody:     fmt.Sprintf("Escalated to SoftCodeSolution SuperAdmin & Engineering Desk (%s). Any reply from our team will appear right here and will also be emailed to %s.", active.TicketNo, active.RequesterEmail),
			DeliveryChannel: "CHAT_AND_EMAIL", EmailDeliveryStatus: "NONE", CreatedAt: time.Now().UTC().Format(time.RFC3339),
		}
		insertSupportMessageGo(ctx, db, &escMsg)
	} else if botCfg.BotEnabled && botCfg.AutoReplyChat && !humanAssigned && message != "" {
		ruleTitle, _, replyText := evaluateSupportBotResponseGo(subjectCategory, message, botCfg)
		botTime := time.Now().UTC().Format(time.RFC3339)
		botMsg := supportMessageGo{
			ID: fmt.Sprintf("msg-%d-bot", time.Now().UTC().UnixMilli()), TicketID: active.ID,
			SenderType: "AUTO_BOT", SenderName: botCfg.BotName,
			SenderEmail: getSupportSmtpConfigGo(ctx, db).SupportEmail, SenderRole: "Automated Assistant · " + ruleTitle,
			MessageBody: replyText, DeliveryChannel: "CHAT_AND_EMAIL", EmailDeliveryStatus: "NONE", CreatedAt: botTime,
		}
		insertSupportMessageGo(ctx, db, &botMsg)
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`UPDATE platform_support_tickets SET status = 'BOT_REPLIED', last_replied_by_type = 'AUTO_BOT', last_replied_by_name = ?, last_reply_at = ?, unread_by_admin = 1, updated_at = ? WHERE id = ?`, isPostgresDriverConfigured()), botCfg.BotName, botTime, botTime, active.ID)
	} else {
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`UPDATE platform_support_tickets SET unread_by_admin = 1, last_replied_by_type = 'CUSTOMER', last_replied_by_name = ?, last_reply_at = ?, updated_at = ? WHERE id = ?`, isPostgresDriverConfigured()), name, now, now, active.ID)
	}

	updated := loadSupportTicketByQueryGo(ctx, db, "id = ?", active.ID)
	if updated == nil {
		updated = active
	}
	msgs := loadSupportMessagesGo(ctx, db, active.ID)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "ticket": updated, "messages": msgs, "request_id": requestIDFrom(r)})
}

func handleSupportTicketsTrackGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	ticketNo := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("ticketNo")))
	email := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("email")))
	if ticketNo == "" || email == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_PARAMS", "Ticket ID and email address are required.")
		return
	}

	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusNotFound, "DB_UNAVAILABLE", "Ticket storage unavailable.")
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	ticket := loadSupportTicketByQueryGo(ctx, db, "UPPER(ticket_no) = ?", ticketNo)
	if ticket == nil || !strings.EqualFold(strings.TrimSpace(ticket.RequesterEmail), email) {
		writeAPIError(w, http.StatusNotFound, "TICKET_NOT_FOUND", "No matching ticket found for that Ticket ID and email.")
		return
	}
	msgs := loadSupportMessagesGo(ctx, db, ticket.ID)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "ticket": ticket, "messages": msgs, "request_id": requestIDFrom(r)})
}

func handleSupportTicketsPublicReplyGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	var b struct {
		TicketNo string `json:"ticketNo"`
		Email    string `json:"email"`
		Message  string `json:"message"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	ticketNo := strings.ToUpper(strings.TrimSpace(b.TicketNo))
	email := strings.ToLower(strings.TrimSpace(b.Email))
	message := strings.TrimSpace(b.Message)
	if ticketNo == "" || email == "" || len(message) < 2 {
		writeAPIError(w, http.StatusBadRequest, "MISSING_FIELDS", "Ticket ID, email, and reply text are required.")
		return
	}

	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	ticket := loadSupportTicketByQueryGo(ctx, db, "UPPER(ticket_no) = ?", ticketNo)
	if ticket == nil || !strings.EqualFold(strings.TrimSpace(ticket.RequesterEmail), email) {
		writeAPIError(w, http.StatusNotFound, "TICKET_VERIFY_FAILED", "Ticket verification failed.")
		return
	}

	now := time.Now().UTC().Format(time.RFC3339)
	msg := supportMessageGo{
		ID: fmt.Sprintf("msg-%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(2)), TicketID: ticket.ID,
		SenderType: "CUSTOMER", SenderName: ticket.RequesterName, SenderEmail: ticket.RequesterEmail,
		SenderRole: "Customer Follow-up", MessageBody: message, DeliveryChannel: "WEB_PORTAL",
		EmailDeliveryStatus: "NONE", CreatedAt: now,
	}
	insertSupportMessageGo(ctx, db, &msg)

	nextStatus := ticket.Status
	if nextStatus == "RESOLVED" || nextStatus == "CLOSED" {
		nextStatus = "OPEN"
	}
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		UPDATE platform_support_tickets
		SET status = ?, last_replied_by_type = 'CUSTOMER', last_replied_by_name = ?, last_reply_at = ?, unread_by_admin = 1, updated_at = ?
		WHERE id = ?
	`, isPostgresDriverConfigured()), nextStatus, ticket.RequesterName, now, now, ticket.ID)

	updated := loadSupportTicketByQueryGo(ctx, db, "id = ?", ticket.ID)
	msgs := loadSupportMessagesGo(ctx, db, ticket.ID)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "ticket": updated, "messages": msgs, "request_id": requestIDFrom(r)})
}

func handleSupportClientTicketsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, caller, ok := requireAuthSessionGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	isSuper := strings.EqualFold(caller.Role, "super_admin")
	email := strings.ToLower(strings.TrimSpace(caller.Email))
	tenantID := strings.TrimSpace(caller.TenantID.String)
	if isSuper {
		email = strings.ToLower(strings.TrimSpace(r.URL.Query().Get("email")))
		tenantID = strings.TrimSpace(firstNonEmpty(r.URL.Query().Get("tenantId"), r.Header.Get("X-Tenant-ID")))
	}

	rows, err := db.QueryContext(ctx, `SELECT `+supportTicketSelectColsGo+` FROM platform_support_tickets ORDER BY updated_at DESC LIMIT 200`)
	if err != nil {
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tickets": []supportTicketGo{}})
		return
	}
	defer rows.Close()
	all := scanSupportTicketRowsGo(rows, db)
	filtered := make([]supportTicketGo, 0)
	for _, t := range all {
		if tenantID != "" && tenantID != "public-visitor" && tenantID != supportRootTenantIDGo && t.TenantID == tenantID {
			filtered = append(filtered, t)
			continue
		}
		if email != "" && strings.EqualFold(strings.TrimSpace(t.RequesterEmail), email) {
			filtered = append(filtered, t)
		}
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tickets": filtered, "request_id": requestIDFrom(r)})
}

func handleSupportTicketsInboxListGo(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	statusFilter := strings.ToUpper(strings.TrimSpace(firstNonEmpty(r.URL.Query().Get("status"), "ALL")))
	channelFilter := strings.ToUpper(strings.TrimSpace(firstNonEmpty(r.URL.Query().Get("channel"), "ALL")))
	search := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))

	allTickets := make([]supportTicketGo, 0)
	if rows, err := db.QueryContext(ctx, `SELECT `+supportTicketSelectColsGo+` FROM platform_support_tickets ORDER BY updated_at DESC LIMIT 300`); err == nil {
		defer rows.Close()
		allTickets = scanSupportTicketRowsGo(rows, db)
	}

	filtered := make([]supportTicketGo, 0, len(allTickets))
	stats := map[string]int{"total": len(allTickets), "open": 0, "botReplied": 0, "inProgress": 0, "resolved": 0, "unread": 0, "chats": 0}
	for _, t := range allTickets {
		st := strings.ToUpper(t.Status)
		switch st {
		case "OPEN":
			stats["open"]++
		case "BOT_REPLIED":
			stats["botReplied"]++
		case "IN_PROGRESS", "WAITING_CLIENT":
			stats["inProgress"]++
		case "RESOLVED", "CLOSED":
			stats["resolved"]++
		}
		if t.UnreadByAdmin {
			stats["unread"]++
		}
		if strings.EqualFold(t.SourceChannel, "CHAT_WIDGET") {
			stats["chats"]++
		}

		if statusFilter != "ALL" && st != statusFilter {
			continue
		}
		if channelFilter != "ALL" && strings.ToUpper(t.SourceChannel) != channelFilter {
			continue
		}
		if search != "" {
			hay := strings.ToLower(strings.Join([]string{t.TicketNo, t.RequesterName, t.RequesterEmail, t.CompanyName, t.SubjectTitle, t.AssignedTeamName}, " "))
			if !strings.Contains(hay, search) {
				continue
			}
		}
		filtered = append(filtered, t)
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "tickets": filtered, "stats": stats, "request_id": requestIDFrom(r)})
}

func handleSupportTicketItemSubtreeGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	sub := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/support/tickets/"), "/")
	if sub == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_ID", "Ticket ID is required")
		return
	}
	parts := strings.Split(sub, "/")
	id := parts[0]

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	if len(parts) == 1 && r.Method == http.MethodGet {
		existing := loadSupportTicketByQueryGo(ctx, db, "id = ?", id)
		if existing == nil {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Ticket not found")
			return
		}
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`UPDATE platform_support_tickets SET unread_by_admin = 0 WHERE id = ?`, isPostgresDriverConfigured()), id)
		existing.UnreadByAdmin = false
		msgs := loadSupportMessagesGo(ctx, db, id)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "ticket": existing, "messages": msgs, "request_id": requestIDFrom(r)})
		return
	}

	if len(parts) == 2 && parts[1] == "reply" && r.Method == http.MethodPost {
		existing := loadSupportTicketByQueryGo(ctx, db, "id = ?", id)
		if existing == nil {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Ticket not found")
			return
		}
		var b struct {
			Message        string `json:"message"`
			MessageBody    string `json:"messageBody"`
			ResponderType  string `json:"responderType"`
			ResponderName  string `json:"responderName"`
			ResponderRole  string `json:"responderRole"`
			ResponderEmail string `json:"responderEmail"`
			TeamMemberID   string `json:"teamMemberId"`
			InternalNote   bool   `json:"internalNote"`
			SendEmail      *bool  `json:"sendEmail"`
			UpdateStatus   string `json:"updateStatus"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		msgBody := strings.TrimSpace(firstNonEmpty(b.Message, b.MessageBody))
		if msgBody == "" {
			writeAPIError(w, http.StatusBadRequest, "EMPTY_MESSAGE", "Reply message cannot be empty.")
			return
		}

		respType := strings.ToUpper(strings.TrimSpace(b.ResponderType))
		if respType != "SUPER_ADMIN" && respType != "TEAM_MEMBER" && respType != "AUTO_BOT" {
			respType = "SUPER_ADMIN"
		}
		sendEmail := !b.InternalNote
		if !b.InternalNote && b.SendEmail != nil {
			sendEmail = *b.SendEmail
		}

		respName := strings.TrimSpace(b.ResponderName)
		respRole := strings.TrimSpace(b.ResponderRole)
		respEmail := strings.TrimSpace(b.ResponderEmail)
		tmID := strings.TrimSpace(b.TeamMemberID)

		if respType == "TEAM_MEMBER" && tmID != "" {
			var encN, encE, tmR, tmD string
			if db.QueryRowContext(ctx, rebindHybridSQL(`SELECT name, email, role, COALESCE(department, '') FROM platform_team_members WHERE id = ? LIMIT 1`, isPostgresDriverConfigured()), tmID).Scan(&encN, &encE, &tmR, &tmD) == nil {
				if respName == "" {
					respName = vaultDecryptField(db, supportRootTenantIDGo, encN)
				}
				if respEmail == "" {
					respEmail = vaultDecryptField(db, supportRootTenantIDGo, encE)
				}
				if respRole == "" {
					respRole = firstNonEmpty(tmR, tmD)
				}
			} else {
				for _, defTM := range defaultPlatformTeamGo {
					if defTM.ID == tmID {
						if respName == "" {
							respName = defTM.Name
						}
						if respEmail == "" {
							respEmail = defTM.Email
						}
						if respRole == "" {
							respRole = defTM.Role
						}
						break
					}
				}
			}
		}

		if respName == "" {
			switch respType {
			case "AUTO_BOT":
				respName = getSupportBotConfigGo(ctx, db).BotName
			case "TEAM_MEMBER":
				respName = "SoftCode Support Engineer"
			default:
				respName = "SoftCode SuperAdmin"
			}
		}
		if respRole == "" {
			switch respType {
			case "AUTO_BOT":
				respRole = "Automated Assistant"
			case "TEAM_MEMBER":
				respRole = "Support Team"
			default:
				respRole = "Platform SuperAdmin"
			}
		}

		smtpCfg := getSupportSmtpConfigGo(ctx, db)
		var emailRes *supportEmailResultGo
		if sendEmail && existing.RequesterEmail != "" {
			resMail := dispatchSupportEmailGo(
				ctx, db, existing.RequesterEmail, existing.RequesterName, "Re: "+existing.SubjectTitle,
				msgBody, "", existing.TicketNo, respType, respName, firstNonEmpty(respEmail, smtpCfg.SupportEmail),
				respRole, "TICKET_REPLY", "INDIVIDUAL", "ticket-reply", false,
			)
			emailRes = &resMail
		}

		now := time.Now().UTC().Format(time.RFC3339)
		delChan := "WEB_PORTAL"
		if b.InternalNote {
			delChan = "INTERNAL_NOTE"
		} else if sendEmail {
			delChan = "EMAIL_AND_PORTAL"
		}
		roleLabel := respRole
		if b.InternalNote {
			roleLabel += " · Internal Note"
		}
		emStatus, emID := "NONE", ""
		if emailRes != nil {
			emStatus, emID = emailRes.DeliveryStatus, emailRes.MessageID
		}

		msgObj := supportMessageGo{
			ID: fmt.Sprintf("msg-%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(2)), TicketID: existing.ID,
			SenderType: respType, SenderName: respName, SenderEmail: firstNonEmpty(respEmail, smtpCfg.SupportEmail),
			SenderRole: roleLabel, TeamMemberID: tmID, MessageBody: msgBody,
			DeliveryChannel: delChan, EmailDeliveryStatus: emStatus, EmailMessageID: emID, CreatedAt: now,
		}
		insertSupportMessageGo(ctx, db, &msgObj)

		nextStatus := strings.ToUpper(strings.TrimSpace(b.UpdateStatus))
		switch nextStatus {
		case "OPEN", "BOT_REPLIED", "IN_PROGRESS", "WAITING_CLIENT", "RESOLVED", "CLOSED":
		default:
			if b.InternalNote {
				nextStatus = existing.Status
			} else {
				nextStatus = "IN_PROGRESS"
			}
		}
		nextAssID := firstNonEmpty(tmID, existing.AssignedTeamID)
		nextAssName, nextAssRole := existing.AssignedTeamName, existing.AssignedTeamRole
		if respType == "TEAM_MEMBER" {
			nextAssName, nextAssRole = respName, respRole
		}
		lastType, lastName := respType, respName
		if b.InternalNote {
			lastType, lastName = existing.LastRepliedByType, existing.LastRepliedByName
		}

		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			UPDATE platform_support_tickets
			SET status = ?, assigned_team_id = ?, assigned_team_name = ?, assigned_team_role = ?,
			    last_replied_by_type = ?, last_replied_by_name = ?, last_reply_at = ?, unread_by_admin = 0, updated_at = ?
			WHERE id = ?
		`, isPostgresDriverConfigured()), nextStatus, nextAssID, nextAssName, nextAssRole, lastType, lastName, now, now, existing.ID)

		updated := loadSupportTicketByQueryGo(ctx, db, "id = ?", existing.ID)
		msgs := loadSupportMessagesGo(ctx, db, existing.ID)
		outMsg := fmt.Sprintf("Reply posted to ticket thread and queued in Email Outbox for %s as %s.", existing.RequesterEmail, respName)
		if b.InternalNote {
			outMsg = "Internal note added to ticket thread."
		} else if emailRes != nil && emailRes.DeliveryStatus == "SENT_SMTP" {
			outMsg = fmt.Sprintf("Reply posted and live email delivered to %s as %s.", existing.RequesterEmail, respName)
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok": true, "message": outMsg, "ticket": updated, "messages": msgs, "emailStatus": emailRes, "request_id": requestIDFrom(r),
		})
		return
	}

	if len(parts) == 2 && parts[1] == "status" && r.Method == http.MethodPut {
		existing := loadSupportTicketByQueryGo(ctx, db, "id = ?", id)
		if existing == nil {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Ticket not found")
			return
		}
		var b struct {
			Status           string  `json:"status"`
			Priority         string  `json:"priority"`
			AssignedTeamID   *string `json:"assignedTeamId"`
			AssignedTeamName *string `json:"assignedTeamName"`
			AssignedTeamRole *string `json:"assignedTeamRole"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		status := strings.ToUpper(strings.TrimSpace(firstNonEmpty(b.Status, existing.Status)))
		prio := strings.ToUpper(strings.TrimSpace(firstNonEmpty(b.Priority, existing.Priority)))
		aID := existing.AssignedTeamID
		if b.AssignedTeamID != nil {
			aID = *b.AssignedTeamID
		}
		aName := existing.AssignedTeamName
		if b.AssignedTeamName != nil {
			aName = *b.AssignedTeamName
		}
		aRole := existing.AssignedTeamRole
		if b.AssignedTeamRole != nil {
			aRole = *b.AssignedTeamRole
		}
		now := time.Now().UTC().Format(time.RFC3339)

		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			UPDATE platform_support_tickets
			SET status = ?, priority = ?, assigned_team_id = ?, assigned_team_name = ?, assigned_team_role = ?, unread_by_admin = 0, updated_at = ?
			WHERE id = ?
		`, isPostgresDriverConfigured()), status, prio, aID, aName, aRole, now, id)

		updated := loadSupportTicketByQueryGo(ctx, db, "id = ?", id)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "ticket": updated, "request_id": requestIDFrom(r)})
		return
	}

	writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Unsupported method or path")
}

func handleSupportBotConfigGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	switch r.Method {
	case http.MethodGet:
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "config": getSupportBotConfigGo(ctx, db), "request_id": requestIDFrom(r)})
	case http.MethodPut:
		cur := getSupportBotConfigGo(ctx, db)
		var b struct {
			BotEnabled    *bool              `json:"botEnabled"`
			AutoAckEmail  *bool              `json:"autoAckEmail"`
			AutoReplyChat *bool              `json:"autoReplyChat"`
			BotName       string             `json:"botName"`
			BotSignature  *string            `json:"botSignature"`
			SLAMinutes    int                `json:"slaMinutes"`
			Rules         []supportBotRuleGo `json:"rules"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		if b.BotEnabled != nil {
			cur.BotEnabled = *b.BotEnabled
		}
		if b.AutoAckEmail != nil {
			cur.AutoAckEmail = *b.AutoAckEmail
		}
		if b.AutoReplyChat != nil {
			cur.AutoReplyChat = *b.AutoReplyChat
		}
		if strings.TrimSpace(b.BotName) != "" {
			cur.BotName = strings.TrimSpace(b.BotName)
		}
		if b.BotSignature != nil {
			cur.BotSignature = strings.TrimSpace(*b.BotSignature)
		}
		if b.SLAMinutes > 0 {
			cur.SLAMinutes = b.SLAMinutes
		}
		if len(b.Rules) > 0 {
			cur.Rules = b.Rules
		}
		rulesJSON, _ := json.Marshal(cur.Rules)
		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO platform_support_bot_config
			(id, bot_enabled, auto_ack_email, auto_reply_chat, bot_name, bot_signature, sla_minutes, rules_json, updated_at)
			VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO UPDATE SET
				bot_enabled = EXCLUDED.bot_enabled,
				auto_ack_email = EXCLUDED.auto_ack_email,
				auto_reply_chat = EXCLUDED.auto_reply_chat,
				bot_name = EXCLUDED.bot_name,
				bot_signature = EXCLUDED.bot_signature,
				sla_minutes = EXCLUDED.sla_minutes,
				rules_json = EXCLUDED.rules_json,
				updated_at = EXCLUDED.updated_at
		`, isPostgresDriverConfigured()), boolToInt(cur.BotEnabled), boolToInt(cur.AutoAckEmail), boolToInt(cur.AutoReplyChat), cur.BotName, cur.BotSignature, cur.SLAMinutes, string(rulesJSON), time.Now().UTC().Format(time.RFC3339))

		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "message": "Auto-Bot rules saved and active.", "config": cur, "request_id": requestIDFrom(r)})
	default:
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET and PUT are allowed")
	}
}

func handleSupportCampaignsListGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET is allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	campaigns := make([]map[string]interface{}, 0)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, campaign_type, audience_segment, template_key, subject, body_html, body_text,
		       sender_type, sender_name, sender_email, COALESCE(recipients_count, 1), COALESCE(recipients_json, '[]'),
		       delivery_mode, status, COALESCE(CAST(created_at AS TEXT), '')
		FROM platform_email_campaigns ORDER BY created_at DESC LIMIT 100
	`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var id, cType, seg, tpl, subj, bHtml, bText, sType, sName, sEmail, recJSON, delMode, st, cAt string
			var rCnt int
			if rows.Scan(&id, &cType, &seg, &tpl, &subj, &bHtml, &bText, &sType, &sName, &sEmail, &rCnt, &recJSON, &delMode, &st, &cAt) == nil {
				var recs []interface{}
				if json.Unmarshal([]byte(recJSON), &recs) != nil || recs == nil {
					recs = []interface{}{}
				}
				campaigns = append(campaigns, map[string]interface{}{
					"id": id, "campaignType": cType, "audienceSegment": seg, "templateKey": tpl,
					"subject": subj, "bodyHtml": bHtml, "bodyText": bText,
					"senderType": sType, "senderName": sName, "senderEmail": sEmail,
					"recipientsCount": rCnt, "recipients": recs,
					"deliveryMode": delMode, "status": st, "createdAt": cAt,
				})
			}
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok": true, "campaigns": campaigns, "smtpConfigured": getSupportSmtpConfigGo(ctx, db).Configured, "request_id": requestIDFrom(r),
	})
}

func handleSupportCampaignsSendGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	var b struct {
		CampaignType       string `json:"campaignType"`
		AudienceSegment    string `json:"audienceSegment"`
		TemplateKey        string `json:"templateKey"`
		Subject            string `json:"subject"`
		BodyText           string `json:"bodyText"`
		SenderType         string `json:"senderType"`
		SenderName         string `json:"senderName"`
		SenderEmail        string `json:"senderEmail"`
		CTALabel           string `json:"ctaLabel"`
		CTAUrl             string `json:"ctaUrl"`
		VerticalFilter     string `json:"verticalFilter"`
		DirectEmail        string `json:"directEmail"`
		DirectName         string `json:"directName"`
		FallbackRecipients []struct {
			Email string `json:"email"`
			Name  string `json:"name"`
		} `json:"fallbackRecipients"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&b); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	smtpCfg := getSupportSmtpConfigGo(ctx, db)
	cType := strings.ToUpper(strings.TrimSpace(firstNonEmpty(b.CampaignType, "PROMO_CAMPAIGN")))
	seg := strings.ToUpper(strings.TrimSpace(firstNonEmpty(b.AudienceSegment, "INDIVIDUAL")))
	tpl := strings.TrimSpace(firstNonEmpty(b.TemplateKey, "custom"))
	subj := strings.TrimSpace(b.Subject)
	bodyText := strings.TrimSpace(b.BodyText)
	sType := strings.ToUpper(strings.TrimSpace(firstNonEmpty(b.SenderType, "SUPER_ADMIN")))
	sName := strings.TrimSpace(firstNonEmpty(b.SenderName, "SoftCode SuperAdmin"))
	sEmail := strings.TrimSpace(firstNonEmpty(b.SenderEmail, smtpCfg.FromEmail))
	vertFilter := strings.ToLower(strings.TrimSpace(b.VerticalFilter))

	if subj == "" || bodyText == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_CONTENT", "Email subject and body content are required.")
		return
	}

	type recipientItem struct {
		Email string `json:"email"`
		Name  string `json:"name"`
	}
	recipients := make([]recipientItem, 0)
	if seg == "INDIVIDUAL" {
		dEmail := strings.ToLower(strings.TrimSpace(b.DirectEmail))
		if dEmail == "" || !strings.Contains(dEmail, "@") {
			writeAPIError(w, http.StatusBadRequest, "INVALID_EMAIL", "Please provide a valid recipient email address.")
			return
		}
		dName := strings.TrimSpace(b.DirectName)
		if dName == "" {
			dName = strings.Split(dEmail, "@")[0]
		}
		recipients = append(recipients, recipientItem{Email: dEmail, Name: dName})
	} else {
		if rows, err := db.QueryContext(ctx, `SELECT tenant_id, full_name, email, COALESCE(company_name, ''), COALESCE(business_type, ''), COALESCE(is_synced, 0) FROM local_tenants ORDER BY created_at DESC`); err == nil {
			defer rows.Close()
			for rows.Next() {
				var tid, fnEnc, emEnc, comp, bType string
				var synced int
				if rows.Scan(&tid, &fnEnc, &emEnc, &comp, &bType, &synced) == nil {
					decEmail := vaultDecryptField(db, tid, emEnc)
					decName := vaultDecryptField(db, tid, fnEnc)
					st := "PENDING"
					if synced == 1 {
						st = "APPROVED"
					}
					if seg == "APPROVED_CLIENTS" && st != "APPROVED" {
						continue
					}
					if seg == "PENDING_LEADS" && st != "PENDING" {
						continue
					}
					if seg == "SPECIFIC_VERTICAL" && vertFilter != "" && strings.ToLower(bType) != vertFilter {
						continue
					}
					if strings.Contains(decEmail, "@") {
						recipients = append(recipients, recipientItem{Email: decEmail, Name: firstNonEmpty(decName, comp, "Partner")})
					}
				}
			}
		}
		if len(recipients) == 0 {
			for _, fb := range b.FallbackRecipients {
				if strings.Contains(fb.Email, "@") {
					recipients = append(recipients, recipientItem{Email: strings.TrimSpace(fb.Email), Name: firstNonEmpty(fb.Name, fb.Email)})
				}
			}
		}
	}

	if len(recipients) == 0 {
		writeAPIError(w, http.StatusBadRequest, "NO_RECIPIENTS", "No matching recipients found for this audience segment. Try Individual Email or register/select clients.")
		return
	}

	sentSMTP := 0
	lastMode := "OUTBOX_SIMULATED"
	sRole := "Executive Administration"
	if sType == "TEAM_MEMBER" {
		sRole = "Campaign Team"
	}
	for _, rec := range recipients {
		resMail := dispatchSupportEmailGo(ctx, db, rec.Email, rec.Name, subj, bodyText, "", "", sType, sName, sEmail, sRole, "CAMPAIGN_PER_RECIPIENT", seg, tpl, cType == "PROMO_CAMPAIGN")
		if resMail.DeliveryStatus == "SENT_SMTP" {
			sentSMTP++
		}
		lastMode = resMail.DeliveryMode
	}

	now := time.Now().UTC().Format(time.RFC3339)
	cmpID := fmt.Sprintf("cmp-%d-%s", time.Now().UTC().UnixMilli(), randomHexToken(2))
	sampleHTML := buildSupportBrandedEmailHTMLGo(subj, recipients[0].Name, "", bodyText, sType, sName, sRole, cType == "PROMO_CAMPAIGN", b.CTALabel, b.CTAUrl)
	status, delMode := "OUTBOX_SAVED", lastMode
	if sentSMTP > 0 {
		status, delMode = "SENT_SMTP", "SMTP_LIVE"
	}
	recJSON, _ := json.Marshal(recipients)
	_, _ = db.ExecContext(ctx, rebindHybridSQL(`
		INSERT INTO platform_email_campaigns
		(id, campaign_type, audience_segment, template_key, subject, body_html, body_text, sender_type, sender_name, sender_email, recipients_count, recipients_json, delivery_mode, status, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, isPostgresDriverConfigured()), cmpID, cType, seg, tpl, subj, sampleHTML, bodyText, sType, sName, sEmail, len(recipients), string(recJSON), delMode, status, now)

	msg := fmt.Sprintf("Campaign prepared & logged in Outbox for %d recipient(s) as %s. Configure SMTP credentials for live external inbox delivery.", len(recipients), sName)
	if sentSMTP > 0 {
		msg = fmt.Sprintf("Delivered live SMTP email to %d/%d recipient(s) as %s.", sentSMTP, len(recipients), sName)
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok": true, "message": msg,
		"campaign": map[string]interface{}{
			"id": cmpID, "campaignType": cType, "audienceSegment": seg, "templateKey": tpl,
			"subject": subj, "bodyHtml": sampleHTML, "bodyText": bodyText,
			"senderType": sType, "senderName": sName, "senderEmail": sEmail,
			"recipientsCount": len(recipients), "recipients": recipients,
			"deliveryMode": delMode, "status": status, "createdAt": now,
		},
		"request_id": requestIDFrom(r),
	})
}

func handleSupportSmtpSettingsGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	switch r.Method {
	case http.MethodGet:
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "settings": getSupportSmtpConfigGo(ctx, db), "request_id": requestIDFrom(r)})
	case http.MethodPut:
		cur := getSupportSmtpConfigGo(ctx, db)
		var b struct {
			SmtpHost     *string `json:"smtpHost"`
			SmtpPort     *int    `json:"smtpPort"`
			SmtpUser     *string `json:"smtpUser"`
			SmtpPass     *string `json:"smtpPass"`
			SmtpSecure   *bool   `json:"smtpSecure"`
			FromEmail    *string `json:"fromEmail"`
			FromName     *string `json:"fromName"`
			SupportEmail *string `json:"supportEmail"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		if b.SmtpHost != nil {
			cur.Host = strings.TrimSpace(*b.SmtpHost)
		}
		if b.SmtpPort != nil && *b.SmtpPort > 0 {
			cur.Port = *b.SmtpPort
		}
		if b.SmtpUser != nil {
			cur.User = strings.TrimSpace(*b.SmtpUser)
		}
		if b.SmtpPass != nil && strings.TrimSpace(*b.SmtpPass) != "" {
			cur.Pass = *b.SmtpPass
		}
		if b.SmtpSecure != nil {
			cur.Secure = *b.SmtpSecure
		}
		if b.FromEmail != nil {
			cur.FromEmail = strings.TrimSpace(*b.FromEmail)
		}
		if b.FromName != nil {
			cur.FromName = strings.TrimSpace(*b.FromName)
		}
		if b.SupportEmail != nil {
			cur.SupportEmail = strings.TrimSpace(*b.SupportEmail)
		}
		passEnc := ""
		if cur.Pass != "" {
			passEnc = vaultEncryptField(db, supportRootTenantIDGo, cur.Pass)
		}

		_, _ = db.ExecContext(ctx, rebindHybridSQL(`
			INSERT INTO platform_smtp_settings
			(id, smtp_host, smtp_port, smtp_user, smtp_pass_enc, smtp_secure, from_email, from_name, support_email, updated_at)
			VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO UPDATE SET
				smtp_host = EXCLUDED.smtp_host,
				smtp_port = EXCLUDED.smtp_port,
				smtp_user = EXCLUDED.smtp_user,
				smtp_pass_enc = EXCLUDED.smtp_pass_enc,
				smtp_secure = EXCLUDED.smtp_secure,
				from_email = EXCLUDED.from_email,
				from_name = EXCLUDED.from_name,
				support_email = EXCLUDED.support_email,
				updated_at = EXCLUDED.updated_at
		`, isPostgresDriverConfigured()), cur.Host, cur.Port, cur.User, passEnc, boolToInt(cur.Secure), cur.FromEmail, cur.FromName, cur.SupportEmail, time.Now().UTC().Format(time.RFC3339))

		upd := getSupportSmtpConfigGo(ctx, db)
		msg := "SMTP settings saved (add SMTP password to enable live outbound email delivery)."
		if upd.Configured {
			msg = "SMTP credentials encrypted & saved. Live email dispatch enabled."
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "message": msg, "configured": upd.Configured, "request_id": requestIDFrom(r)})
	default:
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only GET and PUT are allowed")
	}
}

func handleSupportSmtpTestGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Only POST is allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	ensureSupportSchemaGo(ctx, db)

	var b struct {
		ToEmail string `json:"toEmail"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&b)
	}
	toEmail := strings.TrimSpace(firstNonEmpty(b.ToEmail, getSupportSmtpConfigGo(ctx, db).SupportEmail, "support@softcodesolution.com"))

	resMail := dispatchSupportEmailGo(
		ctx, db, toEmail, "SoftCode Admin", "SoftCodeSolution SMTP Diagnostic Test",
		"This is a live SMTP verification message sent from your SoftCodeSolution SuperAdmin Support & Communications Desk.",
		"", "", "SUPER_ADMIN", "SoftCode SuperAdmin", "", "Platform Administrator", "SMTP_DIAGNOSTIC", "INDIVIDUAL", "smtp-test", false,
	)
	msg := fmt.Sprintf("No SMTP password configured yet — diagnostic email logged in Outbox for %s.", toEmail)
	if resMail.DeliveryStatus == "SENT_SMTP" {
		msg = fmt.Sprintf("Live SMTP handshake succeeded! Test email delivered to %s.", toEmail)
	} else if resMail.TransportError != "" {
		msg = fmt.Sprintf("SMTP connection warning (%s). Saved to Email Outbox.", resMail.TransportError)
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok": true, "deliveryStatus": resMail.DeliveryStatus, "smtpConfigured": resMail.SmtpConfigured, "message": msg, "request_id": requestIDFrom(r),
	})
}
