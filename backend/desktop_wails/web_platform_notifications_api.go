package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/smtp"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var nonDigitPhoneRegexGo = regexp.MustCompile(`\D+`)

type notifEntryGo struct {
	ID                string  `json:"id"`
	TenantID          string  `json:"tenantId"`
	BatchID           string  `json:"batchId,omitempty"`
	Channel           string  `json:"channel"`
	Target            string  `json:"target"`
	Recipient         string  `json:"recipient"`
	RecipientName     string  `json:"recipientName"`
	Subject           string  `json:"subject"`
	Message           string  `json:"message"`
	Status            string  `json:"status"`
	Provider          string  `json:"provider"`
	ProviderMessageID string  `json:"providerMessageId,omitempty"`
	ErrorMessage      string  `json:"errorMessage,omitempty"`
	Category          string  `json:"category"`
	WhatsappURL       string  `json:"whatsappUrl,omitempty"`
	StudentID         string  `json:"studentId,omitempty"`
	Amount            float64 `json:"amount,omitempty"`
	Timestamp         string  `json:"timestamp"`
}

type notifDispatchResultGo struct {
	OK         bool
	HTTPStatus int
	Code       string
	Message    string
	Entry      *notifEntryGo
}

func getSafeNotifEnvGo(name string) string {
	return strings.TrimSpace(os.Getenv(name))
}

func isLocalNotifHostGo(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if i := strings.Index(h, ":"); i > 0 && !strings.HasPrefix(h, "[") {
		h = h[:i]
	}
	return h == "127.0.0.1" || h == "localhost" || h == "::1" || h == "[::1]"
}

func isPrivateNotifHostGo(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if i := strings.Index(h, ":"); i > 0 && !strings.HasPrefix(h, "[") {
		h = h[:i]
	}
	if h == "" || h == "metadata.google.internal" || strings.HasSuffix(h, ".internal") {
		return true
	}
	if strings.HasPrefix(h, "169.254.") || strings.HasPrefix(h, "10.") || strings.HasPrefix(h, "192.168.") || strings.HasPrefix(h, "0.") {
		return true
	}
	if strings.HasPrefix(h, "172.") {
		parts := strings.Split(h, ".")
		if len(parts) >= 2 {
			if oct, err := strconv.Atoi(parts[1]); err == nil && oct >= 16 && oct <= 31 {
				return true
			}
		}
	}
	return false
}

func validateNotifGatewayURLGo(rawURL, fallbackURL string) (string, error) {
	candidate := strings.TrimSpace(rawURL)
	if candidate == "" {
		candidate = strings.TrimSpace(fallbackURL)
	}
	if candidate == "" {
		return "", fmt.Errorf("gateway URL is empty")
	}
	parsed, err := url.Parse(candidate)
	if err != nil || parsed.Host == "" {
		return "", fmt.Errorf("gateway URL is malformed")
	}
	loopback := isLocalNotifHostGo(parsed.Hostname())
	if parsed.Scheme != "https" && !(parsed.Scheme == "http" && loopback) {
		return "", fmt.Errorf("gateway URL must use HTTPS")
	}
	if !loopback && isPrivateNotifHostGo(parsed.Hostname()) {
		return "", fmt.Errorf("gateway URL points to blocked private or metadata host")
	}
	return strings.TrimRight(parsed.String(), "/"), nil
}

func normalizeNotifPhoneGo(raw string) (e164 string, digits string, err error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || strings.Contains(trimmed, "@") {
		return "", "", fmt.Errorf("recipient phone number is invalid")
	}
	d := nonDigitPhoneRegexGo.ReplaceAllString(trimmed, "")
	if d == "" {
		return "", "", fmt.Errorf("recipient phone number contains no digits")
	}
	if strings.HasPrefix(d, "00") {
		d = d[2:]
	} else if strings.HasPrefix(d, "03") && len(d) == 11 {
		d = "92" + d[1:]
	} else if strings.HasPrefix(d, "0") && len(d) >= 10 && len(d) <= 11 {
		d = "92" + d[1:]
	}
	if len(d) < 7 || len(d) > 15 {
		return "", "", fmt.Errorf("recipient phone number must contain 7 to 15 E.164 digits")
	}
	return "+" + d, d, nil
}

