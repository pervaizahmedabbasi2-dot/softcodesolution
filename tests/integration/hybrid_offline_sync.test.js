import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../server.js';
import { authHeaders, superAdminHeaders } from '../helpers/auth_test_helper.js';
import { computeBackoffSeconds, resolveVersionConflict } from '../../backend/ops/hybrid_sync.js';

function createFakePgPool(sqliteDb) {
  const remoteTables = new Map();
  const rlsCalls = [];
  let failOnceOnStudent = false;

  const ensureRemoteTable = (tbl) => {
    if (!remoteTables.has(tbl)) remoteTables.set(tbl, new Map());
    return remoteTables.get(tbl);
  };

  const getTableCols = (tbl) => {
    const sqliteName = tbl === 'tenants' ? 'local_tenants' : tbl;
    try {
      return sqliteDb.prepare(`PRAGMA table_info("${sqliteName}")`).all().map((c) => c.name);
    } catch {
      return [];
    }
  };

  const pool = {
    rlsCalls,
    remoteTables,
    setFailNextStudentPush(v) {
      failOnceOnStudent = Boolean(v);
    },
    seedRemoteRow(tbl, pkValue, row) {
      ensureRemoteTable(tbl).set(pkValue, { ...row });
    },
    async connect() {
      let activeTenant = '';
      return {
        async query(sql, params = []) {
          const clean = String(sql || '').trim();
          if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(clean)) {
            return { rows: [] };
          }
          if (clean.startsWith("SELECT set_config('app.current_tenant_id'")) {
            activeTenant = String(params[0] || '');
            rlsCalls.push(activeTenant);
            return { rows: [{ set_config: activeTenant }] };
          }
          if (clean.includes('information_schema.columns')) {
            const tbl = String(params[0] || '');
            return { rows: getTableCols(tbl).map((column_name) => ({ column_name })) };
          }

          // SELECT ... FROM "table" ...
          const selMatch = clean.match(/^SELECT\s+(.+?)\s+FROM\s+"([^"]+)"(?:\s+WHERE\s+(.+?))?(?:\s+ORDER BY|\s+LIMIT|\s*$)/i);
          if (selMatch) {
            const tbl = selMatch[2];
            const whereRaw = selMatch[3] || '';
            const map = ensureRemoteTable(tbl);
            let rows = Array.from(map.values());

            if (whereRaw.includes(' = $')) {
              const conds = whereRaw.split(/\s+AND\s+/i);
              conds.forEach((cond) => {
                const eqMatch = cond.match(/"([^"]+)"\s*=\s*\$(\d+)/);
                const gteMatch = cond.match(/"([^"]+)"\s*>=\s*\$(\d+)/);
                if (eqMatch) {
                  const col = eqMatch[1];
                  const val = params[Number(eqMatch[2]) - 1];
                  rows = rows.filter((r) => String(r[col] ?? '') === String(val ?? ''));
                } else if (gteMatch) {
                  const col = gteMatch[1];
                  const val = String(params[Number(gteMatch[2]) - 1] || '');
                  rows = rows.filter((r) => String(r[col] ?? '') >= val);
                }
              });
            }
            return { rows };
          }

          // INSERT INTO "table" (cols...) VALUES (...) ON CONFLICT ... DO UPDATE SET ...
          const insMatch = clean.match(/^INSERT INTO\s+"([^"]+)"\s+\(([^)]+)\)\s+VALUES/i);
          if (insMatch) {
            const tbl = insMatch[1];
            if (failOnceOnStudent && tbl === 'local_school_students') {
              failOnceOnStudent = false;
              throw new Error('Transient PG timeout on local_school_students');
            }
            const cols = insMatch[2].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
            const row = {};
            cols.forEach((c, idx) => {
              row[c] = params[idx];
            });
            const key = tbl === 'local_tenants' || tbl === 'tenants'
              ? String(row.tenant_id || '')
              : tbl.startsWith('local_school_timetables') || tbl.startsWith('local_school_promotion_')
                ? `${row.tenant_id || ''}::${row.id || ''}`
                : String(row.id || row.tenant_id || row.credential_id || '');
            ensureRemoteTable(tbl).set(key, row);
            return { rows: [row] };
          }

          return { rows: [] };
        },
        release() {}
      };
    },
    async end() {}
  };

  return pool;
}

