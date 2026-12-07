import crypto from 'node:crypto';
import {
  DEFAULT_BRANCH_ID,
  DEFAULT_WING_ID
} from '../models/school.seed.js';
import {
  runAtomicSqliteTx,
  safeStr,
  safeNum,
  safeInt,
  safeStringArray,
  safeJsonArray,
  isStaffInternalAudience,
  mapVisitorPassRow,
  mapMedicalRecordRow,
  mapDisciplinaryIncidentRow,
  mapAssetRow,
  mapStockLogRow,
  mapExpenseRow,
  mapEventRow,
  mapCampusFeedRow,
  mapInspectionRow,
  mapSyllabusRow
} from '../services/workspace-normalizer.js';

function parsePagination(query = {}) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1);
  const rawLimit = Number.parseInt(String(query.limit || '100'), 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, rawLimit) : 100;
  const offset = (page - 1) * limit;
  const search = safeStr(query.search || query.q || '', 120);
  return { page, limit, offset, search };
}

function makeRecordId(prefix, rawId) {
  const clean = safeStr(rawId, 120);
  if (clean) return clean;
  return `${prefix}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

export function registerWorkspaceNormalizedOpsRoutes(router, ctx) {
  const {
    sqliteDb,
    resolveTenantId,
    OWNER_ROLES,
    resolveUserRole,
    requireOwnerRole,
    resolveBranchWingScope,
    sendScopeError,
    assertRecordScopeAllowed,
    buildScopeSql,
    resolveRowIsolation,
    recordAudit
  } = ctx;

  const requireDb = (res) => {
    if (!sqliteDb) {
      res.status(503).json({ ok: false, error: 'DATABASE_UNAVAILABLE', message: 'SQLite database is not initialized.' });
      return false;
    }
    return true;
  };

  const allowRoles = (allowedSet) => (req, res, next) => {
    const role = resolveUserRole(req);
    const isOwner = !role || OWNER_ROLES.has(role);
    if (isOwner || allowedSet.has(role)) return next();
    return res.status(403).json({
      ok: false,
      error: 'ROLE_FORBIDDEN',
      message: `Role '${role}' is not authorized for this operation.`
    });
  };

  const adminRoles = new Set(['principal']);
  const libraryWriteRoles = new Set(['principal', 'teacher']);
  const staffReadRoles = new Set(['principal', 'accountant', 'teacher']);
  const financeRoles = new Set(['principal', 'accountant']);

  const sendScopeCheckIfDenied = (res, scope, row) => {
    const err = assertRecordScopeAllowed(scope, row);
    if (err) {
      res.status(err.status || 403).json({ ok: false, error: err.error || 'SCOPE_FORBIDDEN', message: err.message });
      return true;
    }
    return false;
  };

  const applyFamilyStudentFilter = (req, tid, where, params) => {
    const role = resolveUserRole(req);
    if (role !== 'student' && role !== 'parent') return true;
    const rowIso = resolveRowIsolation ? resolveRowIsolation(req, tid) : null;
    if (!rowIso?.isRealNonOwner) return true;
    if (role === 'student') {
      const linked = String(rowIso.linkedEntityId || '').trim();
      if (!linked) return false;
      where.push('student_id = ?');
      params.push(linked);
      return true;
    }
    const rawAllowed = rowIso.allowedStudentIds ?? rowIso.linkedStudentIds ?? req?.user?.linkedStudentIds ?? [];
    const allowedIds = Array.from(rawAllowed).map((s) => String(s).trim()).filter(Boolean);
    if (allowedIds.length === 0) return false;
    where.push(`student_id IN (${allowedIds.map(() => '?').join(',')})`);
    params.push(...allowedIds);
    return true;
  };

  // -------------------------------------------------------------------------
  // 8. VISITOR GATE PASSES (/api/school/visitor-passes)
  // -------------------------------------------------------------------------
  router.get('/visitor-passes', allowRoles(staffReadRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const status = safeStr(req.query.status, 32);
    if (status) {
      where.push('status = ?');
      params.push(status);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(visitor_name) LIKE ? OR LOWER(cnic_or_phone) LIKE ? OR LOWER(gate_pass_no) LIKE ? OR LOWER(person_to_meet) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_visitor_passes WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_visitor_passes WHERE ${whereSql} ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapVisitorPassRow);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, visitorGatePasses: mapped });
  });

  router.post('/visitor-passes', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const visitorName = safeStr(b.visitorName, 200);
    if (!visitorName) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'visitorName is required.' });
    const id = makeRecordId('VIS', b.id);
    const status = ['In-School', 'Checked-Out', 'Flagged'].includes(b.status) ? b.status : 'In-School';
    const now = new Date().toISOString();
    sqliteDb
      .prepare(`
        INSERT INTO local_school_visitor_passes (
          id, tenant_id, branch_id, wing_id, visitor_name, cnic_or_phone, purpose,
          person_to_meet, gate_pass_no, check_in_time, check_out_time, status,
          vehicle_no, badge_no, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          visitor_name = excluded.visitor_name, cnic_or_phone = excluded.cnic_or_phone,
          purpose = excluded.purpose, person_to_meet = excluded.person_to_meet,
          gate_pass_no = excluded.gate_pass_no, check_in_time = excluded.check_in_time,
          check_out_time = excluded.check_out_time, status = excluded.status,
          vehicle_no = excluded.vehicle_no, badge_no = excluded.badge_no,
          version = local_school_visitor_passes.version + 1, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        visitorName,
        safeStr(b.cnicOrPhone, 120),
        safeStr(b.purpose, 250),
        safeStr(b.personToMeet, 200),
        safeStr(b.gatePassNo, 120, id),
        safeStr(b.checkInTime, 64, now),
        safeStr(b.checkOutTime, 64),
        status,
        safeStr(b.vehicleNo, 64),
        safeStr(b.badgeNo, 64),
        now
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_visitor_passes WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapVisitorPassRow(saved), visitorPass: mapVisitorPassRow(saved) });
  });

  router.put('/visitor-passes/:id', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_visitor_passes WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Visitor pass not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    const status = b.status !== undefined
      ? (['In-School', 'Checked-Out', 'Flagged'].includes(b.status) ? b.status : existing.status)
      : existing.status;
    sqliteDb
      .prepare(`
        UPDATE local_school_visitor_passes SET
          visitor_name = ?, cnic_or_phone = ?, purpose = ?, person_to_meet = ?,
          gate_pass_no = ?, check_in_time = ?, check_out_time = ?, status = ?,
          vehicle_no = ?, badge_no = ?, version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.visitorName !== undefined ? safeStr(b.visitorName, 200) : existing.visitor_name,
        b.cnicOrPhone !== undefined ? safeStr(b.cnicOrPhone, 120) : existing.cnic_or_phone,
        b.purpose !== undefined ? safeStr(b.purpose, 250) : existing.purpose,
        b.personToMeet !== undefined ? safeStr(b.personToMeet, 200) : existing.person_to_meet,
        b.gatePassNo !== undefined ? safeStr(b.gatePassNo, 120) : existing.gate_pass_no,
        b.checkInTime !== undefined ? safeStr(b.checkInTime, 64) : existing.check_in_time,
        b.checkOutTime !== undefined ? safeStr(b.checkOutTime, 64) : existing.check_out_time,
        status,
        b.vehicleNo !== undefined ? safeStr(b.vehicleNo, 64) : existing.vehicle_no,
        b.badgeNo !== undefined ? safeStr(b.badgeNo, 64) : existing.badge_no,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_visitor_passes WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapVisitorPassRow(saved), visitorPass: mapVisitorPassRow(saved) });
  });

  router.delete('/visitor-passes/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_visitor_passes WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Visitor pass not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_visitor_passes WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 9. STUDENT MEDICAL RECORDS (/api/school/medical-records)
  // -------------------------------------------------------------------------
  router.get('/medical-records', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    if (!applyFamilyStudentFilter(req, tid, where, params)) {
      return res.json({ ok: true, tenantId: tid, total: 0, page, limit, items: [], studentMedicalRecords: [] });
    }
    const studentId = safeStr(req.query.studentId, 120);
    if (studentId) {
      where.push('student_id = ?');
      params.push(studentId);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(student_name) LIKE ? OR LOWER(roll_no) LIKE ? OR LOWER(allergies) LIKE ? OR LOWER(blood_group) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_medical_records WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_medical_records WHERE ${whereSql} ORDER BY student_name ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapMedicalRecordRow);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, studentMedicalRecords: mapped });
  });

  router.post('/medical-records', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const studentName = safeStr(b.studentName, 200);
    if (!studentName) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'studentName is required.' });
    const id = makeRecordId('MED', b.id);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_medical_records (
          id, tenant_id, branch_id, wing_id, student_id, student_name, roll_no, grade,
          blood_group, vaccination_status, allergies, chronic_conditions,
          emergency_contact, doctor_name, last_checkup_date, medical_alert, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          student_id = excluded.student_id, student_name = excluded.student_name,
          roll_no = excluded.roll_no, grade = excluded.grade, blood_group = excluded.blood_group,
          vaccination_status = excluded.vaccination_status, allergies = excluded.allergies,
          chronic_conditions = excluded.chronic_conditions, emergency_contact = excluded.emergency_contact,
          doctor_name = excluded.doctor_name, last_checkup_date = excluded.last_checkup_date,
          medical_alert = excluded.medical_alert, version = local_school_medical_records.version + 1,
          updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        safeStr(b.studentId, 120),
        studentName,
        safeStr(b.rollNo, 64),
        safeStr(b.grade, 120),
        safeStr(b.bloodGroup, 16, 'B+'),
        safeStr(b.vaccinationStatus, 64, 'Up to Date'),
        safeStr(b.allergies, 500, 'None'),
        safeStr(b.chronicConditions, 500, 'None'),
        safeStr(b.emergencyContact, 120),
        safeStr(b.doctorName, 200),
        safeStr(b.lastCheckupDate, 64),
        b.medicalAlert ? 1 : 0,
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_medical_records WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapMedicalRecordRow(saved), medicalRecord: mapMedicalRecordRow(saved) });
  });

  router.put('/medical-records/:id', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_medical_records WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Medical record not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    sqliteDb
      .prepare(`
        UPDATE local_school_medical_records SET
          student_id = ?, student_name = ?, roll_no = ?, grade = ?, blood_group = ?,
          vaccination_status = ?, allergies = ?, chronic_conditions = ?, emergency_contact = ?,
          doctor_name = ?, last_checkup_date = ?, medical_alert = ?, version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.studentId !== undefined ? safeStr(b.studentId, 120) : existing.student_id,
        b.studentName !== undefined ? safeStr(b.studentName, 200) : existing.student_name,
        b.rollNo !== undefined ? safeStr(b.rollNo, 64) : existing.roll_no,
        b.grade !== undefined ? safeStr(b.grade, 120) : existing.grade,
        b.bloodGroup !== undefined ? safeStr(b.bloodGroup, 16) : existing.blood_group,
        b.vaccinationStatus !== undefined ? safeStr(b.vaccinationStatus, 64) : existing.vaccination_status,
        b.allergies !== undefined ? safeStr(b.allergies, 500) : existing.allergies,
        b.chronicConditions !== undefined ? safeStr(b.chronicConditions, 500) : existing.chronic_conditions,
        b.emergencyContact !== undefined ? safeStr(b.emergencyContact, 120) : existing.emergency_contact,
        b.doctorName !== undefined ? safeStr(b.doctorName, 200) : existing.doctor_name,
        b.lastCheckupDate !== undefined ? safeStr(b.lastCheckupDate, 64) : existing.last_checkup_date,
        b.medicalAlert !== undefined ? (b.medicalAlert ? 1 : 0) : existing.medical_alert,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_medical_records WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapMedicalRecordRow(saved), medicalRecord: mapMedicalRecordRow(saved) });
  });

  router.delete('/medical-records/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_medical_records WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Medical record not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_medical_records WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 10. DISCIPLINARY INCIDENTS (/api/school/disciplinary-incidents)
  // -------------------------------------------------------------------------
  router.get('/disciplinary-incidents', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    if (!applyFamilyStudentFilter(req, tid, where, params)) {
      return res.json({ ok: true, tenantId: tid, total: 0, page, limit, items: [], disciplinaryIncidents: [] });
    }
    const status = safeStr(req.query.status, 32);
    if (status) {
      where.push('status = ?');
      params.push(status);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(student_name) LIKE ? OR LOWER(roll_no) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_disciplinary_incidents WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_disciplinary_incidents WHERE ${whereSql} ORDER BY incident_date DESC, created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapDisciplinaryIncidentRow);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, disciplinaryIncidents: mapped });
  });

  router.post('/disciplinary-incidents', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const studentName = safeStr(b.studentName, 200);
    if (!studentName) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'studentName is required.' });
    const id = makeRecordId('DISC', b.id);
    const severity = ['Low', 'Medium', 'High', 'Severe'].includes(b.severity) ? b.severity : 'Low';
    const status = ['Open', 'Resolved', 'Under Review'].includes(b.status) ? b.status : 'Open';
    sqliteDb
      .prepare(`
        INSERT INTO local_school_disciplinary_incidents (
          id, tenant_id, branch_id, wing_id, student_id, student_name, roll_no, grade,
          incident_date, category, description, severity, action_taken, fine_amount,
          parent_notified, status, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          student_id = excluded.student_id, student_name = excluded.student_name,
          roll_no = excluded.roll_no, grade = excluded.grade, incident_date = excluded.incident_date,
          category = excluded.category, description = excluded.description, severity = excluded.severity,
          action_taken = excluded.action_taken, fine_amount = excluded.fine_amount,
          parent_notified = excluded.parent_notified, status = excluded.status,
          version = local_school_disciplinary_incidents.version + 1, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        safeStr(b.studentId, 120),
        studentName,
        safeStr(b.rollNo, 64),
        safeStr(b.grade, 120),
        safeStr(b.date ?? b.incidentDate, 64, new Date().toISOString().slice(0, 10)),
        safeStr(b.category, 120, 'Discipline'),
        safeStr(b.description, 1000),
        severity,
        safeStr(b.actionTaken, 500),
        safeNum(b.fineAmount, 0, 0),
        b.parentNotified ? 1 : 0,
        status,
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_disciplinary_incidents WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapDisciplinaryIncidentRow(saved), incident: mapDisciplinaryIncidentRow(saved) });
  });

  router.put('/disciplinary-incidents/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_disciplinary_incidents WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Disciplinary incident not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    const severity = b.severity !== undefined && ['Low', 'Medium', 'High', 'Severe'].includes(b.severity) ? b.severity : existing.severity;
    const status = b.status !== undefined && ['Open', 'Resolved', 'Under Review'].includes(b.status) ? b.status : existing.status;
    sqliteDb
      .prepare(`
        UPDATE local_school_disciplinary_incidents SET
          student_id = ?, student_name = ?, roll_no = ?, grade = ?, incident_date = ?,
          category = ?, description = ?, severity = ?, action_taken = ?, fine_amount = ?,
          parent_notified = ?, status = ?, version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.studentId !== undefined ? safeStr(b.studentId, 120) : existing.student_id,
        b.studentName !== undefined ? safeStr(b.studentName, 200) : existing.student_name,
        b.rollNo !== undefined ? safeStr(b.rollNo, 64) : existing.roll_no,
        b.grade !== undefined ? safeStr(b.grade, 120) : existing.grade,
        (b.date ?? b.incidentDate) !== undefined ? safeStr(b.date ?? b.incidentDate, 64) : existing.incident_date,
        b.category !== undefined ? safeStr(b.category, 120) : existing.category,
        b.description !== undefined ? safeStr(b.description, 1000) : existing.description,
        severity,
        b.actionTaken !== undefined ? safeStr(b.actionTaken, 500) : existing.action_taken,
        b.fineAmount !== undefined ? safeNum(b.fineAmount, existing.fine_amount, 0) : existing.fine_amount,
        b.parentNotified !== undefined ? (b.parentNotified ? 1 : 0) : existing.parent_notified,
        status,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_disciplinary_incidents WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapDisciplinaryIncidentRow(saved), incident: mapDisciplinaryIncidentRow(saved) });
  });

  router.delete('/disciplinary-incidents/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_disciplinary_incidents WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Disciplinary incident not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_disciplinary_incidents WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 11. SCHOOL ASSETS (/api/school/assets)
  // -------------------------------------------------------------------------
  router.get('/assets', allowRoles(staffReadRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const category = safeStr(req.query.category, 120);
    if (category) {
      where.push('category = ?');
      params.push(category);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(name) LIKE ? OR LOWER(asset_code) LIKE ? OR LOWER(location) LIKE ? OR LOWER(custodian) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_assets WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_assets WHERE ${whereSql} ORDER BY name ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapAssetRow);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, schoolAssets: mapped });
  });

  router.post('/assets', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const name = safeStr(b.name, 250);
    if (!name) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'name is required.' });
    const id = makeRecordId('AST', b.id);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_assets (
          id, tenant_id, branch_id, wing_id, asset_code, name, category, location,
          quantity, unit_value, condition_status, custodian, last_serviced, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          asset_code = excluded.asset_code, name = excluded.name, category = excluded.category,
          location = excluded.location, quantity = excluded.quantity, unit_value = excluded.unit_value,
          condition_status = excluded.condition_status, custodian = excluded.custodian,
          last_serviced = excluded.last_serviced, version = local_school_assets.version + 1,
          updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        safeStr(b.assetCode, 120),
        name,
        safeStr(b.category, 120, 'Other'),
        safeStr(b.location, 250),
        safeInt(b.quantity, 1, 0),
        safeNum(b.unitValue, 0, 0),
        safeStr(b.condition ?? b.conditionStatus, 64, 'Good'),
        safeStr(b.custodian, 200),
        safeStr(b.lastServiced, 64),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_assets WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapAssetRow(saved), asset: mapAssetRow(saved) });
  });

  router.put('/assets/:id', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_assets WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Asset not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    sqliteDb
      .prepare(`
        UPDATE local_school_assets SET
          asset_code = ?, name = ?, category = ?, location = ?, quantity = ?,
          unit_value = ?, condition_status = ?, custodian = ?, last_serviced = ?,
          version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.assetCode !== undefined ? safeStr(b.assetCode, 120) : existing.asset_code,
        b.name !== undefined ? safeStr(b.name, 250) : existing.name,
        b.category !== undefined ? safeStr(b.category, 120) : existing.category,
        b.location !== undefined ? safeStr(b.location, 250) : existing.location,
        b.quantity !== undefined ? safeInt(b.quantity, existing.quantity, 0) : existing.quantity,
        b.unitValue !== undefined ? safeNum(b.unitValue, existing.unit_value, 0) : existing.unit_value,
        (b.condition ?? b.conditionStatus) !== undefined ? safeStr(b.condition ?? b.conditionStatus, 64) : existing.condition_status,
        b.custodian !== undefined ? safeStr(b.custodian, 200) : existing.custodian,
        b.lastServiced !== undefined ? safeStr(b.lastServiced, 64) : existing.last_serviced,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_assets WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapAssetRow(saved), asset: mapAssetRow(saved) });
  });

  router.delete('/assets/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_assets WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Asset not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_assets WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 12. STOCK IN/OUT LOGS (/api/school/stock-logs)
  // -------------------------------------------------------------------------
  router.get('/stock-logs', allowRoles(staffReadRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const direction = safeStr(req.query.direction, 16).toUpperCase();
    if (direction === 'IN' || direction === 'OUT') {
      where.push('direction = ?');
      params.push(direction);
    }
    const assetId = safeStr(req.query.assetId, 120);
    if (assetId) {
      where.push('asset_id = ?');
      params.push(assetId);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(asset_name) LIKE ? OR LOWER(asset_code) LIKE ? OR LOWER(ref_no) LIKE ? OR LOWER(handled_by) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_stock_logs WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_stock_logs WHERE ${whereSql} ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapStockLogRow);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, stockInOutLogs: mapped });
  });

  router.post('/stock-logs', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const assetName = safeStr(b.assetName, 250);
    const assetId = safeStr(b.assetId, 120);
    if (!assetName && !assetId) {
      return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'assetName or assetId is required.' });
    }
    const direction = String(b.direction || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
    const qtyChange = safeInt(b.qtyChange, 1, 1);
    const id = makeRecordId('STKLOG', b.id);
    const now = new Date().toISOString();

    const result = runAtomicSqliteTx(sqliteDb, () => {
      const assetRow = assetId
        ? sqliteDb.prepare('SELECT * FROM local_school_assets WHERE tenant_id = ? AND id = ?').get(tid, assetId)
        : null;
      const shouldAdjustAsset = Boolean(assetRow) && (b.adjustAsset === true || (b.previousQty === undefined && b.newQty === undefined));
      let previousQty = safeInt(b.previousQty, assetRow ? assetRow.quantity : 0, 0);
      let newQty = safeInt(b.newQty, direction === 'IN' ? previousQty + qtyChange : Math.max(0, previousQty - qtyChange), 0);

      if (shouldAdjustAsset && assetRow) {
        previousQty = Number(assetRow.quantity || 0);
        if (direction === 'OUT' && previousQty < qtyChange) {
          return { error: 409, code: 'INSUFFICIENT_STOCK', message: 'Insufficient asset stock quantity available for dispatch.' };
        }
        newQty = direction === 'IN' ? previousQty + qtyChange : previousQty - qtyChange;
        sqliteDb
          .prepare('UPDATE local_school_assets SET quantity = ?, version = version + 1, updated_at = ? WHERE tenant_id = ? AND id = ?')
          .run(newQty, now, tid, assetRow.id);
      }

      const unitVal = safeNum(b.unitValue, assetRow ? Number(assetRow.unit_value || 0) : 0, 0);
      const totalVal = b.totalValue !== undefined ? safeNum(b.totalValue, qtyChange * unitVal, 0) : qtyChange * unitVal;

      sqliteDb
        .prepare(`
          INSERT INTO local_school_stock_logs (
            id, tenant_id, branch_id, wing_id, ref_no, asset_id, asset_code, asset_name,
            category, location, direction, qty_change, previous_qty, new_qty, unit_value,
            total_value, handled_by, source, notes, logged_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, id) DO UPDATE SET
            ref_no = excluded.ref_no, asset_id = excluded.asset_id, asset_code = excluded.asset_code,
            asset_name = excluded.asset_name, category = excluded.category, location = excluded.location,
            direction = excluded.direction, qty_change = excluded.qty_change,
            previous_qty = excluded.previous_qty, new_qty = excluded.new_qty,
            unit_value = excluded.unit_value, total_value = excluded.total_value,
            handled_by = excluded.handled_by, source = excluded.source, notes = excluded.notes,
            logged_at = excluded.logged_at, version = local_school_stock_logs.version + 1,
            updated_at = excluded.updated_at
        `)
        .run(
          id, tid,
          safeStr(b.branchId, 120, assetRow?.branch_id || scope.writeBranchId || DEFAULT_BRANCH_ID),
          safeStr(b.wingId, 120, assetRow?.wing_id || scope.writeWingId || DEFAULT_WING_ID),
          safeStr(b.refNo, 120, id),
          assetId || assetRow?.id || '',
          safeStr(b.assetCode, 120, assetRow?.asset_code || ''),
          assetName || assetRow?.name || '',
          safeStr(b.category, 120, assetRow?.category || ''),
          safeStr(b.location, 250, assetRow?.location || ''),
          direction,
          qtyChange,
          previousQty,
          newQty,
          unitVal,
          totalVal,
          safeStr(b.handledBy, 200),
          safeStr(b.source, 32, 'manual'),
          safeStr(b.notes, 1000),
          safeStr(b.timestamp ?? b.loggedAt, 64, now),
          now
        );
      return { saved: sqliteDb.prepare('SELECT * FROM local_school_stock_logs WHERE tenant_id = ? AND id = ?').get(tid, id) };
    });

    if (result?.error) {
      return res.status(result.error).json({ ok: false, error: result.code, message: result.message });
    }
    res.status(201).json({ ok: true, item: mapStockLogRow(result.saved), stockLog: mapStockLogRow(result.saved) });
  });

  router.delete('/stock-logs/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_stock_logs WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Stock log not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_stock_logs WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 13. SCHOOL EXPENSES (/api/school/expenses)
  // -------------------------------------------------------------------------
  router.get('/expenses', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const category = safeStr(req.query.category, 120);
    if (category) {
      where.push('category = ?');
      params.push(category);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(title) LIKE ? OR LOWER(vendor) LIKE ? OR LOWER(receipt_no) LIKE ? OR LOWER(category) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_expenses WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_expenses WHERE ${whereSql} ORDER BY expense_date DESC, created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapExpenseRow);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, schoolExpenses: mapped });
  });

  router.post('/expenses', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const title = safeStr(b.title, 250);
    if (!title) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'title is required.' });
    const id = makeRecordId('EXP', b.id);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_expenses (
          id, tenant_id, branch_id, wing_id, title, category, amount, vendor,
          expense_date, payment_mode, receipt_no, description, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          title = excluded.title, category = excluded.category, amount = excluded.amount,
          vendor = excluded.vendor, expense_date = excluded.expense_date,
          payment_mode = excluded.payment_mode, receipt_no = excluded.receipt_no,
          description = excluded.description, version = local_school_expenses.version + 1,
          updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        title,
        safeStr(b.category, 120, 'Operations'),
        safeNum(b.amount, 0, 0),
        safeStr(b.vendor, 250),
        safeStr(b.date ?? b.expenseDate, 64, new Date().toISOString().slice(0, 10)),
        safeStr(b.paymentMode, 64, 'Cash'),
        safeStr(b.receiptNo, 120),
        safeStr(b.description, 1000),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_expenses WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapExpenseRow(saved), expense: mapExpenseRow(saved) });
  });

  router.put('/expenses/:id', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_expenses WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Expense record not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    sqliteDb
      .prepare(`
        UPDATE local_school_expenses SET
          title = ?, category = ?, amount = ?, vendor = ?, expense_date = ?,
          payment_mode = ?, receipt_no = ?, description = ?, version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.title !== undefined ? safeStr(b.title, 250) : existing.title,
        b.category !== undefined ? safeStr(b.category, 120) : existing.category,
        b.amount !== undefined ? safeNum(b.amount, existing.amount, 0) : existing.amount,
        b.vendor !== undefined ? safeStr(b.vendor, 250) : existing.vendor,
        (b.date ?? b.expenseDate) !== undefined ? safeStr(b.date ?? b.expenseDate, 64) : existing.expense_date,
        b.paymentMode !== undefined ? safeStr(b.paymentMode, 64) : existing.payment_mode,
        b.receiptNo !== undefined ? safeStr(b.receiptNo, 120) : existing.receipt_no,
        b.description !== undefined ? safeStr(b.description, 1000) : existing.description,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_expenses WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapExpenseRow(saved), expense: mapExpenseRow(saved) });
  });

  router.delete('/expenses/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_expenses WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Expense record not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_expenses WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    recordAudit(tid, {
      operatorRole: resolveUserRole(req) || 'owner',
      actionType: 'EXPENSE_DELETED',
      category: 'Finance',
      entityId: req.params.id,
      entityDescription: `Deleted school expense ${existing.title}`,
      details: JSON.stringify({ amount: existing.amount, receiptNo: existing.receipt_no }),
      severity: 'warning'
    });
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 14. SCHOOL EVENTS (/api/school/events)
  // -------------------------------------------------------------------------
  router.get('/events', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);
    const role = resolveUserRole(req);
    const isFamily = role === 'student' || role === 'parent';

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    if (isFamily) {
      where.push("(is_published_to_portals = 1 OR status IN ('Published', 'In Progress', 'Completed'))");
    }
    const status = safeStr(req.query.status, 64);
    if (status) {
      where.push('status = ?');
      params.push(status);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(title) LIKE ? OR LOWER(category) LIKE ? OR LOWER(venue) LIKE ?)');
      params.push(like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_events WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_events WHERE ${whereSql} ORDER BY event_date DESC, created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapEventRow).map((e) => (isFamily
      ? { ...e, allocatedBudget: 0, sponsorCollections: 0, ticketCollections: 0, totalExpenses: 0, netSurplusOrDeficit: 0, expenseItems: [] }
      : e));
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, schoolEventsList: mapped });
  });

  router.post('/events', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const title = safeStr(b.title, 250);
    if (!title) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'title is required.' });
    const id = makeRecordId('EVT', b.id);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_events (
          id, tenant_id, branch_id, wing_id, title, description, category, event_date, event_time,
          venue, chief_guest, organizer_name, status, allocated_budget, sponsor_collections,
          ticket_collections, total_expenses, net_surplus_or_deficit, coordinator_teacher,
          assigned_teachers_json, sub_tasks_json, expense_items_json, is_published_to_portals,
          published_at, attending_students_count, attending_parents_count, dress_code,
          student_rsvpd, parent_rsvpd, read_receipts_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          title = excluded.title, description = excluded.description, category = excluded.category,
          event_date = excluded.event_date, event_time = excluded.event_time, venue = excluded.venue,
          chief_guest = excluded.chief_guest, organizer_name = excluded.organizer_name,
          status = excluded.status, allocated_budget = excluded.allocated_budget,
          sponsor_collections = excluded.sponsor_collections, ticket_collections = excluded.ticket_collections,
          total_expenses = excluded.total_expenses, net_surplus_or_deficit = excluded.net_surplus_or_deficit,
          coordinator_teacher = excluded.coordinator_teacher, assigned_teachers_json = excluded.assigned_teachers_json,
          sub_tasks_json = excluded.sub_tasks_json, expense_items_json = excluded.expense_items_json,
          is_published_to_portals = excluded.is_published_to_portals, published_at = excluded.published_at,
          attending_students_count = excluded.attending_students_count, attending_parents_count = excluded.attending_parents_count,
          dress_code = excluded.dress_code, student_rsvpd = excluded.student_rsvpd,
          parent_rsvpd = excluded.parent_rsvpd, read_receipts_json = excluded.read_receipts_json,
          version = local_school_events.version + 1, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        title,
        safeStr(b.description, 2000),
        safeStr(b.category, 120, 'Academic'),
        safeStr(b.eventDate, 64),
        safeStr(b.eventTime, 64),
        safeStr(b.venue, 250),
        safeStr(b.chiefGuest, 250),
        safeStr(b.organizerName, 250),
        safeStr(b.status, 64, 'Planning'),
        safeNum(b.allocatedBudget, 0, 0),
        safeNum(b.sponsorCollections, 0, 0),
        safeNum(b.ticketCollections, 0, 0),
        safeNum(b.totalExpenses, 0, 0),
        safeNum(b.netSurplusOrDeficit, 0),
        safeStr(b.coordinatorTeacher, 250),
        JSON.stringify(safeStringArray(b.assignedTeachers)),
        JSON.stringify(Array.isArray(b.subTasks) ? b.subTasks : safeJsonArray(b.subTasks)),
        JSON.stringify(Array.isArray(b.expenseItems) ? b.expenseItems : safeJsonArray(b.expenseItems)),
        b.isPublishedToPortals ? 1 : 0,
        safeStr(b.publishedAt, 64),
        safeInt(b.attendingStudentsCount, 0, 0),
        safeInt(b.attendingParentsCount, 0, 0),
        safeStr(b.dressCode, 250),
        b.studentRsvpd ? 1 : 0,
        b.parentRsvpd ? 1 : 0,
        JSON.stringify(Array.isArray(b.readReceipts) ? b.readReceipts : safeJsonArray(b.readReceipts)),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_events WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapEventRow(saved), event: mapEventRow(saved) });
  });

  router.put('/events/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_events WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Event not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    sqliteDb
      .prepare(`
        UPDATE local_school_events SET
          title = ?, description = ?, category = ?, event_date = ?, event_time = ?,
          venue = ?, chief_guest = ?, organizer_name = ?, status = ?, allocated_budget = ?,
          sponsor_collections = ?, ticket_collections = ?, total_expenses = ?,
          net_surplus_or_deficit = ?, coordinator_teacher = ?, assigned_teachers_json = ?,
          sub_tasks_json = ?, expense_items_json = ?, is_published_to_portals = ?,
          published_at = ?, attending_students_count = ?, attending_parents_count = ?,
          dress_code = ?, student_rsvpd = ?, parent_rsvpd = ?, read_receipts_json = ?,
          version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.title !== undefined ? safeStr(b.title, 250) : existing.title,
        b.description !== undefined ? safeStr(b.description, 2000) : existing.description,
        b.category !== undefined ? safeStr(b.category, 120) : existing.category,
        b.eventDate !== undefined ? safeStr(b.eventDate, 64) : existing.event_date,
        b.eventTime !== undefined ? safeStr(b.eventTime, 64) : existing.event_time,
        b.venue !== undefined ? safeStr(b.venue, 250) : existing.venue,
        b.chiefGuest !== undefined ? safeStr(b.chiefGuest, 250) : existing.chief_guest,
        b.organizerName !== undefined ? safeStr(b.organizerName, 250) : existing.organizer_name,
        b.status !== undefined ? safeStr(b.status, 64) : existing.status,
        b.allocatedBudget !== undefined ? safeNum(b.allocatedBudget, existing.allocated_budget, 0) : existing.allocated_budget,
        b.sponsorCollections !== undefined ? safeNum(b.sponsorCollections, existing.sponsor_collections, 0) : existing.sponsor_collections,
        b.ticketCollections !== undefined ? safeNum(b.ticketCollections, existing.ticket_collections, 0) : existing.ticket_collections,
        b.totalExpenses !== undefined ? safeNum(b.totalExpenses, existing.total_expenses, 0) : existing.total_expenses,
        b.netSurplusOrDeficit !== undefined ? safeNum(b.netSurplusOrDeficit, existing.net_surplus_or_deficit) : existing.net_surplus_or_deficit,
        b.coordinatorTeacher !== undefined ? safeStr(b.coordinatorTeacher, 250) : existing.coordinator_teacher,
        b.assignedTeachers !== undefined ? JSON.stringify(safeStringArray(b.assignedTeachers)) : existing.assigned_teachers_json,
        b.subTasks !== undefined ? JSON.stringify(Array.isArray(b.subTasks) ? b.subTasks : safeJsonArray(b.subTasks)) : existing.sub_tasks_json,
        b.expenseItems !== undefined ? JSON.stringify(Array.isArray(b.expenseItems) ? b.expenseItems : safeJsonArray(b.expenseItems)) : existing.expense_items_json,
        b.isPublishedToPortals !== undefined ? (b.isPublishedToPortals ? 1 : 0) : existing.is_published_to_portals,
        b.publishedAt !== undefined ? safeStr(b.publishedAt, 64) : existing.published_at,
        b.attendingStudentsCount !== undefined ? safeInt(b.attendingStudentsCount, existing.attending_students_count, 0) : existing.attending_students_count,
        b.attendingParentsCount !== undefined ? safeInt(b.attendingParentsCount, existing.attending_parents_count, 0) : existing.attending_parents_count,
        b.dressCode !== undefined ? safeStr(b.dressCode, 250) : existing.dress_code,
        b.studentRsvpd !== undefined ? (b.studentRsvpd ? 1 : 0) : existing.student_rsvpd,
        b.parentRsvpd !== undefined ? (b.parentRsvpd ? 1 : 0) : existing.parent_rsvpd,
        b.readReceipts !== undefined ? JSON.stringify(Array.isArray(b.readReceipts) ? b.readReceipts : safeJsonArray(b.readReceipts)) : existing.read_receipts_json,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_events WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapEventRow(saved), event: mapEventRow(saved) });
  });

  router.delete('/events/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_events WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Event not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_events WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 15. CAMPUS FEED / NOTICES (/api/school/campus-feed)
  // -------------------------------------------------------------------------
  router.get('/campus-feed', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);
    const role = resolveUserRole(req);
    const isFamily = role === 'student' || role === 'parent';

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(title) LIKE ? OR LOWER(content) LIKE ? OR LOWER(author_name) LIKE ? OR LOWER(dispatch_ref_no) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_campus_feed WHERE ${whereSql} ORDER BY is_pinned DESC, created_at DESC, id ASC`)
      .all(...params);
    let mapped = rows.map(mapCampusFeedRow);
    if (isFamily) {
      mapped = mapped.filter((p) => !isStaffInternalAudience(p.targetAudience));
    }
    const total = mapped.length;
    const paged = mapped.slice(offset, offset + limit);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: paged, campusFeedPosts: paged });
  });

  router.post('/campus-feed', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const title = safeStr(b.title, 250);
    if (!title) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'title is required.' });
    const id = makeRecordId('FEED', b.id);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_campus_feed (
          id, tenant_id, branch_id, wing_id, author_name, author_role, author_designation,
          author_department, author_staff_id, dispatch_ref_no, title, content, category,
          purpose_category, target_class, target_audience, urgency, posted_at,
          total_expected_recipients, read_receipts_json, likes_count, is_liked,
          comments_count, is_pinned, attached_file_url, acknowledged_by_student,
          acknowledged_by_parent, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          author_name = excluded.author_name, author_role = excluded.author_role,
          author_designation = excluded.author_designation, author_department = excluded.author_department,
          author_staff_id = excluded.author_staff_id, dispatch_ref_no = excluded.dispatch_ref_no,
          title = excluded.title, content = excluded.content, category = excluded.category,
          purpose_category = excluded.purpose_category, target_class = excluded.target_class,
          target_audience = excluded.target_audience, urgency = excluded.urgency,
          posted_at = excluded.posted_at, total_expected_recipients = excluded.total_expected_recipients,
          read_receipts_json = excluded.read_receipts_json, likes_count = excluded.likes_count,
          is_liked = excluded.is_liked, comments_count = excluded.comments_count,
          is_pinned = excluded.is_pinned, attached_file_url = excluded.attached_file_url,
          acknowledged_by_student = excluded.acknowledged_by_student,
          acknowledged_by_parent = excluded.acknowledged_by_parent,
          version = local_school_campus_feed.version + 1, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        safeStr(b.authorName, 200, 'School Admin'),
        safeStr(b.authorRole, 64, 'Admin'),
        safeStr(b.authorDesignation, 120),
        safeStr(b.authorDepartment, 120),
        safeStr(b.authorStaffId, 120),
        safeStr(b.dispatchRefNo, 120),
        title,
        safeStr(b.content, 5000),
        safeStr(b.category || b.purposeCategory, 120, 'Announcement'),
        safeStr(b.purposeCategory || b.category, 120),
        safeStr(b.targetClass, 120, 'All Classes'),
        safeStr(b.targetAudience, 120, 'All Parents & Students'),
        safeStr(b.urgency, 32, 'Normal'),
        safeStr(b.postedAt, 64, new Date().toISOString()),
        safeInt(b.totalExpectedRecipients, 0, 0),
        JSON.stringify(Array.isArray(b.readReceipts) ? b.readReceipts : safeJsonArray(b.readReceipts)),
        safeInt(b.likesCount, 0, 0),
        b.isLiked ? 1 : 0,
        safeInt(b.commentsCount, 0, 0),
        b.isPinned ? 1 : 0,
        safeStr(b.attachedFileUrl, 1000),
        b.acknowledgedByStudent ? 1 : 0,
        b.acknowledgedByParent ? 1 : 0,
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_campus_feed WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapCampusFeedRow(saved), post: mapCampusFeedRow(saved) });
  });

  router.put('/campus-feed/:id', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_campus_feed WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Campus feed post not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    sqliteDb
      .prepare(`
        UPDATE local_school_campus_feed SET
          title = ?, content = ?, category = ?, purpose_category = ?, target_class = ?,
          target_audience = ?, urgency = ?, read_receipts_json = ?, likes_count = ?,
          is_liked = ?, comments_count = ?, is_pinned = ?, attached_file_url = ?,
          acknowledged_by_student = ?, acknowledged_by_parent = ?,
          version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.title !== undefined ? safeStr(b.title, 250) : existing.title,
        b.content !== undefined ? safeStr(b.content, 5000) : existing.content,
        b.category !== undefined ? safeStr(b.category, 120) : existing.category,
        b.purposeCategory !== undefined ? safeStr(b.purposeCategory, 120) : existing.purpose_category,
        b.targetClass !== undefined ? safeStr(b.targetClass, 120) : existing.target_class,
        b.targetAudience !== undefined ? safeStr(b.targetAudience, 120) : existing.target_audience,
        b.urgency !== undefined ? safeStr(b.urgency, 32) : existing.urgency,
        b.readReceipts !== undefined ? JSON.stringify(Array.isArray(b.readReceipts) ? b.readReceipts : safeJsonArray(b.readReceipts)) : existing.read_receipts_json,
        b.likesCount !== undefined ? safeInt(b.likesCount, existing.likes_count, 0) : existing.likes_count,
        b.isLiked !== undefined ? (b.isLiked ? 1 : 0) : existing.is_liked,
        b.commentsCount !== undefined ? safeInt(b.commentsCount, existing.comments_count, 0) : existing.comments_count,
        b.isPinned !== undefined ? (b.isPinned ? 1 : 0) : existing.is_pinned,
        b.attachedFileUrl !== undefined ? safeStr(b.attachedFileUrl, 1000) : existing.attached_file_url,
        b.acknowledgedByStudent !== undefined ? (b.acknowledgedByStudent ? 1 : 0) : existing.acknowledged_by_student,
        b.acknowledgedByParent !== undefined ? (b.acknowledgedByParent ? 1 : 0) : existing.acknowledged_by_parent,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_campus_feed WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapCampusFeedRow(saved), post: mapCampusFeedRow(saved) });
  });

  router.delete('/campus-feed/:id', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_campus_feed WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Campus feed post not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_campus_feed WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 16. DAILY INSPECTIONS (/api/school/inspections)
  // -------------------------------------------------------------------------
  router.get('/inspections', allowRoles(staffReadRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(location) LIKE ? OR LOWER(wing) LIKE ? OR LOWER(inspector_name) LIKE ? OR LOWER(notes) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_inspections WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_inspections WHERE ${whereSql} ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapInspectionRow);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, dailyInspectionLogs: mapped });
  });

  router.post('/inspections', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const location = safeStr(b.location, 250);
    if (!location) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'location is required.' });
    const id = makeRecordId('RND', b.id);
    const rt = safeStr(b.roundTime ?? b.time, 64, new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    const uc = safeStr(b.uniformCheck ?? b.uniformDiscipline, 64, 'Satisfactory');
    const ud = safeStr(b.uniformDiscipline ?? b.uniformCheck, 64, uc);
    const score = safeInt(b.cleanlinessScore ?? b.cleanlinessRating, 9, 1, 10);
    const noteText = safeStr(b.notes ?? b.remarks, 1000);
    const insp = safeStr(b.inspectorName ?? b.loggedBy, 200);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_inspections (
          id, tenant_id, branch_id, wing_id, round_time, wing, location,
          uniform_discipline, uniform_check, teacher_punctuality, cleanliness_rating,
          cleanliness_score, remarks, notes, action_required, logged_by, inspector_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          round_time = excluded.round_time, wing = excluded.wing, location = excluded.location,
          uniform_discipline = excluded.uniform_discipline, uniform_check = excluded.uniform_check,
          teacher_punctuality = excluded.teacher_punctuality, cleanliness_rating = excluded.cleanliness_rating,
          cleanliness_score = excluded.cleanliness_score, remarks = excluded.remarks,
          notes = excluded.notes, action_required = excluded.action_required,
          logged_by = excluded.logged_by, inspector_name = excluded.inspector_name,
          version = local_school_inspections.version + 1, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        rt,
        safeStr(b.wing, 120),
        location,
        ud,
        uc,
        safeStr(b.teacherPunctuality, 64, 'On Time'),
        score,
        score,
        safeStr(b.remarks ?? b.notes, 1000, noteText),
        noteText,
        safeStr(b.actionRequired, 500),
        safeStr(b.loggedBy ?? b.inspectorName, 200, insp),
        insp,
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_inspections WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapInspectionRow(saved), inspection: mapInspectionRow(saved) });
  });

  router.put('/inspections/:id', allowRoles(adminRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_inspections WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Inspection log not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    const score = (b.cleanlinessScore ?? b.cleanlinessRating) !== undefined
      ? safeInt(b.cleanlinessScore ?? b.cleanlinessRating, existing.cleanliness_score, 1, 10)
      : existing.cleanliness_score;
    sqliteDb
      .prepare(`
        UPDATE local_school_inspections SET
          round_time = ?, wing = ?, location = ?, uniform_discipline = ?, uniform_check = ?,
          teacher_punctuality = ?, cleanliness_rating = ?, cleanliness_score = ?,
          remarks = ?, notes = ?, action_required = ?, logged_by = ?, inspector_name = ?,
          version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        (b.roundTime ?? b.time) !== undefined ? safeStr(b.roundTime ?? b.time, 64) : existing.round_time,
        b.wing !== undefined ? safeStr(b.wing, 120) : existing.wing,
        b.location !== undefined ? safeStr(b.location, 250) : existing.location,
        (b.uniformDiscipline ?? b.uniformCheck) !== undefined ? safeStr(b.uniformDiscipline ?? b.uniformCheck, 64) : existing.uniform_discipline,
        (b.uniformCheck ?? b.uniformDiscipline) !== undefined ? safeStr(b.uniformCheck ?? b.uniformDiscipline, 64) : existing.uniform_check,
        b.teacherPunctuality !== undefined ? safeStr(b.teacherPunctuality, 64) : existing.teacher_punctuality,
        score,
        score,
        (b.remarks ?? b.notes) !== undefined ? safeStr(b.remarks ?? b.notes, 1000) : existing.remarks,
        (b.notes ?? b.remarks) !== undefined ? safeStr(b.notes ?? b.remarks, 1000) : existing.notes,
        b.actionRequired !== undefined ? safeStr(b.actionRequired, 500) : existing.action_required,
        (b.loggedBy ?? b.inspectorName) !== undefined ? safeStr(b.loggedBy ?? b.inspectorName, 200) : existing.logged_by,
        (b.inspectorName ?? b.loggedBy) !== undefined ? safeStr(b.inspectorName ?? b.loggedBy, 200) : existing.inspector_name,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_inspections WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapInspectionRow(saved), inspection: mapInspectionRow(saved) });
  });

  router.delete('/inspections/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_inspections WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Inspection log not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_inspections WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // 17. SYLLABUS TRACKER (/api/school/syllabus)
  // -------------------------------------------------------------------------
  router.get('/syllabus', (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const { page, limit, offset, search } = parsePagination(req.query);

    const where = ['tenant_id = ?'];
    const params = [tid];
    if (scopeSql.sql) {
      where.push(scopeSql.sql.replace(/^\s*AND\s+/i, ''));
      params.push(...scopeSql.params);
    }
    const grade = safeStr(req.query.grade, 120);
    if (grade) {
      where.push('LOWER(grade) = LOWER(?)');
      params.push(grade);
    }
    if (search) {
      const like = `%${search.toLowerCase()}%`;
      where.push('(LOWER(grade) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(teacher_name) LIKE ? OR LOWER(target_exam) LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = Number(sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM local_school_syllabus WHERE ${whereSql}`).get(...params)?.cnt || 0);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_syllabus WHERE ${whereSql} ORDER BY grade ASC, subject ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    const mapped = rows.map(mapSyllabusRow);
    res.json({ ok: true, tenantId: tid, total, page, limit, items: mapped, syllabusTracker: mapped });
  });

  router.post('/syllabus', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const subject = safeStr(b.subject, 200);
    if (!subject) return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'subject is required.' });
    const id = makeRecordId('SYL', b.id);
    const totalCh = safeInt(b.totalChapters, 1, 1);
    const compCh = safeInt(b.completedChapters, 0, 0, totalCh);
    const computedPct = Math.round((compCh / Math.max(1, totalCh)) * 100);
    const pct = safeInt(b.percentage ?? b.completedPercentage, computedPct, 0, 100);
    sqliteDb
      .prepare(`
        INSERT INTO local_school_syllabus (
          id, tenant_id, branch_id, wing_id, grade, subject, teacher_name,
          total_chapters, completed_chapters, percentage, status, last_reviewed,
          exam_portion_covered, target_exam, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, id) DO UPDATE SET
          grade = excluded.grade, subject = excluded.subject, teacher_name = excluded.teacher_name,
          total_chapters = excluded.total_chapters, completed_chapters = excluded.completed_chapters,
          percentage = excluded.percentage, status = excluded.status, last_reviewed = excluded.last_reviewed,
          exam_portion_covered = excluded.exam_portion_covered, target_exam = excluded.target_exam,
          version = local_school_syllabus.version + 1, updated_at = excluded.updated_at
      `)
      .run(
        id, tid,
        safeStr(b.branchId, 120, scope.writeBranchId || DEFAULT_BRANCH_ID),
        safeStr(b.wingId, 120, scope.writeWingId || DEFAULT_WING_ID),
        safeStr(b.grade, 120),
        subject,
        safeStr(b.teacherName ?? b.teacher, 200),
        totalCh,
        compCh,
        pct,
        safeStr(b.status, 64, 'On Track'),
        safeStr(b.lastReviewed, 64),
        b.examPortionCovered ? 1 : 0,
        safeStr(b.targetExam, 120),
        new Date().toISOString()
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_syllabus WHERE tenant_id = ? AND id = ?').get(tid, id);
    res.status(201).json({ ok: true, item: mapSyllabusRow(saved), syllabus: mapSyllabusRow(saved) });
  });

  router.put('/syllabus/:id', allowRoles(libraryWriteRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_syllabus WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Syllabus tracker entry not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    const b = req.body || {};
    const totalCh = b.totalChapters !== undefined ? safeInt(b.totalChapters, existing.total_chapters, 1) : existing.total_chapters;
    const compCh = b.completedChapters !== undefined ? safeInt(b.completedChapters, existing.completed_chapters, 0, totalCh) : existing.completed_chapters;
    const pct = (b.percentage ?? b.completedPercentage) !== undefined
      ? safeInt(b.percentage ?? b.completedPercentage, Math.round((compCh / Math.max(1, totalCh)) * 100), 0, 100)
      : Math.round((compCh / Math.max(1, totalCh)) * 100);
    sqliteDb
      .prepare(`
        UPDATE local_school_syllabus SET
          grade = ?, subject = ?, teacher_name = ?, total_chapters = ?, completed_chapters = ?,
          percentage = ?, status = ?, last_reviewed = ?, exam_portion_covered = ?,
          target_exam = ?, version = version + 1, updated_at = ?
        WHERE tenant_id = ? AND id = ?
      `)
      .run(
        b.grade !== undefined ? safeStr(b.grade, 120) : existing.grade,
        b.subject !== undefined ? safeStr(b.subject, 200) : existing.subject,
        (b.teacherName ?? b.teacher) !== undefined ? safeStr(b.teacherName ?? b.teacher, 200) : existing.teacher_name,
        totalCh,
        compCh,
        pct,
        b.status !== undefined ? safeStr(b.status, 64) : existing.status,
        b.lastReviewed !== undefined ? safeStr(b.lastReviewed, 64) : existing.last_reviewed,
        b.examPortionCovered !== undefined ? (b.examPortionCovered ? 1 : 0) : existing.exam_portion_covered,
        b.targetExam !== undefined ? safeStr(b.targetExam, 120) : existing.target_exam,
        new Date().toISOString(),
        tid,
        req.params.id
      );
    const saved = sqliteDb.prepare('SELECT * FROM local_school_syllabus WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    res.json({ ok: true, item: mapSyllabusRow(saved), syllabus: mapSyllabusRow(saved) });
  });

  router.delete('/syllabus/:id', requireOwnerRole, (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const existing = sqliteDb.prepare('SELECT * FROM local_school_syllabus WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'NOT_FOUND', message: 'Syllabus tracker entry not found.' });
    if (sendScopeCheckIfDenied(res, scope, existing)) return;
    sqliteDb.prepare('DELETE FROM local_school_syllabus WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    res.json({ ok: true, deleted: true, id: req.params.id });
  });
}
