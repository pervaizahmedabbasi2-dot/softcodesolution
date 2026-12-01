import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import {
  SCHOOL_STAFF,
  SCHOOL_PRINCIPALS,
  getDefaultAttendancePolicy,
  ROOT_TENANT_ID,
  DEFAULT_BRANCH_ID,
  DEFAULT_WING_ID
} from '../models/school.seed.js';

export function registerStaffAttendanceRoutes(router, ctx) {
  const {
    sqliteDb, db, getCollectionDocs, memorySeedData, vault,
    resolveTenantId, OWNER_ROLES, resolveUserRole, requireOwnerRole, rejectRestrictedRole,
    defaultStudentsSeed, defaultFeesSeed, defaultTeachersSeed, dec, enc,
    normalizeScopeVal, isWingLockedHeader, resolveBranchWingScope, sendScopeError, assertRecordScopeAllowed, buildScopeSql,
    mapBranchRow, mapWingRow, ensureTenantBranchesAndWings, getBranchWingNameMaps, recordAudit,
    mapStudentRow, mapFeeRow, mapTeacherRow, mapStaffRow, mapPrincipalRow, mapPaymentTransactionRow,
    sanitizeTurnUrlsString, getDefaultLiveClassPolicy, mergeLiveClassPolicy, resolveLiveMediaConfig,
    sanitizeLivePolicyForClient, readLiveClassPolicy, saveLiveClassPolicy
  } = ctx;

  router.get('/teachers', async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    let list = [];
    let totalTenantRows = 0;
    if (sqliteDb) {
      try {
        const cntRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_teachers WHERE tenant_id = ?').get(tid);
        totalTenantRows = Number(cntRow?.cnt || 0);
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_teachers WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params);
        list = rows.map((r) => mapTeacherRow(r, tid, nameMaps));
      } catch {}
    }
    if (totalTenantRows === 0 && list.length === 0 && tid === ROOT_TENANT_ID) {
      const rawTeachers = getCollectionDocs ? await getCollectionDocs('school_teachers', defaultTeachersSeed) : defaultTeachersSeed;
      list = rawTeachers
        .map((t) => {
          const branchId = t.branchId || t.branch_id || DEFAULT_BRANCH_ID;
          const wingId = t.wingId || t.wing_id || DEFAULT_WING_ID;
          return { ...t, branchId, branchName: nameMaps.branchName(branchId), wingId, wingName: nameMaps.wingName(wingId) };
        })
        .filter((t) => (!scope.branchFilter || t.branchId === scope.branchFilter) && (!scope.wingFilter || t.wingId === scope.wingFilter));
    }
    res.json({ ok: true, tenantId: tid, teachers: list });
  });

  router.post('/teachers', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const t = req.body || {};
    const name = String(t.name || '').trim();
    const subject = String(t.subject || t.department || '').trim();
    if (!name || !subject) {
      return res.status(400).json({ ok: false, message: 'Teacher name and subject/department are required.' });
    }
    const basicSalary = Number(t.basicSalary ?? t.salary ?? 85000);
    if (!Number.isFinite(basicSalary) || basicSalary < 0) {
      return res.status(400).json({ ok: false, message: 'basicSalary must be a valid non-negative number.' });
    }
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;

    const teacher = {
      id: t.id || ('t-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90)),
      tenantId: tid,
      branchId,
      branchName: nameMaps.branchName(branchId),
      wingId,
      wingName: nameMaps.wingName(wingId),
      empCode: String(t.empCode || `EMP-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`),
      name,
      fatherName: String(t.fatherName || ''),
      designation: String(t.designation || 'Lecturer'),
      department: String(t.department || subject),
      subject,
      qualification: String(t.qualification || 'M.Sc / M.A.'),
      classes: String(t.classes || 'Assigned Classes'),
      inchargeClass: String(t.inchargeClass || ''),
      gender: String(t.gender || 'Male'),
      dob: String(t.dob || ''),
      bloodGroup: String(t.bloodGroup || 'B+'),
      cnic: String(t.cnic || ''),
      passportNo: String(t.passportNo || ''),
      nationality: String(t.nationality || 'Pakistani'),
      phone: String(t.phone || '+92 300 0000000'),
      emergencyContact: String(t.emergencyContact || ''),
      email: String(t.email || ''),
      address: String(t.address || ''),
      salary: typeof t.salary === 'string' && t.salary ? t.salary : `PKR ${basicSalary.toLocaleString()}`,
      basicSalary,
      salaryStatus: String(t.salaryStatus || 'Pending'),
      lastSalaryMonth: String(t.lastSalaryMonth || 'Pending Disbursement'),
      status: String(t.status || 'ACTIVE')
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO local_school_teachers (
          id, tenant_id, branch_id, wing_id, emp_code, name, father_name, designation, department, subject, qualification, classes,
          incharge_class, gender, dob, blood_group, cnic, passport_no, nationality, phone, emergency_contact, email, address,
          salary, basic_salary, salary_status, last_salary_month, status, is_synced, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        teacher.id, tid, teacher.branchId, teacher.wingId, teacher.empCode, enc(tid, teacher.name), enc(tid, teacher.fatherName),
        teacher.designation, teacher.department, teacher.subject, teacher.qualification, teacher.classes,
        teacher.inchargeClass, teacher.gender, teacher.dob, teacher.bloodGroup,
        enc(tid, teacher.cnic), enc(tid, teacher.passportNo), teacher.nationality,
        enc(tid, teacher.phone), enc(tid, teacher.emergencyContact), enc(tid, teacher.email), enc(tid, teacher.address),
        enc(tid, teacher.salary), teacher.basicSalary, teacher.salaryStatus, teacher.lastSalaryMonth, teacher.status, new Date().toISOString()
      );
    }

    res.status(201).json({ ok: true, teacher });
  });

  router.put('/teachers/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    const u = req.body || {};
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT * FROM local_school_teachers WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Teacher not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    sqliteDb.prepare(`
      UPDATE local_school_teachers SET
        branch_id = COALESCE(?, branch_id),
        wing_id = COALESCE(?, wing_id),
        name = COALESCE(?, name),
        designation = COALESCE(?, designation),
        department = COALESCE(?, department),
        subject = COALESCE(?, subject),
        qualification = COALESCE(?, qualification),
        classes = COALESCE(?, classes),
        incharge_class = COALESCE(?, incharge_class),
        phone = COALESCE(?, phone),
        email = COALESCE(?, email),
        salary = COALESCE(?, salary),
        basic_salary = COALESCE(?, basic_salary),
        salary_status = COALESCE(?, salary_status),
        last_salary_month = COALESCE(?, last_salary_month),
        status = COALESCE(?, status),
        is_synced = 0
      WHERE id = ? AND tenant_id = ?
    `).run(
      normalizeScopeVal(u.branchId ?? u.branch_id) || null,
      normalizeScopeVal(u.wingId ?? u.wing_id) || null,
      u.name ? enc(tid, u.name) : null, u.designation ?? null, u.department ?? null,
      u.subject ?? null, u.qualification ?? null, u.classes ?? null, u.inchargeClass ?? null,
      u.phone ? enc(tid, u.phone) : null, u.email ? enc(tid, u.email) : null,
      u.salary ? enc(tid, String(u.salary)) : null,
      u.basicSalary !== undefined ? Number(u.basicSalary) : null,
      u.salaryStatus ?? null, u.lastSalaryMonth ?? null, u.status ?? null, id, tid
    );
    const updated = sqliteDb.prepare('SELECT * FROM local_school_teachers WHERE id = ? AND tenant_id = ?').get(id, tid);
    res.json({ ok: true, teacher: mapTeacherRow(updated, tid, getBranchWingNameMaps(tid)) });
  });

  router.delete('/teachers/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_teachers WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Teacher not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('DELETE FROM local_school_teachers WHERE id = ? AND tenant_id = ?').run(req.params.id, tid);
    res.json({ ok: true, id: req.params.id });
  });

  router.post('/teachers/salary/disburse', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const { teacherId, month, amount } = req.body || {};
    const targetMonth = String(month || 'March 2026');
    if (sqliteDb) {
      const row = sqliteDb.prepare('SELECT * FROM local_school_teachers WHERE id = ? AND tenant_id = ?').get(teacherId, tid);
      if (row) {
        const scopeErr = assertRecordScopeAllowed(scope, row);
        if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
        sqliteDb.prepare(`
          UPDATE local_school_teachers
          SET salary_status = 'Paid', last_salary_month = ?, is_synced = 0
          WHERE id = ? AND tenant_id = ?
        `).run(targetMonth, teacherId, tid);
        const updated = mapTeacherRow(sqliteDb.prepare('SELECT * FROM local_school_teachers WHERE id = ? AND tenant_id = ?').get(teacherId, tid), tid, getBranchWingNameMaps(tid));
        updated.lastSalaryDisbursed = new Date().toISOString().split('T')[0];
        updated.lastDisbursedAmount = amount || updated.salary;
        recordAudit(tid, {
          branchId: updated.branchId,
          wingId: updated.wingId,
          actionType: 'Faculty Payroll Disbursement',
          category: 'Financial',
          entityId: updated.id,
          entityDescription: `${updated.name} (${targetMonth})`,
          details: `Disbursed faculty salary ${updated.lastDisbursedAmount} for ${targetMonth}.`,
          severity: 'Normal Audit'
        });
        return res.json({ ok: true, message: `Salary voucher disbursed for ${updated.name} (${targetMonth})`, teacher: updated });
      }
    }
    if (tid === ROOT_TENANT_ID) {
      const seedTeacher = defaultTeachersSeed.find((t) => t.id === teacherId);
      if (seedTeacher) {
        return res.json({
          ok: true,
          message: `Salary voucher disbursed for ${seedTeacher.name} (${targetMonth})`,
          teacher: { ...seedTeacher, lastSalaryMonth: targetMonth, salaryPaid: true, salaryStatus: 'Paid' }
        });
      }
    }
    res.status(404).json({ ok: false, message: 'Teacher record not found for this tenant' });
  });

  const loadTenantAttendancePolicy = (tid) => {
    const defaults = getDefaultAttendancePolicy();
    if (!sqliteDb) return defaults;
    try {
      const row = sqliteDb.prepare('SELECT policy_json FROM local_school_attendance_policy WHERE tenant_id = ?').get(tid);
      if (row?.policy_json) {
        const parsed = JSON.parse(row.policy_json);
        return {
          ...defaults,
          ...parsed,
          categories: {
            student: { ...defaults.categories.student, ...(parsed.categories?.student || {}) },
            teacher: { ...defaults.categories.teacher, ...(parsed.categories?.teacher || {}) },
            staff: { ...defaults.categories.staff, ...(parsed.categories?.staff || {}) },
            principal: { ...defaults.categories.principal, ...(parsed.categories?.principal || {}) }
          },
          roleAccess: {
            principal: { ...defaults.roleAccess.principal, ...(parsed.roleAccess?.principal || {}) },
            teacher: { ...defaults.roleAccess.teacher, ...(parsed.roleAccess?.teacher || {}) },
            staff: { ...defaults.roleAccess.staff, ...(parsed.roleAccess?.staff || {}) },
            student: { ...defaults.roleAccess.student, ...(parsed.roleAccess?.student || {}) }
          },
          operatorOverrides: parsed.operatorOverrides || {}
        };
      }
    } catch {}
    return defaults;
  };

  const getAllowedAttendanceCategoriesForRole = (policy, role) => {
    if (!role || OWNER_ROLES.has(role)) {
      return ['student', 'teacher', 'staff', 'principal'];
    }
    if (!['principal', 'teacher', 'staff', 'student'].includes(role)) {
      return [];
    }
    const rolePerms = policy?.roleAccess?.[role];
    if (!rolePerms || rolePerms.enabled === false) {
      return [];
    }
    const cats = policy?.categories || {};
    if (role === 'student') {
      if (cats.student?.enabled === false) return [];
      return (rolePerms.selfCheckInEnabled || rolePerms.canEnrollFaces) ? ['student'] : [];
    }
    const allowed = [];
    if (cats.student?.enabled !== false && rolePerms.canScanStudents) allowed.push('student');
    if (cats.teacher?.enabled !== false && rolePerms.canScanTeachers) allowed.push('teacher');
    if (cats.staff?.enabled !== false && rolePerms.canScanStaff) allowed.push('staff');
    if (cats.principal?.enabled !== false && rolePerms.canScanPrincipal) allowed.push('principal');
    return allowed;
  };

  const canRolePerformAttendanceAction = (policy, role, memberCategory, action) => {
    if (!role || OWNER_ROLES.has(role)) {
      return { allowed: true };
    }
    if (!['principal', 'teacher', 'staff', 'student'].includes(role)) {
      return {
        allowed: false,
        message: `Role '${role}' is not authorized to perform attendance ${action} actions.`
      };
    }
    const rolePerms = policy?.roleAccess?.[role];
    if (!rolePerms || rolePerms.enabled === false) {
      return {
        allowed: false,
        message: `School Owner has revoked attendance verification permission for '${role}'.`
      };
    }
    const catRule = policy?.categories?.[memberCategory];
    if (!catRule || catRule.enabled === false) {
      return {
        allowed: false,
        message: `Attendance verification for '${memberCategory}' is disabled by School Owner.`
      };
    }
    if (role === 'student') {
      if (memberCategory !== 'student') {
        return {
          allowed: false,
          message: 'Student portal is restricted to student attendance only.'
        };
      }
      if (action === 'manual') {
        return {
          allowed: false,
          message: `Role '${role}' is not authorized to mark manual attendance.`
        };
      }
      if (action === 'enroll') {
        return rolePerms.canEnrollFaces
          ? { allowed: true }
          : { allowed: false, message: 'School Owner has disabled student face enrollment.' };
      }
      return rolePerms.selfCheckInEnabled
        ? { allowed: true }
        : { allowed: false, message: 'School Owner has disabled student self camera attendance verification.' };
    }
    const categoryPermMap = {
      student: Boolean(rolePerms.canScanStudents),
      teacher: Boolean(rolePerms.canScanTeachers),
      staff: Boolean(rolePerms.canScanStaff),
      principal: Boolean(rolePerms.canScanPrincipal)
    };
    if (!categoryPermMap[memberCategory]) {
      return {
        allowed: false,
        message: `School Owner has not granted '${role}' permission to take '${memberCategory}' attendance.`
      };
    }
    if (action === 'manual' && (policy?.requireCameraForAllAttendance || !rolePerms.manualFallbackAllowed)) {
      return {
        allowed: false,
        message: `Manual attendance override is disabled for '${role}' by School Owner policy.`
      };
    }
    if (action === 'enroll' && !rolePerms.canEnrollFaces) {
      return {
        allowed: false,
        message: `Face enrollment is disabled for '${role}' by School Owner policy.`
      };
    }
    return { allowed: true };
  };

  router.get('/staff', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    let staff = [];
    let totalTenantRows = 0;
    if (sqliteDb) {
      try {
        const cntRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_staff WHERE tenant_id = ?').get(tid);
        totalTenantRows = Number(cntRow?.cnt || 0);
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_staff WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params);
        staff = rows.map((r) => mapStaffRow(r, tid, nameMaps));
      } catch {}
    }
    if (totalTenantRows === 0 && staff.length === 0 && tid === ROOT_TENANT_ID) {
      staff = SCHOOL_STAFF
        .map((s) => {
          const branchId = s.branchId || DEFAULT_BRANCH_ID;
          const wingId = s.wingId || DEFAULT_WING_ID;
          return { ...s, tenantId: tid, branchId, branchName: nameMaps.branchName(branchId), wingId, wingName: nameMaps.wingName(wingId) };
        })
        .filter((s) => (!scope.branchFilter || s.branchId === scope.branchFilter) && (!scope.wingFilter || s.wingId === scope.wingFilter));
    }
    res.json({ ok: true, tenantId: tid, staff });
  });

  router.post('/staff', rejectRestrictedRole(['student', 'parent']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const roleTitle = String(b.roleTitle || b.designation || '').trim();
    if (!name || !roleTitle) {
      return res.status(400).json({ ok: false, message: 'Staff name and roleTitle are required.' });
    }
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;
    const staffItem = {
      id: b.id || ('STF-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90)),
      tenantId: tid,
      branchId,
      branchName: nameMaps.branchName(branchId),
      wingId,
      wingName: nameMaps.wingName(wingId),
      empCode: String(b.empCode || `STF-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`).trim(),
      name,
      fatherName: String(b.fatherName || '').trim(),
      cnic: String(b.cnic || '').trim(),
      passportNo: String(b.passportNo || '').trim(),
      nationality: String(b.nationality || 'Pakistani').trim(),
      gender: String(b.gender || 'Male').trim(),
      dob: String(b.dob || '').trim(),
      bloodGroup: String(b.bloodGroup || 'B+').trim(),
      roleTitle,
      department: String(b.department || 'Administration').trim(),
      phone: String(b.phone || '+92 300 0000000').trim(),
      emergencyContact: String(b.emergencyContact || '').trim(),
      address: String(b.address || '').trim(),
      shift: String(b.shift || 'Morning (07:30 AM - 03:00 PM)').trim(),
      status: String(b.status || 'ACTIVE').toUpperCase(),
      attendanceStatus: String(b.attendanceStatus || 'Absent'),
      faceEnrolled: Boolean(b.faceEnrolled),
      fingerprintEnrolled: Boolean(b.fingerprintEnrolled),
      liteEnabled: b.liteEnabled !== false
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_staff
        (id, tenant_id, branch_id, wing_id, emp_code, name, father_name, cnic, passport_no, nationality, gender, dob, blood_group, role_title, department, phone, emergency_contact, address, shift, status, attendance_status, face_enrolled, fingerprint_enrolled, lite_enabled, is_synced, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        staffItem.id, tid, staffItem.branchId, staffItem.wingId, staffItem.empCode, enc(tid, staffItem.name), enc(tid, staffItem.fatherName),
        enc(tid, staffItem.cnic), enc(tid, staffItem.passportNo), staffItem.nationality, staffItem.gender,
        staffItem.dob, staffItem.bloodGroup, staffItem.roleTitle, staffItem.department,
        enc(tid, staffItem.phone), enc(tid, staffItem.emergencyContact), enc(tid, staffItem.address),
        staffItem.shift, staffItem.status, staffItem.attendanceStatus,
        staffItem.faceEnrolled ? 1 : 0, staffItem.fingerprintEnrolled ? 1 : 0, staffItem.liteEnabled ? 1 : 0, new Date().toISOString()
      );
    }
    if (db) {
      setDoc(doc(db, 'school_staff', staffItem.id), { ...staffItem, tenant_id: tid, synced_at: new Date().toISOString() }, { merge: true }).catch(() => {});
    }
    res.status(201).json({ ok: true, staff: staffItem });
  });

  router.put('/staff/:id', rejectRestrictedRole(['student', 'parent']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    const b = req.body || {};
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT * FROM local_school_staff WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Staff record not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare(`
      UPDATE local_school_staff SET
        branch_id = COALESCE(?, branch_id),
        wing_id = COALESCE(?, wing_id),
        name = COALESCE(?, name),
        father_name = COALESCE(?, father_name),
        cnic = COALESCE(?, cnic),
        passport_no = COALESCE(?, passport_no),
        nationality = COALESCE(?, nationality),
        gender = COALESCE(?, gender),
        dob = COALESCE(?, dob),
        blood_group = COALESCE(?, blood_group),
        role_title = COALESCE(?, role_title),
        department = COALESCE(?, department),
        phone = COALESCE(?, phone),
        emergency_contact = COALESCE(?, emergency_contact),
        address = COALESCE(?, address),
        shift = COALESCE(?, shift),
        status = COALESCE(?, status),
        attendance_status = COALESCE(?, attendance_status),
        face_enrolled = COALESCE(?, face_enrolled),
        lite_enabled = COALESCE(?, lite_enabled)
      WHERE id = ? AND tenant_id = ?
    `).run(
      normalizeScopeVal(b.branchId ?? b.branch_id) || null,
      normalizeScopeVal(b.wingId ?? b.wing_id) || null,
      b.name ? enc(tid, b.name) : null,
      b.fatherName !== undefined ? enc(tid, b.fatherName) : null,
      b.cnic !== undefined ? enc(tid, b.cnic) : null,
      b.passportNo !== undefined ? enc(tid, b.passportNo) : null,
      b.nationality ?? null,
      b.gender ?? null,
      b.dob ?? null,
      b.bloodGroup ?? null,
      b.roleTitle ?? null,
      b.department ?? null,
      b.phone ? enc(tid, b.phone) : null,
      b.emergencyContact !== undefined ? enc(tid, b.emergencyContact) : null,
      b.address !== undefined ? enc(tid, b.address) : null,
      b.shift ?? null,
      b.status ?? null,
      b.attendanceStatus ?? null,
      b.faceEnrolled !== undefined ? (b.faceEnrolled ? 1 : 0) : null,
      b.liteEnabled !== undefined ? (b.liteEnabled ? 1 : 0) : null,
      id, tid
    );
    const updated = sqliteDb.prepare('SELECT * FROM local_school_staff WHERE id = ? AND tenant_id = ?').get(id, tid);
    res.json({ ok: true, staff: mapStaffRow(updated, tid, getBranchWingNameMaps(tid)) });
  });

  router.delete('/staff/:id', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_staff WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Staff record not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('DELETE FROM local_school_staff WHERE id = ? AND tenant_id = ?').run(id, tid);
    try { sqliteDb.prepare('DELETE FROM encrypted_domain_records WHERE tenant_id = ? AND domain_key = ? AND id LIKE ?').run(tid, 'school_business', `%:${id}`); } catch {}
    res.json({ ok: true, id });
  });

  router.get('/principals', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    let principals = [];
    let totalTenantRows = 0;
    if (sqliteDb) {
      try {
        const cntRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_principals WHERE tenant_id = ?').get(tid);
        totalTenantRows = Number(cntRow?.cnt || 0);
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_principals WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params);
        principals = rows.map((r) => mapPrincipalRow(r, tid, nameMaps));
      } catch {}
    }
    if (totalTenantRows === 0 && principals.length === 0 && tid === ROOT_TENANT_ID) {
      principals = SCHOOL_PRINCIPALS
        .map((p) => {
          const branchId = p.branchId || DEFAULT_BRANCH_ID;
          const wingId = p.wingId || DEFAULT_WING_ID;
          return { ...p, tenantId: tid, branchId, branchName: nameMaps.branchName(branchId), wingId, wingName: nameMaps.wingName(wingId) };
        })
        .filter((p) => (!scope.branchFilter || p.branchId === scope.branchFilter) && (!scope.wingFilter || p.wingId === scope.wingFilter));
    }
    res.json({ ok: true, tenantId: tid, principals });
  });

  router.post('/principals', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const roleTitle = String(b.roleTitle || b.designation || 'Principal & Academic Director').trim();
    if (!name || !roleTitle) {
      return res.status(400).json({ ok: false, message: 'Principal name and roleTitle are required.' });
    }
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;
    const principalItem = {
      id: b.id || ('PRI-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90)),
      tenantId: tid,
      branchId,
      branchName: nameMaps.branchName(branchId),
      wingId,
      wingName: nameMaps.wingName(wingId),
      empCode: String(b.empCode || `DIR-${new Date().getFullYear()}-${Date.now().toString().slice(-3)}`).trim(),
      name,
      fatherName: String(b.fatherName || '').trim(),
      cnic: String(b.cnic || '').trim(),
      passportNo: String(b.passportNo || '').trim(),
      nationality: String(b.nationality || 'Pakistani').trim(),
      gender: String(b.gender || 'Male').trim(),
      dob: String(b.dob || '').trim(),
      bloodGroup: String(b.bloodGroup || 'O+').trim(),
      roleTitle,
      department: String(b.department || 'Executive Directorate').trim(),
      phone: String(b.phone || '+92 300 0000000').trim(),
      emergencyContact: String(b.emergencyContact || '').trim(),
      email: String(b.email || 'principal@campus.edu').trim(),
      address: String(b.address || '').trim(),
      shift: String(b.shift || 'Full Day (07:30 AM - 04:00 PM)').trim(),
      status: String(b.status || 'ACTIVE').toUpperCase(),
      attendanceStatus: String(b.attendanceStatus || 'Absent'),
      faceEnrolled: Boolean(b.faceEnrolled),
      fingerprintEnrolled: Boolean(b.fingerprintEnrolled),
      liteEnabled: b.liteEnabled !== false
    };
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_principals
        (id, tenant_id, branch_id, wing_id, emp_code, name, father_name, cnic, passport_no, nationality, gender, dob, blood_group, role_title, department, phone, emergency_contact, email, address, shift, status, attendance_status, face_enrolled, fingerprint_enrolled, lite_enabled, is_synced, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        principalItem.id, tid, principalItem.branchId, principalItem.wingId, principalItem.empCode, enc(tid, principalItem.name), enc(tid, principalItem.fatherName),
        enc(tid, principalItem.cnic), enc(tid, principalItem.passportNo), principalItem.nationality, principalItem.gender,
        principalItem.dob, principalItem.bloodGroup, principalItem.roleTitle, principalItem.department,
        enc(tid, principalItem.phone), enc(tid, principalItem.emergencyContact), enc(tid, principalItem.email),
        enc(tid, principalItem.address), principalItem.shift, principalItem.status, principalItem.attendanceStatus,
        principalItem.faceEnrolled ? 1 : 0, principalItem.fingerprintEnrolled ? 1 : 0, principalItem.liteEnabled ? 1 : 0, new Date().toISOString()
      );
      recordAudit(tid, {
        branchId: principalItem.branchId,
        wingId: principalItem.wingId,
        operatorName: String(req.headers['x-user-name'] || 'School Owner'),
        operatorRole: String(req.headers['x-user-role'] || 'School Owner'),
        actionType: 'Principal / Vice Principal Registered',
        category: 'Administrative',
        entityId: principalItem.id,
        entityDescription: `${principalItem.name} (${principalItem.empCode}) · ${principalItem.roleTitle}`,
        details: `Registered in local SQLite & queued for Cloud Firestore sync under tenant ${tid}.`,
        severity: 'Normal Audit'
      });
    }
    if (db) {
      setDoc(doc(db, 'school_principals', principalItem.id), {
        id: principalItem.id,
        tenant_id: tid,
        branchId: principalItem.branchId,
        wingId: principalItem.wingId,
        empCode: principalItem.empCode,
        name: enc(tid, principalItem.name),
        fatherName: enc(tid, principalItem.fatherName),
        cnic: enc(tid, principalItem.cnic),
        passportNo: enc(tid, principalItem.passportNo),
        nationality: principalItem.nationality,
        gender: principalItem.gender,
        dob: principalItem.dob,
        bloodGroup: principalItem.bloodGroup,
        roleTitle: principalItem.roleTitle,
        department: principalItem.department,
        phone: enc(tid, principalItem.phone),
        emergencyContact: enc(tid, principalItem.emergencyContact),
        email: enc(tid, principalItem.email),
        address: enc(tid, principalItem.address),
        shift: principalItem.shift,
        status: principalItem.status,
        attendanceStatus: principalItem.attendanceStatus,
        faceEnrolled: principalItem.faceEnrolled,
        liteEnabled: principalItem.liteEnabled,
        is_synced: 1,
        synced_at: new Date().toISOString()
      }, { merge: true }).then(() => {
        try {
          if (sqliteDb) sqliteDb.prepare('UPDATE local_school_principals SET is_synced = 1 WHERE id = ? AND tenant_id = ?').run(principalItem.id, tid);
        } catch {}
      }).catch(() => {});
    }
    res.status(201).json({ ok: true, principal: principalItem });
  });

  router.put('/principals/:id', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    const b = req.body || {};
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT * FROM local_school_principals WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Principal record not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare(`
      UPDATE local_school_principals SET
        branch_id = COALESCE(?, branch_id),
        wing_id = COALESCE(?, wing_id),
        name = COALESCE(?, name),
        father_name = COALESCE(?, father_name),
        cnic = COALESCE(?, cnic),
        passport_no = COALESCE(?, passport_no),
        nationality = COALESCE(?, nationality),
        gender = COALESCE(?, gender),
        dob = COALESCE(?, dob),
        blood_group = COALESCE(?, blood_group),
        role_title = COALESCE(?, role_title),
        department = COALESCE(?, department),
        phone = COALESCE(?, phone),
        emergency_contact = COALESCE(?, emergency_contact),
        email = COALESCE(?, email),
        address = COALESCE(?, address),
        shift = COALESCE(?, shift),
        status = COALESCE(?, status),
        attendance_status = COALESCE(?, attendance_status),
        face_enrolled = COALESCE(?, face_enrolled),
        lite_enabled = COALESCE(?, lite_enabled),
        is_synced = 0
      WHERE id = ? AND tenant_id = ?
    `).run(
      normalizeScopeVal(b.branchId ?? b.branch_id) || null,
      normalizeScopeVal(b.wingId ?? b.wing_id) || null,
      b.name ? enc(tid, b.name) : null,
      b.fatherName !== undefined ? enc(tid, b.fatherName) : null,
      b.cnic !== undefined ? enc(tid, b.cnic) : null,
      b.passportNo !== undefined ? enc(tid, b.passportNo) : null,
      b.nationality ?? null,
      b.gender ?? null,
      b.dob ?? null,
      b.bloodGroup ?? null,
      b.roleTitle ?? null,
      b.department ?? null,
      b.phone ? enc(tid, b.phone) : null,
      b.emergencyContact !== undefined ? enc(tid, b.emergencyContact) : null,
      b.email ? enc(tid, b.email) : null,
      b.address !== undefined ? enc(tid, b.address) : null,
      b.shift ?? null,
      b.status ?? null,
      b.attendanceStatus ?? null,
      b.faceEnrolled !== undefined ? (b.faceEnrolled ? 1 : 0) : null,
      b.liteEnabled !== undefined ? (b.liteEnabled ? 1 : 0) : null,
      id, tid
    );
    const updated = sqliteDb.prepare('SELECT * FROM local_school_principals WHERE id = ? AND tenant_id = ?').get(id, tid);
    res.json({ ok: true, principal: mapPrincipalRow(updated, tid, getBranchWingNameMaps(tid)) });
  });

  router.delete('/principals/:id', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant', 'principal']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_principals WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Principal record not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('DELETE FROM local_school_principals WHERE id = ? AND tenant_id = ?').run(id, tid);
    try { sqliteDb.prepare('DELETE FROM encrypted_domain_records WHERE tenant_id = ? AND domain_key = ? AND id LIKE ?').run(tid, 'school_business', `%:${id}`); } catch {}
    res.json({ ok: true, id });
  });

  router.get('/attendance/policy', (req, res) => {
    const tid = resolveTenantId(req);
    const policy = loadTenantAttendancePolicy(tid);
    res.json({ ok: true, tenantId: tid, policy });
  });

  router.put('/attendance/policy', async (req, res) => {
    const tid = resolveTenantId(req);
    const role = resolveUserRole(req);
    if (role && !['owner', 'client_admin', 'super_admin', 'admin'].includes(role)) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: 'Only School Owner can update attendance verification mode, lite controls, and access permissions.'
      });
    }
    const current = loadTenantAttendancePolicy(tid);
    const b = req.body || {};
    const merged = {
      ...current,
      ...b,
      categories: {
        student: { ...current.categories.student, ...(b.categories?.student || {}) },
        teacher: { ...current.categories.teacher, ...(b.categories?.teacher || {}) },
        staff: { ...current.categories.staff, ...(b.categories?.staff || {}) },
        principal: { ...current.categories.principal, ...(b.categories?.principal || {}) }
      },
      roleAccess: {
        principal: { ...current.roleAccess.principal, ...(b.roleAccess?.principal || {}) },
        teacher: { ...current.roleAccess.teacher, ...(b.roleAccess?.teacher || {}) },
        staff: { ...current.roleAccess.staff, ...(b.roleAccess?.staff || {}) },
        student: { ...current.roleAccess.student, ...(b.roleAccess?.student || {}) }
      },
      operatorOverrides: { ...(current.operatorOverrides || {}), ...(b.operatorOverrides || {}) }
    };
    if (b.roleAccess?.student?.selfCheckInEnabled !== undefined && b.categories?.student?.allowSelfCheckIn === undefined) {
      merged.categories.student.allowSelfCheckIn = Boolean(b.roleAccess.student.selfCheckInEnabled);
    } else if (b.categories?.student?.allowSelfCheckIn !== undefined && b.roleAccess?.student?.selfCheckInEnabled === undefined) {
      merged.roleAccess.student.selfCheckInEnabled = Boolean(b.categories.student.allowSelfCheckIn);
    }

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_attendance_policy (tenant_id, policy_json, updated_at)
        VALUES (?, ?, ?)
      `).run(tid, JSON.stringify(merged), new Date().toISOString());
      recordAudit(tid, {
        operatorName: String(req.headers['x-user-name'] || 'School Owner'),
        operatorRole: 'School Owner',
        actionType: 'Attendance Policy & Lite Access Updated',
        category: 'Security & Biometric',
        entityId: tid,
        entityDescription: `Mode: ${merged.verificationMode} | Fill-Light: ${merged.cameraFillLightEnabled ? 'ON' : 'OFF'} | Threshold: ${merged.confidenceThreshold}%`,
        details: `Principal: ${merged.roleAccess.principal.enabled}, Teacher: ${merged.roleAccess.teacher.enabled}, Staff: ${merged.roleAccess.staff.enabled}, Student Self Check-In: ${merged.roleAccess.student.selfCheckInEnabled}`,
        severity: 'Authorized Override',
        verifiedBy: 'School Owner Directorate'
      });
    }
    if (db) {
      setDoc(doc(db, 'school_attendance_policies', tid), { ...merged, tenant_id: tid, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
    }
    res.json({ ok: true, tenantId: tid, policy: merged });
  });

  const isMaskedField = (v) => {
    const s = String(v || '').trim();
    return !s || s === '[ENCRYPTED_PROTECTED]' || s === '[LOCKED_VIP_VAULT]';
  };

  const buildMemberNameResolver = async (tid) => {
    const map = new Map();
    const put = (cat, id, name) => {
      const clean = String(name || '').trim();
      if (id && !isMaskedField(clean)) map.set(`${cat}:${id}`, clean);
    };
    if (sqliteDb) {
      try {
        for (const r of sqliteDb.prepare('SELECT id, full_name FROM local_school_students WHERE tenant_id = ?').all(tid)) {
          put('student', r.id, dec(tid, r.full_name));
        }
        for (const r of sqliteDb.prepare('SELECT id, name FROM local_school_teachers WHERE tenant_id = ?').all(tid)) {
          put('teacher', r.id, dec(tid, r.name));
        }
        for (const r of sqliteDb.prepare('SELECT id, name FROM local_school_staff WHERE tenant_id = ?').all(tid)) {
          put('staff', r.id, dec(tid, r.name));
        }
        for (const r of sqliteDb.prepare('SELECT id, name FROM local_school_principals WHERE tenant_id = ?').all(tid)) {
          put('principal', r.id, dec(tid, r.name));
        }
      } catch {}
    }
    if (getCollectionDocs) {
      try {
        const cloudStu = await getCollectionDocs('school_students', defaultStudentsSeed);
        for (const s of cloudStu || []) {
          if (!s.tenant_id || s.tenant_id === tid) {
            put('student', s.id, dec(s.tenant_id || tid, s.fullName || s.name || ''));
          }
        }
      } catch {}
      try {
        const cloudTch = await getCollectionDocs('school_teachers', defaultTeachersSeed);
        for (const t of cloudTch || []) {
          if (!t.tenant_id || t.tenant_id === tid) {
            put('teacher', t.id, dec(t.tenant_id || tid, t.name || ''));
          }
        }
      } catch {}
    }
    for (const s of defaultStudentsSeed || []) put('student', s.id, s.fullName || s.name);
    for (const t of defaultTeachersSeed || []) put('teacher', t.id, t.name);
    for (const st of SCHOOL_STAFF || []) put('staff', st.id, st.name);
    for (const pr of SCHOOL_PRINCIPALS || []) put('principal', pr.id, pr.name);
    return map;
  };

  router.get('/attendance/face-profiles', async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const category = String(req.query?.category || '').trim().toLowerCase();
    let profiles = [];
    if (sqliteDb) {
      try {
        const scopeSql = buildScopeSql(scope);
        const rows = category
          ? sqliteDb.prepare(`SELECT * FROM local_school_face_profiles WHERE tenant_id = ? AND member_category = ?${scopeSql.sql} ORDER BY updated_at DESC`).all(tid, category, ...scopeSql.params)
          : sqliteDb.prepare(`SELECT * FROM local_school_face_profiles WHERE tenant_id = ?${scopeSql.sql} ORDER BY updated_at DESC`).all(tid, ...scopeSql.params);
        profiles = rows.map((r) => ({
          id: r.id,
          tenantId: r.tenant_id || tid,
          branchId: r.branch_id || DEFAULT_BRANCH_ID,
          wingId: r.wing_id || DEFAULT_WING_ID,
          memberId: r.member_id,
          memberCategory: r.member_category,
          memberName: dec(r.tenant_id || tid, r.member_name),
          memberCode: r.member_code || '',
          gradeOrDept: r.grade_or_dept || '',
          faceDescriptor: (() => { try { return JSON.parse(r.face_descriptor_json || '[]'); } catch { return []; } })(),
          facePhotoData: r.face_photo_data || '',
          faceHash: r.face_hash,
          qualityScore: Number(r.quality_score ?? 92),
          liteEnabled: r.lite_enabled !== 0,
          enrolledBy: r.enrolled_by || 'owner',
          enrolledAt: r.enrolled_at,
          isSynced: r.is_synced === 1
        }));
      } catch {}
    }
    if (profiles.length === 0 && getCollectionDocs) {
      try {
        const cloudProfiles = await getCollectionDocs('school_face_profiles', []);
        profiles = (cloudProfiles || [])
          .filter((p) => (!p.tenant_id || p.tenant_id === tid) && (!category || p.memberCategory === category))
          .map((p) => ({
            ...p,
            branchId: p.branchId || p.branch_id || DEFAULT_BRANCH_ID,
            wingId: p.wingId || p.wing_id || DEFAULT_WING_ID,
            memberName: dec(p.tenant_id || tid, p.memberName || ''),
            isSynced: true
          }))
          .filter((p) => (!scope.branchFilter || p.branchId === scope.branchFilter) && (!scope.wingFilter || p.wingId === scope.wingFilter));
      } catch {}
    }
    if (profiles.some((p) => isMaskedField(p.memberName))) {
      const resolver = await buildMemberNameResolver(tid);
      profiles = profiles.map((p) => {
        if (!isMaskedField(p.memberName)) return p;
        const resolved = resolver.get(`${p.memberCategory}:${p.memberId}`);
        return { ...p, memberName: resolved || p.memberCode || p.memberId || 'Campus Member' };
      });
    }
    const role = resolveUserRole(req);
    if (role && !OWNER_ROLES.has(role)) {
      const policy = loadTenantAttendancePolicy(tid);
      const allowedCategories = getAllowedAttendanceCategoriesForRole(policy, role);
      profiles = profiles.filter((p) => allowedCategories.includes(String(p.memberCategory || 'student').toLowerCase()));
    }
    res.json({ ok: true, tenantId: tid, profiles });
  });

  router.post('/attendance/face-profiles', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const role = resolveUserRole(req);
    const b = req.body || {};
    const memberId = String(b.memberId || '').trim();
    const memberCategory = String(b.memberCategory || 'student').trim().toLowerCase();
    const memberName = String(b.memberName || '').trim();
    const descriptor = Array.isArray(b.faceDescriptor) ? b.faceDescriptor.map(Number) : [];
    if (!['student', 'teacher', 'staff', 'principal'].includes(memberCategory)) {
      return res.status(400).json({ ok: false, message: 'memberCategory must be student, teacher, staff, or principal.' });
    }
    const policy = loadTenantAttendancePolicy(tid);
    const permCheck = canRolePerformAttendanceAction(policy, role, memberCategory, 'enroll');
    if (!permCheck.allowed) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: permCheck.message
      });
    }
    if (!memberId || !memberName || descriptor.length < 8) {
      return res.status(400).json({ ok: false, message: 'memberId, memberName, and valid camera faceDescriptor are required.' });
    }
    const id = b.id || `FP-${memberCategory}-${memberId}`;
    const enrolledAt = String(b.enrolledAt || new Date().toISOString());
    const profile = {
      id,
      tenantId: tid,
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      memberId,
      memberCategory,
      memberName,
      memberCode: String(b.memberCode || memberId),
      gradeOrDept: String(b.gradeOrDept || ''),
      faceDescriptor: descriptor,
      facePhotoData: String(b.facePhotoData || ''),
      faceHash: String(b.faceHash || `FACE-SHA-${memberId}`),
      qualityScore: Number(b.qualityScore ?? 94),
      liteEnabled: b.liteEnabled !== false,
      enrolledBy: String(b.enrolledBy || resolveUserRole(req) || 'kiosk'),
      enrolledAt,
      isSynced: false
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_face_profiles
        (id, tenant_id, branch_id, wing_id, member_id, member_category, member_name, member_code, grade_or_dept, face_descriptor_json, face_photo_data, face_hash, quality_score, lite_enabled, enrolled_by, enrolled_at, is_synced, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        profile.id, tid, profile.branchId, profile.wingId, profile.memberId, profile.memberCategory, enc(tid, profile.memberName),
        profile.memberCode, profile.gradeOrDept, JSON.stringify(profile.faceDescriptor), profile.facePhotoData,
        profile.faceHash, profile.qualityScore, profile.liteEnabled ? 1 : 0, profile.enrolledBy, profile.enrolledAt, new Date().toISOString()
      );
      if (memberCategory === 'staff') {
        try {
          sqliteDb.prepare('UPDATE local_school_staff SET face_enrolled = 1 WHERE id = ? AND tenant_id = ?').run(memberId, tid);
        } catch {}
      } else if (memberCategory === 'principal') {
        try {
          sqliteDb.prepare('UPDATE local_school_principals SET face_enrolled = 1, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(memberId, tid);
        } catch {}
      }
    }
    if (db) {
      setDoc(doc(db, 'school_face_profiles', id), {
        id: profile.id,
        tenant_id: tid,
        branchId: profile.branchId,
        wingId: profile.wingId,
        memberId: profile.memberId,
        memberCategory: profile.memberCategory,
        memberName: enc(tid, profile.memberName),
        memberCode: profile.memberCode,
        gradeOrDept: profile.gradeOrDept,
        faceDescriptor: profile.faceDescriptor,
        facePhotoData: profile.facePhotoData,
        faceHash: profile.faceHash,
        qualityScore: profile.qualityScore,
        liteEnabled: profile.liteEnabled,
        enrolledBy: profile.enrolledBy,
        enrolledAt: profile.enrolledAt,
        is_synced: 1,
        synced_at: new Date().toISOString()
      }, { merge: true }).then(() => {
        try {
          if (sqliteDb) {
            sqliteDb.prepare('UPDATE local_school_face_profiles SET is_synced = 1 WHERE id = ? AND tenant_id = ?').run(id, tid);
          }
        } catch {}
      }).catch(() => {});
    }
    res.status(201).json({ ok: true, profile });
  });

  router.delete('/attendance/face-profiles/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const role = resolveUserRole(req);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT id, branch_id, wing_id, member_id, member_category FROM local_school_face_profiles WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Face profile not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    const policy = loadTenantAttendancePolicy(tid);
    const permCheck = canRolePerformAttendanceAction(policy, role, String(row.member_category || 'student').toLowerCase(), 'enroll');
    if (!permCheck.allowed) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: permCheck.message
      });
    }
    sqliteDb.prepare('DELETE FROM local_school_face_profiles WHERE id = ? AND tenant_id = ?').run(id, tid);
    if (row.member_category === 'staff') {
      try { sqliteDb.prepare('UPDATE local_school_staff SET face_enrolled = 0 WHERE id = ? AND tenant_id = ?').run(row.member_id, tid); } catch {}
    } else if (row.member_category === 'principal') {
      try { sqliteDb.prepare('UPDATE local_school_principals SET face_enrolled = 0, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(row.member_id, tid); } catch {}
    }
    try { sqliteDb.prepare('DELETE FROM encrypted_domain_records WHERE tenant_id = ? AND domain_key = ? AND id LIKE ?').run(tid, 'school_business', `%:${id}`); } catch {}
    res.json({ ok: true, id });
  });

  router.get('/attendance/fingerprint-profiles', async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const category = String(req.query?.category || '').trim().toLowerCase();
    let profiles = [];
    if (sqliteDb) {
      try {
        const scopeSql = buildScopeSql(scope);
        const rows = category
          ? sqliteDb.prepare(`SELECT * FROM local_school_fingerprint_profiles WHERE tenant_id = ? AND member_category = ?${scopeSql.sql} ORDER BY updated_at DESC`).all(tid, category, ...scopeSql.params)
          : sqliteDb.prepare(`SELECT * FROM local_school_fingerprint_profiles WHERE tenant_id = ?${scopeSql.sql} ORDER BY updated_at DESC`).all(tid, ...scopeSql.params);
        profiles = rows.map((r) => ({
          id: r.id,
          tenantId: r.tenant_id || tid,
          branchId: r.branch_id || DEFAULT_BRANCH_ID,
          wingId: r.wing_id || DEFAULT_WING_ID,
          memberId: r.member_id,
          memberCategory: r.member_category,
          memberName: dec(r.tenant_id || tid, r.member_name),
          memberCode: r.member_code || '',
          gradeOrDept: r.grade_or_dept || '',
          fingerLabel: r.finger_label || 'Right Index',
          scannerType: r.scanner_type || 'device_webauthn',
          credentialId: r.credential_id || '',
          publicKeySpki: r.public_key_spki || '',
          fingerprintDescriptor: (() => { try { return JSON.parse(r.fingerprint_descriptor_json || '[]'); } catch { return []; } })(),
          fingerprintPreviewData: r.fingerprint_preview_data || '',
          fingerprintHash: r.fingerprint_hash,
          qualityScore: Number(r.quality_score ?? 95),
          liteEnabled: r.lite_enabled !== 0,
          enrolledBy: r.enrolled_by || 'owner',
          enrolledAt: r.enrolled_at,
          isSynced: r.is_synced === 1
        }));
      } catch {}
    }
    if (profiles.length === 0 && getCollectionDocs) {
      try {
        const cloudProfiles = await getCollectionDocs('school_fingerprint_profiles', []);
        profiles = (cloudProfiles || [])
          .filter((p) => (!p.tenant_id || p.tenant_id === tid) && (!category || p.memberCategory === category))
          .map((p) => ({
            ...p,
            branchId: p.branchId || p.branch_id || DEFAULT_BRANCH_ID,
            wingId: p.wingId || p.wing_id || DEFAULT_WING_ID,
            memberName: dec(p.tenant_id || tid, p.memberName || ''),
            isSynced: true
          }))
          .filter((p) => (!scope.branchFilter || p.branchId === scope.branchFilter) && (!scope.wingFilter || p.wingId === scope.wingFilter));
      } catch {}
    }
    if (profiles.some((p) => isMaskedField(p.memberName))) {
      const resolver = await buildMemberNameResolver(tid);
      profiles = profiles.map((p) => {
        if (!isMaskedField(p.memberName)) return p;
        const resolved = resolver.get(`${p.memberCategory}:${p.memberId}`);
        return { ...p, memberName: resolved || p.memberCode || p.memberId || 'Campus Member' };
      });
    }
    const role = resolveUserRole(req);
    if (role && !OWNER_ROLES.has(role)) {
      const policy = loadTenantAttendancePolicy(tid);
      const allowedCategories = getAllowedAttendanceCategoriesForRole(policy, role);
      profiles = profiles.filter((p) => allowedCategories.includes(String(p.memberCategory || 'student').toLowerCase()));
    }
    res.json({ ok: true, tenantId: tid, profiles });
  });

  router.post('/attendance/fingerprint-profiles', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const role = resolveUserRole(req);
    const b = req.body || {};
    const memberId = String(b.memberId || '').trim();
    const memberCategory = String(b.memberCategory || 'student').trim().toLowerCase();
    const memberName = String(b.memberName || '').trim();
    const credentialId = String(b.credentialId || '').trim();
    const descriptor = Array.isArray(b.fingerprintDescriptor) ? b.fingerprintDescriptor.map(Number) : [];
    if (!['student', 'teacher', 'staff', 'principal'].includes(memberCategory)) {
      return res.status(400).json({ ok: false, message: 'memberCategory must be student, teacher, staff, or principal.' });
    }
    const policy = loadTenantAttendancePolicy(tid);
    const permCheck = canRolePerformAttendanceAction(policy, role, memberCategory, 'enroll');
    if (!permCheck.allowed) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: permCheck.message
      });
    }
    if (!memberId || !memberName || (!credentialId && descriptor.length < 8)) {
      return res.status(400).json({
        ok: false,
        message: 'memberId, memberName, and valid biometric credentialId or fingerprintDescriptor are required.'
      });
    }
    const id = b.id || `BFP-${memberCategory}-${memberId}`;
    const enrolledAt = String(b.enrolledAt || new Date().toISOString());
    const scannerType = String(b.scannerType || (credentialId ? 'device_webauthn' : 'usb_optical_template'));
    const profile = {
      id,
      tenantId: tid,
      branchId: scope.writeBranchId,
      wingId: scope.writeWingId,
      memberId,
      memberCategory,
      memberName,
      memberCode: String(b.memberCode || memberId),
      gradeOrDept: String(b.gradeOrDept || ''),
      fingerLabel: String(b.fingerLabel || 'Right Index'),
      scannerType,
      credentialId,
      publicKeySpki: String(b.publicKeySpki || ''),
      fingerprintDescriptor: descriptor,
      fingerprintPreviewData: String(b.fingerprintPreviewData || ''),
      fingerprintHash: String(b.fingerprintHash || `BIO-FP-${memberId}`),
      qualityScore: Number(b.qualityScore ?? 95),
      liteEnabled: b.liteEnabled !== false,
      enrolledBy: String(b.enrolledBy || resolveUserRole(req) || 'kiosk'),
      enrolledAt,
      isSynced: false
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_fingerprint_profiles
        (id, tenant_id, branch_id, wing_id, member_id, member_category, member_name, member_code, grade_or_dept, finger_label, scanner_type, credential_id, public_key_spki, fingerprint_descriptor_json, fingerprint_preview_data, fingerprint_hash, quality_score, lite_enabled, enrolled_by, enrolled_at, is_synced, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        profile.id, tid, profile.branchId, profile.wingId, profile.memberId, profile.memberCategory, enc(tid, profile.memberName),
        profile.memberCode, profile.gradeOrDept, profile.fingerLabel, profile.scannerType,
        profile.credentialId, profile.publicKeySpki, JSON.stringify(profile.fingerprintDescriptor),
        profile.fingerprintPreviewData, profile.fingerprintHash, profile.qualityScore,
        profile.liteEnabled ? 1 : 0, profile.enrolledBy, profile.enrolledAt, new Date().toISOString()
      );
      if (memberCategory === 'staff') {
        try {
          sqliteDb.prepare('UPDATE local_school_staff SET fingerprint_enrolled = 1 WHERE id = ? AND tenant_id = ?').run(memberId, tid);
        } catch {}
      } else if (memberCategory === 'principal') {
        try {
          sqliteDb.prepare('UPDATE local_school_principals SET fingerprint_enrolled = 1, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(memberId, tid);
        } catch {}
      }
    }
    if (db) {
      setDoc(doc(db, 'school_fingerprint_profiles', id), {
        id: profile.id,
        tenant_id: tid,
        branchId: profile.branchId,
        wingId: profile.wingId,
        memberId: profile.memberId,
        memberCategory: profile.memberCategory,
        memberName: enc(tid, profile.memberName),
        memberCode: profile.memberCode,
        gradeOrDept: profile.gradeOrDept,
        fingerLabel: profile.fingerLabel,
        scannerType: profile.scannerType,
        credentialId: profile.credentialId,
        publicKeySpki: profile.publicKeySpki,
        fingerprintDescriptor: profile.fingerprintDescriptor,
        fingerprintPreviewData: profile.fingerprintPreviewData,
        fingerprintHash: profile.fingerprintHash,
        qualityScore: profile.qualityScore,
        liteEnabled: profile.liteEnabled,
        enrolledBy: profile.enrolledBy,
        enrolledAt: profile.enrolledAt,
        is_synced: 1,
        synced_at: new Date().toISOString()
      }, { merge: true }).then(() => {
        try {
          if (sqliteDb) {
            sqliteDb.prepare('UPDATE local_school_fingerprint_profiles SET is_synced = 1 WHERE id = ? AND tenant_id = ?').run(id, tid);
          }
        } catch {}
      }).catch(() => {});
    }
    res.status(201).json({ ok: true, profile });
  });

  router.delete('/attendance/fingerprint-profiles/:id', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const role = resolveUserRole(req);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT id, branch_id, wing_id, member_id, member_category FROM local_school_fingerprint_profiles WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Fingerprint profile not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    const policy = loadTenantAttendancePolicy(tid);
    const permCheck = canRolePerformAttendanceAction(policy, role, String(row.member_category || 'student').toLowerCase(), 'enroll');
    if (!permCheck.allowed) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: permCheck.message
      });
    }
    sqliteDb.prepare('DELETE FROM local_school_fingerprint_profiles WHERE id = ? AND tenant_id = ?').run(id, tid);
    if (row.member_category === 'staff') {
      try { sqliteDb.prepare('UPDATE local_school_staff SET fingerprint_enrolled = 0 WHERE id = ? AND tenant_id = ?').run(row.member_id, tid); } catch {}
    } else if (row.member_category === 'principal') {
      try { sqliteDb.prepare('UPDATE local_school_principals SET fingerprint_enrolled = 0, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(row.member_id, tid); } catch {}
    }
    try { sqliteDb.prepare('DELETE FROM encrypted_domain_records WHERE tenant_id = ? AND domain_key = ? AND id LIKE ?').run(tid, 'school_business', `%:${id}`); } catch {}
    res.json({ ok: true, id });
  });

  const parseClockToMinutes = (raw) => {
    const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?$/i);
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2]);
    const ap = (m[3] || '').toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return h * 60 + min;
  };

  const formatDelayDuration = (mins) => {
    const abs = Math.abs(Math.round(mins));
    const hrs = Math.floor(abs / 60);
    const rem = abs % 60;
    if (hrs <= 0) return `${rem}m`;
    if (rem === 0) return `${hrs}h`;
    return `${hrs}h ${rem}m`;
  };

  const computeLateTimingMeta = (checkInStr, scheduledStartStr, lateCutoffStr, statusStr) => {
    const startMins = parseClockToMinutes(scheduledStartStr || '08:00') ?? 480;
    const cutoffMins = parseClockToMinutes(lateCutoffStr || '08:15') ?? 495;
    const inMins = parseClockToMinutes(checkInStr);
    if (inMins === null) {
      return { scheduledStartTime: scheduledStartStr || '08:00', lateMinutes: 0, lateByLabel: '' };
    }
    const diff = inMins - startMins;
    if (diff < 0) {
      return { scheduledStartTime: scheduledStartStr || '08:00', lateMinutes: diff, lateByLabel: `Early ${formatDelayDuration(diff)}` };
    }
    if (diff === 0) {
      return { scheduledStartTime: scheduledStartStr || '08:00', lateMinutes: 0, lateByLabel: 'On Time' };
    }
    if (inMins <= cutoffMins && String(statusStr || '').toUpperCase() !== 'LATE') {
      return { scheduledStartTime: scheduledStartStr || '08:00', lateMinutes: diff, lateByLabel: `+${formatDelayDuration(diff)} (Grace)` };
    }
    return { scheduledStartTime: scheduledStartStr || '08:00', lateMinutes: diff, lateByLabel: `+${formatDelayDuration(diff)} late` };
  };

  router.get('/attendance', async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const categoryFilter = String(req.query?.category || '').trim().toLowerCase();
    const policy = loadTenantAttendancePolicy(tid);
    let list = [];
    if (sqliteDb) {
      try {
        const scopeSql = buildScopeSql(scope);
        const rows = categoryFilter
          ? sqliteDb.prepare(`SELECT * FROM local_school_attendance WHERE tenant_id = ? AND member_category = ?${scopeSql.sql} ORDER BY created_at DESC LIMIT 300`).all(tid, categoryFilter, ...scopeSql.params)
          : sqliteDb.prepare(`SELECT * FROM local_school_attendance WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC LIMIT 300`).all(tid, ...scopeSql.params);
        list = rows.map((r) => {
          const tsRaw = r.created_at ? new Date(r.created_at) : null;
          const derivedTime = tsRaw && !Number.isNaN(tsRaw.getTime())
            ? tsRaw.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : (r.date || '');
          const punchType = r.punch_type || (String(r.gate_name || '').includes('OUT') ? 'OUT' : 'IN');
          const checkInTime = r.check_in_time || (punchType === 'IN' ? derivedTime : '');
          const scheduledStartTime = r.scheduled_start_time || policy.scheduledStartTime || '08:00';
          const fallbackLate = punchType === 'IN' && checkInTime
            ? computeLateTimingMeta(checkInTime, scheduledStartTime, policy.lateCutoffTime || '08:15', r.status)
            : { lateMinutes: 0, lateByLabel: '' };
          return {
            id: r.id,
            tenantId: r.tenant_id || tid,
            branchId: r.branch_id || DEFAULT_BRANCH_ID,
            wingId: r.wing_id || DEFAULT_WING_ID,
            studentId: r.student_id,
            rollNo: r.roll_no,
            studentName: dec(r.tenant_id || tid, r.student_name),
            grade: r.grade,
            memberCategory: r.member_category || 'student',
            status: r.status,
            date: r.date,
            timestamp: r.check_in_time || derivedTime,
            checkInTime,
            scheduledStartTime,
            lateMinutes: r.late_minutes !== null && r.late_minutes !== undefined && r.late_by_label ? Number(r.late_minutes) : fallbackLate.lateMinutes,
            lateByLabel: r.late_by_label || fallbackLate.lateByLabel,
            gateName: r.gate_name || 'Main Turnstile 01',
            punchType,
            verificationMode: r.verification_mode,
            confidenceScore: Number(r.confidence_score ?? 0),
            verifiedBy: r.verified_by || 'Camera Face Verification',
            markedByRole: r.marked_by_role || 'owner',
            remarks: r.remarks || '',
            isSynced: r.is_synced === 1,
            createdAt: r.created_at
          };
        });
      } catch {}
    }
    if (list.length === 0 && getCollectionDocs) {
      try {
        const cloudAtt = await getCollectionDocs('school_attendance', []);
        list = (cloudAtt || [])
          .filter((r) => (!r.tenant_id || r.tenant_id === tid) && (!categoryFilter || String(r.memberCategory || 'student').toLowerCase() === categoryFilter))
          .map((r) => ({
            ...r,
            branchId: r.branchId || r.branch_id || DEFAULT_BRANCH_ID,
            wingId: r.wingId || r.wing_id || DEFAULT_WING_ID,
            studentName: dec(r.tenant_id || tid, r.studentName || ''),
            memberCategory: r.memberCategory || 'student',
            isSynced: true
          }))
          .filter((r) => (!scope.branchFilter || r.branchId === scope.branchFilter) && (!scope.wingFilter || r.wingId === scope.wingFilter));
      } catch {}
    }
    if (list.some((r) => isMaskedField(r.studentName))) {
      const resolver = await buildMemberNameResolver(tid);
      list = list.map((r) => {
        if (!isMaskedField(r.studentName)) return r;
        const resolved = resolver.get(`${r.memberCategory || 'student'}:${r.studentId}`);
        return { ...r, studentName: resolved || r.rollNo || r.studentId || 'Member' };
      });
    }
    res.json({ ok: true, tenantId: tid, attendance: list });
  });

  router.post('/attendance', async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const role = resolveUserRole(req);
    const body = req.body || {};
    const memberCategory = String(body.memberCategory || 'student').trim().toLowerCase();
    if (!['student', 'teacher', 'staff', 'principal'].includes(memberCategory)) {
      return res.status(400).json({ ok: false, message: 'memberCategory must be student, teacher, staff, or principal.' });
    }
    const mode = String(body.verificationMode || body.verification_mode || 'face_camera');
    const isFingerprintScan = mode.startsWith('fingerprint') || mode.startsWith('biometric_finger');
    const isBarcodeScan = mode.startsWith('barcode') || mode.startsWith('rfid');
    const isBiometricScan =
      mode.startsWith('face_camera') ||
      mode.startsWith('face_kiosk') ||
      isFingerprintScan ||
      mode.startsWith('biometric');
    const isHardwareScan = isBiometricScan || isBarcodeScan;
    const policy = loadTenantAttendancePolicy(tid);
    const permCheck = canRolePerformAttendanceAction(policy, role, memberCategory, isHardwareScan ? 'camera' : 'manual');
    if (!permCheck.allowed) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: permCheck.message
      });
    }
    if (isFingerprintScan && policy.allowFingerprintAttendance === false) {
      return res.status(403).json({
        ok: false,
        error: 'FINGERPRINT_DISABLED',
        message: 'Fingerprint biometric attendance is currently disabled by School Owner policy.'
      });
    }

    const recId = body.id || ('att-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90));
    const studentId = String(body.studentId || body.memberId || body.student_id || 'STD-GEN');
    const rollNo = String(body.rollNo || body.memberCode || body.roll_no || 'SCH-GEN');
    const studentName = String(body.studentName || body.memberName || body.student_name || '').trim();
    if (!studentName) {
      return res.status(400).json({ ok: false, message: 'studentName is required to log attendance.' });
    }
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;
    const grade = String(body.grade || body.gradeOrDept || 'Grade 10');
    const status = String(body.status || 'PRESENT').toUpperCase();
    const date = String(body.date || new Date().toISOString().split('T')[0]);
    const punchType = String(body.punchType || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
    const gateName = String(
      body.gateName || (isFingerprintScan ? `Biometric Fingerprint Terminal · ${punchType}` : (isBarcodeScan ? `Barcode Gate Scanner · ${punchType}` : `Camera Face Terminal · ${punchType}`))
    );
    const confidenceScore = Number(body.confidenceScore ?? (isBarcodeScan ? 100 : 0));
    const verifiedBy = String(
      body.verifiedBy || (isFingerprintScan ? 'Biometric Fingerprint Verification' : (isBarcodeScan ? `Barcode ID Card Scanner · ${punchType}` : 'Camera Face Verification'))
    );
    const markedByRole = String(body.markedByRole || role || 'kiosk');
    const remarks = String(body.remarks || '').trim();

    const scheduledStartTime = String(body.scheduledStartTime || policy.scheduledStartTime || '08:00');
    const nowTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const checkInTime = String(body.checkInTime || body.timestamp || nowTimeStr);
    const computedLate = punchType === 'IN'
      ? computeLateTimingMeta(checkInTime, scheduledStartTime, policy.lateCutoffTime || '08:15', status)
      : { scheduledStartTime, lateMinutes: 0, lateByLabel: '' };
    const lateMinutes = body.lateMinutes !== undefined ? Number(body.lateMinutes) : computedLate.lateMinutes;
    const lateByLabel = body.lateByLabel !== undefined ? String(body.lateByLabel) : computedLate.lateByLabel;

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_attendance
        (id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade, member_category, status, date, check_in_time, scheduled_start_time, late_minutes, late_by_label, punch_type, gate_name, verification_mode, confidence_score, verified_by, marked_by_role, remarks, is_synced)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        recId, tid, branchId, wingId, studentId, rollNo, enc(tid, studentName), grade, memberCategory, status, date,
        checkInTime, scheduledStartTime, Number.isFinite(lateMinutes) ? lateMinutes : 0, lateByLabel,
        punchType, gateName, mode, confidenceScore, verifiedBy, markedByRole, remarks
      );
      if (memberCategory === 'principal') {
        try {
          const attLabel = status === 'LATE' ? 'Late' : status === 'ABSENT' ? 'Absent' : status === 'ON LEAVE' || status === 'ON_LEAVE' ? 'On Leave' : 'Present';
          sqliteDb.prepare('UPDATE local_school_principals SET attendance_status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(attLabel, studentId, tid);
        } catch {}
      } else if (memberCategory === 'staff') {
        try {
          const attLabel = status === 'LATE' ? 'Late' : status === 'ABSENT' ? 'Absent' : status === 'ON LEAVE' || status === 'ON_LEAVE' ? 'On Leave' : 'Present';
          sqliteDb.prepare('UPDATE local_school_staff SET attendance_status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(attLabel, studentId, tid);
        } catch {}
      }
    }

    const record = {
      id: recId,
      tenantId: tid,
      branchId,
      wingId,
      studentId,
      rollNo,
      studentName,
      grade,
      memberCategory,
      status,
      date,
      checkInTime,
      scheduledStartTime,
      lateMinutes: Number.isFinite(lateMinutes) ? lateMinutes : 0,
      lateByLabel,
      punchType,
      gateName,
      verificationMode: mode,
      confidenceScore,
      verifiedBy,
      markedByRole,
      remarks,
      isSynced: false
    };

    if (db) {
      setDoc(doc(db, 'school_attendance', recId), { ...record, tenant_id: tid, is_synced: 1, synced_at: new Date().toISOString() }, { merge: true })
        .then(() => {
          try {
            if (sqliteDb) {
              sqliteDb.prepare('UPDATE local_school_attendance SET is_synced = 1 WHERE id = ? AND tenant_id = ?').run(recId, tid);
            }
          } catch {}
        })
        .catch(() => {});
    }

    res.json({
      ok: true,
      message: `Attendance marked for ${studentName} (${rollNo}) as ${status} via ${mode.toUpperCase()}.`,
      record
    });
  });

  router.post('/attendance/mark-all', rejectRestrictedRole(['student', 'parent', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const date = String(req.body?.date || new Date().toISOString().split('T')[0]);
    const gradeFilter = String(req.body?.grade || '').trim();
    const category = String(req.body?.memberCategory || 'student').trim().toLowerCase();
    let marked = 0;
    if (sqliteDb) {
      const scopeSql = buildScopeSql(scope);
      const rows = sqliteDb.prepare(`SELECT * FROM local_school_students WHERE tenant_id = ?${scopeSql.sql}`).all(tid, ...scopeSql.params);
      const insertStmt = sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_attendance
        (id, tenant_id, branch_id, wing_id, student_id, roll_no, student_name, grade, member_category, status, date, gate_name, verification_mode, confidence_score, verified_by, marked_by_role, is_synced)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PRESENT', ?, 'Bulk Roster Sync', 'manual_bulk', 100, 'Owner Bulk Policy', ?, 0)
      `);
      const actorRole = resolveUserRole(req) || 'owner';
      for (const r of rows) {
        if (String(r.status || '').includes('ALUMNI')) continue;
        if (gradeFilter && r.grade !== gradeFilter) continue;
        insertStmt.run(`att-${tid}-${r.id}-${date}`, tid, r.branch_id || scope.writeBranchId, r.wing_id || scope.writeWingId, r.id, r.roll_no, r.full_name, r.grade, category, date, actorRole);
        marked++;
      }
    }
    res.json({ ok: true, markedCount: marked, date });
  });

  router.post('/attendance/alert-parents', (req, res) => {
    const { studentName, phone, date } = req.body || {};
    res.json({
      ok: true,
      message: `Absence alert notification logged for guardian of ${studentName || 'Student'} (${phone || 'on file'}) for date ${date || new Date().toISOString().split('T')[0]}.`
    });
  });
}
