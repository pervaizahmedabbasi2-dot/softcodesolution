import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'node:crypto';
import { createApp } from '../../server.js';
import { createTenantScopedFetch } from '../helpers/auth_test_helper.js';

let server;
let baseUrl;
let tempDir;
let sqliteDbPath;
let runtime;
const fetch = createTenantScopedFetch(() => runtime);

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-school-int-'));
  sqliteDbPath = path.join(tempDir, 'test_school.db');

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

test('School Business enforces strict multi-tenant isolation across students, teachers, admissions, fees, and workspaces', async () => {
  const tenantA = 'tenant-school-alpha';
  const tenantB = 'tenant-school-beta';

  const createStudentRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': tenantA,
      'x-user-role': 'owner'
    },
    body: JSON.stringify({
      fullName: 'Amina Farooq',
      grade: 'Grade 9',
      section: 'A',
      guardianName: 'Farooq Ahmed',
      guardianCnic: '35202-1112223-1',
      guardianEmail: 'farooq.alpha@campus.test',
      phone: '+92 300 5550199',
      address: 'House 42, Gulberg, Lahore',
      feeAmount: 21000,
      dueBakaya: 21000,
      feeStatus: 'PENDING'
    })
  });
  assert.equal(createStudentRes.status, 201);
  const createdStudent = (await createStudentRes.json()).student;
  assert.ok(createdStudent?.id);

  // Tenant A sees its student
  const listARes = await fetch(`${baseUrl}/api/school/students`, {
    headers: { 'x-tenant-id': tenantA }
  });
  assert.equal(listARes.status, 200);
  const listA = (await listARes.json()).students;
  assert.ok(listA.some((s) => s.id === createdStudent.id && s.fullName === 'Amina Farooq'));

  // Tenant B does NOT see Tenant A's student
  const listBRes = await fetch(`${baseUrl}/api/school/students`, {
    headers: { 'x-tenant-id': tenantB }
  });
  assert.equal(listBRes.status, 200);
  const listB = (await listBRes.json()).students;
  assert.equal(listB.some((s) => s.id === createdStudent.id), false, 'Tenant B must never read Tenant A students');

  // Tenant B cannot update or delete Tenant A's student (404)
  const crossPut = await fetch(`${baseUrl}/api/school/students/${createdStudent.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantB, 'x-user-role': 'owner' },
    body: JSON.stringify({ grade: 'Grade 10' })
  });
  assert.equal(crossPut.status, 404);

  const crossDel = await fetch(`${baseUrl}/api/school/students/${createdStudent.id}`, {
    method: 'DELETE',
    headers: { 'x-tenant-id': tenantB, 'x-user-role': 'owner' }
  });
  assert.equal(crossDel.status, 404);

  // Workspace isolation
  const saveWsA = await fetch(`${baseUrl}/api/school/workspace`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantA, 'x-user-role': 'owner' },
    body: JSON.stringify({ schoolName: 'Alpha Collegiate Academy', academicYear: '2026-27' })
  });
  assert.equal(saveWsA.status, 200);

  const wsARes = await fetch(`${baseUrl}/api/school/workspace`, { headers: { 'x-tenant-id': tenantA } });
  const wsBRes = await fetch(`${baseUrl}/api/school/workspace`, { headers: { 'x-tenant-id': tenantB } });
  assert.equal((await wsARes.json()).workspace?.schoolName, 'Alpha Collegiate Academy');
  assert.equal((await wsBRes.json()).workspace, null);
});

test('School PII fields are AES-256-GCM encrypted at rest in SQLite and decrypted on REST read', async () => {
  const tenantId = 'tenant-crypto-school';
  const createRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal' },
    body: JSON.stringify({
      fullName: 'Bilal Siddiqui',
      grade: 'Grade 6',
      guardianName: 'Usman Siddiqui',
      guardianCnic: '61101-7788990-3',
      guardianEmail: 'usman.siddiqui@parent.test',
      phone: '+92 333 7788990',
      address: 'Sector G-11/2, Islamabad',
      feeAmount: 16500
    })
  });
  assert.equal(createRes.status, 201);
  const { student } = await createRes.json();

  const rawRow = runtime.sqliteDb
    .prepare('SELECT full_name, guardian_name, guardian_cnic, guardian_email, phone, address FROM local_school_students WHERE id = ? AND tenant_id = ?')
    .get(student.id, tenantId);

  assert.ok(rawRow, 'Student row must exist in SQLite');
  assert.ok(rawRow.full_name.startsWith('enc:v2:') || rawRow.full_name.startsWith('enc:v1:'), 'full_name must be encrypted at rest');
  assert.ok(rawRow.guardian_name.startsWith('enc:v2:') || rawRow.guardian_name.startsWith('enc:v1:'), 'guardian_name must be encrypted at rest');
  assert.ok(rawRow.guardian_cnic.startsWith('enc:v2:') || rawRow.guardian_cnic.startsWith('enc:v1:'), 'guardian_cnic must be encrypted at rest');
  assert.ok(rawRow.guardian_email.startsWith('enc:v2:') || rawRow.guardian_email.startsWith('enc:v1:'), 'guardian_email must be encrypted at rest');
  assert.ok(rawRow.phone.startsWith('enc:v2:') || rawRow.phone.startsWith('enc:v1:'), 'phone must be encrypted at rest');
  assert.ok(rawRow.address.startsWith('enc:v2:') || rawRow.address.startsWith('enc:v1:'), 'address must be encrypted at rest');

  const getRes = await fetch(`${baseUrl}/api/school/students`, {
    headers: { 'x-tenant-id': tenantId }
  });
  const list = (await getRes.json()).students;
  const fetched = list.find((s) => s.id === student.id);
  assert.equal(fetched.fullName, 'Bilal Siddiqui');
  assert.equal(fetched.guardianName, 'Usman Siddiqui');
  assert.equal(fetched.guardianCnic, '61101-7788990-3');
  assert.equal(fetched.guardianEmail, 'usman.siddiqui@parent.test');
  assert.equal(fetched.phone, '+92 333 7788990');
  assert.equal(fetched.address, 'Sector G-11/2, Islamabad');
});

test('School API validates payloads cleanly and returns 400 for missing or negative fields', async () => {
  const tenantId = 'tenant-validation-check';
  const headers = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner' };

  const badStudent = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fullName: '', grade: '' })
  });
  assert.equal(badStudent.status, 400);

  const negFeeStudent = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fullName: 'Valid Name', grade: 'Grade 5', feeAmount: -500 })
  });
  assert.equal(negFeeStudent.status, 400);

  const badFee = await fetch(`${baseUrl}/api/school/fees`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ studentName: 'Valid', tuition: -100 })
  });
  assert.equal(badFee.status, 400);

  const badTeacher = await fetch(`${baseUrl}/api/school/teachers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Prof. Test', subject: 'Physics', basicSalary: -1000 })
  });
  assert.equal(badTeacher.status, 400);

  const badAdmission = await fetch(`${baseUrl}/api/school/admissions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ applicant: 'No Guardian Info' })
  });
  assert.equal(badAdmission.status, 400);

  const badResult = await fetch(`${baseUrl}/api/school/results`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ marksObtained: 120, totalMarks: 100 })
  });
  assert.equal(badResult.status, 400);
});

test('School RBAC blocks student, parent, and non-executive teacher mutations with 403 ROLE_FORBIDDEN', async () => {
  const tenantId = 'tenant-rbac-check';

  const studentCreateAttempt = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student' },
    body: JSON.stringify({ fullName: 'Blocked', grade: 'Grade 1' })
  });
  assert.equal(studentCreateAttempt.status, 403);
  assert.equal((await studentCreateAttempt.json()).error, 'ROLE_FORBIDDEN');

  const parentWorkspaceAttempt = await fetch(`${baseUrl}/api/school/workspace`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'parent' },
    body: JSON.stringify({ schoolName: 'Hijacked' })
  });
  assert.equal(parentWorkspaceAttempt.status, 403);

  const teacherPromoteAttempt = await fetch(`${baseUrl}/api/school/students/promote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'teacher' },
    body: JSON.stringify({ fromGrade: 'Grade 9', toGrade: 'Grade 10' })
  });
  assert.equal(teacherPromoteAttempt.status, 403);

  const teacherSalaryAttempt = await fetch(`${baseUrl}/api/school/teachers/salary/disburse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'teacher' },
    body: JSON.stringify({ teacherId: 't-1', month: 'April 2026' })
  });
  assert.equal(teacherSalaryAttempt.status, 403);
});

test('School workflows: Admission approve -> enrollment -> bulk challans -> fee collect -> promote -> SLC -> audit trail', async () => {
  const tenantId = 'tenant-workflow-e2e';
  const adminHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner' };

  // 1. Submit online admission application
  const admRes = await fetch(`${baseUrl}/api/school/admissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId },
    body: JSON.stringify({
      applicant: 'Zara Javed',
      appliedFor: 'Grade 7',
      fatherName: 'Javed Iqbal',
      phone: '+92 300 4411223',
      tuitionFee: 19500,
      discount: 1500,
      initialPaymentStatus: 'Pending'
    })
  });
  assert.equal(admRes.status, 201);
  const { admission } = await admRes.json();
  assert.equal(admission.status, 'Pending');

  // 2. Approve admission -> auto-enrolls student with pending balance
  const approveRes = await fetch(`${baseUrl}/api/school/admissions/${admission.id}/approve`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ remarks: 'Merit verified' })
  });
  assert.equal(approveRes.status, 200);
  const { student: enrolled } = await approveRes.json();
  assert.equal(enrolled.fullName, 'Zara Javed');
  assert.equal(enrolled.feeAmount, 18000);
  assert.equal(enrolled.feeStatus, 'PENDING');
  assert.equal(enrolled.dueBakaya, 18000);

  // 3. Bulk generate challans for Grade 7
  const bulkRes = await fetch(`${baseUrl}/api/school/fees/bulk-generate`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ month: 'May 2026', grades: ['Grade 7'], labFee: 1000 })
  });
  assert.equal(bulkRes.status, 200);
  const bulkJson = await bulkRes.json();
  assert.equal(bulkJson.count, 1);
  const challan = bulkJson.challans[0];
  assert.equal(challan.total, 19000);

  // 4. Collect generated challan -> settles fee & clears dueBakaya
  const collectRes = await fetch(`${baseUrl}/api/school/fees/collect`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ id: challan.id, studentId: enrolled.id, paymentMode: 'Meezan Bank Portal' })
  });
  assert.equal(collectRes.status, 200);
  const collectJson = await collectRes.json();
  assert.equal(collectJson.fee.status, 'PAID');

  const studentsAfterPay = (await (await fetch(`${baseUrl}/api/school/students`, {
    headers: { 'x-tenant-id': tenantId }
  })).json()).students;
  const refreshed = studentsAfterPay.find((s) => s.id === enrolled.id);
  assert.equal(refreshed.feeStatus, 'PAID');
  assert.equal(refreshed.dueBakaya, 0);

  // 5. Promote student to Grade 8
  const promoteRes = await fetch(`${baseUrl}/api/school/students/promote`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ studentIds: [enrolled.id], toGrade: 'Grade 8' })
  });
  assert.equal(promoteRes.status, 200);
  assert.equal((await promoteRes.json()).count, 1);

  // 6. Issue School Leaving Certificate (SLC) -> writes audit log
  const slcRes = await fetch(`${baseUrl}/api/school/students/slc`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ studentId: enrolled.id, reason: 'Family Relocation' })
  });
  assert.equal(slcRes.status, 200);
  const slcJson = await slcRes.json();
  assert.equal(slcJson.student.status, 'ALUMNI / SLC ISSUED');
  assert.ok(slcJson.student.slcSerial.startsWith('SLC-'));

  const auditRes = await fetch(`${baseUrl}/api/school/audit-logs`, {
    headers: { 'x-tenant-id': tenantId }
  });
  const auditLogs = (await auditRes.json()).logs;
  assert.ok(auditLogs.some((l) => l.entityId === slcJson.student.slcSerial));
});

test('Accountant 6th Role: RBAC isolation, challan + fee receipt collection, Principal fee intact, and Owner Daily Closing approval', async () => {
  const tenantId = 'tenant-accountant-rbac';
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner' };
  const accountantHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'accountant', 'x-user-name': 'Muhammad Rizwan' };
  const principalHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal', 'x-user-name': 'Dr. Tahir Malik' };

  // 1. Seed 2 students via Owner
  const st1 = (await (await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ fullName: 'Hammad Raza', grade: 'Grade 10', section: 'A', guardianName: 'Raza Khan', feeAmount: 25000, dueBakaya: 25000 })
  })).json()).student;
  const st2 = (await (await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ fullName: 'SanaTariq', grade: 'Grade 10', section: 'A', guardianName: 'Tariq Saeed', feeAmount: 25000, dueBakaya: 25000 })
  })).json()).student;

  // 2. Accountant generates fee challan & receives cash receipt (collectorRole: 'accountant')
  const challanRes = await fetch(`${baseUrl}/api/school/fees`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({ studentId: st1.id, studentName: st1.fullName, grade: st1.grade, month: 'November 2026', tuition: 25000, labFee: 2000 })
  });
  assert.equal(challanRes.status, 201);
  const { fee: accChallan } = await challanRes.json();
  assert.equal(accChallan.total, 27000);

  const accCollectRes = await fetch(`${baseUrl}/api/school/fees/collect`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({ id: accChallan.id, studentId: st1.id, paymentMode: 'Cash at Accountant Fee Counter' })
  });
  assert.equal(accCollectRes.status, 200);
  const accCollected = (await accCollectRes.json()).fee;
  assert.equal(accCollected.status, 'PAID');
  assert.equal(accCollected.collectorRole, 'accountant');

  // 3. Principal Desk fee collection still works & tags collectorRole: 'principal'
  const prinCollectRes = await fetch(`${baseUrl}/api/school/fees/collect`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({ studentId: st2.id, studentName: st2.fullName, grade: st2.grade, amount: 25000, paymentMode: 'Meezan Bank', resourceReference: 'PRIN-MEZN-11' })
  });
  assert.equal(prinCollectRes.status, 200);
  const prinCollected = (await prinCollectRes.json()).fee;
  assert.equal(prinCollected.status, 'PAID');
  assert.equal(prinCollected.collectorRole, 'principal');

  // 4. Accountant RBAC: blocked (403 ROLE_FORBIDDEN) on promote, SLC, salary disburse, delete fee, and owner verification
  const blockedPromote = await fetch(`${baseUrl}/api/school/students/promote`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({ studentIds: [st1.id], toGrade: 'Grade 11' })
  });
  assert.equal(blockedPromote.status, 403);
  assert.equal((await blockedPromote.json()).error, 'ROLE_FORBIDDEN');

  const blockedSlc = await fetch(`${baseUrl}/api/school/students/slc`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({ studentId: st1.id, reason: 'Transfer' })
  });
  assert.equal(blockedSlc.status, 403);

  const blockedSalary = await fetch(`${baseUrl}/api/school/teachers/salary/disburse`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({ teacherId: 'T-1', month: 'November 2026' })
  });
  assert.equal(blockedSalary.status, 403);

  const blockedDeleteFee = await fetch(`${baseUrl}/api/school/fees/${accChallan.id}`, {
    method: 'DELETE',
    headers: accountantHeaders
  });
  assert.equal(blockedDeleteFee.status, 403);

  // 5. Accountant submits Daily Closing (Rooznama) -> Pending Owner Review
  const closingRes = await fetch(`${baseUrl}/api/school/reconciliation`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      date: '2026-11-14',
      counterCashReceived: 27000,
      bankDepositedMeezan: 0,
      bankDepositedHBL: 0,
      onlineDigitalKuickPay: 0,
      principalCollected: 25000,
      openingVaultCash: 10000,
      pettyExpenses: 2000,
      bankDepositSlipNo: 'MEZN-DEP-7788',
      submittedByRole: 'accountant',
      cashierName: 'Muhammad Rizwan (Accountant / Fee Clerk)'
    })
  });
  assert.equal(closingRes.status, 201);
  const { reconciliation } = await closingRes.json();
  assert.equal(reconciliation.ownerApprovalStatus, 'Pending Owner Review');
  assert.equal(reconciliation.actualCollected, 27000);
  assert.equal(reconciliation.principalCollected, 25000);
  assert.equal(reconciliation.closingVaultCash, 35000);

  // Accountant cannot verify/approve their own Daily Closing
  const selfApprove = await fetch(`${baseUrl}/api/school/reconciliation/${reconciliation.id}/verify`, {
    method: 'PUT',
    headers: accountantHeaders,
    body: JSON.stringify({ ownerApprovalStatus: 'Verified & Approved by Owner' })
  });
  assert.equal(selfApprove.status, 403);

  // 6. School Owner reviews & approves the Daily Closing
  const ownerApproveRes = await fetch(`${baseUrl}/api/school/reconciliation/${reconciliation.id}/verify`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      ownerApprovalStatus: 'Verified & Approved by Owner',
      ownerRemarks: 'Vault cash and Meezan deposit slip verified.',
      approvedBy: 'School Owner Executive'
    })
  });
  assert.equal(ownerApproveRes.status, 200);
  const { reconciliation: approved } = await ownerApproveRes.json();
  assert.equal(approved.ownerApprovalStatus, 'Verified & Approved by Owner');
  assert.equal(approved.approvedBy, 'School Owner Executive');

  // Verify GET reconciliations + immutable audit logs
  const listRecsRes = await fetch(`${baseUrl}/api/school/reconciliation`, { headers: { 'x-tenant-id': tenantId } });
  assert.equal(listRecsRes.status, 200);
  const listRecs = (await listRecsRes.json()).reconciliations;
  assert.ok(listRecs.some((r) => r.id === reconciliation.id && r.ownerApprovalStatus === 'Verified & Approved by Owner'));

  const auditRes = await fetch(`${baseUrl}/api/school/audit-logs`, { headers: { 'x-tenant-id': tenantId } });
  const logs = (await auditRes.json()).logs;
  assert.ok(logs.some((l) => l.entityId === reconciliation.id && l.actionType === 'Owner Daily Closing Oversight'));
});

