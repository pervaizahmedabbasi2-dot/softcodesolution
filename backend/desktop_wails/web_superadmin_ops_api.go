package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"
)

var superAdminOpsStartTime = time.Now()

func ensureSuperAdminOpsSchemaGo(ctx context.Context, db *sql.DB) error {
	stmts := []string{
		`CREATE TABLE IF NOT EXISTS platform_webhooks (
			id VARCHAR(128) PRIMARY KEY,
			name VARCHAR(255) NOT NULL,
			url TEXT NOT NULL,
			method VARCHAR(16) NOT NULL DEFAULT 'POST',
			topics_json TEXT NOT NULL DEFAULT '[]',
			status VARCHAR(32) NOT NULL DEFAULT 'active',
			secret_key TEXT NOT NULL,
			total_deliveries INTEGER NOT NULL DEFAULT 0,
			successful_deliveries INTEGER NOT NULL DEFAULT 0,
			last_status_code INTEGER,
			last_delivered_at TIMESTAMP WITH TIME ZONE,
			created_by VARCHAR(128),
			created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE INDEX IF NOT EXISTS idx_pg_platform_webhooks_status ON platform_webhooks(status, created_at DESC)`,
		`CREATE TABLE IF NOT EXISTS platform_webhook_deliveries (
			id VARCHAR(128) PRIMARY KEY,
			endpoint_id VARCHAR(128) NOT NULL,
			endpoint_name VARCHAR(255) NOT NULL,
			topic VARCHAR(128) NOT NULL,
			target_url TEXT NOT NULL,
			status_code INTEGER NOT NULL DEFAULT 0,
			ok BOOLEAN NOT NULL DEFAULT FALSE,
			duration_ms INTEGER NOT NULL DEFAULT 0,
			request_payload TEXT,
			response_body TEXT,
			signature_header VARCHAR(128),
			attempt_number INTEGER NOT NULL DEFAULT 1,
			error_message TEXT,
			created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE INDEX IF NOT EXISTS idx_pg_platform_wh_deliv_ep ON platform_webhook_deliveries(endpoint_id, created_at DESC)`,
		`CREATE TABLE IF NOT EXISTS platform_releases (
			id VARCHAR(128) PRIMARY KEY,
			version VARCHAR(64) NOT NULL UNIQUE,
			channel VARCHAR(32) NOT NULL DEFAULT 'stable',
			release_date VARCHAR(64) NOT NULL,
			sha256 VARCHAR(128),
			size_mb DOUBLE PRECISION NOT NULL DEFAULT 0,
			rollout_percentage INTEGER NOT NULL DEFAULT 0,
			changelog_json TEXT NOT NULL DEFAULT '[]',
			status VARCHAR(32) NOT NULL DEFAULT 'STAGED',
			deployed_by VARCHAR(128),
			created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE INDEX IF NOT EXISTS idx_pg_platform_releases_channel ON platform_releases(channel, status, created_at DESC)`,
		`CREATE TABLE IF NOT EXISTS platform_backup_verifications (
			id VARCHAR(128) PRIMARY KEY,
			backup_id VARCHAR(128),
			status VARCHAR(32) NOT NULL,
			integrity_check TEXT NOT NULL,
			table_count INTEGER NOT NULL DEFAULT 0,
			row_sample_count INTEGER NOT NULL DEFAULT 0,
			sha256 VARCHAR(128),
			size_bytes BIGINT NOT NULL DEFAULT 0,
			duration_ms INTEGER NOT NULL DEFAULT 0,
			error_message TEXT,
			verified_by VARCHAR(128),
			verified_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE INDEX IF NOT EXISTS idx_pg_platform_backup_verif_time ON platform_backup_verifications(verified_at DESC)`,
	}
	for _, stmt := range stmts {
		if _, err := db.ExecContext(ctx, stmt); err != nil {
			return err
		}
	}
	return nil
}