let tempDir;
let sqliteDbPath;
let runtime;
let server;
let baseUrl;
let fakePgPool;

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step-s4-'));
  sqliteDbPath = path.join(tempDir, 'step_s4_test.db');

  // Initialize first with sqliteDb created by createApp, then inject fakePgPool cleanly via options?
  // Note createApp attaches options.pgPool inside constructor, so create fake pool wrapper referencing runtime lazily.
  let activeSqlite = null;
  const lazyPool = {
    get inner() {
      if (!fakePgPool && activeSqlite) fakePgPool = createFakePgPool(activeSqlite);
      return fakePgPool;
    },
    connect: (...a) => lazyPool.inner.connect(...a),
    end: () => Promise.resolve()
  };

  runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableFrontendBuild: true,
    disableBackgroundSync: true,
    disableRateLimit: true,
    autoCreatePgPool: false,
    pgPool: lazyPool,
    quiet: true
  });
  activeSqlite = runtime.sqliteDb;
  fakePgPool = createFakePgPool(runtime.sqliteDb);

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
  if (runtime) {
    runtime.close();
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Step S4 Unit Helpers: exponential backoff & deterministic version/timestamp conflict resolution', () => {
  assert.equal(computeBackoffSeconds(1), 5);
  assert.equal(computeBackoffSeconds(2), 10);
  assert.equal(computeBackoffSeconds(4), 40);
  assert.equal(computeBackoffSeconds(12), 300);

  const remoteVerWins = resolveVersionConflict(
    { version: 1, updated_at: '2026-12-07T10:00:00Z' },
    { version: 2, updated_at: '2026-12-07T09:00:00Z' }
  );
  assert.equal(remoteVerWins.winner, 'remote');

  const localVerWins = resolveVersionConflict(
    { version: 3, updated_at: '2026-12-07T08:00:00Z' },
    { version: 2, updated_at: '2026-12-07T10:00:00Z' }
  );
  assert.equal(localVerWins.winner, 'local');

  const tieRemoteTsWins = resolveVersionConflict(
    { version: 2, updated_at: '2026-12-07T10:00:00Z' },
    { version: 2, updated_at: '2026-12-07T10:01:00Z' }
  );
  assert.equal(tieRemoteTsWins.winner, 'remote');
});

