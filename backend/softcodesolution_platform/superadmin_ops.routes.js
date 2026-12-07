import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { evaluateDeploymentReadiness } from '../ops/deployment_readiness.js';
import { HybridSyncEngine } from '../ops/hybrid_sync.js';

const ALLOWED_METHODS = new Set(['POST', 'PUT']);
const ALLOWED_STATUSES = new Set(['active', 'paused']);
const ALLOWED_CHANNELS = new Set(['stable', 'beta', 'canary']);
const ALLOWED_RELEASE_STATUSES = new Set(['STAGED', 'CANARY', 'DEPLOYED', 'ARCHIVED']);
const MAX_RESPONSE_BODY_CHARS = 4000;
const DISPATCH_TIMEOUT_MS = 8000;

/**
 * Ensures the 4 Step 6.1 SuperAdmin live-ops tables exist in SQLite.
 */
export function ensureSuperAdminOpsTables(sqliteDb) {
  if (!sqliteDb) return;
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS platform_webhooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'POST',
      topics_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      secret_key TEXT NOT NULL,
      total_deliveries INTEGER NOT NULL DEFAULT 0,
      successful_deliveries INTEGER NOT NULL DEFAULT 0,
      last_status_code INTEGER,
      last_delivered_at TEXT,
      created_by TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_platform_webhooks_status ON platform_webhooks(status, created_at);

    CREATE TABLE IF NOT EXISTS platform_webhook_deliveries (
      id TEXT PRIMARY KEY,
      endpoint_id TEXT NOT NULL,
      endpoint_name TEXT NOT NULL,
      topic TEXT NOT NULL,
      target_url TEXT NOT NULL,
      status_code INTEGER NOT NULL DEFAULT 0,
      ok INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      request_payload TEXT,
      response_body TEXT,
      signature_header TEXT,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      error_message TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_platform_wh_deliv_ep ON platform_webhook_deliveries(endpoint_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS platform_releases (
      id TEXT PRIMARY KEY,
      version TEXT NOT NULL UNIQUE,
      channel TEXT NOT NULL DEFAULT 'stable',
      release_date TEXT NOT NULL,
      sha256 TEXT,
      size_mb REAL NOT NULL DEFAULT 0,
      rollout_percentage INTEGER NOT NULL DEFAULT 0,
      changelog_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'STAGED',
      deployed_by TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_platform_releases_channel ON platform_releases(channel, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS platform_backup_verifications (
      id TEXT PRIMARY KEY,
      backup_id TEXT,
      status TEXT NOT NULL,
      integrity_check TEXT NOT NULL,
      table_count INTEGER NOT NULL DEFAULT 0,
      row_sample_count INTEGER NOT NULL DEFAULT 0,
      sha256 TEXT,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      verified_by TEXT,
      verified_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_platform_backup_verif_time ON platform_backup_verifications(verified_at DESC);
  `);
}

function isPrivateOrLoopbackIPv4(ip) {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;                          // 0.0.0.0/8
  if (a === 10) return true;                         // 10.0.0.0/8
  if (a === 127) return true;                        // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true;           // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;  // 172.16.0.0/12
  if (a === 192 && b === 168) return true;           // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true;                         // multicast / reserved
  return false;
}

function isPrivateOrLoopbackIPv6(rawIp) {
  const ip = rawIp.toLowerCase().replace(/^\[|\]$/g, '');
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIP(mapped) === 4) {
      return isPrivateOrLoopbackIPv4(mapped);
    }
    // Hex-encoded IPv4 mapped form e.g. ::ffff:7f00:1
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      return isPrivateOrLoopbackIPv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
    }
    return true;
  }
  const firstHextet = Number.parseInt(ip.split(':')[0] || '0', 16);
  if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

/**
 * Validates that an outbound webhook URL targets a public http/https destination
 * and rejects loopback, link-local, metadata, and private-network destinations.
 */
export function isSafeWebhookUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return { ok: false, reason: 'URL must be a string.' };
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, reason: 'URL must be between 1 and 2048 characters.' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http:// and https:// webhook URLs are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded URL credentials are not allowed.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { ok: false, reason: 'URL hostname is missing.' };
  }
  if (
    host === 'localhost' ||
    host === 'ip6-localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { ok: false, reason: 'Local and internal hostnames are blocked.' };
  }
  const ipKind = net.isIP(host);
  if (ipKind === 4 && isPrivateOrLoopbackIPv4(host)) {
    return { ok: false, reason: 'Private, loopback, or link-local IPv4 addresses are blocked.' };
  }
  if (ipKind === 6 && isPrivateOrLoopbackIPv6(host)) {
    return { ok: false, reason: 'Private, loopback, or link-local IPv6 addresses are blocked.' };
  }
  // Reject bare integer IPv4 notation like http://2130706433
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return { ok: false, reason: 'Numeric obfuscated hostnames are blocked.' };
  }
  return { ok: true, normalizedUrl: parsed.toString() };
}

function generateWebhookSecret() {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

function maskSecret(secret) {
  const s = String(secret || '');
  if (s.length <= 4) return 'whsec_****';
  return `whsec_****${s.slice(-4)}`;
}

function signWebhookPayload(secret, timestamp, bodyString) {
  return crypto
    .createHmac('sha256', String(secret))
    .update(`${timestamp}.${bodyString}`)
    .digest('hex');
}

function safeJsonParse(raw, fallback) {
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function serializeWebhookRow(row) {
  const total = Number(row.total_deliveries || 0);
  const okCount = Number(row.successful_deliveries || 0);
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    method: row.method || 'POST',
    topics: safeJsonParse(row.topics_json, []),
    status: row.status || 'active',
    secretKey: maskSecret(row.secret_key),
    secretConfigured: Boolean(row.secret_key),
    totalDeliveries: total,
    successfulDeliveries: okCount,
    successRate: total > 0 ? Number(((okCount / total) * 100).toFixed(1)) : 0,
    lastStatusCode: row.last_status_code ?? null,
    lastDeliveredAt: row.last_delivered_at ?? null,
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function serializeDeliveryRow(row) {
  return {
    id: row.id,
    endpointId: row.endpoint_id,
    endpointName: row.endpoint_name,
    topic: row.topic,
    targetUrl: row.target_url,
    statusCode: Number(row.status_code || 0),
    ok: Boolean(row.ok),
    durationMs: Number(row.duration_ms || 0),
    requestPayload: safeJsonParse(row.request_payload, row.request_payload || null),
    responseBody: row.response_body || '',
    signatureHeader: row.signature_header || '',
    attemptNumber: Number(row.attempt_number || 1),
    errorMessage: row.error_message || null,
    createdAt: row.created_at
  };
}

function serializeReleaseRow(row) {
  return {
    id: row.id,
    version: row.version,
    channel: row.channel,
    releaseDate: row.release_date,
    sha256: row.sha256 || '',
    sizeMb: Number(row.size_mb || 0),
    rolloutPercentage: Number(row.rollout_percentage || 0),
    changelog: safeJsonParse(row.changelog_json, []),
    status: row.status,
    deployedBy: row.deployed_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function serializeBackupVerificationRow(row) {
  return {
    id: row.id,
    backupId: row.backup_id || null,
    status: row.status,
    integrityCheck: row.integrity_check,
    tableCount: Number(row.table_count || 0),
    rowSampleCount: Number(row.row_sample_count || 0),
    sha256: row.sha256 || '',
    sizeBytes: Number(row.size_bytes || 0),
    durationMs: Number(row.duration_ms || 0),
    errorMessage: row.error_message || null,
    verifiedBy: row.verified_by || null,
    verifiedAt: row.verified_at
  };
}

function getActorId(req) {
  return (
    req.authSession?.email ||
    req.authSession?.userId ||
    req.user?.email ||
    'superadmin'
  );
}

function readPackageMetadata() {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const pkg = JSON.parse(raw);
    const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
    return {
      name: pkg.name || 'softcodesolution',
      version: String(pkg.version || '1.0.0').startsWith('v')
        ? String(pkg.version)
        : `v${pkg.version || '1.0.0'}`,
      sha256
    };
  } catch {
    return {
      name: 'softcodesolution',
      version: 'v1.0.0',
      sha256: crypto.createHash('sha256').update('softcodesolution-1.0.0').digest('hex')
    };
  }
}

function ensureInitialReleaseRow(sqliteDb) {
  const countRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM platform_releases').get();
  if (Number(countRow?.cnt || 0) > 0) return;

  const pkg = readPackageMetadata();
  const id = `rel_${crypto.randomBytes(8).toString('hex')}`;
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  let distSizeMb = 0;
  try {
    const distBrowser = path.resolve(process.cwd(), 'frontend/dist/softcodesolution/browser');
    if (fs.existsSync(distBrowser)) {
      const files = fs.readdirSync(distBrowser);
      let bytes = 0;
      for (const f of files) {
        const st = fs.statSync(path.join(distBrowser, f));
        if (st.isFile()) bytes += st.size;
      }
      distSizeMb = Number((bytes / (1024 * 1024)).toFixed(2));
    }
  } catch {
    distSizeMb = 0;
  }

  sqliteDb.prepare(`
    INSERT INTO platform_releases (
      id, version, channel, release_date, sha256, size_mb,
      rollout_percentage, changelog_json, status, deployed_by, created_at, updated_at
    ) VALUES (?, ?, 'stable', ?, ?, ?, 100, ?, 'DEPLOYED', 'system-bootstrap', ?, ?)
  `).run(
    id,
    pkg.version,
    today,
    pkg.sha256,
    distSizeMb,
    JSON.stringify([`Active server package build (${pkg.name} ${pkg.version})`]),
    now,
    now
  );
}

export function createSuperAdminOpsRouter({
  sqliteDb,
  sqliteDbPath,
  observability,
  fetchImpl,
  syncEngine
} = {}) {
  const router = express.Router();
  const doFetch = fetchImpl || globalThis.fetch;
  let localFallbackSyncEngine = null;
  const getSyncEngine = () => {
    if (syncEngine) return syncEngine;
    if (!localFallbackSyncEngine) {
      localFallbackSyncEngine = new HybridSyncEngine({ sqliteDb, observability });
    }
    return localFallbackSyncEngine;
  };

  ensureSuperAdminOpsTables(sqliteDb);

  const requireDb = (res) => {
    if (!sqliteDb) {
      res.status(503).json({ ok: false, message: 'SQLite database unavailable.' });
      return false;
    }
    return true;
  };

  async function dispatchSignedWebhook({ endpoint, topic, payloadObj, attemptNumber = 1 }) {
    const urlCheck = isSafeWebhookUrl(endpoint.url);
    if (!urlCheck.ok) {
      return { blocked: true, reason: urlCheck.reason };
    }

    const deliveryId = `del_${crypto.randomBytes(10).toString('hex')}`;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const bodyString = JSON.stringify(payloadObj);
    const sigHex = signWebhookPayload(endpoint.secret_key, timestamp, bodyString);
    const sigHeader = `sha256=${sigHex}`;
    const started = Date.now();

    let statusCode = 0;
    let ok = false;
    let responseBody = '';
    let errorMessage = null;

    try {
      const response = await doFetch(urlCheck.normalizedUrl, {
        method: ALLOWED_METHODS.has(endpoint.method) ? endpoint.method : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'SoftCode-Webhooks/1.0',
          'X-SCS-Event': topic,
          'X-SCS-Delivery-Id': deliveryId,
          'X-SCS-Timestamp': timestamp,
          'X-SCS-Signature': sigHex,
          'X-SCS-Signature-256': sigHeader
        },
        body: bodyString,
        signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS)
      });
      statusCode = Number(response.status || 0);
      ok = statusCode >= 200 && statusCode < 300;
      const rawText = await response.text().catch(() => '');
      responseBody = rawText.slice(0, MAX_RESPONSE_BODY_CHARS);
      if (!ok) {
        errorMessage = `Endpoint returned HTTP ${statusCode}`;
      }
    } catch (err) {
      statusCode = 0;
      ok = false;
      errorMessage = String(err?.message || 'Outbound delivery failed').slice(0, 500);
      responseBody = '';
    }

    const durationMs = Math.max(1, Date.now() - started);
    const now = new Date().toISOString();

    sqliteDb.prepare(`
      INSERT INTO platform_webhook_deliveries (
        id, endpoint_id, endpoint_name, topic, target_url,
        status_code, ok, duration_ms, request_payload, response_body,
        signature_header, attempt_number, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      deliveryId,
      endpoint.id,
      endpoint.name,
      topic,
      urlCheck.normalizedUrl,
      statusCode,
      ok ? 1 : 0,
      durationMs,
      bodyString,
      responseBody,
      sigHeader,
      attemptNumber,
      errorMessage,
      now
    );

    sqliteDb.prepare(`
      UPDATE platform_webhooks
      SET total_deliveries = total_deliveries + 1,
          successful_deliveries = successful_deliveries + ?,
          last_status_code = ?,
          last_delivered_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(ok ? 1 : 0, statusCode, now, now, endpoint.id);

    const saved = sqliteDb
      .prepare('SELECT * FROM platform_webhook_deliveries WHERE id = ?')
      .get(deliveryId);

    return { blocked: false, delivery: serializeDeliveryRow(saved) };
  }

  // =========================================================================
  // 1. WEBHOOKS & SIGNED DELIVERY LOGS
  // =========================================================================

  router.get('/webhooks/deliveries', (req, res) => {
    if (!requireDb(res)) return;
    const endpointId = String(req.query.endpointId || '').trim();
    const limitRaw = Number.parseInt(String(req.query.limit || '50'), 10);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 50;

    const rows = endpointId
      ? sqliteDb
          .prepare('SELECT * FROM platform_webhook_deliveries WHERE endpoint_id = ? ORDER BY created_at DESC LIMIT ?')
          .all(endpointId, limit)
      : sqliteDb
          .prepare('SELECT * FROM platform_webhook_deliveries ORDER BY created_at DESC LIMIT ?')
          .all(limit);

    return res.json({
      ok: true,
      deliveries: rows.map(serializeDeliveryRow)
    });
  });

  router.post('/webhooks/deliveries/:id/retry', async (req, res) => {
    if (!requireDb(res)) return;
    const deliveryId = String(req.params.id || '').trim();
    const original = sqliteDb
      .prepare('SELECT * FROM platform_webhook_deliveries WHERE id = ?')
      .get(deliveryId);
    if (!original) {
      return res.status(404).json({ ok: false, message: 'Delivery record not found.' });
    }
    const endpoint = sqliteDb
      .prepare('SELECT * FROM platform_webhooks WHERE id = ?')
      .get(original.endpoint_id);
    if (!endpoint) {
      return res.status(404).json({ ok: false, message: 'Parent webhook endpoint no longer exists.' });
    }

    const payloadObj = safeJsonParse(original.request_payload, {
      event: original.topic,
      retryOf: original.id,
      timestamp: new Date().toISOString()
    });
    const nextAttempt = Number(original.attempt_number || 1) + 1;

    const result = await dispatchSignedWebhook({
      endpoint,
      topic: original.topic,
      payloadObj,
      attemptNumber: nextAttempt
    });

    if (result.blocked) {
      return res.status(400).json({ ok: false, message: result.reason });
    }
    return res.json({ ok: true, delivery: result.delivery });
  });

  router.get('/webhooks', (req, res) => {
    if (!requireDb(res)) return;
    const rows = sqliteDb
      .prepare('SELECT * FROM platform_webhooks ORDER BY created_at DESC')
      .all();
    const webhooks = rows.map(serializeWebhookRow);
    const totalDeliveries = webhooks.reduce((acc, w) => acc + w.totalDeliveries, 0);
    const successfulDeliveries = webhooks.reduce((acc, w) => acc + w.successfulDeliveries, 0);

    return res.json({
      ok: true,
      webhooks,
      summary: {
        total: webhooks.length,
        active: webhooks.filter((w) => w.status === 'active').length,
        paused: webhooks.filter((w) => w.status === 'paused').length,
        totalDeliveries,
        successfulDeliveries,
        successRatePct: totalDeliveries > 0
          ? Number(((successfulDeliveries / totalDeliveries) * 100).toFixed(1))
          : 0
      }
    });
  });

  router.post('/webhooks', (req, res) => {
    if (!requireDb(res)) return;
    const name = String(req.body?.name || '').trim();
    const rawUrl = String(req.body?.url || '').trim();
    const method = String(req.body?.method || 'POST').trim().toUpperCase();
    const rawTopics = Array.isArray(req.body?.topics) ? req.body.topics : [];
    const topics = rawTopics
      .map((t) => String(t || '').trim())
      .filter((t) => t.length > 0 && t.length <= 120);

    if (!name || name.length > 160) {
      return res.status(400).json({ ok: false, message: 'Webhook name is required (max 160 chars).' });
    }
    if (!ALLOWED_METHODS.has(method)) {
      return res.status(400).json({ ok: false, message: 'Method must be POST or PUT.' });
    }
    const urlCheck = isSafeWebhookUrl(rawUrl);
    if (!urlCheck.ok) {
      return res.status(400).json({ ok: false, code: 'INVALID_WEBHOOK_URL', message: urlCheck.reason });
    }
    if (topics.length === 0) {
      return res.status(400).json({ ok: false, message: 'At least one event topic is required.' });
    }

    const id = `wh_${crypto.randomBytes(10).toString('hex')}`;
    const secret = generateWebhookSecret();
    const now = new Date().toISOString();

    sqliteDb.prepare(`
      INSERT INTO platform_webhooks (
        id, name, url, method, topics_json, status, secret_key,
        total_deliveries, successful_deliveries, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, 0, 0, ?, ?, ?)
    `).run(id, name, urlCheck.normalizedUrl, method, JSON.stringify(topics), secret, getActorId(req), now, now);

    const saved = sqliteDb.prepare('SELECT * FROM platform_webhooks WHERE id = ?').get(id);
    return res.status(201).json({
      ok: true,
      webhook: serializeWebhookRow(saved),
      signingSecret: secret
    });
  });

  router.put('/webhooks/:id', (req, res) => {
    if (!requireDb(res)) return;
    const id = String(req.params.id || '').trim();
    const existing = sqliteDb.prepare('SELECT * FROM platform_webhooks WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Webhook endpoint not found.' });
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const method = req.body?.method !== undefined
      ? String(req.body.method).trim().toUpperCase()
      : existing.method;
    const status = req.body?.status !== undefined
      ? String(req.body.status).trim().toLowerCase()
      : existing.status;

    let normalizedUrl = existing.url;
    if (req.body?.url !== undefined) {
      const urlCheck = isSafeWebhookUrl(String(req.body.url || ''));
      if (!urlCheck.ok) {
        return res.status(400).json({ ok: false, code: 'INVALID_WEBHOOK_URL', message: urlCheck.reason });
      }
      normalizedUrl = urlCheck.normalizedUrl;
    }

    let topicsJson = existing.topics_json;
    if (req.body?.topics !== undefined) {
      if (!Array.isArray(req.body.topics) || req.body.topics.length === 0) {
        return res.status(400).json({ ok: false, message: 'Topics must be a non-empty array.' });
      }
      const cleaned = req.body.topics
        .map((t) => String(t || '').trim())
        .filter((t) => t.length > 0 && t.length <= 120);
      if (cleaned.length === 0) {
        return res.status(400).json({ ok: false, message: 'At least one valid topic is required.' });
      }
      topicsJson = JSON.stringify(cleaned);
    }

    if (!name || name.length > 160) {
      return res.status(400).json({ ok: false, message: 'Webhook name is required (max 160 chars).' });
    }
    if (!ALLOWED_METHODS.has(method)) {
      return res.status(400).json({ ok: false, message: 'Method must be POST or PUT.' });
    }
    if (!ALLOWED_STATUSES.has(status)) {
      return res.status(400).json({ ok: false, message: 'Status must be active or paused.' });
    }

    const now = new Date().toISOString();
    sqliteDb.prepare(`
      UPDATE platform_webhooks
      SET name = ?, url = ?, method = ?, topics_json = ?, status = ?, updated_at = ?
      WHERE id = ?
    `).run(name, normalizedUrl, method, topicsJson, status, now, id);

    const updated = sqliteDb.prepare('SELECT * FROM platform_webhooks WHERE id = ?').get(id);
    return res.json({ ok: true, webhook: serializeWebhookRow(updated) });
  });

  router.delete('/webhooks/:id', (req, res) => {
    if (!requireDb(res)) return;
    const id = String(req.params.id || '').trim();
    const existing = sqliteDb.prepare('SELECT id FROM platform_webhooks WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Webhook endpoint not found.' });
    }
    sqliteDb.prepare('DELETE FROM platform_webhook_deliveries WHERE endpoint_id = ?').run(id);
    sqliteDb.prepare('DELETE FROM platform_webhooks WHERE id = ?').run(id);
    return res.json({ ok: true, deletedId: id });
  });

  router.post('/webhooks/:id/rotate-secret', (req, res) => {
    if (!requireDb(res)) return;
    const id = String(req.params.id || '').trim();
    const existing = sqliteDb.prepare('SELECT * FROM platform_webhooks WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Webhook endpoint not found.' });
    }
    const nextSecret = generateWebhookSecret();
    const now = new Date().toISOString();
    sqliteDb.prepare('UPDATE platform_webhooks SET secret_key = ?, updated_at = ? WHERE id = ?')
      .run(nextSecret, now, id);
    const updated = sqliteDb.prepare('SELECT * FROM platform_webhooks WHERE id = ?').get(id);
    return res.json({
      ok: true,
      webhook: serializeWebhookRow(updated),
      signingSecret: nextSecret
    });
  });

  router.post('/webhooks/:id/test', async (req, res) => {
    if (!requireDb(res)) return;
    const id = String(req.params.id || '').trim();
    const endpoint = sqliteDb.prepare('SELECT * FROM platform_webhooks WHERE id = ?').get(id);
    if (!endpoint) {
      return res.status(404).json({ ok: false, message: 'Webhook endpoint not found.' });
    }
    const topics = safeJsonParse(endpoint.topics_json, []);
    const topic = String(req.body?.topic || topics[0] || 'system.webhook.test').trim();
    const payloadObj = {
      event: topic,
      test: true,
      endpointId: endpoint.id,
      endpointName: endpoint.name,
      triggeredBy: getActorId(req),
      timestamp: new Date().toISOString(),
      data: req.body?.data && typeof req.body.data === 'object' ? req.body.data : { ping: 'pong' }
    };

    const result = await dispatchSignedWebhook({
      endpoint,
      topic,
      payloadObj,
      attemptNumber: 1
    });

    if (result.blocked) {
      return res.status(400).json({ ok: false, code: 'INVALID_WEBHOOK_URL', message: result.reason });
    }
    const refreshed = sqliteDb.prepare('SELECT * FROM platform_webhooks WHERE id = ?').get(id);
    return res.json({
      ok: true,
      delivery: result.delivery,
      webhook: serializeWebhookRow(refreshed)
    });
  });

  // =========================================================================
  // 2. LIVE EDGE / CLUSTER TELEMETRY (HONEST RUNTIME METRICS)
  // =========================================================================

  router.get('/edge-telemetry', (req, res) => {
    const snap = observability?.getMetricsSnapshot
      ? observability.getMetricsSnapshot(sqliteDb)
      : null;

    const mem = process.memoryUsage();
    const totalMemMb = Number((os.totalmem() / 1048576).toFixed(0));
    const freeMemMb = Number((os.freemem() / 1048576).toFixed(0));
    const loadAvg = os.loadavg().map((n) => Number(n.toFixed(2)));
    const cpuCount = os.cpus().length || 1;
    const uptimeSeconds = snap?.uptimeSeconds ?? Math.floor(process.uptime());
    const totalRequests = snap?.requests?.total ?? 0;
    const avgReqPerSec = uptimeSeconds > 0
      ? Number((totalRequests / uptimeSeconds).toFixed(3))
      : 0;

    let sqliteSizeBytes = 0;
    let sqliteTables = 0;
    let activeWebhooks = 0;
    let totalTenants = 0;
    let totalUsers = 0;

    if (sqliteDbPath && sqliteDbPath !== ':memory:') {
      try {
        sqliteSizeBytes = fs.statSync(sqliteDbPath).size;
      } catch {
        sqliteSizeBytes = 0;
      }
    }

    if (sqliteDb) {
      try {
        sqliteTables = Number(
          sqliteDb.prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get()?.cnt || 0
        );
      } catch {}
      try {
        activeWebhooks = Number(
          sqliteDb.prepare("SELECT COUNT(*) AS cnt FROM platform_webhooks WHERE status = 'active'").get()?.cnt || 0
        );
      } catch {}
      try {
        totalTenants = Number(
          sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_tenants').get()?.cnt || 0
        );
      } catch {}
      try {
        totalUsers = Number(
          sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_users').get()?.cnt || 0
        );
      } catch {}
    }

    const pendingCloudSync = snap?.sqlite?.pendingCloudSync || {};
    const pendingSyncCount = Object.values(pendingCloudSync).reduce(
      (sum, val) => sum + Number(val || 0),
      0
    );

    const statusCounts = snap?.requests?.status || { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
    const errorRate5xxPct = snap?.requests?.errorRate5xxPct ?? 0;
    const regionHealth = errorRate5xxPct > 5 ? 'DEGRADED' : 'HEALTHY';

    return res.json({
      ok: true,
      mode: 'SINGLE_NODE_RUNTIME',
      timestamp: new Date().toISOString(),
      service: snap?.service || 'SoftCode Enterprise',
      node: {
        hostname: os.hostname(),
        platform: `${os.platform()} ${os.arch()}`,
        nodeVersion: process.version,
        cpuCount,
        loadAvg1m: loadAvg[0] ?? 0,
        loadAvg5m: loadAvg[1] ?? 0,
        loadAvg15m: loadAvg[2] ?? 0,
        uptimeSeconds,
        rssMb: Number((mem.rss / 1048576).toFixed(2)),
        heapUsedMb: Number((mem.heapUsed / 1048576).toFixed(2)),
        heapTotalMb: Number((mem.heapTotal / 1048576).toFixed(2)),
        systemTotalMemMb: totalMemMb,
        systemFreeMemMb: freeMemMb,
        status: regionHealth
      },
      traffic: {
        totalRequests,
        activeRequests: snap?.requests?.active ?? 0,
        avgReqPerSec,
        statusCounts,
        errorRate5xxPct
      },
      latencyMs: snap?.latencyMs || {
        samples: 0,
        avg: 0,
        p50: 0,
        p95: 0,
        p99: 0,
        max: 0
      },
      database: {
        engine: 'SQLite (node:sqlite)',
        mode: sqliteDbPath === ':memory:' ? 'IN_MEMORY' : 'FILE_BACKED',
        sizeBytes: sqliteSizeBytes,
        sizeMb: Number((sqliteSizeBytes / 1048576).toFixed(2)),
        tableCount: sqliteTables,
        tenantCount: totalTenants,
        userCount: totalUsers,
        activeWebhooks,
        pendingSyncCount
      },
      alerting: snap?.alerting || { webhookConfigured: false, sentryConfigured: false },
      topRoutes: snap?.topRoutes || [],
      recentErrors: snap?.recentErrors || []
    });
  });

  // =========================================================================
  // 3. OTA RELEASE & UPDATE REGISTRY
  // =========================================================================

  router.get('/releases', (req, res) => {
    if (!requireDb(res)) return;
    ensureInitialReleaseRow(sqliteDb);

    const rows = sqliteDb
      .prepare('SELECT * FROM platform_releases ORDER BY created_at DESC')
      .all();
    const releases = rows.map(serializeReleaseRow);
    const activeStable = releases.find((r) => r.channel === 'stable' && r.status === 'DEPLOYED')
      || releases.find((r) => r.status === 'DEPLOYED')
      || releases[0]
      || null;

    return res.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      currentVersion: activeStable?.version || readPackageMetadata().version,
      releases,
      summary: {
        total: releases.length,
        deployed: releases.filter((r) => r.status === 'DEPLOYED').length,
        staged: releases.filter((r) => r.status === 'STAGED' || r.status === 'CANARY').length,
        archived: releases.filter((r) => r.status === 'ARCHIVED').length
      }
    });
  });

  router.post('/releases', (req, res) => {
    if (!requireDb(res)) return;
    ensureInitialReleaseRow(sqliteDb);

    const version = String(req.body?.version || '').trim();
    const channel = String(req.body?.channel || 'stable').trim().toLowerCase();
    const releaseDate = String(req.body?.releaseDate || new Date().toISOString().slice(0, 10)).trim();
    const sizeMb = Number(req.body?.sizeMb || 0);
    const rolloutRaw = Number(req.body?.rolloutPercentage ?? 0);
    const rolloutPercentage = Number.isFinite(rolloutRaw)
      ? Math.min(Math.max(Math.round(rolloutRaw), 0), 100)
      : 0;
    const requestedStatus = String(req.body?.status || (rolloutPercentage === 100 ? 'DEPLOYED' : 'STAGED'))
      .trim()
      .toUpperCase();
    const changelogInput = Array.isArray(req.body?.changelog)
      ? req.body.changelog
      : String(req.body?.changelog || '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
    const changelog = changelogInput
      .map((c) => String(c || '').trim())
      .filter((c) => c.length > 0 && c.length <= 400);

    if (!version || version.length > 64 || !/^v?[0-9A-Za-z._-]+$/.test(version)) {
      return res.status(400).json({ ok: false, message: 'Valid version string is required (e.g. v2.4.1).' });
    }
    if (!ALLOWED_CHANNELS.has(channel)) {
      return res.status(400).json({ ok: false, message: 'Channel must be stable, beta, or canary.' });
    }
    if (!ALLOWED_RELEASE_STATUSES.has(requestedStatus)) {
      return res.status(400).json({ ok: false, message: 'Invalid release status.' });
    }
    if (!Number.isFinite(sizeMb) || sizeMb < 0) {
      return res.status(400).json({ ok: false, message: 'sizeMb must be a non-negative number.' });
    }

    const dup = sqliteDb.prepare('SELECT id FROM platform_releases WHERE version = ?').get(version);
    if (dup) {
      return res.status(409).json({ ok: false, message: `Release version ${version} already exists.` });
    }

    const rawSha = String(req.body?.sha256 || '').trim();
    const sha256 = rawSha || crypto
      .createHash('sha256')
      .update(`${version}:${channel}:${releaseDate}:${JSON.stringify(changelog)}`)
      .digest('hex');

    const id = `rel_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();

    sqliteDb.prepare(`
      INSERT INTO platform_releases (
        id, version, channel, release_date, sha256, size_mb,
        rollout_percentage, changelog_json, status, deployed_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      version,
      channel,
      releaseDate,
      sha256,
      Number(sizeMb.toFixed(2)),
      rolloutPercentage,
      JSON.stringify(changelog),
      requestedStatus,
      getActorId(req),
      now,
      now
    );

    const saved = sqliteDb.prepare('SELECT * FROM platform_releases WHERE id = ?').get(id);
    return res.status(201).json({ ok: true, release: serializeReleaseRow(saved) });
  });

  router.post('/releases/:id/promote', (req, res) => {
    if (!requireDb(res)) return;
    ensureInitialReleaseRow(sqliteDb);

    const id = String(req.params.id || '').trim();
    const target = sqliteDb.prepare('SELECT * FROM platform_releases WHERE id = ?').get(id);
    if (!target) {
      return res.status(404).json({ ok: false, message: 'Release not found.' });
    }

    const now = new Date().toISOString();
    const actor = getActorId(req);

    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      sqliteDb.prepare(`
        UPDATE platform_releases
        SET status = 'ARCHIVED', updated_at = ?
        WHERE channel = ? AND status = 'DEPLOYED' AND id != ?
      `).run(now, target.channel, id);

      sqliteDb.prepare(`
        UPDATE platform_releases
        SET status = 'DEPLOYED', rollout_percentage = 100, deployed_by = ?, updated_at = ?
        WHERE id = ?
      `).run(actor, now, id);

      sqliteDb.exec('COMMIT');
    } catch (err) {
      try { sqliteDb.exec('ROLLBACK'); } catch {}
      return res.status(500).json({ ok: false, message: String(err?.message || 'Promotion failed.') });
    }

    const updated = sqliteDb.prepare('SELECT * FROM platform_releases WHERE id = ?').get(id);
    return res.json({ ok: true, release: serializeReleaseRow(updated) });
  });

  // =========================================================================
  // 4. BACKUP RESTORE DRILL VERIFICATION (REAL SQLITE INTEGRITY CHECK)
  // =========================================================================

  router.get('/backups/restore-verification', (req, res) => {
    if (!requireDb(res)) return;
    const rows = sqliteDb
      .prepare('SELECT * FROM platform_backup_verifications ORDER BY verified_at DESC LIMIT 10')
      .all();
    const history = rows.map(serializeBackupVerificationRow);
    const latest = history[0] || null;
    return res.json({
      ok: true,
      status: latest ? latest.status : 'NOT RUN',
      latest,
      history
    });
  });

  router.post('/backups/verify-restore', (req, res) => {
    if (!requireDb(res)) return;

    const backupId = req.body?.backupId ? String(req.body.backupId).trim().slice(0, 128) : null;
    const started = Date.now();
    const verifId = `ver_${crypto.randomBytes(10).toString('hex')}`;
    const tmpFile = path.join(os.tmpdir(), `scs_restore_drill_${verifId}.sqlite`);

    let status = 'FAILED';
    let integrityCheck = 'unknown';
    let tableCount = 0;
    let rowSampleCount = 0;
    let sha256 = '';
    let sizeBytes = 0;
    let errorMessage = null;
    let drillDb = null;

    try {
      // Create an isolated snapshot without invoking any external shell process.
      // Prefer VACUUM INTO (works for WAL and :memory: databases); fall back to copyFileSync.
      let snapshotCreated = false;
      try {
        const safePath = tmpFile.replace(/'/g, "''");
        sqliteDb.exec(`VACUUM INTO '${safePath}'`);
        snapshotCreated = fs.existsSync(tmpFile);
      } catch {
        snapshotCreated = false;
      }

      if (!snapshotCreated) {
        if (!sqliteDbPath || sqliteDbPath === ':memory:' || !fs.existsSync(sqliteDbPath)) {
          throw new Error('Unable to snapshot active SQLite database for restore drill.');
        }
        fs.copyFileSync(sqliteDbPath, tmpFile);
      }

      const st = fs.statSync(tmpFile);
      sizeBytes = st.size;

      // Compute SHA-256 of the restored copy
      const buf = fs.readFileSync(tmpFile);
      sha256 = crypto.createHash('sha256').update(buf).digest('hex');

      // Open the restored copy read-only and run SQLite PRAGMA integrity_check
      drillDb = new DatabaseSync(tmpFile, { readOnly: true });
      const checkRow = drillDb.prepare('PRAGMA integrity_check').get();
      integrityCheck = String(checkRow?.integrity_check || Object.values(checkRow || {})[0] || 'unknown');

      const tables = drillDb
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        .all();
      tableCount = tables.length;

      for (const t of tables.slice(0, 25)) {
        const safeName = String(t.name || '').replace(/"/g, '""');
        if (!safeName) continue;
        try {
          const c = drillDb.prepare(`SELECT COUNT(*) AS cnt FROM "${safeName}"`).get();
          rowSampleCount += Number(c?.cnt || 0);
        } catch {}
      }

      status = integrityCheck.toLowerCase() === 'ok' ? 'VERIFIED' : 'FAILED';
      if (status !== 'VERIFIED') {
        errorMessage = `SQLite integrity_check returned: ${integrityCheck}`;
      }
    } catch (err) {
      status = 'FAILED';
      integrityCheck = 'error';
      errorMessage = String(err?.message || 'Restore drill failed').slice(0, 500);
    } finally {
      if (drillDb) {
        try { drillDb.close(); } catch {}
      }
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {}
    }

    const durationMs = Math.max(1, Date.now() - started);
    const verifiedAt = new Date().toISOString();

    sqliteDb.prepare(`
      INSERT INTO platform_backup_verifications (
        id, backup_id, status, integrity_check, table_count, row_sample_count,
        sha256, size_bytes, duration_ms, error_message, verified_by, verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      verifId,
      backupId,
      status,
      integrityCheck,
      tableCount,
      rowSampleCount,
      sha256,
      sizeBytes,
      durationMs,
      errorMessage,
      getActorId(req),
      verifiedAt
    );

    const saved = sqliteDb
      .prepare('SELECT * FROM platform_backup_verifications WHERE id = ?')
      .get(verifId);

    return res.json({
      ok: status === 'VERIFIED',
      status,
      verification: serializeBackupVerificationRow(saved)
    });
  });

  // =========================================================================
  // 5. DEPLOYMENT & CLOUD STORAGE / POSTGRESQL READINESS DIAGNOSTICS
  // =========================================================================

  router.get('/deployment-readiness', (req, res) => {
    const report = evaluateDeploymentReadiness({ sqliteDb });
    return res.json(report);
  });

  // =========================================================================
  // 6. BI-DIRECTIONAL HYBRID DUAL-DB SYNC (SQLite <-> PostgreSQL & Firestore)
  // =========================================================================

  router.get('/sync-status', (req, res) => {
    if (!requireDb(res)) return;
    const tenantId = String(req.query?.tenantId || '').trim();
    const includeHealthy = String(req.query?.includeHealthy || '').toLowerCase() === 'true';
    const engine = getSyncEngine();
    return res.json(engine.getStatus({ tenantId, includeHealthy }));
  });

  router.post('/sync-now', async (req, res) => {
    if (!requireDb(res)) return;
    const directionRaw = String(req.body?.direction || 'both').trim().toLowerCase();
    const direction = directionRaw === 'push' || directionRaw === 'pull' ? directionRaw : 'both';
    const tenantId = String(req.body?.tenantId || '').trim();
    const forceRetry = Boolean(req.body?.forceRetry);
    const engine = getSyncEngine();

    const result = await engine.syncOnce({
      direction,
      tenantId,
      forceRetry,
      batchSize: Math.max(10, Math.min(200, Number(req.body?.batchSize) || 50))
    });
    return res.json({
      ...result,
      statusSnapshot: engine.getStatus({ tenantId, includeHealthy: false })
    });
  });

  router.post('/sync-conflicts/:id/resolve', async (req, res) => {
    if (!requireDb(res)) return;
    const conflictId = String(req.params.id || '').trim();
    const strategy = String(req.body?.strategy || '').trim();
    const resolvedBy = getActorId(req);
    const engine = getSyncEngine();

    const outcome = await engine.resolveConflict({
      conflictId,
      strategy,
      resolvedBy
    });
    if (!outcome.ok) {
      return res.status(outcome.status || 400).json({
        ok: false,
        code: outcome.code,
        message: outcome.message
      });
    }
    return res.json(outcome);
  });

  return router;
}
