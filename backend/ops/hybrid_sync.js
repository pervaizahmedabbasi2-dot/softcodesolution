import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { doc, setDoc, collection, getDocs } from '../auth_security/firebase_admin_db.js';
import { isEncryptedCiphertext } from '../auth_security/crypto_vault.js';

const require = createRequire(import.meta.url);
const SAFE_IDENT_RE = /^[a-z_][a-z0-9_]*$/;

export const HYBRID_SYNC_TABLE_CATALOG = [
  // Core tenants, passkeys & retail
  {
    sqliteTable: 'local_tenants',
    pgTable: 'tenants',
    firestoreCollection: 'clients',
    primaryKeys: ['tenant_id'],
    tenantCol: 'tenant_id',
    category: 'core',
    skipInsertColsPG: ['id', 'is_synced', 'sync_error_log'],
    redactSnapshotCols: ['password_hash', 'biometric_hash']
  },
  {
    sqliteTable: 'auth_passkeys',
    pgTable: 'auth_passkeys',
    firestoreCollection: 'passkeys',
    primaryKeys: ['credential_id'],
    tenantCol: 'tenant_id',
    category: 'core',
    skipInsertColsPG: ['id'],
    redactSnapshotCols: ['public_key_spki']
  },
  {
    sqliteTable: 'local_pos_orders',
    pgTable: 'local_pos_orders',
    firestoreCollection: 'retail_orders',
    primaryKeys: ['id'],
    tenantCol: 'tenant_id',
    category: 'retail',
    pullEnabled: false
  },

  // School ERP Core Structure & Directory
  { sqliteTable: 'local_school_branches', pgTable: 'local_school_branches', firestoreCollection: 'school_branches', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_core' },
  { sqliteTable: 'local_school_wings', pgTable: 'local_school_wings', firestoreCollection: 'school_wings', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_core' },
  { sqliteTable: 'local_school_workspaces', pgTable: 'local_school_workspaces', firestoreCollection: 'school_workspaces', primaryKeys: ['tenant_id'], tenantCol: 'tenant_id', category: 'school_core' },
  { sqliteTable: 'local_school_students', pgTable: 'local_school_students', firestoreCollection: 'school_students', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_core' },
  { sqliteTable: 'local_school_teachers', pgTable: 'local_school_teachers', firestoreCollection: 'school_teachers', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_core' },
  { sqliteTable: 'local_school_staff', pgTable: 'local_school_staff', firestoreCollection: 'school_staff', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_core' },
  { sqliteTable: 'local_school_principals', pgTable: 'local_school_principals', firestoreCollection: 'school_principals', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_core' },
  { sqliteTable: 'local_school_admissions', pgTable: 'local_school_admissions', firestoreCollection: 'school_admissions', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_core' },
  { sqliteTable: 'local_school_parent_student_links', pgTable: 'local_school_parent_student_links', firestoreCollection: 'school_parent_links', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_core' },

  // School Fees, Finance & Gateways
  { sqliteTable: 'local_school_fees', pgTable: 'local_school_fees', firestoreCollection: 'school_fees', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_payments' },
  { sqliteTable: 'local_school_concessions', pgTable: 'local_school_concessions', firestoreCollection: 'school_concessions', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_payments' },
  { sqliteTable: 'local_school_reconciliation', pgTable: 'local_school_reconciliation', firestoreCollection: 'school_reconciliation', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_payments' },
  { sqliteTable: 'local_school_petty_vouchers', pgTable: 'local_school_petty_vouchers', firestoreCollection: 'school_petty_vouchers', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_payments' },
  {
    sqliteTable: 'local_school_payment_gateways',
    pgTable: 'local_school_payment_gateways',
    firestoreCollection: 'school_payment_gateways',
    primaryKeys: ['id'],
    tenantCol: 'tenant_id',
    category: 'school_payments',
    redactSnapshotCols: ['merchant_secret_enc', 'integrity_salt_enc']
  },
  { sqliteTable: 'local_school_gateway_settings', pgTable: 'local_school_gateway_settings', firestoreCollection: 'school_gateway_settings', primaryKeys: ['tenant_id'], tenantCol: 'tenant_id', category: 'school_payments' },
  { sqliteTable: 'local_school_payment_transactions', pgTable: 'local_school_payment_transactions', firestoreCollection: 'school_payment_transactions', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_payments' },

  // Biometrics, Attendance & Hardware
  { sqliteTable: 'local_school_attendance', pgTable: 'local_school_attendance', firestoreCollection: 'school_attendance', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_biometrics' },
  { sqliteTable: 'local_school_face_profiles', pgTable: 'local_school_face_profiles', firestoreCollection: 'school_face_profiles', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_biometrics' },
  { sqliteTable: 'local_school_fingerprint_profiles', pgTable: 'local_school_fingerprint_profiles', firestoreCollection: 'school_fingerprint_profiles', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_biometrics' },
  {
    sqliteTable: 'local_school_hardware_devices',
    pgTable: 'local_school_hardware_devices',
    firestoreCollection: 'school_hardware_devices',
    primaryKeys: ['id'],
    tenantCol: 'tenant_id',
    category: 'school_biometrics',
    redactSnapshotCols: ['device_secret_hash']
  },
  { sqliteTable: 'local_school_attendance_policy', pgTable: 'local_school_attendance_policy', firestoreCollection: 'school_attendance_policy', primaryKeys: ['tenant_id'], tenantCol: 'tenant_id', category: 'school_biometrics' },

  // Academics, Exams, Homework, Comms & QR Verification
  { sqliteTable: 'local_school_exams', pgTable: 'local_school_exams', firestoreCollection: 'school_exams', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_results', pgTable: 'local_school_results', firestoreCollection: 'school_results', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_homework', pgTable: 'local_school_homework', firestoreCollection: 'school_homework', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_homework_submissions', pgTable: 'local_school_homework_submissions', firestoreCollection: 'school_homework_submissions', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_study_materials', pgTable: 'local_school_study_materials', firestoreCollection: 'school_study_materials', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_lesson_plans', pgTable: 'local_school_lesson_plans', firestoreCollection: 'school_lesson_plans', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_substitutions', pgTable: 'local_school_substitutions', firestoreCollection: 'school_substitutions', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_messages', pgTable: 'local_school_messages', firestoreCollection: 'school_messages', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_leaves', pgTable: 'local_school_leaves', firestoreCollection: 'school_leaves', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_complaints', pgTable: 'local_school_complaints', firestoreCollection: 'school_complaints', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_audit_logs', pgTable: 'local_school_audit_logs', firestoreCollection: 'school_audit_logs', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_print_verifications', pgTable: 'local_school_print_verifications', firestoreCollection: 'school_print_verifications', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_qr_scan_logs', pgTable: 'local_school_qr_scan_logs', firestoreCollection: 'school_qr_scan_logs', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_academics' },
  { sqliteTable: 'local_school_qr_scanner_access', pgTable: 'local_school_qr_scanner_access', firestoreCollection: 'school_qr_scanner_access', primaryKeys: ['tenant_id'], tenantCol: 'tenant_id', category: 'school_academics' },

  // Live Classes & Virtual School
  { sqliteTable: 'local_school_live_rooms', pgTable: 'local_school_live_rooms', firestoreCollection: 'school_live_rooms', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_live' },
  { sqliteTable: 'local_school_live_participants', pgTable: 'local_school_live_participants', firestoreCollection: 'school_live_participants', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_live' },
  { sqliteTable: 'local_school_live_recordings', pgTable: 'local_school_live_recordings', firestoreCollection: 'school_live_recordings', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_live' },
  { sqliteTable: 'local_school_live_chat_logs', pgTable: 'local_school_live_chat_logs', firestoreCollection: 'school_live_chat_logs', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_live' },
  { sqliteTable: 'local_school_live_policies', pgTable: 'local_school_live_policies', firestoreCollection: 'school_live_policies', primaryKeys: ['tenant_id'], tenantCol: 'tenant_id', category: 'school_live' },

  // Step 3.3 Normalized Workspace Tables (7)
  { sqliteTable: 'local_school_timetables', pgTable: 'local_school_timetables', firestoreCollection: 'school_timetables', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_transport_routes', pgTable: 'local_school_transport_routes', firestoreCollection: 'school_transport_routes', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_library_books', pgTable: 'local_school_library_books', firestoreCollection: 'school_library_books', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_library_circulation', pgTable: 'local_school_library_circulation', firestoreCollection: 'school_library_circulation', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_hostel_rooms', pgTable: 'local_school_hostel_rooms', firestoreCollection: 'school_hostel_rooms', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_payroll', pgTable: 'local_school_payroll', firestoreCollection: 'school_payroll', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_alumni', pgTable: 'local_school_alumni', firestoreCollection: 'school_alumni', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },

  // Step 3.4 Academic Year Rollover & Fee Reminder Logs (4)
  { sqliteTable: 'local_school_promotion_batches', pgTable: 'local_school_promotion_batches', firestoreCollection: 'school_promotion_batches', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_rollover' },
  { sqliteTable: 'local_school_promotion_logs', pgTable: 'local_school_promotion_logs', firestoreCollection: 'school_promotion_logs', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_rollover' },
  { sqliteTable: 'local_school_fee_reminder_schedules', pgTable: 'local_school_fee_reminder_schedules', firestoreCollection: 'school_fee_reminder_schedules', primaryKeys: ['tenant_id'], tenantCol: 'tenant_id', category: 'school_rollover' },
  { sqliteTable: 'local_school_fee_reminder_logs', pgTable: 'local_school_fee_reminder_logs', firestoreCollection: 'school_fee_reminder_logs', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_rollover' },

  // Step 3.5 Extended Normalized School Workspace Tables (10)
  { sqliteTable: 'local_school_visitor_passes', pgTable: 'local_school_visitor_passes', firestoreCollection: 'school_visitor_passes', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_medical_records', pgTable: 'local_school_medical_records', firestoreCollection: 'school_medical_records', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_disciplinary_incidents', pgTable: 'local_school_disciplinary_incidents', firestoreCollection: 'school_disciplinary_incidents', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_assets', pgTable: 'local_school_assets', firestoreCollection: 'school_assets', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_stock_logs', pgTable: 'local_school_stock_logs', firestoreCollection: 'school_stock_logs', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_expenses', pgTable: 'local_school_expenses', firestoreCollection: 'school_expenses', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_events', pgTable: 'local_school_events', firestoreCollection: 'school_events', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_campus_feed', pgTable: 'local_school_campus_feed', firestoreCollection: 'school_campus_feed', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_inspections', pgTable: 'local_school_inspections', firestoreCollection: 'school_inspections', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_syllabus', pgTable: 'local_school_syllabus', firestoreCollection: 'school_syllabus', primaryKeys: ['tenant_id', 'id'], tenantCol: 'tenant_id', category: 'school_normalized' },
  { sqliteTable: 'local_school_master_invoices', pgTable: 'local_school_master_invoices', firestoreCollection: 'school_master_invoices', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_payments' },
  { sqliteTable: 'local_school_promissory_bonds', pgTable: 'local_school_promissory_bonds', firestoreCollection: 'school_promissory_bonds', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_payments' },
  { sqliteTable: 'local_school_library_alert_logs', pgTable: 'local_school_library_alert_logs', firestoreCollection: 'school_library_alert_logs', primaryKeys: ['id'], tenantCol: 'tenant_id', category: 'school_normalized' }
];

const CATALOG_BY_SQLITE_TABLE = new Map(
  HYBRID_SYNC_TABLE_CATALOG.map((entry) => [entry.sqliteTable, entry])
);

function assertSafeIdent(ident) {
  if (!ident || !SAFE_IDENT_RE.test(ident)) {
    throw new Error(`Unsafe SQL identifier blocked: ${String(ident)}`);
  }
  return ident;
}

export function computeBackoffSeconds(attempts = 1) {
  const safeAttempts = Math.max(1, Number(attempts) || 1);
  return Math.min(300, 5 * (2 ** (safeAttempts - 1)));
}

export function parseTimestampMs(raw) {
  if (!raw) return 0;
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw.getTime() : 0;
  const str = String(raw).trim();
  if (!str) return 0;
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(str) && !str.includes('T')
    ? `${str.replace(' ', 'T')}Z`
    : str;
  const parsed = Date.parse(isoCandidate);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function buildRecordKey(row, primaryKeys = ['id']) {
  return primaryKeys.map((pk) => String(row?.[pk] ?? '')).join('::');
}

export function resolveVersionConflict(localRow, remoteRow) {
  const localVersion = Math.max(1, Number(localRow?.version || 1));
  const remoteVersion = Math.max(1, Number(remoteRow?.version || 1));
  const localTs = parseTimestampMs(localRow?.updated_at || localRow?.created_at);
  const remoteTs = parseTimestampMs(remoteRow?.updated_at || remoteRow?.created_at);

  if (remoteVersion > localVersion) {
    return {
      winner: 'remote',
      reason: 'higher_remote_version',
      localVersion,
      remoteVersion,
      localTs,
      remoteTs
    };
  }
  if (localVersion > remoteVersion) {
    return {
      winner: 'local',
      reason: 'higher_local_version',
      localVersion,
      remoteVersion,
      localTs,
      remoteTs
    };
  }
  // Equal versions: deterministic LWW by updated_at timestamp (remote wins tie if strictly newer by >= 500ms)
  if (remoteTs > localTs + 500) {
    return {
      winner: 'remote',
      reason: 'newer_remote_timestamp',
      localVersion,
      remoteVersion,
      localTs,
      remoteTs
    };
  }
  return {
    winner: 'local',
    reason: 'local_lww_default',
    localVersion,
    remoteVersion,
    localTs,
    remoteTs
  };
}

function redactSnapshot(row, entry) {
  const omit = new Set(entry?.redactSnapshotCols || []);
  const out = {};
  for (const [k, v] of Object.entries(row || {})) {
    if (omit.has(k) || /password_hash|secret|salt|token|private_key/i.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string' && v.length > 20000) {
      out[k] = `${v.slice(0, 2000)}...[TRUNCATED]`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeFirestorePayload(row, entry) {
  const omit = new Set(entry?.redactSnapshotCols || []);
  const out = {};
  for (const [k, v] of Object.entries(row || {})) {
    if (omit.has(k) || k === 'password_hash') continue;
    if (v === undefined) continue;
    if (typeof v === 'string' && v.length > 450000) {
      out[k] = '';
      out[`has_${k}`] = true;
    } else {
      out[k] = v;
    }
  }
  if (entry?.sqliteTable === 'local_tenants') {
    out.vault_encrypted = isEncryptedCiphertext(row?.email);
  }
  out.is_synced = 1;
  out.synced_at = new Date().toISOString();
  return out;
}

export function ensureSyncMetadataTables(sqliteDb) {
  if (!sqliteDb) return;
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS local_hybrid_sync_state (
      table_name TEXT PRIMARY KEY,
      last_pulled_at TEXT DEFAULT '',
      last_pushed_at TEXT DEFAULT '',
      pushed_count INTEGER DEFAULT 0,
      pulled_count INTEGER DEFAULT 0,
      conflict_count INTEGER DEFAULT 0,
      retry_count INTEGER DEFAULT 0,
      next_retry_at TEXT DEFAULT '',
      last_status TEXT DEFAULT 'IDLE',
      last_error TEXT DEFAULT '',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS local_hybrid_sync_conflicts (
      id TEXT PRIMARY KEY,
      table_name TEXT NOT NULL,
      tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
      record_key TEXT NOT NULL,
      local_version INTEGER DEFAULT 1,
      remote_version INTEGER DEFAULT 1,
      local_updated_at TEXT DEFAULT '',
      remote_updated_at TEXT DEFAULT '',
      resolution TEXT DEFAULT 'REMOTE_WINS',
      local_snapshot_json TEXT DEFAULT '{}',
      remote_snapshot_json TEXT DEFAULT '{}',
      resolved_by TEXT DEFAULT 'auto-crdt',
      resolved_at TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS local_hybrid_sync_failures (
      table_name TEXT NOT NULL,
      record_key TEXT NOT NULL,
      tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
      attempts INTEGER DEFAULT 1,
      next_retry_at TEXT NOT NULL,
      last_error TEXT DEFAULT '',
      dead_lettered INTEGER DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (table_name, record_key)
    );
    CREATE INDEX IF NOT EXISTS idx_hybrid_sync_conflicts_tenant ON local_hybrid_sync_conflicts (tenant_id, resolution, created_at);
    CREATE INDEX IF NOT EXISTS idx_hybrid_sync_failures_retry ON local_hybrid_sync_failures (dead_lettered, next_retry_at);
  `);

  const safeAddCol = (table, col, def) => {
    try {
      const cols = sqliteDb.prepare(`PRAGMA table_info("${assertSafeIdent(table)}")`).all().map((c) => c.name);
      if (cols.length > 0 && !cols.includes(col)) {
        sqliteDb.exec(`ALTER TABLE "${table}" ADD COLUMN "${assertSafeIdent(col)}" ${def}`);
      }
    } catch {}
  };

  for (const entry of HYBRID_SYNC_TABLE_CATALOG) {
    safeAddCol(entry.sqliteTable, 'is_synced', 'INTEGER DEFAULT 0');
    safeAddCol(entry.sqliteTable, 'version', 'INTEGER DEFAULT 1');
    safeAddCol(entry.sqliteTable, 'updated_at', "TEXT DEFAULT ''");
  }
}

export function isPostgresConfigured(env = process.env) {
  if (String(env.DATABASE_URL || '').trim()) return true;
  if (String(env.PGHOST || '').trim() && String(env.PGDATABASE || '').trim() && String(env.PGUSER || '').trim()) {
    return true;
  }
  return false;
}

export function createPgPoolFromEnv(env = process.env) {
  if (!isPostgresConfigured(env)) return null;
  try {
    const { Pool } = require('pg');
    const connectionString = String(env.DATABASE_URL || '').trim();
    const sslRequired =
      String(env.PGSSLMODE || '').trim().toLowerCase() === 'require' ||
      connectionString.includes('sslmode=require');
    return new Pool({
      ...(connectionString
        ? { connectionString }
        : {
            host: String(env.PGHOST || '').trim(),
            port: Number(env.PGPORT || 5432),
            database: String(env.PGDATABASE || '').trim(),
            user: String(env.PGUSER || '').trim(),
            password: String(env.PGPASSWORD || '')
          }),
      max: Math.max(2, Number(env.SCS_PG_POOL_MAX || 6)),
      connectionTimeoutMillis: 3000,
      idleTimeoutMillis: 30000,
      ...(sslRequired ? { ssl: { rejectUnauthorized: false } } : {})
    });
  } catch {
    return null;
  }
}

export class HybridSyncEngine {
  constructor(options = {}) {
    this.sqliteDb = options.sqliteDb || null;
    this.firestoreDb = options.db || options.firestoreDb || null;
    this.observability = options.observability || null;
    this.pgPool = options.pgPool || null;
    this.ownsPgPool = false;
    this.env = options.env || process.env;
    this.isRunning = false;
    this.sqliteColsCache = new Map();
    this.pgColsCache = new Map();
    this.lastSummary = null;

    if (!this.pgPool && options.autoCreatePgPool !== false) {
      this.pgPool = createPgPoolFromEnv(this.env);
      this.ownsPgPool = Boolean(this.pgPool);
    }

    if (this.sqliteDb) {
      ensureSyncMetadataTables(this.sqliteDb);
    }
  }

  getSqliteColumns(tableName) {
    if (!this.sqliteDb) return [];
    if (this.sqliteColsCache.has(tableName)) return this.sqliteColsCache.get(tableName);
    try {
      const safeTable = assertSafeIdent(tableName);
      const cols = this.sqliteDb
        .prepare(`PRAGMA table_info("${safeTable}")`)
        .all()
        .map((c) => String(c.name || ''))
        .filter((c) => SAFE_IDENT_RE.test(c));
      if (cols.length > 0) this.sqliteColsCache.set(tableName, cols);
      return cols;
    } catch {
      return [];
    }
  }

  async getPgColumns(pgClient, pgTable) {
    if (this.pgColsCache.has(pgTable)) return this.pgColsCache.get(pgTable);
    try {
      const res = await pgClient.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
        [pgTable]
      );
      const cols = (res?.rows || [])
        .map((r) => String(r.column_name || ''))
        .filter((c) => SAFE_IDENT_RE.test(c));
      if (cols.length > 0) {
        this.pgColsCache.set(pgTable, cols);
      }
      return cols;
    } catch {
      return [];
    }
  }

  _updateSyncState(tableName, delta = {}) {
    if (!this.sqliteDb) return;
    try {
      this.sqliteDb.prepare(`
        INSERT INTO local_hybrid_sync_state (
          table_name, last_pulled_at, last_pushed_at, pushed_count, pulled_count,
          conflict_count, retry_count, next_retry_at, last_status, last_error, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(table_name) DO UPDATE SET
          last_pulled_at = CASE WHEN excluded.last_pulled_at <> '' THEN excluded.last_pulled_at ELSE local_hybrid_sync_state.last_pulled_at END,
          last_pushed_at = CASE WHEN excluded.last_pushed_at <> '' THEN excluded.last_pushed_at ELSE local_hybrid_sync_state.last_pushed_at END,
          pushed_count = local_hybrid_sync_state.pushed_count + excluded.pushed_count,
          pulled_count = local_hybrid_sync_state.pulled_count + excluded.pulled_count,
          conflict_count = local_hybrid_sync_state.conflict_count + excluded.conflict_count,
          retry_count = excluded.retry_count,
          next_retry_at = excluded.next_retry_at,
          last_status = excluded.last_status,
          last_error = excluded.last_error,
          updated_at = CURRENT_TIMESTAMP
      `).run(
        tableName,
        delta.lastPulledAt || '',
        delta.lastPushedAt || '',
        Number(delta.pushedDelta || 0),
        Number(delta.pulledDelta || 0),
        Number(delta.conflictDelta || 0),
        Number(delta.retryCount || 0),
        delta.nextRetryAt || '',
        delta.lastStatus || 'SYNCED',
        String(delta.lastError || '').slice(0, 500)
      );
    } catch {}
  }

  _recordFailure(entry, recordKey, tenantId, errMsg) {
    if (!this.sqliteDb) return;
    try {
      const existing = this.sqliteDb
        .prepare('SELECT attempts FROM local_hybrid_sync_failures WHERE table_name = ? AND record_key = ?')
        .get(entry.sqliteTable, recordKey);
      const attempts = Number(existing?.attempts || 0) + 1;
      const delaySec = computeBackoffSeconds(attempts);
      const nextRetryAt = new Date(Date.now() + delaySec * 1000).toISOString();
      const deadLettered = attempts >= 8 ? 1 : 0;

      this.sqliteDb.prepare(`
        INSERT INTO local_hybrid_sync_failures (
          table_name, record_key, tenant_id, attempts, next_retry_at, last_error, dead_lettered, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(table_name, record_key) DO UPDATE SET
          attempts = excluded.attempts,
          next_retry_at = excluded.next_retry_at,
          last_error = excluded.last_error,
          dead_lettered = excluded.dead_lettered,
          updated_at = CURRENT_TIMESTAMP
      `).run(
        entry.sqliteTable,
        recordKey,
        tenantId || 'tenant-root-platform',
        attempts,
        nextRetryAt,
        String(errMsg || 'Sync error').slice(0, 500),
        deadLettered
      );
    } catch {}
  }

  _clearFailure(tableName, recordKey) {
    if (!this.sqliteDb) return;
    try {
      this.sqliteDb
        .prepare('DELETE FROM local_hybrid_sync_failures WHERE table_name = ? AND record_key = ?')
        .run(tableName, recordKey);
    } catch {}
  }

  _recordConflict(entry, tenantId, recordKey, localRow, remoteRow, resolutionLabel, resolvedBy = 'auto-crdt') {
    if (!this.sqliteDb) return null;
    const id = `CONF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    try {
      this.sqliteDb.prepare(`
        INSERT INTO local_hybrid_sync_conflicts (
          id, table_name, tenant_id, record_key, local_version, remote_version,
          local_updated_at, remote_updated_at, resolution,
          local_snapshot_json, remote_snapshot_json, resolved_by, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        entry.sqliteTable,
        tenantId || 'tenant-root-platform',
        recordKey,
        Number(localRow?.version || 1),
        Number(remoteRow?.version || 1),
        String(localRow?.updated_at || localRow?.created_at || ''),
        String(remoteRow?.updated_at || remoteRow?.created_at || ''),
        resolutionLabel,
        JSON.stringify(redactSnapshot(localRow, entry)),
        JSON.stringify(redactSnapshot(remoteRow, entry)),
        resolvedBy,
        resolutionLabel === 'PENDING_MANUAL' ? '' : nowIso
      );
      return id;
    } catch {
      return null;
    }
  }

  _upsertIntoSqlite(entry, remoteRow, columns, { isSynced = 1, overrideVersion = null } = {}) {
    if (!this.sqliteDb || !remoteRow) return false;
    const sqliteCols = this.getSqliteColumns(entry.sqliteTable);
    if (sqliteCols.length === 0) return false;
    const usableCols = sqliteCols.filter((c) => {
      if (columns && !columns.includes(c) && c !== 'is_synced' && c !== 'version' && c !== 'updated_at') return false;
      return c in remoteRow || c === 'is_synced' || c === 'version' || c === 'updated_at';
    });
    if (usableCols.length === 0) return false;

    const pks = entry.primaryKeys.filter((pk) => usableCols.includes(pk));
    if (pks.length === 0) return false;

    const safeTable = assertSafeIdent(entry.sqliteTable);
    const colList = usableCols.map((c) => `"${assertSafeIdent(c)}"`).join(', ');
    const placeholders = usableCols.map(() => '?').join(', ');
    const updateCols = usableCols
      .filter((c) => !pks.includes(c))
      .map((c) => `"${c}" = excluded."${c}"`)
      .join(', ');

    const nowIso = new Date().toISOString();
    const vals = usableCols.map((c) => {
      if (c === 'is_synced') return isSynced;
      if (c === 'version') return overrideVersion ?? Math.max(1, Number(remoteRow.version || 1));
      if (c === 'updated_at') {
        const raw = remoteRow.updated_at;
        if (raw instanceof Date) return raw.toISOString();
        return raw ? String(raw) : nowIso;
      }
      const v = remoteRow[c];
      if (v instanceof Date) return v.toISOString();
      if (typeof v === 'boolean') return v ? 1 : 0;
      if (v === undefined) return null;
      return v;
    });

    const conflictTarget = pks.map((pk) => `"${assertSafeIdent(pk)}"`).join(', ');
    const sql = updateCols
      ? `INSERT INTO "${safeTable}" (${colList}) VALUES (${placeholders}) ON CONFLICT(${conflictTarget}) DO UPDATE SET ${updateCols}`
      : `INSERT INTO "${safeTable}" (${colList}) VALUES (${placeholders}) ON CONFLICT(${conflictTarget}) DO NOTHING`;

    this.sqliteDb.prepare(sql).run(...vals);
    return true;
  }

  _markSqliteSynced(entry, row, nextVersion = null) {
    if (!this.sqliteDb) return;
    const cols = this.getSqliteColumns(entry.sqliteTable);
    if (!cols.includes('is_synced')) return;
    const pks = entry.primaryKeys.filter((pk) => cols.includes(pk));
    if (pks.length === 0) return;

    const sets = ['is_synced = 1'];
    const params = [];
    if (nextVersion !== null && cols.includes('version')) {
      sets.push('version = ?');
      params.push(nextVersion);
    }
    const whereClause = pks.map((pk) => `"${assertSafeIdent(pk)}" = ?`).join(' AND ');
    for (const pk of pks) params.push(row[pk]);

    this.sqliteDb
      .prepare(`UPDATE "${assertSafeIdent(entry.sqliteTable)}" SET ${sets.join(', ')} WHERE ${whereClause}`)
      .run(...params);
  }

  async _pushRowToPostgres(pgClient, entry, localRow) {
    const safePgTable = assertSafeIdent(entry.pgTable);
    const sqliteCols = this.getSqliteColumns(entry.sqliteTable);
    const pgCols = await this.getPgColumns(pgClient, safePgTable);
    const skipCols = new Set(entry.skipInsertColsPG || []);

    const sharedCols = (pgCols.length > 0 ? sqliteCols.filter((c) => pgCols.includes(c)) : sqliteCols)
      .filter((c) => !skipCols.has(c) && SAFE_IDENT_RE.test(c));

    if (sharedCols.length === 0) return { outcome: 'skipped', reason: 'no_shared_columns' };
    const pks = entry.primaryKeys.filter((pk) => sharedCols.includes(pk));
    if (pks.length === 0) return { outcome: 'skipped', reason: 'missing_primary_key' };

    const tenantId = entry.tenantCol ? String(localRow[entry.tenantCol] || 'tenant-root-platform') : '';
    const recordKey = buildRecordKey(localRow, entry.primaryKeys);

    await pgClient.query('BEGIN');
    try {
      if (tenantId) {
        await pgClient.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantId]);
      }

      const whereSql = pks.map((pk, idx) => `"${assertSafeIdent(pk)}" = $${idx + 1}`).join(' AND ');
      const pkVals = pks.map((pk) => localRow[pk]);
      const existingRes = await pgClient.query(
        `SELECT ${sharedCols.map((c) => `"${c}"`).join(', ')} FROM "${safePgTable}" WHERE ${whereSql} LIMIT 1`,
        pkVals
      );
      const remoteRow = existingRes?.rows?.[0] || null;

      if (remoteRow) {
        const decision = resolveVersionConflict(localRow, remoteRow);
        if (decision.winner === 'remote') {
          this._upsertIntoSqlite(entry, remoteRow, sharedCols, { isSynced: 1 });
          this._recordConflict(entry, tenantId, recordKey, localRow, remoteRow, 'REMOTE_WINS');
          await pgClient.query('COMMIT');
          return { outcome: 'conflict_remote_wins', remoteVersion: decision.remoteVersion };
        }
        // Detect if remote also changed vs local
        const remoteVer = Number(remoteRow.version || 1);
        const localVer = Number(localRow.version || 1);
        if (remoteVer > 1 && localVer > 1 && remoteVer === localVer && parseTimestampMs(remoteRow.updated_at) > 0) {
          this._recordConflict(entry, tenantId, recordKey, localRow, remoteRow, 'LOCAL_WINS');
        }
      }

      const nowIso = new Date().toISOString();
      const upsertCols = [...sharedCols];
      if (!upsertCols.includes('is_synced') && (pgCols.length === 0 || pgCols.includes('is_synced'))) {
        upsertCols.push('is_synced');
      }

      const insertVals = upsertCols.map((c) => {
        if (c === 'is_synced') return 1;
        if (c === 'version') {
          const baseVer = Math.max(1, Number(localRow.version || 1), Number(remoteRow?.version || 1));
          return baseVer;
        }
        if (c === 'updated_at') {
          return localRow.updated_at && String(localRow.updated_at).trim() ? String(localRow.updated_at) : nowIso;
        }
        return localRow[c] === undefined ? null : localRow[c];
      });

      const colList = upsertCols.map((c) => `"${c}"`).join(', ');
      const placeholders = upsertCols.map((_, idx) => `$${idx + 1}`).join(', ');
      const conflictTarget = pks.map((pk) => `"${pk}"`).join(', ');
      const updateSet = upsertCols
        .filter((c) => !pks.includes(c))
        .map((c) => `"${c}" = EXCLUDED."${c}"`)
        .join(', ');

      const upsertSql = updateSet
        ? `INSERT INTO "${safePgTable}" (${colList}) VALUES (${placeholders}) ON CONFLICT (${conflictTarget}) DO UPDATE SET ${updateSet}`
        : `INSERT INTO "${safePgTable}" (${colList}) VALUES (${placeholders}) ON CONFLICT (${conflictTarget}) DO NOTHING`;

      await pgClient.query(upsertSql, insertVals);
      await pgClient.query('COMMIT');
      return { outcome: 'pushed', conflictLogged: false };
    } catch (err) {
      try { await pgClient.query('ROLLBACK'); } catch {}
      throw err;
    }
  }

  async _pullTableFromPostgres(pgClient, entry, { tenantId = '', limit = 50 } = {}) {
    if (entry.pullEnabled === false) return { pulled: 0, conflicts: 0 };
    const safePgTable = assertSafeIdent(entry.pgTable);
    const sqliteCols = this.getSqliteColumns(entry.sqliteTable);
    if (sqliteCols.length === 0) return { pulled: 0, conflicts: 0 };

    const pgCols = await this.getPgColumns(pgClient, safePgTable);
    const sharedCols = (pgCols.length > 0 ? sqliteCols.filter((c) => pgCols.includes(c)) : sqliteCols)
      .filter((c) => SAFE_IDENT_RE.test(c));
    if (sharedCols.length === 0) return { pulled: 0, conflicts: 0 };

    const orderCol = sharedCols.includes('updated_at')
      ? 'updated_at'
      : (sharedCols.includes('created_at') ? 'created_at' : null);

    let lastPulledAt = '';
    try {
      const st = this.sqliteDb
        .prepare('SELECT last_pulled_at FROM local_hybrid_sync_state WHERE table_name = ?')
        .get(entry.sqliteTable);
      lastPulledAt = String(st?.last_pulled_at || '');
    } catch {}

    const tenantScopeList = [];
    if (tenantId) {
      tenantScopeList.push(tenantId);
    } else if (entry.tenantCol) {
      try {
        const rows = this.sqliteDb.prepare('SELECT DISTINCT tenant_id FROM local_tenants').all();
        for (const r of rows) {
          if (r.tenant_id) tenantScopeList.push(String(r.tenant_id));
        }
      } catch {}
      if (!tenantScopeList.includes('tenant-root-platform')) {
        tenantScopeList.push('tenant-root-platform');
      }
    } else {
      tenantScopeList.push('');
    }

    let pulled = 0;
    let conflicts = 0;
    let newestMarker = lastPulledAt;

    for (const activeTenant of tenantScopeList) {
      await pgClient.query('BEGIN');
      try {
        if (activeTenant) {
          await pgClient.query("SELECT set_config('app.current_tenant_id', $1, true)", [activeTenant]);
        }
        const params = [];
        const clauses = [];
        if (activeTenant && entry.tenantCol && sharedCols.includes(entry.tenantCol)) {
          params.push(activeTenant);
          clauses.push(`"${entry.tenantCol}" = $${params.length}`);
        }
        if (lastPulledAt && orderCol) {
          params.push(lastPulledAt);
          clauses.push(`"${orderCol}" >= $${params.length}`);
        }
        params.push(limit);
        const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        const orderSql = orderCol ? `ORDER BY "${orderCol}" ASC` : '';

        const res = await pgClient.query(
          `SELECT ${sharedCols.map((c) => `"${c}"`).join(', ')} FROM "${safePgTable}" ${whereSql} ${orderSql} LIMIT $${params.length}`,
          params
        );
        await pgClient.query('COMMIT');

        for (const remoteRow of res?.rows || []) {
          const pks = entry.primaryKeys.filter((pk) => sqliteCols.includes(pk));
          if (pks.length === 0) continue;
          const whereSqlite = pks.map((pk) => `"${pk}" = ?`).join(' AND ');
          const pkParams = pks.map((pk) => remoteRow[pk]);
          const localRow = this.sqliteDb
            .prepare(`SELECT * FROM "${assertSafeIdent(entry.sqliteTable)}" WHERE ${whereSqlite} LIMIT 1`)
            .get(...pkParams);

          const rowTs = remoteRow.updated_at || remoteRow.created_at || '';
          const rowTsIso = rowTs instanceof Date ? rowTs.toISOString() : String(rowTs || '');
          if (rowTsIso && (!newestMarker || rowTsIso > newestMarker)) {
            newestMarker = rowTsIso;
          }

          if (!localRow) {
            this._upsertIntoSqlite(entry, remoteRow, sharedCols, { isSynced: 1 });
            pulled += 1;
            continue;
          }

          const localDirty = Number(localRow.is_synced || 0) === 0;
          const decision = resolveVersionConflict(localRow, remoteRow);
          const recordKey = buildRecordKey(remoteRow, entry.primaryKeys);
          const rowTid = entry.tenantCol ? String(remoteRow[entry.tenantCol] || activeTenant || 'tenant-root-platform') : 'tenant-root-platform';

          if (!localDirty) {
            if (decision.remoteVersion > decision.localVersion || decision.remoteTs > decision.localTs) {
              this._upsertIntoSqlite(entry, remoteRow, sharedCols, { isSynced: 1 });
              pulled += 1;
            }
          } else if (decision.winner === 'remote') {
            this._upsertIntoSqlite(entry, remoteRow, sharedCols, { isSynced: 1 });
            this._recordConflict(entry, rowTid, recordKey, localRow, remoteRow, 'REMOTE_WINS');
            pulled += 1;
            conflicts += 1;
          } else {
            this._recordConflict(entry, rowTid, recordKey, localRow, remoteRow, 'LOCAL_WINS');
            conflicts += 1;
          }
        }
      } catch (err) {
        try { await pgClient.query('ROLLBACK'); } catch {}
        throw err;
      }
    }

    if (pulled > 0 || conflicts > 0 || newestMarker !== lastPulledAt) {
      this._updateSyncState(entry.sqliteTable, {
        lastPulledAt: newestMarker || new Date().toISOString(),
        pulledDelta: pulled,
        conflictDelta: conflicts,
        lastStatus: conflicts > 0 ? 'CONFLICTS_RESOLVED' : 'SYNCED'
      });
    }

    return { pulled, conflicts };
  }

  async _pushRowToFirestore(entry, localRow) {
    if (!this.firestoreDb) return false;
    const key = buildRecordKey(localRow, entry.primaryKeys) || `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const docId = key.replace(/[/#?[\]]+/g, '_');
    const payload = sanitizeFirestorePayload(localRow, entry);
    await setDoc(doc(this.firestoreDb, entry.firestoreCollection, docId), payload, { merge: true });
    return true;
  }

  async _pullCollectionFromFirestore(entry, { tenantId = '' } = {}) {
    if (!this.firestoreDb || entry.pullEnabled === false) return { pulled: 0, conflicts: 0 };
    if (!entry.firestoreCollection) return { pulled: 0, conflicts: 0 };
    try {
      const snap = await getDocs(collection(this.firestoreDb, entry.firestoreCollection));
      if (!snap || snap.empty) return { pulled: 0, conflicts: 0 };
      const sqliteCols = this.getSqliteColumns(entry.sqliteTable);
      if (sqliteCols.length === 0) return { pulled: 0, conflicts: 0 };

      let pulled = 0;
      let conflicts = 0;
      for (const d of snap.docs) {
        const data = typeof d.data === 'function' ? d.data() : d.data;
        if (!data || typeof data !== 'object') continue;
        if (tenantId && entry.tenantCol && String(data[entry.tenantCol] || '') !== tenantId) continue;
        if (entry.primaryKeys.some((pk) => !data[pk])) continue;

        const pks = entry.primaryKeys.filter((pk) => sqliteCols.includes(pk));
        if (pks.length === 0) continue;
        const whereSqlite = pks.map((pk) => `"${pk}" = ?`).join(' AND ');
        const pkParams = pks.map((pk) => data[pk]);
        const localRow = this.sqliteDb
          .prepare(`SELECT * FROM "${assertSafeIdent(entry.sqliteTable)}" WHERE ${whereSqlite} LIMIT 1`)
          .get(...pkParams);

        if (!localRow) {
          this._upsertIntoSqlite(entry, data, sqliteCols, { isSynced: 1 });
          pulled += 1;
        } else if (Number(localRow.is_synced || 0) === 0) {
          const decision = resolveVersionConflict(localRow, data);
          if (decision.winner === 'remote') {
            this._upsertIntoSqlite(entry, data, sqliteCols, { isSynced: 1 });
            this._recordConflict(entry, String(data.tenant_id || tenantId || 'tenant-root-platform'), buildRecordKey(data, entry.primaryKeys), localRow, data, 'REMOTE_WINS');
            pulled += 1;
            conflicts += 1;
          }
        } else {
          const decision = resolveVersionConflict(localRow, data);
          if (decision.remoteVersion > decision.localVersion || decision.remoteTs > decision.localTs) {
            this._upsertIntoSqlite(entry, data, sqliteCols, { isSynced: 1 });
            pulled += 1;
          }
        }
      }
      return { pulled, conflicts };
    } catch {
      return { pulled: 0, conflicts: 0 };
    }
  }

  async syncOnce({ direction = 'both', tenantId = '', forceRetry = false, batchSize = 25 } = {}) {
    if (!this.sqliteDb) {
      return { ok: false, skipped: true, reason: 'sqlite_unavailable' };
    }
    if (this.isRunning) {
      return { ok: true, skipped: true, reason: 'sync_already_in_progress' };
    }

    const pgActive = Boolean(this.pgPool);
    const firestoreActive = Boolean(this.firestoreDb);
    if (!pgActive && !firestoreActive) {
      return {
        ok: true,
        skipped: true,
        reason: 'offline_standby_no_cloud_target',
        targets: { postgres: false, firestore: false },
        pushed: 0,
        pulled: 0,
        conflicts: 0
      };
    }

    this.isRunning = true;
    const startedAt = Date.now();
    const nowIso = new Date().toISOString();
    let pushed = 0;
    let pulled = 0;
    let conflicts = 0;
    let errors = 0;
    let pgClient = null;

    try {
      if (pgActive) {
        pgClient = await this.pgPool.connect();
      }

      for (const entry of HYBRID_SYNC_TABLE_CATALOG) {
        const sqliteCols = this.getSqliteColumns(entry.sqliteTable);
        if (sqliteCols.length === 0 || !sqliteCols.includes('is_synced')) continue;

        let tablePushed = 0;
        let tablePulled = 0;
        let tableConflicts = 0;
        let tableError = '';

        // 1. PUSH pending rows from SQLite -> PostgreSQL / Firestore
        if (direction === 'both' || direction === 'push') {
          try {
            const whereClauses = ['COALESCE(t.is_synced, 0) = 0'];
            const params = [];
            if (tenantId && entry.tenantCol && sqliteCols.includes(entry.tenantCol)) {
              whereClauses.push(`t."${entry.tenantCol}" = ?`);
              params.push(tenantId);
            }
            params.push(Math.max(1, Math.min(200, Number(batchSize) || 25)));

            const safeTable = assertSafeIdent(entry.sqliteTable);
            const pendingRows = this.sqliteDb
              .prepare(`SELECT t.* FROM "${safeTable}" t WHERE ${whereClauses.join(' AND ')} LIMIT ?`)
              .all(...params);

            for (const row of pendingRows) {
              const recordKey = buildRecordKey(row, entry.primaryKeys);
              const rowTid = entry.tenantCol ? String(row[entry.tenantCol] || 'tenant-root-platform') : 'tenant-root-platform';

              if (!forceRetry) {
                const failRow = this.sqliteDb
                  .prepare('SELECT next_retry_at, dead_lettered FROM local_hybrid_sync_failures WHERE table_name = ? AND record_key = ?')
                  .get(entry.sqliteTable, recordKey);
                if (failRow && (Number(failRow.dead_lettered) === 1 || String(failRow.next_retry_at || '') > nowIso)) {
                  continue;
                }
              }

              try {
                let resolvedByRemote = false;
                if (pgClient) {
                  const pgRes = await this._pushRowToPostgres(pgClient, entry, row);
                  if (pgRes.outcome === 'conflict_remote_wins') {
                    tableConflicts += 1;
                    conflicts += 1;
                    resolvedByRemote = true;
                  }
                }
                if (!resolvedByRemote && firestoreActive) {
                  await this._pushRowToFirestore(entry, row);
                }
                if (!resolvedByRemote) {
                  this._markSqliteSynced(entry, row, Math.max(1, Number(row.version || 1)));
                  tablePushed += 1;
                  pushed += 1;
                }
                this._clearFailure(entry.sqliteTable, recordKey);
              } catch (rowErr) {
                errors += 1;
                tableError = rowErr?.message || 'Push error';
                this._recordFailure(entry, recordKey, rowTid, tableError);
              }
            }
          } catch (tblPushErr) {
            errors += 1;
            tableError = tblPushErr?.message || 'Table push query failed';
          }
        }

        // 2. PULL remote updates from PostgreSQL / Firestore -> SQLite
        if (direction === 'both' || direction === 'pull') {
          try {
            if (pgClient) {
              const pullRes = await this._pullTableFromPostgres(pgClient, entry, {
                tenantId,
                limit: Math.max(10, Math.min(200, Number(batchSize) || 25))
              });
              tablePulled += pullRes.pulled;
              tableConflicts += pullRes.conflicts;
              pulled += pullRes.pulled;
              conflicts += pullRes.conflicts;
            } else if (firestoreActive && direction === 'pull') {
              const fsPull = await this._pullCollectionFromFirestore(entry, { tenantId });
              tablePulled += fsPull.pulled;
              tableConflicts += fsPull.conflicts;
              pulled += fsPull.pulled;
              conflicts += fsPull.conflicts;
            }
          } catch (tblPullErr) {
            errors += 1;
            tableError = tblPullErr?.message || 'Table pull failed';
          }
        }

        if (tablePushed > 0 || tablePulled > 0 || tableConflicts > 0 || tableError) {
          this._updateSyncState(entry.sqliteTable, {
            lastPushedAt: tablePushed > 0 ? nowIso : '',
            lastPulledAt: tablePulled > 0 ? nowIso : '',
            pushedDelta: tablePushed,
            pulledDelta: tablePulled,
            conflictDelta: tableConflicts,
            lastStatus: tableError ? 'BACKOFF' : (tableConflicts > 0 ? 'CONFLICTS_RESOLVED' : 'SYNCED'),
            lastError: tableError
          });
        }
      }

      const summary = {
        ok: true,
        direction,
        tenantId: tenantId || 'ALL',
        targets: {
          postgres: pgActive,
          firestore: firestoreActive
        },
        pushed,
        pulled,
        conflicts,
        errors,
        durationMs: Math.max(1, Date.now() - startedAt),
        completedAt: new Date().toISOString()
      };
      this.lastSummary = summary;

      if (this.observability?.recordSyncRun) {
        this.observability.recordSyncRun({
          ok: errors === 0,
          syncedCount: pushed + pulled,
          error: errors > 0 ? `${errors} row(s) scheduled for retry backoff` : null
        });
      }
      return summary;
    } catch (err) {
      if (this.observability?.recordSyncRun) {
        this.observability.recordSyncRun({ ok: false, error: err });
      }
      return {
        ok: false,
        code: 'HYBRID_SYNC_FAILED',
        message: err?.message || 'Hybrid sync run failed.',
        pushed,
        pulled,
        conflicts,
        errors: errors + 1
      };
    } finally {
      if (pgClient) {
        try { pgClient.release(); } catch {}
      }
      this.isRunning = false;
    }
  }

  getStatus({ tenantId = '', includeHealthy = false } = {}) {
    if (!this.sqliteDb) {
      return { ok: false, sqliteConnected: false, tables: [], pendingTotal: 0 };
    }
    ensureSyncMetadataTables(this.sqliteDb);

    const stateRows = new Map();
    try {
      for (const s of this.sqliteDb.prepare('SELECT * FROM local_hybrid_sync_state').all()) {
        stateRows.set(s.table_name, s);
      }
    } catch {}

    const tables = [];
    let pendingTotal = 0;
    let totalRows = 0;
    let totalFailures = 0;
    let deadLetterCount = 0;

    for (const entry of HYBRID_SYNC_TABLE_CATALOG) {
      const cols = this.getSqliteColumns(entry.sqliteTable);
      if (cols.length === 0) continue;

      const safeTable = assertSafeIdent(entry.sqliteTable);
      const hasTenantCol = Boolean(entry.tenantCol && cols.includes(entry.tenantCol));
      const filterByTenant = Boolean(tenantId && hasTenantCol);
      const wherePending = filterByTenant
        ? `WHERE "${entry.tenantCol}" = ? AND COALESCE(is_synced, 0) = 0`
        : 'WHERE COALESCE(is_synced, 0) = 0';
      const whereAll = filterByTenant ? `WHERE "${entry.tenantCol}" = ?` : '';
      const params = filterByTenant ? [tenantId] : [];

      let rowTotal = 0;
      let pending = 0;
      try {
        rowTotal = Number(this.sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM "${safeTable}" ${whereAll}`).get(...params)?.cnt || 0);
        if (cols.includes('is_synced')) {
          pending = Number(this.sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM "${safeTable}" ${wherePending}`).get(...params)?.cnt || 0);
        }
      } catch {}

      let failCount = 0;
      let dlCount = 0;
      let nextRetryAt = '';
      try {
        const failSql = filterByTenant
          ? 'SELECT COUNT(*) AS cnt, SUM(CASE WHEN dead_lettered = 1 THEN 1 ELSE 0 END) AS dl, MIN(next_retry_at) AS next_retry FROM local_hybrid_sync_failures WHERE table_name = ? AND tenant_id = ?'
          : 'SELECT COUNT(*) AS cnt, SUM(CASE WHEN dead_lettered = 1 THEN 1 ELSE 0 END) AS dl, MIN(next_retry_at) AS next_retry FROM local_hybrid_sync_failures WHERE table_name = ?';
        const failInfo = this.sqliteDb.prepare(failSql).get(...(filterByTenant ? [entry.sqliteTable, tenantId] : [entry.sqliteTable]));
        failCount = Number(failInfo?.cnt || 0);
        dlCount = Number(failInfo?.dl || 0);
        nextRetryAt = failInfo?.next_retry || '';
      } catch {}

      totalRows += rowTotal;
      pendingTotal += pending;
      totalFailures += failCount;
      deadLetterCount += dlCount;

      const st = stateRows.get(entry.sqliteTable);
      if (includeHealthy || pending > 0 || failCount > 0 || rowTotal > 0 || st) {
        tables.push({
          tableName: entry.sqliteTable,
          pgTable: entry.pgTable,
          category: entry.category,
          totalRows: rowTotal,
          pendingRows: pending,
          syncedRows: Math.max(0, rowTotal - pending),
          retryQueueCount: failCount,
          deadLetterCount: dlCount,
          nextRetryAt: nextRetryAt || st?.next_retry_at || '',
          pushedCount: Number(st?.pushed_count || 0),
          pulledCount: Number(st?.pulled_count || 0),
          conflictCount: Number(st?.conflict_count || 0),
          lastPushedAt: st?.last_pushed_at || '',
          lastPulledAt: st?.last_pulled_at || '',
          lastStatus: failCount > 0 ? 'BACKOFF' : (pending > 0 ? 'PENDING_PUSH' : (st?.last_status || 'IDLE')),
          lastError: st?.last_error || ''
        });
      }
    }

    let conflicts = [];
    try {
      conflicts = tenantId
        ? this.sqliteDb.prepare('SELECT * FROM local_hybrid_sync_conflicts WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 30').all(tenantId)
        : this.sqliteDb.prepare('SELECT * FROM local_hybrid_sync_conflicts ORDER BY created_at DESC LIMIT 30').all();
    } catch {}

    let failures = [];
    try {
      failures = tenantId
        ? this.sqliteDb.prepare('SELECT * FROM local_hybrid_sync_failures WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT 25').all(tenantId)
        : this.sqliteDb.prepare('SELECT * FROM local_hybrid_sync_failures ORDER BY updated_at DESC LIMIT 25').all();
    } catch {}

    return {
      ok: true,
      mode: this.pgPool ? 'DUAL_DB_ACTIVE' : (this.firestoreDb ? 'SQLITE_FIRESTORE_HYBRID' : 'OFFLINE_SQLITE_QUEUE'),
      tenantScope: tenantId || 'ALL',
      targets: {
        sqlite: true,
        postgresConfigured: Boolean(this.pgPool || isPostgresConfigured(this.env)),
        postgresConnected: Boolean(this.pgPool),
        firestoreConnected: Boolean(this.firestoreDb)
      },
      catalogTableCount: HYBRID_SYNC_TABLE_CATALOG.length,
      summary: {
        totalRows,
        pendingTotal,
        retryQueueCount: totalFailures,
        deadLetterCount,
        conflictCount: conflicts.length,
        isRunning: this.isRunning,
        lastRun: this.lastSummary,
        workerStats: this.observability?.syncStats || null
      },
      tables,
      recentConflicts: conflicts,
      retryBackoffQueue: failures
    };
  }

  async resolveConflict({ conflictId, strategy, resolvedBy = 'operator', tenantIdScope = '' }) {
    if (!this.sqliteDb) {
      return { ok: false, status: 503, code: 'DB_UNAVAILABLE', message: 'SQLite database unavailable.' };
    }
    const cleanStrategy = String(strategy || '').trim().toLowerCase();
    if (cleanStrategy !== 'keep_local' && cleanStrategy !== 'keep_remote') {
      return { ok: false, status: 400, code: 'INVALID_STRATEGY', message: "strategy must be 'keep_local' or 'keep_remote'." };
    }

    const conflict = this.sqliteDb
      .prepare('SELECT * FROM local_hybrid_sync_conflicts WHERE id = ?')
      .get(conflictId);
    if (!conflict) {
      return { ok: false, status: 404, code: 'CONFLICT_NOT_FOUND', message: 'Sync conflict record not found.' };
    }
    if (tenantIdScope && conflict.tenant_id !== tenantIdScope) {
      return { ok: false, status: 403, code: 'TENANT_FORBIDDEN', message: 'Conflict belongs to a different tenant.' };
    }

    const entry = CATALOG_BY_SQLITE_TABLE.get(conflict.table_name);
    if (!entry) {
      return { ok: false, status: 400, code: 'UNSUPPORTED_TABLE', message: 'Table not found in sync catalog.' };
    }

    const snapshotJson = cleanStrategy === 'keep_local' ? conflict.local_snapshot_json : conflict.remote_snapshot_json;
    let snapshot = {};
    try { snapshot = JSON.parse(snapshotJson || '{}'); } catch {}

    const nextVersion = Math.max(Number(conflict.local_version || 1), Number(conflict.remote_version || 1)) + 1;
    const nowIso = new Date().toISOString();
    const cols = this.getSqliteColumns(entry.sqliteTable);

    if (cleanStrategy === 'keep_local') {
      // Bump local version & mark dirty so next push wins deterministically
      const pks = entry.primaryKeys.filter((pk) => cols.includes(pk));
      const keyParts = String(conflict.record_key || '').split('::');
      if (pks.length > 0 && pks.length === keyParts.length) {
        const whereSql = pks.map((pk) => `"${pk}" = ?`).join(' AND ');
        const safeTable = assertSafeIdent(entry.sqliteTable);
        this.sqliteDb
          .prepare(`UPDATE "${safeTable}" SET version = ?, is_synced = 0, updated_at = ? WHERE ${whereSql}`)
          .run(nextVersion, nowIso, ...keyParts);
      } else if (Object.keys(snapshot).length > 0) {
        this._upsertIntoSqlite(entry, { ...snapshot, updated_at: nowIso }, cols, { isSynced: 0, overrideVersion: nextVersion });
      }
      this.sqliteDb
        .prepare("UPDATE local_hybrid_sync_conflicts SET resolution = 'RESOLVED_LOCAL', resolved_by = ?, resolved_at = ? WHERE id = ?")
        .run(resolvedBy, nowIso, conflictId);
      if (this.pgPool || this.firestoreDb) {
        await this.syncOnce({ direction: 'push', tenantId: conflict.tenant_id, forceRetry: true });
      }
    } else {
      if (Object.keys(snapshot).length > 0) {
        this._upsertIntoSqlite(entry, { ...snapshot, updated_at: nowIso }, cols, { isSynced: 1, overrideVersion: nextVersion });
      }
      this.sqliteDb
        .prepare("UPDATE local_hybrid_sync_conflicts SET resolution = 'RESOLVED_REMOTE', resolved_by = ?, resolved_at = ? WHERE id = ?")
        .run(resolvedBy, nowIso, conflictId);
    }

    const updated = this.sqliteDb.prepare('SELECT * FROM local_hybrid_sync_conflicts WHERE id = ?').get(conflictId);
    return { ok: true, conflict: updated };
  }

  async close() {
    if (this.ownsPgPool && this.pgPool && typeof this.pgPool.end === 'function') {
      try { await this.pgPool.end(); } catch {}
    }
  }
}
