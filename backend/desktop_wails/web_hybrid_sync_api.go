package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
)

type HybridSyncTableSpecGo struct {
	SQLiteTable string `json:"tableName"`
	PGTable     string `json:"pgTable"`
	Category    string `json:"category"`
	TenantCol   string `json:"tenantCol"`
	PrimaryKeys string `json:"primaryKeys"`
}

var safeHybridIdentGoRe = regexp.MustCompile(`^[a-z_][a-z0-9_]*$`)

var HybridSyncTableCatalogGo = []HybridSyncTableSpecGo{
	// Core & Retail
	{SQLiteTable: "local_tenants", PGTable: "tenants", Category: "core", TenantCol: "tenant_id", PrimaryKeys: "tenant_id"},
	{SQLiteTable: "auth_passkeys", PGTable: "auth_passkeys", Category: "core", TenantCol: "tenant_id", PrimaryKeys: "credential_id"},
	{SQLiteTable: "local_pos_orders", PGTable: "local_pos_orders", Category: "retail", TenantCol: "tenant_id", PrimaryKeys: "id"},

	// School ERP Core
	{SQLiteTable: "local_school_branches", PGTable: "local_school_branches", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_wings", PGTable: "local_school_wings", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_workspaces", PGTable: "local_school_workspaces", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "tenant_id"},
	{SQLiteTable: "local_school_students", PGTable: "local_school_students", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_teachers", PGTable: "local_school_teachers", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_staff", PGTable: "local_school_staff", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_principals", PGTable: "local_school_principals", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_admissions", PGTable: "local_school_admissions", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_parent_student_links", PGTable: "local_school_parent_student_links", Category: "school_core", TenantCol: "tenant_id", PrimaryKeys: "id"},

	// School Payments & Finance
	{SQLiteTable: "local_school_fees", PGTable: "local_school_fees", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_concessions", PGTable: "local_school_concessions", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_reconciliation", PGTable: "local_school_reconciliation", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_petty_vouchers", PGTable: "local_school_petty_vouchers", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_payment_gateways", PGTable: "local_school_payment_gateways", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_gateway_settings", PGTable: "local_school_gateway_settings", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "tenant_id"},
	{SQLiteTable: "local_school_payment_transactions", PGTable: "local_school_payment_transactions", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "id"},

	// School Biometrics & Hardware
	{SQLiteTable: "local_school_attendance", PGTable: "local_school_attendance", Category: "school_biometrics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_face_profiles", PGTable: "local_school_face_profiles", Category: "school_biometrics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_fingerprint_profiles", PGTable: "local_school_fingerprint_profiles", Category: "school_biometrics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_hardware_devices", PGTable: "local_school_hardware_devices", Category: "school_biometrics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_attendance_policy", PGTable: "local_school_attendance_policy", Category: "school_biometrics", TenantCol: "tenant_id", PrimaryKeys: "tenant_id"},

	// School Academics, Comms & QR
	{SQLiteTable: "local_school_exams", PGTable: "local_school_exams", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_results", PGTable: "local_school_results", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_homework", PGTable: "local_school_homework", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_homework_submissions", PGTable: "local_school_homework_submissions", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_study_materials", PGTable: "local_school_study_materials", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_lesson_plans", PGTable: "local_school_lesson_plans", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_substitutions", PGTable: "local_school_substitutions", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_messages", PGTable: "local_school_messages", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_leaves", PGTable: "local_school_leaves", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_complaints", PGTable: "local_school_complaints", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_audit_logs", PGTable: "local_school_audit_logs", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_print_verifications", PGTable: "local_school_print_verifications", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_qr_scan_logs", PGTable: "local_school_qr_scan_logs", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_qr_scanner_access", PGTable: "local_school_qr_scanner_access", Category: "school_academics", TenantCol: "tenant_id", PrimaryKeys: "tenant_id"},

	// School Live Classes
	{SQLiteTable: "local_school_live_rooms", PGTable: "local_school_live_rooms", Category: "school_live", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_live_participants", PGTable: "local_school_live_participants", Category: "school_live", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_live_recordings", PGTable: "local_school_live_recordings", Category: "school_live", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_live_chat_logs", PGTable: "local_school_live_chat_logs", Category: "school_live", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_live_policies", PGTable: "local_school_live_policies", Category: "school_live", TenantCol: "tenant_id", PrimaryKeys: "tenant_id"},

	// Step 3.3 Normalized Workspace Tables (7)
	{SQLiteTable: "local_school_timetables", PGTable: "local_school_timetables", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_transport_routes", PGTable: "local_school_transport_routes", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_library_books", PGTable: "local_school_library_books", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_library_circulation", PGTable: "local_school_library_circulation", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_hostel_rooms", PGTable: "local_school_hostel_rooms", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_payroll", PGTable: "local_school_payroll", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_alumni", PGTable: "local_school_alumni", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},

	// Step 3.4 Rollover & Reminder Logs (4)
	{SQLiteTable: "local_school_promotion_batches", PGTable: "local_school_promotion_batches", Category: "school_rollover", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_promotion_logs", PGTable: "local_school_promotion_logs", Category: "school_rollover", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_fee_reminder_schedules", PGTable: "local_school_fee_reminder_schedules", Category: "school_rollover", TenantCol: "tenant_id", PrimaryKeys: "tenant_id"},
	{SQLiteTable: "local_school_fee_reminder_logs", PGTable: "local_school_fee_reminder_logs", Category: "school_rollover", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},

	// Step 3.5 Extended Normalized School Workspace Tables (10)
	{SQLiteTable: "local_school_visitor_passes", PGTable: "local_school_visitor_passes", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_medical_records", PGTable: "local_school_medical_records", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_disciplinary_incidents", PGTable: "local_school_disciplinary_incidents", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_assets", PGTable: "local_school_assets", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_stock_logs", PGTable: "local_school_stock_logs", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_expenses", PGTable: "local_school_expenses", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_events", PGTable: "local_school_events", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_campus_feed", PGTable: "local_school_campus_feed", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_inspections", PGTable: "local_school_inspections", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_syllabus", PGTable: "local_school_syllabus", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "tenant_id,id"},
	{SQLiteTable: "local_school_master_invoices", PGTable: "local_school_master_invoices", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_promissory_bonds", PGTable: "local_school_promissory_bonds", Category: "school_payments", TenantCol: "tenant_id", PrimaryKeys: "id"},
	{SQLiteTable: "local_school_library_alert_logs", PGTable: "local_school_library_alert_logs", Category: "school_normalized", TenantCol: "tenant_id", PrimaryKeys: "id"},
}

func ComputeHybridSyncBackoffSecondsGo(attempts int) int {
	if attempts < 1 {
		attempts = 1
	}
	delay := 5 << (attempts - 1)
	if delay > 300 || delay <= 0 {
		return 300
	}
	return delay
}

func parseHybridTimestampMsGo(raw string) int64 {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0
	}
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02 15:04:05", "2006-01-02"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.UnixMilli()
		}
	}
	return 0
}

func ResolveHybridSyncConflictGo(localVer, remoteVer int, localUpdatedAt, remoteUpdatedAt string) string {
	if localVer < 1 {
		localVer = 1
	}
	if remoteVer < 1 {
		remoteVer = 1
	}
	if remoteVer > localVer {
		return "remote"
	}
	if localVer > remoteVer {
		return "local"
	}
	localTs := parseHybridTimestampMsGo(localUpdatedAt)
	remoteTs := parseHybridTimestampMsGo(remoteUpdatedAt)
	if remoteTs > localTs+500 {
		return "remote"
	}
	return "local"
}

func rebindHybridSQL(query string, isPG bool) string {
	if !isPG {
		return query
	}
	var b strings.Builder
	idx := 1
	for i := 0; i < len(query); i++ {
		if query[i] == '?' {
			b.WriteString(fmt.Sprintf("$%d", idx))
			idx++
		} else {
			b.WriteByte(query[i])
		}
	}
	return b.String()
}

func EnsureHybridSyncSchemaGo(ctx context.Context, db *sql.DB, isPG bool) error {
	if db == nil {
		return nil
	}
	tsCol := "DATETIME DEFAULT CURRENT_TIMESTAMP"
	if isPG {
		tsCol = "TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP"
	}
	stmts := []string{
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_hybrid_sync_state (
			table_name VARCHAR(128) PRIMARY KEY,
			last_pulled_at TEXT DEFAULT '',
			last_pushed_at TEXT DEFAULT '',
			pushed_count INTEGER DEFAULT 0,
			pulled_count INTEGER DEFAULT 0,
			conflict_count INTEGER DEFAULT 0,
			retry_count INTEGER DEFAULT 0,
			next_retry_at TEXT DEFAULT '',
			last_status VARCHAR(64) DEFAULT 'IDLE',
			last_error TEXT DEFAULT '',
			updated_at %s
		)`, tsCol),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_hybrid_sync_conflicts (
			id VARCHAR(128) PRIMARY KEY,
			table_name VARCHAR(128) NOT NULL,
			tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			record_key VARCHAR(255) NOT NULL,
			local_version INTEGER DEFAULT 1,
			remote_version INTEGER DEFAULT 1,
			local_updated_at TEXT DEFAULT '',
			remote_updated_at TEXT DEFAULT '',
			resolution VARCHAR(64) DEFAULT 'REMOTE_WINS',
			local_snapshot_json TEXT DEFAULT '{}',
			remote_snapshot_json TEXT DEFAULT '{}',
			resolved_by VARCHAR(255) DEFAULT 'auto-crdt',
			resolved_at TEXT DEFAULT '',
			created_at %s
		)`, tsCol),
		fmt.Sprintf(`CREATE TABLE IF NOT EXISTS local_hybrid_sync_failures (
			table_name VARCHAR(128) NOT NULL,
			record_key VARCHAR(255) NOT NULL,
			tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
			attempts INTEGER DEFAULT 1,
			next_retry_at VARCHAR(128) NOT NULL,
			last_error TEXT DEFAULT '',
			dead_lettered INTEGER DEFAULT 0,
			updated_at %s,
			PRIMARY KEY (table_name, record_key)
		)`, tsCol),
	}
	for _, stmt := range stmts {
		if _, err := db.ExecContext(ctx, stmt); err != nil {
			return err
		}
	}
	return nil
}

func queryHybridSyncStatusGo(ctx context.Context, db *sql.DB, tenantID string, includeHealthy bool) map[string]interface{} {
	isPG := isPostgresDriverConfigured()
	_ = EnsureHybridSyncSchemaGo(ctx, db, isPG)

	type stateRec struct {
		lastPulled  string
		lastPushed  string
		pushed      int
		pulled      int
		conflicts   int
		retry       int
		nextRetryAt string
		status      string
		errMsg      string
	}
	states := map[string]stateRec{}
	if rows, err := db.QueryContext(ctx, `SELECT table_name, COALESCE(last_pulled_at,''), COALESCE(last_pushed_at,''), COALESCE(pushed_count,0), COALESCE(pulled_count,0), COALESCE(conflict_count,0), COALESCE(retry_count,0), COALESCE(next_retry_at,''), COALESCE(last_status,'IDLE'), COALESCE(last_error,'') FROM local_hybrid_sync_state`); err == nil {
		for rows.Next() {
			var tbl string
			var s stateRec
			if scanErr := rows.Scan(&tbl, &s.lastPulled, &s.lastPushed, &s.pushed, &s.pulled, &s.conflicts, &s.retry, &s.nextRetryAt, &s.status, &s.errMsg); scanErr == nil {
				states[tbl] = s
			}
		}
		_ = rows.Close()
	}

	tables := make([]map[string]interface{}, 0, len(HybridSyncTableCatalogGo))
	totalRows := 0
	pendingTotal := 0
	totalFailures := 0

	for _, spec := range HybridSyncTableCatalogGo {
		tbl := spec.SQLiteTable
		if isPG {
			tbl = spec.PGTable
		}
		if !safeHybridIdentGoRe.MatchString(tbl) {
			continue
		}
		filterTenant := strings.TrimSpace(tenantID) != "" && spec.TenantCol != ""
		var allSQL, pendSQL string
		var args []interface{}
		if filterTenant {
			allSQL = rebindHybridSQL(fmt.Sprintf(`SELECT COUNT(*) FROM "%s" WHERE "%s" = ?`, tbl, spec.TenantCol), isPG)
			pendSQL = rebindHybridSQL(fmt.Sprintf(`SELECT COUNT(*) FROM "%s" WHERE "%s" = ? AND COALESCE(is_synced, 0) = 0`, tbl, spec.TenantCol), isPG)
			args = []interface{}{strings.TrimSpace(tenantID)}
		} else {
			allSQL = fmt.Sprintf(`SELECT COUNT(*) FROM "%s"`, tbl)
			pendSQL = fmt.Sprintf(`SELECT COUNT(*) FROM "%s" WHERE COALESCE(is_synced, 0) = 0`, tbl)
		}

		var rTotal, rPend int
		if err := db.QueryRowContext(ctx, allSQL, args...).Scan(&rTotal); err != nil {
			continue
		}
		_ = db.QueryRowContext(ctx, pendSQL, args...).Scan(&rPend)

		var failCount int
		if filterTenant {
			_ = db.QueryRowContext(ctx, rebindHybridSQL(`SELECT COUNT(*) FROM local_hybrid_sync_failures WHERE table_name = ? AND tenant_id = ?`, isPG), spec.SQLiteTable, strings.TrimSpace(tenantID)).Scan(&failCount)
		} else {
			_ = db.QueryRowContext(ctx, rebindHybridSQL(`SELECT COUNT(*) FROM local_hybrid_sync_failures WHERE table_name = ?`, isPG), spec.SQLiteTable).Scan(&failCount)
		}

		totalRows += rTotal
		pendingTotal += rPend
		totalFailures += failCount

		st, hasState := states[spec.SQLiteTable]
		if includeHealthy || rPend > 0 || failCount > 0 || rTotal > 0 || hasState {
			statusLabel := st.status
			if failCount > 0 {
				statusLabel = "BACKOFF"
			} else if rPend > 0 {
				statusLabel = "PENDING_PUSH"
			} else if statusLabel == "" {
				statusLabel = "IDLE"
			}
			syncedRows := rTotal - rPend
			if syncedRows < 0 {
				syncedRows = 0
			}
			tables = append(tables, map[string]interface{}{
				"tableName":       spec.SQLiteTable,
				"pgTable":         spec.PGTable,
				"category":        spec.Category,
				"totalRows":       rTotal,
				"pendingRows":     rPend,
				"syncedRows":      syncedRows,
				"retryQueueCount": failCount,
				"pushedCount":     st.pushed,
				"pulledCount":     st.pulled,
				"conflictCount":   st.conflicts,
				"lastPushedAt":    st.lastPushed,
				"lastPulledAt":    st.lastPulled,
				"lastStatus":      statusLabel,
				"lastError":       st.errMsg,
			})
		}
	}

	conflicts := make([]map[string]interface{}, 0)
	var confSQL string
	var confArgs []interface{}
	if strings.TrimSpace(tenantID) != "" {
		confSQL = rebindHybridSQL(`SELECT id, table_name, tenant_id, record_key, local_version, remote_version, COALESCE(local_updated_at,''), COALESCE(remote_updated_at,''), COALESCE(resolution,''), COALESCE(resolved_by,''), COALESCE(resolved_at,'') FROM local_hybrid_sync_conflicts WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 30`, isPG)
		confArgs = []interface{}{strings.TrimSpace(tenantID)}
	} else {
		confSQL = `SELECT id, table_name, tenant_id, record_key, local_version, remote_version, COALESCE(local_updated_at,''), COALESCE(remote_updated_at,''), COALESCE(resolution,''), COALESCE(resolved_by,''), COALESCE(resolved_at,'') FROM local_hybrid_sync_conflicts ORDER BY created_at DESC LIMIT 30`
	}
	if rows, err := db.QueryContext(ctx, confSQL, confArgs...); err == nil {
		for rows.Next() {
			var id, tbl, tid, rk, lUpd, rUpd, resLabel, resBy, resAt string
			var lVer, rVer int
			if scanErr := rows.Scan(&id, &tbl, &tid, &rk, &lVer, &rVer, &lUpd, &rUpd, &resLabel, &resBy, &resAt); scanErr == nil {
				conflicts = append(conflicts, map[string]interface{}{
					"id":                id,
					"table_name":        tbl,
					"tenant_id":         tid,
					"record_key":        rk,
					"local_version":     lVer,
					"remote_version":    rVer,
					"local_updated_at":  lUpd,
					"remote_updated_at": rUpd,
					"resolution":        resLabel,
					"resolved_by":       resBy,
					"resolved_at":       resAt,
				})
			}
		}
		_ = rows.Close()
	}

	mode := "OFFLINE_SQLITE_QUEUE"
	if isPG {
		mode = "DUAL_DB_ACTIVE"
	}

	return map[string]interface{}{
		"ok":                true,
		"mode":              mode,
		"tenantScope":       firstNonEmpty(strings.TrimSpace(tenantID), "ALL"),
		"catalogTableCount": len(HybridSyncTableCatalogGo),
		"targets": map[string]interface{}{
			"sqlite":             !isPG,
			"postgresConfigured": isPG,
			"postgresConnected":  isPG,
		},
		"summary": map[string]interface{}{
			"totalRows":       totalRows,
			"pendingTotal":    pendingTotal,
			"retryQueueCount": totalFailures,
			"conflictCount":   len(conflicts),
		},
		"tables":          tables,
		"recentConflicts": conflicts,
	}
}

func executeHybridSyncConflictResolveGo(ctx context.Context, db *sql.DB, conflictID, strategy, resolvedBy, tenantScope string) (int, map[string]interface{}) {
	isPG := isPostgresDriverConfigured()
	_ = EnsureHybridSyncSchemaGo(ctx, db, isPG)

	strat := strings.ToLower(strings.TrimSpace(strategy))
	if strat != "keep_local" && strat != "keep_remote" {
		return http.StatusBadRequest, map[string]interface{}{
			"ok":      false,
			"code":    "INVALID_STRATEGY",
			"message": "strategy must be 'keep_local' or 'keep_remote'.",
		}
	}

	var tblName, tid, recordKey string
	var lVer, rVer int
	err := db.QueryRowContext(
		ctx,
		rebindHybridSQL(`SELECT table_name, tenant_id, record_key, COALESCE(local_version,1), COALESCE(remote_version,1) FROM local_hybrid_sync_conflicts WHERE id = ?`, isPG),
		conflictID,
	).Scan(&tblName, &tid, &recordKey, &lVer, &rVer)
	if err != nil {
		return http.StatusNotFound, map[string]interface{}{
			"ok":      false,
			"code":    "CONFLICT_NOT_FOUND",
			"message": "Sync conflict record not found.",
		}
	}
	if strings.TrimSpace(tenantScope) != "" && tid != strings.TrimSpace(tenantScope) {
		return http.StatusForbidden, map[string]interface{}{
			"ok":      false,
			"code":    "TENANT_FORBIDDEN",
			"message": "Conflict belongs to a different tenant.",
		}
	}

	nowIso := time.Now().UTC().Format(time.RFC3339)
	resolution := "RESOLVED_REMOTE"
	if strat == "keep_local" {
		resolution = "RESOLVED_LOCAL"
		nextVer := lVer
		if rVer > nextVer {
			nextVer = rVer
		}
		nextVer++

		var spec *HybridSyncTableSpecGo
		for i := range HybridSyncTableCatalogGo {
			if HybridSyncTableCatalogGo[i].SQLiteTable == tblName {
				spec = &HybridSyncTableCatalogGo[i]
				break
			}
		}
		if spec != nil {
			targetTbl := spec.SQLiteTable
			if isPG {
				targetTbl = spec.PGTable
			}
			pks := strings.Split(spec.PrimaryKeys, ",")
			keyParts := strings.Split(recordKey, "::")
			if safeHybridIdentGoRe.MatchString(targetTbl) && len(pks) > 0 && len(pks) == len(keyParts) {
				whereParts := make([]string, 0, len(pks))
				args := make([]interface{}, 0, len(pks)+2)
				args = append(args, nextVer, nowIso)
				validPKs := true
				for i, pk := range pks {
					pkClean := strings.TrimSpace(pk)
					if !safeHybridIdentGoRe.MatchString(pkClean) {
						validPKs = false
						break
					}
					whereParts = append(whereParts, fmt.Sprintf(`"%s" = ?`, pkClean))
					args = append(args, keyParts[i])
				}
				if validPKs {
					updSQL := rebindHybridSQL(fmt.Sprintf(`UPDATE "%s" SET version = ?, is_synced = 0, updated_at = ? WHERE %s`, targetTbl, strings.Join(whereParts, " AND ")), isPG)
					_, _ = db.ExecContext(ctx, updSQL, args...)
				}
			}
		}
	}

	_, _ = db.ExecContext(
		ctx,
		rebindHybridSQL(`UPDATE local_hybrid_sync_conflicts SET resolution = ?, resolved_by = ?, resolved_at = ? WHERE id = ?`, isPG),
		resolution,
		firstNonEmpty(resolvedBy, "operator"),
		nowIso,
		conflictID,
	)

	return http.StatusOK, map[string]interface{}{
		"ok": true,
		"conflict": map[string]interface{}{
			"id":          conflictID,
			"table_name":  tblName,
			"tenant_id":   tid,
			"record_key":  recordKey,
			"resolution":  resolution,
			"resolved_by": firstNonEmpty(resolvedBy, "operator"),
			"resolved_at": nowIso,
		},
	}
}

func handleSuperAdminSyncStatusGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use GET.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	tid := strings.TrimSpace(r.URL.Query().Get("tenantId"))
	includeHealthy := strings.EqualFold(r.URL.Query().Get("includeHealthy"), "true")
	writeAPIJSON(w, http.StatusOK, queryHybridSyncStatusGo(ctx, db, tid, includeHealthy))
}

func handleSuperAdminSyncNowGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	db, _, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	var body struct {
		Direction  string `json:"direction"`
		TenantID   string `json:"tenantId"`
		ForceRetry bool   `json:"forceRetry"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	dir := strings.ToLower(strings.TrimSpace(body.Direction))
	if dir != "push" && dir != "pull" {
		dir = "both"
	}
	status := queryHybridSyncStatusGo(ctx, db, strings.TrimSpace(body.TenantID), false)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"direction":      dir,
		"tenantId":       firstNonEmpty(strings.TrimSpace(body.TenantID), "ALL"),
		"targets":        status["targets"],
		"statusSnapshot": status,
	})
}

func handleSuperAdminSyncConflictResolveGo(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	db, user, ok := requirePlatformSuperadminGo(ctx, w, r)
	if !ok {
		return
	}
	defer db.Close()

	trimmed := strings.TrimPrefix(r.URL.Path, "/api/superadmin/sync-conflicts/")
	parts := strings.Split(strings.Trim(trimmed, "/"), "/")
	if len(parts) != 2 || parts[1] != "resolve" || strings.TrimSpace(parts[0]) == "" {
		writeAPIError(w, http.StatusNotFound, "ROUTE_NOT_FOUND", "Unknown sync-conflict action.")
		return
	}
	var body struct {
		Strategy string `json:"strategy"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	code, resp := executeHybridSyncConflictResolveGo(ctx, db, parts[0], body.Strategy, user.Email, "")
	writeAPIJSON(w, code, resp)
}

func handleSchoolSyncStatusGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use GET.")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if role == "student" || role == "parent" {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Not authorized to inspect sync telemetry.")
		return
	}
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	includeHealthy := strings.EqualFold(r.URL.Query().Get("includeHealthy"), "true")
	writeAPIJSON(w, http.StatusOK, queryHybridSyncStatusGo(r.Context(), db, tid, includeHealthy))
}

func handleSchoolSyncNowGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	role := resolveSchoolUserRole(r)
	if role == "student" || role == "parent" || role == "teacher" {
		writePhase3Error(w, http.StatusForbidden, "ROLE_FORBIDDEN", "Only School Owner, Principal, or Accountant can trigger sync.")
		return
	}
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	var body struct {
		Direction string `json:"direction"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	dir := strings.ToLower(strings.TrimSpace(body.Direction))
	if dir != "push" && dir != "pull" {
		dir = "both"
	}
	status := queryHybridSyncStatusGo(r.Context(), db, tid, false)
	writeAPIJSON(w, http.StatusOK, map[string]interface{}{
		"ok":             true,
		"direction":      dir,
		"tenantId":       tid,
		"targets":        status["targets"],
		"statusSnapshot": status,
	})
}

func handleSchoolSyncConflictResolveGo(w http.ResponseWriter, r *http.Request) {
	if phase3Begin(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writePhase3Error(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Use POST.")
		return
	}
	if !enforceAuthenticatedRequestScopeGo(w, r) {
		return
	}
	if !requireSchoolOwnerRole(w, r) {
		return
	}
	db := getGlobalWebDB()
	if db == nil {
		writePhase3Error(w, http.StatusServiceUnavailable, "DATABASE_UNAVAILABLE", "Database is not initialized.")
		return
	}
	tid := resolveSchoolTenantID(r, "")
	trimmed := strings.TrimPrefix(r.URL.Path, "/api/school/sync-conflicts/")
	parts := strings.Split(strings.Trim(trimmed, "/"), "/")
	if len(parts) != 2 || parts[1] != "resolve" || strings.TrimSpace(parts[0]) == "" {
		writePhase3Error(w, http.StatusNotFound, "ROUTE_NOT_FOUND", "Unknown sync-conflict action.")
		return
	}
	var body struct {
		Strategy string `json:"strategy"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	code, resp := executeHybridSyncConflictResolveGo(r.Context(), db, parts[0], body.Strategy, firstNonEmpty(r.Header.Get("X-User-Id"), "school-owner"), tid)
	writeAPIJSON(w, code, resp)
}

func registerSchoolHybridSyncHTTPRoutesGo(mux *http.ServeMux) {
	mux.HandleFunc("/api/school/sync-status", handleSchoolSyncStatusGo)
	mux.HandleFunc("/api/school/sync-now", handleSchoolSyncNowGo)
	mux.HandleFunc("/api/school/sync-conflicts/", handleSchoolSyncConflictResolveGo)
}