test('School Business: Owner Financial Monitoring, Partial Installments & Petty Cash Vouchers', async () => {
  const tenantId = `tenant-school-mon-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner' };
  const accountantHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'accountant' };
  const principalHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student' };

  // Seed 2 students with due balances
  const st1 = (await (await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ fullName: 'Bilal Ahmed', grade: 'Grade 9', section: 'A', guardianName: 'Ahmed Khan', feeAmount: 30000, dueBakaya: 30000 })
  })).json()).student;

  const st2 = (await (await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ fullName: 'Hira Fatima', grade: 'Grade 10', section: 'B', guardianName: 'Fatima Noor', feeAmount: 25000, dueBakaya: 25000 })
  })).json()).student;

  // 1. Accountant logs a Petty Cash Voucher; student is blocked (403)
  const blockedPetty = await fetch(`${baseUrl}/api/school/petty-vouchers`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({ category: 'Stationery', description: 'Unauthorized', amount: 500 })
  });
  assert.equal(blockedPetty.status, 403);

  const pettyRes = await fetch(`${baseUrl}/api/school/petty-vouchers`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      category: 'Stationery & Printing',
      description: 'Thermal Receipt Rolls',
      amount: 3500,
      paidTo: 'City Stationers',
      date: '2026-11-14'
    })
  });
  assert.equal(pettyRes.status, 201);
  const { voucher } = await pettyRes.json();
  assert.equal(voucher.amount, 3500);

  // 2. Accountant creates a challan and collects a PARTIAL installment
  const chRes = await fetch(`${baseUrl}/api/school/fees`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({ studentId: st1.id, studentName: st1.fullName, grade: st1.grade, month: 'November 2026', tuition: 30000, labFee: 0 })
  });
  assert.equal(chRes.status, 201);
  const { fee: ch1 } = await chRes.json();

  const partialCollectRes = await fetch(`${baseUrl}/api/school/fees/collect`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      id: ch1.id,
      studentId: st1.id,
      amount: 12000,
      partialPayment: true,
      paymentMode: 'Cash at Accountant Fee Counter',
      notes: 'First installment paid at fee counter'
    })
  });
  assert.equal(partialCollectRes.status, 200);
  const partialFee = (await partialCollectRes.json()).fee;
  assert.equal(partialFee.status, 'PARTIAL');
  assert.equal(partialFee.paidAmount, 12000);
  assert.equal(partialFee.collectorRole, 'accountant');

  // Principal collects full fee for st2 via Meezan Bank
  const prinRes = await fetch(`${baseUrl}/api/school/fees/collect`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({
      studentId: st2.id,
      studentName: st2.fullName,
      grade: st2.grade,
      amount: 25000,
      paymentMode: 'Meezan Bank Challan',
      resourceReference: 'MEZN-9981'
    })
  });
  assert.equal(prinRes.status, 200);

  // 3. Student cannot read Owner Financial Monitoring endpoint (403)
  const blockedMon = await fetch(`${baseUrl}/api/school/finance/monitoring?days=14`, { headers: studentHeaders });
  assert.equal(blockedMon.status, 403);

  // 4. Owner fetches aggregated real-time Financial Monitoring metrics
  const monRes = await fetch(`${baseUrl}/api/school/finance/monitoring?days=14`, { headers: ownerHeaders });
  assert.equal(monRes.status, 200);
  const { summary } = await monRes.json();

  assert.equal(summary.collectorBreakdown.accountantCollected, 12000);
  assert.equal(summary.collectorBreakdown.principalCollected, 25000);
  assert.equal(summary.cashFlow.grossRevenue, 37000);
  assert.equal(summary.cashFlow.pettyExpensesOutflow, 3500);
  assert.equal(summary.channelMix.cash, 12000);
  assert.equal(summary.channelMix.meezan, 25000);
  assert.equal(summary.pendingDues.totalDueBakaya, 18000); // st1 remaining 30000 - 12000 = 18000, st2 = 0
  assert.ok(Array.isArray(summary.pendingDues.byGrade) && summary.pendingDues.byGrade.some(g => g.grade === 'Grade 9' && g.dueAmount === 18000));
  assert.ok(Array.isArray(summary.dailyRevenueSeries) && summary.dailyRevenueSeries.length >= 1);
  assert.ok(Array.isArray(summary.pettyVouchers) && summary.pettyVouchers.some(v => v.id === voucher.id));
});

test('School Business: Multi-Category Face Verification Attendance (Student, Teacher, Staff) & Owner Access Control', async () => {
  const tenantId = `tenant-school-face-${Date.now()}`;
  const tenantOther = `tenant-school-other-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner' };
  const principalHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal' };
  const teacherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'teacher' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student' };

  // 1. Staff CRUD + tenant isolation + compliance fields
  const staffCreateRes = await fetch(`${baseUrl}/api/school/staff`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      name: 'Tariq Gatekeeper',
      fatherName: 'Haji Munir Ahmed',
      cnic: '42101-7766554-1',
      passportNo: 'PK9988771',
      nationality: 'Pakistani',
      gender: 'Male',
      emergencyContact: '+92 300 9988776',
      address: 'Block 6, Gulshan-e-Iqbal, Karachi',
      roleTitle: 'Main Gate Officer',
      department: 'Security',
      phone: '+92 300 1122334',
      shift: 'Morning',
      liteEnabled: true
    })
  });
  assert.equal(staffCreateRes.status, 201);
  const { staff: createdStaff } = await staffCreateRes.json();
  assert.ok(createdStaff?.id);
  assert.equal(createdStaff.fatherName, 'Haji Munir Ahmed');
  assert.equal(createdStaff.cnic, '42101-7766554-1');
  assert.equal(createdStaff.passportNo, 'PK9988771');

  const staffOtherRes = await fetch(`${baseUrl}/api/school/staff`, {
    headers: { 'x-tenant-id': tenantOther }
  });
  const staffOther = (await staffOtherRes.json()).staff;
  assert.equal(staffOther.some((s) => s.id === createdStaff.id), false, 'Staff must be isolated by tenant');

  // 1b. Principal CRUD + tenant isolation + RBAC + compliance fields
  const blockedPriCreate = await fetch(`${baseUrl}/api/school/principals`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({ name: 'Unauthorized Teacher', phone: '+92 300 0000001' })
  });
  assert.equal(blockedPriCreate.status, 403);

  const priCreateRes = await fetch(`${baseUrl}/api/school/principals`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      name: 'Prof. Zahid Mehmood',
      fatherName: 'Mehmood Alam',
      cnic: '42201-3344556-7',
      nationality: 'Pakistani',
      gender: 'Male',
      roleTitle: 'Campus Principal',
      department: 'Executive Directorate',
      phone: '+92 300 5544332',
      email: 'zahid@campus.edu.pk',
      shift: 'Full Day (07:30 AM - 03:30 PM)',
      liteEnabled: true
    })
  });
  assert.equal(priCreateRes.status, 201);
  const { principal: createdPrincipal } = await priCreateRes.json();
  assert.ok(createdPrincipal?.id);
  assert.equal(createdPrincipal.cnic, '42201-3344556-7');
  assert.equal(createdPrincipal.fatherName, 'Mehmood Alam');

  const priUpdateRes = await fetch(`${baseUrl}/api/school/principals/${createdPrincipal.id}`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({ roleTitle: 'Senior Principal' })
  });
  assert.equal(priUpdateRes.status, 200);
  const { principal: updatedPrincipal } = await priUpdateRes.json();
  assert.equal(updatedPrincipal.roleTitle, 'Senior Principal');

  const priOtherRes = await fetch(`${baseUrl}/api/school/principals`, {
    headers: { 'x-tenant-id': tenantOther }
  });
  const priOther = (await priOtherRes.json()).principals;
  assert.equal(priOther.some((p) => p.id === createdPrincipal.id), false, 'Principals must be isolated by tenant');

  const blockedPriDelete = await fetch(`${baseUrl}/api/school/principals/${createdPrincipal.id}`, {
    method: 'DELETE',
    headers: principalHeaders
  });
  assert.equal(blockedPriDelete.status, 403);

  // 2. Owner-only policy governance (principal, teacher, student blocked)
  for (const hdr of [principalHeaders, teacherHeaders, studentHeaders]) {
    const forbidden = await fetch(`${baseUrl}/api/school/attendance/policy`, {
      method: 'PUT',
      headers: hdr,
      body: JSON.stringify({ verificationMode: 'lite', liteModeEnabled: true })
    });
    assert.equal(forbidden.status, 403);
    assert.equal((await forbidden.json()).error, 'ROLE_FORBIDDEN');
  }

  // Manual & face_camera attendance by student are BOTH blocked (403 ROLE_FORBIDDEN) until Owner enables student self check-in
  const blockedManualSelf = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      studentId: 'STD-SELF-1',
      studentName: 'Self Student',
      memberCategory: 'student',
      verificationMode: 'manual',
      confidenceScore: 0,
      status: 'Present'
    })
  });
  assert.equal(blockedManualSelf.status, 403);
  assert.equal((await blockedManualSelf.json()).error, 'ROLE_FORBIDDEN');

  const blockedCameraSelf = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      studentId: 'STD-SELF-0',
      studentName: 'Self Student Open',
      memberCategory: 'student',
      verificationMode: 'face_camera',
      confidenceScore: 88,
      status: 'Present'
    })
  });
  assert.equal(blockedCameraSelf.status, 403);
  assert.equal((await blockedCameraSelf.json()).error, 'ROLE_FORBIDDEN');

  // Strict category & role toggle enforcement: Owner limits Principal to Students ONLY
  const studentsOnlyPolicyRes = await fetch(`${baseUrl}/api/school/attendance/policy`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      roleAccess: {
        principal: {
          enabled: true,
          canScanStudents: true,
          canScanTeachers: false,
          canScanStaff: false,
          canScanPrincipal: false,
          canEnrollFaces: true,
          liteModeAllowed: true,
          manualFallbackAllowed: false,
          canExportReports: true,
          selfCheckInEnabled: false
        }
      }
    })
  });
  assert.equal(studentsOnlyPolicyRes.status, 200);

  const priAllowedStuRes = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({
      studentId: 'STD-PRI-OK',
      studentName: 'Student By Principal',
      memberCategory: 'student',
      verificationMode: 'face_camera',
      confidenceScore: 91,
      status: 'Present'
    })
  });
  assert.equal(priAllowedStuRes.status, 200);

  const priBlockedTchRes = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({
      studentId: 'TCH-99',
      studentName: 'Prof. Imran',
      memberCategory: 'teacher',
      verificationMode: 'face_camera',
      confidenceScore: 93,
      status: 'Present'
    })
  });
  assert.equal(priBlockedTchRes.status, 403);
  assert.equal((await priBlockedTchRes.json()).error, 'ROLE_FORBIDDEN');

  // Owner revokes Principal attendance access completely -> even student verification is 403
  const revokePriPolicyRes = await fetch(`${baseUrl}/api/school/attendance/policy`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      roleAccess: {
        principal: {
          enabled: false,
          canScanStudents: true,
          canScanTeachers: false,
          canScanStaff: false,
          canScanPrincipal: false,
          canEnrollFaces: false,
          liteModeAllowed: true,
          manualFallbackAllowed: false,
          canExportReports: false,
          selfCheckInEnabled: false
        }
      }
    })
  });
  assert.equal(revokePriPolicyRes.status, 200);

  const priRevokedStuRes = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({
      studentId: 'STD-PRI-REV',
      studentName: 'Student Blocked',
      memberCategory: 'student',
      verificationMode: 'face_camera',
      confidenceScore: 92,
      status: 'Present'
    })
  });
  assert.equal(priRevokedStuRes.status, 403);
  assert.equal((await priRevokedStuRes.json()).error, 'ROLE_FORBIDDEN');

  // Owner enables Lite mode, fills lighting boost & grants Principal and Student permissions per policy
  const savePolicyRes = await fetch(`${baseUrl}/api/school/attendance/policy`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      verificationMode: 'lite',
      liteModeEnabled: true,
      cameraFillLightEnabled: true,
      fillLightColor: 'bright',
      confidenceThreshold: 76,
      liteConfidenceThreshold: 62,
      scheduledStartTime: '08:00',
      roleAccess: {
        principal: { enabled: true, canScanStudents: true, canScanTeachers: true, canScanStaff: true, canScanPrincipal: false, canEnrollFaces: true, liteModeAllowed: true, manualFallbackAllowed: false, canExportReports: true, selfCheckInEnabled: false },
        teacher: { enabled: true, canScanStudents: true, canScanTeachers: false, canScanStaff: false, canScanPrincipal: false, canEnrollFaces: true, liteModeAllowed: true, manualFallbackAllowed: false, canExportReports: true, selfCheckInEnabled: false },
        staff: { enabled: true, canScanStudents: true, canScanTeachers: true, canScanStaff: true, canScanPrincipal: false, canEnrollFaces: false, liteModeAllowed: true, manualFallbackAllowed: false, canExportReports: false, selfCheckInEnabled: false },
        student: { enabled: true, canScanStudents: false, canScanTeachers: false, canScanStaff: false, canScanPrincipal: false, canEnrollFaces: false, liteModeAllowed: true, manualFallbackAllowed: false, canExportReports: false, selfCheckInEnabled: true }
      }
    })
  });
  assert.equal(savePolicyRes.status, 200);
  const { policy: savedPolicy } = await savePolicyRes.json();
  assert.equal(savedPolicy.verificationMode, 'lite');
  assert.equal(savedPolicy.scheduledStartTime, '08:00');
  assert.equal(savedPolicy.roleAccess.student.selfCheckInEnabled, true);

  // 3. Separate face profile registration for student, teacher, staff, principal
  const descriptorSample = Array.from({ length: 72 }, (_, idx) => Number(((idx % 9) * 0.05).toFixed(4)));
  for (const member of [
    { memberId: 'STD-SELF-1', memberCategory: 'student', memberName: 'Self Student', memberCode: 'SCH-01', gradeOrDept: 'Class 10-A' },
    { memberId: 'TCH-99', memberCategory: 'teacher', memberName: 'Prof. Imran', memberCode: 'TCH-99', gradeOrDept: 'Physics' },
    { memberId: createdStaff.id, memberCategory: 'staff', memberName: createdStaff.name, memberCode: createdStaff.empCode, gradeOrDept: 'Security' },
    { memberId: createdPrincipal.id, memberCategory: 'principal', memberName: createdPrincipal.name, memberCode: createdPrincipal.empCode, gradeOrDept: 'Executive Directorate' }
  ]) {
    const enrollRes = await fetch(`${baseUrl}/api/school/attendance/face-profiles`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        ...member,
        faceDescriptor: descriptorSample,
        faceHash: `FACE-${member.memberId}`,
        qualityScore: 91,
        liteEnabled: true
      })
    });
    assert.equal(enrollRes.status, 201);
  }

  const staffProfilesRes = await fetch(`${baseUrl}/api/school/attendance/face-profiles?category=staff`, { headers: ownerHeaders });
  assert.equal(staffProfilesRes.status, 200);
  const staffProfiles = (await staffProfilesRes.json()).profiles;
  assert.equal(staffProfiles.length, 1);
  assert.equal(staffProfiles[0].memberId, createdStaff.id);

  const priAfterEnrollRes = await fetch(`${baseUrl}/api/school/principals`, { headers: ownerHeaders });
  assert.equal(priAfterEnrollRes.status, 200);
  const priListAfter = (await priAfterEnrollRes.json()).principals;
  const enrolledPri = priListAfter.find((p) => p.id === createdPrincipal.id);
  assert.equal(enrolledPri?.faceEnrolled, true, 'Enrolling principal face profile should mark faceEnrolled = true');

  // 4. Category-separated face verification attendance logs + late arrival duration tracking
  const stuCheckIn = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      studentId: 'STD-SELF-1',
      studentName: 'Self Student',
      rollNo: 'SCH-01',
      grade: 'Class 10-A',
      memberCategory: 'student',
      verificationMode: 'face_camera_lite',
      confidenceScore: 89.4,
      verifiedBy: 'Self Student Camera',
      checkInTime: '08:42',
      scheduledStartTime: '08:00',
      punchType: 'IN',
      status: 'Late',
      remarks: 'Traffic delay'
    })
  });
  assert.equal(stuCheckIn.status, 200);
  const stuCheckInJson = await stuCheckIn.json();
  assert.equal(stuCheckInJson.record.lateMinutes, 42);
  assert.equal(stuCheckInJson.record.lateByLabel, '+42m late');
  assert.equal(stuCheckInJson.record.scheduledStartTime, '08:00');
  assert.equal(stuCheckInJson.record.checkInTime, '08:42');

  const stuAttRes = await fetch(`${baseUrl}/api/school/attendance?category=student`, { headers: ownerHeaders });
  assert.equal(stuAttRes.status, 200);
  const stuAttList = (await stuAttRes.json()).attendance;
  const lateStuLog = stuAttList.find((row) => row.studentId === 'STD-SELF-1');
  assert.equal(lateStuLog?.lateMinutes, 42);
  assert.equal(lateStuLog?.lateByLabel, '+42m late');
  assert.equal(lateStuLog?.remarks, 'Traffic delay');

  const tchCheckIn = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({
      studentId: 'TCH-99',
      studentName: 'Prof. Imran',
      rollNo: 'TCH-99',
      grade: 'Physics',
      memberCategory: 'teacher',
      verificationMode: 'face_camera',
      confidenceScore: 94.2,
      verifiedBy: 'Principal Terminal',
      checkInTime: '07:54',
      scheduledStartTime: '08:00',
      punchType: 'IN',
      status: 'Present'
    })
  });
  assert.equal(tchCheckIn.status, 200);
  const tchCheckInJson = await tchCheckIn.json();
  assert.equal(tchCheckInJson.record.lateMinutes, -6);
  assert.equal(tchCheckInJson.record.lateByLabel, 'Early 6m');

  const stfCheckIn = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      studentId: createdStaff.id,
      studentName: createdStaff.name,
      rollNo: createdStaff.empCode,
      grade: 'Security',
      memberCategory: 'staff',
      verificationMode: 'face_camera_lite',
      confidenceScore: 87.1,
      verifiedBy: 'Owner Terminal',
      status: 'Present'
    })
  });
  assert.equal(stfCheckIn.status, 200);

  const staffAttRes = await fetch(`${baseUrl}/api/school/attendance?category=staff`, { headers: ownerHeaders });
  assert.equal(staffAttRes.status, 200);
  const staffAtt = (await staffAttRes.json()).attendance;
  assert.equal(staffAtt.length, 1);
  assert.equal(staffAtt[0].memberCategory, 'staff');
  assert.equal(staffAtt[0].confidenceScore, 87.1);

  const priCheckIn = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      studentId: createdPrincipal.id,
      studentName: createdPrincipal.name,
      rollNo: createdPrincipal.empCode,
      grade: 'Executive Directorate',
      memberCategory: 'principal',
      verificationMode: 'face_camera_lite',
      confidenceScore: 95.3,
      verifiedBy: 'Owner Gate Terminal',
      status: 'Present'
    })
  });
  assert.equal(priCheckIn.status, 200);

  const priAttRes = await fetch(`${baseUrl}/api/school/attendance?category=principal`, { headers: ownerHeaders });
  assert.equal(priAttRes.status, 200);
  const priAtt = (await priAttRes.json()).attendance;
  assert.equal(priAtt.length, 1);
  assert.equal(priAtt[0].memberCategory, 'principal');
  assert.equal(priAtt[0].confidenceScore, 95.3);
});

