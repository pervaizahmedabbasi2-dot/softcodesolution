import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../../server.js';
import { authHeaders } from '../helpers/auth_test_helper.js';

async function jsonReq(baseUrl, method, urlPath, headers = {}, body = undefined) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers }
  };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('Step 3.4: Transactional academic year rollover & real automated fee-defaulter reminders', async (t) => {
  const savedEnv = {
    ARGON2_MEMORY_KB: process.env.ARGON2_MEMORY_KB,
    SCS_REQUIRE_BOT_DEFENSE: process.env.SCS_REQUIRE_BOT_DEFENSE,
    WHATSAPP_CLOUD_ACCESS_TOKEN: process.env.WHATSAPP_CLOUD_ACCESS_TOKEN,
    WHATSAPP_CLOUD_PHONE_NUMBER_ID: process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID,
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
    TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    SMS_GATEWAY_URL: process.env.SMS_GATEWAY_URL
  };
  process.env.ARGON2_MEMORY_KB = '8192';
  process.env.SCS_REQUIRE_BOT_DEFENSE = 'false';
  for (const k of [
    'WHATSAPP_CLOUD_ACCESS_TOKEN', 'WHATSAPP_CLOUD_PHONE_NUMBER_ID', 'WHATSAPP_PHONE_NUMBER_ID',
    'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'SMS_GATEWAY_URL'
  ]) {
    delete process.env[k];
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step34-'));
  const sqliteDbPath = path.join(tmpDir, 'step34.db');
  const runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableFrontendBuild: true,
    quiet: true
  });
  const server = http.createServer(runtime.app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const origFetch = globalThis.fetch;

  t.after(async () => {
    globalThis.fetch = origFetch;
    await new Promise((resolve) => server.close(resolve));
    runtime.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const tenantId = 'tenant-rollover-34';
  const mintPortal = (role, branchId = 'BR-MAIN') => ({
    'x-tenant-id': tenantId,
    'x-branch-id': branchId,
    Authorization: `Bearer ${runtime.sessionAuth.issueSessionToken({
      id: `usr-${role}-34`,
      tenant_id: tenantId,
      email: `${role}@rollover34.test`,
      role,
      portal_type: 'school',
      school_role: role,
      branch_id: branchId
    })}`
  });

  const ownerHdrs = { ...authHeaders(runtime, { tenantId, role: 'owner', email: 'owner@rollover34.test' }), 'x-branch-id': 'BR-MAIN' };
  const principalHdrs = mintPortal('principal', 'BR-MAIN');
  const accountantHdrs = mintPortal('accountant', 'BR-MAIN');
  const teacherHdrs = mintPortal('teacher', 'BR-MAIN');
  const studentHdrs = mintPortal('student', 'BR-MAIN');

  // Seed workspace name
  await jsonReq(baseUrl, 'PUT', '/api/school/workspace', ownerHdrs, { schoolName: 'Beacon Scholars School' });

  // Seed 2 Grade 9 students in BR-MAIN, 1 Grade 10 student for graduation, and 1 student in BR-OTHER
  const s1 = await jsonReq(baseUrl, 'POST', '/api/school/students', ownerHdrs, {
    id: 'STD-G9-1', rollNo: 'R-901', fullName: 'Hamza Tariq', grade: 'Grade 9', section: 'A',
    guardianName: 'Tariq Mehmood', phone: '+923001112233', feeAmount: 10000, dueBakaya: 2000
  });
  assert.equal(s1.status, 201);

  const s2 = await jsonReq(baseUrl, 'POST', '/api/school/students', ownerHdrs, {
    id: 'STD-G9-2', rollNo: 'R-902', fullName: 'Sara Khan', grade: 'Grade 9', section: 'A',
    guardianName: 'Kamran Khan', phone: '+923004445566', feeAmount: 10000, dueBakaya: 0
  });
  assert.equal(s2.status, 201);

  const sGrad = await jsonReq(baseUrl, 'POST', '/api/school/students', ownerHdrs, {
    id: 'STD-G10-1', rollNo: 'R-1001', fullName: 'Bilal Ahmed', grade: 'Grade 10', section: 'A',
    guardianName: 'Ahmed Raza', phone: '+923007778899', guardianEmail: 'ahmed@parent.test', feeAmount: 12000, dueBakaya: 0
  });
  assert.equal(sGrad.status, 201);

  const otherBranchOwner = { ...authHeaders(runtime, { tenantId, role: 'owner', email: 'owner@rollover34.test' }), 'x-branch-id': 'BR-OTHER' };
  await jsonReq(baseUrl, 'POST', '/api/school/students', otherBranchOwner, {
    id: 'STD-OTHER-1', rollNo: 'R-999', fullName: 'Other Branch Kid', grade: 'Grade 9', section: 'A', feeAmount: 10000, dueBakaya: 500
  });

  // Add an unpaid PENDING fee challan of PKR 5000 for STD-G9-1
  const feeRes = await jsonReq(baseUrl, 'POST', '/api/school/fees', ownerHdrs, {
    id: 'FEE-G9-1-UNPAID', studentId: 'STD-G9-1', studentName: 'Hamza Tariq', rollNo: 'R-901',
    grade: 'Grade 9', month: '2026-03', tuition: 5000, labFee: 0, discount: 0, total: 5000, status: 'PENDING'
  });
  assert.equal(feeRes.status, 201);

  // 1. RBAC blocks student, teacher, accountant from promoting; branch-locked principal cannot promote BR-OTHER student
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/students/promote-batch', studentHdrs, { fromGrade: 'Grade 9', toGrade: 'Grade 10' })).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/students/promote-batch', teacherHdrs, { fromGrade: 'Grade 9', toGrade: 'Grade 10' })).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/students/promote-batch', accountantHdrs, { fromGrade: 'Grade 9', toGrade: 'Grade 10' })).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/students/promote-batch', principalHdrs, { studentIds: ['STD-OTHER-1'], toGrade: 'Grade 10' })).status, 403);

  // 2. Dry-run preview does not mutate DB
  const dryRes = await jsonReq(baseUrl, 'POST', '/api/school/students/promote-batch', principalHdrs, {
    fromSession: '2025-26', toSession: '2026-27', fromGrade: 'Grade 9', toGrade: 'Grade 10', toSection: 'B',
    carryForwardDueBakaya: true, newMonthlyFee: 11500, dryRun: true
  });
  assert.equal(dryRes.status, 200);
  assert.equal(dryRes.data.dryRun, true);
  assert.equal(dryRes.data.studentsCount, 2);
  assert.equal(dryRes.data.totalCarriedDue, 7000);
  const rawBefore = runtime.sqliteDb.prepare('SELECT grade, due_bakaya FROM local_school_students WHERE tenant_id = ? AND id = ?').get(tenantId, 'STD-G9-1');
  assert.equal(rawBefore.grade, 'Grade 9');
  assert.equal(rawBefore.due_bakaya, 2000);

  // 3. Real transactional promotion: Grade 9 -> Grade 10 (Section B), due_bakaya 2000 + unpaid 5000 = 7000, old challan -> CARRIED_FORWARD
  const promoRes = await jsonReq(baseUrl, 'POST', '/api/school/students/promote-batch', principalHdrs, {
    fromSession: '2025-26', toSession: '2026-27', fromGrade: 'Grade 9', toGrade: 'Grade 10', toSection: 'B',
    carryForwardDueBakaya: true, newMonthlyFee: 11500, notes: 'Annual result promotion'
  });
  assert.equal(promoRes.status, 201);
  assert.equal(promoRes.data.batch.studentsCount, 2);
  assert.equal(promoRes.data.batch.totalCarriedDue, 7000);

  const s1After = runtime.sqliteDb.prepare('SELECT grade, section, fee_amount, due_bakaya, fee_status FROM local_school_students WHERE tenant_id = ? AND id = ?').get(tenantId, 'STD-G9-1');
  assert.equal(s1After.grade, 'Grade 10');
  assert.equal(s1After.section, 'B');
  assert.equal(s1After.fee_amount, 11500);
  assert.equal(s1After.due_bakaya, 7000);
  assert.equal(s1After.fee_status, 'PENDING');

  const oldChallan = runtime.sqliteDb.prepare('SELECT status FROM local_school_fees WHERE tenant_id = ? AND id = ?').get(tenantId, 'FEE-G9-1-UNPAID');
  assert.equal(oldChallan.status, 'CARRIED_FORWARD');

  // Verify promotion history audit trail
  const histRes = await jsonReq(baseUrl, 'GET', `/api/school/students/promotions?batchId=${encodeURIComponent(promoRes.data.batch.id)}`, principalHdrs);
  assert.equal(histRes.status, 200);
  assert.equal(histRes.data.batches.length, 1);
  assert.equal(histRes.data.logs.length, 2);

  // 4. Graduation rollover archives student into normalized local_school_alumni
  const gradRes = await jsonReq(baseUrl, 'POST', '/api/school/students/promote-batch', ownerHdrs, {
    fromSession: '2025-26', toSession: '2026-27', studentIds: ['STD-G10-1'], action: 'graduate'
  });
  assert.equal(gradRes.status, 201);
  assert.equal(gradRes.data.batch.graduatedCount, 1);
  const alumniCheck = await jsonReq(baseUrl, 'GET', '/api/school/alumni', ownerHdrs);
  assert.equal(alumniCheck.status, 200);
  assert.ok(alumniCheck.data.items.some((a) => a.rollNo === 'R-1001' && a.name === 'Bilal Ahmed' && a.slcNumber.startsWith('SLC-')));

  // 5. Real defaulters list (no double-counting of CARRIED_FORWARD challan!)
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/fees/defaulters', teacherHdrs)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/fees/defaulters', studentHdrs)).status, 403);
  const defRes = await jsonReq(baseUrl, 'GET', '/api/school/fees/defaulters?minDue=1000', accountantHdrs);
  assert.equal(defRes.status, 200);
  assert.equal(defRes.data.count, 1);
  assert.equal(defRes.data.defaulters[0].studentId, 'STD-G9-1');
  assert.equal(defRes.data.defaulters[0].totalDue, 7000);

  // 6. Automated reminder schedule CRUD
  const badSched = await jsonReq(baseUrl, 'PUT', '/api/school/fees/reminders/schedule', ownerHdrs, { enabled: true, channel: 'PIGEON' });
  assert.equal(badSched.status, 400);
  const saveSched = await jsonReq(baseUrl, 'PUT', '/api/school/fees/reminders/schedule', ownerHdrs, {
    enabled: true, channel: 'WHATSAPP', dayOfMonth: 12, minDueAmount: 500, cooldownDays: 7,
    messageTemplate: 'Assalam-o-Alaikum {{guardianName}}, {{studentName}} ({{grade}}) pending fee at {{schoolName}} is PKR {{dueAmount}}.'
  });
  assert.equal(saveSched.status, 200);
  const getSched = await jsonReq(baseUrl, 'GET', '/api/school/fees/reminders/schedule', accountantHdrs);
  assert.equal(getSched.data.schedule.enabled, true);
  assert.equal(getSched.data.schedule.dayOfMonth, 12);

  // 7. Dry-run reminder dispatch renders message template
  const dryRem = await jsonReq(baseUrl, 'POST', '/api/school/fees/reminders/dispatch', accountantHdrs, {
    channel: 'WHATSAPP', minDue: 1000, dryRun: true
  });
  assert.equal(dryRem.status, 200);
  assert.equal(dryRem.data.matchedCount, 1);
  assert.match(dryRem.data.preview[0].message, /Hamza Tariq/);
  assert.match(dryRem.data.preview[0].message, /7,000/);
  assert.match(dryRem.data.preview[0].message, /Beacon Scholars School/);

  // 8. Live dispatch WITHOUT provider keys fails closed (503 PROVIDER_NOT_CONFIGURED) and logs FAILED truthfully
  const uncfgRem = await jsonReq(baseUrl, 'POST', '/api/school/fees/reminders/dispatch', accountantHdrs, {
    channel: 'WHATSAPP', minDue: 1000
  });
  assert.equal(uncfgRem.status, 503);
  assert.equal(uncfgRem.data.error, 'PROVIDER_NOT_CONFIGURED');
  assert.equal(uncfgRem.data.sentCount, 0);
  assert.equal(uncfgRem.data.failedCount, 1);

  const logsAfterFail = await jsonReq(baseUrl, 'GET', '/api/school/fees/reminders/logs', accountantHdrs);
  assert.equal(logsAfterFail.status, 200);
  assert.equal(logsAfterFail.data.logs[0].status, 'FAILED');
  assert.equal(logsAfterFail.data.logs[0].errorCode, 'PROVIDER_NOT_CONFIGURED');

  // 9. Live dispatch WITH configured Meta WhatsApp Cloud API succeeds (SENT) & cooldown skips immediate duplicate
  process.env.WHATSAPP_CLOUD_ACCESS_TOKEN = 'test_wa_token_34';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '109876543210';
  let metaCalls = 0;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.startsWith('https://graph.facebook.com/')) {
      metaCalls += 1;
      return new Response(JSON.stringify({ messages: [{ id: `wamid.test34.${metaCalls}` }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return origFetch(url, init);
  };

  const sentRem = await jsonReq(baseUrl, 'POST', '/api/school/fees/reminders/dispatch', accountantHdrs, {
    channel: 'WHATSAPP', minDue: 1000, respectCooldown: true
  });
  assert.equal(sentRem.status, 200);
  assert.equal(sentRem.data.ok, true);
  assert.equal(sentRem.data.sentCount, 1);
  assert.equal(metaCalls, 1);

  // Immediate repeat with respectCooldown: true skips STD-G9-1 (zero duplicate WhatsApp spam!)
  const repeatRem = await jsonReq(baseUrl, 'POST', '/api/school/fees/reminders/dispatch', accountantHdrs, {
    channel: 'WHATSAPP', minDue: 1000, respectCooldown: true
  });
  assert.equal(repeatRem.status, 200);
  assert.equal(repeatRem.data.sentCount, 0);
  assert.equal(repeatRem.data.skippedCount, 1);
  assert.equal(metaCalls, 1);
});