test('Step S4 Offline Queue, Bi-Directional Push/Pull, RLS Context & Sync Queue Visibility', async () => {
  const tenantId = 'tenant-s4-hybrid';
  const ownerHdrs = authHeaders(runtime.sessionAuth, {
    userId: 'usr-s4-owner',
    tenantId,
    role: 'client_admin',
    email: 'owner@s4.school.test',
    extra: { 'Content-Type': 'application/json' }
  });
  const superHdrs = superAdminHeaders(runtime.sessionAuth, { 'Content-Type': 'application/json' });

  // 1. Insert offline rows across core & normalized School ERP tables with is_synced = 0
  const nowIso = new Date().toISOString();
  runtime.sqliteDb.prepare(`
    INSERT INTO local_school_students (id, tenant_id, roll_no, full_name, grade, section, status, version, is_synced, updated_at)
    VALUES ('STU-S4-1', ?, 'S4-101', 'Zainab Tariq', 'Grade 9', 'A', 'ACTIVE', 1, 0, ?)
  `).run(tenantId, nowIso);

  runtime.sqliteDb.prepare(`
    INSERT INTO local_school_timetables (id, tenant_id, grade, section, day_of_week, period, subject, version, is_synced, updated_at)
    VALUES ('TT-S4-1', ?, 'Grade 9', 'A', 'Monday', 'Period 1', 'Mathematics', 1, 0, ?)
  `).run(tenantId, nowIso);

  // 2. Verify pending queue shows in School & SuperAdmin sync-status endpoints
  const schoolStatusPre = await fetch(`${baseUrl}/api/school/sync-status`, { headers: ownerHdrs });
  assert.equal(schoolStatusPre.status, 200);
  const schoolPreBody = await schoolStatusPre.json();
  assert.equal(schoolPreBody.ok, true);
  assert.equal(schoolPreBody.summary.pendingTotal >= 2, true);
  assert.equal(schoolPreBody.targets.postgresConnected, true);

  const superStatusPre = await fetch(`${baseUrl}/api/superadmin/sync-status?tenantId=${tenantId}`, { headers: superHdrs });
  assert.equal(superStatusPre.status, 200);
  const superPreBody = await superStatusPre.json();
  assert.equal(superPreBody.summary.pendingTotal >= 2, true);

  // 3. Seed a remote PostgreSQL student created on another online terminal so PULL brings it into SQLite
  fakePgPool.seedRemoteRow('local_school_students', 'STU-S4-REMOTE', {
    id: 'STU-S4-REMOTE',
    tenant_id: tenantId,
    branch_id: 'BR-LHR-01',
    wing_id: 'WNG-LHR-SR',
    roll_no: 'S4-102',
    full_name: 'Bilal Remote',
    grade: 'Grade 9',
    section: 'B',
    status: 'ACTIVE',
    version: 2,
    is_synced: 1,
    updated_at: new Date(Date.now() + 2000).toISOString()
  });

  // 4. Trigger bi-directional sync via /api/school/sync-now
  const syncNowRes = await fetch(`${baseUrl}/api/school/sync-now`, {
    method: 'POST',
    headers: ownerHdrs,
    body: JSON.stringify({ direction: 'both', forceRetry: true })
  });
  assert.equal(syncNowRes.status, 200);
  const syncNowBody = await syncNowRes.json();
  assert.equal(syncNowBody.ok, true);
  assert.equal(syncNowBody.pushed >= 2, true);
  assert.equal(syncNowBody.pulled >= 1, true);

  // Verify SQLite rows are marked synced AND remote row was pulled into SQLite
  const pushedStu = runtime.sqliteDb.prepare('SELECT is_synced FROM local_school_students WHERE id = ?').get('STU-S4-1');
  const pushedTT = runtime.sqliteDb.prepare('SELECT is_synced FROM local_school_timetables WHERE id = ?').get('TT-S4-1');
  const pulledStu = runtime.sqliteDb.prepare('SELECT full_name, is_synced, version FROM local_school_students WHERE id = ?').get('STU-S4-REMOTE');
  assert.equal(pushedStu.is_synced, 1);
  assert.equal(pushedTT.is_synced, 1);
  assert.equal(pulledStu.full_name, 'Bilal Remote');
  assert.equal(pulledStu.is_synced, 1);
  assert.equal(pulledStu.version, 2);

  // Verify PostgreSQL remote store received pushed rows and RLS tenant context was bound
  assert.equal(fakePgPool.remoteTables.get('local_school_students')?.has('STU-S4-1'), true);
  assert.equal(fakePgPool.remoteTables.get('local_school_timetables')?.has(`${tenantId}::TT-S4-1`), true);
  assert.equal(fakePgPool.rlsCalls.includes(tenantId), true);
});