test('School Table & Form Customization: Canonical Mirroring, Strict Owner RBAC, Portal Input Submission & Full DB CRUD/Delete', async () => {
  const tenantId = `tenant-table-schema-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner', 'x-user-name': 'Owner Executive' };
  const principalHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal', 'x-user-name': 'Dr. Tariq' };
  const teacherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'teacher', 'x-user-name': 'Ms. Ayesha' };
  const accountantHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'accountant', 'x-user-name': 'Mr. Bilal' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student', 'x-user-name': 'Zain Ali' };
  const parentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'parent', 'x-user-name': 'Mrs. Ali' };

  // 1. Strict Owner RBAC: non-owner portals MUST be blocked (403) from customizing schema/columns
  for (const hdr of [principalHeaders, teacherHeaders, accountantHeaders, studentHeaders, parentHeaders]) {
    const blockedPut = await fetch(`${baseUrl}/api/school/table-schemas/principal_master_students`, {
      method: 'PUT',
      headers: hdr,
      body: JSON.stringify({
        customTitle: 'Hijacked Title',
        customColumns: [{ id: 'col_hack', label: 'Hack', type: 'text', defaultValue: '' }]
      })
    });
    assert.equal(blockedPut.status, 403);
    assert.equal((await blockedPut.json()).error, 'OWNER_ONLY_FORBIDDEN');
  }

  // 2. Owner adds custom title, custom columns (including an accidental extra column), hidden & renamed columns
  // Target table alias 'principal_master_students' -> resolves to canonical family 'students_master'
  const saveSchemaRes = await fetch(`${baseUrl}/api/school/table-schemas/principal_master_students`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      customTitle: 'Verified Campus Students & House Allocation',
      hiddenColumns: [3],
      hiddenColumnLabels: ['Emergency Contact'],
      renamedHeaders: { 1: 'Scholar Name & Class' },
      renamedHeadersByLabel: { 'Student Name & Class': 'Scholar Name & Class' },
      customColumns: [
      {
        id: 'col_house',
        label: 'Campus House',
        type: 'select',
        defaultValue: 'Iqbal',
        options: ['Iqbal', 'Jinnah', 'Sir Syed'],
        insertAfterColumn: 'built:Guardian',
        insertAfterFormField: 'stu_identity'
      },
      {
        id: 'col_accidental',
        label: 'Extra Wrong Column',
        type: 'text',
        defaultValue: '',
        insertAfterColumn: 'custom:col_house',
        insertAfterFormField: '__first__'
      }
    ]
    })
  });
  assert.equal(saveSchemaRes.status, 200);
  const savedJson = await saveSchemaRes.json();
  assert.equal(savedJson.tableId, 'students_master');
  assert.equal(savedJson.schema.customTitle, 'Verified Campus Students & House Allocation');
  assert.equal(savedJson.schema.customColumns.length, 2);
  assert.equal(savedJson.schema.customColumns[0].insertAfterColumn, 'built:Guardian');
  assert.equal(savedJson.schema.customColumns[0].insertAfterFormField, 'stu_identity');
  assert.equal(savedJson.schema.customColumns[1].insertAfterColumn, 'custom:col_house');
  assert.equal(savedJson.schema.customColumns[1].insertAfterFormField, '__first__');

  // 3. Cross-portal mirroring: Principal, Teacher, Accountant all read the same canonical schema
  const getSchemasRes = await fetch(`${baseUrl}/api/school/table-schemas`, { headers: principalHeaders });
  assert.equal(getSchemasRes.status, 200);
  const { schemas } = await getSchemasRes.json();
  assert.ok(schemas.students_master, 'Canonical students_master must exist');
  assert.equal(schemas.students_master.customTitle, 'Verified Campus Students & House Allocation');
  assert.deepEqual(schemas.students_master.hiddenColumnLabels, ['Emergency Contact']);
  assert.equal(schemas.students_master.renamedHeadersByLabel['Student Name & Class'], 'Scholar Name & Class');
  assert.equal(schemas.students_master.customColumns[0].insertAfterColumn, 'built:Guardian');
  assert.equal(schemas.students_master.customColumns[0].insertAfterFormField, 'stu_identity');

  // 4. Non-owner portal submits form custom input & row values into synced table (work form submission)
  const portalSubmitRes = await fetch(`${baseUrl}/api/school/table-schemas/owner_students_roster/rows`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      rows: [
        {
          rowKey: 'STU-9001',
          rowLabel: 'Hamza Khan',
          insertAfterRowKey: 'after:ADM-101',
          values: { col_house: 'Jinnah', col_accidental: 'temp mistake' }
        }
      ],
      cells: [
        { rowKey: 'STU-9001', colId: 'col_house', value: 'Jinnah' },
        { rowKey: 'STU-9001', colId: 'col_accidental', value: 'temp mistake' }
      ]
    })
  });
  assert.equal(portalSubmitRes.status, 201);
  const afterPortalSubmit = (await portalSubmitRes.json()).schema;
  assert.equal(afterPortalSubmit.customCells['STU-9001']?.col_house, 'Jinnah');
  assert.equal(afterPortalSubmit.cellMeta?.['STU-9001']?.col_house?.submittedByRole, 'teacher');
  const submittedRow = afterPortalSubmit.customRows.find((r) => r.rowKey === 'STU-9001');
  assert.equal(submittedRow?.insertAfterRowKey, 'after:ADM-101');
  assert.equal(submittedRow?.values?.__insertAfterRowKey, undefined, 'Internal placement marker must not leak into row values');

  // 5. Strict Owner RBAC: Teacher / Accountant / Principal CANNOT edit/delete submitted rows, cells, or columns
  const teacherEditRow = await fetch(`${baseUrl}/api/school/table-schemas/students_master/rows/STU-9001`, {
    method: 'PUT',
    headers: teacherHeaders,
    body: JSON.stringify({ values: { col_house: 'Sir Syed' } })
  });
  assert.equal(teacherEditRow.status, 403);

  const accountantDeleteCol = await fetch(`${baseUrl}/api/school/table-schemas/students_master/columns/col_accidental`, {
    method: 'DELETE',
    headers: accountantHeaders
  });
  assert.equal(accountantDeleteCol.status, 403);

  // 6. Owner edits submitted row values & placement + deletes accidental column -> purges column + cell values from SQLite
  const ownerEditRowRes = await fetch(`${baseUrl}/api/school/table-schemas/students_master/rows/STU-9001`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      rowLabel: 'Hamza Khan (Updated)',
      insertAfterRowKey: '__first__',
      values: { col_house: 'Sir Syed', col_accidental: 'temp mistake' }
    })
  });
  assert.equal(ownerEditRowRes.status, 200);
  const afterOwnerEditRow = (await ownerEditRowRes.json()).schema;
  assert.equal(afterOwnerEditRow.customCells['STU-9001']?.col_house, 'Sir Syed');
  const updatedRow = afterOwnerEditRow.customRows.find((r) => r.rowKey === 'STU-9001');
  assert.equal(updatedRow?.insertAfterRowKey, '__first__');
  assert.equal(updatedRow?.values?.__insertAfterRowKey, undefined, 'Internal placement marker must not leak after row update');

  // Confirm GET /table-schemas preserves updated insertAfterRowKey without leaking __insertAfterRowKey
  const getAfterEditRes = await fetch(`${baseUrl}/api/school/table-schemas`, { headers: principalHeaders });
  assert.equal(getAfterEditRes.status, 200);
  const fetchedRow = (await getAfterEditRes.json()).schemas.students_master.customRows.find((r) => r.rowKey === 'STU-9001');
  assert.equal(fetchedRow?.insertAfterRowKey, '__first__');
  assert.equal(fetchedRow?.values?.__insertAfterRowKey, undefined);

  const delColRes = await fetch(`${baseUrl}/api/school/table-schemas/students_master/columns/col_accidental`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(delColRes.status, 200);
  const afterDelCol = (await delColRes.json()).schema;
  assert.equal(afterDelCol.customColumns.some((c) => c.id === 'col_accidental'), false);
  assert.equal(afterDelCol.customCells['STU-9001']?.col_accidental, undefined);

  // Verify SQLite cell deletion directly
  const remainingWrongCell = runtime.sqliteDb
    .prepare('SELECT * FROM local_school_table_cells WHERE tenant_id = ? AND table_id = ? AND col_id = ?')
    .get(tenantId, 'students_master', 'col_accidental');
  assert.equal(remainingWrongCell, undefined, 'Deleted column cells must be purged from SQLite');

  // 7. Owner deletes individual cell value & deletes custom row
  const delCellRes = await fetch(`${baseUrl}/api/school/table-schemas/students_master/cells/STU-9001/col_house`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(delCellRes.status, 200);
  assert.equal((await delCellRes.json()).schema.customCells['STU-9001']?.col_house, undefined);

  const delRowRes = await fetch(`${baseUrl}/api/school/table-schemas/students_master/rows/STU-9001`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(delRowRes.status, 200);
  assert.equal((await delRowRes.json()).schema.customRows.length, 0);

  // 7.5 Owner hides built-in form fields on owner_admissions -> persisted in SQLite and returned in GET /table-schemas
  const putFormHiddenRes = await fetch(`${baseUrl}/api/school/table-schemas/owner_admissions`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      customTitle: 'Admissions & Enrollment Applications',
      hiddenFormFields: ['adm_blood', 'adm_email'],
      customColumns: [
        {
          id: 'col_transport',
          label: 'Transport Route',
          type: 'text',
          defaultValue: '',
          insertAfterFormField: 'adm_phone',
          scope: 'form'
        }
      ]
    })
  });
  assert.equal(putFormHiddenRes.status, 200);
  const savedAdmSchema = (await putFormHiddenRes.json()).schema;
  assert.deepEqual(savedAdmSchema.hiddenFormFields, ['adm_blood', 'adm_email']);

  const verifyFormHiddenRes = await fetch(`${baseUrl}/api/school/table-schemas`, { headers: principalHeaders });
  assert.equal(verifyFormHiddenRes.status, 200);
  const fetchedAdmSchema = (await verifyFormHiddenRes.json()).schemas?.owner_admissions;
  assert.deepEqual(fetchedAdmSchema?.hiddenFormFields, ['adm_blood', 'adm_email']);
  assert.equal(fetchedAdmSchema?.customColumns?.[0]?.insertAfterFormField, 'adm_phone');

  // 8. Owner deletes custom schema completely -> disappears from SQLite
  const delSchemaRes = await fetch(`${baseUrl}/api/school/table-schemas/students_master`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(delSchemaRes.status, 200);
  const finalSchemasRes = await fetch(`${baseUrl}/api/school/table-schemas`, { headers: ownerHeaders });
  assert.equal((await finalSchemasRes.json()).schemas.students_master, undefined);

  // 9. Lesson plan deletion enforces Owner-only RBAC and deletes from SQLite
  const createPlanRes = await fetch(`${baseUrl}/api/school/lesson-plans`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      teacherName: 'Ms. Ayesha',
      subject: 'Mathematics',
      grade: 'Grade 9',
      topic: 'Quadratic Equations',
      objectives: 'Solve by factoring',
      weekStart: '2026-11-16'
    })
  });
  assert.equal(createPlanRes.status, 201);
  const createdPlan = (await createPlanRes.json()).lessonPlan;
  assert.ok(createdPlan?.id);

  const teacherDelPlan = await fetch(`${baseUrl}/api/school/lesson-plans/${createdPlan.id}`, {
    method: 'DELETE',
    headers: teacherHeaders
  });
  assert.equal(teacherDelPlan.status, 403);

  const ownerDelPlan = await fetch(`${baseUrl}/api/school/lesson-plans/${createdPlan.id}`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(ownerDelPlan.status, 200);
});

test('School Events, Principal Forms, Exam Schedules & Non-Owner Workspace Guard: Owner-only Customization + Cross-Portal Sync & Submission', async () => {
  const tenantId = `tenant-forms-sync-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner', 'x-user-name': 'Owner Executive' };
  const principalHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal', 'x-user-name': 'Dr. Tariq' };
  const teacherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'teacher', 'x-user-name': 'Ms. Ayesha' };
  const accountantHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'accountant', 'x-user-name': 'Mr. Bilal' };

  // 1. Owner adds custom fields on events_calendar, principal_inspections, and owner_exams
  const putEventSchema = await fetch(`${baseUrl}/api/school/table-schemas/events_calendar`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      customTitle: 'Campus Events & Gala Planner',
      hiddenFormFields: ['ev_guest'],
      customColumns: [
        {
          id: 'col_event_sponsor',
          label: 'Primary Sponsor',
          type: 'text',
          defaultValue: '',
          insertAfterColumn: 'built:Venue',
          insertAfterFormField: 'ev_venue',
          scope: 'both'
        }
      ]
    })
  });
  assert.equal(putEventSchema.status, 200);

  const putInspectionSchema = await fetch(`${baseUrl}/api/school/table-schemas/principal_inspections`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      customColumns: [
        {
          id: 'col_safety_rating',
          label: 'Safety & Hygiene Index',
          type: 'select',
          defaultValue: 'A+',
          options: ['A+', 'A', 'B', 'Needs Attention'],
          insertAfterFormField: 'ins_scores',
          scope: 'both'
        }
      ]
    })
  });
  assert.equal(putInspectionSchema.status, 200);

  const putExamSchema = await fetch(`${baseUrl}/api/school/table-schemas/owner_exams`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      customColumns: [
        {
          id: 'col_exam_controller',
          label: 'Exam Controller',
          type: 'text',
          defaultValue: 'Board Wing',
          insertAfterFormField: 'status',
          scope: 'both'
        }
      ]
    })
  });
  assert.equal(putExamSchema.status, 200);

  // 2. Non-owner portals CANNOT mutate schemas via PUT /table-schemas
  for (const hdr of [principalHeaders, teacherHeaders, accountantHeaders]) {
    const blockedEventPut = await fetch(`${baseUrl}/api/school/table-schemas/events_calendar`, {
      method: 'PUT',
      headers: hdr,
      body: JSON.stringify({ customTitle: 'Tampered Events' })
    });
    assert.equal(blockedEventPut.status, 403);
    assert.equal((await blockedEventPut.json()).error, 'OWNER_ONLY_FORBIDDEN');
  }

  // 3. Cross-portal read: Principal, Teacher & Accountant automatically receive Owner schemas
  for (const hdr of [principalHeaders, teacherHeaders, accountantHeaders]) {
    const readRes = await fetch(`${baseUrl}/api/school/table-schemas`, { headers: hdr });
    assert.equal(readRes.status, 200);
    const { schemas } = await readRes.json();
    assert.equal(schemas.events_calendar?.customColumns?.[0]?.id, 'col_event_sponsor');
    assert.deepEqual(schemas.events_calendar?.hiddenFormFields, ['ev_guest']);
    assert.equal(schemas.principal_inspections?.customColumns?.[0]?.id, 'col_safety_rating');
    assert.equal(schemas.owner_exams?.customColumns?.[0]?.id, 'col_exam_controller');
  }

  // 4. Non-owner portals submit custom form values into synced table rows via canonical/alias tableIds
  const submitEventRes = await fetch(`${baseUrl}/api/school/table-schemas/owner_events/rows`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      cells: [{ rowKey: 'EVT-101', colId: 'col_event_sponsor', value: 'Al-Huda Alumni Trust' }]
    })
  });
  assert.equal(submitEventRes.status, 201);
  const syncedEventJson = await submitEventRes.json();
  assert.equal(syncedEventJson.tableId, 'events_calendar');
  assert.equal(syncedEventJson.schema.customCells['EVT-101']?.col_event_sponsor, 'Al-Huda Alumni Trust');

  const submitInspectionRes = await fetch(`${baseUrl}/api/school/table-schemas/principal_inspections/rows`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({
      cells: [{ rowKey: 'INS-101', colId: 'col_safety_rating', value: 'A' }]
    })
  });
  assert.equal(submitInspectionRes.status, 201);
  assert.equal((await submitInspectionRes.json()).schema.customCells['INS-101']?.col_safety_rating, 'A');

  const submitExamRes = await fetch(`${baseUrl}/api/school/table-schemas/owner_exams/rows`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      cells: [{ rowKey: 'EXM-101', colId: 'col_exam_controller', value: 'Prof. Kamran' }]
    })
  });
  assert.equal(submitExamRes.status, 201);
  assert.equal((await submitExamRes.json()).schema.customCells['EXM-101']?.col_exam_controller, 'Prof. Kamran');

  // 5. Non-owner PUT /workspace attempting to inject/tamper tableSchemas MUST NOT overwrite Owner's schemas
  const tamperedWsPut = await fetch(`${baseUrl}/api/school/workspace`, {
    method: 'PUT',
    headers: principalHeaders,
    body: JSON.stringify({
      schoolName: 'Al-Huda Campus',
      tableSchemas: {
        events_calendar: {
          tableId: 'events_calendar',
          customTitle: 'Hijacked Workspace Schema',
          customColumns: [{ id: 'col_fake', label: 'Fake', type: 'text', defaultValue: '' }]
        }
      }
    })
  });
  assert.equal(tamperedWsPut.status, 200);

  const rawWsRow = runtime.sqliteDb
    .prepare('SELECT payload_json FROM local_school_workspaces WHERE tenant_id = ?')
    .get(tenantId);
  const storedWsPayload = JSON.parse(rawWsRow.payload_json);
  assert.equal(storedWsPayload.tableSchemas, undefined, 'Non-owner PUT /workspace must strip tableSchemas before persistence');

  const wsGetAfterTamper = await fetch(`${baseUrl}/api/school/workspace`, { headers: ownerHeaders });
  assert.equal(wsGetAfterTamper.status, 200);
  const wsData = (await wsGetAfterTamper.json()).workspace;
  assert.equal(wsData.schoolName, 'Al-Huda Campus');
  assert.equal(wsData.tableSchemas?.events_calendar?.customColumns?.[0]?.id, 'col_event_sponsor');
  assert.equal(wsData.tableSchemas?.events_calendar?.customCells?.['EVT-101']?.col_event_sponsor, 'Al-Huda Alumni Trust');
  assert.equal(wsData.tableSchemas?.events_calendar?.customColumns?.some((c) => c.id === 'col_fake'), false);
});

test('Teacher-Student-Parent Two-Way Homework, Study Materials, Messaging, Validation & Tenant Isolation', async () => {
  const tenantA = `tenant-teacher-flow-a-${Date.now()}`;
  const tenantB = `tenant-teacher-flow-b-${Date.now()}`;
  const teacherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantA, 'x-user-role': 'teacher', 'x-user-name': 'Ms. Ayesha Khan' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantA, 'x-user-role': 'student', 'x-user-name': 'Zainab Ali' };
  const parentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantA, 'x-user-role': 'parent', 'x-user-name': 'Tariq Ali' };
  const accountantHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantA, 'x-user-role': 'accountant', 'x-user-name': 'Mr. Bilal' };
  const tenantBTeacherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantB, 'x-user-role': 'teacher', 'x-user-name': 'Other Campus Teacher' };

  const samplePdfData = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 test worksheet').toString('base64');
  const samplePngData = 'data:image/png;base64,' + Buffer.from('fake-png-bytes').toString('base64');

  // 1. Homework creation rejects bad MIME and blocks restricted roles
  const badMimeHw = await fetch(`${baseUrl}/api/school/homework`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      title: 'Invalid HTML Upload',
      subject: 'Physics',
      grade: 'Grade 10-A',
      description: 'Should reject HTML payload',
      attachmentName: 'evil.html',
      attachmentType: 'text/html',
      attachmentData: 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64')
    })
  });
  assert.equal(badMimeHw.status, 400);

  const studentCreateHw = await fetch(`${baseUrl}/api/school/homework`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      title: 'Unauthorized HW',
      subject: 'Math',
      grade: 'Grade 10-A',
      description: 'Student cannot assign homework'
    })
  });
  assert.equal(studentCreateHw.status, 403);

  // 2. Teacher creates valid homework with PDF attachment and realistic classroom metadata; unsafe reference link rejected
  const badHwLinkRes = await fetch(`${baseUrl}/api/school/homework`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      title: 'Unsafe Reference Link Test',
      subject: 'Mathematics',
      grade: 'Grade 10-A',
      description: 'Should reject javascript URL.',
      externalLink: 'javascript:alert(1)'
    })
  });
  assert.equal(badHwLinkRes.status, 400);

  const createHwRes = await fetch(`${baseUrl}/api/school/homework`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      title: 'Quadratic Equations Worksheet',
      subject: 'Mathematics',
      grade: 'Grade 10-A',
      section: 'Section A',
      chapterTopic: 'Ch 4 - Factorization',
      assignedDate: '2026-11-24',
      dueDate: '2026-12-05',
      dueTime: '02:30 PM',
      submissionMode: 'Online Upload + Written',
      priority: 'High',
      estimatedMinutes: 35,
      externalLink: 'https://khanacademy.org/algebra-quadratics',
      description: 'Solve Q1-Q10 and upload your steps.',
      teacherName: 'Ms. Ayesha Khan',
      teacherId: 'TCH-01',
      resourceKind: 'Worksheet',
      maxMarks: 20,
      attachmentName: 'quadratics-sheet.pdf',
      attachmentType: 'application/pdf',
      attachmentData: samplePdfData
    })
  });
  assert.equal(createHwRes.status, 201);
  const createdHw = (await createHwRes.json()).homework;
  assert.ok(createdHw?.id);
  assert.equal(createdHw.maxMarks, 20);
  assert.equal(createdHw.resourceKind, 'Worksheet');
  assert.equal(createdHw.section, 'Section A');
  assert.equal(createdHw.chapterTopic, 'Ch 4 - Factorization');
  assert.equal(createdHw.dueTime, '02:30 PM');
  assert.equal(createdHw.submissionMode, 'Online Upload + Written');
  assert.equal(createdHw.priority, 'High');
  assert.equal(createdHw.estimatedMinutes, 35);
  assert.equal(createdHw.externalLink, 'https://khanacademy.org/algebra-quadratics');

  // Verify student portal GET /api/school/homework receives the exact same full teacher fields
  const studentListHwRes = await fetch(`${baseUrl}/api/school/homework`, { headers: studentHeaders });
  assert.equal(studentListHwRes.status, 200);
  const studentListedHw = (await studentListHwRes.json()).homework.find((h) => h.id === createdHw.id);
  assert.ok(studentListedHw);
  assert.equal(studentListedHw.section, 'Section A');
  assert.equal(studentListedHw.chapterTopic, 'Ch 4 - Factorization');
  assert.equal(studentListedHw.dueTime, '02:30 PM');
  assert.equal(studentListedHw.submissionMode, 'Online Upload + Written');
  assert.equal(studentListedHw.priority, 'High');
  assert.equal(studentListedHw.estimatedMinutes, 35);
  assert.equal(studentListedHw.externalLink, 'https://khanacademy.org/algebra-quadratics');

  // Teacher edits homework
  const updateHwRes = await fetch(`${baseUrl}/api/school/homework/${createdHw.id}`, {
    method: 'PUT',
    headers: teacherHeaders,
    body: JSON.stringify({
      description: 'Solve Q1-Q12 and upload neat workings.',
      priority: 'Urgent',
      estimatedMinutes: 45,
      status: 'Active'
    })
  });
  assert.equal(updateHwRes.status, 200);
  const updatedHwJson = (await updateHwRes.json()).homework;
  assert.equal(updatedHwJson.description, 'Solve Q1-Q12 and upload neat workings.');
  assert.equal(updatedHwJson.priority, 'Urgent');
  assert.equal(updatedHwJson.estimatedMinutes, 45);

  // 3. Student submits homework: unsafe link rejected, accountant blocked, valid submission persisted & encrypted
  const unsafeLinkRes = await fetch(`${baseUrl}/api/school/homework/${createdHw.id}/submit`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      studentId: 'STU-901',
      rollNo: '10A-04',
      studentName: 'Zainab Ali',
      grade: 'Grade 10-A',
      answerText: 'Completed solutions',
      externalLink: 'javascript:alert(1)'
    })
  });
  assert.equal(unsafeLinkRes.status, 400);

  const accountantSubmitRes = await fetch(`${baseUrl}/api/school/homework/${createdHw.id}/submit`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      studentId: 'STU-901',
      studentName: 'Zainab Ali',
      answerText: 'Accountant cannot submit'
    })
  });
  assert.equal(accountantSubmitRes.status, 403);

  const validSubmitRes = await fetch(`${baseUrl}/api/school/homework/${createdHw.id}/submit`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      studentId: 'STU-901',
      rollNo: '10A-04',
      studentName: 'Zainab Ali',
      grade: 'Grade 10-A',
      answerText: 'Solved all 12 equations in notebook.',
      attachmentName: 'zainab-steps.png',
      attachmentType: 'image/png',
      attachmentData: samplePngData,
      externalLink: 'https://docs.example.com/zainab-hw'
    })
  });
  assert.equal(validSubmitRes.status, 201);
  const submitted = (await validSubmitRes.json()).submission;
  assert.ok(submitted?.id);
  assert.equal(submitted.status, 'Submitted');

  // Verify student_name encrypted at rest in SQLite
  const rawSubRow = runtime.sqliteDb
    .prepare('SELECT student_name FROM local_school_homework_submissions WHERE id = ? AND tenant_id = ?')
    .get(submitted.id, tenantA);
  assert.ok(rawSubRow?.student_name?.startsWith('enc:v2:') || rawSubRow?.student_name?.startsWith('enc:v1:'), 'Submission student_name must be encrypted at rest');

  // 4. Teacher views submissions and grades submission; student cannot grade; invalid marks rejected
  const listSubsRes = await fetch(`${baseUrl}/api/school/homework/${createdHw.id}/submissions`, { headers: teacherHeaders });
  assert.equal(listSubsRes.status, 200);
  const subsList = (await listSubsRes.json()).submissions;
  assert.equal(subsList.length, 1);
  assert.equal(subsList[0].studentName, 'Zainab Ali');

  const studentReviewRes = await fetch(`${baseUrl}/api/school/homework/submissions/${submitted.id}/review`, {
    method: 'PUT',
    headers: studentHeaders,
    body: JSON.stringify({ status: 'Checked', marksObtained: 20 })
  });
  assert.equal(studentReviewRes.status, 403);

  const overMarksRes = await fetch(`${baseUrl}/api/school/homework/submissions/${submitted.id}/review`, {
    method: 'PUT',
    headers: teacherHeaders,
    body: JSON.stringify({ status: 'Checked', marksObtained: 25 })
  });
  assert.equal(overMarksRes.status, 400);

  const validReviewRes = await fetch(`${baseUrl}/api/school/homework/submissions/${submitted.id}/review`, {
    method: 'PUT',
    headers: teacherHeaders,
    body: JSON.stringify({
      status: 'Checked',
      marksObtained: 18,
      teacherRemarks: 'Clean factorization steps. Keep it up!',
      reviewedBy: 'Ms. Ayesha Khan'
    })
  });
  assert.equal(validReviewRes.status, 200);
  const reviewedJson = (await validReviewRes.json()).submission;
  assert.equal(reviewedJson.status, 'Checked');
  assert.equal(reviewedJson.marksObtained, 18);
  assert.equal(reviewedJson.teacherRemarks, 'Clean factorization steps. Keep it up!');

  // Parent reads student's reviewed submission
  const parentSubsRes = await fetch(`${baseUrl}/api/school/homework-submissions?studentId=STU-901`, { headers: parentHeaders });
  assert.equal(parentSubsRes.status, 200);
  const parentSubs = (await parentSubsRes.json()).submissions;
  assert.equal(parentSubs[0]?.status, 'Checked');
  assert.equal(parentSubs[0]?.marksObtained, 18);

  // 5. Study Materials upload, download counter & delete
  const badUrlMatRes = await fetch(`${baseUrl}/api/school/study-materials`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      title: 'Bad Link Note',
      subject: 'Mathematics',
      externalUrl: 'ftp://insecure.example.com/file.pdf'
    })
  });
  assert.equal(badUrlMatRes.status, 400);

  const createMatRes = await fetch(`${baseUrl}/api/school/study-materials`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      title: 'Trigonometry Revision Guide',
      subject: 'Mathematics',
      grade: 'Grade 10-A',
      materialType: 'Past Paper',
      description: '2021-2025 solved past paper formulas.',
      attachmentName: 'trig-guide.pdf',
      attachmentType: 'application/pdf',
      attachmentData: samplePdfData
    })
  });
  assert.equal(createMatRes.status, 201);
  const material = (await createMatRes.json()).material;
  assert.ok(material?.id);

  const dlMatRes = await fetch(`${baseUrl}/api/school/study-materials/${material.id}/download`, {
    method: 'PUT',
    headers: studentHeaders
  });
  assert.equal(dlMatRes.status, 200);

  const listMatRes = await fetch(`${baseUrl}/api/school/study-materials`, { headers: studentHeaders });
  assert.equal(listMatRes.status, 200);
  const listedMat = (await listMatRes.json()).materials.find((m) => m.id === material.id);
  assert.equal(listedMat?.downloadsCount, 1);

  const studentDelMatRes = await fetch(`${baseUrl}/api/school/study-materials/${material.id}`, {
    method: 'DELETE',
    headers: studentHeaders
  });
  assert.equal(studentDelMatRes.status, 403);

  // 6. Two-way Parent <-> Teacher Messages with encryption at rest
  const createMsgRes = await fetch(`${baseUrl}/api/school/messages`, {
    method: 'POST',
    headers: parentHeaders,
    body: JSON.stringify({
      sender: 'Tariq Ali',
      senderRole: 'parent',
      recipient: 'Ms. Ayesha Khan',
      childId: 'STU-901',
      studentName: 'Zainab Ali',
      subject: 'Extra Math Practice Request',
      message: 'Please share extra worksheet for Quadratic Word Problems.'
    })
  });
  assert.equal(createMsgRes.status, 201);
  const msg = (await createMsgRes.json()).message;
  assert.ok(msg?.id);

  const rawMsgRow = runtime.sqliteDb
    .prepare('SELECT sender, message FROM local_school_messages WHERE id = ? AND tenant_id = ?')
    .get(msg.id, tenantA);
  assert.ok(rawMsgRow?.sender?.startsWith('enc:v2:') || rawMsgRow?.sender?.startsWith('enc:v1:'), 'Message sender must be encrypted at rest');
  assert.ok(rawMsgRow?.message?.startsWith('enc:v2:') || rawMsgRow?.message?.startsWith('enc:v1:'), 'Message body must be encrypted at rest');

  const studentReplyBlocked = await fetch(`${baseUrl}/api/school/messages/${msg.id}/reply`, {
    method: 'PUT',
    headers: studentHeaders,
    body: JSON.stringify({ reply: 'Student cannot reply to parent messages' })
  });
  assert.equal(studentReplyBlocked.status, 403);

  const teacherReplyRes = await fetch(`${baseUrl}/api/school/messages/${msg.id}/reply`, {
    method: 'PUT',
    headers: teacherHeaders,
    body: JSON.stringify({
      reply: 'Uploaded Trigonometry & Quadratic practice guide in Library.',
      replyBy: 'Ms. Ayesha Khan'
    })
  });
  assert.equal(teacherReplyRes.status, 200);
  const repliedJson = await teacherReplyRes.json();
  assert.equal(repliedJson.status, 'Replied');

  const listMsgsRes = await fetch(`${baseUrl}/api/school/messages`, { headers: parentHeaders });
  assert.equal(listMsgsRes.status, 200);
  const fetchedMsg = (await listMsgsRes.json()).messages.find((m) => m.id === msg.id);
  assert.equal(fetchedMsg?.status, 'Replied');
  assert.equal(fetchedMsg?.reply, 'Uploaded Trigonometry & Quadratic practice guide in Library.');

  // 7. Strict Multi-Tenant Isolation across Tenant B
  const tenantBHw = await fetch(`${baseUrl}/api/school/homework`, { headers: tenantBTeacherHeaders });
  assert.equal((await tenantBHw.json()).homework.some((h) => h.id === createdHw.id), false);

  const tenantBSubs = await fetch(`${baseUrl}/api/school/homework/${createdHw.id}/submissions`, { headers: tenantBTeacherHeaders });
  assert.equal((await tenantBSubs.json()).submissions.length, 0);

  const tenantBReview = await fetch(`${baseUrl}/api/school/homework/submissions/${submitted.id}/review`, {
    method: 'PUT',
    headers: tenantBTeacherHeaders,
    body: JSON.stringify({ status: 'Checked', marksObtained: 10 })
  });
  assert.equal(tenantBReview.status, 404);

  const tenantBMats = await fetch(`${baseUrl}/api/school/study-materials`, { headers: tenantBTeacherHeaders });
  assert.equal((await tenantBMats.json()).materials.some((m) => m.id === material.id), false);

  const tenantBMsgReply = await fetch(`${baseUrl}/api/school/messages/${msg.id}/reply`, {
    method: 'PUT',
    headers: tenantBTeacherHeaders,
    body: JSON.stringify({ reply: 'Cross-tenant hijack attempt' })
  });
  assert.equal(tenantBMsgReply.status, 404);

  // Cleanup delete works for Teacher on Tenant A
  const delMatRes = await fetch(`${baseUrl}/api/school/study-materials/${material.id}`, {
    method: 'DELETE',
    headers: teacherHeaders
  });
  assert.equal(delMatRes.status, 200);

  const delHwRes = await fetch(`${baseUrl}/api/school/homework/${createdHw.id}`, {
    method: 'DELETE',
    headers: teacherHeaders
  });
  assert.equal(delHwRes.status, 200);
});

