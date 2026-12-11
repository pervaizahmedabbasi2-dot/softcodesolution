import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import argon2 from 'argon2';
import { createApp } from '../../server.js';
import { superAdminHeaders } from '../helpers/auth_test_helper.js';

let server;
let baseUrl;
let tempDir;
let runtime;

let expiredServer;
let expiredBaseUrl;
let expiredRuntime;

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-track-h-'));

  runtime = createApp({
    sqliteDbPath: path.join(tempDir, 'track_h.db'),
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    disableRateLimit: true,
    maxDemoStartsPerWindow: 2,
    demoCooldownMs: 1200,
    quiet: true
  });

  await new Promise((resolve) => {
    server = runtime.app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  expiredRuntime = createApp({
    sqliteDbPath: path.join(tempDir, 'track_h_expiry.db'),
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    disableRateLimit: true,
    disableDemoRateLimit: true,
    demoTtlMs: 40,
    quiet: true
  });

  await new Promise((resolve) => {
    expiredServer = expiredRuntime.app.listen(0, '127.0.0.1', () => {
      const addr = expiredServer.address();
      expiredBaseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (expiredServer) await new Promise((resolve) => expiredServer.close(resolve));
  if (runtime?.close) runtime.close();
  if (expiredRuntime?.close) expiredRuntime.close();
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Track H1: Ephemeral Live Demo enforces Live Now suite, rate limit, 1h signed token, zero SQLite persistence & hard action blocks', async () => {
  // 1. Coming Soon suite must be rejected cleanly
  const comingSoonRes = await fetch(`${baseUrl}/api/public/demo/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ suite: 'retail_store' })
  });
  assert.equal(comingSoonRes.status, 400);
  const csBody = await comingSoonRes.json();
  assert.equal(csBody.code, 'DEMO_SUITE_UNAVAILABLE');

  // 2. Start School ERP demo sandbox (Starter + Owner default)
  const startRes = await fetch(`${baseUrl}/api/public/demo/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ suite: 'school_college' })
  });
  assert.equal(startRes.status, 200);
  const startBody = await startRes.json();
  assert.equal(startBody.ok, true);
  assert.equal(startBody.sandbox, true);
  assert.equal(startBody.planId, 'starter');
  assert.equal(startBody.role, 'owner');
  assert.ok(startBody.token.startsWith('scs_demo_v1.'));
  assert.ok(startBody.ttlSec >= 3590);

  const demoToken = startBody.token;

  // 3. Reusing valid demo token on reload does not consume restart quota
  const reuseRes = await fetch(`${baseUrl}/api/public/demo/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SCS-Demo-Token': demoToken },
    body: JSON.stringify({ suite: 'school_college' })
  });
  assert.equal(reuseRes.status, 200);
  const reuseBody = await reuseRes.json();
  assert.equal(reuseBody.reused, true);
  assert.equal(reuseBody.token, demoToken);

  // 4. Switch plan & role dynamically inside demo session
  const patchRes = await fetch(`${baseUrl}/api/public/demo/session`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'X-SCS-Demo-Token': demoToken },
    body: JSON.stringify({ planId: 'pro', role: 'principal' })
  });
  assert.equal(patchRes.status, 200);
  const patchBody = await patchRes.json();
  assert.equal(patchBody.planId, 'pro');
  assert.equal(patchBody.role, 'principal');

  // 5. Perform school sandbox mutations & verify SQLite receives ZERO demo writes
  const beforeRows = runtime.sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_students').get().cnt;

  const createStu = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SCS-Demo-Token': demoToken },
    body: JSON.stringify({ name: 'Sandbox Ephemeral Student', grade: 'Grade 10', section: 'A' })
  });
  assert.equal(createStu.status, 200);
  const stuData = await createStu.json();
  assert.equal(stuData.sandbox, true);
  assert.equal(stuData.ephemeral, true);

  const listStu = await fetch(`${baseUrl}/api/school/students`, {
    headers: { 'X-SCS-Demo-Token': demoToken }
  });
  assert.equal(listStu.status, 200);
  const listData = await listStu.json();
  assert.ok(listData.students.some((s) => s.name === 'Sandbox Ephemeral Student'));

  const afterRows = runtime.sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_students').get().cnt;
  assert.equal(afterRows, beforeRows, 'Demo mutations must NEVER write to SQLite');

  // 5b. Real School ERP endpoints return exact production JSON keys inside ephemeral sandbox
  const schoolParityChecks = [
    ['/api/school/workspace', (d) => Boolean(d.workspace?.schoolName)],
    ['/api/school/staff', (d) => Array.isArray(d.staff) && d.staff.length >= 6],
    ['/api/school/principals', (d) => Array.isArray(d.principals) && d.principals.length >= 2],
    ['/api/school/branches', (d) => Array.isArray(d.branches) && d.branches.length === 3],
    ['/api/school/wings', (d) => Array.isArray(d.wings) && d.wings.length === 12],
    ['/api/school/attendance/policy', (d) => Boolean(d.policy?.roleAccess?.principal)],
    ['/api/school/qr-scanner/access', (d) => Boolean(d.policy?.roles)],
    ['/api/school/academic-docs/policy', (d) => Boolean(d.policy?.marksheetConfig && d.effective)],
    ['/api/school/finance/monitoring', (d) => Boolean(d.summary?.cashFlow && d.summary?.pendingDues)],
    ['/api/school/compliance-profile', (d) => Boolean(d.profile?.ssoProviders)],
    ['/api/school/payment-gateways', (d) => Array.isArray(d.gateways) && d.gateways.length > 0 && Boolean(d.settings)]
  ];
  for (const [schoolPath, validator] of schoolParityChecks) {
    const r = await fetch(`${baseUrl}${schoolPath}`, {
      headers: { 'X-SCS-Demo-Token': demoToken }
    });
    assert.equal(r.status, 200, `Expected 200 for School endpoint ${schoolPath}`);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.sandbox, true);
    assert.ok(validator(j), `Expected canonical response shape for ${schoolPath}`);
  }

  // 6. Hard-block ALL non-school endpoints (GET & write) plus external gateway/dispatch/upload mutations
  const blockedCalls = [
    ['GET', '/api/superadmin/clients', null, 'application/json'],
    ['GET', '/api/clinic/patients', null, 'application/json'],
    ['GET', '/api/properties', null, 'application/json'],
    ['GET', '/api/clients', null, 'application/json'],
    ['POST', '/api/public/checkout', JSON.stringify({ softwareTitle: 'School', gatewayId: 'stripe' }), 'application/json'],
    ['POST', '/api/school/payment-gateways/init', JSON.stringify({ amount: 500 }), 'application/json'],
    ['POST', '/api/school/reminders/dispatch', JSON.stringify({ message: 'test' }), 'application/json'],
    ['POST', '/api/support/tickets', JSON.stringify({ email: 'a@b.com', message: 'hello world!' }), 'application/json'],
    ['POST', '/api/school/live-classes/recordings/upload', 'binary-data', 'multipart/form-data; boundary=---demo']
  ];
  for (const [method, urlPath, body, ct] of blockedCalls) {
    const blockedRes = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: { 'X-SCS-Demo-Token': demoToken, 'Content-Type': ct },
      body: body || undefined
    });
    assert.equal(blockedRes.status, 403, `Expected 403 for blocked demo call ${method} ${urlPath}`);
    const bJson = await blockedRes.json();
    assert.equal(bJson.code, 'DEMO_ACTION_BLOCKED');
  }

  // 7. Cooldown / anti-abuse rate limit on rapid forced restarts
  const spam1 = await fetch(`${baseUrl}/api/public/demo/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ suite: 'school_college', forceNew: true })
  });
  assert.equal(spam1.status, 429);
  const spamBody = await spam1.json();
  assert.equal(spamBody.code, 'DEMO_RATE_LIMITED');

  // 8. Ending demo destroys ephemeral state cleanly & updates activeCount
  const endRes = await fetch(`${baseUrl}/api/public/demo/end`, {
    method: 'POST',
    headers: { 'X-SCS-Demo-Token': demoToken }
  });
  assert.equal(endRes.status, 200);
  const endBody = await endRes.json();
  assert.equal(endBody.activeCount, 0);
});

