import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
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

function insertPendingSchoolTenant(db, tenantId, email) {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO local_tenants
    (id, idempotency_key, tenant_id, full_name, email, country_code, phone, company_name, business_type, business_size, country, city, state, address, password_hash, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '+92', '03001234567', 'Crescent Public School', 'school_college', '50-200', 'Pakistan', 'Lahore', 'Punjab', 'Model Town', 'hash', 'PENDING', ?, ?)
  `).run(tenantId, `idem-${tenantId}`, tenantId, 'School Owner', email, nowIso, nowIso);
}

function readCanonicalIdsFromFrontendUtil() {
  const utilPath = path.join(
    process.cwd(),
    'frontend/src/app/businesses/school_business/utils/school-module-sync.util.ts'
  );
  const src = fs.readFileSync(utilPath, 'utf8');
  const blockMatch = src.match(/export const SCHOOL_CANONICAL_CATALOG_MODULES:[\s\S]*?=\s*\[([\s\S]*?)\];/);
  assert.ok(blockMatch, 'SCHOOL_CANONICAL_CATALOG_MODULES must exist in school-module-sync.util.ts');
  const ids = [...blockMatch[1].matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
  return ids;
}

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-school-sync-'));
  sqliteDbPath = path.join(tempDir, 'test_school_sync.db');

  runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    disableRateLimit: true,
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

test('School catalog has exactly 28 canonical modules matching frontend sync utility across Storefront & SuperAdmin', async () => {
  const adminHdrs = superAdminHeaders(runtime.sqliteDb);

  const modsRes = await fetch(`${baseUrl}/api/superadmin/modules?business_type=school_college`, {
    headers: adminHdrs
  });
  assert.equal(modsRes.status, 200);
  const modsJson = await modsRes.json();
  assert.equal(modsJson.ok, true);

  const schoolMods = (modsJson.catalog?.modules || []).filter(
    (m) => String(m.category || '').toLowerCase() === 'school'
  );
  assert.equal(schoolMods.length, 28, 'Catalog must seed exactly 28 canonical school modules');

  const pubRes = await fetch(`${baseUrl}/api/public/business-plan-matrix?business_type=school_college`);
  assert.equal(pubRes.status, 200);
  const pubJson = await pubRes.json();
  assert.equal(pubJson.ok, true);
  assert.equal(pubJson.total_modules, 28, 'Storefront must expose 28 school modules');

  const backendIds = new Set(schoolMods.map((m) => m.id));
  const frontendIds = readCanonicalIdsFromFrontendUtil();
  assert.equal(frontendIds.length, 28, 'Frontend canonical utility must list 28 school modules');
  for (const id of frontendIds) {
    assert.ok(backendIds.has(id), `Frontend canonical module "${id}" missing from backend school catalog`);
  }

  const starter = pubJson.plans.find((p) => p.id === 'starter');
  const pro = pubJson.plans.find((p) => p.id === 'pro');
  const enterprise = pubJson.plans.find((p) => p.id === 'enterprise');
  assert.equal(starter.module_ids.length, 9);
  assert.equal(pro.module_ids.length, 19);
  assert.equal(enterprise.module_ids.length, 28);
});

test('Renaming a module to "AI Camera" syncs 1:1 across SuperAdmin, Storefront, SaaS Control, and School Portal & persists on restart', async () => {
  const adminHdrs = superAdminHeaders(runtime.sqliteDb, { 'Content-Type': 'application/json' });
  const tenantId = 'tenant-school-sync-01';
  insertPendingSchoolTenant(runtime.sqliteDb, tenantId, 'principal-sync@school.test');

  // Rename school_biometric_face_ai -> "AI Camera"
  const updRes = await fetch(`${baseUrl}/api/superadmin/modules/update`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({
      id: 'school_biometric_face_ai',
      name: 'AI Camera',
      price_monthly: 1500
    })
  });
  assert.equal(updRes.status, 200);
  const updJson = await updRes.json();
  assert.equal(updJson.module?.name, 'AI Camera');

  // Check Storefront public matrix immediately reflects "AI Camera"
  const pubRes = await fetch(`${baseUrl}/api/public/business-plan-matrix?business_type=school_college`);
  const pubJson = await pubRes.json();
  const pubBio = pubJson.modules.find((m) => m.id === 'school_biometric_face_ai');
  assert.equal(pubBio?.name, 'AI Camera');
  const proBio = pubJson.plans.find((p) => p.id === 'pro')?.modules?.find((m) => m.id === 'school_biometric_face_ai');
  assert.equal(proBio?.name, 'AI Camera');

  // Check SaaS Control tenant-modules & School Portal client/modules immediately reflect "AI Camera"
  const tmRes = await fetch(
    `${baseUrl}/api/superadmin/tenant-modules?tenant_id=${encodeURIComponent(tenantId)}&business_type=school_college`,
    { headers: adminHdrs }
  );
  const tmJson = await tmRes.json();
  assert.equal(tmJson.modules.find((m) => m.id === 'school_biometric_face_ai')?.name, 'AI Camera');

  const ownerHdrs = authHeaders(runtime.sqliteDb, { tenantId, role: 'owner' });
  const clientRes = await fetch(`${baseUrl}/api/client/modules?tenant_id=${encodeURIComponent(tenantId)}`, {
    headers: ownerHdrs
  });
  const clientJson = await clientRes.json();
  assert.equal(clientJson.modules.find((m) => m.id === 'school_biometric_face_ai')?.name, 'AI Camera');

  // Re-initialize app against the same SQLite DB and verify "AI Camera" is preserved (not overwritten by seed)
  await new Promise((resolve) => server.close(resolve));
  runtime.close();

  runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    disableRateLimit: true,
    quiet: true
  });
  await new Promise((resolve) => {
    server = runtime.app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  const pubAfterRestart = await (await fetch(`${baseUrl}/api/public/business-plan-matrix?business_type=school_college`)).json();
  assert.equal(pubAfterRestart.modules.find((m) => m.id === 'school_biometric_face_ai')?.name, 'AI Camera');
});

test('Adding 29th custom school module, assigning to plan & changing price syncs Storefront, Checkout, and School Portal entitlements', async () => {
  const adminHdrs = superAdminHeaders(runtime.sqliteDb, { 'Content-Type': 'application/json' });
  const tenantId = 'tenant-school-plan-sync';
  insertPendingSchoolTenant(runtime.sqliteDb, tenantId, 'owner-plan@school.test');

  // 1) Create 29th school module
  const createRes = await fetch(`${baseUrl}/api/superadmin/modules/create`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({
      id: 'school_ai_camera_extra',
      name: 'Smart Bus GPS Tracker',
      category: 'school',
      price_monthly: 900,
      price_yearly: 8640,
      route: 'school-hub:smart_gps',
      icon: 'MapPin',
      sort_order: 29
    })
  });
  assert.equal(createRes.status, 200);
  const createJson = await createRes.json();
  assert.equal(createJson.ok, true);

  // 2) Assign the new module + AI Camera into Starter plan and adjust Starter pricing
  const pubBefore = await (await fetch(`${baseUrl}/api/public/business-plan-matrix?business_type=school_college`)).json();
  assert.equal(pubBefore.total_modules, 29, 'Storefront count must increase to 29 when a school module is added');
  const starterBefore = pubBefore.plans.find((p) => p.id === 'starter');
  const updatedStarterModules = [...new Set([...starterBefore.module_ids, 'school_biometric_face_ai', 'school_ai_camera_extra'])];

  const savePlanRes = await fetch(`${baseUrl}/api/superadmin/business-plan-matrix/save`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({
      business_type: 'school_college',
      plan_id: 'starter',
      name: 'Starter Plan',
      monthly_price: 5500,
      yearly_price: 52800,
      status: 'active',
      module_ids: updatedStarterModules
    })
  });
  assert.equal(savePlanRes.status, 200);

  // 3) Storefront reflects new count (29), new price (5500), and new Starter module membership
  const pubAfter = await (await fetch(`${baseUrl}/api/public/business-plan-matrix?business_type=school_college`)).json();
  const starterAfter = pubAfter.plans.find((p) => p.id === 'starter');
  assert.equal(starterAfter.monthly_price, 5500);
  assert.equal(starterAfter.yearly_price, 52800);
  assert.ok(starterAfter.module_ids.includes('school_ai_camera_extra'));
  assert.ok(starterAfter.module_ids.includes('school_biometric_face_ai'));

  // 4) Checkout bills the updated Starter plan price (5500) and records planId
  const coRes = await fetch(`${baseUrl}/api/public/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Ayesha Siddiqui',
      customerEmail: 'owner-plan@school.test',
      businessType: 'school_college',
      softwareTitle: 'School / College Management',
      planId: 'starter',
      billingCycle: 'monthly',
      gatewayId: 'bank_transfer',
      slipReference: 'MEZN-SCH-5500',
      tenantId
    })
  });
  assert.equal(coRes.status, 200);
  const coJson = await coRes.json();
  assert.equal(coJson.transaction?.amountNumeric, 5500);
  assert.equal(coJson.transaction?.planId, 'starter');

  // 5) SuperAdmin approval settles subscription and provisions exact Starter modules into /api/client/modules
  const approveRes = await fetch(`${baseUrl}/api/payment/approve`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({ transactionId: coJson.transaction.id })
  });
  assert.equal(approveRes.status, 200);

  const ownerHdrs = authHeaders(runtime.sqliteDb, { tenantId, role: 'owner' });
  const clientModsRes = await fetch(`${baseUrl}/api/client/modules?tenant_id=${encodeURIComponent(tenantId)}`, {
    headers: ownerHdrs
  });
  assert.equal(clientModsRes.status, 200);
  const clientModsJson = await clientModsRes.json();
  assert.equal(clientModsJson.subscription?.plan_id, 'starter');
  assert.equal(clientModsJson.subscription?.amount, 5500);

  const byId = new Map(clientModsJson.modules.map((m) => [m.id, m]));
  assert.equal(byId.get('school_ai_camera_extra')?.enabled, true);
  assert.equal(byId.get('school_biometric_face_ai')?.enabled, true);
  assert.equal(byId.get('school_biometric_face_ai')?.name, 'AI Camera');
  assert.equal(byId.get('school_hostel')?.enabled, false, 'Enterprise-only module must remain locked on Starter plan');

  // 6) Globally disabling a module disables it in both configured and unconfigured School Portals
  const disableRes = await fetch(`${baseUrl}/api/superadmin/modules/update`, {
    method: 'POST',
    headers: adminHdrs,
    body: JSON.stringify({ id: 'school_ai_camera_extra', enabled: false })
  });
  assert.equal(disableRes.status, 200);

  const configuredAfterDisable = await (
    await fetch(`${baseUrl}/api/client/modules?tenant_id=${encodeURIComponent(tenantId)}`, { headers: ownerHdrs })
  ).json();
  assert.equal(
    configuredAfterDisable.modules.find((m) => m.id === 'school_ai_camera_extra')?.enabled,
    false,
    'Globally disabled module must turn off for active tenant'
  );

  const unconfiguredTenantHdrs = authHeaders(runtime.sqliteDb, { tenantId: 'tenant-unconfigured-school', role: 'owner' });
  const unconfiguredAfterDisable = await (
    await fetch(`${baseUrl}/api/client/modules?tenant_id=tenant-unconfigured-school`, { headers: unconfiguredTenantHdrs })
  ).json();
  assert.equal(
    unconfiguredAfterDisable.modules.find((m) => m.id === 'school_ai_camera_extra')?.enabled,
    false,
    'Globally disabled module must also remain disabled on unconfigured school portals'
  );
});