test('School Business Biometric Fingerprint Attendance: Profiles CRUD, Encryption, Policy Governance & Same Punch Rules', async () => {
  const tenantId = `tenant-finger-${Date.now()}`;
  const otherTenantId = `tenant-finger-other-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner', 'x-user-name': 'School Owner' };
  const principalHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal', 'x-user-name': 'Principal Tariq' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student', 'x-user-name': 'Self Student' };
  const accountantHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'accountant', 'x-user-name': 'Fee Clerk' };
  const otherOwnerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': otherTenantId, 'x-user-role': 'owner' };

  // 1. Default policy includes fingerprint governance defaults
  const defaultPolRes = await fetch(`${baseUrl}/api/school/attendance/policy`, { headers: ownerHeaders });
  assert.equal(defaultPolRes.status, 200);
  const { policy: defPol } = await defaultPolRes.json();
  assert.equal(defPol.allowFingerprintAttendance, true);
  assert.equal(defPol.fingerprintConfidenceThreshold, 78);

  // Create Staff + Principal for biometric flag toggle verification
  const createStaffRes = await fetch(`${baseUrl}/api/school/staff`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      name: 'Imran Raza',
      roleTitle: 'Gate Supervisor',
      department: 'Security',
      phone: '+92-300-7778899',
      shift: 'Morning'
    })
  });
  assert.equal(createStaffRes.status, 201);
  const createdStaff = (await createStaffRes.json()).staff;
  assert.equal(createdStaff.fingerprintEnrolled, false);

  const createPriRes = await fetch(`${baseUrl}/api/school/principals`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      name: 'Dr. Naveed Akram',
      roleTitle: 'Principal',
      department: 'Executive Directorate',
      phone: '+92-321-4455667',
      shift: 'Morning'
    })
  });
  assert.equal(createPriRes.status, 201);
  const createdPri = (await createPriRes.json()).principal;
  assert.equal(createdPri.fingerprintEnrolled, false);

  // 2. RBAC: Accountant/Student blocked from enrolling fingerprints (403)
  const fpDescriptor = Array.from({ length: 32 }, (_, idx) => Number(((idx % 7) * 0.12 + 0.05).toFixed(4)));
  const blockedEnroll = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      memberId: 'STD-FP-1',
      memberCategory: 'student',
      memberName: 'Zainab Ali',
      fingerprintDescriptor: fpDescriptor
    })
  });
  assert.equal(blockedEnroll.status, 403);

  // 3. Owner enrolls fingerprint profiles (WebAuthn device credential + optical scanner descriptor)
  const enrollStuRes = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      memberId: 'STD-FP-1',
      memberCategory: 'student',
      memberName: 'Zainab Ali',
      memberCode: 'SCH-201',
      gradeOrDept: 'Class 9-A',
      fingerLabel: 'Right Index',
      scannerType: 'device_webauthn',
      credentialId: 'cred-webauthn-zainab-001',
      publicKeySpki: 'spki-base64-sample',
      fingerprintDescriptor: fpDescriptor,
      qualityScore: 97
    })
  });
  assert.equal(enrollStuRes.status, 201);
  const stuProfile = (await enrollStuRes.json()).profile;
  assert.equal(stuProfile.fingerLabel, 'Right Index');

  const enrollStaffRes = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      memberId: createdStaff.id,
      memberCategory: 'staff',
      memberName: createdStaff.name,
      memberCode: createdStaff.empCode,
      gradeOrDept: 'Security',
      fingerLabel: 'Right Thumb',
      scannerType: 'optical_image',
      fingerprintDescriptor: fpDescriptor,
      qualityScore: 91
    })
  });
  assert.equal(enrollStaffRes.status, 201);
  const staffFpProfile = (await enrollStaffRes.json()).profile;

  const enrollPriRes = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      memberId: createdPri.id,
      memberCategory: 'principal',
      memberName: createdPri.name,
      memberCode: createdPri.empCode,
      gradeOrDept: 'Executive Directorate',
      fingerLabel: 'Left Index',
      scannerType: 'device_webauthn',
      credentialId: 'cred-webauthn-pri-001',
      qualityScore: 98
    })
  });
  assert.equal(enrollPriRes.status, 201);
  const priFpProfile = (await enrollPriRes.json()).profile;

  // Encryption at rest check in SQLite
  const rawFpRow = runtime.sqliteDb
    .prepare('SELECT member_name FROM local_school_fingerprint_profiles WHERE id = ? AND tenant_id = ?')
    .get(stuProfile.id, tenantId);
  assert.ok(rawFpRow?.member_name?.startsWith('enc:v2:') || rawFpRow?.member_name?.startsWith('enc:v1:'), 'Fingerprint profile member_name must be encrypted at rest');

  // Enrolled flags propagated onto staff & principal records
  const staffAfterRes = await fetch(`${baseUrl}/api/school/staff`, { headers: ownerHeaders });
  assert.equal((await staffAfterRes.json()).staff.find((s) => s.id === createdStaff.id)?.fingerprintEnrolled, true);

  const priAfterRes = await fetch(`${baseUrl}/api/school/principals`, { headers: ownerHeaders });
  assert.equal((await priAfterRes.json()).principals.find((p) => p.id === createdPri.id)?.fingerprintEnrolled, true);

  // Tenant isolation on GET & DELETE
  const otherTenantList = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, { headers: otherOwnerHeaders });
  assert.equal((await otherTenantList.json()).profiles.length, 0);

  const crossTenantDel = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles/${staffFpProfile.id}`, {
    method: 'DELETE',
    headers: otherOwnerHeaders
  });
  assert.equal(crossTenantDel.status, 404);

  // 4. Strict biometric policy: requireCameraForAllAttendance = true allows fingerprint scan (biometric path) & calculates late timing
  const policyRes = await fetch(`${baseUrl}/api/school/attendance/policy`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      requireCameraForAllAttendance: true,
      allowFingerprintAttendance: true,
      fingerprintConfidenceThreshold: 80,
      scheduledStartTime: '08:00',
      lateCutoffTime: '08:15',
      roleAccess: {
        principal: { enabled: true, canScanStudents: true, canScanTeachers: true, canScanStaff: true, canScanPrincipal: false, canEnrollFaces: true, liteModeAllowed: true, manualFallbackAllowed: false, canExportReports: true, selfCheckInEnabled: false },
        student: { enabled: true, canScanStudents: false, canScanTeachers: false, canScanStaff: false, canScanPrincipal: false, canEnrollFaces: false, liteModeAllowed: true, manualFallbackAllowed: false, canExportReports: false, selfCheckInEnabled: true }
      }
    })
  });
  assert.equal(policyRes.status, 200);
  const updatedPol = (await policyRes.json()).policy;
  assert.equal(updatedPol.allowFingerprintAttendance, true);
  assert.equal(updatedPol.fingerprintConfidenceThreshold, 80);

  const fpCheckIn = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      studentId: 'STD-FP-1',
      studentName: 'Zainab Ali',
      rollNo: 'SCH-201',
      grade: 'Class 9-A',
      memberCategory: 'student',
      verificationMode: 'fingerprint_device_webauthn',
      confidenceScore: 97,
      verifiedBy: 'Device Fingerprint (Right Index) · IN',
      checkInTime: '08:25',
      scheduledStartTime: '08:00',
      punchType: 'IN',
      status: 'Late'
    })
  });
  assert.equal(fpCheckIn.status, 200);
  const fpCheckInJson = await fpCheckIn.json();
  assert.equal(fpCheckInJson.record.lateMinutes, 25);
  assert.equal(fpCheckInJson.record.lateByLabel, '+25m late');
  assert.equal(fpCheckInJson.record.gateName, 'Biometric Fingerprint Terminal · IN');

  // Principal still blocked from scanning another Principal per roleAccess.canScanPrincipal = false
  const blockedPriFpScan = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({
      studentId: createdPri.id,
      studentName: createdPri.name,
      memberCategory: 'principal',
      verificationMode: 'fingerprint_device_webauthn',
      confidenceScore: 98,
      status: 'Present'
    })
  });
  assert.equal(blockedPriFpScan.status, 403);
  assert.equal((await blockedPriFpScan.json()).error, 'ROLE_FORBIDDEN');

  // 5. Owner disables Fingerprint Attendance -> biometric fingerprint scans return 403 FINGERPRINT_DISABLED while Face still works
  const disableFpPolRes = await fetch(`${baseUrl}/api/school/attendance/policy`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({ allowFingerprintAttendance: false })
  });
  assert.equal(disableFpPolRes.status, 200);

  const disabledFpScan = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      studentId: createdStaff.id,
      studentName: createdStaff.name,
      memberCategory: 'staff',
      verificationMode: 'fingerprint_optical_scanner',
      confidenceScore: 91,
      status: 'Present'
    })
  });
  assert.equal(disabledFpScan.status, 403);
  assert.equal((await disabledFpScan.json()).error, 'FINGERPRINT_DISABLED');

  const faceStillWorks = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      studentId: createdStaff.id,
      studentName: createdStaff.name,
      memberCategory: 'staff',
      verificationMode: 'face_camera',
      confidenceScore: 92,
      status: 'Present'
    })
  });
  assert.equal(faceStillWorks.status, 200);

  // 6. Delete enrolled principal fingerprint resets fingerprintEnrolled back to false
  const delPriFp = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles/${priFpProfile.id}`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(delPriFp.status, 200);

  const priResetRes = await fetch(`${baseUrl}/api/school/principals`, { headers: ownerHeaders });
  assert.equal((await priResetRes.json()).principals.find((p) => p.id === createdPri.id)?.fingerprintEnrolled, false);
});

test('Multi-branch & multi-wing registry CRUD, scoped SQLite filtering, finance monitoring, and locked-role 403 enforcement', async () => {
  const tenantId = 'tenant-multibranch-e2e';
  const otherTenant = 'tenant-multibranch-other';
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner', 'x-user-name': 'Group Owner' };
  const otherOwnerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': otherTenant, 'x-user-role': 'owner' };

  // 1. Default seeded branches (3) & wings (12) + Owner CRUD + non-owner 403 OWNER_ONLY_FORBIDDEN
  const listBranchesRes = await fetch(`${baseUrl}/api/school/branches`, { headers: ownerHeaders });
  assert.equal(listBranchesRes.status, 200);
  const seededBranches = (await listBranchesRes.json()).branches;
  assert.equal(seededBranches.length, 3);

  const listWingsRes = await fetch(`${baseUrl}/api/school/wings`, { headers: ownerHeaders });
  assert.equal(listWingsRes.status, 200);
  const seededWings = (await listWingsRes.json()).wings;
  assert.equal(seededWings.length, 12);

  const nonOwnerBranchAttempt = await fetch(`${baseUrl}/api/school/branches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal', 'x-branch-id': 'BR-ISB-02' },
    body: JSON.stringify({ code: 'PEW-04', name: 'Peshawar Campus' })
  });
  assert.equal(nonOwnerBranchAttempt.status, 403);
  assert.equal((await nonOwnerBranchAttempt.json()).error, 'OWNER_ONLY_FORBIDDEN');

  const createBranchRes = await fetch(`${baseUrl}/api/school/branches`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      id: 'BR-MLT-04',
      code: 'MLT-04',
      name: 'Multan Cantt Campus',
      city: 'Multan',
      principalName: 'Prof. Tariq Hashmi',
      establishedYear: '2025'
    })
  });
  assert.equal(createBranchRes.status, 201);
  const createdBranch = (await createBranchRes.json()).branch;
  assert.equal(createdBranch.id, 'BR-MLT-04');
  assert.equal(createdBranch.city, 'Multan');

  const updateBranchRes = await fetch(`${baseUrl}/api/school/branches/BR-MLT-04`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({ name: 'Multan Executive Campus', status: 'ACTIVE' })
  });
  assert.equal(updateBranchRes.status, 200);
  assert.equal((await updateBranchRes.json()).branch.name, 'Multan Executive Campus');

  const createWingRes = await fetch(`${baseUrl}/api/school/wings`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      id: 'WNG-MLT-SNR',
      branchId: 'BR-MLT-04',
      code: 'MLT-SNR',
      name: 'Multan Senior Science Wing',
      type: 'Senior',
      gradeRange: 'Class 9 - 10'
    })
  });
  assert.equal(createWingRes.status, 201);

  const filteredWingsRes = await fetch(`${baseUrl}/api/school/wings?branch_id=BR-MLT-04`, { headers: ownerHeaders });
  const filteredWings = (await filteredWingsRes.json()).wings;
  assert.equal(filteredWings.length, 1);
  assert.equal(filteredWings[0].id, 'WNG-MLT-SNR');

  // Cross-tenant branch isolation
  const otherUpdateBranch = await fetch(`${baseUrl}/api/school/branches/BR-MLT-04`, {
    method: 'PUT',
    headers: otherOwnerHeaders,
    body: JSON.stringify({ name: 'Hijacked Branch' })
  });
  assert.equal(otherUpdateBranch.status, 404);

  const delWingRes = await fetch(`${baseUrl}/api/school/wings/WNG-MLT-SNR`, { method: 'DELETE', headers: ownerHeaders });
  assert.equal(delWingRes.status, 200);
  const delBranchRes = await fetch(`${baseUrl}/api/school/branches/BR-MLT-04`, { method: 'DELETE', headers: ownerHeaders });
  assert.equal(delBranchRes.status, 200);

  // 2. Seed records across BR-LHR-01 (Lahore Senior) & BR-ISB-02 (Islamabad Girls vs Senior)
  // Admission -> Approval preserves branchId/wingId onto student record
  const admIsbRes = await fetch(`${baseUrl}/api/school/admissions`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: 'BR-ISB-02',
      wingId: 'WNG-ISB-GRL',
      applicant: 'Ayesha Kamran',
      grade: 'Grade 9',
      fatherName: 'Kamran Haider',
      phone: '+92-333-8800112'
    })
  });
  assert.equal(admIsbRes.status, 201);
  const admIsb = (await admIsbRes.json()).admission;
  assert.equal(admIsb.branchId, 'BR-ISB-02');
  assert.equal(admIsb.wingId, 'WNG-ISB-GRL');

  const approveIsbRes = await fetch(`${baseUrl}/api/school/admissions/${admIsb.id}/approve`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ remarks: 'Approved for F-10 Girls Wing' })
  });
  assert.equal(approveIsbRes.status, 200);
  const stuIsbGirl = (await approveIsbRes.json()).student;
  assert.equal(stuIsbGirl.branchId, 'BR-ISB-02');
  assert.equal(stuIsbGirl.wingId, 'WNG-ISB-GRL');

  // Create second student in BR-ISB-02 / WNG-ISB-SNR & third student in BR-LHR-01 / WNG-LHR-SNR
  const stuIsbSeniorRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: 'BR-ISB-02',
      wingId: 'WNG-ISB-SNR',
      fullName: 'Saad Salman',
      grade: 'Grade 10',
      guardianName: 'Salman Ali',
      feeAmount: 24000,
      dueBakaya: 24000,
      feeStatus: 'PENDING'
    })
  });
  assert.equal(stuIsbSeniorRes.status, 201);
  const stuIsbSenior = (await stuIsbSeniorRes.json()).student;

  const stuLhrRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: 'BR-LHR-01',
      wingId: 'WNG-LHR-SNR',
      fullName: 'Bilal Raza Lahore',
      grade: 'Grade 10',
      guardianName: 'Raza Khan',
      feeAmount: 20000,
      dueBakaya: 20000,
      feeStatus: 'OVERDUE'
    })
  });
  assert.equal(stuLhrRes.status, 201);
  const stuLhr = (await stuLhrRes.json()).student;

  // Owner queries filtered by branch & wing
  const isbStudentsRes = await fetch(`${baseUrl}/api/school/students?branch_id=BR-ISB-02`, { headers: ownerHeaders });
  const isbStudents = (await isbStudentsRes.json()).students;
  assert.equal(isbStudents.length, 2);
  assert.ok(isbStudents.every((s) => s.branchId === 'BR-ISB-02'));

  const isbGirlsOnlyRes = await fetch(`${baseUrl}/api/school/students?branch_id=BR-ISB-02&wing_id=WNG-ISB-GRL`, { headers: ownerHeaders });
  const isbGirlsOnly = (await isbGirlsOnlyRes.json()).students;
  assert.equal(isbGirlsOnly.length, 1);
  assert.equal(isbGirlsOnly[0].id, stuIsbGirl.id);

  // Fees, Reconciliation, Petty Vouchers across branches + Finance Monitoring filtering
  const feeIsbRes = await fetch(`${baseUrl}/api/school/fees`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: 'BR-ISB-02',
      wingId: 'WNG-ISB-GRL',
      studentId: stuIsbGirl.id,
      studentName: stuIsbGirl.fullName,
      grade: 'Grade 9',
      tuition: 25000,
      labFee: 0,
      status: 'PAID',
      paidAmount: 25000,
      collectorRole: 'accountant',
      paymentMode: 'Cash Counter'
    })
  });
  assert.equal(feeIsbRes.status, 201);

  const feeLhrRes = await fetch(`${baseUrl}/api/school/fees`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: 'BR-LHR-01',
      wingId: 'WNG-LHR-SNR',
      studentId: stuLhr.id,
      studentName: stuLhr.fullName,
      grade: 'Grade 10',
      tuition: 40000,
      labFee: 0,
      status: 'PAID',
      paidAmount: 40000,
      collectorRole: 'accountant',
      paymentMode: 'Bank Transfer (Meezan)'
    })
  });
  assert.equal(feeLhrRes.status, 201);

  const recLhrRes = await fetch(`${baseUrl}/api/school/reconciliation`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: 'BR-LHR-01',
      wingId: 'WNG-LHR-SNR',
      date: '2026-04-10',
      counterCashReceived: 10000,
      bankDepositedMeezan: 30000,
      totalSystemBilled: 40000,
      submittedByRole: 'accountant'
    })
  });
  assert.equal(recLhrRes.status, 201);
  const recLhr = (await recLhrRes.json()).reconciliation;

  const monIsbRes = await fetch(`${baseUrl}/api/school/finance/monitoring?branch_id=BR-ISB-02`, { headers: ownerHeaders });
  assert.equal(monIsbRes.status, 200);
  const monIsb = await monIsbRes.json();
  assert.equal(monIsb.branchId, 'BR-ISB-02');
  assert.equal(monIsb.summary.cashFlow.grossRevenue, 25000);
  assert.equal(monIsb.summary.pendingDues.totalDueBakaya, 24000);

  const monAllRes = await fetch(`${baseUrl}/api/school/finance/monitoring`, { headers: ownerHeaders });
  const monAll = await monAllRes.json();
  assert.equal(monAll.branchId, 'ALL');
  assert.equal(monAll.summary.cashFlow.grossRevenue, 65000);

  // Secondary academic resources across branches (homework + submission + concession + substitution)
  const hwSnrRes = await fetch(`${baseUrl}/api/school/homework`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      branchId: 'BR-ISB-02',
      wingId: 'WNG-ISB-SNR',
      title: 'Senior Physics Worksheet',
      subject: 'Physics',
      description: 'Solve chapter 3 kinematics problems',
      grade: 'Grade 10'
    })
  });
  assert.equal(hwSnrRes.status, 201);
  const hwSnr = (await hwSnrRes.json()).homework;
  assert.equal(hwSnr.branchId, 'BR-ISB-02');
  assert.equal(hwSnr.wingId, 'WNG-ISB-SNR');

  const subRes = await fetch(`${baseUrl}/api/school/homework/${hwSnr.id}/submit`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      studentId: stuIsbSenior.id,
      studentName: stuIsbSenior.fullName,
      grade: 'Grade 10',
      answerText: 'Completed all 10 physics exercises'
    })
  });
  assert.equal(subRes.status, 201);
  assert.equal((await subRes.json()).submission.wingId, 'WNG-ISB-SNR');

  // 3. Locked Campus Principal (BR-ISB-02, Campus-Wide)
  const isbPrincipalHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'principal',
    'x-user-name': 'Ms. Ayesha Siddiqa',
    'x-branch-id': 'BR-ISB-02',
    'x-wing-scope-locked': 'false'
  };

  // Unfiltered GET auto-scopes to BR-ISB-02
  const priGetStudents = await fetch(`${baseUrl}/api/school/students`, { headers: isbPrincipalHeaders });
  assert.equal(priGetStudents.status, 200);
  const priStudents = (await priGetStudents.json()).students;
  assert.equal(priStudents.length, 2);
  assert.ok(priStudents.every((s) => s.branchId === 'BR-ISB-02'));

  // Cross-branch query rejected with 403 BRANCH_SCOPE_FORBIDDEN
  const priCrossQuery = await fetch(`${baseUrl}/api/school/students?branch_id=BR-LHR-01`, { headers: isbPrincipalHeaders });
  assert.equal(priCrossQuery.status, 403);
  assert.equal((await priCrossQuery.json()).error, 'BRANCH_SCOPE_FORBIDDEN');

  // Cross-branch POST rejected with 403 BRANCH_SCOPE_FORBIDDEN
  const priCrossWrite = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: isbPrincipalHeaders,
    body: JSON.stringify({ branchId: 'BR-LHR-01', fullName: 'Cross Campus Inject', grade: 'Grade 8' })
  });
  assert.equal(priCrossWrite.status, 403);
  assert.equal((await priCrossWrite.json()).error, 'BRANCH_SCOPE_FORBIDDEN');

  // Cross-branch record mutation / verify / delete rejected with 403 BRANCH_SCOPE_FORBIDDEN
  const priCrossUpdate = await fetch(`${baseUrl}/api/school/students/${stuLhr.id}`, {
    method: 'PUT',
    headers: isbPrincipalHeaders,
    body: JSON.stringify({ section: 'Z' })
  });
  assert.equal(priCrossUpdate.status, 403);
  assert.equal((await priCrossUpdate.json()).error, 'BRANCH_SCOPE_FORBIDDEN');

  const priCrossVerify = await fetch(`${baseUrl}/api/school/reconciliation/${recLhr.id}/verify`, {
    method: 'PUT',
    headers: isbPrincipalHeaders,
    body: JSON.stringify({ ownerApprovalStatus: 'Approved' })
  });
  assert.equal(priCrossVerify.status, 403);
  assert.equal((await priCrossVerify.json()).error, 'BRANCH_SCOPE_FORBIDDEN');

  // Writing without explicit branchId stamps assigned BR-ISB-02 automatically
  const priCreateSubRes = await fetch(`${baseUrl}/api/school/substitutions`, {
    method: 'POST',
    headers: isbPrincipalHeaders,
    body: JSON.stringify({
      absentTeacher: 'Dr. Rehan Alvi',
      substituteTeacher: 'Ms. Sarah Jenkins',
      grade: 'Grade 10',
      subject: 'Physics'
    })
  });
  assert.equal(priCreateSubRes.status, 201);
  assert.equal((await priCreateSubRes.json()).substitution.branchId, 'BR-ISB-02');

  // 4. Wing-Locked Principal (BR-ISB-02 + WNG-ISB-GRL, x-wing-scope-locked: true)
  const wingLockedHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'principal',
    'x-user-name': 'Ms. Sarah Jenkins',
    'x-branch-id': 'BR-ISB-02',
    'x-wing-id': 'WNG-ISB-GRL',
    'x-wing-scope-locked': 'true'
  };

  const wlStudentsRes = await fetch(`${baseUrl}/api/school/students`, { headers: wingLockedHeaders });
  assert.equal(wlStudentsRes.status, 200);
  const wlStudents = (await wlStudentsRes.json()).students;
  assert.equal(wlStudents.length, 1);
  assert.equal(wlStudents[0].wingId, 'WNG-ISB-GRL');

  // Cross-wing query & write & edit rejected with 403 WING_SCOPE_FORBIDDEN
  const wlCrossWingQuery = await fetch(`${baseUrl}/api/school/students?wing_id=WNG-ISB-SNR`, { headers: wingLockedHeaders });
  assert.equal(wlCrossWingQuery.status, 403);
  assert.equal((await wlCrossWingQuery.json()).error, 'WING_SCOPE_FORBIDDEN');

  const wlCrossWingWrite = await fetch(`${baseUrl}/api/school/homework`, {
    method: 'POST',
    headers: wingLockedHeaders,
    body: JSON.stringify({
      branchId: 'BR-ISB-02',
      wingId: 'WNG-ISB-SNR',
      title: 'Blocked Senior Wing Homework',
      subject: 'Physics',
      description: 'Should fail wing lock'
    })
  });
  assert.equal(wlCrossWingWrite.status, 403);
  assert.equal((await wlCrossWingWrite.json()).error, 'WING_SCOPE_FORBIDDEN');

  const wlCrossWingEdit = await fetch(`${baseUrl}/api/school/homework/${hwSnr.id}`, {
    method: 'PUT',
    headers: wingLockedHeaders,
    body: JSON.stringify({ title: 'Hijacked Homework' })
  });
  assert.equal(wlCrossWingEdit.status, 403);
  assert.equal((await wlCrossWingEdit.json()).error, 'WING_SCOPE_FORBIDDEN');
});

