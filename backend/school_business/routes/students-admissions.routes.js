import { doc, setDoc, updateDoc, deleteDoc } from '../../auth_security/firebase_admin_db.js';
import { ROOT_TENANT_ID, DEFAULT_BRANCH_ID, DEFAULT_WING_ID } from '../models/school.seed.js';

export function registerStudentsAdmissionsRoutes(router, ctx) {
  const {
    sqliteDb, db, getCollectionDocs, memorySeedData, vault,
    resolveTenantId, OWNER_ROLES, resolveUserRole, requireOwnerRole, rejectRestrictedRole,
    defaultStudentsSeed, defaultFeesSeed, defaultTeachersSeed, dec, enc,
    normalizeScopeVal, isWingLockedHeader, resolveBranchWingScope, sendScopeError, assertRecordScopeAllowed, buildScopeSql,
    mapBranchRow, mapWingRow, ensureTenantBranchesAndWings, getBranchWingNameMaps, recordAudit,
    mapStudentRow, mapFeeRow, mapTeacherRow, mapStaffRow, mapPrincipalRow, mapPaymentTransactionRow,
    sanitizeTurnUrlsString, getDefaultLiveClassPolicy, mergeLiveClassPolicy, resolveLiveMediaConfig,
    sanitizeLivePolicyForClient, readLiveClassPolicy, saveLiveClassPolicy,
    resolveRowIsolation
  } = ctx;

  router.get('/students', async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    let list = [];
    let totalTenantRows = 0;
    if (sqliteDb) {
      try {
        const cntRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_students WHERE tenant_id = ?').get(tid);
        totalTenantRows = Number(cntRow?.cnt || 0);
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb
          .prepare(`SELECT * FROM local_school_students WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`)
          .all(tid, ...scopeSql.params);
        list = rows.map((r) => mapStudentRow(r, tid, nameMaps));
      } catch {}
    }
    if (totalTenantRows === 0 && list.length === 0 && tid === ROOT_TENANT_ID) {
      const rawList = getCollectionDocs ? await getCollectionDocs('school_students', defaultStudentsSeed) : defaultStudentsSeed;
      list = rawList
        .filter((r) => !r.tenant_id || r.tenant_id === tid)
        .map((r) => {
          const decRow = vault.decryptFields(r.tenant_id || tid, r, ['fullName', 'guardianName', 'phone', 'studentBForm', 'guardianCnic', 'guardianEmail', 'emergencyContact', 'address', 'passportNo']);
          const branchId = decRow.branchId || decRow.branch_id || DEFAULT_BRANCH_ID;
          const wingId = decRow.wingId || decRow.wing_id || DEFAULT_WING_ID;
          return {
            ...decRow,
            branchId,
            branchName: nameMaps.branchName(branchId),
            wingId,
            wingName: nameMaps.wingName(wingId)
          };
        })
        .filter((r) => (!scope.branchFilter || r.branchId === scope.branchFilter) && (!scope.wingFilter || r.wingId === scope.wingFilter));
    }
    const iso = resolveRowIsolation(req, tid);
    if (iso.isStrictSelfStudentOrParent) {
      list = list.filter((s) => iso.isStudentAllowed(s.id, s.rollNo));
    } else if (iso.isStrictTeacher) {
      list = list.filter((s) => iso.isGradeAllowedForTeacher(s.grade));
    }
    res.json({ ok: true, tenantId: tid, branchId: scope.branchFilter || 'ALL', wingId: scope.wingFilter || 'ALL', students: list });
  });

  router.post('/students', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const s = req.body || {};
    const fullName = String(s.fullName || s.name || '').trim();
    const grade = String(s.grade || s.classGrade || '').trim();
    if (!fullName || !grade) {
      return res.status(400).json({ ok: false, message: 'Student fullName and grade are required.' });
    }
    const feeAmount = Number(s.feeAmount ?? s.monthlyFee ?? 18000);
    const dueBakaya = Number(s.dueBakaya ?? 0);
    if (!Number.isFinite(feeAmount) || feeAmount < 0 || !Number.isFinite(dueBakaya) || dueBakaya < 0) {
      return res.status(400).json({ ok: false, message: 'Fee amounts must be non-negative numbers.' });
    }

    const uniqSuffix = `${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 90)}`;
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;
    const newStudent = {
      id: s.id || ('STD-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90)),
      tenantId: tid,
      branchId,
      branchName: nameMaps.branchName(branchId),
      wingId,
      wingName: nameMaps.wingName(wingId),
      rollNo: String(s.rollNo || `SCH-${new Date().getFullYear()}-${uniqSuffix}`).trim(),
      fullName,
      grade,
      section: String(s.section || 'A').trim(),
      gender: String(s.gender || 'Male').trim(),
      dob: String(s.dob || '').trim(),
      studentBForm: String(s.studentBForm || '').trim(),
      bloodGroup: String(s.bloodGroup || 'B+').trim(),
      guardianName: String(s.guardianName || s.guardian || 'Guardian').trim(),
      guardianRelation: String(s.guardianRelation || 'Father').trim(),
      guardianCnic: String(s.guardianCnic || '').trim(),
      guardianOccupation: String(s.guardianOccupation || '').trim(),
      guardianEmail: String(s.guardianEmail || '').trim(),
      phone: String(s.phone || s.guardianPhone || '+92 300 0000000').trim(),
      emergencyContact: String(s.emergencyContact || '').trim(),
      address: String(s.address || '').trim(),
      previousSchool: String(s.previousSchool || '').trim(),
      medicalConditions: String(s.medicalConditions || 'None').trim(),
      feeAmount,
      dueBakaya,
      feeStatus: String(s.feeStatus || (dueBakaya > 0 ? 'PENDING' : 'PAID')).toUpperCase(),
      attendanceRate: String(s.attendanceRate || '100%'),
      admissionDate: String(s.admissionDate || new Date().toISOString().split('T')[0]),
      status: String(s.status || 'ACTIVE').toUpperCase()
    };

    const encFullName = enc(tid, newStudent.fullName);
    const encGuardian = enc(tid, newStudent.guardianName);
    const encPhone = enc(tid, newStudent.phone);
    const encBForm = enc(tid, newStudent.studentBForm);
    const encCnic = enc(tid, newStudent.guardianCnic);
    const encEmail = enc(tid, newStudent.guardianEmail);
    const encEmerg = enc(tid, newStudent.emergencyContact);
    const encAddr = enc(tid, newStudent.address);

    if (sqliteDb) {
      try {
        sqliteDb.prepare(`
          INSERT INTO local_school_students (
            id, tenant_id, branch_id, wing_id, roll_no, full_name, grade, section, gender, dob, student_bform, blood_group,
            guardian_name, guardian_relation, guardian_cnic, guardian_occupation, guardian_email, phone,
            emergency_contact, address, previous_school, medical_conditions, fee_amount, due_bakaya,
            fee_status, attendance_rate, admission_date, status, is_synced, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        `).run(
          newStudent.id, tid, newStudent.branchId, newStudent.wingId, newStudent.rollNo, encFullName, newStudent.grade, newStudent.section,
          newStudent.gender, newStudent.dob, encBForm, newStudent.bloodGroup, encGuardian,
          newStudent.guardianRelation, encCnic, newStudent.guardianOccupation, encEmail, encPhone,
          encEmerg, encAddr, newStudent.previousSchool, newStudent.medicalConditions,
          newStudent.feeAmount, newStudent.dueBakaya, newStudent.feeStatus, newStudent.attendanceRate,
          newStudent.admissionDate, newStudent.status, new Date().toISOString()
        );
      } catch (e) {
        return res.status(409).json({ ok: false, message: `Could not store student record: ${e.message}` });
      }
    }

    if (db) {
      setDoc(doc(db, 'school_students', newStudent.id), {
        ...newStudent,
        tenant_id: tid,
        fullName: encFullName,
        guardianName: encGuardian,
        phone: encPhone,
        studentBForm: encBForm,
        guardianCnic: encCnic,
        guardianEmail: encEmail,
        emergencyContact: encEmerg,
        address: encAddr,
        is_synced: 1,
        synced_at: new Date().toISOString()
      }).then(() => {
        if (sqliteDb) {
          try { sqliteDb.prepare('UPDATE local_school_students SET is_synced = 1 WHERE id = ? AND tenant_id = ?').run(newStudent.id, tid); } catch {}
        }
      }).catch(() => {});
    }

    res.status(201).json({
      ok: true,
      message: 'Student admitted and encrypted in SQLite campus database (AES-256-GCM)',
      student: newStudent
    });
  });

  router.put('/students/:id', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    const u = req.body || {};

    let existing = null;
    if (sqliteDb) {
      existing = sqliteDb.prepare('SELECT * FROM local_school_students WHERE id = ? AND tenant_id = ?').get(id, tid);
    }
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Student not found for this tenant' });
    }
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const fullName = u.fullName ?? u.name;
    const guardianName = u.guardianName ?? u.guardian;
    const phone = u.phone ?? u.guardianPhone;
    const encName = fullName ? enc(tid, fullName) : null;
    const encGuardian = guardianName ? enc(tid, guardianName) : null;
    const encPhone = phone ? enc(tid, phone) : null;
    const encBForm = u.studentBForm !== undefined ? enc(tid, u.studentBForm) : null;
    const encCnic = u.guardianCnic !== undefined ? enc(tid, u.guardianCnic) : null;
    const encEmail = u.guardianEmail !== undefined ? enc(tid, u.guardianEmail) : null;
    const encEmerg = u.emergencyContact !== undefined ? enc(tid, u.emergencyContact) : null;
    const encAddr = u.address !== undefined ? enc(tid, u.address) : null;
    const reqBranchId = normalizeScopeVal(u.branchId ?? u.branch_id) || null;
    const reqWingId = normalizeScopeVal(u.wingId ?? u.wing_id) || null;

    sqliteDb.prepare(`
      UPDATE local_school_students SET
        branch_id = COALESCE(?, branch_id),
        wing_id = COALESCE(?, wing_id),
        roll_no = COALESCE(?, roll_no),
        full_name = COALESCE(?, full_name),
        grade = COALESCE(?, grade),
        section = COALESCE(?, section),
        gender = COALESCE(?, gender),
        dob = COALESCE(?, dob),
        student_bform = COALESCE(?, student_bform),
        blood_group = COALESCE(?, blood_group),
        guardian_name = COALESCE(?, guardian_name),
        guardian_relation = COALESCE(?, guardian_relation),
        guardian_cnic = COALESCE(?, guardian_cnic),
        guardian_occupation = COALESCE(?, guardian_occupation),
        guardian_email = COALESCE(?, guardian_email),
        phone = COALESCE(?, phone),
        emergency_contact = COALESCE(?, emergency_contact),
        address = COALESCE(?, address),
        previous_school = COALESCE(?, previous_school),
        medical_conditions = COALESCE(?, medical_conditions),
        fee_amount = COALESCE(?, fee_amount),
        due_bakaya = COALESCE(?, due_bakaya),
        fee_status = COALESCE(?, fee_status),
        attendance_rate = COALESCE(?, attendance_rate),
        status = COALESCE(?, status),
        is_synced = 0
      WHERE id = ? AND tenant_id = ?
    `).run(
      reqBranchId, reqWingId,
      u.rollNo ?? null, encName, u.grade ?? null, u.section ?? null, u.gender ?? null, u.dob ?? null,
      encBForm, u.bloodGroup ?? null, encGuardian, u.guardianRelation ?? null, encCnic,
      u.guardianOccupation ?? null, encEmail, encPhone, encEmerg, encAddr,
      u.previousSchool ?? null, u.medicalConditions ?? null,
      u.feeAmount !== undefined ? Number(u.feeAmount) : null,
      u.dueBakaya !== undefined ? Number(u.dueBakaya) : null,
      u.feeStatus ?? null, u.attendanceRate ?? null, u.status ?? null, id, tid
    );

    const updatedRow = sqliteDb.prepare('SELECT * FROM local_school_students WHERE id = ? AND tenant_id = ?').get(id, tid);
    const updated = mapStudentRow(updatedRow, tid, getBranchWingNameMaps(tid));

    if (db) {
      const cloudUpdates = { ...u, tenant_id: tid, branchId: updated.branchId, wingId: updated.wingId };
      if (encName) cloudUpdates.fullName = encName;
      if (encGuardian) cloudUpdates.guardianName = encGuardian;
      if (encPhone) cloudUpdates.phone = encPhone;
      try { await setDoc(doc(db, 'school_students', id), { id, ...cloudUpdates }, { merge: true }); } catch {}
    }

    res.json({ ok: true, message: 'Student record updated', student: updated });
  });

  router.delete('/students/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id, full_name FROM local_school_students WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Student not found for this tenant' });
    }
    const scopeErr = assertRecordScopeAllowed(scope, existing);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('DELETE FROM local_school_students WHERE id = ? AND tenant_id = ?').run(id, tid);
    recordAudit(tid, {
      branchId: existing.branch_id || scope.writeBranchId,
      wingId: existing.wing_id || scope.writeWingId,
      operatorName: String(req.headers['x-user-name'] || 'Campus Admin'),
      operatorRole: String(req.headers['x-user-role'] || 'Principal'),
      actionType: 'Student Registry Deletion',
      category: 'Administrative',
      entityId: id,
      entityDescription: `Deleted student profile ${dec(tid, existing.full_name)}`,
      severity: 'Compliance Flag'
    });
    res.json({ ok: true, message: 'Student removed from tenant registry', id });
  });

  router.post('/students/promote', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const { fromGrade, toGrade, studentIds } = req.body || {};
    if (!toGrade) {
      return res.status(400).json({ ok: false, message: 'Target grade (toGrade) is required.' });
    }
    let count = 0;
    if (sqliteDb) {
      if (Array.isArray(studentIds) && studentIds.length > 0) {
        for (const sid of studentIds) {
          const existing = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_students WHERE id = ? AND tenant_id = ?').get(sid, tid);
          if (!existing) continue;
          const scopeErr = assertRecordScopeAllowed(scope, existing);
          if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
        }
        const stmt = sqliteDb.prepare('UPDATE local_school_students SET grade = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?');
        for (const sid of studentIds) {
          const info = stmt.run(toGrade, sid, tid);
          count += info.changes || 0;
        }
      } else if (fromGrade) {
        const scopeSql = buildScopeSql(scope);
        const info = sqliteDb
          .prepare(`UPDATE local_school_students SET grade = ?, is_synced = 0 WHERE grade = ? AND tenant_id = ?${scopeSql.sql}`)
          .run(toGrade, fromGrade, tid, ...scopeSql.params);
        count = info.changes || 0;
      }
    }
    res.json({ ok: true, message: `Successfully promoted ${count} student(s) from ${fromGrade || 'selected'} to ${toGrade}`, count });
  });

  router.post('/students/slc', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const { studentId, reason, conduct } = req.body || {};
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT * FROM local_school_students WHERE id = ? AND tenant_id = ?').get(studentId, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Student not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const newStatus = 'ALUMNI / SLC ISSUED';
    const slcDate = new Date().toISOString().split('T')[0];
    const slcSerial = 'SLC-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
    sqliteDb.prepare('UPDATE local_school_students SET status = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?').run(newStatus, studentId, tid);

    const updated = {
      ...mapStudentRow(row, tid, getBranchWingNameMaps(tid)),
      status: newStatus,
      slcDate,
      slcSerial,
      slcReason: reason || 'Parent Relocation / Graduated',
      slcConduct: conduct || 'Exemplary & Diligent'
    };
    recordAudit(tid, {
      branchId: updated.branchId,
      wingId: updated.wingId,
      actionType: 'Student Leaving Certificate (SLC)',
      category: 'Administrative',
      entityId: slcSerial,
      entityDescription: `${updated.fullName} (${updated.rollNo})`,
      details: `Issued SLC ${slcSerial}. Reason: ${updated.slcReason}. Conduct: ${updated.slcConduct}.`,
      severity: 'Normal Audit'
    });
    if (db) {
      try { await setDoc(doc(db, 'school_students', studentId), { id: studentId, status: newStatus, slcSerial, slcDate }, { merge: true }); } catch {}
    }
    res.json({ ok: true, message: `School Leaving Certificate generated for ${updated.fullName}`, student: updated });
  });

  const mapAdmissionRow = (r, tid, nameMaps = null) => {
    const branchId = r.branch_id || DEFAULT_BRANCH_ID;
    const wingId = r.wing_id || DEFAULT_WING_ID;
    return {
      id: r.id,
      tenantId: r.tenant_id || tid,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : undefined,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : undefined,
      applicant: dec(r.tenant_id || tid, r.applicant),
      appliedFor: r.applied_for,
      section: r.section || 'A',
      rollNo: r.roll_no || '',
      fatherName: dec(r.tenant_id || tid, r.father_name),
      relation: r.relation || 'Father',
      fatherCnic: dec(r.tenant_id || tid, r.father_cnic),
      studentBForm: dec(r.tenant_id || tid, r.student_bform),
      dob: r.dob || '',
      gender: r.gender || 'Male',
      bloodGroup: r.blood_group || 'B+',
      phone: dec(r.tenant_id || tid, r.phone),
      email: dec(r.tenant_id || tid, r.email),
      fatherOccupation: r.father_occupation || '',
      address: dec(r.tenant_id || tid, r.address),
      previousSchool: r.previous_school || '',
      medicalNotes: r.medical_notes || 'None',
      emergencyContact: dec(r.tenant_id || tid, r.emergency_contact),
      admissionFee: Number(r.admission_fee ?? 25000),
      tuitionFee: Number(r.tuition_fee ?? 18000),
      discount: Number(r.discount ?? 0),
      initialPaymentStatus: r.initial_payment_status || 'Paid',
      score: r.score || 'Pending Assessment',
      status: r.status || 'Pending',
      source: r.source || 'School Office Direct',
      decisionRemarks: r.decision_remarks || '',
      date: r.date || ''
    };
  };

  router.get('/admissions', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const iso = resolveRowIsolation(req, tid);
    if (iso.isStrictSelfStudentOrParent || iso.isStrictTeacher) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: 'Only School Owner, Principal, or Accountant can view campus admission applications.'
      });
    }
    const nameMaps = getBranchWingNameMaps(tid);
    let list = [];
    if (sqliteDb) {
      try {
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_admissions WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params);
        list = rows.map((r) => mapAdmissionRow(r, tid, nameMaps));
      } catch {}
    }
    res.json({ ok: true, tenantId: tid, admissions: list });
  });

  router.post('/admissions', (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const a = req.body || {};
    const reqRole = resolveUserRole(req);
    const isAdminOrPrincipal = !reqRole || OWNER_ROLES.has(reqRole) || reqRole === 'principal';
    const initialStatus = isAdminOrPrincipal ? String(a.status || 'Pending') : 'Pending';
    const initialDecisionRemarks = isAdminOrPrincipal ? String(a.decisionRemarks || '') : '';
    const applicant = String(a.applicant || a.fullName || '').trim();
    const appliedFor = String(a.appliedFor || a.grade || '').trim();
    const fatherName = String(a.fatherName || a.guardianName || '').trim();
    const phone = String(a.phone || '').trim();
    if (!applicant || !appliedFor || !fatherName || !phone) {
      return res.status(400).json({ ok: false, message: 'Applicant name, class appliedFor, fatherName, and phone are required.' });
    }
    const id = a.id || ('ADM-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90));
    const date = String(a.date || new Date().toISOString().split('T')[0]);
    const admFee = Number(a.admissionFee ?? 25000);
    const tuiFee = Number(a.tuitionFee ?? 18000);
    const discount = Number(a.discount ?? 0);
    if (admFee < 0 || tuiFee < 0 || discount < 0) {
      return res.status(400).json({ ok: false, message: 'Fee values cannot be negative.' });
    }
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO local_school_admissions (
          id, tenant_id, branch_id, wing_id, applicant, applied_for, section, roll_no, father_name, relation, father_cnic, student_bform,
          dob, gender, blood_group, phone, email, father_occupation, address, previous_school, emergency_contact,
          medical_notes, admission_fee, tuition_fee, discount, initial_payment_status, score, status, source, decision_remarks, date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, tid, branchId, wingId, enc(tid, applicant), appliedFor, a.section || 'A', a.rollNo || '',
        enc(tid, fatherName), a.relation || 'Father', enc(tid, a.fatherCnic || ''), enc(tid, a.studentBForm || ''),
        a.dob || '', a.gender || 'Male', a.bloodGroup || 'B+', enc(tid, phone), enc(tid, a.email || ''),
        a.fatherOccupation || '', enc(tid, a.address || ''), a.previousSchool || '', enc(tid, a.emergencyContact || ''),
        a.medicalNotes || 'None', admFee, tuiFee, discount, a.initialPaymentStatus || 'Paid',
        a.score || 'Pending Assessment', initialStatus, a.source || 'School Office Direct',
        initialDecisionRemarks, date
      );
    }

    const saved = {
      id, tenantId: tid, branchId, branchName: nameMaps.branchName(branchId), wingId, wingName: nameMaps.wingName(wingId),
      applicant, appliedFor, section: a.section || 'A', rollNo: a.rollNo || '',
      fatherName, relation: a.relation || 'Father', fatherCnic: a.fatherCnic || '', studentBForm: a.studentBForm || '',
      dob: a.dob || '', gender: a.gender || 'Male', bloodGroup: a.bloodGroup || 'B+', phone, email: a.email || '',
      fatherOccupation: a.fatherOccupation || '', address: a.address || '', previousSchool: a.previousSchool || '',
      emergencyContact: a.emergencyContact || '', medicalNotes: a.medicalNotes || 'None',
      admissionFee: admFee, tuitionFee: tuiFee, discount, initialPaymentStatus: a.initialPaymentStatus || 'Paid',
      score: a.score || 'Pending Assessment', status: initialStatus,
      source: a.source || 'School Office Direct', decisionRemarks: initialDecisionRemarks, date
    };
    res.status(201).json({ ok: true, admission: saved });
  });

  router.put('/admissions/:id', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    const u = req.body || {};
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT * FROM local_school_admissions WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Admission application not found' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    sqliteDb.prepare(`
      UPDATE local_school_admissions SET
        branch_id = COALESCE(?, branch_id),
        wing_id = COALESCE(?, wing_id),
        applicant = COALESCE(?, applicant),
        applied_for = COALESCE(?, applied_for),
        section = COALESCE(?, section),
        father_name = COALESCE(?, father_name),
        phone = COALESCE(?, phone),
        status = COALESCE(?, status),
        score = COALESCE(?, score),
        decision_remarks = COALESCE(?, decision_remarks)
      WHERE id = ? AND tenant_id = ?
    `).run(
      normalizeScopeVal(u.branchId ?? u.branch_id) || null,
      normalizeScopeVal(u.wingId ?? u.wing_id) || null,
      u.applicant ? enc(tid, u.applicant) : null,
      u.appliedFor ?? null,
      u.section ?? null,
      u.fatherName ? enc(tid, u.fatherName) : null,
      u.phone ? enc(tid, u.phone) : null,
      u.status ?? null,
      u.score ?? null,
      u.decisionRemarks ?? null,
      id, tid
    );
    const updated = sqliteDb.prepare('SELECT * FROM local_school_admissions WHERE id = ? AND tenant_id = ?').get(id, tid);
    res.json({ ok: true, admission: mapAdmissionRow(updated, tid, getBranchWingNameMaps(tid)) });
  });

  router.post('/admissions/:id/approve', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT * FROM local_school_admissions WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Admission application not found' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const adm = mapAdmissionRow(row, tid, getBranchWingNameMaps(tid));
    sqliteDb.prepare('UPDATE local_school_admissions SET status = ?, decision_remarks = ? WHERE id = ? AND tenant_id = ?')
      .run('Approved', String(req.body?.remarks || 'Approved and Enrolled into Active Student Directory'), id, tid);

    const stdId = 'STD-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90);
    const rollNo = adm.rollNo || `SCH-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const feeAmount = Math.max(0, Number(adm.tuitionFee || 18000) - Number(adm.discount || 0));
    const admissionDate = new Date().toISOString().split('T')[0];

    sqliteDb.prepare(`
      INSERT INTO local_school_students (
        id, tenant_id, branch_id, wing_id, roll_no, full_name, grade, section, gender, dob, student_bform, blood_group,
        guardian_name, guardian_relation, guardian_cnic, guardian_occupation, guardian_email, phone,
        emergency_contact, address, previous_school, medical_conditions, fee_amount, due_bakaya,
        fee_status, attendance_rate, admission_date, status, is_synced, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      stdId, tid, adm.branchId, adm.wingId, rollNo, enc(tid, adm.applicant), adm.appliedFor, adm.section || 'A', adm.gender || 'Male',
      adm.dob || '', enc(tid, adm.studentBForm), adm.bloodGroup || 'B+', enc(tid, adm.fatherName),
      adm.relation || 'Father', enc(tid, adm.fatherCnic), adm.fatherOccupation || '', enc(tid, adm.email),
      enc(tid, adm.phone), enc(tid, adm.emergencyContact), enc(tid, adm.address), adm.previousSchool || '',
      adm.medicalNotes || 'None', feeAmount, adm.initialPaymentStatus === 'Paid' ? 0 : feeAmount,
      adm.initialPaymentStatus === 'Paid' ? 'PAID' : 'PENDING', '100%', admissionDate, 'ACTIVE', new Date().toISOString()
    );

    const enrolled = mapStudentRow(sqliteDb.prepare('SELECT * FROM local_school_students WHERE id = ?').get(stdId), tid, getBranchWingNameMaps(tid));
    res.json({ ok: true, message: `${adm.applicant} approved and enrolled cleanly.`, student: enrolled });
  });

  router.delete('/admissions/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_admissions WHERE id = ? AND tenant_id = ?').get(req.params.id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Admission application not found' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('DELETE FROM local_school_admissions WHERE id = ? AND tenant_id = ?').run(req.params.id, tid);
    res.json({ ok: true, id: req.params.id });
  });
}