test('Track H1b: Concurrent visitors on shared IP receive distinct isolated Demo IDs with zero state mixing & auto-zero on expiry', async () => {
  const sharedIpHeaders = { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' };

  const [v1Res, v2Res] = await Promise.all([
    fetch(`${baseUrl}/api/public/demo/start`, {
      method: 'POST',
      headers: sharedIpHeaders,
      body: JSON.stringify({ suite: 'school_college', planId: 'starter', role: 'owner' })
    }),
    fetch(`${baseUrl}/api/public/demo/start`, {
      method: 'POST',
      headers: sharedIpHeaders,
      body: JSON.stringify({ suite: 'school_college', planId: 'pro', role: 'principal' })
    })
  ]);

  assert.equal(v1Res.status, 200);
  assert.equal(v2Res.status, 200);
  const v1 = await v1Res.json();
  const v2 = await v2Res.json();

  assert.ok(v1.demoId && v1.demoId === v1.sid);
  assert.ok(v2.demoId && v2.demoId === v2.sid);
  assert.notEqual(v1.demoId, v2.demoId, 'Concurrent visitors on the same IP must receive distinct Demo IDs');
  assert.notEqual(v1.token, v2.token);
  assert.equal(v1.planId, 'starter');
  assert.equal(v2.planId, 'pro');

  // Mutate Visitor 1 student list and verify Visitor 2 stays isolated
  const mutV1 = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SCS-Demo-Token': v1.token },
    body: JSON.stringify({ name: 'Visitor One Exclusive Student', grade: 'Grade 7' })
  });
  assert.equal(mutV1.status, 200);

  const listV2 = await fetch(`${baseUrl}/api/school/students`, {
    headers: { 'X-SCS-Demo-Token': v2.token }
  });
  assert.equal(listV2.status, 200);
  const listV2Data = await listV2.json();
  assert.equal(
    listV2Data.students.some((s) => s.name === 'Visitor One Exclusive Student'),
    false,
    'Visitor 2 sandbox must not leak mutations from Visitor 1'
  );

  // Ending both sessions returns active count cleanly to 0
  await fetch(`${baseUrl}/api/public/demo/end`, { method: 'POST', headers: { 'X-SCS-Demo-Token': v1.token } });
  await fetch(`${baseUrl}/api/public/demo/end`, { method: 'POST', headers: { 'X-SCS-Demo-Token': v2.token } });
  const statusRes = await fetch(`${baseUrl}/api/public/demo/status`);
  assert.equal(statusRes.status, 200);
  const statusBody = await statusRes.json();
  assert.equal(statusBody.activeCount, 0);
});