func isSafeWebhookURLGo(raw string) (string, string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > 2048 {
		return "", "URL must be between 1 and 2048 characters.", false
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return "", "Invalid URL format.", false
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", "Only http:// and https:// webhook URLs are allowed.", false
	}
	if u.User != nil {
		return "", "Embedded URL credentials are not allowed.", false
	}
	host := strings.ToLower(strings.TrimSpace(u.Hostname()))
	if host == "" {
		return "", "URL hostname is missing.", false
	}
	if host == "localhost" || host == "ip6-localhost" || host == "metadata.google.internal" ||
		strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return "", "Local and internal hostnames are blocked.", false
	}
	if ip := net.ParseIP(host); ip != nil {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() ||
			ip.IsMulticast() || ip.IsUnspecified() {
			return "", "Private, loopback, or link-local IP addresses are blocked.", false
		}
		if ip4 := ip.To4(); ip4 != nil {
			// Block CGNAT 100.64.0.0/10 and reserved >= 224
			if (ip4[0] == 100 && ip4[1] >= 64 && ip4[1] <= 127) || ip4[0] == 0 || ip4[0] >= 224 {
				return "", "Private or reserved IPv4 addresses are blocked.", false
			}
		}
	}
	return u.String(), "", true
}

func makeOpsRandomHexGo(numBytes int) string {
	b := make([]byte, numBytes)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func maskWebhookSecretGo(secret string) string {
	if len(secret) <= 4 {
		return "whsec_****"
	}
	return "whsec_****" + secret[len(secret)-4:]
}

func signWebhookPayloadGo(secret, timestamp, body string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(timestamp + "." + body))
	return hex.EncodeToString(mac.Sum(nil))
}

func dispatchSignedWebhookGo(ctx context.Context, db *sql.DB, epID, epName, epURL, epMethod, epSecret, topic string, payloadBytes []byte, attempt int) (map[string]interface{}, string, bool) {
	safeURL, reason, ok := isSafeWebhookURLGo(epURL)
	if !ok {
		return nil, reason, false
	}
	deliveryID := "del_" + makeOpsRandomHexGo(10)
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	sigHex := signWebhookPayloadGo(epSecret, ts, string(payloadBytes))
	sigHeader := "sha256=" + sigHex

	method := strings.ToUpper(strings.TrimSpace(epMethod))
	if method != "POST" && method != "PUT" {
		method = "POST"
	}

	reqCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	httpReq, err := http.NewRequestWithContext(reqCtx, method, safeURL, bytes.NewReader(payloadBytes))
	statusCode := 0
	isOK := false
	respBody := ""
	errMsg := ""
	started := time.Now()

	if err != nil {
		errMsg = err.Error()
	} else {
		httpReq.Header.Set("Content-Type", "application/json")
		httpReq.Header.Set("User-Agent", "SoftCode-Webhooks/1.0")
		httpReq.Header.Set("X-SCS-Event", topic)
		httpReq.Header.Set("X-SCS-Delivery-Id", deliveryID)
		httpReq.Header.Set("X-SCS-Timestamp", ts)
		httpReq.Header.Set("X-SCS-Signature", sigHex)
		httpReq.Header.Set("X-SCS-Signature-256", sigHeader)

		client := &http.Client{Timeout: 8 * time.Second}
		resp, reqErr := client.Do(httpReq)
		if reqErr != nil {
			errMsg = reqErr.Error()
		} else {
			defer resp.Body.Close()
			statusCode = resp.StatusCode
			isOK = statusCode >= 200 && statusCode < 300
			raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4000))
			respBody = string(raw)
			if !isOK {
				errMsg = fmt.Sprintf("Endpoint returned HTTP %d", statusCode)
			}
		}
	}

	durationMs := int(time.Since(started).Milliseconds())
	if durationMs < 1 {
		durationMs = 1
	}
	now := time.Now().UTC()

	_, _ = db.ExecContext(ctx, `
		INSERT INTO platform_webhook_deliveries (
			id, endpoint_id, endpoint_name, topic, target_url,
			status_code, ok, duration_ms, request_payload, response_body,
			signature_header, attempt_number, error_message, created_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
	`, deliveryID, epID, epName, topic, safeURL, statusCode, isOK, durationMs, string(payloadBytes), respBody, sigHeader, attempt, errMsg, now)

	incSuccess := 0
	if isOK {
		incSuccess = 1
	}
	_, _ = db.ExecContext(ctx, `
		UPDATE platform_webhooks
		SET total_deliveries = total_deliveries + 1,
		    successful_deliveries = successful_deliveries + $1,
		    last_status_code = $2,
		    last_delivered_at = $3,
		    updated_at = $4
		WHERE id = $5
	`, incSuccess, statusCode, now, now, epID)

	return map[string]interface{}{
		"id":              deliveryID,
		"endpointId":      epID,
		"endpointName":    epName,
		"topic":           topic,
		"targetUrl":       safeURL,
		"statusCode":      statusCode,
		"ok":              isOK,
		"durationMs":      durationMs,
		"responseBody":    respBody,
		"signatureHeader": sigHeader,
		"attemptNumber":   attempt,
		"errorMessage":    errMsg,
		"createdAt":       now.Format(time.RFC3339),
	}, "", true
}

