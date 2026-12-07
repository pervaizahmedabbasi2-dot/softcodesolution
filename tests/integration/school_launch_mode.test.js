import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../server.js';
import { authHeaders, superAdminHeaders } from '../helpers/auth_test_helper.js';
import { DEFAULT_BUSINESS_TYPES } from '../../backend/softcodesolution_platform/catalog.routes.js';

let server;
let baseUrl;
let tempDir;
let sqliteDbPath;
let runtime;

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-steps1-'));
  sqliteDbPath = path.join(tempDir, 'test_steps1_launch.db');
  runtime = createApp({ sqliteDbPath, quiet: true });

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

test('Step S1 Default State: public catalog exposes ONLY School ERP while preserving all 35 verticals', async () => {
  const res = await fetch(`${baseUrl}/api/public/business-types`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.school_only_mode, true);
  assert.equal(data.business_types.length, 1);
  assert.equal(data.business_types[0].id, 'school_college');
  assert.equal(data.business_types[0].launch_status, 'live');
  assert.equal(data.total_catalog_count, DEFAULT_BUSINESS_TYPES.length);
  assert.equal(data.coming_soon_count, DEFAULT_BUSINESS_TYPES.length - 1);

  // includeComingSoon=true returns live + coming_soon (all 35 initially)
  const soonRes = await fetch(`${baseUrl}/api/business-types?includeComingSoon=true`);
  assert.equal(soonRes.status, 200);
  const soonData = await soonRes.json();
  assert.equal(soonData.business_types.length, DEFAULT_BUSINESS_TYPES.length);
});

test('Step S1 Auth Gate: non-SuperAdmin & unauthenticated users cannot view admin catalog or toggle launch status', async () => {
  const tenantHdrs = authHeaders(runtime.sqliteDb, { role: 'owner', tenantId: 'tenant-school-demo' });

  const checks = [
    ['GET', '/api/superadmin/business-types', undefined],
    ['PUT', '/api/superadmin/business-types/retail_store/launch-status', JSON.stringify({ launch_status: 'live' })],
    ['POST', '/api/superadmin/business-types/preset', JSON.stringify({ mode: 'enable_all' })]
  ];

  for (const [method, route, body] of checks) {
    const unauth = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body
    });
    assert.equal(unauth.status, 401, `Expected 401 for unauth ${method} ${route}`);

    const nonSa = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { ...tenantHdrs, 'Content-Type': 'application/json' },
      body
    });
    assert.equal(nonSa.status, 403, `Expected 403 for non-SuperAdmin ${method} ${route}`);
  }
});

test('Step S1 SuperAdmin 1-Click Toggle & Preset Switch (Zero Deletion + Validation)', async () => {
  const saHdrs = superAdminHeaders(runtime.sqliteDb);

  // SuperAdmin sees all 35 preserved verticals
  const adminRes = await fetch(`${baseUrl}/api/superadmin/business-types`, { headers: saHdrs });
  assert.equal(adminRes.status, 200);
  const adminData = await adminRes.json();
  assert.equal(adminData.business_types.length, DEFAULT_BUSINESS_TYPES.length);
  assert.equal(adminData.summary.school_only_mode, true);

  // Reject invalid status
  const badRes = await fetch(`${baseUrl}/api/superadmin/business-types/retail_store/launch-status`, {
    method: 'PUT',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ launch_status: 'deleted' })
  });
  assert.equal(badRes.status, 400);

  // Enable retail_store -> public catalog now returns 2 live verticals
  const liveRes = await fetch(`${baseUrl}/api/superadmin/business-types/retail_store/launch-status`, {
    method: 'PUT',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ launch_status: 'live' })
  });
  assert.equal(liveRes.status, 200);
  const liveData = await liveRes.json();
  assert.equal(liveData.summary.live, 2);
  assert.equal(liveData.summary.school_only_mode, false);

  // Hide clinic_healthcare -> excluded even when ?includeComingSoon=true
  const hideRes = await fetch(`${baseUrl}/api/superadmin/business-types/clinic_healthcare/launch-status`, {
    method: 'PUT',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ launch_status: 'hidden' })
  });
  assert.equal(hideRes.status, 200);

  const pubSoon = await (await fetch(`${baseUrl}/api/public/business-types?includeComingSoon=true`)).json();
  assert.equal(pubSoon.business_types.some((b) => b.id === 'clinic_healthcare'), false);
  assert.equal(pubSoon.total_catalog_count, DEFAULT_BUSINESS_TYPES.length);

  // Preset: enable_all -> all 35 live
  const allRes = await fetch(`${baseUrl}/api/superadmin/business-types/preset`, {
    method: 'POST',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'enable_all' })
  });
  assert.equal(allRes.status, 200);
  const allData = await allRes.json();
  assert.equal(allData.summary.live, DEFAULT_BUSINESS_TYPES.length);
  assert.equal(allData.summary.total, DEFAULT_BUSINESS_TYPES.length);

  // Preset: school_only -> back to 1 live (school_college), 34 coming_soon, 0 deleted
  const backRes = await fetch(`${baseUrl}/api/superadmin/business-types/preset`, {
    method: 'POST',
    headers: { ...saHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'school_only' })
  });
  assert.equal(backRes.status, 200);
  const backData = await backRes.json();
  assert.equal(backData.summary.school_only_mode, true);
  assert.equal(backData.summary.live, 1);
  assert.equal(backData.summary.coming_soon, DEFAULT_BUSINESS_TYPES.length - 1);
  assert.equal(backData.summary.total, DEFAULT_BUSINESS_TYPES.length);
});
