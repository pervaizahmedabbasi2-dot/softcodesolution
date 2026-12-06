import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createApp } from '../../server.js';
import { getCryptoVault } from '../../backend/auth_security/crypto_vault.js';
import { authHeaders, mintSessionToken, superAdminHeaders } from '../helpers/auth_test_helper.js';

let server;
let baseUrl;
let tempDir;
let runtime;

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-sec-lock-'));
  const sqliteDbPath = path.join(tempDir, 'test_sec_lock.db');

  runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    rateLimitMaxPerMin: 2000,
    quiet: true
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
  if (runtime?.close) {
    runtime.close();
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Zero-Trust Auth Lock: unauthenticated requests to protected APIs return 401 SESSION_REQUIRED', async () => {
  const protectedEndpoints = [
    { method: 'GET', path: '/api/auth/me' },
    { method: 'GET', path: '/api/superadmin/clients' },
    { method: 'GET', path: '/api/superadmin/rbac/roles' },
    { method: 'GET', path: '/api/team/members' },
    { method: 'GET', path: '/api/services/catalog' },
    { method: 'GET', path: '/api/database/status' },
    { method: 'POST', path: '/api/license/generate', body: { companyName: 'Test' } },
    { method: 'GET', path: '/api/school/students' },
    { method: 'GET', path: '/api/retail/orders' },
    { method: 'GET', path: '/api/pk-gateways/coaching_academy/gateways' },
    { method: 'GET', path: '/api/support/tickets' },
    { method: 'GET', path: '/api/support/client-tickets' },
    { method: 'GET', path: '/api/client/modules' },
    { method: 'GET', path: '/api/payment/pending-approvals' }
  ];

  for (const ep of protectedEndpoints) {
    const res = await fetch(`${baseUrl}${ep.path}`, {
      method: ep.method,
      headers: ep.body ? { 'Content-Type': 'application/json' } : {},
      body: ep.body ? JSON.stringify(ep.body) : undefined
    });
    assert.equal(res.status, 401, `Expected 401 on unauthenticated ${ep.method} ${ep.path}, got ${res.status}`);
    const body = await res.json();
    assert.equal(body.code, 'SESSION_REQUIRED');
  }
});

test('Legitimate public endpoints remain accessible without a Bearer session', async () => {
  const publicGets = [
    '/api/health',
    '/api/auth/challenge?mode=login',
    '/api/modules',
    '/api/business-types',
    '/api/public/business-types',
    '/api/license/public-key',
    '/api/auth/vault/public-keys',
    '/api/payment-gateways',
    '/api/i18n/packs/summary'
  ];

  for (const p of publicGets) {
    const res = await fetch(`${baseUrl}${p}`);
    assert.equal(res.status, 200, `Expected 200 on public GET ${p}, got ${res.status}`);
  }
});

test('Zero-Trust Auth Lock: non-SuperAdmin client tokens receive 403 SUPERADMIN_REQUIRED on platform governance routes', async () => {
  const clientHdrs = authHeaders(runtime, {
    tenantId: 'tenant-normal-client',
    role: 'client_admin',
    email: 'owner@normalclient.pk'
  });

  const superAdminOnlyRoutes = [
    { method: 'GET', path: '/api/superadmin/clients' },
    { method: 'GET', path: '/api/superadmin/rbac/roles' },
    { method: 'POST', path: '/api/license/generate', body: { companyName: 'Pirate' } },
    { method: 'PUT', path: '/api/support/bot-config', body: { botEnabled: false } },
    { method: 'GET', path: '/api/support/tickets' },
    { method: 'POST', path: '/api/i18n/pack/import', body: { targetLang: 'ur', translations: { Hi: 'Hi' } } },
    { method: 'GET', path: '/api/team/members' },
    { method: 'GET', path: '/api/services/catalog' },
    { method: 'GET', path: '/api/payment/pending-approvals' }
  ];

  for (const ep of superAdminOnlyRoutes) {
    const res = await fetch(`${baseUrl}${ep.path}`, {
      method: ep.method,
      headers: {
        ...clientHdrs,
        ...(ep.body ? { 'Content-Type': 'application/json' } : {})
      },
      body: ep.body ? JSON.stringify(ep.body) : undefined
    });
    assert.equal(res.status, 403, `Expected 403 SUPERADMIN_REQUIRED on ${ep.method} ${ep.path}, got ${res.status}`);
    const body = await res.json();
    assert.equal(body.code, 'SUPERADMIN_REQUIRED');
  }
});