func randomNotifHexGo(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func getNotificationProviderStatusGo() map[string]interface{} {
	waToken := getSafeNotifEnvGo("WHATSAPP_CLOUD_ACCESS_TOKEN")
	waPhoneID := getSafeNotifEnvGo("WHATSAPP_PHONE_NUMBER_ID")
	waAPIVersion := getSafeNotifEnvGo("WHATSAPP_API_VERSION")
	if waAPIVersion == "" {
		waAPIVersion = "v21.0"
	}
	waVerify := getSafeNotifEnvGo("WHATSAPP_WEBHOOK_VERIFY_TOKEN")
	waSecret := getSafeNotifEnvGo("WHATSAPP_APP_SECRET")

	twilioSid := getSafeNotifEnvGo("TWILIO_ACCOUNT_SID")
	twilioAuth := getSafeNotifEnvGo("TWILIO_AUTH_TOKEN")
	twilioFrom := getSafeNotifEnvGo("TWILIO_FROM_NUMBER")
	twilioOK := twilioSid != "" && twilioAuth != "" && twilioFrom != ""

	smsURL := getSafeNotifEnvGo("SMS_GATEWAY_URL")
	_, smsURLErr := validateNotifGatewayURLGo(smsURL, "")
	customSMSOK := smsURL != "" && smsURLErr == nil

	smsProvider := "none"
	if twilioOK {
		smsProvider = "twilio_sms"
	} else if customSMSOK {
		smsProvider = "custom_sms_gateway"
	}

	smtpHost := getSafeNotifEnvGo("SMTP_HOST")
	smtpUser := getSafeNotifEnvGo("SMTP_USER")
	smtpPass := getSafeNotifEnvGo("SMTP_PASS")
	smtpFrom := getSafeNotifEnvGo("SMTP_FROM")
	if smtpFrom == "" {
		smtpFrom = smtpUser
	}

	return map[string]interface{}{
		"whatsapp": map[string]interface{}{
			"configured":              waToken != "" && waPhoneID != "",
			"provider":                "meta_whatsapp_cloud",
			"apiVersion":              waAPIVersion,
			"phoneNumberIdConfigured": waPhoneID != "",
			"webhookVerifyConfigured": waVerify != "" && waSecret != "",
		},
		"sms": map[string]interface{}{
			"configured":       twilioOK || customSMSOK,
			"provider":         smsProvider,
			"senderConfigured": twilioFrom != "" || getSafeNotifEnvGo("SMS_SENDER_ID") != "",
		},
		"email": map[string]interface{}{
			"configured":     smtpHost != "" && smtpUser != "" && smtpPass != "",
			"provider":       "smtp_nodemailer",
			"fromConfigured": smtpFrom != "",
		},
	}
}

func persistNotificationLogGo(ctx context.Context, db *sql.DB, entry *notifEntryGo) {
	if db == nil || entry == nil {
		return
	}
	_, _ = db.ExecContext(ctx, `
		INSERT INTO platform_notification_logs
		(id, tenant_id, batch_id, channel, target, recipient, recipient_name, subject, message, status, provider, provider_message_id, error_message, category, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
		ON CONFLICT (id) DO UPDATE SET
			status = excluded.status,
			provider = excluded.provider,
			provider_message_id = excluded.provider_message_id,
			error_message = excluded.error_message
	`,
		entry.ID, entry.TenantID, entry.BatchID, entry.Channel, entry.Target,
		entry.Recipient, entry.RecipientName, entry.Subject, entry.Message,
		entry.Status, entry.Provider, entry.ProviderMessageID, entry.ErrorMessage,
		entry.Category, entry.Timestamp,
	)
}

func dispatchNotificationMessageGo(
	ctx context.Context,
	db *sql.DB,
	channel, target, tenantID, batchID, recipient, recipientName, subject, message, category, templateName, templateLang, whatsappURL, studentID string,
	amount float64,
) notifDispatchResultGo {
	normChannel := strings.ToUpper(strings.TrimSpace(channel))
	if normChannel == "" {
		normChannel = "WHATSAPP"
	}
	normTarget := strings.ToUpper(strings.TrimSpace(target))
	if normTarget == "" {
		normTarget = "CUSTOMER"
	}
	cleanRecipient := strings.TrimSpace(recipient)
	cleanName := strings.TrimSpace(recipientName)
	if cleanName == "" {
		cleanName = "Subscriber"
	}
	cleanMessage := strings.TrimSpace(message)
	cleanSubject := strings.TrimSpace(subject)
	if cleanSubject == "" {
		cleanSubject = normChannel + " Message Alert"
	}
	cleanTenant := strings.TrimSpace(tenantID)
	if cleanTenant == "" {
		cleanTenant = "tenant-root-platform"
	}

	if normChannel != "WHATSAPP" && normChannel != "SMS" && normChannel != "EMAIL" {
		return notifDispatchResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "INVALID_CHANNEL", Message: "Channel must be WHATSAPP, SMS, or EMAIL."}
	}
	if cleanMessage == "" {
		return notifDispatchResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "INVALID_MESSAGE", Message: "Message content is required."}
	}

	normalizedRecipient := cleanRecipient
	phoneDigits := ""
	if normChannel == "EMAIL" {
		if !checkoutEmailRegexGo.MatchString(cleanRecipient) {
			return notifDispatchResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "INVALID_RECIPIENT", Message: "A valid recipient email address is required."}
		}
		normalizedRecipient = strings.ToLower(cleanRecipient)
	} else {
		e164, d, err := normalizeNotifPhoneGo(cleanRecipient)
		if err != nil {
			return notifDispatchResultGo{OK: false, HTTPStatus: http.StatusBadRequest, Code: "INVALID_RECIPIENT", Message: err.Error()}
		}
		normalizedRecipient = e164
		phoneDigits = d
	}

	nowIso := time.Now().UTC().Format(time.RFC3339)
	logID := fmt.Sprintf("notif-%d-%s", time.Now().UnixMilli(), randomNotifHexGo(3))
	status := "FAILED"
	provider := "none"
	providerMsgID := ""
	errorMsg := ""
	errCode := "DISPATCH_FAILED"
	httpStatus := http.StatusInternalServerError

	client := &http.Client{Timeout: 12 * time.Second}

	switch normChannel {
	case "WHATSAPP":
		provider = "meta_whatsapp_cloud"
		token := getSafeNotifEnvGo("WHATSAPP_CLOUD_ACCESS_TOKEN")
		phoneNumberID := getSafeNotifEnvGo("WHATSAPP_PHONE_NUMBER_ID")
		apiVer := getSafeNotifEnvGo("WHATSAPP_API_VERSION")
		if apiVer == "" {
			apiVer = "v21.0"
		}
		baseURL, urlErr := validateNotifGatewayURLGo(getSafeNotifEnvGo("WHATSAPP_GRAPH_BASE_URL"), "https://graph.facebook.com")
		if token == "" || phoneNumberID == "" {
			httpStatus = http.StatusServiceUnavailable
			errCode = "PROVIDER_NOT_CONFIGURED"
			errorMsg = "WhatsApp Cloud API is not configured (set WHATSAPP_CLOUD_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID)."
		} else if urlErr != nil {
			httpStatus = http.StatusInternalServerError
			errCode = "INVALID_PROVIDER_CONFIG"
			errorMsg = urlErr.Error()
		} else {
			endpoint := fmt.Sprintf("%s/%s/%s/messages", baseURL, url.PathEscape(apiVer), url.PathEscape(phoneNumberID))
			var bodyPayload map[string]interface{}
			if strings.TrimSpace(templateName) != "" {
				lang := strings.TrimSpace(templateLang)
				if lang == "" {
					lang = "en_US"
				}
				bodyPayload = map[string]interface{}{
					"messaging_product": "whatsapp",
					"recipient_type":    "individual",
					"to":                phoneDigits,
					"type":              "template",
					"template": map[string]interface{}{
						"name":     strings.TrimSpace(templateName),
						"language": map[string]interface{}{"code": lang},
					},
				}
			} else {
				bodyPayload = map[string]interface{}{
					"messaging_product": "whatsapp",
					"recipient_type":    "individual",
					"to":                phoneDigits,
					"type":              "text",
					"text":              map[string]interface{}{"preview_url": false, "body": cleanMessage},
				}
			}
			rawJSON, _ := json.Marshal(bodyPayload)
			req, _ := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(rawJSON))
			req.Header.Set("Authorization", "Bearer "+token)
			req.Header.Set("Content-Type", "application/json")
			resp, err := client.Do(req)
			if err != nil {
				httpStatus = http.StatusBadGateway
				errCode = "PROVIDER_DELIVERY_FAILED"
				errorMsg = "WhatsApp Cloud API transport error: " + err.Error()
			} else {
				respBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
				_ = resp.Body.Close()
				var parsed struct {
					Messages []struct {
						ID string `json:"id"`
					} `json:"messages"`
					Error *struct {
						Message string `json:"message"`
					} `json:"error"`
					Message string `json:"message"`
				}
				_ = json.Unmarshal(respBytes, &parsed)
				if resp.StatusCode >= 200 && resp.StatusCode < 300 && len(parsed.Messages) > 0 && parsed.Messages[0].ID != "" {
					status = "SENT"
					providerMsgID = parsed.Messages[0].ID
					httpStatus = http.StatusOK
					errCode = ""
					errorMsg = ""
				} else {
					httpStatus = http.StatusBadGateway
					errCode = "PROVIDER_DELIVERY_FAILED"
					msg := fmt.Sprintf("HTTP %d", resp.StatusCode)
					if parsed.Error != nil && parsed.Error.Message != "" {
						msg = parsed.Error.Message
					} else if parsed.Message != "" {
						msg = parsed.Message
					}
					errorMsg = "WhatsApp Cloud API rejected message: " + msg
				}
			}
		}

	case "SMS":
		twilioSid := getSafeNotifEnvGo("TWILIO_ACCOUNT_SID")
		twilioAuth := getSafeNotifEnvGo("TWILIO_AUTH_TOKEN")
		twilioFrom := getSafeNotifEnvGo("TWILIO_FROM_NUMBER")
		customURL := getSafeNotifEnvGo("SMS_GATEWAY_URL")
		customKey := getSafeNotifEnvGo("SMS_API_KEY")
		senderID := getSafeNotifEnvGo("SMS_SENDER_ID")
		if senderID == "" {
			senderID = "SOFTCODE"
		}

		if twilioSid != "" && twilioAuth != "" && twilioFrom != "" {
			provider = "twilio_sms"
			twilioBase, urlErr := validateNotifGatewayURLGo(getSafeNotifEnvGo("TWILIO_API_BASE_URL"), "https://api.twilio.com")
			if urlErr != nil {
				httpStatus = http.StatusInternalServerError
				errCode = "INVALID_PROVIDER_CONFIG"
				errorMsg = urlErr.Error()
			} else {
				endpoint := fmt.Sprintf("%s/2010-04-01/Accounts/%s/Messages.json", twilioBase, url.PathEscape(twilioSid))
				form := url.Values{}
				form.Set("To", normalizedRecipient)
				form.Set("From", twilioFrom)
				form.Set("Body", cleanMessage)
				req, _ := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
				req.Header.Set("Authorization", "Basic "+base64.StdEncoding.EncodeToString([]byte(twilioSid+":"+twilioAuth)))
				req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
				resp, err := client.Do(req)
				if err != nil {
					httpStatus = http.StatusBadGateway
					errCode = "PROVIDER_DELIVERY_FAILED"
					errorMsg = "Twilio SMS transport error: " + err.Error()
				} else {
					respBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
					_ = resp.Body.Close()
					var parsed struct {
						SID          string `json:"sid"`
						Message      string `json:"message"`
						ErrorMessage string `json:"error_message"`
					}
					_ = json.Unmarshal(respBytes, &parsed)
					if resp.StatusCode >= 200 && resp.StatusCode < 300 && parsed.SID != "" {
						status = "SENT"
						providerMsgID = parsed.SID
						httpStatus = http.StatusOK
						errCode = ""
					} else {
						httpStatus = http.StatusBadGateway
						errCode = "PROVIDER_DELIVERY_FAILED"
						msg := parsed.Message
						if msg == "" {
							msg = parsed.ErrorMessage
						}
						if msg == "" {
							msg = fmt.Sprintf("HTTP %d", resp.StatusCode)
						}
						errorMsg = "Twilio SMS rejected message: " + msg
					}
				}
			}
		} else if customURL != "" {
			provider = "custom_sms_gateway"
			gwURL, urlErr := validateNotifGatewayURLGo(customURL, "")
			if urlErr != nil {
				httpStatus = http.StatusInternalServerError
				errCode = "INVALID_PROVIDER_CONFIG"
				errorMsg = urlErr.Error()
			} else {
				payload := map[string]interface{}{
					"to":       normalizedRecipient,
					"phone":    phoneDigits,
					"senderId": senderID,
					"message":  cleanMessage,
					"category": category,
				}
				rawJSON, _ := json.Marshal(payload)
				req, _ := http.NewRequestWithContext(ctx, http.MethodPost, gwURL, bytes.NewReader(rawJSON))
				req.Header.Set("Content-Type", "application/json")
				if customKey != "" {
					req.Header.Set("Authorization", "Bearer "+customKey)
					req.Header.Set("x-api-key", customKey)
				}
				resp, err := client.Do(req)
				if err != nil {
					httpStatus = http.StatusBadGateway
					errCode = "PROVIDER_DELIVERY_FAILED"
					errorMsg = "SMS Gateway transport error: " + err.Error()
				} else {
					respBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
					_ = resp.Body.Close()
					var parsed map[string]interface{}
					_ = json.Unmarshal(respBytes, &parsed)
					rejected := false
					if okVal, hasOK := parsed["ok"].(bool); hasOK && !okVal {
						rejected = true
					}
					if errStr, hasErr := parsed["error"].(string); hasErr && errStr != "" {
						rejected = true
					}
					if resp.StatusCode >= 200 && resp.StatusCode < 300 && !rejected {
						status = "SENT"
						httpStatus = http.StatusOK
						errCode = ""
						for _, k := range []string{"messageId", "id", "sid"} {
							if v, ok := parsed[k].(string); ok && v != "" {
								providerMsgID = v
								break
							}
						}
						if providerMsgID == "" {
							providerMsgID = logID
						}
					} else {
						httpStatus = http.StatusBadGateway
						errCode = "PROVIDER_DELIVERY_FAILED"
						errorMsg = fmt.Sprintf("SMS Gateway rejected message (HTTP %d)", resp.StatusCode)
					}
				}
			}
		} else {
			httpStatus = http.StatusServiceUnavailable
			errCode = "PROVIDER_NOT_CONFIGURED"
			errorMsg = "SMS Gateway is not configured (set TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER or SMS_GATEWAY_URL)."
		}

	case "EMAIL":
		provider = "smtp_nodemailer"
		smtpHost := getSafeNotifEnvGo("SMTP_HOST")
		smtpPort := getSafeNotifEnvGo("SMTP_PORT")
		if smtpPort == "" {
			smtpPort = "587"
		}
		smtpUser := getSafeNotifEnvGo("SMTP_USER")
		smtpPass := getSafeNotifEnvGo("SMTP_PASS")
		smtpFrom := getSafeNotifEnvGo("SMTP_FROM")
		if smtpFrom == "" {
			smtpFrom = smtpUser
		}
		if smtpHost == "" || smtpUser == "" || smtpPass == "" {
			httpStatus = http.StatusServiceUnavailable
			errCode = "PROVIDER_NOT_CONFIGURED"
			errorMsg = "SMTP email transport is not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS)."
		} else {
			auth := smtp.PlainAuth("", smtpUser, smtpPass, smtpHost)
			rawEmail := fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n%s",
				smtpFrom, normalizedRecipient, cleanSubject, cleanMessage)
			if err := smtp.SendMail(smtpHost+":"+smtpPort, auth, smtpFrom, []string{normalizedRecipient}, []byte(rawEmail)); err != nil {
				httpStatus = http.StatusBadGateway
				errCode = "PROVIDER_DELIVERY_FAILED"
				errorMsg = "SMTP transport error: " + err.Error()
			} else {
				status = "SENT"
				providerMsgID = logID
				httpStatus = http.StatusOK
				errCode = ""
			}
		}
	}

	entry := &notifEntryGo{
		ID:                logID,
		TenantID:          cleanTenant,
		BatchID:           batchID,
		Channel:           normChannel,
		Target:            normTarget,
		Recipient:         normalizedRecipient,
		RecipientName:     cleanName,
		Subject:           cleanSubject,
		Message:           cleanMessage,
		Status:            status,
		Provider:          provider,
		ProviderMessageID: providerMsgID,
		ErrorMessage:      errorMsg,
		Category:          category,
		WhatsappURL:       whatsappURL,
		StudentID:         studentID,
		Amount:            amount,
		Timestamp:         nowIso,
	}
	persistNotificationLogGo(ctx, db, entry)

	msg := errorMsg
	if status == "SENT" {
		msg = fmt.Sprintf("%s message accepted by %s for %s.", normChannel, provider, normalizedRecipient)
	}
	return notifDispatchResultGo{
		OK:         status == "SENT",
		HTTPStatus: httpStatus,
		Code:       errCode,
		Message:    msg,
		Entry:      entry,
	}
}