test('School Business Payment Gateways: PK native auto-seed, Owner-only governance, secret masking, portal checkout, verification & atomic fee settlement', async () => {
  const tenantId = `school-pg-${Date.now()}`;
  const otherTenantId = `school-pg-other-${Date.now()}`;

  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'owner',
    'x-user-name': 'School Business Owner'
  };
  const accountantHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'accountant',
    'x-user-name': 'Muhammad Rizwan'
  };
  const principalHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'principal',
    'x-user-name': 'Dr. Tahir Malik'
  };
  const parentHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'parent',
    'x-user-name': 'Tariq Mahmood'
  };
  const studentHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'student',
    'x-user-name': 'Hamza Tariq'
  };
  const otherOwnerHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': otherTenantId,
    'x-user-role': 'owner',
    'x-user-name': 'Other School Owner'
  };

  // 1. Auto-seed 8 Native Pakistan + 4 International Payment Gateways + default settings on first GET
    const seedRes = await fetch(`${baseUrl}/api/school/payment-gateways`, { headers: ownerHeaders });
    assert.equal(seedRes.status, 200);
    const seedJson = await seedRes.json();
    assert.equal(seedJson.ok, true);
    assert.equal(seedJson.gateways.length, 12);
    assert.equal(seedJson.settings.currency, 'PKR');

    const keys = seedJson.gateways.map((g) => g.providerKey);
    for (const expectedKey of ['raast', 'jazzcash', 'easypaisa', 'onebill', 'meezan_bank', 'hbl_bank', 'sadapay_nayapay', 'cash_counter', 'stripe', 'paypal', 'ach_sepa', 'swift_wire']) {
      assert.ok(keys.includes(expectedKey), `Missing seeded gateway: ${expectedKey}`);
    }

    const jazzCashGw = seedJson.gateways.find((g) => g.providerKey === 'jazzcash');
    const oneBillGw = seedJson.gateways.find((g) => g.providerKey === 'onebill');
    assert.ok(jazzCashGw && oneBillGw);

    // 2. Role Enforcement: non-owners CANNOT create, edit, toggle, delete gateways or change settings
    for (const forbiddenHdrs of [accountantHeaders, principalHeaders, parentHeaders, studentHeaders]) {
      const createDeny = await fetch(`${baseUrl}/api/school/payment-gateways`, {
        method: 'POST',
        headers: forbiddenHdrs,
        body: JSON.stringify({ providerKey: 'custom', displayName: 'Unauthorized Bank' })
      });
      assert.equal(createDeny.status, 403);
      assert.equal((await createDeny.json()).error, 'OWNER_ONLY_FORBIDDEN');

      const settingsDeny = await fetch(`${baseUrl}/api/school/payment-gateways-settings`, {
        method: 'PUT',
        headers: forbiddenHdrs,
        body: JSON.stringify({ allowOnlineStudentPayment: false })
      });
      assert.equal(settingsDeny.status, 403);
      assert.equal((await settingsDeny.json()).error, 'OWNER_ONLY_FORBIDDEN');

      const toggleDeny = await fetch(`${baseUrl}/api/school/payment-gateways/${jazzCashGw.id}/toggle`, {
        method: 'PUT',
        headers: forbiddenHdrs,
        body: JSON.stringify({ isEnabled: false })
      });
      assert.equal(toggleDeny.status, 403);
    }

    // 3. Owner creates custom Pakistani gateway with encrypted secrets & updates global settings
    const customCreateRes = await fetch(`${baseUrl}/api/school/payment-gateways`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        providerKey: 'custom',
        displayName: 'UBL Omni & Digital Banking',
        category: 'bank_challan',
        bankName: 'United Bank Limited (UBL)',
        branchCode: '0411',
        accountTitle: 'SoftCode International School',
        accountNumber: '0411-9988776655',
        iban: 'PK22UNIL0109000998877665',
        merchantId: 'UBL-MERCH-771',
        merchantSecret: 'SUPER-SECRET-UBL-KEY-9912',
        integritySalt: 'SALT-KEY-4455',
        feeType: 'fixed',
        feeValue: 40,
        verificationMode: 'slip_review',
        allowedPortals: ['owner', 'principal', 'accountant', 'parent', 'student'],
        customFields: [{ label: 'Helpdesk', value: '042-111-825-888' }],
        isEnabled: true
      })
    });
    assert.equal(customCreateRes.status, 201);
    const createdCustom = (await customCreateRes.json()).gateway;
    assert.equal(createdCustom.displayName, 'UBL Omni & Digital Banking');
    assert.equal(createdCustom.hasMerchantSecret, true);
    assert.equal(createdCustom.merchantSecret, undefined);
    assert.ok(String(createdCustom.merchantSecretHint || '').endsWith('9912'));

    // Non-owner GET must NOT even see secret hints
    const parentGwRes = await fetch(`${baseUrl}/api/school/payment-gateways`, { headers: parentHeaders });
    const parentCustomGw = (await parentGwRes.json()).gateways.find((g) => g.id === createdCustom.id);
    assert.ok(parentCustomGw);
    assert.equal(parentCustomGw.merchantSecret, undefined);
    assert.equal(parentCustomGw.merchantSecretHint, '');

    // Update 1Bill fee to PKR 50 for deterministic surcharge verification
    const editOneBillRes = await fetch(`${baseUrl}/api/school/payment-gateways/${oneBillGw.id}`, {
      method: 'PUT',
      headers: ownerHeaders,
      body: JSON.stringify({ feeType: 'fixed', feeValue: 50, isEnabled: true })
    });
    assert.equal(editOneBillRes.status, 200);

    // Owner updates global gateway settings
    const updateSettingsRes = await fetch(`${baseUrl}/api/school/payment-gateways-settings`, {
      method: 'PUT',
      headers: ownerHeaders,
      body: JSON.stringify({
        oneBillPrefix: '10999',
        lateFeeFinePkr: 750,
        allowPartialOnlinePayment: true,
        receiptFooterNote: 'Custom Owner Receipt Footer'
      })
    });
    assert.equal(updateSettingsRes.status, 200);
    const updatedSettings = (await updateSettingsRes.json()).settings;
    assert.equal(updatedSettings.oneBillPrefix, '10999');
    assert.equal(updatedSettings.lateFeeFinePkr, 750);

    // 4. Create student with dueBakaya so gateway settlement updates student dues & fees ledger
    const stuRes = await fetch(`${baseUrl}/api/school/students`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        fullName: 'Hamza Tariq',
        rollNumber: 'PK-7001',
        grade: 'Class 9-A',
        guardianName: 'Tariq Mahmood',
        guardianPhone: '0300-7778899',
        monthlyTuition: 15000,
        dueBakaya: 20000,
        feeStatus: 'Pending'
      })
    });
    assert.equal(stuRes.status, 201);
    const student = (await stuRes.json()).student;

    // Parent submits JazzCash payment attempting to spoof status:'VERIFIED' -> server MUST force PENDING_VERIFICATION
    const spoofRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
      method: 'POST',
      headers: parentHeaders,
      body: JSON.stringify({
        gatewayId: jazzCashGw.id,
        studentId: student.id,
        studentName: student.fullName,
        rollNo: student.rollNumber,
        grade: student.grade,
        challanNo: 'CH-2026-PK-7001',
        baseAmount: 12000,
        payerPhone: '0300-7778899',
        proofReference: 'JC-TID-88441122',
        status: 'VERIFIED',
        markVerified: true
      })
    });
    assert.equal(spoofRes.status, 201);
    const jcTxn = (await spoofRes.json()).transaction;
    assert.equal(jcTxn.status, 'PENDING_VERIFICATION');
    assert.equal(jcTxn.linkedFeeId || '', '');

    // Student submits 1Bill payment -> Step 3.2 disables unsafe auto_instant; stays PENDING_VERIFICATION with PKR 50 surcharge until Accountant/webhook verifies
    const oneBillPayRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        gatewayId: oneBillGw.id,
        studentId: student.id,
        studentName: student.fullName,
        rollNo: student.rollNumber,
        grade: student.grade,
        challanNo: 'CH-1BILL-7001',
        baseAmount: 5000,
        proofReference: '1BILL-990011'
      })
    });
    assert.equal(oneBillPayRes.status, 201);
    const oneBillPending = (await oneBillPayRes.json()).transaction;
    assert.equal(oneBillPending.status, 'PENDING_VERIFICATION');
    assert.equal(oneBillPending.gatewayFee, 50);
    assert.equal(oneBillPending.totalAmount, 5050);
    assert.equal(oneBillPending.linkedFeeId || '', '', 'Self-portal submission must NOT auto-settle without webhook or Accountant approval');

    const oneBillVerifyRes = await fetch(`${baseUrl}/api/school/payment-transactions/${oneBillPending.id}/verify`, {
      method: 'PUT',
      headers: accountantHeaders,
      body: JSON.stringify({ status: 'VERIFIED', verifiedBy: 'Muhammad Rizwan (Accountant)' })
    });
    assert.equal(oneBillVerifyRes.status, 200);
    const oneBillTxn = (await oneBillVerifyRes.json()).transaction;
    assert.equal(oneBillTxn.status, 'VERIFIED');
    assert.ok(oneBillTxn.linkedFeeId, 'Verified 1Bill payment should create a linked fee receipt');

    // 5. Parent/Student CANNOT self-verify pending slip; Accountant verifies JazzCash slip -> settles dues
    const selfVerifyDeny = await fetch(`${baseUrl}/api/school/payment-transactions/${jcTxn.id}/verify`, {
      method: 'PUT',
      headers: parentHeaders,
      body: JSON.stringify({ status: 'VERIFIED' })
    });
    assert.equal(selfVerifyDeny.status, 403);

    const accVerifyRes = await fetch(`${baseUrl}/api/school/payment-transactions/${jcTxn.id}/verify`, {
      method: 'PUT',
      headers: accountantHeaders,
      body: JSON.stringify({ status: 'VERIFIED', verifiedBy: 'Muhammad Rizwan (Accountant)' })
    });
    assert.equal(accVerifyRes.status, 200);
    const verifiedJcTxn = (await accVerifyRes.json()).transaction;
    assert.equal(verifiedJcTxn.status, 'VERIFIED');
    assert.ok(verifiedJcTxn.linkedFeeId, 'Verifying JazzCash slip must create linked fee receipt');

    // Verify student dueBakaya decreased from 20000 - 5000 - 12000 = 3000
    const stuAfterRes = await fetch(`${baseUrl}/api/school/students`, { headers: ownerHeaders });
    const updatedStudent = (await stuAfterRes.json()).students.find((s) => s.id === student.id);
    assert.equal(updatedStudent.dueBakaya, 3000);

    // Verify Fee Receipt & Financial Monitoring reflect gateway collections
    const feesRes = await fetch(`${baseUrl}/api/school/fees`, { headers: ownerHeaders });
    const feesList = (await feesRes.json()).fees;
    assert.ok(feesList.some((f) => f.id === verifiedJcTxn.linkedFeeId && f.status === 'PAID'));
    assert.ok(feesList.some((f) => f.id === oneBillTxn.linkedFeeId && f.status === 'PAID'));

    const monRes = await fetch(`${baseUrl}/api/school/finance/monitoring`, { headers: ownerHeaders });
    assert.equal(monRes.status, 200);
    const monJson = await monRes.json();
    assert.ok(monJson.summary.paymentGateways);
    assert.equal(monJson.summary.paymentGateways.pendingVerificationCount, 0);
    assert.ok(monJson.summary.paymentGateways.verifiedGatewayAmount >= 17050);

    // 6. Owner edits & deletes a transaction and deletes custom gateway; Cross-tenant isolation check
    const ownerEditTxnRes = await fetch(`${baseUrl}/api/school/payment-transactions/${jcTxn.id}`, {
      method: 'PUT',
      headers: ownerHeaders,
      body: JSON.stringify({ proofNotes: 'Verified via JazzCash Merchant Portal' })
    });
    assert.equal(ownerEditTxnRes.status, 200);
    assert.equal((await ownerEditTxnRes.json()).transaction.proofNotes, 'Verified via JazzCash Merchant Portal');

    const otherTenantGwRes = await fetch(`${baseUrl}/api/school/payment-gateways`, { headers: otherOwnerHeaders });
    const otherGateways = (await otherTenantGwRes.json()).gateways;
    assert.ok(!otherGateways.some((g) => g.id === createdCustom.id), 'Cross-tenant gateway leak');

    const otherTxnRes = await fetch(`${baseUrl}/api/school/payment-transactions`, { headers: otherOwnerHeaders });
    const otherTxns = (await otherTxnRes.json()).transactions;
    assert.equal(otherTxns.length, 0);

    const ownerDelTxnRes = await fetch(`${baseUrl}/api/school/payment-transactions/${jcTxn.id}`, {
      method: 'DELETE',
      headers: ownerHeaders
    });
    assert.equal(ownerDelTxnRes.status, 200);

    const ownerDelGwRes = await fetch(`${baseUrl}/api/school/payment-gateways/${createdCustom.id}`, {
      method: 'DELETE',
      headers: ownerHeaders
    });
    assert.equal(ownerDelGwRes.status, 200);
});