test('Track H1c: Logged-in real tenant & SuperAdmin headers alongside Demo token never leak real school/tenant data or mutate real DB', async () => {
  const realTenantId = 'tenant-real-leak-check-01';
  const realEmail = 'real-owner-leakcheck@example.com';
  const realPassword = 'RealOwnerPassword!2026';
  const nowIso = new Date().toISOString();
  const pwHash = await argon2.hash(realPassword, {
    type: argon2.argon2id,
    memoryCost: 16384,
    timeCost: 2,
    parallelism: 1,
    hashLength: 32
  });

  runtime.sqliteDb.prepare(`
    INSERT INTO local_tenants
    (id, idempotency_key, tenant_id, full_name, email, country_code, phone, company_name, business_type, business_size, country, city, state, address, password_hash, status, created_at, updated_at)
    VALUES (?, ?, ?, 'Real School Owner', ?, '+92', '03009998877', 'Real Confidential Academy', 'school_college', '200+', 'Pakistan', 'Karachi', 'Sindh', 'Clifton', ?, 'ACTIVE', ?, ?)
  `).run(realTenantId, `idem-${realTenantId}`, realTenantId, realEmail, pwHash, nowIso, nowIso);

  runtime.sqliteDb.prepare(`
    INSERT INTO local_school_students (id, tenant_id, roll_no, full_name, grade, section, updated_at)
    VALUES ('STU-REAL-999', ?, '999', 'Real Private Tenant Student', 'Grade 12', 'A', ?)
  `).run(realTenantId, nowIso);

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: realEmail, password: realPassword })
  });
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  const realAuthToken = loginBody.token;
  assert.ok(realAuthToken);

  const demoIpHeaders = { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.88' };
  const startDemoRes = await fetch(`${baseUrl}/api/public/demo/start`, {
    method: 'POST',
    headers: demoIpHeaders,
    body: JSON.stringify({ suite: 'school_college', planId: 'enterprise', role: 'owner' })
  });
  assert.equal(startDemoRes.status, 200);
  const { token: demoToken } = await startDemoRes.json();

  // Send BOTH the real tenant auth session AND the demo token (simulating logged-in user opening Live Demo)
  const mixedUserDemoHeaders = {
    Authorization: `Bearer ${realAuthToken}`,
    Cookie: `scs_session=${realAuthToken}`,
    'x-tenant-id': realTenantId,
    'X-SCS-Demo-Token': demoToken,
    'Content-Type': 'application/json'
  };

  const wsRes = await fetch(`${baseUrl}/api/school/workspace`, { headers: mixedUserDemoHeaders });
  assert.equal(wsRes.status, 200);
  const wsData = await wsRes.json();
  assert.equal(wsData.sandbox, true);
  assert.equal(wsData.workspace.schoolName, 'Al-Huda International Academy');
  assert.notEqual(wsData.workspace.schoolName, 'Real Confidential Academy');

  const stuRes = await fetch(`${baseUrl}/api/school/students`, { headers: mixedUserDemoHeaders });
  assert.equal(stuRes.status, 200);
  const stuData = await stuRes.json();
  assert.equal(stuData.sandbox, true);
  assert.equal(
    stuData.students.some((s) => s.name === 'Real Private Tenant Student'),
    false,
    'Real logged-in tenant student MUST NEVER appear in Demo mode'
  );

  // Even SuperAdmin headers combined with Demo token must remain strictly isolated to Demo sandbox
  const mixedSaDemoHeaders = superAdminHeaders(runtime.sqliteDb, {
    'X-SCS-Demo-Token': demoToken,
    'Content-Type': 'application/json'
  });
  const blockedSaRes = await fetch(`${baseUrl}/api/superadmin/clients`, { headers: mixedSaDemoHeaders });
  assert.equal(blockedSaRes.status, 403);
  assert.equal((await blockedSaRes.json()).code, 'DEMO_ACTION_BLOCKED');

  const blockedWaRes = await fetch(`${baseUrl}/api/notifications/dispatch-whatsapp-reminders`, {
    method: 'POST',
    headers: mixedUserDemoHeaders,
    body: JSON.stringify({ reminders: [{ id: 'STU-REAL-999' }] })
  });
  assert.equal(blockedWaRes.status, 403);
  assert.equal((await blockedWaRes.json()).code, 'DEMO_ACTION_BLOCKED');

  // Verify real tenant DB still intact and untouched
  const realCount = runtime.sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_students WHERE tenant_id = ?').get(realTenantId).cnt;
  assert.equal(realCount, 1);

  await fetch(`${baseUrl}/api/public/demo/end`, { method: 'POST', headers: { 'X-SCS-Demo-Token': demoToken } });
});