func handlePlatformNotificationsProvidersGo(w http.ResponseWriter, r *http.Request) {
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
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	if err := ensureAuthSchemaAndSeed(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "AUTH_SCHEMA_FAILED", "Auth subsystem unavailable")
		return
	}
	if _, err := userFromRequestSession(ctx, db, r); err != nil {
		writeAPIError(w, http.StatusUnauthorized, "SESSION_REQUIRED", "Valid authenticated session is required.")
		return
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":        true,
		"providers": getNotificationProviderStatusGo(),
	})
}

func handlePlatformNotificationsLogsGo(w http.ResponseWriter, r *http.Request) {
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

	channelFilter := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("channel")))
	statusFilter := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("status")))
	tenantFilter := strings.TrimSpace(r.URL.Query().Get("tenantId"))

	clauses := []string{}
	args := []interface{}{}
	if channelFilter != "" {
		args = append(args, channelFilter)
		clauses = append(clauses, fmt.Sprintf("channel = $%d", len(args)))
	}
	if statusFilter != "" {
		args = append(args, statusFilter)
		clauses = append(clauses, fmt.Sprintf("status = $%d", len(args)))
	}
	if tenantFilter != "" {
		args = append(args, tenantFilter)
		clauses = append(clauses, fmt.Sprintf("tenant_id = $%d", len(args)))
	}
	whereSQL := ""
	if len(clauses) > 0 {
		whereSQL = "WHERE " + strings.Join(clauses, " AND ")
	}
	args = append(args, 100)
	query := fmt.Sprintf(`
		SELECT id, COALESCE(tenant_id, ''), COALESCE(batch_id, ''), channel, target, recipient, COALESCE(recipient_name, ''),
		       COALESCE(subject, ''), message, status, COALESCE(provider, 'none'), COALESCE(provider_message_id, ''),
		       COALESCE(error_message, ''), COALESCE(category, ''), created_at
		FROM platform_notification_logs
		%s
		ORDER BY created_at DESC
		LIMIT $%d
	`, whereSQL, len(args))

	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query notification logs")
		return
	}
	defer rows.Close()

	logs := make([]notifEntryGo, 0)
	var sent, delivered, read, failed int
	for rows.Next() {
		var e notifEntryGo
		if err := rows.Scan(
			&e.ID, &e.TenantID, &e.BatchID, &e.Channel, &e.Target, &e.Recipient, &e.RecipientName,
			&e.Subject, &e.Message, &e.Status, &e.Provider, &e.ProviderMessageID,
			&e.ErrorMessage, &e.Category, &e.Timestamp,
		); err != nil {
			continue
		}
		switch e.Status {
		case "SENT":
			sent++
		case "DELIVERED":
			delivered++
		case "READ":
			read++
		case "FAILED":
			failed++
		}
		logs = append(logs, e)
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":    true,
		"logs":  logs,
		"total": len(logs),
		"summary": map[string]int{
			"total":     len(logs),
			"sent":      sent,
			"delivered": delivered,
			"read":      read,
			"failed":    failed,
		},
	})
}