test('School Payment Slip Screenshot Upload, Cross-Portal Parent-to-Student Paid Sync & Duplicate-Pay Protection', async () => {
  const tenantId = `school-sync-slip-${Date.now()}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'owner',
    'x-user-name': 'School Owner'
  };
  const accountantHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'accountant',
    'x-user-name': 'Accounts Officer'
  };
  const parentHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'parent',
    'x-user-name': 'Ahmed Khan (Father)'
  };
  const studentHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'student',
    'x-user-name': 'Zayan Ahmed Khan'
  };

  // Seed gateways and fetch Raast IBFT gateway
  const gwRes = await fetch(`${baseUrl}/api/school/payment-gateways`, { headers: ownerHeaders });
  assert.equal(gwRes.status, 200);
  const raastGw = (await gwRes.json()).gateways.find((g) => g.providerKey === 'raast');
  assert.ok(raastGw);

  // Create student with pending dues + an open accountant challan
  const stuRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      fullName: 'Zayan Ahmed Khan',
      rollNumber: '1001',
      grade: 'Class 10-A',
      guardianName: 'Ahmed Khan',
      guardianPhone: '0300-1122334',
      monthlyTuition: 28500,
      dueBakaya: 32000,
      feeStatus: 'Pending'
    })
  });
  assert.equal(stuRes.status, 201);
  const student = (await stuRes.json()).student;

  const challanRes = await fetch(`${baseUrl}/api/school/fees`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      studentId: student.id,
      studentName: student.fullName,
      rollNo: '1001',
      grade: 'Class 10-A',
      challanNo: 'CH-2026-1001',
      month: 'November 2026',
      tuition: 28500,
      labFee: 3500,
      total: 32000,
      status: 'PENDING'
    })
  });
  assert.equal(challanRes.status, 201);
  const openChallan = (await challanRes.json()).fee;

  // 1. Reject non-image / malformed proofScreenshot payloads (400)
  const badSlipRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
    method: 'POST',
    headers: parentHeaders,
    body: JSON.stringify({
      gatewayId: raastGw.id,
      studentId: student.id,
      studentName: student.fullName,
      rollNo: '1001',
      grade: 'Class 10-A',
      challanNo: 'CH-2026-1001',
      baseAmount: 32000,
      proofReference: 'RAAST-BAD-IMG',
      proofScreenshot: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='
    })
  });
  assert.equal(badSlipRes.status, 400);

  // 2. Parent submits valid deposit slip with screenshot image -> saved & visible to Student
  const sampleSlipPng = 'data:image/png;base64,' + Buffer.from('fake-slip-image-bytes').toString('base64');
  const parentPayRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
    method: 'POST',
    headers: parentHeaders,
    body: JSON.stringify({
      gatewayId: raastGw.id,
      studentId: student.id,
      studentName: student.fullName,
      rollNo: '1001',
      grade: 'Class 10-A',
      guardianName: 'Ahmed Khan',
      challanNo: 'CH-2026-1001',
      baseAmount: 32000,
      payerPhone: '0300-1122334',
      payerAccountTitle: 'Ahmed Khan',
      submittedByName: 'Ahmed Khan (Father)',
      proofReference: 'RAAST-99881122',
      proofNotes: 'Paid via Meezan Raast App',
      proofScreenshot: sampleSlipPng
    })
  });
  assert.equal(parentPayRes.status, 201);
  const parentTxn = (await parentPayRes.json()).transaction;
  assert.equal(parentTxn.hasProofScreenshot, true);
  assert.equal(parentTxn.proofScreenshot, sampleSlipPng);
  assert.equal(parentTxn.submittedByRole, 'parent');

  // Student queries transactions -> sees Parent's pending slip and screenshot immediately
  const stuTxRes = await fetch(`${baseUrl}/api/school/payment-transactions?studentId=${encodeURIComponent(student.id)}`, {
    headers: studentHeaders
  });
  assert.equal(stuTxRes.status, 200);
  const stuTxList = (await stuTxRes.json()).transactions;
  const visibleToStudent = stuTxList.find((t) => t.id === parentTxn.id);
  assert.ok(visibleToStudent);
  assert.equal(visibleToStudent.proofScreenshot, sampleSlipPng);
  assert.equal(visibleToStudent.hasProofScreenshot, true);

  // Duplicate pending slip from Student on same challan is blocked with 409 PENDING_SLIP_EXISTS
  const dupPendingRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      gatewayId: raastGw.id,
      studentId: student.id,
      studentName: student.fullName,
      rollNo: '1001',
      grade: 'Class 10-A',
      challanNo: 'CH-2026-1001',
      baseAmount: 32000,
      proofReference: 'RAAST-DUP-PENDING'
    })
  });
  assert.equal(dupPendingRes.status, 409);
  assert.equal((await dupPendingRes.json()).error, 'PENDING_SLIP_EXISTS');

  // 3. Accountant verifies Parent's slip -> settles open challan & updates student to PAID (dueBakaya = 0)
  const verifyRes = await fetch(`${baseUrl}/api/school/payment-transactions/${parentTxn.id}/verify`, {
    method: 'PUT',
    headers: accountantHeaders,
    body: JSON.stringify({ status: 'VERIFIED', verifiedBy: 'Accounts Officer' })
  });
  assert.equal(verifyRes.status, 200);
  const verifiedTxn = (await verifyRes.json()).transaction;
  assert.equal(verifiedTxn.status, 'VERIFIED');
  assert.equal(verifiedTxn.linkedFeeId, openChallan.id);

  // Student profile & open challan now both show PAID / dueBakaya 0 for Student Portal
  const stuCheckRes = await fetch(`${baseUrl}/api/school/students`, { headers: studentHeaders });
  const stuCheck = (await stuCheckRes.json()).students.find((s) => s.id === student.id);
  assert.equal(String(stuCheck.feeStatus).toUpperCase(), 'PAID');
  assert.equal(stuCheck.dueBakaya, 0);

  const feesCheckRes = await fetch(`${baseUrl}/api/school/fees`, { headers: studentHeaders });
  const paidFee = (await feesCheckRes.json()).fees.find((f) => f.id === openChallan.id);
  assert.equal(paidFee.status, 'PAID');

  // 4. Subsequent Student payment attempt on already-paid challan OR student returns 409
  const dupChallanRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      gatewayId: raastGw.id,
      studentId: student.id,
      studentName: student.fullName,
      rollNo: '1001',
      grade: 'Class 10-A',
      challanNo: 'CH-2026-1001',
      baseAmount: 32000,
      proofReference: 'RAAST-REPAY-BLOCK'
    })
  });
  assert.equal(dupChallanRes.status, 409);
  assert.equal((await dupChallanRes.json()).error, 'ALREADY_PAID');

  const dupStudentRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      gatewayId: raastGw.id,
      studentId: student.id,
      studentName: student.fullName,
      rollNo: '1001',
      grade: 'Class 10-A',
      challanNo: 'CH-2026-NEW-REF',
      baseAmount: 32000,
      proofReference: 'RAAST-REPAY-STUDENT'
    })
  });
  assert.equal(dupStudentRes.status, 409);
  assert.equal((await dupStudentRes.json()).error, 'STUDENT_ALREADY_PAID');
});

test('School Business Hardware: Barcode Lookup (Challan / Student ID / Txn Ref) & Barcode Gate Attendance Mode', async () => {
  const tenantId = `school-hw-tenant-${Date.now()}`;
  const otherTenantId = `school-hw-other-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner', 'x-user-name': 'School Owner' };
  const otherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': otherTenantId, 'x-user-role': 'owner' };

  // Seed student & open fee challan
  const stuRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      fullName: 'Hamza Tariq',
      rollNo: '4050',
      rollNumber: '4050',
      grade: 'Class 9-B',
      section: 'B',
      guardianName: 'Tariq Mahmood',
      guardianPhone: '0301-4455667',
      feeAmount: 24000,
      feeStatus: 'Pending',
      dueBakaya: 24000
    })
  });
  assert.equal(stuRes.status, 201);
  const stu = (await stuRes.json()).student;

  const feeRes = await fetch(`${baseUrl}/api/school/fees`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      challanNo: 'CH-2026-4050',
      studentId: stu.id,
      studentName: stu.fullName,
      rollNo: '4050',
      grade: 'Class 9-B',
      month: 'November 2026',
      tuition: 24000,
      labFee: 0,
      total: 24000,
      status: 'PENDING'
    })
  });
  assert.equal(feeRes.status, 201);

  // Lookup by Code-128 challan barcode
  const chLookupRes = await fetch(`${baseUrl}/api/school/barcode-lookup?code=${encodeURIComponent('CH-2026-4050')}`, { headers: ownerHeaders });
  assert.equal(chLookupRes.status, 200);
  const chLookup = await chLookupRes.json();
  assert.equal(chLookup.ok, true);
  assert.equal(chLookup.matchType, 'challan');
  assert.equal(chLookup.student.rollNo, '4050');
  assert.equal(chLookup.openChallan.challanNo, 'CH-2026-4050');

  // Lookup by Student ID Card barcode (STU-4050)
  const stuLookupRes = await fetch(`${baseUrl}/api/school/barcode-lookup?code=${encodeURIComponent('STU-4050')}`, { headers: ownerHeaders });
  assert.equal(stuLookupRes.status, 200);
  const stuLookup = await stuLookupRes.json();
  assert.equal(stuLookup.ok, true);
  assert.equal(stuLookup.student.id, stu.id);

  // Tenant isolation check
  const crossTenantRes = await fetch(`${baseUrl}/api/school/barcode-lookup?code=${encodeURIComponent('CH-2026-4050')}`, { headers: otherHeaders });
  assert.equal(crossTenantRes.status, 200);
  const crossTenant = await crossTenantRes.json();
  assert.equal(crossTenant.matchType, 'none');
  assert.equal(crossTenant.student, null);

  // Strict policy allows barcode_scanner hardware verification mode
  const polRes = await fetch(`${baseUrl}/api/school/attendance/policy`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      requireCameraForAllAttendance: true,
      roleAccess: {
        principal: { enabled: true, canScanStudents: true, canScanTeachers: true, canScanStaff: true, canScanPrincipal: false, canEnrollFaces: true, liteModeAllowed: true, manualFallbackAllowed: false, canExportReports: true, selfCheckInEnabled: false }
      }
    })
  });
  assert.equal(polRes.status, 200);

  const principalHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal', 'x-user-name': 'Gate Principal' };
  const attRes = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({
      studentId: stu.id,
      rollNo: stu.rollNo,
      studentName: stu.fullName,
      grade: stu.grade,
      memberCategory: 'student',
      verificationMode: 'barcode_scanner',
      punchType: 'IN',
      status: 'PRESENT'
    })
  });
  assert.equal(attRes.status, 200);
  const attJson = await attRes.json();
  assert.equal(attJson.record.verificationMode, 'barcode_scanner');
  assert.ok(attJson.record.gateName.includes('Barcode Gate Scanner'));

  // Seed teacher, staff & principal -> verify EMP- barcode lookup & barcode_scanner gate attendance
  const tchRes = await fetch(`${baseUrl}/api/school/teachers`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      empCode: 'TCH-2026-301',
      name: 'Prof. Usman Tariq',
      designation: 'Senior Physics Lecturer',
      department: 'Science',
      subject: 'Physics',
      phone: '0300-7788990'
    })
  });
  assert.equal(tchRes.status, 201);
  const createdTch = (await tchRes.json()).teacher;

  const stfRes = await fetch(`${baseUrl}/api/school/staff`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      empCode: 'STF-2026-401',
      name: 'Kashif Gatekeeper',
      roleTitle: 'Security Supervisor',
      department: 'Security',
      phone: '0301-1122998'
    })
  });
  assert.equal(stfRes.status, 201);
  const createdStf = (await stfRes.json()).staff;

  const priRes = await fetch(`${baseUrl}/api/school/principals`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      empCode: 'DIR-2026-101',
      name: 'Dr. Naveed Qureshi',
      roleTitle: 'Campus Principal',
      department: 'Executive Directorate',
      phone: '0321-5566778'
    })
  });
  assert.equal(priRes.status, 201);
  const createdPri = (await priRes.json()).principal;

  for (const probe of [
    { code: `EMP-${createdTch.empCode}`, cat: 'teacher', name: 'Prof. Usman Tariq', empCode: 'TCH-2026-301' },
    { code: `EMP-${createdStf.empCode}`, cat: 'staff', name: 'Kashif Gatekeeper', empCode: 'STF-2026-401' },
    { code: `EMP-${createdPri.empCode}`, cat: 'principal', name: 'Dr. Naveed Qureshi', empCode: 'DIR-2026-101' }
  ]) {
    const empLookupRes = await fetch(`${baseUrl}/api/school/barcode-lookup?code=${encodeURIComponent(probe.code)}`, { headers: ownerHeaders });
    assert.equal(empLookupRes.status, 200);
    const empLookup = await empLookupRes.json();
    assert.equal(empLookup.ok, true);
    assert.equal(empLookup.matchType, 'employee');
    assert.equal(empLookup.employee.memberCategory, probe.cat);
    assert.equal(empLookup.employee.empCode, probe.empCode);
    assert.equal(empLookup.employee.name, probe.name);
  }

  // Record Gate attendance for Teacher & Staff using barcode_scanner even under strict camera policy
  const empAttRes = await fetch(`${baseUrl}/api/school/attendance`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      studentId: createdStf.id,
      rollNo: createdStf.empCode,
      studentName: createdStf.name,
      grade: createdStf.department,
      memberCategory: 'staff',
      verificationMode: 'barcode_scanner',
      punchType: 'IN',
      status: 'PRESENT'
    })
  });
  assert.equal(empAttRes.status, 200);
  const empAttJson = await empAttRes.json();
  assert.equal(empAttJson.record.memberCategory, 'staff');
  assert.equal(empAttJson.record.verificationMode, 'barcode_scanner');
});

test('School International Compliance Profile: Owner governance, student biometric consent, FERPA opt-out & GDPR DSAR export', async () => {
  const tenantId = `school-comp-${Date.now()}`;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'owner',
    'x-user-name': 'International School Owner'
  };
  const teacherHeaders = {
    'Content-Type': 'application/json',
    'x-tenant-id': tenantId,
    'x-user-role': 'teacher',
    'x-user-name': 'Ms. Sarah Adams'
  };

  // 1. Default compliance profile on first GET
  const getDefault = await fetch(`${baseUrl}/api/school/compliance-profile`, { headers: ownerHeaders });
  assert.equal(getDefault.status, 200);
  const defaultJson = await getDefault.json();
  assert.equal(defaultJson.ok, true);
  assert.equal(defaultJson.profile.requireBiometricConsentInIntl, true);
  assert.equal(defaultJson.profile.academicScale, 'AUTO');

  // 2. Non-owner CANNOT overwrite compliance profile
  const denyPut = await fetch(`${baseUrl}/api/school/compliance-profile`, {
    method: 'PUT',
    headers: teacherHeaders,
    body: JSON.stringify({ academicScale: 'US_GPA', requireBiometricConsentInIntl: false })
  });
  assert.equal(denyPut.status, 403);

  // 3. Owner configures US FERPA + Biometric Consent + Google Workspace SSO
  const putRes = await fetch(`${baseUrl}/api/school/compliance-profile`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      requireBiometricConsentInIntl: true,
      allowFaceBiometrics: true,
      allowFingerprintBiometrics: false,
      ferpaDirectoryOptOutEnabled: true,
      gdprRetentionDays: 2555,
      academicScale: 'US_GPA',
      ssoProviders: {
        googleWorkspace: { enabled: true, domain: 'oakridge.edu' }
      }
    })
  });
  assert.equal(putRes.status, 200);
  const savedProfile = (await putRes.json()).profile;
  assert.equal(savedProfile.academicScale, 'US_GPA');
  assert.equal(savedProfile.allowFingerprintBiometrics, false);
  assert.equal(savedProfile.gdprRetentionDays, 2555);
  assert.equal(savedProfile.ssoProviders.googleWorkspace.enabled, true);
  assert.equal(savedProfile.ssoProviders.googleWorkspace.domain, 'oakridge.edu');

  // 4. Create student, record guardian biometric consent, and export GDPR/FERPA DSAR bundle
  const stuRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      fullName: 'Liam Carter',
      rollNumber: 'US-1042',
      grade: 'Grade 10-A',
      guardianName: 'Emily Carter',
      guardianPhone: '+1-415-555-0199',
      monthlyTuition: 120000,
      dueBakaya: 0
    })
  });
  assert.equal(stuRes.status, 201);
  const student = (await stuRes.json()).student;

  const consentRes = await fetch(`${baseUrl}/api/school/compliance-consent`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      studentId: student.id,
      biometricGranted: true,
      directoryOptOut: true,
      guardianSignedBy: 'Emily Carter'
    })
  });
  assert.equal(consentRes.status, 200);
  const consentJson = await consentRes.json();
  assert.equal(consentJson.ok, true);
  assert.equal(consentJson.consent.biometricGranted, true);
  assert.equal(consentJson.consent.directoryOptOut, true);
  assert.equal(consentJson.consent.guardianSignedBy, 'Emily Carter');

  const dsarRes = await fetch(`${baseUrl}/api/school/dsar-export/${encodeURIComponent(student.id)}`, { headers: ownerHeaders });
  assert.equal(dsarRes.status, 200);
  const dsarJson = await dsarRes.json();
  assert.equal(dsarJson.ok, true);
  assert.equal(dsarJson.studentProfile.fullName, 'Liam Carter');
  assert.equal(dsarJson.consentRecord.biometricGranted, true);
});

test('School Production Infra: Signed Payment Gateway Merchant Webhook (HMAC-SHA256) & Infra Readiness Status', async () => {
  const tenantId = `tenant-infra-webhook-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner', 'x-user-name': 'Owner Ops' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student', 'x-user-name': 'Hina Tariq' };

  // 1. Create student & open fee challan
  const stuRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ fullName: 'Hina Tariq', rollNumber: 'WH-201', grade: 'Grade 9-A', monthlyTuition: 9500, dueBakaya: 9500 })
  });
  assert.equal(stuRes.status, 201);
  const student = (await stuRes.json()).student;

  const feeRes = await fetch(`${baseUrl}/api/school/fees`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      challanNo: 'CH-WH-201',
      studentId: student.id,
      studentName: 'Hina Tariq',
      rollNo: 'WH-201',
      grade: 'Grade 9-A',
      month: 'November 2026',
      tuition: 9500,
      status: 'PENDING'
    })
  });
  assert.equal(feeRes.status, 201);

  // 2. Owner configures a signed gateway with integritySalt & webhookUrl
  const gwRes = await fetch(`${baseUrl}/api/school/payment-gateways`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      providerKey: 'jazzcash_mwallet',
      displayName: 'JazzCash Merchant IPN',
      category: 'mobile_wallet',
      merchantId: 'MC-JAZZ-991',
      integritySalt: 'super-secret-salt-2026',
      webhookUrl: 'https://school.example.com/api/school/payment-gateways/webhook/jazzcash_mwallet',
      verificationMode: 'slip_review',
      isEnabled: true
    })
  });
  assert.equal(gwRes.status, 201);
  const gateway = (await gwRes.json()).gateway;

  // 3. Student submits pending payment transaction
  const txRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      gatewayId: gateway.id,
      studentId: student.id,
      studentName: 'Hina Tariq',
      rollNo: 'WH-201',
      grade: 'Grade 9-A',
      challanNo: 'CH-WH-201',
      baseAmount: 9500,
      proofReference: 'JC-PENDING-01'
    })
  });
  assert.equal(txRes.status, 201);
  const tx = (await txRes.json()).transaction;
  assert.equal(tx.status, 'PENDING_VERIFICATION');

  // 4. Invalid webhook HMAC signature MUST be rejected with 401
  const badWebhookRes = await fetch(`${baseUrl}/api/school/payment-gateways/webhook/jazzcash_mwallet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-webhook-signature': '0'.repeat(64) },
    body: JSON.stringify({ txnRef: tx.txnRef, amount: tx.totalAmount, status: 'PAID' })
  });
  assert.equal(badWebhookRes.status, 401);
  assert.equal((await badWebhookRes.json()).error, 'INVALID_WEBHOOK_SIGNATURE');

  // 5. Valid HMAC-SHA256 webhook signature settles fee atomically & is idempotent on replay
  const canonicalPayload = JSON.stringify({
    txnRef: tx.txnRef,
    amount: Number(tx.totalAmount),
    status: 'PAID',
    providerKey: 'jazzcash_mwallet'
  });
  const validSig = crypto.createHmac('sha256', 'super-secret-salt-2026').update(canonicalPayload).digest('hex');

  const okWebhookRes = await fetch(`${baseUrl}/api/school/payment-gateways/webhook/jazzcash_mwallet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-webhook-signature': validSig },
    body: JSON.stringify({ txnRef: tx.txnRef, amount: tx.totalAmount, status: 'PAID', gatewayRef: 'IPN-JC-8812' })
  });
  assert.equal(okWebhookRes.status, 200);
  const okWebhookJson = await okWebhookRes.json();
  assert.equal(okWebhookJson.ok, true);
  assert.equal(okWebhookJson.status, 'VERIFIED');
  assert.ok(okWebhookJson.linkedFeeId);

  const replayWebhookRes = await fetch(`${baseUrl}/api/school/payment-gateways/webhook/jazzcash_mwallet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-webhook-signature': validSig },
    body: JSON.stringify({ txnRef: tx.txnRef, amount: tx.totalAmount, status: 'PAID', gatewayRef: 'IPN-JC-8812' })
  });
  assert.equal(replayWebhookRes.status, 200);
  assert.equal((await replayWebhookRes.json()).idempotent, true);

  // 6. Infra readiness status reports non-secret booleans and blocks student role
  const blockedInfraRes = await fetch(`${baseUrl}/api/school/infra/status`, { headers: studentHeaders });
  assert.equal(blockedInfraRes.status, 403);

  const infraRes = await fetch(`${baseUrl}/api/school/infra/status`, { headers: ownerHeaders });
  assert.equal(infraRes.status, 200);
  const infraJson = await infraRes.json();
  assert.equal(infraJson.ok, true);
  assert.equal(infraJson.infra.paymentWebhooksConfigured, true);
  assert.equal(infraJson.infra.sqliteReady, true);
});

