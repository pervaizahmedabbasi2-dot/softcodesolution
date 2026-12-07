import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../server.js';
import { authHeaders, superAdminHeaders } from '../helpers/auth_test_helper.js';

let server;
let baseUrl;
let tempDir;
let sqliteDbPath;
let runtime;

// Deterministic stub for outbound webhook HTTP dispatches
const outboundRequests = [];
let nextOutboundResponse = { status: 200, body: JSON.stringify({ received: true }) };

async function mockFetchImpl(url, opts) {
  outboundRequests.push({
    url,
    method: opts?.method,
    headers: opts?.headers || {},
    body: opts?.body || ''
  });
  if (nextOutboundResponse.throwError) {
    throw new Error(nextOutboundResponse.throwError);
  }
  const status = nextOutboundResponse.status ?? 200;
  const body = nextOutboundResponse.body ?? '';
  return {
    status,
    ok: status >= 200 && status < 300,
    async text() {
      return body;
    }
  };
}

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step61-'));
  sqliteDbPath = path.join(tempDir, 'test_step61_ops.db');

  runtime = createApp({
    sqliteDbPath,
    quiet: true,
    fetchImpl: mockFetchImpl
  });

  await new Promise((resolve) => {
    server = runtime.app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (runtime?.sqliteDb) {
    try { runtime.sqliteDb.close(); } catch {}
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Step 6.1 Auth Gate: unauthenticated -> 401 and non-SuperAdmin -> 403 on all SuperAdmin live-ops endpoints', async () => {
  const routes = [
    ['GET', '/api/superadmin/webhooks'],
    ['POST', '/api/superadmin/webhooks'],
    ['GET', '/api/superadmin/webhooks/deliveries'],
    ['GET', '/api/superadmin/edge-telemetry'],
    ['GET', '/api/superadmin/releases'],
    ['POST', '/api/superadmin/releases'],
    ['GET', '/api/superadmin/backups/restore-verification'],
    ['POST', '/api/superadmin/backups/verify-restore']
  ];

  const tenantHdrs = authHeaders(runtime.sqliteDb, { role: 'owner', tenantId: 'tenant-school-demo' });

  for (const [method, route] of routes) {
    const unauth = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined
    });
    assert.equal(unauth.status, 401, `Expected 401 unauth for ${method} ${route}, got ${unauth.status}`);

    const nonSa = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { ...tenantHdrs, 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined
    });
    assert.equal(nonSa.status, 403, `Expected 403 non-superadmin for ${method} ${route}, got ${nonSa.status}`);
  }
});