test('Zero-Trust Auth Lock: blocks cross-tenant header/query/body overrides with 403 TENANT_FORBIDDEN', async () => {
  const tokenA = mintSessionToken(runtime, {
    tenantId: 'tenant-alpha-locked',
    role: 'client_admin',
    email: 'alpha@campus.pk'
  });

  // 1. x-tenant-id header override
  const headerSpoof = await fetch(`${baseUrl}/api/retail/orders`, {
    headers: {
      Authorization: `Bearer ${tokenA}`,
      'x-tenant-id': 'tenant-beta-victim'
    }
  });
  assert.equal(headerSpoof.status, 403);
  assert.equal((await headerSpoof.json()).code, 'TENANT_FORBIDDEN');

  // 2. query ?tenantId= override
  const querySpoof = await fetch(`${baseUrl}/api/client/modules?tenantId=tenant-beta-victim`, {
    headers: {
      Authorization: `Bearer ${tokenA}`
    }
  });
  assert.equal(querySpoof.status, 403);
  assert.equal((await querySpoof.json()).code, 'TENANT_FORBIDDEN');

  // 3. JSON body tenantId override
  const bodySpoof = await fetch(`${baseUrl}/api/pk-gateways/coaching_academy/gateways`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenA}`
    },
    body: JSON.stringify({
      tenantId: 'tenant-beta-victim',
      displayName: 'Cross Tenant Bank',
      providerKey: 'custom'
    })
  });
  assert.equal(bodySpoof.status, 403);
  assert.equal((await bodySpoof.json()).code, 'TENANT_FORBIDDEN');

  // 4. School endpoint cross-tenant header override
  const schoolSpoof = await fetch(`${baseUrl}/api/school/students`, {
    headers: {
      Authorization: `Bearer ${tokenA}`,
      'x-tenant-id': 'tenant-beta-victim'
    }
  });
  assert.equal(schoolSpoof.status, 403);
  assert.equal((await schoolSpoof.json()).code, 'TENANT_FORBIDDEN');
});

test('Zero-Trust Auth Lock: blocks role escalation via x-user-role header with 403 ROLE_SPOOFING_FORBIDDEN', async () => {
  const studentToken = mintSessionToken(runtime, {
    tenantId: 'tenant-school-sec',
    role: 'student',
    email: 'student@school.pk'
  });

  const escalateRes = await fetch(`${baseUrl}/api/school/live-classes/policy`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${studentToken}`,
      'x-user-role': 'owner'
    },
    body: JSON.stringify({ campusOperatingMode: 'full_remote' })
  });
  assert.equal(escalateRes.status, 403);
  assert.equal((await escalateRes.json()).code, 'ROLE_SPOOFING_FORBIDDEN');

  const teacherToken = mintSessionToken(runtime, {
    tenantId: 'tenant-school-sec',
    role: 'teacher',
    email: 'teacher@school.pk'
  });

  const teacherEscalate = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${teacherToken}`,
      'x-user-role': 'principal'
    },
    body: JSON.stringify({ fullName: 'Escalated Student', grade: 'Grade 10' })
  });
  assert.equal(teacherEscalate.status, 403);
  assert.equal((await teacherEscalate.json()).code, 'ROLE_SPOOFING_FORBIDDEN');
});

test('Zero-Trust Auth Lock: support client-tickets scopes strictly to authenticated email/tenant and ignores query spoofing', async () => {
  const victimToken = mintSessionToken(runtime, {
    tenantId: 'tenant-victim-support',
    role: 'client_admin',
    email: 'victim@company.pk'
  });
  const attackerToken = mintSessionToken(runtime, {
    tenantId: 'tenant-attacker-support',
    role: 'client_admin',
    email: 'attacker@company.pk'
  });

  // Victim submits authenticated ticket
  const createRes = await fetch(`${baseUrl}/api/support/tickets`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${victimToken}`
    },
    body: JSON.stringify({
      name: 'Victim Owner',
      email: 'victim@company.pk',
      companyName: 'Victim Corp',
      subject: 'billing',
      message: 'Confidential billing invoice request'
    })
  });
  assert.equal(createRes.status, 200);
  const victimTicketNo = (await createRes.json()).ticket.ticketNo;

  // Attacker queries client-tickets passing ?email=victim@company.pk -> must NOT see victim's ticket
  const spoofQueryRes = await fetch(
    `${baseUrl}/api/support/client-tickets?email=${encodeURIComponent('victim@company.pk')}`,
    {
      headers: { Authorization: `Bearer ${attackerToken}` }
    }
  );
  assert.equal(spoofQueryRes.status, 200);
  const attackerTickets = (await spoofQueryRes.json()).tickets || [];
  assert.equal(attackerTickets.some((t) => t.ticketNo === victimTicketNo), false);

  // Victim sees their own ticket
  const victimRes = await fetch(`${baseUrl}/api/support/client-tickets`, {
    headers: { Authorization: `Bearer ${victimToken}` }
  });
  assert.equal(victimRes.status, 200);
  const victimTickets = (await victimRes.json()).tickets || [];
  assert.equal(victimTickets.some((t) => t.ticketNo === victimTicketNo), true);
});