test('Track H1: Expired demo session rejects mutations with 410 DEMO_SESSION_EXPIRED and naturally drops active count to 0', async () => {
  const startRes = await fetch(`${expiredBaseUrl}/api/public/demo/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ suite: 'school_college' })
  });
  assert.equal(startRes.status, 200);
  const { token } = await startRes.json();

  await new Promise((r) => setTimeout(r, 80));

  const expiredRes = await fetch(`${expiredBaseUrl}/api/school/students`, {
    headers: { 'X-SCS-Demo-Token': token }
  });
  assert.equal(expiredRes.status, 410);
  const body = await expiredRes.json();
  assert.equal(body.code, 'DEMO_SESSION_EXPIRED');
  assert.equal(body.expired, true);
  assert.equal(body.redirectTo, '/#store');

  const statusRes = await fetch(`${expiredBaseUrl}/api/public/demo/status`);
  assert.equal(statusRes.status, 200);
  const statusBody = await statusRes.json();
  assert.equal(statusBody.activeCount, 0);
});

test('Track H2: Pending tenant can log in, is locked with 402 SUBSCRIPTION_ACTIVATION_REQUIRED until paid/approved, and unlocks chosen Pro plan', async () => {
  const email = 'pending-campus@example.com';
  const password = 'CampusPassword!2026';
  const tenantId = 'tenant-pending-campus-01';
  const nowIso = new Date().toISOString();
  const pwHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 16384,
    timeCost: 2,
    parallelism: 1,
    hashLength: 32
  });

  runtime.sqliteDb.prepare(`
    INSERT INTO local_tenants
    (id, idempotency_key, tenant_id, full_name, email, country_code, phone, company_name, business_type, business_size, country, city, state, address, password_hash, status, created_at, updated_at)
    VALUES (?, ?, ?, 'Pending Principal', ?, '+92', '03001239999', 'Al-Fajr Academy', 'school_college', '50-200', 'Pakistan', 'Lahore', 'Punjab', 'Johar Town', ?, 'PENDING', ?, ?)
  `).run(tenantId, `idem-${tenantId}`, tenantId, email, pwHash, nowIso, nowIso);

  // 1. Pending tenant can log in
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  assert.equal(loginBody.ok, true);
  assert.ok(loginBody.token);
  assert.equal(loginBody.user.requiresActivation, true);
  assert.equal(loginBody.user.hasActiveSubscription, false);
  assert.equal(loginBody.user.status, 'PENDING');

  const authHdrs = {
    Authorization: `Bearer ${loginBody.token}`,
    'Content-Type': 'application/json'
  };

  // 2. /api/auth/me reflects unpaid activation state
  const mePendingRes = await fetch(`${baseUrl}/api/auth/me`, { headers: authHdrs });
  assert.equal(mePendingRes.status, 200);
  const mePending = await mePendingRes.json();
  assert.equal(mePending.user.requiresActivation, true);
  assert.equal(mePending.user.hasActiveSubscription, false);

  // 3. ERP hubs return 402 SUBSCRIPTION_ACTIVATION_REQUIRED for unpaid tenant
  const lockedSchool = await fetch(`${baseUrl}/api/school/students`, { headers: authHdrs });
  assert.equal(lockedSchool.status, 402);
  assert.equal((await lockedSchool.json()).code, 'SUBSCRIPTION_ACTIVATION_REQUIRED');

  const lockedRetail = await fetch(`${baseUrl}/api/retail/orders`, { headers: authHdrs });
  assert.equal(lockedRetail.status, 402);
  assert.equal((await lockedRetail.json()).code, 'SUBSCRIPTION_ACTIVATION_REQUIRED');

  // 4. Bank transfer checkout puts tenant into PAYMENT_VERIFICATION_PENDING (still 402 locked)
  const bankCheckout = await fetch(`${baseUrl}/api/public/checkout`, {
    method: 'POST',
    headers: authHdrs,
    body: JSON.stringify({
      customerName: 'Pending Principal',
      customerEmail: email,
      customerPhone: '03001239999',
      softwareTitle: 'School / College Management',
      businessType: 'school_college',
      planId: 'pro',
      billingCycle: 'yearly',
      gatewayId: 'bank_transfer',
      paymentMethod: 'Meezan Bank IBAN Transfer',
      amount: 'RS 91,200',
      slipReference: 'MZN-TRX-998811',
      tenantId
    })
  });
  assert.equal(bankCheckout.status, 200);
  const bankBody = await bankCheckout.json();
  assert.equal(bankBody.transaction.status, 'PENDING_APPROVAL');

  const meWaiting = await (await fetch(`${baseUrl}/api/auth/me`, { headers: authHdrs })).json();
  assert.equal(meWaiting.user.status, 'PAYMENT_VERIFICATION_PENDING');
  assert.equal(meWaiting.user.pendingPaymentApproval, true);
  assert.equal(meWaiting.user.requiresActivation, true);
  assert.equal(meWaiting.user.planId, 'pro');
  assert.equal(meWaiting.user.billingCycle, 'yearly');

  const stillLocked = await fetch(`${baseUrl}/api/school/students`, { headers: authHdrs });
  assert.equal(stillLocked.status, 402);

  // 5. SuperAdmin approves pending bank payment -> activates chosen Pro plan (19 modules) & unlocks ERP
  const saHdrs = superAdminHeaders(runtime.sqliteDb, { 'Content-Type': 'application/json' });
  const approveRes = await fetch(`${baseUrl}/api/payment/approve`, {
    method: 'POST',
    headers: saHdrs,
    body: JSON.stringify({ transactionId: bankBody.transaction.id })
  });
  assert.equal(approveRes.status, 200);

  const meActive = await (await fetch(`${baseUrl}/api/auth/me`, { headers: authHdrs })).json();
  assert.equal(meActive.user.status, 'ACTIVE');
  assert.equal(meActive.user.hasActiveSubscription, true);
  assert.equal(meActive.user.requiresActivation, false);
  assert.equal(meActive.user.planId, 'pro');

  const unlockedSchool = await fetch(`${baseUrl}/api/school/students`, { headers: authHdrs });
  assert.equal(unlockedSchool.status, 200);

  const modsRes = await fetch(`${baseUrl}/api/client/modules`, { headers: authHdrs });
  assert.equal(modsRes.status, 200);
  const modsData = await modsRes.json();
  const enabledCount = modsData.modules.filter((m) => m.enabled).length;
  assert.equal(enabledCount, 19);
});