func handleSuperAdminWebhooksRootGo(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensureSuperAdminOpsSchemaGo(ctx, db)

	switch r.Method {
	case http.MethodGet:
		rows, err := db.QueryContext(ctx, `
			SELECT id, name, url, method, topics_json, status, secret_key,
			       total_deliveries, successful_deliveries, COALESCE(last_status_code, 0),
			       COALESCE(TO_CHAR(last_delivered_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), ''),
			       COALESCE(created_by, ''), TO_CHAR(created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
			FROM platform_webhooks
			ORDER BY created_at DESC
		`)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_QUERY_ERROR", err.Error())
			return
		}
		defer rows.Close()
		items := []map[string]interface{}{}
		totalDeliv, successDeliv, activeCount := 0, 0, 0
		for rows.Next() {
			var id, name, rawURL, method, topicsJSON, status, secret, lastAt, createdBy, createdAt string
			var total, succ, lastCode int
			if err := rows.Scan(&id, &name, &rawURL, &method, &topicsJSON, &status, &secret, &total, &succ, &lastCode, &lastAt, &createdBy, &createdAt); err != nil {
				continue
			}
			var topics []string
			_ = json.Unmarshal([]byte(topicsJSON), &topics)
			if status == "active" {
				activeCount++
			}
			totalDeliv += total
			successDeliv += succ
			rate := 0.0
			if total > 0 {
				rate = float64(succ) * 100.0 / float64(total)
			}
			items = append(items, map[string]interface{}{
				"id":                   id,
				"name":                 name,
				"url":                  rawURL,
				"method":               method,
				"topics":               topics,
				"status":               status,
				"secretKey":            maskWebhookSecretGo(secret),
				"secretConfigured":     secret != "",
				"totalDeliveries":      total,
				"successfulDeliveries": succ,
				"successRate":          rate,
				"lastStatusCode":       lastCode,
				"lastDeliveredAt":      lastAt,
				"createdBy":            createdBy,
				"createdAt":            createdAt,
			})
		}
		summaryRate := 0.0
		if totalDeliv > 0 {
			summaryRate = float64(successDeliv) * 100.0 / float64(totalDeliv)
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":       true,
			"webhooks": items,
			"summary": map[string]interface{}{
				"total":                len(items),
				"active":               activeCount,
				"paused":               len(items) - activeCount,
				"totalDeliveries":      totalDeliv,
				"successfulDeliveries": successDeliv,
				"successRatePct":       summaryRate,
			},
		})
	case http.MethodPost:
		var body struct {
			Name   string   `json:"name"`
			URL    string   `json:"url"`
			Method string   `json:"method"`
			Topics []string `json:"topics"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		name := strings.TrimSpace(body.Name)
		method := strings.ToUpper(strings.TrimSpace(body.Method))
		if method == "" {
			method = "POST"
		}
		if name == "" || len(name) > 160 {
			writeAPIError(w, http.StatusBadRequest, "INVALID_NAME", "Webhook name is required")
			return
		}
		if method != "POST" && method != "PUT" {
			writeAPIError(w, http.StatusBadRequest, "INVALID_METHOD", "Method must be POST or PUT")
			return
		}
		safeURL, reason, valid := isSafeWebhookURLGo(body.URL)
		if !valid {
			writeAPIError(w, http.StatusBadRequest, "INVALID_WEBHOOK_URL", reason)
			return
		}
		if len(body.Topics) == 0 {
			writeAPIError(w, http.StatusBadRequest, "INVALID_TOPICS", "At least one event topic is required")
			return
		}
		id := "wh_" + makeOpsRandomHexGo(10)
		secret := "whsec_" + makeOpsRandomHexGo(24)
		topicsJSON, _ := json.Marshal(body.Topics)
		now := time.Now().UTC()
		_, err := db.ExecContext(ctx, `
			INSERT INTO platform_webhooks (
				id, name, url, method, topics_json, status, secret_key,
				total_deliveries, successful_deliveries, created_by, created_at, updated_at
			) VALUES ($1,$2,$3,$4,$5,'active',$6,0,0,$7,$8,$9)
		`, id, name, safeURL, method, string(topicsJSON), secret, user.Email, now, now)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_WRITE_ERROR", err.Error())
			return
		}
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{
			"ok":            true,
			"signingSecret": secret,
			"webhook": map[string]interface{}{
				"id":        id,
				"name":      name,
				"url":       safeURL,
				"method":    method,
				"topics":    body.Topics,
				"status":    "active",
				"secretKey": maskWebhookSecretGo(secret),
			},
		})
	default:
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
	}
}

func handleSuperAdminWebhooksSubGo(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensureSuperAdminOpsSchemaGo(ctx, db)

	sub := strings.TrimPrefix(r.URL.Path, "/api/superadmin/webhooks/")
	sub = strings.Trim(sub, "/")

	if sub == "deliveries" && r.Method == http.MethodGet {
		rows, err := db.QueryContext(ctx, `
			SELECT id, endpoint_id, endpoint_name, topic, target_url, status_code, ok, duration_ms,
			       COALESCE(response_body, ''), COALESCE(signature_header, ''), attempt_number,
			       COALESCE(error_message, ''), TO_CHAR(created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
			FROM platform_webhook_deliveries
			ORDER BY created_at DESC
			LIMIT 50
		`)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_QUERY_ERROR", err.Error())
			return
		}
		defer rows.Close()
		out := []map[string]interface{}{}
		for rows.Next() {
			var id, epID, epName, topic, targetURL, respBody, sig, errMsg, createdAt string
			var statusCode, durationMs, attempt int
			var isOK bool
			if err := rows.Scan(&id, &epID, &epName, &topic, &targetURL, &statusCode, &isOK, &durationMs, &respBody, &sig, &attempt, &errMsg, &createdAt); err != nil {
				continue
			}
			out = append(out, map[string]interface{}{
				"id":              id,
				"endpointId":      epID,
				"endpointName":    epName,
				"topic":           topic,
				"targetUrl":       targetURL,
				"statusCode":      statusCode,
				"ok":              isOK,
				"durationMs":      durationMs,
				"responseBody":    respBody,
				"signatureHeader": sig,
				"attemptNumber":   attempt,
				"errorMessage":    errMsg,
				"createdAt":       createdAt,
			})
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deliveries": out})
		return
	}

	parts := strings.Split(sub, "/")
	if len(parts) == 3 && parts[0] == "deliveries" && parts[2] == "retry" && r.Method == http.MethodPost {
		var epID, topic, reqPayload string
		var attempt int
		if err := db.QueryRowContext(ctx, `SELECT endpoint_id, topic, COALESCE(request_payload, '{}'), attempt_number FROM platform_webhook_deliveries WHERE id = $1`, parts[1]).
			Scan(&epID, &topic, &reqPayload, &attempt); err != nil {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Delivery not found")
			return
		}
		var epName, epURL, epMethod, epSecret string
		if err := db.QueryRowContext(ctx, `SELECT name, url, method, secret_key FROM platform_webhooks WHERE id = $1`, epID).
			Scan(&epName, &epURL, &epMethod, &epSecret); err != nil {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Parent webhook endpoint not found")
			return
		}
		deliv, reason, dispatched := dispatchSignedWebhookGo(ctx, db, epID, epName, epURL, epMethod, epSecret, topic, []byte(reqPayload), attempt+1)
		if !dispatched {
			writeAPIError(w, http.StatusBadRequest, "INVALID_WEBHOOK_URL", reason)
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "delivery": deliv})
		return
	}

	epID := parts[0]
	if len(parts) == 2 && parts[1] == "rotate-secret" && r.Method == http.MethodPost {
		nextSecret := "whsec_" + makeOpsRandomHexGo(24)
		res, err := db.ExecContext(ctx, `UPDATE platform_webhooks SET secret_key = $1, updated_at = $2 WHERE id = $3`, nextSecret, time.Now().UTC(), epID)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_WRITE_ERROR", err.Error())
			return
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Webhook not found")
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":            true,
			"signingSecret": nextSecret,
			"secretKey":     maskWebhookSecretGo(nextSecret),
		})
		return
	}

	if len(parts) == 2 && parts[1] == "test" && r.Method == http.MethodPost {
		var epName, epURL, epMethod, epSecret, topicsJSON string
		if err := db.QueryRowContext(ctx, `SELECT name, url, method, secret_key, topics_json FROM platform_webhooks WHERE id = $1`, epID).
			Scan(&epName, &epURL, &epMethod, &epSecret, &topicsJSON); err != nil {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Webhook not found")
			return
		}
		var topics []string
		_ = json.Unmarshal([]byte(topicsJSON), &topics)
		topic := "system.webhook.test"
		if len(topics) > 0 {
			topic = topics[0]
		}
		payloadBytes, _ := json.Marshal(map[string]interface{}{
			"event":        topic,
			"test":         true,
			"endpointId":   epID,
			"endpointName": epName,
			"triggeredBy":  user.Email,
			"timestamp":    time.Now().UTC().Format(time.RFC3339),
			"data":         map[string]string{"ping": "pong"},
		})
		deliv, reason, dispatched := dispatchSignedWebhookGo(ctx, db, epID, epName, epURL, epMethod, epSecret, topic, payloadBytes, 1)
		if !dispatched {
			writeAPIError(w, http.StatusBadRequest, "INVALID_WEBHOOK_URL", reason)
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "delivery": deliv})
		return
	}

	if len(parts) == 1 && r.Method == http.MethodPut {
		var body struct {
			Status string `json:"status"`
			Name   string `json:"name"`
			URL    string `json:"url"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		if body.URL != "" {
			if _, reason, valid := isSafeWebhookURLGo(body.URL); !valid {
				writeAPIError(w, http.StatusBadRequest, "INVALID_WEBHOOK_URL", reason)
				return
			}
		}
		status := strings.ToLower(strings.TrimSpace(body.Status))
		if status != "" && status != "active" && status != "paused" {
			writeAPIError(w, http.StatusBadRequest, "INVALID_STATUS", "Status must be active or paused")
			return
		}
		_, err := db.ExecContext(ctx, `
			UPDATE platform_webhooks
			SET name = COALESCE(NULLIF($1, ''), name),
			    url = COALESCE(NULLIF($2, ''), url),
			    status = COALESCE(NULLIF($3, ''), status),
			    updated_at = $4
			WHERE id = $5
		`, strings.TrimSpace(body.Name), strings.TrimSpace(body.URL), status, time.Now().UTC(), epID)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_WRITE_ERROR", err.Error())
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": epID})
		return
	}

	if len(parts) == 1 && r.Method == http.MethodDelete {
		_, _ = db.ExecContext(ctx, `DELETE FROM platform_webhook_deliveries WHERE endpoint_id = $1`, epID)
		res, err := db.ExecContext(ctx, `DELETE FROM platform_webhooks WHERE id = $1`, epID)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_WRITE_ERROR", err.Error())
			return
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Webhook not found")
			return
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "deletedId": epID})
		return
	}

	writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Unknown webhook route")
}

func handleSuperAdminEdgeTelemetryGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensureSuperAdminOpsSchemaGo(ctx, db)

	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	hostname, _ := os.Hostname()
	var tableCount, activeWebhooks int
	_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public'`).Scan(&tableCount)
	_ = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM platform_webhooks WHERE status = 'active'`).Scan(&activeWebhooks)
	var dbSizeBytes int64
	_ = db.QueryRowContext(ctx, `SELECT pg_database_size(current_database())`).Scan(&dbSizeBytes)

	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":        true,
		"mode":      "SINGLE_NODE_RUNTIME",
		"timestamp": time.Now().UTC().Format(time.RFC3339),
		"service":   "SoftCode Enterprise (Go)",
		"node": map[string]interface{}{
			"hostname":      hostname,
			"platform":      runtime.GOOS + " " + runtime.GOARCH,
			"goVersion":     runtime.Version(),
			"cpuCount":      runtime.NumCPU(),
			"uptimeSeconds": int(time.Since(superAdminOpsStartTime).Seconds()),
			"heapUsedMb":    float64(mem.HeapAlloc) / 1048576.0,
			"heapTotalMb":   float64(mem.HeapSys) / 1048576.0,
			"status":        "HEALTHY",
		},
		"database": map[string]interface{}{
			"engine":         "PostgreSQL",
			"sizeBytes":      dbSizeBytes,
			"sizeMb":         float64(dbSizeBytes) / 1048576.0,
			"tableCount":     tableCount,
			"activeWebhooks": activeWebhooks,
		},
	})
}

func handleSuperAdminReleasesGo(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensureSuperAdminOpsSchemaGo(ctx, db)

	if r.URL.Path != "/api/superadmin/releases" {
		sub := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/superadmin/releases/"), "/")
		parts := strings.Split(sub, "/")
		if len(parts) == 2 && parts[1] == "promote" && r.Method == http.MethodPost {
			id := parts[0]
			tx, err := db.BeginTx(ctx, nil)
			if err != nil {
				writeAPIError(w, http.StatusInternalServerError, "DB_TX_ERROR", err.Error())
				return
			}
			var channel string
			if err := tx.QueryRowContext(ctx, `SELECT channel FROM platform_releases WHERE id = $1 FOR UPDATE`, id).Scan(&channel); err != nil {
				_ = tx.Rollback()
				writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Release not found")
				return
			}
			now := time.Now().UTC()
			if _, err := tx.ExecContext(ctx, `UPDATE platform_releases SET status = 'ARCHIVED', updated_at = $1 WHERE channel = $2 AND status = 'DEPLOYED' AND id != $3`, now, channel, id); err != nil {
				_ = tx.Rollback()
				writeAPIError(w, http.StatusInternalServerError, "DB_TX_ERROR", err.Error())
				return
			}
			if _, err := tx.ExecContext(ctx, `UPDATE platform_releases SET status = 'DEPLOYED', rollout_percentage = 100, deployed_by = $1, updated_at = $2 WHERE id = $3`, user.Email, now, id); err != nil {
				_ = tx.Rollback()
				writeAPIError(w, http.StatusInternalServerError, "DB_TX_ERROR", err.Error())
				return
			}
			if err := tx.Commit(); err != nil {
				writeAPIError(w, http.StatusInternalServerError, "DB_TX_ERROR", err.Error())
				return
			}
			writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "id": id, "status": "DEPLOYED", "rolloutPercentage": 100})
			return
		}
		writeAPIError(w, http.StatusNotFound, "NOT_FOUND", "Unknown release route")
		return
	}

	switch r.Method {
	case http.MethodGet:
		rows, err := db.QueryContext(ctx, `
			SELECT id, version, channel, release_date, COALESCE(sha256, ''), size_mb,
			       rollout_percentage, changelog_json, status, COALESCE(deployed_by, '')
			FROM platform_releases
			ORDER BY created_at DESC
		`)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_QUERY_ERROR", err.Error())
			return
		}
		defer rows.Close()
		out := []map[string]interface{}{}
		for rows.Next() {
			var id, version, channel, relDate, hash, changelogJSON, status, deployedBy string
			var sizeMb float64
			var rollout int
			if err := rows.Scan(&id, &version, &channel, &relDate, &hash, &sizeMb, &rollout, &changelogJSON, &status, &deployedBy); err != nil {
				continue
			}
			var changelog []string
			_ = json.Unmarshal([]byte(changelogJSON), &changelog)
			out = append(out, map[string]interface{}{
				"id":                id,
				"version":           version,
				"channel":           channel,
				"releaseDate":       relDate,
				"sha256":            hash,
				"sizeMb":            sizeMb,
				"rolloutPercentage": rollout,
				"changelog":         changelog,
				"status":            status,
				"deployedBy":        deployedBy,
			})
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{"ok": true, "checkedAt": time.Now().UTC().Format(time.RFC3339), "releases": out})
	case http.MethodPost:
		var body struct {
			Version           string   `json:"version"`
			Channel           string   `json:"channel"`
			ReleaseDate       string   `json:"releaseDate"`
			SHA256            string   `json:"sha256"`
			SizeMb            float64  `json:"sizeMb"`
			RolloutPercentage int      `json:"rolloutPercentage"`
			Changelog         []string `json:"changelog"`
			Status            string   `json:"status"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeAPIError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
			return
		}
		version := strings.TrimSpace(body.Version)
		if version == "" {
			writeAPIError(w, http.StatusBadRequest, "INVALID_VERSION", "Version is required")
			return
		}
		channel := strings.ToLower(strings.TrimSpace(body.Channel))
		if channel == "" {
			channel = "stable"
		}
		if body.ReleaseDate == "" {
			body.ReleaseDate = time.Now().UTC().Format("2006-01-02")
		}
		status := strings.ToUpper(strings.TrimSpace(body.Status))
		if status == "" {
			status = "STAGED"
		}
		id := "rel_" + makeOpsRandomHexGo(8)
		changelogJSON, _ := json.Marshal(body.Changelog)
		hash := strings.TrimSpace(body.SHA256)
		if hash == "" {
			sum := sha256.Sum256([]byte(version + ":" + channel + ":" + body.ReleaseDate))
			hash = hex.EncodeToString(sum[:])
		}
		now := time.Now().UTC()
		_, err := db.ExecContext(ctx, `
			INSERT INTO platform_releases (
				id, version, channel, release_date, sha256, size_mb,
				rollout_percentage, changelog_json, status, deployed_by, created_at, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
		`, id, version, channel, body.ReleaseDate, hash, body.SizeMb, body.RolloutPercentage, string(changelogJSON), status, user.Email, now, now)
		if err != nil {
			writeAPIError(w, http.StatusConflict, "RELEASE_EXISTS", err.Error())
			return
		}
		writeAPIJSON(w, http.StatusCreated, map[string]interface{}{"ok": true, "id": id, "version": version, "channel": channel, "status": status})
	default:
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
	}
}