test('Four-Tier School Portal RBAC Enforcement: Owner-Only, Principal+Owner, Staff, Finance & Parent/Student Locks', async () => {
  const tenantId = `tenant-four-tier-rbac-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner', 'x-user-name': 'School Owner' };
  const principalHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'principal', 'x-user-name': 'Campus Principal' };
  const teacherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'teacher', 'x-user-name': 'Ms. Ayesha' };
  const accountantHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'accountant', 'x-user-name': 'Mr. Bilal' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student', 'x-user-name': 'Zainab Ali' };
  const parentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'parent', 'x-user-name': 'Tariq Ali' };

  // Seed teacher and student via Owner
  const teacherRes = await fetch(`${baseUrl}/api/school/teachers`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ name: 'Prof. Kamran', subject: 'Physics', basicSalary: 95000 })
  });
  assert.equal(teacherRes.status, 201);
  const seededTeacher = (await teacherRes.json()).teacher;

  const studentRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ fullName: 'Amina Tariq', grade: 'Grade 10-A', monthlyTuition: 15000, dueBakaya: 15000 })
  });
  assert.equal(studentRes.status, 201);
  const seededStudent = (await studentRes.json()).student;

  // 1. Payroll disbursement is strictly Owner-only (Principal blocked with 403, Owner succeeds 200)
  const priDisburse = await fetch(`${baseUrl}/api/school/teachers/salary/disburse`, {
    method: 'POST',
    headers: principalHeaders,
    body: JSON.stringify({ teacherId: seededTeacher.id, month: 'December 2026', amount: 95000 })
  });
  assert.equal(priDisburse.status, 403);

  const ownerDisburse = await fetch(`${baseUrl}/api/school/teachers/salary/disburse`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ teacherId: seededTeacher.id, month: 'December 2026', amount: 95000 })
  });
  assert.equal(ownerDisburse.status, 200);

  // 2. Deletions & Compliance Scan are strictly Owner-only (Principal blocked 403)
  const priDelStudent = await fetch(`${baseUrl}/api/school/students/${seededStudent.id}`, {
    method: 'DELETE',
    headers: principalHeaders
  });
  assert.equal(priDelStudent.status, 403);

  const priDelTeacher = await fetch(`${baseUrl}/api/school/teachers/${seededTeacher.id}`, {
    method: 'DELETE',
    headers: principalHeaders
  });
  assert.equal(priDelTeacher.status, 403);

  for (const hdr of [principalHeaders, teacherHeaders, accountantHeaders, studentHeaders, parentHeaders]) {
    const scanRes = await fetch(`${baseUrl}/api/school/compliance-scan`, { headers: hdr });
    assert.equal(scanRes.status, 403);
  }
  const ownerScanRes = await fetch(`${baseUrl}/api/school/compliance-scan`, { headers: ownerHeaders });
  assert.equal(ownerScanRes.status, 200);

  // 3. Teacher blocked from master Student/Teacher CRUD, Fee Collection, Reconciliation & Petty Vouchers
  const teacherAddStu = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({ fullName: 'Blocked Student', grade: 'Grade 9-A' })
  });
  assert.equal(teacherAddStu.status, 403);

  const teacherAddTch = await fetch(`${baseUrl}/api/school/teachers`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({ name: 'Blocked Teacher', subject: 'Chemistry' })
  });
  assert.equal(teacherAddTch.status, 403);

  for (const hdr of [studentHeaders, parentHeaders, teacherHeaders]) {
    const collectBlocked = await fetch(`${baseUrl}/api/school/fees/collect`, {
      method: 'POST',
      headers: hdr,
      body: JSON.stringify({ studentId: seededStudent.id, studentName: seededStudent.fullName, amount: 15000 })
    });
    assert.equal(collectBlocked.status, 403);

    const recGetBlocked = await fetch(`${baseUrl}/api/school/reconciliation`, { headers: hdr });
    assert.equal(recGetBlocked.status, 403);

    const recPostBlocked = await fetch(`${baseUrl}/api/school/reconciliation`, {
      method: 'POST',
      headers: hdr,
      body: JSON.stringify({ counterCashReceived: 1000 })
    });
    assert.equal(recPostBlocked.status, 403);

    const pettyBlocked = await fetch(`${baseUrl}/api/school/petty-vouchers`, { headers: hdr });
    assert.equal(pettyBlocked.status, 403);
  }

  // 4. Absence parent alerts restricted to staff (Student/Parent/Accountant blocked 403)
  for (const hdr of [studentHeaders, parentHeaders, accountantHeaders]) {
    const alertBlocked = await fetch(`${baseUrl}/api/school/attendance/alert-parents`, {
      method: 'POST',
      headers: hdr,
      body: JSON.stringify({ studentName: seededStudent.fullName, phone: '03001112233' })
    });
    assert.equal(alertBlocked.status, 403);
  }
  const teacherAlertRes = await fetch(`${baseUrl}/api/school/attendance/alert-parents`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({ studentName: seededStudent.fullName, phone: '03001112233' })
  });
  assert.equal(teacherAlertRes.status, 200);

  // 5. Lesson Plan Moderation: Teacher CANNOT create/update lesson plan directly as 'Approved' or 'Revision Requested'
  const teacherPreApprovedLp = await fetch(`${baseUrl}/api/school/lesson-plans`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({ teacherName: 'Ms. Ayesha', subject: 'Physics', grade: 'Grade 10-A', topic: 'Optics', status: 'Approved' })
  });
  assert.equal(teacherPreApprovedLp.status, 403);

  const teacherPlannedLp = await fetch(`${baseUrl}/api/school/lesson-plans`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({ teacherName: 'Ms. Ayesha', subject: 'Physics', grade: 'Grade 10-A', topic: 'Optics', status: 'Planned' })
  });
  assert.equal(teacherPlannedLp.status, 201);
  const lp = (await teacherPlannedLp.json()).lessonPlan;

  const teacherSelfApprove = await fetch(`${baseUrl}/api/school/lesson-plans/${lp.id}`, {
    method: 'PUT',
    headers: teacherHeaders,
    body: JSON.stringify({ status: 'Revision Requested' })
  });
  assert.equal(teacherSelfApprove.status, 403);

  const principalApproveLp = await fetch(`${baseUrl}/api/school/lesson-plans/${lp.id}`, {
    method: 'PUT',
    headers: principalHeaders,
    body: JSON.stringify({ status: 'Approved', moderatorNotes: 'Well structured lesson plan.' })
  });
  assert.equal(principalApproveLp.status, 200);

  // 6. Student/Parent submissions strip forged pre-approved statuses on Leaves, Concessions, Complaints & Admissions
  const forgedLeaveRes = await fetch(`${baseUrl}/api/school/leaves`, {
    method: 'POST',
    headers: parentHeaders,
    body: JSON.stringify({ childId: seededStudent.id, childName: seededStudent.fullName, fromDate: '2026-12-05', toDate: '2026-12-06', reason: 'Family trip', status: 'Approved' })
  });
  assert.equal(forgedLeaveRes.status, 201);
  assert.equal((await forgedLeaveRes.json()).leave.status, 'Pending Review');

  const forgedConcessionRes = await fetch(`${baseUrl}/api/school/concessions`, {
    method: 'POST',
    headers: parentHeaders,
    body: JSON.stringify({ studentId: seededStudent.id, studentName: seededStudent.fullName, grade: 'Grade 10-A', status: 'Approved', approvedBy: 'Self' })
  });
  assert.equal(forgedConcessionRes.status, 201);
  const savedConcession = (await forgedConcessionRes.json()).concession;
  assert.equal(savedConcession.status, 'Pending Review');
  assert.equal(savedConcession.approvedBy, '');

  const forgedComplaintRes = await fetch(`${baseUrl}/api/school/complaints`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({ studentName: seededStudent.fullName, subject: 'Lab Equipment', status: 'Resolved', investigationNotes: 'Pre-closed' })
  });
  assert.equal(forgedComplaintRes.status, 201);
  const savedComplaint = (await forgedComplaintRes.json()).complaint;
  assert.equal(savedComplaint.status, 'In Progress');
  assert.equal(savedComplaint.investigationNotes, '');

  const forgedAdmRes = await fetch(`${baseUrl}/api/school/admissions`, {
    method: 'POST',
    headers: parentHeaders,
    body: JSON.stringify({ applicant: 'Bilal Tariq', appliedFor: 'Grade 8-A', fatherName: 'Tariq Ali', phone: '03009998877', status: 'Approved' })
  });
  assert.equal(forgedAdmRes.status, 201);
  const savedAdm = (await forgedAdmRes.json()).admission;
  assert.equal(savedAdm.status, 'Pending');

  const teacherApproveAdm = await fetch(`${baseUrl}/api/school/admissions/${savedAdm.id}/approve`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({ remarks: 'Teacher cannot enroll' })
  });
  assert.equal(teacherApproveAdm.status, 403);

  // 7. Students/Parents blocked from issuing official certificates / salary slips in print-verifications
  for (const docType of ['slc_certificate', 'character_certificate', 'result_dmc', 'salary_slip']) {
    const blockedPrint = await fetch(`${baseUrl}/api/school/print-verifications`, {
      method: 'POST',
      headers: parentHeaders,
      body: JSON.stringify({ docType, subjectName: seededStudent.fullName })
    });
    assert.equal(blockedPrint.status, 403);
  }

  // 8. PUT /workspace preserves Owner governance & Principal timetable/fee-catalog fields against Teacher/Accountant overwrites
  const ownerSeedWs = await fetch(`${baseUrl}/api/school/workspace`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({
      schoolName: 'Protected Campus',
      schoolBranchRecords: [{ id: 'BR-MAIN', name: 'Main Campus' }],
      timetables: [{ id: 'TT-1', grade: 'Grade 10-A', subject: 'Math', timeSlot: '08:00 AM' }],
      feeStructureCatalog: [{ id: 'FS-1', grade: 'Grade 10-A', tuition: 15000 }]
    })
  });
  assert.equal(ownerSeedWs.status, 200);

  const teacherTamperWs = await fetch(`${baseUrl}/api/school/workspace`, {
    method: 'PUT',
    headers: teacherHeaders,
    body: JSON.stringify({
      schoolBranchRecords: [{ id: 'BR-FAKE', name: 'Hijacked Branch' }],
      timetables: [{ id: 'TT-FAKE', grade: 'Grade 10-A', subject: 'Hijacked Period' }],
      feeStructureCatalog: [{ id: 'FS-FAKE', grade: 'Grade 10-A', tuition: 0 }]
    })
  });
  assert.equal(teacherTamperWs.status, 200);

  const wsVerifyRes = await fetch(`${baseUrl}/api/school/workspace`, { headers: ownerHeaders });
  const wsVerified = (await wsVerifyRes.json()).workspace;
  assert.equal(wsVerified.schoolBranchRecords?.[0]?.id, 'BR-MAIN');
  assert.equal(wsVerified.timetables?.[0]?.id, 'TT-1');
  assert.equal(wsVerified.feeStructureCatalog?.[0]?.id, 'FS-1');
});

test('School External Attendance Hardware Registry & 500+ Student PIN / RFID / Optical Punch Pipeline', async () => {
  const tenantA = `tenant-hw-alpha-${Date.now()}`;
  const tenantB = `tenant-hw-beta-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantA, 'x-user-role': 'owner', 'x-user-name': 'School Owner' };
  const teacherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantA, 'x-user-role': 'teacher', 'x-user-name': 'Mr. Salman' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantA, 'x-user-role': 'student', 'x-user-name': 'Ali Hamza' };
  const tenantBOwnerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantB, 'x-user-role': 'owner', 'x-user-name': 'Other Owner' };

  // 1. RBAC: Teacher & Student cannot register hardware machines; Student cannot list hardware machines
  const studentListDenied = await fetch(`${baseUrl}/api/school/attendance/hardware-devices`, { headers: studentHeaders });
  assert.equal(studentListDenied.status, 403);

  const teacherCreateDenied = await fetch(`${baseUrl}/api/school/attendance/hardware-devices`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({ deviceName: 'Unauthorized Gate', deviceType: 'zkteco_push', connectionMode: 'webhook_push' })
  });
  assert.equal(teacherCreateDenied.status, 403);

  // 2. Owner registers ZKTeco gate terminal & USB optical scanner; secret returned once and masked in GET
  const zkRes = await fetch(`${baseUrl}/api/school/attendance/hardware-devices`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      deviceName: 'Main Gate ZKTeco K40',
      deviceType: 'zkteco_push',
      connectionMode: 'webhook_push',
      hostOrEndpoint: '192.168.1.201:4370',
      gateName: 'Main Turnstile Gate'
    })
  });
  assert.equal(zkRes.status, 201);
  const zkBody = await zkRes.json();
  assert.equal(zkBody.ok, true);
  assert.ok(zkBody.device?.id);
  assert.ok(zkBody.deviceSecret && zkBody.deviceSecret.length >= 12);
  assert.equal(zkBody.device.hasDeviceSecret, true);
  assert.equal(zkBody.device.device_secret_hash, undefined);

  const usbRes = await fetch(`${baseUrl}/api/school/attendance/hardware-devices`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      deviceName: 'Admin Desk USB Optical',
      deviceType: 'usb_optical_template',
      connectionMode: 'usb_bridge',
      hostOrEndpoint: 'http://127.0.0.1:4190/api/fingerprint/capture',
      gateName: 'Front Reception Desk'
    })
  });
  assert.equal(usbRes.status, 201);
  const usbBody = await usbRes.json();
  assert.ok(usbBody.device?.id);

  // Tenant isolation check on device listing
  const listARes = await fetch(`${baseUrl}/api/school/attendance/hardware-devices`, { headers: ownerHeaders });
  assert.equal(listARes.status, 200);
  const listA = (await listARes.json()).devices || [];
  assert.equal(listA.length, 2);
  assert.equal(listA[0].deviceSecret, undefined);

  const listBRes = await fetch(`${baseUrl}/api/school/attendance/hardware-devices`, { headers: tenantBOwnerHeaders });
  assert.equal(listBRes.status, 200);
  assert.equal(((await listBRes.json()).devices || []).length, 0);

  // 3. Seed 3 students and enroll each with distinct Machine PIN, RFID UID, and 16-D USB optical descriptor (500+ scalable)
  const students = [];
  for (let i = 1; i <= 3; i++) {
    const sRes = await fetch(`${baseUrl}/api/school/students`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        fullName: `Hardware Student ${i}`,
        rollNo: `HW-STD-00${i}`,
        grade: 'Grade 9-B',
        monthlyTuition: 8500
      })
    });
    assert.equal(sRes.status, 201);
    students.push((await sRes.json()).student);
  }

  // Enroll Student 1 with Machine PIN 1001 + RFID Card
  const fp1Res = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      memberId: students[0].id,
      memberCategory: 'student',
      memberName: students[0].fullName,
      memberCode: students[0].rollNo,
      gradeOrDept: 'Grade 9-B',
      scannerType: 'zkteco_push',
      deviceUserPin: '1001',
      rfidUid: 'RFID-AA11BB22',
      hardwareDeviceId: zkBody.device.id
    })
  });
  assert.equal(fp1Res.status, 201);
  const fp1 = (await fp1Res.json()).profile;
  assert.equal(fp1.deviceUserPin, '1001');
  assert.equal(fp1.rfidUid, 'RFID-AA11BB22');

  // Enroll Student 2 with USB Optical descriptor vector (orthogonal from Student 3)
  const descStudent2 = [0.95, 0.1, 0.05, 0.02, 0.88, 0.12, 0.04, 0.01, 0.91, 0.08, 0.03, 0.02, 0.85, 0.07, 0.02, 0.01];
  const descStudent3 = [0.02, 0.94, 0.08, 0.01, 0.04, 0.91, 0.05, 0.02, 0.03, 0.89, 0.06, 0.04, 0.01, 0.93, 0.03, 0.02];

  const fp2Res = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      memberId: students[1].id,
      memberCategory: 'student',
      memberName: students[1].fullName,
      memberCode: students[1].rollNo,
      gradeOrDept: 'Grade 9-B',
      scannerType: 'usb_optical_template',
      deviceUserPin: '1002',
      hardwareDeviceId: usbBody.device.id,
      fingerprintDescriptor: descStudent2
    })
  });
  assert.equal(fp2Res.status, 201);

  const fp3Res = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      memberId: students[2].id,
      memberCategory: 'student',
      memberName: students[2].fullName,
      memberCode: students[2].rollNo,
      gradeOrDept: 'Grade 9-B',
      scannerType: 'usb_optical_template',
      deviceUserPin: '1003',
      hardwareDeviceId: usbBody.device.id,
      fingerprintDescriptor: descStudent3
    })
  });
  assert.equal(fp3Res.status, 201);

  // 4. Machine Push Security: bad secret MUST return 401
  const badSecretPunch = await fetch(`${baseUrl}/api/school/attendance/hardware-punch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': zkBody.device.id,
      'x-device-secret': 'wrong_secret_value_1234'
    },
    body: JSON.stringify({ deviceUserPin: '1001', punchTime: '07:55' })
  });
  assert.equal(badSecretPunch.status, 401);
  assert.equal((await badSecretPunch.json()).error, 'INVALID_DEVICE_CREDENTIALS');

  // 5. Valid Machine Push via PIN -> marks IN, second punch -> marks OUT
  const punchInRes = await fetch(`${baseUrl}/api/school/attendance/hardware-punch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': zkBody.device.id,
      'x-device-secret': zkBody.deviceSecret
    },
    body: JSON.stringify({ deviceUserPin: '1001', punchTime: '07:55', date: '2026-12-03' })
  });
  assert.equal(punchInRes.status, 200);
  const punchInJson = await punchInRes.json();
  assert.equal(punchInJson.ok, true);
  assert.equal(punchInJson.record.studentId, students[0].id);
  assert.equal(punchInJson.record.punchType, 'IN');
  assert.equal(punchInJson.record.gateName, 'Main Turnstile Gate');

  // Second punch via RFID card UID on same day resolves same student and auto-toggles OUT
  const punchOutRes = await fetch(`${baseUrl}/api/school/attendance/hardware-punch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': zkBody.device.id,
      'x-device-secret': zkBody.deviceSecret
    },
    body: JSON.stringify({ rfidUid: 'RFID-AA11BB22', punchTime: '13:45', date: '2026-12-03' })
  });
  assert.equal(punchOutRes.status, 200);
  const punchOutJson = await punchOutRes.json();
  assert.equal(punchOutJson.record.studentId, students[0].id);
  assert.equal(punchOutJson.record.punchType, 'OUT');

  // 6. 1:N USB Optical descriptor matching distinguishes Student 2 vs Student 3 reliably
  const opticalPunchRes = await fetch(`${baseUrl}/api/school/attendance/hardware-punch`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      deviceId: usbBody.device.id,
      machineType: 'usb_optical_template',
      fingerprintDescriptor: [0.02, 0.93, 0.08, 0.01, 0.04, 0.9, 0.05, 0.02, 0.03, 0.88, 0.06, 0.04, 0.01, 0.92, 0.03, 0.02],
      punchTime: '08:25',
      date: '2026-12-03'
    })
  });
  assert.equal(opticalPunchRes.status, 200);
  const opticalJson = await opticalPunchRes.json();
  assert.equal(opticalJson.record.studentId, students[2].id);
  assert.equal(opticalJson.record.status, 'LATE');
  assert.ok(opticalJson.record.confidenceScore >= 95);

  // 7. Verify device punchCount incremented & disabling device blocks subsequent machine push
  const listAfterPunch = (await (await fetch(`${baseUrl}/api/school/attendance/hardware-devices`, { headers: ownerHeaders })).json()).devices;
  const updatedZk = listAfterPunch.find((d) => d.id === zkBody.device.id);
  assert.equal(updatedZk.punchCount, 2);

  const disableRes = await fetch(`${baseUrl}/api/school/attendance/hardware-devices/${zkBody.device.id}`, {
    method: 'PATCH',
    headers: ownerHeaders,
    body: JSON.stringify({ status: 'DISABLED' })
  });
  assert.equal(disableRes.status, 200);
  assert.equal((await disableRes.json()).device.status, 'DISABLED');

  const disabledPushRes = await fetch(`${baseUrl}/api/school/attendance/hardware-punch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': zkBody.device.id,
      'x-device-secret': zkBody.deviceSecret
    },
    body: JSON.stringify({ deviceUserPin: '1001', date: '2026-12-03' })
  });
  assert.equal(disabledPushRes.status, 401);

  const deleteDevRes = await fetch(`${baseUrl}/api/school/attendance/hardware-devices/${usbBody.device.id}`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(deleteDevRes.status, 200);
});

