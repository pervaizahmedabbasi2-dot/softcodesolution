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

test('School ERP Normalization (+10 Ops Tables): Migration, RBAC/Family Isolation, Atomic Stock Logs & Multi-Tenant Parity', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-school-ops10-'));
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

  const tenantA = 'tenant-ops10-alpha';
  const tenantB = 'tenant-ops10-beta';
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

  const ownerA = authHeaders(runtime, { tenantId: tenantA, role: 'owner', email: 'owner@ops10a.test' });
  const principalA = mintPortalHdrs(tenantA, 'principal', { branchId: 'BR-MAIN' });
  const accountantA = mintPortalHdrs(tenantA, 'accountant', { branchId: 'BR-MAIN' });
  const teacherA = mintPortalHdrs(tenantA, 'teacher', { branchId: 'BR-MAIN', linkedEntityId: 'TCH-01' });
  const studentA = mintPortalHdrs(tenantA, 'student', { branchId: 'BR-MAIN', linkedEntityId: 'STD-01' });
  const parentA = mintPortalHdrs(tenantA, 'parent', { branchId: 'BR-MAIN', linkedStudentIds: ['STD-01'] });
  const ownerB = authHeaders(runtime, { tenantId: tenantB, role: 'owner', email: 'owner@ops10b.test' });

  // 1. Seed legacy workspace blob with all 10 new operational collections
  const legacyPayload = {
    schoolName: 'Ops10 Model Academy',
    visitorGatePasses: [
      { id: 'VIS-1', visitorName: 'Khalid Mehmood', cnicOrPhone: '03001112233', purpose: 'Fee Inquiry', personToMeet: 'Accountant', gatePassNo: 'GP-001', status: 'In-School', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    studentMedicalRecords: [
      { id: 'MED-1', studentId: 'STD-01', studentName: 'Ali Raza', rollNo: '1001', grade: 'Class 10-A', bloodGroup: 'O+', allergies: 'Peanuts', medicalAlert: true, branchId: 'BR-MAIN', wingId: 'WNG-SR' },
      { id: 'MED-2', studentId: 'STD-99', studentName: 'Other Student', rollNo: '1099', grade: 'Class 10-B', bloodGroup: 'A+', allergies: 'None', medicalAlert: false, branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    disciplinaryIncidents: [
      { id: 'DISC-1', studentId: 'STD-01', studentName: 'Ali Raza', rollNo: '1001', grade: 'Class 10-A', category: 'Late Arrival', description: 'Late twice', severity: 'Low', status: 'Open', branchId: 'BR-MAIN', wingId: 'WNG-SR' },
      { id: 'DISC-2', studentId: 'STD-99', studentName: 'Other Student', rollNo: '1099', grade: 'Class 10-B', category: 'Uniform', description: 'Missing tie', severity: 'Low', status: 'Resolved', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    schoolAssets: [
      { id: 'AST-1', assetCode: 'AST-IT-001', name: 'Student Laptops', category: 'IT Hardware', location: 'Lab 1', quantity: 5, unitValue: 80000, condition: 'Excellent', custodian: 'Bilal', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    stockInOutLogs: [
      { id: 'STKLOG-1', refNo: 'STK-IN-1001', assetId: 'AST-1', assetCode: 'AST-IT-001', assetName: 'Student Laptops', direction: 'IN', qtyChange: 5, previousQty: 0, newQty: 5, handledBy: 'Store', source: 'manual', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    schoolExpenses: [
      { id: 'EXP-1', title: 'WAPDA Electricity Bill', category: 'Utilities', amount: 45000, vendor: 'LESCO', receiptNo: 'RCP-01', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    schoolEventsList: [
      { id: 'EVT-PUB', title: 'Annual Sports Day', status: 'Published', isPublishedToPortals: true, allocatedBudget: 120000, sponsorCollections: 30000, totalExpenses: 40000, expenseItems: [{ id: 'E1', title: 'Trophies', amount: 40000 }], branchId: 'BR-MAIN', wingId: 'WNG-SR' },
      { id: 'EVT-DRAFT', title: 'Confidential Board Gala', status: 'Planning', isPublishedToPortals: false, allocatedBudget: 95000, branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    campusFeedPosts: [
      { id: 'FEED-PUB', title: 'Winter Timings', content: 'School opens 8:15 AM', targetAudience: 'Both Students & Parents', isPinned: true, branchId: 'BR-MAIN', wingId: 'WNG-SR' },
      { id: 'FEED-STAFF', title: 'Faculty Salary Audit', content: 'Internal staff memo', targetAudience: 'Teachers Only (Internal Staff)', isPinned: false, branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    dailyInspectionLogs: [
      { id: 'RND-1', location: 'Science Block', wing: 'Senior Wing', cleanlinessScore: 9, uniformCheck: 'Satisfactory', inspectorName: 'Dr. Tahir', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ],
    syllabusTracker: [
      { id: 'SYL-1', grade: 'Class 10-A', subject: 'Mathematics', teacherName: 'Prof. Tariq', totalChapters: 10, completedChapters: 8, completedPercentage: 80, status: 'On Track', branchId: 'BR-MAIN', wingId: 'WNG-SR' }
    ]
  };
  runtime.sqliteDb
    .prepare('INSERT INTO local_school_workspaces (tenant_id, school_name, payload_json, updated_at) VALUES (?, ?, ?, ?)')
    .run(tenantA, 'Ops10 Model Academy', JSON.stringify(legacyPayload), new Date().toISOString());

  // 2. Owner migrates all 10 tables & strips keys from payload_json
  const migRes = await jsonReq(baseUrl, 'POST', '/api/school/workspace/migrate-normalized', ownerA, {});
  assert.equal(migRes.status, 200);
  for (const key of [
    'visitorGatePasses',
    'studentMedicalRecords',
    'disciplinaryIncidents',
    'schoolAssets',
    'stockInOutLogs',
    'schoolExpenses',
    'schoolEventsList',
    'campusFeedPosts',
    'dailyInspectionLogs',
    'syllabusTracker'
  ]) {
    assert.ok(migRes.data.migrated[key] >= 1, `Expected migrated count >= 1 for ${key}`);
  }
  const strippedBlob = JSON.parse(
    runtime.sqliteDb.prepare('SELECT payload_json FROM local_school_workspaces WHERE tenant_id = ?').get(tenantA).payload_json
  );
  assert.equal(strippedBlob.visitorGatePasses, undefined);
  assert.equal(strippedBlob.schoolExpenses, undefined);
  assert.equal(strippedBlob.campusFeedPosts, undefined);
  assert.equal(strippedBlob.syllabusTracker, undefined);

  // 3. Family (student & parent) privacy & RBAC isolation
  for (const restrictedPath of [
    '/api/school/visitor-passes',
    '/api/school/assets',
    '/api/school/stock-logs',
    '/api/school/expenses',
    '/api/school/inspections'
  ]) {
    assert.equal((await jsonReq(baseUrl, 'GET', restrictedPath, studentA)).status, 403, `student must be blocked on ${restrictedPath}`);
    assert.equal((await jsonReq(baseUrl, 'GET', restrictedPath, parentA)).status, 403, `parent must be blocked on ${restrictedPath}`);
  }

  // Teacher cannot view/create expenses & cannot clobber schoolExpenses via PUT /workspace
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/expenses', teacherA)).status, 403);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/expenses', teacherA, { title: 'Bypass', amount: 999 })).status, 403);
  await jsonReq(baseUrl, 'PUT', '/api/school/workspace', teacherA, { schoolExpenses: [] });
  const expAfterTeacherPut = await jsonReq(baseUrl, 'GET', '/api/school/expenses', accountantA);
  assert.equal(expAfterTeacherPut.status, 200);
  assert.equal(expAfterTeacherPut.data.total, 1, 'Teacher PUT /workspace must not wipe SQL expenses');

  // Student/parent medical & disciplinary records isolated to linked student IDs
  const stuMed = await jsonReq(baseUrl, 'GET', '/api/school/medical-records', studentA);
  assert.equal(stuMed.status, 200);
  assert.equal(stuMed.data.items.length, 1);
  assert.equal(stuMed.data.items[0].studentId, 'STD-01');

  const parDisc = await jsonReq(baseUrl, 'GET', '/api/school/disciplinary-incidents', parentA);
  assert.equal(parDisc.status, 200);
  assert.equal(parDisc.data.items.length, 1);
  assert.equal(parDisc.data.items[0].studentId, 'STD-01');

  // Events & campus feed visibility + financial redaction in GET /workspace for student/parent
  const wsStudent = await jsonReq(baseUrl, 'GET', '/api/school/workspace', studentA);
  assert.equal(wsStudent.status, 200);
  assert.equal(wsStudent.data.workspace.visitorGatePasses, undefined);
  assert.equal(wsStudent.data.workspace.schoolAssets, undefined);
  assert.equal(wsStudent.data.workspace.schoolExpenses, undefined);
  assert.equal(wsStudent.data.workspace.dailyInspectionLogs, undefined);
  assert.equal(wsStudent.data.workspace.schoolEventsList.length, 1);
  assert.equal(wsStudent.data.workspace.schoolEventsList[0].id, 'EVT-PUB');
  assert.equal(wsStudent.data.workspace.schoolEventsList[0].allocatedBudget, 0);
  assert.equal(wsStudent.data.workspace.campusFeedPosts.length, 1);
  assert.equal(wsStudent.data.workspace.campusFeedPosts[0].id, 'FEED-PUB');

  // 4. Atomic stock-logs adjustment updates local_school_assets & blocks over-dispatch with 409 INSUFFICIENT_STOCK
  const stockOutOk = await jsonReq(baseUrl, 'POST', '/api/school/stock-logs', principalA, {
    id: 'STKLOG-OUT-1',
    assetId: 'AST-1',
    direction: 'OUT',
    qtyChange: 3
  });
  assert.equal(stockOutOk.status, 201);
  assert.equal(stockOutOk.data.item.previousQty, 5);
  assert.equal(stockOutOk.data.item.newQty, 2);

  const assetAfterOut = await jsonReq(baseUrl, 'GET', '/api/school/assets?search=Laptops', ownerA);
  assert.equal(assetAfterOut.data.items[0].quantity, 2);

  const stockOutFail = await jsonReq(baseUrl, 'POST', '/api/school/stock-logs', principalA, {
    id: 'STKLOG-OUT-2',
    assetId: 'AST-1',
    direction: 'OUT',
    qtyChange: 10
  });
  assert.equal(stockOutFail.status, 409);
  assert.equal(stockOutFail.data.error, 'INSUFFICIENT_STOCK');

  // 5. CRUD + search/pagination + multi-tenant composite PK isolation
  const expB = await jsonReq(baseUrl, 'POST', '/api/school/expenses', ownerB, {
    id: 'EXP-1',
    title: 'Beta Fuel Expense',
    category: 'Transport',
    amount: 12000
  });
  assert.equal(expB.status, 201);
  assert.equal((await jsonReq(baseUrl, 'DELETE', '/api/school/expenses/EXP-1', ownerB)).status, 200);
  assert.equal((await jsonReq(baseUrl, 'GET', '/api/school/expenses', ownerA)).data.total, 1, 'Deleting Beta EXP-1 must not delete Alpha EXP-1');

  const sylPut = await jsonReq(baseUrl, 'PUT', '/api/school/syllabus/SYL-1', teacherA, {
    completedChapters: 9,
    totalChapters: 10,
    completedPercentage: 90,
    status: 'Ahead of Schedule'
  });
  assert.equal(sylPut.status, 200);
  assert.equal(sylPut.data.item.completedPercentage, 90);

  // 6. Normalized summary totals + teacher hiding expense total
  const sumOwner = await jsonReq(baseUrl, 'GET', '/api/school/workspace/normalized-summary', ownerA);
  assert.equal(sumOwner.status, 200);
  assert.equal(sumOwner.data.summary.visitorPassesCount, 1);
  assert.equal(sumOwner.data.summary.medicalRecordsCount, 2);
  assert.equal(sumOwner.data.summary.disciplinaryIncidentsCount, 2);
  assert.equal(sumOwner.data.summary.assetsCount, 1);
  assert.equal(sumOwner.data.summary.stockLogsCount, 2);
  assert.equal(sumOwner.data.summary.expensesCount, 1);
  assert.equal(sumOwner.data.summary.expensesTotalAmount, 45000);
  assert.equal(sumOwner.data.summary.eventsCount, 2);
  assert.equal(sumOwner.data.summary.campusFeedCount, 2);
  assert.equal(sumOwner.data.summary.inspectionsCount, 1);
  assert.equal(sumOwner.data.summary.syllabusCount, 1);

  const sumTeacher = await jsonReq(baseUrl, 'GET', '/api/school/workspace/normalized-summary', teacherA);
  assert.equal(sumTeacher.status, 200);
  assert.equal(sumTeacher.data.summary.expensesTotalAmount, 0);
});

