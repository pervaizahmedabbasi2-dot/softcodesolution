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

test('Step 3.3: Normalize local_school_workspaces JSON blob into 7 SQL tables with CRUD, migration, pagination & isolation', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step33-norm-'));
  const sqliteDbPath = path.join(tmpDir, 'test.db');
  const savedEnv = {
    ARGON2_MEMORY_KB: process.env.ARGON2_MEMORY_KB,
    SCS_REQUIRE_BOT_DEFENSE: process.env.SCS_REQUIRE_BOT_DEFENSE
  };
  process.env.ARGON2_MEMORY_KB = '8192';
  process.env.SCS_REQUIRE_BOT_DEFENSE = 'false';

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
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const tenantA = 'tenant-norm-alpha';
  const tenantB = 'tenant-norm-beta';
  const mintPortalHdrs = (tenantId, role, { id, branchId = 'BR-MAIN', linkedEntityId = '', linkedStudentIds = [] } = {}) => {
    const token = runtime.sessionAuth.issueSessionToken({
      id: id || `usr-${role}-${tenantId}`,
      tenant_id: tenantId,
      email: `${role}@${tenantId}.test`,
      role,
      portal_type: 'school',
      school_role: role,
      branch_id: branchId,
      linked_entity_id: linkedEntityId,
      linked_student_ids_json: JSON.stringify(linkedStudentIds)
    });
    return {
      'x-tenant-id': tenantId,
      'x-branch-id': branchId,
      Authorization: `Bearer ${token}`
    };
  };

  const ownerA = authHeaders(runtime, { tenantId: tenantA, role: 'owner', email: 'owner@alpha.test' });
  const principalA = mintPortalHdrs(tenantA, 'principal', { branchId: 'BR-MAIN' });
  const teacherA = mintPortalHdrs(tenantA, 'teacher', { branchId: 'BR-MAIN', linkedEntityId: 'TCH-01' });
  const studentA = mintPortalHdrs(tenantA, 'student', { branchId: 'BR-MAIN', linkedEntityId: 'STD-01' });
  const parentA = mintPortalHdrs(tenantA, 'parent', { branchId: 'BR-MAIN', linkedStudentIds: ['STD-01'] });
  const ownerB = authHeaders(runtime, { tenantId: tenantB, role: 'owner', email: 'owner@beta.test' });

  // 1. Seed a legacy workspace JSON blob directly into local_school_workspaces and run migration endpoint
  const legacyPayload = {
    schoolName: 'Legacy Blob Academy',
    announcements: [{ id: 'ANN-1', title: 'Welcome' }],
    timetables: [
      { id: 'TT-1', period: 'P1', time: '08:00 AM', day: 'Monday', subject: 'Physics', teacher: 'Sir Ahmed', room: 'R-101', grade: 'Grade 10', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    transportRoutes: [
      { id: 'TR-1', routeName: 'Model Town Express', vehicleNo: 'LEA-1234', driverName: 'Imran', monthlyFee: 4500, capacity: 40, enrolledStudents: 28, status: 'Active', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    libraryBooks: [
      { id: 'BK-1', isbn: '978-0131103627', title: 'C Programming Language', author: 'K&R', category: 'CS', totalCopies: 2, availableCopies: 2, rackNo: 'A-1', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    libraryCirculations: [
      { id: 'CIRC-1', issueNo: 'ISS-001', bookId: 'BK-1', bookTitle: 'C Programming Language', borrowerType: 'Student', borrowerName: 'Student Alpha', borrowerId: 'STD-01', status: 'Issued', branchId: 'BR-MAIN', wingId: 'WNG-SR' },
      { id: 'CIRC-2', issueNo: 'ISS-002', bookId: 'BK-1', bookTitle: 'C Programming Language', borrowerType: 'Student', borrowerName: 'Other Student', borrowerId: 'STD-02', status: 'Issued', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    hostelRooms: [
      { id: 'HST-1', roomNo: '101-A', floor: '1st', capacity: 4, occupied: 2, warden: 'Mr. Tariq', messFee: 9000, status: 'Available', residentStudents: ['STD-01', 'STD-02'], branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    staffPayrolls: [
      { id: 'PAY-1', staffId: 'TCH-01', staffName: 'Teacher Alpha', role: 'Senior Teacher', month: '2026-12', baseSalary: 60000, allowances: 5000, deductions: 2000, status: 'Paid', branchId: 'BR-MAIN', wingId: 'WNG-SR' },
      { id: 'PAY-2', staffId: 'TCH-02', staffName: 'Teacher Two', role: 'Junior Teacher', month: '2026-12', baseSalary: 45000, allowances: 2000, deductions: 1000, status: 'Processing', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    alumniList: [
      { id: 'ALM-1', name: 'Zainab Ali', rollNo: '2024-09', batchYear: '2024', slcNumber: 'SLC-2024-09', institute: 'LUMS', phone: '03001112222', email: 'zainab@alumni.test', gpa: '3.9', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ]
  };
  runtime.sqliteDb
    .prepare('INSERT INTO local_school_workspaces (tenant_id, school_name, payload_json, updated_at) VALUES (?, ?, ?, ?)')
    .run(tenantA, 'Legacy Blob Academy', JSON.stringify(legacyPayload), new Date().toISOString());

  // Non-owner cannot trigger migration
  const teacherMig = await jsonReq(baseUrl, 'POST', '/api/school/workspace/migrate-normalized', teacherA, {});
  assert.equal(teacherMig.status, 403);

  const migRes = await jsonReq(baseUrl, 'POST', '/api/school/workspace/migrate-normalized', ownerA, {});
  assert.equal(migRes.status, 200);
  assert.equal(migRes.data.migrated.timetables, 1);
  assert.equal(migRes.data.migrated.transportRoutes, 1);
  assert.equal(migRes.data.migrated.libraryBooks, 1);
  assert.equal(migRes.data.migrated.libraryCirculations, 2);
  assert.equal(migRes.data.migrated.hostelRooms, 1);
  assert.equal(migRes.data.migrated.staffPayrolls, 2);
  assert.equal(migRes.data.migrated.alumniList, 1);
  assert.equal(migRes.data.migrated.strippedBlob, true);

  // Confirm payload_json is stripped of the 7 normalized arrays while preserving scalar/announcements
  const rawBlob = JSON.parse(
    runtime.sqliteDb.prepare('SELECT payload_json FROM local_school_workspaces WHERE tenant_id = ?').get(tenantA).payload_json
  );
  assert.equal(rawBlob.schoolName, 'Legacy Blob Academy');
  assert.equal(rawBlob.announcements?.length, 1);
  assert.equal(rawBlob.timetables, undefined);
  assert.equal(rawBlob.transportRoutes, undefined);
  assert.equal(rawBlob.libraryBooks, undefined);
  assert.equal(rawBlob.libraryCirculations, undefined);
  assert.equal(rawBlob.hostelRooms, undefined);
  assert.equal(rawBlob.staffPayrolls, undefined);
  assert.equal(rawBlob.alumniList, undefined);

  // 2. Verify GET /workspace re-hydrates all 7 collections for Owner, but redacts PII for Student/Parent
  const wsOwner = await jsonReq(baseUrl, 'GET', '/api/school/workspace', ownerA);
  assert.equal(wsOwner.status, 200);
  assert.equal(wsOwner.data.workspace.timetables.length, 1);
  assert.equal(wsOwner.data.workspace.staffPayrolls.length, 2);
  assert.equal(wsOwner.data.workspace.alumniList.length, 1);

  const wsStudent = await jsonReq(baseUrl, 'GET', '/api/school/workspace', studentA);
  assert.equal(wsStudent.status, 200);
  assert.equal(wsStudent.data.workspace.staffPayrolls, undefined);
  assert.equal(wsStudent.data.workspace.alumniList, undefined);
  assert.equal(wsStudent.data.workspace.hostelRooms, undefined);
  assert.equal(wsStudent.data.workspace.libraryCirculations.length, 1);
  assert.equal(wsStudent.data.workspace.libraryCirculations[0].borrowerId, 'STD-01');

  // 3. Partial PUT /workspace updating only transportRoutes MUST NOT overwrite timetables or alumni
  const partialPut = await jsonReq(baseUrl, 'PUT', '/api/school/workspace', ownerA, {
    schoolName: 'Legacy Blob Academy',
    transportRoutes: [
      { id: 'TR-1', routeName: 'Model Town Express', status: 'Active', branchId: 'BR-MAIN', wingId: 'WNG-SR' },
      { id: 'TR-2', routeName: 'Gulberg Shuttle', status: 'Active', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ]
  });
  assert.equal(partialPut.status, 200);
  const trList = await jsonReq(baseUrl, 'GET', '/api/school/transport-routes?page=1&limit=1&search=Gulberg', ownerA);
  assert.equal(trList.status, 200);
  assert.equal(trList.data.total, 1);
  assert.equal(trList.data.items[0].routeName, 'Gulberg Shuttle');

  const ttAfterPartial = await jsonReq(baseUrl, 'GET', '/api/school/timetables', ownerA);
  assert.equal(ttAfterPartial.data.total, 1, 'Timetables must survive partial PUT /workspace');
  const almAfterPartial = await jsonReq(baseUrl, 'GET', '/api/school/alumni', ownerA);
  assert.equal(almAfterPartial.data.total, 1, 'Alumni must survive partial PUT /workspace');

  // 4. Multi-tenant composite PK safety: Tenant B creates TT-1 without colliding with Tenant A's TT-1
  const createB = await jsonReq(baseUrl, 'POST', '/api/school/timetables', ownerB, {
    id: 'TT-1',
    subject: 'Biology (Beta)',
    grade: 'Grade 9'
  });
  assert.equal(createB.status, 201);
  const getA = await jsonReq(baseUrl, 'GET', '/api/school/timetables', ownerA);
  assert.equal(getA.data.items[0].subject, 'Physics');
  const crossDelete = await jsonReq(baseUrl, 'DELETE', '/api/school/alumni/ALM-1', ownerB);
  assert.equal(crossDelete.status, 404);

  // 5. Atomic library circulation issue/return updates available_copies & blocks 0-copy over-issue
  const bkCreate = await jsonReq(baseUrl, 'POST', '/api/school/library-books', principalA, {
    id: 'BK-ATOMIC',
    title: 'Algorithms',
    totalCopies: 1,
    availableCopies: 1
  });
  assert.equal(bkCreate.status, 201);

  const issue1 = await jsonReq(baseUrl, 'POST', '/api/school/library-circulation', teacherA, {
    id: 'CIRC-AT-1',
    bookId: 'BK-ATOMIC',
    borrowerName: 'Student Alpha',
    borrowerId: 'STD-01'
  });
  assert.equal(issue1.status, 201);

  const issue2 = await jsonReq(baseUrl, 'POST', '/api/school/library-circulation', teacherA, {
    id: 'CIRC-AT-2',
    bookId: 'BK-ATOMIC',
    borrowerName: 'Student Two',
    borrowerId: 'STD-02'
  });
  assert.equal(issue2.status, 409);
  assert.equal(issue2.data.error, 'NO_AVAILABLE_COPIES');

  const return1 = await jsonReq(baseUrl, 'PUT', '/api/school/library-circulation/CIRC-AT-1', teacherA, {
    status: 'Returned'
  });
  assert.equal(return1.status, 200);
  const bkAfterReturn = await jsonReq(baseUrl, 'GET', '/api/school/library-books?search=Algorithms', ownerA);
  assert.equal(bkAfterReturn.data.items[0].availableCopies, 1);

  // 6. RBAC & row-level isolation checks across sensitive endpoints
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/payroll', studentA)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/payroll', parentA)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/alumni', studentA)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/hostel-rooms', parentA)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/timetables', teacherA, { subject: 'Hack' })).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/payroll', principalA, { staffName: 'X', month: '2026-12' })).status, 403);

  const teacherPayroll = await jsonReq(baseUrl, 'GET', '/api/school/payroll', teacherA);
  assert.equal(teacherPayroll.status, 200);
  assert.equal(teacherPayroll.data.total, 1);
  assert.equal(teacherPayroll.data.items[0].staffId, 'TCH-01');

  const parentCirc = await jsonReq(baseUrl, 'GET', '/api/school/library-circulation', parentA);
  assert.equal(parentCirc.status, 200);
  assert.ok(parentCirc.data.items.every((c) => c.borrowerId === 'STD-01'));

  // 7. Branch scope lock check
  const crossBranch = await jsonReq(baseUrl, 'GET', '/api/school/timetables?branch_id=BR-OTHER', principalA);
  assert.equal(crossBranch.status, 403);

  // 8. Real SQL normalized summary totals
  const summaryRes = await jsonReq(baseUrl, 'GET', '/api/school/workspace/normalized-summary', ownerA);
  assert.equal(summaryRes.status, 200);
  assert.equal(summaryRes.data.summary.timetablesCount, 1);
  assert.equal(summaryRes.data.summary.transportRoutesCount, 2);
  assert.equal(summaryRes.data.summary.libraryBooksCount, 2);
  assert.equal(summaryRes.data.summary.payrollCount, 2);
  assert.equal(summaryRes.data.summary.payrollTotalNet, 109000);
  assert.equal(summaryRes.data.summary.payrollTotalPaid, 63000);
  assert.equal(summaryRes.data.summary.alumniCount, 1);
});