func handlePlatformNotificationSendTestGo(w http.ResponseWriter, r *http.Request) {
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
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		Channel          string `json:"channel"`
		Target           string `json:"target"`
		Recipient        string `json:"recipient"`
		RecipientName    string `json:"recipientName"`
		Subject          string `json:"subject"`
		Message          string `json:"message"`
		TemplateName     string `json:"templateName"`
		TemplateLanguage string `json:"templateLanguage"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}
	res := dispatchNotificationMessageGo(
		ctx, db,
		body.Channel, body.Target, strings.TrimSpace(user.TenantID.String), "",
		body.Recipient, body.RecipientName, body.Subject, body.Message,
		"MANUAL_TEST_DISPATCH", body.TemplateName, body.TemplateLanguage, "", "", 0,
	)
	out := map[string]interface{}{
		"ok":      res.OK,
		"message": res.Message,
		"entry":   res.Entry,
	}
	if res.Code != "" {
		out["code"] = res.Code
	}
	writeAPIJSON(w, res.HTTPStatus, out)
}

func handleTenantNotifyCustomerGo(w http.ResponseWriter, r *http.Request) {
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
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	if err := ensureAuthSchemaAndSeed(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "AUTH_SCHEMA_FAILED", "Auth subsystem unavailable")
		return
	}
	user, err := userFromRequestSession(ctx, db, r)
	if err != nil {
		writeAPIError(w, http.StatusUnauthorized, "SESSION_REQUIRED", "Valid authenticated session is required.")
		return
	}
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		TenantID      string `json:"tenantId"`
		CustomerName  string `json:"customerName"`
		CustomerPhone string `json:"customerPhone"`
		CustomerEmail string `json:"customerEmail"`
		Channel       string `json:"channel"`
		BusinessName  string `json:"businessName"`
		OperationType string `json:"operationType"`
		ReferenceCode string `json:"referenceCode"`
		Message       string `json:"message"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body")
		return
	}

	userTenantID := strings.TrimSpace(user.TenantID.String)
	isSuper := strings.EqualFold(strings.TrimSpace(user.Role), "super_admin")
	if strings.TrimSpace(body.TenantID) != "" && !isSuper && strings.TrimSpace(body.TenantID) != userTenantID {
		writeAPIError(w, http.StatusForbidden, "TENANT_FORBIDDEN", "Cross-tenant notification dispatch is not permitted.")
		return
	}
	effectiveTid := userTenantID
	if isSuper && strings.TrimSpace(body.TenantID) != "" {
		effectiveTid = strings.TrimSpace(body.TenantID)
	}

	ch := strings.ToUpper(strings.TrimSpace(body.Channel))
	if ch == "" {
		if strings.TrimSpace(body.CustomerPhone) != "" {
			ch = "WHATSAPP"
		} else {
			ch = "EMAIL"
		}
	}
	rec := body.CustomerPhone
	if ch == "EMAIL" {
		rec = body.CustomerEmail
	} else if strings.TrimSpace(rec) == "" {
		rec = body.CustomerEmail
	}
	if strings.TrimSpace(rec) == "" {
		writeAPIError(w, http.StatusBadRequest, "MISSING_RECIPIENT", "customerPhone or customerEmail is required.")
		return
	}

	msg := strings.TrimSpace(body.Message)
	if msg == "" {
		msg = fmt.Sprintf("%s: Your %s (%s) has been updated.", body.BusinessName, body.OperationType, body.ReferenceCode)
	}
	subj := fmt.Sprintf("%s: %s Update (%s)", body.BusinessName, body.OperationType, body.ReferenceCode)

	res := dispatchNotificationMessageGo(
		ctx, db,
		ch, "TENANT_CUSTOMER", effectiveTid, "",
		rec, body.CustomerName, subj, msg,
		"TENANT_BUSINESS_OPERATION", "", "", "", "", 0,
	)
	out := map[string]interface{}{
		"ok":           res.OK,
		"message":      res.Message,
		"notification": res.Entry,
	}
	if res.Code != "" {
		out["code"] = res.Code
	}
	writeAPIJSON(w, res.HTTPStatus, out)
}

