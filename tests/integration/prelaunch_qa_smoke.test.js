import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../server.js';
import { authHeaders } from '../helpers/auth_test_helper.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

async function jsonReq(baseUrl, method, urlPath, headers = {}, body = undefined) {
  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    }
  };
  if (body !== undefined) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('Step S3: PWA manifest, Service Worker precache assets, and HTML metadata match metadata.json', () => {
  const metadata = JSON.parse(readText('metadata.json'));
  const indexHtml = readText('frontend/src/index.html');
  const manifest = JSON.parse(readText('frontend/public/manifest.json'));
  const swJs = readText('frontend/public/sw.js');

  assert.equal(metadata.name, 'SoftCodeSolution');
  assert.ok(indexHtml.includes(`<title>${metadata.name}</title>`), 'index.html <title> must match metadata.json');
  assert.ok(indexHtml.includes(`content="${metadata.description}"`), 'index.html description meta must match metadata.json');
  assert.ok(indexHtml.includes('rel="manifest" href="/manifest.json"'), 'index.html must link /manifest.json');

  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest.json must declare 192 & 512 icons');
  for (const icon of manifest.icons) {
    const iconDiskPath = path.join(ROOT, 'frontend/public', String(icon.src || '').replace(/^\/+/, ''));
    assert.ok(fs.existsSync(iconDiskPath), `Missing PWA icon asset: ${icon.src}`);
  }

  const assetArrayMatch = swJs.match(/const\s+FACE_MODEL_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(assetArrayMatch, 'sw.js must define FACE_MODEL_ASSETS precache list');
  const assetUrls = Array.from(assetArrayMatch[1].matchAll(/'([^']+)'/g)).map((m) => m[1]);
  assert.ok(assetUrls.length >= 10, 'sw.js should precache core shell, i18n pack, and face models');
  for (const assetUrl of assetUrls) {
    if (assetUrl === '/') continue;
    const diskPath = path.join(ROOT, 'frontend/public', assetUrl.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(diskPath), `Missing SW precache asset on disk: ${assetUrl}`);
  }
});

test('Step S3: Capacitor Android/iOS production HTTPS settings have no hardcoded localhost server URLs', () => {
  const capTs = readText('capacitor.config.ts');
  const capAndroid = JSON.parse(readText('android/app/src/main/assets/capacitor.config.json'));
  const capIos = JSON.parse(readText('ios/App/App/capacitor.config.json'));
  const androidManifest = readText('android/app/src/main/AndroidManifest.xml');
  const iosPlist = readText('ios/App/App/Info.plist');

  assert.match(capTs, /androidScheme:\s*'https'/);
  assert.match(capTs, /allowMixedContent:\s*false/);
  assert.match(capTs, /webContentsDebuggingEnabled:\s*false/);
  assert.doesNotMatch(capTs, /localhost|127\.0\.0\.1|http:\/\//i);
  assert.doesNotMatch(capTs, /ij23t4gexgx4vqhbj5wlue/);

  for (const cfg of [capAndroid, capIos]) {
    assert.equal(cfg.server?.androidScheme, 'https');
    assert.equal(cfg.server?.url, undefined, 'Capacitor config must not hardcode server.url');
    assert.equal(cfg.android?.allowMixedContent, false);
    assert.equal(cfg.android?.webContentsDebuggingEnabled, false);
    const navStr = JSON.stringify(cfg.server?.allowNavigation || []);
    assert.doesNotMatch(navStr, /localhost|127\.0\.0\.1|http:\/\//i);
    assert.ok(cfg.server?.allowNavigation?.includes('*.run.app'));
  }

  assert.doesNotMatch(androidManifest, /usesCleartextTraffic="true"/i);
  assert.doesNotMatch(iosPlist, /NSAllowsArbitraryLoads/i);
});

test('Step S3: All 6 School portals exist, are @defer-wired, and have no dead links or window.alert calls', () => {
  const dashboardHtml = readText(
    'frontend/src/app/businesses/school_business/school-dashboard/school-dashboard.component.html'
  );
  const roles = ['owner', 'principal', 'teacher', 'accountant', 'student', 'parent'];

  for (const role of roles) {
    const tag = `app-school-${role}-portal`;
    assert.ok(dashboardHtml.includes(`<${tag}`), `Missing <${tag}> in school-dashboard.component.html`);
    const tsRel = `frontend/src/app/businesses/school_business/components/school-${role}-portal/school-${role}-portal.component.ts`;
    const htmlRel = `frontend/src/app/businesses/school_business/components/school-${role}-portal/school-${role}-portal.component.html`;
    assert.ok(fs.existsSync(path.join(ROOT, tsRel)), `Missing portal TS: ${tsRel}`);
    assert.ok(fs.existsSync(path.join(ROOT, htmlRel)), `Missing portal HTML: ${htmlRel}`);

    const html = readText(htmlRel);
    const ts = readText(tsRel);
    assert.doesNotMatch(html, /href\s*=\s*["']#["']/, `Broken href="#" found in ${htmlRel}`);
    assert.doesNotMatch(html, /routerLink\s*=\s*["']\s*["']/, `Empty routerLink found in ${htmlRel}`);
    assert.doesNotMatch(ts, /window\.alert\s*\(/, `Forbidden window.alert found in ${tsRel}`);
  }
});

test('Step S3: School ERP end-to-end pre-launch smoke flow + backup verification', async (t) => {
  const prevArgonMem = process.env.ARGON2_MEMORY_KB;
  const prevBot = process.env.SCS_REQUIRE_BOT_DEFENSE;
  process.env.ARGON2_MEMORY_KB = '8192';
  process.env.SCS_REQUIRE_BOT_DEFENSE = 'false';

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-s3-smoke-'));
  const sqliteDbPath = path.join(tmpDir, 's3_smoke.db');
  const runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableFrontendBuild: true,
    disableBackgroundSync: true,
    quiet: true
  });
  const server = http.createServer(runtime.app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    runtime.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevArgonMem === undefined) delete process.env.ARGON2_MEMORY_KB;
    else process.env.ARGON2_MEMORY_KB = prevArgonMem;
    if (prevBot === undefined) delete process.env.SCS_REQUIRE_BOT_DEFENSE;
    else process.env.SCS_REQUIRE_BOT_DEFENSE = prevBot;
  });

  // 1. Health & Readiness
  const health = await jsonReq(baseUrl, 'GET', '/healthz');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'HEALTHY');

  const ready = await jsonReq(baseUrl, 'GET', '/readyz');
  assert.equal(ready.status, 200);
  assert.equal(ready.data.status, 'READY');
  assert.equal(ready.data.sqlite, 'UP');

  // 2. Public Launch Mode & Catalog
  const bizTypes = await jsonReq(baseUrl, 'GET', '/api/business-types');
  assert.equal(bizTypes.status, 200);
  assert.ok(Array.isArray(bizTypes.data.business_types));
  assert.ok(
    bizTypes.data.business_types.some((b) => b.id === 'school_college'),
    'school_college must be live in default public catalog'
  );

  const TENANT_ID = 'tenant-s3-smoke-01';
  const ownerHdrs = {
    ...authHeaders(runtime, { tenantId: TENANT_ID, role: 'owner', email: 'owner@s3smoke.test' }),
    'x-branch-id': 'BR-MAIN'
  };

  // 3. Enroll Student -> Create Fee Challan -> Mark Attendance -> Provision Teacher & Login -> Normalized Timetable
  const stuRes = await jsonReq(baseUrl, 'POST', '/api/school/students', ownerHdrs, {
    id: 'STD-S3-1',
    rollNo: 'S3-101',
    fullName: 'Hira Fatima',
    grade: 'Grade 9',
    section: 'A',
    branchId: 'BR-MAIN',
    wingId: 'WNG-MAIN-GEN',
    feeAmount: 18000
  });
  assert.equal(stuRes.status, 201);

  const feeRes = await jsonReq(baseUrl, 'POST', '/api/school/fees', ownerHdrs, {
    id: 'FEE-S3-1',
    studentId: 'STD-S3-1',
    studentName: 'Hira Fatima',
    rollNo: 'S3-101',
    grade: 'Grade 9',
    month: 'December 2026',
    total: 18000
  });
  assert.equal(feeRes.status, 201);

  const attRes = await jsonReq(baseUrl, 'POST', '/api/school/attendance', ownerHdrs, {
    studentId: 'STD-S3-1',
    rollNo: 'S3-101',
    studentName: 'Hira Fatima',
    grade: 'Grade 9',
    status: 'PRESENT',
    memberCategory: 'student',
    verificationMode: 'manual'
  });
  assert.ok(attRes.status === 200 || attRes.status === 201);

  const gwRes = await jsonReq(baseUrl, 'GET', '/api/school/payment-gateways', ownerHdrs);
  assert.equal(gwRes.status, 200);
  assert.ok(Array.isArray(gwRes.data.gateways));

  const teacherProvision = await jsonReq(baseUrl, 'POST', '/api/school/portal-users', ownerHdrs, {
    fullName: 'Ms. Sana Tariq',
    email: 'sana.teacher@s3smoke.test',
    password: 'SmokeTeacher!2026',
    schoolRole: 'teacher',
    assignedClasses: ['Grade 9'],
    branchId: 'BR-MAIN'
  });
  assert.equal(teacherProvision.status, 201);

  const teacherLogin = await jsonReq(baseUrl, 'POST', '/api/auth/login', {}, {
    email: 'sana.teacher@s3smoke.test',
    password: 'SmokeTeacher!2026'
  });
  assert.equal(teacherLogin.status, 200);
  assert.ok(teacherLogin.data.token);

  const teacherHdrs = { Authorization: `Bearer ${teacherLogin.data.token}` };
  const teacherStudents = await jsonReq(baseUrl, 'GET', '/api/school/students', teacherHdrs);
  assert.equal(teacherStudents.status, 200);
  assert.deepEqual(teacherStudents.data.students.map((s) => s.id), ['STD-S3-1']);

  const ttCreate = await jsonReq(baseUrl, 'POST', '/api/school/timetables', ownerHdrs, {
    grade: 'Grade 9',
    section: 'A',
    dayOfWeek: 'Monday',
    period: 'Period 1',
    timeSlot: '08:00 - 08:45',
    subject: 'Mathematics',
    teacherName: 'Ms. Sana Tariq'
  });
  assert.equal(ttCreate.status, 201);

  const ttList = await jsonReq(baseUrl, 'GET', '/api/school/timetables', teacherHdrs);
  assert.equal(ttList.status, 200);
  assert.ok(ttList.data.timetables.some((e) => e.subject === 'Mathematics'));

  // 4. Backup & Restore Integrity Script Verification against this SQLite DB
  const { stdout } = await execFileAsync('node', ['scripts/verify-backup-restore.mjs'], {
    cwd: ROOT,
    env: { ...process.env, SOFTCODE_SQLITE_DB: sqliteDbPath }
  });
  assert.match(stdout, /"integrityCheck": "ok"/);
  assert.match(stdout, /Backup & restore Post-Quantum integrity verification PASSED/);
});