test('Step 6.1 Webhooks: blocks loopback, private network, metadata, and non-HTTP URLs', async () => {
  const saHdrs = superAdminHeaders(runtime.sqliteDb);
  const blockedUrls = [
    'http://localhost:3000/hook',
    'http://127.0.0.1:8080/hook',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal',
    'http://172.16.0.10/internal',
    'http://192.168.1.50/hook',
    'http://[::1]:3000/hook',
    'http://service.internal/hook',
    'http://printer.local/hook',
    'ftp://hooks.example.com/hook',
    'https://user:pass@hooks.example.com/hook',
    'http://2130706433/hook'
  ];

  for (const url of blockedUrls) {
    const res = await fetch(`${baseUrl}/api/superadmin/webhooks`, {
      method: 'POST',
      headers: { ...saHdrs, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unsafe Hook', url, topics: ['tenant.created'] })
    });
    assert.equal(res.status, 400, `Expected 400 blocking unsafe URL ${url}, got ${res.status}`);
    const body = await res.json();
    assert.equal(body.code, 'INVALID_WEBHOOK_URL');
  }
});

test('Step 6.1 Webhooks: CRUD, masked secrets, one-time reveal, rotation, HMAC-SHA256 dispatch & retry', async () => {
  const saHdrs = superAdminHeaders(runtime.sqliteDb);
  outboundRequests.length = 0;

  // Create
  const createRes = await fetch(`${baseUrl}/api/superadmin/webhooks`, {
    method: 'POST',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Billing ERP Webhook',
      url: 'https://hooks.example.com/softcode/billing',
      method: 'POST',
      topics: ['invoice.paid', 'payment.failed']
    })
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.ok, true);
  assert.match(created.signingSecret, /^whsec_[0-9a-f]{48}$/);
  assert.equal(created.webhook.secretKey, `whsec_****${created.signingSecret.slice(-4)}`);
  const epId = created.webhook.id;

  // GET masks secret
  const listRes = await fetch(`${baseUrl}/api/superadmin/webhooks`, { headers: saHdrs });
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.equal(listData.webhooks.length, 1);
  assert.equal(listData.webhooks[0].secretKey.includes('****'), true);
  assert.notEqual(listData.webhooks[0].secretKey, created.signingSecret);

  // Real signed test dispatch (200 OK)
  nextOutboundResponse = { status: 200, body: '{"ack":true}' };
  const testRes = await fetch(`${baseUrl}/api/superadmin/webhooks/${epId}/test`, {
    method: 'POST',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: 'invoice.paid', data: { invoiceNo: 'INV-101' } })
  });
  assert.equal(testRes.status, 200);
  const testData = await testRes.json();
  assert.equal(testData.delivery.ok, true);
  assert.equal(testData.delivery.statusCode, 200);
  assert.equal(outboundRequests.length, 1);

  // Verify HMAC-SHA256 signature mathematically matches one-time secret
  const sent = outboundRequests[0];
  const ts = sent.headers['X-SCS-Timestamp'];
  const expectedSig = crypto
    .createHmac('sha256', created.signingSecret)
    .update(`${ts}.${sent.body}`)
    .digest('hex');
  assert.equal(sent.headers['X-SCS-Signature'], expectedSig);
  assert.equal(sent.headers['X-SCS-Signature-256'], `sha256=${expectedSig}`);

  // Rotate secret
  const rotRes = await fetch(`${baseUrl}/api/superadmin/webhooks/${epId}/rotate-secret`, {
    method: 'POST',
    headers: saHdrs
  });
  assert.equal(rotRes.status, 200);
  const rotData = await rotRes.json();
  assert.match(rotData.signingSecret, /^whsec_[0-9a-f]{48}$/);
  assert.notEqual(rotData.signingSecret, created.signingSecret);

  // Failing dispatch (502) -> Retry (200)
  nextOutboundResponse = { status: 502, body: 'Bad Gateway upstream' };
  const failRes = await fetch(`${baseUrl}/api/superadmin/webhooks/${epId}/test`, {
    method: 'POST',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: 'payment.failed' })
  });
  const failData = await failRes.json();
  assert.equal(failData.delivery.ok, false);
  assert.equal(failData.delivery.statusCode, 502);

  nextOutboundResponse = { status: 200, body: '{"retried":true}' };
  const retryRes = await fetch(`${baseUrl}/api/superadmin/webhooks/deliveries/${failData.delivery.id}/retry`, {
    method: 'POST',
    headers: saHdrs
  });
  assert.equal(retryRes.status, 200);
  const retryData = await retryRes.json();
  assert.equal(retryData.delivery.ok, true);
  assert.equal(retryData.delivery.attemptNumber, 2);

  // Pause & Delete
  const pauseRes = await fetch(`${baseUrl}/api/superadmin/webhooks/${epId}`, {
    method: 'PUT',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'paused' })
  });
  assert.equal(pauseRes.status, 200);
  const pauseData = await pauseRes.json();
  assert.equal(pauseData.webhook.status, 'paused');

  const delRes = await fetch(`${baseUrl}/api/superadmin/webhooks/${epId}`, {
    method: 'DELETE',
    headers: saHdrs
  });
  assert.equal(delRes.status, 200);

  const afterDel = await (await fetch(`${baseUrl}/api/superadmin/webhooks`, { headers: saHdrs })).json();
  assert.equal(afterDel.webhooks.length, 0);
});

test('Step 6.1 Edge Telemetry: returns honest single-node runtime and SQLite metrics', async () => {
  const saHdrs = superAdminHeaders(runtime.sqliteDb);
  const res = await fetch(`${baseUrl}/api/superadmin/edge-telemetry`, { headers: saHdrs });
  assert.equal(res.status, 200);
  const snap = await res.json();
  assert.equal(snap.ok, true);
  assert.equal(snap.mode, 'SINGLE_NODE_RUNTIME');
  assert.equal(typeof snap.node.rssMb, 'number');
  assert.equal(snap.node.cpuCount >= 1, true);
  assert.equal(snap.database.tableCount > 0, true);
  assert.equal(typeof snap.traffic.totalRequests, 'number');
  // Confirm zero hardcoded fake values from the old placeholder
  assert.notEqual(snap.traffic.avgReqPerSec, 45231);
});