func handleDispatchWhatsappRemindersGo(w http.ResponseWriter, r *http.Request) {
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
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	if err := ensureAuthSchemaAndSeed(ctx, db); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "AUTH_SCHEMA_FAILED", "Auth subsystem unavailable")
		return
	}
	user, err := userFromRequestSession(ctx, db, r)
	if err != nil {
		writeAPIError(w, http.StatusUnauthorized, "SESSION_REQUIRED", "Valid authenticated session is required.")
		return
	}
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	var body struct {
		TenantID     string `json:"tenantId"`
		TemplateType string `json:"templateType"`
		SchoolName   string `json:"schoolName"`
		TemplateName string `json:"templateName"`
		Reminders    []struct {
			ID          string  `json:"id"`
			ParentName  string  `json:"parentName"`
			StudentName string  `json:"studentName"`
			ParentPhone string  `json:"parentPhone"`
			Phone       string  `json:"phone"`
			Grade       string  `json:"grade"`
			Amount      float64 `json:"amount"`
			DueDate     string  `json:"dueDate"`
			AgingDays   int     `json:"agingDays"`
		} `json:"reminders"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 2<<20)).Decode(&body); err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	userTenantID := strings.TrimSpace(user.TenantID.String)
	isSuper := strings.EqualFold(strings.TrimSpace(user.Role), "super_admin")
	if strings.TrimSpace(body.TenantID) != "" && !isSuper && strings.TrimSpace(body.TenantID) != userTenantID {
		writeAPIError(w, http.StatusForbidden, "TENANT_FORBIDDEN", "Cross-tenant reminder dispatch is forbidden.")
		return
	}
	if len(body.Reminders) == 0 {
		writeAPIError(w, http.StatusBadRequest, "EMPTY_REMINDERS", "No student/parent records provided.")
		return
	}
	if len(body.Reminders) > 100 {
		writeAPIError(w, http.StatusBadRequest, "BATCH_LIMIT_EXCEEDED", "Maximum 100 reminders per batch.")
		return
	}

	batchID := fmt.Sprintf("BATCH-WA-%d", time.Now().UnixMilli())
	results := make([]*notifEntryGo, 0, len(body.Reminders))
	sentCount := 0
	failedCount := 0
	notConfiguredCount := 0

	for _, item := range body.Reminders {
		rawPhone := strings.TrimSpace(item.ParentPhone)
		if rawPhone == "" {
			rawPhone = strings.TrimSpace(item.Phone)
		}
		parentName := strings.TrimSpace(item.ParentName)
		if parentName == "" {
			parentName = "Respected Guardian"
		}
		studentName := strings.TrimSpace(item.StudentName)
		if studentName == "" {
			studentName = "Student"
		}
		schoolName := strings.TrimSpace(body.SchoolName)
		if schoolName == "" {
			schoolName = "SoftCode Academy"
		}
		msg := fmt.Sprintf("Fee Payment Reminder - %s: Dear %s, outstanding fee for %s is PKR %.0f.", schoolName, parentName, studentName, item.Amount)
		res := dispatchNotificationMessageGo(
			ctx, db,
			"WHATSAPP", "PARENT_GUARDIAN", userTenantID, batchID,
			rawPhone, fmt.Sprintf("%s (%s)", parentName, studentName),
			"WhatsApp Fee Reminder: "+studentName, msg,
			"FEE_PAYMENT_REMINDER", body.TemplateName, "en_US", "", item.ID, item.Amount,
		)
		if res.OK {
			sentCount++
		} else {
			failedCount++
			if res.Code == "PROVIDER_NOT_CONFIGURED" {
				notConfiguredCount++
			}
		}
		if res.Entry != nil {
			results = append(results, res.Entry)
		}
	}

	if sentCount == 0 && notConfiguredCount == len(results) {
		writeAPIJSON(w, http.StatusServiceUnavailable, map[string]interface{}{
			"ok":             false,
			"code":           "PROVIDER_NOT_CONFIGURED",
			"batchId":        batchID,
			"message":        "WhatsApp Cloud API is not configured.",
			"totalProcessed": len(results),
			"sentCount":      0,
			"deliveredCount": 0,
			"failedCount":    failedCount,
			"reminders":      results,
		})
		return
	}
	if sentCount == 0 {
		writeAPIJSON(w, http.StatusBadGateway, map[string]interface{}{
			"ok":             false,
			"code":           "PROVIDER_DELIVERY_FAILED",
			"batchId":        batchID,
			"message":        fmt.Sprintf("All %d WhatsApp reminders failed.", failedCount),
			"totalProcessed": len(results),
			"sentCount":      0,
			"deliveredCount": 0,
			"failedCount":    failedCount,
			"reminders":      results,
		})
		return
	}
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"batchId":        batchID,
		"message":        fmt.Sprintf("Dispatched %d WhatsApp reminder(s) (%d failed).", sentCount, failedCount),
		"totalProcessed": len(results),
		"sentCount":      sentCount,
		"deliveredCount": sentCount,
		"failedCount":    failedCount,
		"reminders":      results,
	})
}

func handleWhatsAppWebhookGo(w http.ResponseWriter, r *http.Request) {
	requestID := requestIDFrom(r)
	secureHeaders(w, requestID)
	apiCORSHeaders(w)

	if r.Method == http.MethodGet {
		expected := getSafeNotifEnvGo("WHATSAPP_WEBHOOK_VERIFY_TOKEN")
		if expected == "" {
			writeAPIError(w, http.StatusServiceUnavailable, "WEBHOOK_NOT_CONFIGURED", "WHATSAPP_WEBHOOK_VERIFY_TOKEN not configured.")
			return
		}
		mode := strings.TrimSpace(r.URL.Query().Get("hub.mode"))
		token := strings.TrimSpace(r.URL.Query().Get("hub.verify_token"))
		challenge := strings.TrimSpace(r.URL.Query().Get("hub.challenge"))
		if mode == "subscribe" && len(token) == len(expected) && subtle.ConstantTimeCompare([]byte(token), []byte(expected)) == 1 {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(challenge))
			return
		}
		writeAPIError(w, http.StatusForbidden, "WEBHOOK_VERIFY_FAILED", "Invalid verification token.")
		return
	}

	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}

	appSecret := getSafeNotifEnvGo("WHATSAPP_APP_SECRET")
	if appSecret == "" {
		writeAPIError(w, http.StatusServiceUnavailable, "WEBHOOK_NOT_CONFIGURED", "WHATSAPP_APP_SECRET is not configured.")
		return
	}

	rawBody, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, "INVALID_BODY", "Unable to read request body")
		return
	}

	sigHdr := strings.TrimSpace(r.Header.Get("X-Hub-Signature-256"))
	if !strings.HasPrefix(sigHdr, "sha256=") {
		writeAPIError(w, http.StatusUnauthorized, "INVALID_WEBHOOK_SIGNATURE", "WhatsApp webhook signature missing.")
		return
	}
	providedBytes, hexErr := hex.DecodeString(strings.ToLower(strings.TrimPrefix(sigHdr, "sha256=")))
	if hexErr != nil || len(providedBytes) != 32 {
		writeAPIError(w, http.StatusUnauthorized, "INVALID_WEBHOOK_SIGNATURE", "WhatsApp webhook signature malformed.")
		return
	}
	mac := hmac.New(sha256.New, []byte(appSecret))
	_, _ = mac.Write(rawBody)
	expectedBytes := mac.Sum(nil)
	if subtle.ConstantTimeCompare(providedBytes, expectedBytes) != 1 {
		writeAPIError(w, http.StatusUnauthorized, "INVALID_WEBHOOK_SIGNATURE", "WhatsApp webhook signature check failed.")
		return
	}

	var payload struct {
		Entry []struct {
			Changes []struct {
				Value struct {
					Statuses []struct {
						ID     string `json:"id"`
						Status string `json:"status"`
						Errors []struct {
							Message string `json:"message"`
							Title   string `json:"title"`
						} `json:"errors"`
					} `json:"statuses"`
				} `json:"value"`
			} `json:"changes"`
		} `json:"entry"`
	}
	_ = json.Unmarshal(rawBody, &payload)

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, err := openRegisterDB(ctx)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "DB_ERROR", "Database unavailable")
		return
	}
	defer db.Close()
	_ = ensurePlatformBillingSchemaGo(ctx, db)

	updated := 0
	for _, e := range payload.Entry {
		for _, ch := range e.Changes {
			for _, st := range ch.Value.Statuses {
				msgID := strings.TrimSpace(st.ID)
				mapped := strings.ToUpper(strings.TrimSpace(st.Status))
				if msgID == "" || (mapped != "SENT" && mapped != "DELIVERED" && mapped != "READ" && mapped != "FAILED") {
					continue
				}
				errText := ""
				if mapped == "FAILED" && len(st.Errors) > 0 {
					errText = st.Errors[0].Message
					if errText == "" {
						errText = st.Errors[0].Title
					}
				}
				res, execErr := db.ExecContext(ctx, `
					UPDATE platform_notification_logs
					SET status = $1,
					    error_message = COALESCE(NULLIF($2, ''), error_message)
					WHERE provider_message_id = $3
				`, mapped, errText, msgID)
				if execErr == nil {
					if aff, _ := res.RowsAffected(); aff > 0 {
						updated += int(aff)
					}
				}
			}
		}
	}

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":           true,
		"received":     true,
		"updatedCount": updated,
	})
}

func registerPlatformNotificationHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/notifications/providers", handlePlatformNotificationsProvidersGo)
	mux.HandleFunc("/api/notifications/logs", handlePlatformNotificationsLogsGo)
	mux.HandleFunc("/api/notifications/send-test", handlePlatformNotificationSendTestGo)
	mux.HandleFunc("/api/tenant/notify-customer", handleTenantNotifyCustomerGo)
	mux.HandleFunc("/api/notifications/dispatch-whatsapp-reminders", handleDispatchWhatsappRemindersGo)
	mux.HandleFunc("/api/webhooks/whatsapp", handleWhatsAppWebhookGo)
}