test('RBAC SQLite Persistence & Audit Trail: role save, toggle, matrix save, user assign, and audit logs survive across queries', async () => {
  const adminHdrs = {
    'Content-Type': 'application/json',
    ...superAdminHeaders(runtime)
  };

  // 1. Save custom role
  const saveRoleRes = await fetch(`${baseUrl}/api/superadmin/rbac/roles/save`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({
      id: 'sec_auditor',
      name: 'Security Auditor',
      description: 'Read-only SOC2 & audit inspector',
      status: 'ACTIVE',
      users_count: 1
    })
  });
  assert.equal(saveRoleRes.status, 200);
  const saveRoleJson = await saveRoleRes.json();
  assert.ok(saveRoleJson.roles.some((r) => r.id === 'sec_auditor' && r.status === 'ACTIVE'));

  // 2. Toggle role status to DISABLED
  const toggleRes = await fetch(`${baseUrl}/api/superadmin/rbac/roles/toggle`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({ role_id: 'sec_auditor' })
  });
  assert.equal(toggleRes.status, 200);
  const toggleJson = await toggleRes.json();
  assert.equal(toggleJson.status, 'DISABLED');

  // 3. Persist permissions matrix update
  const permsRes = await fetch(`${baseUrl}/api/superadmin/rbac/permissions/save`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({
      permissions: [
        { module: 'Security & NOC Telemetry', read: true, write: false, delete: false, export: true }
      ]
    })
  });
  assert.equal(permsRes.status, 200);
  const permsJson = await permsRes.json();
  const nocPerm = permsJson.permissions.find((p) => p.module === 'Security & NOC Telemetry');
  assert.equal(nocPerm?.write, false);

  // 4. Assign RBAC user & verify direct SQLite persistence + audit log entries
  const assignRes = await fetch(`${baseUrl}/api/superadmin/rbac/users/assign`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({
      id: 'usr-sec-audit-1',
      name: 'Ayesha Compliance',
      email: 'ayesha.sec@softcodesolution.pk',
      role_id: 'sec_auditor',
      status: 'ACTIVE'
    })
  });
  assert.equal(assignRes.status, 200);
  const assignJson = await assignRes.json();
  assert.ok(assignJson.users.some((u) => u.email === 'ayesha.sec@softcodesolution.pk' && u.role_id === 'sec_auditor'));

  const auditRes = await fetch(`${baseUrl}/api/superadmin/rbac/audit`, {
    headers: superAdminHeaders(runtime)
  });
  assert.equal(auditRes.status, 200);
  const auditJson = await auditRes.json();
  const actions = auditJson.audit.map((a) => a.action);
  assert.ok(actions.includes('ROLE_SAVED'));
  assert.ok(actions.includes('ROLE_STATUS_TOGGLED'));
  assert.ok(actions.includes('PERMISSIONS_MATRIX_UPDATED'));
  assert.ok(actions.includes('USER_ROLE_ASSIGNED'));

  // Verify directly inside SQLite tables
  const sqliteRole = runtime.sqliteDb.prepare('SELECT status FROM platform_roles WHERE id = ?').get('sec_auditor');
  assert.equal(sqliteRole?.status, 'DISABLED');
  const sqliteUser = runtime.sqliteDb.prepare('SELECT role_id FROM platform_rbac_users WHERE email = ?').get('ayesha.sec@softcodesolution.pk');
  assert.equal(sqliteUser?.role_id, 'sec_auditor');
});