test('Step S4 Conflict Resolution, Exponential Retry Backoff, RBAC & Cross-Tenant Isolation', async () => {
  const tenantId = 'tenant-s4-conflict';
  const ownerHdrs = authHeaders(runtime.sessionAuth, {
    userId: 'usr-s4-conf-owner',
    tenantId,
    role: 'client_admin',
    email: 'owner@conflict.test',
    extra: { 'Content-Type': 'application/json' }
  });
  const otherTenantOwnerHdrs = authHeaders(runtime.sessionAuth, {
    userId: 'usr-s4-other-owner',
    tenantId: 'tenant-s4-other',
    role: 'client_admin',
    email: 'other@conflict.test',
    extra: { 'Content-Type': 'application/json' }
  });
  const studentHdrs = authHeaders(runtime.sessionAuth, {
    userId: 'usr-s4-student',
    tenantId,
    role: 'student',
    email: 'stu@conflict.test',
    extra: { 'Content-Type': 'application/json' }
  });
  const teacherHdrs = authHeaders(runtime.sessionAuth, {
    userId: 'usr-s4-teacher',
    tenantId,
    role: 'teacher',
    email: 'tch@conflict.test',
    extra: { 'Content-Type': 'application/json' }
  });

  // 1. RBAC guards
  const unauthRes = await fetch(`${baseUrl}/api/school/sync-status`);
  assert.equal(unauthRes.status, 401);

  const studentRes = await fetch(`${baseUrl}/api/school/sync-status`, { headers: studentHdrs });
  assert.equal(studentRes.status, 403);

  const teacherPushRes = await fetch(`${baseUrl}/api/school/sync-now`, {
    method: 'POST',
    headers: teacherHdrs,
    body: JSON.stringify({ direction: 'both' })
  });
  assert.equal(teacherPushRes.status, 403);

  // 2. Exponential Backoff retry queue on transient PG error
  runtime.sqliteDb.prepare(`
    INSERT INTO local_school_students (id, tenant_id, roll_no, full_name, grade, section, status, version, is_synced, updated_at)
    VALUES ('STU-S4-RETRY', ?, 'S4-201', 'Retry Offline Edit', 'Grade 8', 'A', 'ACTIVE', 1, 0, ?)
  `).run(tenantId, new Date().toISOString());

  fakePgPool.setFailNextStudentPush(true);
  const errRun = await runtime.syncEngine.syncOnce({ direction: 'push', tenantId, forceRetry: true });
  assert.equal(errRun.errors >= 1, true);

  const failRow = runtime.sqliteDb
    .prepare('SELECT attempts, next_retry_at FROM local_hybrid_sync_failures WHERE table_name = ? AND record_key = ?')
    .get('local_school_students', 'STU-S4-RETRY');
  assert.equal(failRow.attempts, 1);
  assert.equal(failRow.next_retry_at > new Date().toISOString(), true);

  // Subsequent immediate push without forceRetry respects backoff window
  const skippedRun = await runtime.syncEngine.syncOnce({ direction: 'push', tenantId, forceRetry: false });
  assert.equal(skippedRun.pushed, 0);

  // With forceRetry: true it pushes cleanly and clears failure
  const recoveredRun = await runtime.syncEngine.syncOnce({ direction: 'push', tenantId, forceRetry: true });
  assert.equal(recoveredRun.pushed >= 1, true);
  const clearedFail = runtime.sqliteDb
    .prepare('SELECT * FROM local_hybrid_sync_failures WHERE table_name = ? AND record_key = ?')
    .get('local_school_students', 'STU-S4-RETRY');
  assert.equal(clearedFail, undefined);

  // 3. Optimistic Conflict Detection (REMOTE_WINS) & Manual Keep-Local Resolution
  runtime.sqliteDb.prepare(`
    UPDATE local_school_students SET full_name = 'Local Offline Name', version = 1, is_synced = 0, updated_at = ?
    WHERE id = 'STU-S4-RETRY'
  `).run(new Date().toISOString());

  fakePgPool.seedRemoteRow('local_school_students', 'STU-S4-RETRY', {
    id: 'STU-S4-RETRY',
    tenant_id: tenantId,
    branch_id: 'BR-LHR-01',
    wing_id: 'WNG-LHR-SR',
    roll_no: 'S4-201',
    full_name: 'Remote Winner Name',
    grade: 'Grade 8',
    section: 'A',
    status: 'ACTIVE',
    version: 3,
    is_synced: 1,
    updated_at: new Date(Date.now() + 5000).toISOString()
  });

  const conflictRun = await runtime.syncEngine.syncOnce({ direction: 'both', tenantId, forceRetry: true });
  assert.equal(conflictRun.conflicts >= 1, true);

  const conflictRow = runtime.sqliteDb
    .prepare('SELECT * FROM local_hybrid_sync_conflicts WHERE tenant_id = ? AND record_key = ? ORDER BY created_at DESC LIMIT 1')
    .get(tenantId, 'STU-S4-RETRY');
  assert.ok(conflictRow);
  assert.equal(conflictRow.resolution, 'REMOTE_WINS');

  // Cross-tenant owner blocked from resolving another tenant's conflict
  const crossTenantRes = await fetch(`${baseUrl}/api/school/sync-conflicts/${conflictRow.id}/resolve`, {
    method: 'POST',
    headers: otherTenantOwnerHdrs,
    body: JSON.stringify({ strategy: 'keep_local' })
  });
  assert.equal(crossTenantRes.status, 403);

  // Teacher blocked from owner-only conflict resolution
  const teacherResolveRes = await fetch(`${baseUrl}/api/school/sync-conflicts/${conflictRow.id}/resolve`, {
    method: 'POST',
    headers: teacherHdrs,
    body: JSON.stringify({ strategy: 'keep_local' })
  });
  assert.equal(teacherResolveRes.status, 403);

  // Owning school owner resolves with keep_local -> bumps version and updates conflict status
  const resolveRes = await fetch(`${baseUrl}/api/school/sync-conflicts/${conflictRow.id}/resolve`, {
    method: 'POST',
    headers: ownerHdrs,
    body: JSON.stringify({ strategy: 'keep_local' })
  });
  assert.equal(resolveRes.status, 200);
  const resolveBody = await resolveRes.json();
  assert.equal(resolveBody.ok, true);
  assert.equal(resolveBody.conflict.resolution, 'RESOLVED_LOCAL');
});