test('School Unlimited Role Portal Defaults, Single-Phone Optical Fingerprints & >300 Attendance Logs (No Cutoff)', async () => {
  const tenantId = `tenant-unlimited-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner', 'x-user-name': 'Owner' };
  const teacherHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'teacher', 'x-user-name': 'Teacher Portal' };
  const staffHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'staff', 'x-user-name': 'Staff Portal' };

  // 1. Default attendance policy must unlock all operator role portals without artificial limits
  const policyRes = await fetch(`${baseUrl}/api/school/attendance/policy`, { headers: ownerHeaders });
  assert.equal(policyRes.status, 200);
  const { policy } = await policyRes.json();
  for (const role of ['principal', 'teacher', 'staff']) {
    const rp = policy.roleAccess[role];
    assert.equal(rp.enabled, true, `${role}.enabled should be true`);
    assert.equal(rp.canScanStudents, true, `${role}.canScanStudents should be true`);
    assert.equal(rp.canScanTeachers, true, `${role}.canScanTeachers should be true`);
    assert.equal(rp.canScanStaff, true, `${role}.canScanStaff should be true`);
    assert.equal(rp.canScanPrincipal, true, `${role}.canScanPrincipal should be true`);
    assert.equal(rp.canEnrollFaces, true, `${role}.canEnrollFaces should be true`);
    assert.equal(rp.liteModeAllowed, true, `${role}.liteModeAllowed should be true`);
    assert.equal(rp.manualFallbackAllowed, true, `${role}.manualFallbackAllowed should be true`);
    assert.equal(rp.canExportReports, true, `${role}.canExportReports should be true`);
    assert.equal(rp.selfCheckInEnabled, true, `${role}.selfCheckInEnabled should be true`);
  }

  // 2. Teacher & Staff portals can freely register admissions & enroll optical_image fingerprints from one phone
  const st1Res = await fetch(`${baseUrl}/api/school/admissions`, {
    method: 'POST',
    headers: teacherHeaders,
    body: JSON.stringify({
      applicant: 'Bilal Optical One',
      fatherName: 'Tariq Mahmood',
      appliedFor: 'Grade 8',
      section: 'A',
      phone: '+92 300 4411223'
    })
  });
  assert.equal(st1Res.status, 201);
  const st1 = (await st1Res.json()).admission;

  const optDesc = Array.from({ length: 64 }, (_, idx) => (idx % 4 === 0 ? 0.85 : 0.12));
  const enrollOptRes = await fetch(`${baseUrl}/api/school/attendance/fingerprint-profiles`, {
    method: 'POST',
    headers: staffHeaders,
    body: JSON.stringify({
      memberId: st1.id,
      memberCategory: 'student',
      memberName: st1.applicant || 'Bilal Optical One',
      memberCode: st1.rollNo || st1.id,
      gradeOrDept: 'Grade 8 - A',
      fingerLabel: 'Right Index',
      scannerType: 'optical_image',
      fingerprintDescriptor: optDesc,
      fingerprintHash: 'OPT-FING-001',
      deviceLabel: 'Phone Optical Finger Camera'
    })
  });
  assert.equal(enrollOptRes.status, 201);
  const enrollOptJson = await enrollOptRes.json();
  assert.equal(enrollOptJson.profile.scannerType, 'optical_image');

  // 3. Attendance GET returns >300 logs without hardcoded LIMIT 300 truncation
  const totalInserts = 312;
  for (let start = 0; start < totalInserts; start += 24) {
    const batch = [];
    const end = Math.min(totalInserts, start + 24);
    for (let i = start; i < end; i++) {
      batch.push(
        fetch(`${baseUrl}/api/school/attendance`, {
          method: 'POST',
          headers: teacherHeaders,
          body: JSON.stringify({
            studentId: `STU-BULK-${i + 1}`,
            rollNo: `R-${1000 + i}`,
            studentName: `Student Bulk ${i + 1}`,
            grade: 'Grade 8',
            memberCategory: 'student',
            status: 'PRESENT',
            date: '2026-12-03',
            verifiedBy: 'Phone Optical Finger'
          })
        })
      );
    }
    const responses = await Promise.all(batch);
    for (const r of responses) {
      assert.equal(r.status, 200);
    }
  }

  const allAttRes = await fetch(`${baseUrl}/api/school/attendance`, { headers: ownerHeaders });
  assert.equal(allAttRes.status, 200);
  const allAtt = (await allAttRes.json()).attendance || [];
  assert.ok(allAtt.length >= totalInserts, `Expected >= ${totalInserts} rows without 300-row limit, got ${allAtt.length}`);
});

test('School Academic Documents: Owner-Only Result Card & Marksheet (DMC) Governance, Customization, Delegation & Issuance RBAC', async () => {
  const tenantId = `tenant-acaddocs-${Date.now()}`;
  const otherTenantId = `tenant-acaddocs-other-${Date.now()}`;
  const mkHeaders = (role, tid = tenantId) => ({
    'Content-Type': 'application/json',
    'x-tenant-id': tid,
    'x-user-role': role,
    'x-user-name': `${role.toUpperCase()} User`
  });

  // 1. Default policy locks ALL non-owner roles (canIssueResultCard/Marksheet/Customize === false)
  const defRes = await fetch(`${baseUrl}/api/school/academic-docs/policy`, { headers: mkHeaders('owner') });
  assert.equal(defRes.status, 200);
  const defJson = await defRes.json();
  assert.equal(defJson.ok, true);
  assert.equal(defJson.effective.isOwner, true);
  assert.equal(defJson.effective.canIssueResultCard, true);
  assert.equal(defJson.effective.canIssueMarksheet, true);
  assert.equal(defJson.effective.canCustomize, true);
  assert.equal(defJson.effective.canDelegateAccess, true);

  for (const r of ['principal', 'teacher', 'staff', 'accountant', 'student', 'parent']) {
    const rp = defJson.policy.roleAccess[r];
    assert.equal(rp.canIssueResultCard, false, `${r}.canIssueResultCard should default false`);
    assert.equal(rp.canIssueMarksheet, false, `${r}.canIssueMarksheet should default false`);
    assert.equal(rp.canCustomize, false, `${r}.canCustomize should default false`);
  }

  // 2. Non-owner roles receive 403 on issue, customize, and issuances list by default
  for (const r of ['principal', 'teacher', 'staff', 'accountant', 'student', 'parent']) {
    const issueAttempt = await fetch(`${baseUrl}/api/school/academic-docs/issue`, {
      method: 'POST',
      headers: mkHeaders(r),
      body: JSON.stringify({ docType: 'result_card', studentId: 'ST-1', studentName: 'Amina Noor' })
    });
    assert.equal(issueAttempt.status, 403, `${r} must be blocked from issuing result_card by default`);

    const putAttempt = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
      method: 'PUT',
      headers: mkHeaders(r),
      body: JSON.stringify({ marksheetConfig: { docTitle: 'Hacked Title' } })
    });
    assert.equal(putAttempt.status, 403, `${r} must be blocked from customizing policy by default`);
  }

  // 3. Owner customizes both Result Card & Marksheet (DMC) configs independently
  const ownerSave = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
    method: 'PUT',
    headers: mkHeaders('owner'),
    body: JSON.stringify({
      marksheetConfig: {
        docTitle: 'Board Style Detail Marks Certificate',
        passingPercent: 45,
        accentColor: '#1e3a8a',
        serialPrefix: 'BDMC-2026',
        showWatermark: true
      },
      resultCardConfig: {
        docTitle: 'Terminal Student Progress Card',
        accentColor: '#4f46e5',
        serialPrefix: 'TRC-2026',
        showConductRatings: true,
        showPromotionStatus: true
      }
    })
  });
  assert.equal(ownerSave.status, 200);
  const ownerSaveJson = await ownerSave.json();
  assert.equal(ownerSaveJson.policy.marksheetConfig.passingPercent, 45);
  assert.equal(ownerSaveJson.policy.marksheetConfig.serialPrefix, 'BDMC-2026');
  assert.equal(ownerSaveJson.policy.resultCardConfig.serialPrefix, 'TRC-2026');

  // 4. Owner issues both a Result Card and an Official Marksheet (DMC)
  const issueRc = await fetch(`${baseUrl}/api/school/academic-docs/issue`, {
    method: 'POST',
    headers: mkHeaders('owner'),
    body: JSON.stringify({
      docType: 'result_card',
      studentId: 'ST-501',
      rollNo: '501',
      studentName: 'Fatima Zahra',
      grade: 'Grade 10 (A)',
      totalMarks: 550,
      obtainedMarks: 495,
      percentage: 90,
      overallGrade: 'A+',
      gpa: '4.00',
      resultStatus: 'PASS',
      promotionStatus: 'Promoted to Grade 11',
      attendancePercent: '98%',
      classRank: '1st'
    })
  });
  assert.equal(issueRc.status, 201);
  const rcRec = (await issueRc.json()).issuance;
  assert.equal(rcRec.docType, 'result_card');
  assert.equal(rcRec.studentName, 'Fatima Zahra');
  assert.equal(rcRec.releasedToFamily, false);

  const issueDmc = await fetch(`${baseUrl}/api/school/academic-docs/issue`, {
    method: 'POST',
    headers: mkHeaders('owner'),
    body: JSON.stringify({
      docType: 'marksheet',
      studentId: 'ST-501',
      rollNo: '501',
      studentName: 'Fatima Zahra',
      grade: 'Grade 10 (A)',
      totalMarks: 550,
      obtainedMarks: 495,
      percentage: 90,
      overallGrade: 'A+',
      gpa: '4.00',
      resultStatus: 'PASS'
    })
  });
  assert.equal(issueDmc.status, 201);
  const dmcRec = (await issueDmc.json()).issuance;
  assert.equal(dmcRec.docType, 'marksheet');

  // Verify tenant isolation
  const otherList = await fetch(`${baseUrl}/api/school/academic-docs/issuances`, {
    headers: mkHeaders('owner', otherTenantId)
  });
  assert.equal(otherList.status, 200);
  assert.equal(((await otherList.json()).issuances || []).length, 0);

  // 5. Owner delegates ONLY canIssueResultCard to principal (leaving marksheet & customize false)
  const del1 = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
    method: 'PUT',
    headers: mkHeaders('owner'),
    body: JSON.stringify({
      roleAccess: {
        principal: { canIssueResultCard: true, canIssueMarksheet: false, canCustomize: false },
        parent: { canIssueResultCard: true, canIssueMarksheet: false, canCustomize: true }
      }
    })
  });
  assert.equal(del1.status, 200);
  const del1Json = await del1.json();
  // Parent canCustomize MUST always be forced false by server
  assert.equal(del1Json.policy.roleAccess.parent.canCustomize, false);

  const priRc = await fetch(`${baseUrl}/api/school/academic-docs/issue`, {
    method: 'POST',
    headers: mkHeaders('principal'),
    body: JSON.stringify({ docType: 'result_card', studentId: 'ST-502', rollNo: '502', studentName: 'Hamza Ali' })
  });
  assert.equal(priRc.status, 201, 'Delegated principal should issue result_card');

  const priDmc = await fetch(`${baseUrl}/api/school/academic-docs/issue`, {
    method: 'POST',
    headers: mkHeaders('principal'),
    body: JSON.stringify({ docType: 'marksheet', studentId: 'ST-502', rollNo: '502', studentName: 'Hamza Ali' })
  });
  assert.equal(priDmc.status, 403, 'Principal without marksheet delegation must still be blocked');

  // 6. Delegate canCustomize to principal -> can edit template, STILL 403 on roleAccess
  const del2 = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
    method: 'PUT',
    headers: mkHeaders('owner'),
    body: JSON.stringify({ roleAccess: { principal: { canCustomize: true } } })
  });
  assert.equal(del2.status, 200);

  const priCustOk = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
    method: 'PUT',
    headers: mkHeaders('principal'),
    body: JSON.stringify({ resultCardConfig: { termTitle: 'Final Term 2026' } })
  });
  assert.equal(priCustOk.status, 200);

  const priRoleEsc = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
    method: 'PUT',
    headers: mkHeaders('principal'),
    body: JSON.stringify({ roleAccess: { principal: { canIssueMarksheet: true } } })
  });
  assert.equal(priRoleEsc.status, 403, 'Non-owner must NEVER be able to change roleAccess');

  // 7. Family release toggle is Owner-only & gates parent visibility
  const parentBefore = await fetch(`${baseUrl}/api/school/academic-docs/issuances`, { headers: mkHeaders('parent') });
  assert.equal(parentBefore.status, 200);
  assert.equal(((await parentBefore.json()).issuances || []).length, 0, 'Unreleased docs must be hidden from parent');

  const teacherRel = await fetch(`${baseUrl}/api/school/academic-docs/issuances/${encodeURIComponent(rcRec.id)}/release`, {
    method: 'PATCH',
    headers: mkHeaders('teacher'),
    body: JSON.stringify({ releasedToFamily: true })
  });
  assert.equal(teacherRel.status, 403);

  const ownerRel = await fetch(`${baseUrl}/api/school/academic-docs/issuances/${encodeURIComponent(rcRec.id)}/release`, {
    method: 'PATCH',
    headers: mkHeaders('owner'),
    body: JSON.stringify({ releasedToFamily: true })
  });
  assert.equal(ownerRel.status, 200);

  const parentAfter = await fetch(`${baseUrl}/api/school/academic-docs/issuances`, { headers: mkHeaders('parent') });
  assert.equal(parentAfter.status, 200);
  const parentRows = (await parentAfter.json()).issuances || [];
  assert.equal(parentRows.length, 1);
  assert.equal(parentRows[0].id, rcRec.id);
  assert.equal(parentRows[0].studentName, 'Fatima Zahra');

  // 8. Owner can upload, sanitize, and clear separate logos for Result Card and Marksheet (DMC)
  const samplePngLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const logoSave = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
    method: 'PUT',
    headers: mkHeaders('owner'),
    body: JSON.stringify({
      marksheetConfig: { logoDataUrl: samplePngLogo },
      resultCardConfig: { logoDataUrl: samplePngLogo }
    })
  });
  assert.equal(logoSave.status, 200);
  const logoSaveJson = await logoSave.json();
  assert.equal(logoSaveJson.policy.marksheetConfig.logoDataUrl, samplePngLogo);
  assert.equal(logoSaveJson.policy.resultCardConfig.logoDataUrl, samplePngLogo);

  const logoBad = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
    method: 'PUT',
    headers: mkHeaders('owner'),
    body: JSON.stringify({
      marksheetConfig: { logoDataUrl: 'javascript:alert(1)' },
      resultCardConfig: { logoDataUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' }
    })
  });
  assert.equal(logoBad.status, 200);
  const logoBadJson = await logoBad.json();
  assert.equal(logoBadJson.policy.marksheetConfig.logoDataUrl, samplePngLogo, 'Invalid URI must be rejected');
  assert.equal(logoBadJson.policy.resultCardConfig.logoDataUrl, samplePngLogo, 'Non-raster data URI must be rejected');

  const logoClear = await fetch(`${baseUrl}/api/school/academic-docs/policy`, {
    method: 'PUT',
    headers: mkHeaders('owner'),
    body: JSON.stringify({
      marksheetConfig: { logoDataUrl: '' },
      resultCardConfig: { logoDataUrl: '' }
    })
  });
  assert.equal(logoClear.status, 200);
  const logoClearJson = await logoClear.json();
  assert.equal(logoClearJson.policy.marksheetConfig.logoDataUrl, '');
  assert.equal(logoClearJson.policy.resultCardConfig.logoDataUrl, '');
});

test('School Results Bulk API saves exam mark ledger atomically with tenant & RBAC isolation', async () => {
  const tenantId = `tenant-results-bulk-${Date.now()}`;
  const otherTenant = `tenant-results-other-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student' };

  const blocked = await fetch(`${baseUrl}/api/school/results/bulk`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({
      examId: 'EXM-MID-2026',
      grade: 'Class 10',
      subject: 'Physics',
      entries: [{ studentId: 'ST-1', studentName: 'Ali Raza', marksObtained: 85, totalMarks: 100 }]
    })
  });
  assert.equal(blocked.status, 403);

  const badMarks = await fetch(`${baseUrl}/api/school/results/bulk`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      examId: 'EXM-MID-2026',
      grade: 'Class 10',
      subject: 'Physics',
      entries: [{ studentId: 'ST-1', studentName: 'Ali Raza', marksObtained: 120, totalMarks: 100 }]
    })
  });
  assert.equal(badMarks.status, 400);

  const bulkRes = await fetch(`${baseUrl}/api/school/results/bulk`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      examId: 'EXM-MID-2026',
      grade: 'Class 10',
      subject: 'Physics',
      totalMarks: 100,
      entries: [
        { studentId: 'ST-1', rollNo: '101', studentName: 'Ali Raza', marksObtained: 92, totalMarks: 100 },
        { studentId: 'ST-2', rollNo: '102', studentName: 'Sana Khan', marksObtained: 78, totalMarks: 100 }
      ]
    })
  });
  assert.equal(bulkRes.status, 201);
  const bulkJson = await bulkRes.json();
  assert.equal(bulkJson.count, 2);
  assert.equal(bulkJson.results.length, 2);
  assert.equal(bulkJson.results[0].gradeLetter, 'A+');

  const listRes = await fetch(`${baseUrl}/api/school/results`, { headers: ownerHeaders });
  assert.equal(listRes.status, 200);
  const rows = (await listRes.json()).results || [];
  assert.ok(rows.some((r) => r.studentId === 'ST-1' && r.marksObtained === 92 && r.gradeLetter === 'A+'));
  assert.ok(rows.some((r) => r.studentId === 'ST-2' && r.marksObtained === 78 && r.gradeLetter === 'B'));

  const otherList = await fetch(`${baseUrl}/api/school/results`, { headers: { 'x-tenant-id': otherTenant, 'x-user-role': 'owner' } });
  assert.equal(((await otherList.json()).results || []).length, 0);
});

test('School Library Overdue Alerts & Automated Reminders persist logs and isolate tenants', async () => {
  const tenantId = `tenant-lib-alerts-${Date.now()}`;
  const otherTenant = `tenant-lib-other-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student' };

  const stRes = await fetch(`${baseUrl}/api/school/students`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      fullName: 'Hamza Tariq',
      rollNo: 'LIB-STU-1',
      grade: 'Grade 8',
      guardianName: 'Tariq Mahmood',
      phone: '+92 300 1234567'
    })
  });
  assert.equal(stRes.status, 201);
  const st = (await stRes.json()).student;

  const circRes = await fetch(`${baseUrl}/api/school/library-circulation`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({
      bookTitle: 'Advanced Physics Vol II',
      borrowerType: 'Student',
      borrowerId: st.id,
      borrowerName: st.fullName,
      gradeOrDept: 'Grade 8',
      status: 'Overdue',
      overdueDays: 6,
      fineAmount: 300
    })
  });
  assert.equal(circRes.status, 201);
  const circ = (await circRes.json()).circulation;

  const blockedRemind = await fetch(`${baseUrl}/api/school/library-circulation/remind`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({ circulationIds: [circ.id], dryRun: true })
  });
  assert.equal(blockedRemind.status, 403);

  const dryRes = await fetch(`${baseUrl}/api/school/library-circulation/remind`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ circulationIds: [circ.id], channel: 'WHATSAPP', dryRun: true })
  });
  assert.equal(dryRes.status, 200);
  const dryJson = await dryRes.json();
  assert.equal(dryJson.ok, true);
  assert.equal(dryJson.total, 1);
  assert.equal(dryJson.logs[0].status, 'DRY_RUN_READY');

  // Execute persisted dispatch (logs into local_school_library_alert_logs)
  const remindRes = await fetch(`${baseUrl}/api/school/library-circulation/remind`, {
    method: 'POST',
    headers: ownerHeaders,
    body: JSON.stringify({ circulationIds: [circ.id], channel: 'WHATSAPP', dryRun: false })
  });
  assert.equal(remindRes.status, 200);
  const remindJson = await remindRes.json();
  assert.equal(remindJson.ok, true);
  assert.equal(remindJson.total, 1);
  assert.equal(remindJson.logs[0].borrowerName, 'Hamza Tariq');

  const alertsRes = await fetch(`${baseUrl}/api/school/library-circulation/alerts`, { headers: ownerHeaders });
  assert.equal(alertsRes.status, 200);
  const alerts = (await alertsRes.json()).logs || [];
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].bookTitle, 'Advanced Physics Vol II');
  assert.equal(alerts[0].fineAmount, 300);

  const otherAlertsRes = await fetch(`${baseUrl}/api/school/library-circulation/alerts`, {
    headers: { 'x-tenant-id': otherTenant, 'x-user-role': 'owner' }
  });
  assert.equal(((await otherAlertsRes.json()).logs || []).length, 0);
});

test('School Master Invoices & Promissory Bonds full CRUD persistence, encryption, and RBAC isolation', async () => {
  const tenantId = `tenant-inv-bond-${Date.now()}`;
  const otherTenant = `tenant-inv-bond-other-${Date.now()}`;
  const ownerHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'owner' };
  const accountantHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'accountant' };
  const studentHeaders = { 'Content-Type': 'application/json', 'x-tenant-id': tenantId, 'x-user-role': 'student' };

  // Master Invoice CRUD + student RBAC block
  const stuInv = await fetch(`${baseUrl}/api/school/master-invoices`, {
    method: 'POST',
    headers: studentHeaders,
    body: JSON.stringify({ title: 'Hack Invoice', recipientName: 'Bad', amount: 1000 })
  });
  assert.equal(stuInv.status, 403);

  const invCreate = await fetch(`${baseUrl}/api/school/master-invoices`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      title: 'Annual Lab Equipment & Library Invoice',
      type: 'Vendor',
      recipientName: 'Al-Noor Scientific Supplies',
      recipientRole: 'Vendor',
      amount: 85000,
      discount: 5000,
      tax: 0,
      dueDate: '2026-12-30',
      status: 'UNPAID',
      lineItems: [{ description: 'Microscopes x10', qty: 10, unitPrice: 8500, total: 85000 }]
    })
  });
  assert.equal(invCreate.status, 201);
  const inv = (await invCreate.json()).invoice;
  assert.equal(inv.netPayable, 80000);
  assert.equal(inv.recipientName, 'Al-Noor Scientific Supplies');

  // Verify PII encryption at rest in SQLite
  const rawInv = runtime.sqliteDb.prepare('SELECT recipient_name FROM local_school_master_invoices WHERE id = ? AND tenant_id = ?').get(inv.id, tenantId);
  assert.ok(rawInv?.recipient_name?.startsWith('enc:v2:') || rawInv?.recipient_name?.startsWith('enc:v1:'));

  const invPut = await fetch(`${baseUrl}/api/school/master-invoices/${encodeURIComponent(inv.id)}`, {
    method: 'PUT',
    headers: accountantHeaders,
    body: JSON.stringify({ status: 'PAID', paymentMethod: 'Meezan Bank', transactionRef: 'TXN-9910' })
  });
  assert.equal(invPut.status, 200);
  assert.equal((await invPut.json()).invoice.status, 'PAID');

  // Accountant blocked from deleting master invoice (Owner only)
  const accDelInv = await fetch(`${baseUrl}/api/school/master-invoices/${encodeURIComponent(inv.id)}`, {
    method: 'DELETE',
    headers: accountantHeaders
  });
  assert.equal(accDelInv.status, 403);

  const otherInvList = await fetch(`${baseUrl}/api/school/master-invoices`, {
    headers: { 'x-tenant-id': otherTenant, 'x-user-role': 'owner' }
  });
  assert.equal(((await otherInvList.json()).invoices || []).length, 0);

  const ownerDelInv = await fetch(`${baseUrl}/api/school/master-invoices/${encodeURIComponent(inv.id)}`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(ownerDelInv.status, 200);

  // Promissory Bond CRUD + tenant isolation
  const bondCreate = await fetch(`${baseUrl}/api/school/promissory-bonds`, {
    method: 'POST',
    headers: accountantHeaders,
    body: JSON.stringify({
      studentId: 'ST-BOND-1',
      rollNo: '109',
      studentName: 'Usman Farooq',
      grade: 'Grade 9',
      guardianName: 'Farooq Hussain',
      guardianPhone: '+92 321 7788991',
      cnicNo: '35201-9988776-1',
      totalRemainingBakaya: 36000,
      downPayment: 6000,
      waiverAmount: 0,
      installmentsCount: 3,
      installments: [{ no: 1, dueDate: '2026-12-15', amount: 10000, status: 'PENDING' }]
    })
  });
  assert.equal(bondCreate.status, 201);
  const bond = (await bondCreate.json()).bond;
  assert.equal(bond.studentName, 'Usman Farooq');
  assert.equal(bond.totalRemainingBakaya, 36000);

  const bondList = await fetch(`${baseUrl}/api/school/promissory-bonds`, { headers: ownerHeaders });
  assert.equal(bondList.status, 200);
  assert.equal(((await bondList.json()).bonds || []).length, 1);

  const bondOtherList = await fetch(`${baseUrl}/api/school/promissory-bonds`, {
    headers: { 'x-tenant-id': otherTenant, 'x-user-role': 'owner' }
  });
  assert.equal(((await bondOtherList.json()).bonds || []).length, 0);

  const bondUpdate = await fetch(`${baseUrl}/api/school/promissory-bonds/${encodeURIComponent(bond.id)}`, {
    method: 'PUT',
    headers: ownerHeaders,
    body: JSON.stringify({ status: 'SETTLED' })
  });
  assert.equal(bondUpdate.status, 200);
  assert.equal((await bondUpdate.json()).bond.status, 'SETTLED');

  const bondDel = await fetch(`${baseUrl}/api/school/promissory-bonds/${encodeURIComponent(bond.id)}`, {
    method: 'DELETE',
    headers: ownerHeaders
  });
  assert.equal(bondDel.status, 200);
});