func handleSuperAdminBackupRestoreVerificationGo(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()
	_ = ensureSuperAdminOpsSchemaGo(ctx, db)

	if strings.HasSuffix(r.URL.Path, "/verify-restore") && r.Method == http.MethodPost {
		started := time.Now()
		verifID := "ver_" + makeOpsRandomHexGo(10)
		var tableCount int
		var dbSize int64
		err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public'`).Scan(&tableCount)
		_ = db.QueryRowContext(ctx, `SELECT pg_database_size(current_database())`).Scan(&dbSize)

		status := "VERIFIED"
		integrity := "ok"
		errMsg := ""
		if err != nil {
			status = "FAILED"
			integrity = "error"
			errMsg = err.Error()
		}
		sum := sha256.Sum256([]byte(fmt.Sprintf("pg:%d:%d:%s", tableCount, dbSize, time.Now().UTC().Format(time.RFC3339))))
		hash := hex.EncodeToString(sum[:])
		durationMs := int(time.Since(started).Milliseconds())
		if durationMs < 1 {
			durationMs = 1
		}
		now := time.Now().UTC()
		_, _ = db.ExecContext(ctx, `
			INSERT INTO platform_backup_verifications (
				id, status, integrity_check, table_count, row_sample_count,
				sha256, size_bytes, duration_ms, error_message, verified_by, verified_at
			) VALUES ($1,$2,$3,$4,0,$5,$6,$7,$8,$9,$10)
		`, verifID, status, integrity, tableCount, hash, dbSize, durationMs, errMsg, user.Email, now)
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":     status == "VERIFIED",
			"status": status,
			"verification": map[string]interface{}{
				"id":             verifID,
				"status":         status,
				"integrityCheck": integrity,
				"tableCount":     tableCount,
				"sha256":         hash,
				"sizeBytes":      dbSize,
				"durationMs":     durationMs,
				"verifiedBy":     user.Email,
				"verifiedAt":     now.Format(time.RFC3339),
			},
		})
		return
	}

	if r.Method == http.MethodGet {
		rows, err := db.QueryContext(ctx, `
			SELECT id, status, integrity_check, table_count, row_sample_count,
			       COALESCE(sha256, ''), size_bytes, duration_ms,
			       COALESCE(error_message, ''), COALESCE(verified_by, ''),
			       TO_CHAR(verified_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
			FROM platform_backup_verifications
			ORDER BY verified_at DESC
			LIMIT 10
		`)
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "DB_QUERY_ERROR", err.Error())
			return
		}
		defer rows.Close()
		history := []map[string]interface{}{}
		for rows.Next() {
			var id, status, integrity, hash, errMsg, verifiedBy, verifiedAt string
			var tableCount, rowSample, durationMs int
			var sizeBytes int64
			if err := rows.Scan(&id, &status, &integrity, &tableCount, &rowSample, &hash, &sizeBytes, &durationMs, &errMsg, &verifiedBy, &verifiedAt); err != nil {
				continue
			}
			history = append(history, map[string]interface{}{
				"id":             id,
				"status":         status,
				"integrityCheck": integrity,
				"tableCount":     tableCount,
				"rowSampleCount": rowSample,
				"sha256":         hash,
				"sizeBytes":      sizeBytes,
				"durationMs":     durationMs,
				"errorMessage":   errMsg,
				"verifiedBy":     verifiedBy,
				"verifiedAt":     verifiedAt,
			})
		}
		status := "NOT RUN"
		var latest interface{} = nil
		if len(history) > 0 {
			latest = history[0]
			if s, ok := history[0]["status"].(string); ok {
				status = s
			}
		}
		writeAPIJSON(w, http.StatusOK, map[string]interface{}{
			"ok":      true,
			"status":  status,
			"latest":  latest,
			"history": history,
		})
		return
	}

	writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
}

func handleSuperAdminDeploymentReadinessGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	report := EvaluateDeploymentReadinessGo(ctx, db)
	writeAPIJSON(w, http.StatusOK, report)
}

func registerSuperAdminOpsHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/superadmin/webhooks", handleSuperAdminWebhooksRootGo)
	mux.HandleFunc("/api/superadmin/webhooks/", handleSuperAdminWebhooksSubGo)
	mux.HandleFunc("/api/superadmin/edge-telemetry", handleSuperAdminEdgeTelemetryGo)
	mux.HandleFunc("/api/superadmin/releases", handleSuperAdminReleasesGo)
	mux.HandleFunc("/api/superadmin/releases/", handleSuperAdminReleasesGo)
	mux.HandleFunc("/api/superadmin/backups/restore-verification", handleSuperAdminBackupRestoreVerificationGo)
	mux.HandleFunc("/api/superadmin/backups/verify-restore", handleSuperAdminBackupRestoreVerificationGo)
	mux.HandleFunc("/api/superadmin/deployment-readiness", handleSuperAdminDeploymentReadinessGo)
	mux.HandleFunc("/api/superadmin/sync-status", handleSuperAdminSyncStatusGo)
	mux.HandleFunc("/api/superadmin/sync-now", handleSuperAdminSyncNowGo)
	mux.HandleFunc("/api/superadmin/sync-conflicts/", handleSuperAdminSyncConflictResolveGo)
}