test('Step 6.1 OTA Releases: seeds active build, registers new release, and atomically promotes to 100%', async () => {
  const saHdrs = superAdminHeaders(runtime.sqliteDb);

  // Initial seed
  const initRes = await fetch(`${baseUrl}/api/superadmin/releases`, { headers: saHdrs });
  assert.equal(initRes.status, 200);
  const initData = await initRes.json();
  assert.equal(initData.releases.length, 1);
  const firstId = initData.releases[0].id;
  assert.equal(initData.releases[0].status, 'DEPLOYED');

  // Register staged release in same channel
  const regRes = await fetch(`${baseUrl}/api/superadmin/releases`, {
    method: 'POST',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      version: 'v9.1.0-test',
      channel: 'stable',
      sizeMb: 0.98,
      rolloutPercentage: 10,
      changelog: ['Step 6.1 live ops endpoints', 'Strict 2MB bundle budget']
    })
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.equal(regData.release.status, 'STAGED');

  // Duplicate version rejected (409)
  const dupRes = await fetch(`${baseUrl}/api/superadmin/releases`, {
    method: 'POST',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 'v9.1.0-test', channel: 'stable' })
  });
  assert.equal(dupRes.status, 409);

  // Promote atomically -> new becomes DEPLOYED (100%), old becomes ARCHIVED
  const promRes = await fetch(`${baseUrl}/api/superadmin/releases/${regData.release.id}/promote`, {
    method: 'POST',
    headers: saHdrs
  });
  assert.equal(promRes.status, 200);
  const promData = await promRes.json();
  assert.equal(promData.release.status, 'DEPLOYED');
  assert.equal(promData.release.rolloutPercentage, 100);

  const afterList = await (await fetch(`${baseUrl}/api/superadmin/releases`, { headers: saHdrs })).json();
  const prevRow = afterList.releases.find((r) => r.id === firstId);
  assert.equal(prevRow.status, 'ARCHIVED');
  assert.equal(afterList.currentVersion, 'v9.1.0-test');
});

test('Step 6.1 Backup Restore Verification: starts NOT RUN, executes real SQLite integrity_check drill, persists VERIFIED', async () => {
  const saHdrs = superAdminHeaders(runtime.sqliteDb);

  const beforeRes = await fetch(`${baseUrl}/api/superadmin/backups/restore-verification`, { headers: saHdrs });
  assert.equal(beforeRes.status, 200);
  const beforeData = await beforeRes.json();
  assert.equal(beforeData.status, 'NOT RUN');
  assert.equal(beforeData.latest, null);

  const drillRes = await fetch(`${baseUrl}/api/superadmin/backups/verify-restore`, {
    method: 'POST',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ backupId: 'bkp_test_01' })
  });
  assert.equal(drillRes.status, 200);
  const drillData = await drillRes.json();
  assert.equal(drillData.ok, true);
  assert.equal(drillData.status, 'VERIFIED');
  assert.equal(drillData.verification.integrityCheck, 'ok');
  assert.equal(drillData.verification.tableCount > 0, true);
  assert.match(drillData.verification.sha256, /^[0-9a-f]{64}$/);
  assert.equal(drillData.verification.sizeBytes > 0, true);

  const afterRes = await fetch(`${baseUrl}/api/superadmin/backups/restore-verification`, { headers: saHdrs });
  const afterData = await afterRes.json();
  assert.equal(afterData.status, 'VERIFIED');
  assert.equal(afterData.history.length, 1);
});

test('Step 6.1 Frontend Static Placeholder Guard: zero hardcoded Salesforce/ERP/Zapier or fake edge numbers', () => {
  const root = process.cwd();
  const whTs = fs.readFileSync(path.join(root, 'frontend/src/app/softcodesolution_platform/webhooks/webhooks.component.ts'), 'utf8');
  const edgeTs = fs.readFileSync(path.join(root, 'frontend/src/app/softcodesolution_platform/global-edge/global-edge.component.ts'), 'utf8');
  const updTs = fs.readFileSync(path.join(root, 'frontend/src/app/softcodesolution_platform/updater/updater.component.ts'), 'utf8');
  const bkpTs = fs.readFileSync(path.join(root, 'frontend/src/app/softcodesolution_platform/backup-manager/backup-manager.component.ts'), 'utf8');

  assert.equal(whTs.includes('Salesforce Enterprise Sync'), false);
  assert.equal(whTs.includes('Zapier Automation Relay'), false);
  assert.equal(whTs.includes('/api/superadmin/webhooks'), true);

  assert.equal(edgeTs.includes('45,231'), false);
  assert.equal(edgeTs.includes('us-east-1'), false);
  assert.equal(edgeTs.includes('/api/superadmin/edge-telemetry'), true);

  assert.equal(updTs.includes('v3.4.1-enterprise'), false);
  assert.equal(updTs.includes('v3.5.0-enterprise'), false);
  assert.equal(updTs.includes('/api/superadmin/releases'), true);

  assert.equal(bkpTs.includes("return 'NOT CONFIGURED';\n  }\n\n  get activeWarningCount"), false);
  assert.equal(bkpTs.includes('/api/superadmin/backups/restore-verification'), true);
  assert.equal(bkpTs.includes('/api/superadmin/backups/verify-restore'), true);
});