test('Zero-Trust Auth Lock: suspended or locked tenant session tokens are immediately rejected', async () => {
  const email = 'suspended-owner@lahore.pk';
  const tenantId = 'tenant-suspended-lock-check';
  const vault = getCryptoVault(runtime.sqliteDb);
  const emailBlind = vault.blindIndex(email, 'email');

  runtime.sqliteDb.prepare(`
    INSERT INTO local_tenants (
      id, idempotency_key, tenant_id, full_name, email, country_code, phone,
      company_name, business_type, business_size, country, city, state, address,
      password_hash, email_blind_idx, status
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'usr-susp-1',
    'idem-susp-1',
    tenantId,
    'Suspended Owner',
    email,
    '+92',
    '03001112233',
    'Locked Corp',
    'retail_pos',
    '1-10',
    'Pakistan',
    'Lahore',
    'Punjab',
    'Gulberg III',
    '$argon2id$v=19$m=16384,t=2,p=1$stub$stub',
    emailBlind,
    'ACTIVE'
  );

  const activeToken = mintSessionToken(runtime, {
    id: 'usr-susp-1',
    tenantId,
    email,
    role: 'client_admin'
  });

  // Active session passes /api/auth/me
  const beforeRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${activeToken}` }
  });
  assert.equal(beforeRes.status, 200);

  // Suspend tenant account -> token immediately fails with 403 ACCOUNT_DISABLED
  runtime.sqliteDb.prepare('UPDATE local_tenants SET status = ? WHERE id = ?').run('SUSPENDED', 'usr-susp-1');

  const afterSuspendMe = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${activeToken}` }
  });
  assert.equal(afterSuspendMe.status, 403);
  assert.equal((await afterSuspendMe.json()).code, 'ACCOUNT_DISABLED');

  const afterSuspendApi = await fetch(`${baseUrl}/api/retail/orders`, {
    headers: { Authorization: `Bearer ${activeToken}` }
  });
  assert.equal(afterSuspendApi.status, 403);

  // Lock due to failed attempts -> 423 ACCOUNT_DISABLED
  runtime.sqliteDb.prepare('UPDATE local_tenants SET status = ? WHERE id = ?').run('LOCKED_FAILED_ATTEMPTS', 'usr-susp-1');
  const lockedRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${activeToken}` }
  });
  assert.equal(lockedRes.status, 423);
  assert.equal((await lockedRes.json()).code, 'ACCOUNT_DISABLED');
});
