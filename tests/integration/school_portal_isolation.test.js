import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../../server.js';
import { authHeaders } from '../helpers/auth_test_helper.js';

const TENANT_ID = 'tenant-school-iso-31';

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

test('Step 3.1: Per-user School Portal Credentials & Row-Level Data Isolation', async (t) => {
  const prevArgonMem = process.env.ARGON2_MEMORY_KB;
  const prevBot = process.env.SCS_REQUIRE_BOT_DEFENSE;
  process.env.ARGON2_MEMORY_KB = '8192';
  process.env.SCS_REQUIRE_BOT_DEFENSE = 'false';

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step31-'));
  const sqliteDbPath = path.join(tmpDir, 'step31.db');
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

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    runtime.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevArgonMem === undefined) delete process.env.ARGON2_MEMORY_KB;
    else process.env.ARGON2_MEMORY_KB = prevArgonMem;
    if (prevBot === undefined) delete process.env.SCS_REQUIRE_BOT_DEFENSE;
    else process.env.SCS_REQUIRE_BOT_DEFENSE = prevBot;
  });

  const ownerHdrs = {
    ...authHeaders(runtime, { tenantId: TENANT_ID, role: 'owner', email: 'owner@school31.test' }),
    'x-branch-id': 'BR-MAIN'
  };

  // Seed 3 students: A (Grade 8), B (Grade 10 - unlinked), C (Grade 8 - sibling of A)
  for (const stu of [
    { id: 'STD-ISO-A', rollNo: 'R-801', fullName: 'Ayesha Khan', grade: 'Grade 8', section: 'A', branchId: 'BR-MAIN', wingId: 'WNG-MAIN-GEN', feeAmount: 15000 },
    { id: 'STD-ISO-B', rollNo: 'R-1001', fullName: 'Bilal Ahmed', grade: 'Grade 10', section: 'A', branchId: 'BR-MAIN', wingId: 'WNG-MAIN-GEN', feeAmount: 20000 },
    { id: 'STD-ISO-C', rollNo: 'R-802', fullName: 'Zainab Khan', grade: 'Grade 8', section: 'B', branchId: 'BR-MAIN', wingId: 'WNG-MAIN-GEN', feeAmount: 15000 }
  ]) {
    const r = await jsonReq(baseUrl, 'POST', '/api/school/students', ownerHdrs, stu);
    assert.equal(r.status, 201, `failed creating ${stu.id}: ${JSON.stringify(r.data)}`);
  }

  // Seed 2 teachers + 1 staff + 1 admission
  const t1 = await jsonReq(baseUrl, 'POST', '/api/school/teachers', ownerHdrs, {
    id: 'TCH-ISO-1', empCode: 'EMP-801', name: 'Ms. Hina Tariq', subject: 'Mathematics',
    classes: 'Grade 8', cnic: '35202-1111111-1', basicSalary: 95000, salary: 'PKR 95,000'
  });
  assert.equal(t1.status, 201);
  const t2 = await jsonReq(baseUrl, 'POST', '/api/school/teachers', ownerHdrs, {
    id: 'TCH-ISO-2', empCode: 'EMP-802', name: 'Mr. Kamran Ali', subject: 'Physics',
    classes: 'Grade 10', cnic: '35202-2222222-2', basicSalary: 120000, salary: 'PKR 120,000'
  });
  assert.equal(t2.status, 201);
  const stf = await jsonReq(baseUrl, 'POST', '/api/school/staff', ownerHdrs, {
    id: 'STF-ISO-1', empCode: 'STF-01', name: 'Rashid Guard', roleTitle: 'Security',
    cnic: '35202-3333333-3', address: 'House 12 Lahore'
  });
  assert.equal(stf.status, 201);
  const adm = await jsonReq(baseUrl, 'POST', '/api/school/admissions', ownerHdrs, {
    applicant: 'New Applicant', appliedFor: 'Grade 9', fatherName: 'Father X', phone: '+923001112233'
  });
  assert.equal(adm.status, 201);

  // Seed fees, attendance, exams, results, homework, study materials, leaves, concessions, messages, payment transactions
  for (const fee of [
    { id: 'FEE-A', studentId: 'STD-ISO-A', studentName: 'Ayesha Khan', rollNo: 'R-801', grade: 'Grade 8', month: 'May 2026', total: 15000 },
    { id: 'FEE-B', studentId: 'STD-ISO-B', studentName: 'Bilal Ahmed', rollNo: 'R-1001', grade: 'Grade 10', month: 'May 2026', total: 20000 },
    { id: 'FEE-C', studentId: 'STD-ISO-C', studentName: 'Zainab Khan', rollNo: 'R-802', grade: 'Grade 8', month: 'May 2026', total: 15000 }
  ]) {
    assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/fees', ownerHdrs, fee)).status, 201);
  }
  for (const att of [
    { studentId: 'STD-ISO-A', rollNo: 'R-801', studentName: 'Ayesha Khan', grade: 'Grade 8', status: 'PRESENT', memberCategory: 'student', verificationMode: 'manual' },
    { studentId: 'STD-ISO-B', rollNo: 'R-1001', studentName: 'Bilal Ahmed', grade: 'Grade 10', status: 'ABSENT', memberCategory: 'student', verificationMode: 'manual' },
    { studentId: 'STD-ISO-C', rollNo: 'R-802', studentName: 'Zainab Khan', grade: 'Grade 8', status: 'PRESENT', memberCategory: 'student', verificationMode: 'manual' },
    { studentId: 'TCH-ISO-1', rollNo: 'EMP-801', studentName: 'Ms. Hina Tariq', grade: 'Mathematics', status: 'PRESENT', memberCategory: 'teacher', verificationMode: 'manual' },
    { studentId: 'TCH-ISO-2', rollNo: 'EMP-802', studentName: 'Mr. Kamran Ali', grade: 'Physics', status: 'PRESENT', memberCategory: 'teacher', verificationMode: 'manual' }
  ]) {
    const attRes = await jsonReq(baseUrl, 'POST', '/api/school/attendance', ownerHdrs, att);
    assert.ok(attRes.status === 200 || attRes.status === 201, `attendance seed failed: ${attRes.status}`);
  }
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/exams', ownerHdrs, { id: 'EX-8', title: 'Math Mid', grade: 'Grade 8', subject: 'Math' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/exams', ownerHdrs, { id: 'EX-10', title: 'Phys Mid', grade: 'Grade 10', subject: 'Physics' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/results', ownerHdrs, { id: 'RES-A', examId: 'EX-8', studentId: 'STD-ISO-A', rollNo: 'R-801', studentName: 'Ayesha Khan', grade: 'Grade 8', marksObtained: 92, totalMarks: 100 })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/results', ownerHdrs, { id: 'RES-B', examId: 'EX-10', studentId: 'STD-ISO-B', rollNo: 'R-1001', studentName: 'Bilal Ahmed', grade: 'Grade 10', marksObtained: 78, totalMarks: 100 })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/results', ownerHdrs, { id: 'RES-C', examId: 'EX-8', studentId: 'STD-ISO-C', rollNo: 'R-802', studentName: 'Zainab Khan', grade: 'Grade 8', marksObtained: 88, totalMarks: 100 })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/homework', ownerHdrs, { id: 'HW-8', title: 'Algebra Set', subject: 'Math', grade: 'Grade 8', description: 'Ch 4', dueDate: '2026-12-20' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/homework', ownerHdrs, { id: 'HW-10', title: 'Optics Lab', subject: 'Physics', grade: 'Grade 10', description: 'Ch 9', dueDate: '2026-12-20' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/study-materials', ownerHdrs, { title: 'G8 Notes', subject: 'Math', grade: 'Grade 8' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/study-materials', ownerHdrs, { title: 'G10 Notes', subject: 'Physics', grade: 'Grade 10' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/leaves', ownerHdrs, { childId: 'STD-ISO-A', childName: 'Ayesha Khan', fromDate: '2026-12-10', toDate: '2026-12-11', reason: 'Fever' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/leaves', ownerHdrs, { childId: 'STD-ISO-B', childName: 'Bilal Ahmed', fromDate: '2026-12-10', toDate: '2026-12-11', reason: 'Travel' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/concessions', ownerHdrs, { studentId: 'STD-ISO-A', rollNo: 'R-801', studentName: 'Ayesha Khan', grade: 'Grade 8' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/concessions', ownerHdrs, { studentId: 'STD-ISO-B', rollNo: 'R-1001', studentName: 'Bilal Ahmed', grade: 'Grade 10' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/messages', ownerHdrs, { childId: 'STD-ISO-A', studentName: 'Ayesha Khan', subject: 'Math query', message: 'Check homework' })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/messages', ownerHdrs, { childId: 'STD-ISO-B', studentName: 'Bilal Ahmed', subject: 'Private note', message: 'For Bilal only' })).status, 201);

  // Payment transactions for Student A and B
  const ptA = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions', ownerHdrs, {
    studentId: 'STD-ISO-A', rollNo: 'R-801', studentName: 'Ayesha Khan', grade: 'Grade 8', baseAmount: 15000, challanNo: 'CH-ISO-A', proofReference: 'REF-A'
  });
  assert.equal(ptA.status, 201);
  const ptB = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions', ownerHdrs, {
    studentId: 'STD-ISO-B', rollNo: 'R-1001', studentName: 'Bilal Ahmed', grade: 'Grade 10', baseAmount: 20000, challanNo: 'CH-ISO-B', proofReference: 'REF-B'
  });
  assert.equal(ptB.status, 201);

  // Provision real Argon2id accounts for Student A, Parent (A + C), Teacher 1 (Grade 8), Principal
  const pStu = await jsonReq(baseUrl, 'POST', '/api/school/portal-users', ownerHdrs, {
    fullName: 'Ayesha Khan', email: 'ayesha.student@school31.test', password: 'StudentPass!2026',
    schoolRole: 'student', linkedEntityId: 'STD-ISO-A', branchId: 'BR-MAIN'
  });
  assert.equal(pStu.status, 201);

  const pPar = await jsonReq(baseUrl, 'POST', '/api/school/portal-users', ownerHdrs, {
    fullName: 'Mrs. Khan', email: 'khan.parent@school31.test', password: 'ParentPass!2026',
    schoolRole: 'parent', linkedStudentIds: ['STD-ISO-A', 'STD-ISO-C'], branchId: 'BR-MAIN'
  });
  assert.equal(pPar.status, 201);

  const pTch = await jsonReq(baseUrl, 'POST', '/api/school/portal-users', ownerHdrs, {
    fullName: 'Ms. Hina Tariq', email: 'hina.teacher@school31.test', password: 'TeacherPass!2026',
    schoolRole: 'teacher', linkedEntityId: 'TCH-ISO-1', assignedClasses: ['Grade 8'], branchId: 'BR-MAIN'
  });
  assert.equal(pTch.status, 201);

  const pPri = await jsonReq(baseUrl, 'POST', '/api/school/portal-users', ownerHdrs, {
    fullName: 'Dr. Salman', email: 'salman.principal@school31.test', password: 'PrincipalPass!2026',
    schoolRole: 'principal', branchId: 'BR-MAIN'
  });
  assert.equal(pPri.status, 201);

  // Reject privileged role escalation
  const esc = await jsonReq(baseUrl, 'POST', '/api/school/portal-users', ownerHdrs, {
    fullName: 'Evil Admin', email: 'evil@school31.test', password: 'EvilPass!2026', schoolRole: 'super_admin'
  });
  assert.equal(esc.status, 403);
  assert.equal(esc.data.error, 'INVALID_OR_PRIVILEGED_PORTAL_ROLE');

  // Helper to login via real POST /api/auth/login
  const loginAs = async (email, password) => {
    const res = await jsonReq(baseUrl, 'POST', '/api/auth/login', {}, { email, password });
    assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.data)}`);
    assert.ok(res.data.token, 'expected signed session token');
    return { Authorization: `Bearer ${res.data.token}` };
  };

  const stuHdrs = await loginAs('ayesha.student@school31.test', 'StudentPass!2026');
  const parHdrs = await loginAs('khan.parent@school31.test', 'ParentPass!2026');
  const tchHdrs = await loginAs('hina.teacher@school31.test', 'TeacherPass!2026');
  const priHdrs = await loginAs('salman.principal@school31.test', 'PrincipalPass!2026');

  // 1. Role header spoofing rejected
  const spoof = await jsonReq(baseUrl, 'GET', '/api/school/students', { ...stuHdrs, 'x-user-role': 'owner' });
  assert.equal(spoof.status, 403);
  assert.equal(spoof.data.error, 'ROLE_SPOOFING_FORBIDDEN');

  // 2. Principal cannot provision another Principal
  const priEsc = await jsonReq(baseUrl, 'POST', '/api/school/portal-users', priHdrs, {
    fullName: 'Other Principal', email: 'p2@school31.test', password: 'PrincipalPass!2026', schoolRole: 'principal'
  });
  assert.equal(priEsc.status, 403);
  assert.equal(priEsc.data.error, 'OWNER_ONLY_FORBIDDEN');

  // 3. Student A row-level isolation
  const stuList = await jsonReq(baseUrl, 'GET', '/api/school/students', stuHdrs);
  assert.equal(stuList.status, 200);
  assert.deepEqual(stuList.data.students.map((s) => s.id), ['STD-ISO-A']);

  const stuFees = await jsonReq(baseUrl, 'GET', '/api/school/fees', stuHdrs);
  assert.deepEqual(stuFees.data.fees.map((f) => f.id), ['FEE-A']);

  const stuResults = await jsonReq(baseUrl, 'GET', '/api/school/results', stuHdrs);
  assert.deepEqual(stuResults.data.results.map((r) => r.id), ['RES-A']);

  const stuAtt = await jsonReq(baseUrl, 'GET', '/api/school/attendance', stuHdrs);
  assert.deepEqual(stuAtt.data.attendance.map((a) => a.studentId), ['STD-ISO-A']);

  const stuExams = await jsonReq(baseUrl, 'GET', '/api/school/exams', stuHdrs);
  assert.deepEqual(stuExams.data.exams.map((e) => e.id), ['EX-8']);

  const stuHw = await jsonReq(baseUrl, 'GET', '/api/school/homework', stuHdrs);
  assert.deepEqual(stuHw.data.homework.map((h) => h.id), ['HW-8']);

  const stuMat = await jsonReq(baseUrl, 'GET', '/api/school/study-materials', stuHdrs);
  assert.equal(stuMat.data.materials.length, 1);
  assert.equal(stuMat.data.materials[0].grade, 'Grade 8');

  const stuLeaves = await jsonReq(baseUrl, 'GET', '/api/school/leaves', stuHdrs);
  assert.deepEqual(stuLeaves.data.leaves.map((l) => l.childId), ['STD-ISO-A']);

  const stuConc = await jsonReq(baseUrl, 'GET', '/api/school/concessions', stuHdrs);
  assert.deepEqual(stuConc.data.concessions.map((c) => c.studentId), ['STD-ISO-A']);

  const stuMsgs = await jsonReq(baseUrl, 'GET', '/api/school/messages', stuHdrs);
  assert.deepEqual(stuMsgs.data.messages.map((m) => m.childId), ['STD-ISO-A']);

  const stuTx = await jsonReq(baseUrl, 'GET', '/api/school/payment-transactions', stuHdrs);
  assert.equal(stuTx.status, 200);
  assert.deepEqual(stuTx.data.transactions.map((tx) => tx.studentId), ['STD-ISO-A']);
  assert.equal(stuTx.data.summary.totalCount, 1);

  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/admissions', stuHdrs)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/portal-users', stuHdrs)).status, 403);

  // Student A cannot submit homework/leave/message/concession for Student B
  const badHwSub = await jsonReq(baseUrl, 'POST', '/api/school/homework/HW-8/submit', stuHdrs, {
    studentId: 'STD-ISO-B', studentName: 'Bilal Ahmed', answerText: 'Spoofed'
  });
  assert.equal(badHwSub.status, 403);
  assert.equal(badHwSub.data.error, 'ROW_SCOPE_FORBIDDEN');

  const badLeave = await jsonReq(baseUrl, 'POST', '/api/school/leaves', stuHdrs, {
    childId: 'STD-ISO-B', childName: 'Bilal Ahmed', fromDate: '2026-12-12', toDate: '2026-12-13', reason: 'Spoof'
  });
  assert.equal(badLeave.status, 403);

  const badPay = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions', stuHdrs, {
    studentId: 'STD-ISO-B', rollNo: 'R-1001', studentName: 'Bilal Ahmed', baseAmount: 1000, proofReference: 'SPOOF'
  });
  assert.equal(badPay.status, 403);

  // 4. Parent row-level isolation (linked to siblings A & C only, never B)
  const parStudents = await jsonReq(baseUrl, 'GET', '/api/school/students', parHdrs);
  assert.deepEqual(parStudents.data.students.map((s) => s.id).sort(), ['STD-ISO-A', 'STD-ISO-C']);

  const parFees = await jsonReq(baseUrl, 'GET', '/api/school/fees', parHdrs);
  assert.deepEqual(parFees.data.fees.map((f) => f.id).sort(), ['FEE-A', 'FEE-C']);

  const parResults = await jsonReq(baseUrl, 'GET', '/api/school/results', parHdrs);
  assert.deepEqual(parResults.data.results.map((r) => r.id).sort(), ['RES-A', 'RES-C']);

  const parProfile = await jsonReq(baseUrl, 'GET', '/api/school/my-portal-profile', parHdrs);
  assert.equal(parProfile.status, 200);
  assert.deepEqual(parProfile.data.profile.linkedStudentIds.sort(), ['STD-ISO-A', 'STD-ISO-C']);

  // 5. Teacher class-level isolation (Grade 8 only) & PII redaction
  const tchStudents = await jsonReq(baseUrl, 'GET', '/api/school/students', tchHdrs);
  assert.deepEqual(tchStudents.data.students.map((s) => s.id).sort(), ['STD-ISO-A', 'STD-ISO-C']);

  const tchAtt = await jsonReq(baseUrl, 'GET', '/api/school/attendance', tchHdrs);
  assert.deepEqual(tchAtt.data.attendance.map((a) => a.studentId).sort(), ['STD-ISO-A', 'STD-ISO-C', 'TCH-ISO-1']);

  const tchExams = await jsonReq(baseUrl, 'GET', '/api/school/exams', tchHdrs);
  assert.deepEqual(tchExams.data.exams.map((e) => e.id), ['EX-8']);

  // Teacher cannot post exam/result/attendance for unassigned Grade 10
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/exams', tchHdrs, { title: 'Rogue', grade: 'Grade 10', subject: 'Physics' })).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/results', tchHdrs, { studentId: 'STD-ISO-B', grade: 'Grade 10', marksObtained: 50, totalMarks: 100 })).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/admissions', tchHdrs, {})).status, 400); // validation still works for inquiries
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/admissions', tchHdrs)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/finance/monitoring', tchHdrs)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/payment-transactions', tchHdrs)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/fees', tchHdrs, { studentName: 'X' })).status, 403);

  // Teacher PII redaction: sees own full salary/CNIC, others redacted
  const tchList = await jsonReq(baseUrl, 'GET', '/api/school/teachers', tchHdrs);
  const selfT = tchList.data.teachers.find((x) => x.id === 'TCH-ISO-1');
  const otherT = tchList.data.teachers.find((x) => x.id === 'TCH-ISO-2');
  assert.equal(selfT.basicSalary, 95000);
  assert.equal(selfT.cnic, '35202-1111111-1');
  assert.equal(otherT.basicSalary, 0);
  assert.equal(otherT.salary, 'Protected');
  assert.equal(otherT.cnic, '');

  const staffForTch = await jsonReq(baseUrl, 'GET', '/api/school/staff', tchHdrs);
  assert.equal(staffForTch.data.staff[0].cnic, '');
  assert.equal(staffForTch.data.staff[0].address, '');

  // 6. Suspending portal user immediately revokes existing signed Bearer token
  const susp = await jsonReq(baseUrl, 'PATCH', `/api/school/portal-users/${pStu.data.user.userId}/status`, ownerHdrs, { status: 'suspended' });
  assert.equal(susp.status, 200);
  const revokedCall = await jsonReq(baseUrl, 'GET', '/api/school/students', stuHdrs);
  assert.equal(revokedCall.status, 403);
  assert.equal(revokedCall.data.code, 'ACCOUNT_DISABLED');
});
