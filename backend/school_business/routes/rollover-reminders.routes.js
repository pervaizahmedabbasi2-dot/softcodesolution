import crypto from 'node:crypto';
import { DEFAULT_BRANCH_ID, DEFAULT_WING_ID } from '../models/school.seed.js';
import { runAtomicSqliteTx, safeStr, safeNum, safeInt } from '../services/workspace-normalizer.js';
import {
  dispatchNotificationMessage,
  getNotificationProviderStatus,
  ensureNotificationSchema
} from '../../softcodesolution_platform/notifications.routes.js';

const DEFAULT_REMINDER_TEMPLATE =
  'Dear {{guardianName}}, this is a fee reminder from {{schoolName}} for {{studentName}} ({{grade}}). Pending balance: PKR {{dueAmount}}. Please clear the dues at your earliest convenience.';

export function ensureRolloverReminderTables(sqliteDb) {
  if (!sqliteDb) return;
  try {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS local_school_promotion_batches (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        from_session TEXT NOT NULL DEFAULT '',
        to_session TEXT NOT NULL DEFAULT '',
        from_grade TEXT DEFAULT '',
        to_grade TEXT DEFAULT '',
        to_section TEXT DEFAULT '',
        action TEXT NOT NULL DEFAULT 'promote',
        carry_forward_dues INTEGER DEFAULT 1,
        students_count INTEGER DEFAULT 0,
        total_carried_due REAL DEFAULT 0,
        graduated_count INTEGER DEFAULT 0,
        executed_by TEXT DEFAULT 'School Owner',
        executed_by_role TEXT DEFAULT 'owner',
        notes TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_promotion_logs (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        batch_id TEXT NOT NULL,
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        student_id TEXT NOT NULL,
        roll_no TEXT DEFAULT '',
        student_name TEXT DEFAULT '',
        from_grade TEXT DEFAULT '',
        from_section TEXT DEFAULT '',
        to_grade TEXT DEFAULT '',
        to_section TEXT DEFAULT '',
        action TEXT NOT NULL DEFAULT 'promote',
        previous_due_bakaya REAL DEFAULT 0,
        unpaid_fees_added REAL DEFAULT 0,
        carried_due_bakaya REAL DEFAULT 0,
        previous_fee_amount REAL DEFAULT 0,
        new_fee_amount REAL DEFAULT 0,
        alumni_id TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS local_school_fee_reminder_schedules (
        tenant_id TEXT PRIMARY KEY,
        branch_id TEXT NOT NULL DEFAULT 'ALL',
        wing_id TEXT NOT NULL DEFAULT 'ALL',
        enabled INTEGER DEFAULT 0,
        channel TEXT NOT NULL DEFAULT 'WHATSAPP',
        day_of_month INTEGER DEFAULT 10,
        min_due_amount REAL DEFAULT 1,
        cooldown_days INTEGER DEFAULT 7,
        message_template TEXT DEFAULT '',
        last_run_at TEXT DEFAULT '',
        last_run_summary_json TEXT DEFAULT '{}',
        updated_by TEXT DEFAULT 'School Owner',
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_fee_reminder_logs (
        id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        batch_id TEXT NOT NULL,
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        student_id TEXT NOT NULL,
        roll_no TEXT DEFAULT '',
        student_name TEXT DEFAULT '',
        grade TEXT DEFAULT '',
        recipient TEXT DEFAULT '',
        channel TEXT NOT NULL DEFAULT 'WHATSAPP',
        due_amount REAL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'FAILED',
        provider TEXT DEFAULT '',
        provider_message_id TEXT DEFAULT '',
        error_code TEXT DEFAULT '',
        error_message TEXT DEFAULT '',
        triggered_by TEXT DEFAULT 'School Owner',
        triggered_by_role TEXT DEFAULT 'owner',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_school_promo_batches_tenant ON local_school_promotion_batches (tenant_id, branch_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_school_promo_logs_batch ON local_school_promotion_logs (tenant_id, batch_id);
      CREATE INDEX IF NOT EXISTS idx_school_promo_logs_student ON local_school_promotion_logs (tenant_id, student_id);
      CREATE INDEX IF NOT EXISTS idx_school_fee_rem_logs_tenant ON local_school_fee_reminder_logs (tenant_id, branch_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_school_fee_rem_logs_student ON local_school_fee_reminder_logs (tenant_id, student_id, status, created_at);
    `);
  } catch {}
}

function renderReminderTemplate(template, vars) {
  const base = safeStr(template, 1000) || DEFAULT_REMINDER_TEMPLATE;
  return base
    .replaceAll('{{studentName}}', safeStr(vars.studentName, 160, 'Student'))
    .replaceAll('{{guardianName}}', safeStr(vars.guardianName, 160, 'Parent/Guardian'))
    .replaceAll('{{grade}}', safeStr(vars.grade, 80, 'Class'))
    .replaceAll('{{rollNo}}', safeStr(vars.rollNo, 64, ''))
    .replaceAll('{{dueAmount}}', Number(vars.dueAmount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }))
    .replaceAll('{{schoolName}}', safeStr(vars.schoolName, 160, 'School Accounts Office'));
}

function extractBatchYear(sessionLabel) {
  const clean = safeStr(sessionLabel, 32);
  const m = clean.match(/\b(20\d{2})\b/);
  return m ? m[1] : String(new Date().getFullYear());
}

export function registerRolloverRemindersRoutes(router, ctx) {
  const {
    sqliteDb,
    db,
    resolveTenantId,
    OWNER_ROLES,
    resolveUserRole,
    resolveBranchWingScope,
    sendScopeError,
    assertRecordScopeAllowed,
    buildScopeSql,
    getBranchWingNameMaps,
    mapStudentRow,
    enc,
    recordAudit
  } = ctx;

  const allowRoles = (allowed) => (req, res, next) => {
    const role = resolveUserRole(req);
    const isOwner = !role || OWNER_ROLES.has(role);
    if (isOwner || allowed.has(role)) return next();
    return res.status(403).json({
      ok: false,
      error: 'ROLE_FORBIDDEN',
      message: `Role '${role}' is not authorized for this action.`
    });
  };

  const promoRoles = new Set(['principal']);
  const financeRoles = new Set(['principal', 'accountant']);

  const requireDb = (res) => {
    if (!sqliteDb) {
      res.status(503).json({ ok: false, error: 'DATABASE_UNAVAILABLE', message: 'SQLite database is not initialized.' });
      return false;
    }
    return true;
  };

  const getSchoolDisplayName = (tid) => {
    try {
      const row = sqliteDb.prepare('SELECT school_name FROM local_school_workspaces WHERE tenant_id = ?').get(tid);
      return safeStr(row?.school_name, 160) || 'School Accounts Office';
    } catch {
      return 'School Accounts Office';
    }
  };

  const computeDefaultersList = (tid, scope, { grade = '', minDue = 1, studentIds = null, includeGraduated = false, limit = 200 } = {}) => {
    const scopeSql = buildScopeSql(scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const rows = sqliteDb
      .prepare(`SELECT * FROM local_school_students WHERE tenant_id = ?${scopeSql.sql} ORDER BY grade ASC, roll_no ASC`)
      .all(tid, ...scopeSql.params);

    const openFeeMap = new Map();
    const openCountMap = new Map();
    const feeRows = sqliteDb
      .prepare(`
        SELECT student_id, total, COALESCE(paid_amount, 0) AS paid_amount
        FROM local_school_fees
        WHERE tenant_id = ? AND UPPER(COALESCE(status, '')) IN ('PENDING', 'OVERDUE', 'PARTIAL')
      `)
      .all(tid);
    for (const f of feeRows) {
      const sid = String(f.student_id || '').trim();
      if (!sid) continue;
      const unpaid = Math.max(0, Number(f.total || 0) - Number(f.paid_amount || 0));
      if (unpaid <= 0) continue;
      openFeeMap.set(sid, (openFeeMap.get(sid) || 0) + unpaid);
      openCountMap.set(sid, (openCountMap.get(sid) || 0) + 1);
    }

    const filterIds = Array.isArray(studentIds) && studentIds.length > 0
      ? new Set(studentIds.map((x) => safeStr(x, 120)).filter(Boolean))
      : null;
    const normGrade = safeStr(grade, 120).toLowerCase();
    const out = [];

    for (const r of rows) {
      const status = String(r.status || 'ACTIVE').toUpperCase();
      if (!includeGraduated && status !== 'ACTIVE') continue;
      if (filterIds && !filterIds.has(r.id)) continue;
      const mapped = mapStudentRow(r, tid, nameMaps);
      if (normGrade && String(mapped.grade || '').trim().toLowerCase() !== normGrade) continue;

      const dueBakaya = Math.max(0, Number(mapped.dueBakaya || 0));
      const openChallanDue = Math.max(0, Number(openFeeMap.get(mapped.id) || 0));
      const totalDue = Math.round((dueBakaya + openChallanDue) * 100) / 100;
      if (totalDue < minDue) continue;

      out.push({
        studentId: mapped.id,
        rollNo: mapped.rollNo || '',
        studentName: mapped.fullName || 'Student',
        guardianName: mapped.guardianName || 'Parent/Guardian',
        phone: mapped.phone || '',
        guardianEmail: mapped.guardianEmail || '',
        grade: mapped.grade || '',
        section: mapped.section || 'A',
        branchId: mapped.branchId || DEFAULT_BRANCH_ID,
        wingId: mapped.wingId || DEFAULT_WING_ID,
        status,
        dueBakaya,
        openChallanDue,
        unpaidChallansCount: openCountMap.get(mapped.id) || 0,
        totalDue
      });
      if (out.length >= limit) break;
    }
    return out;
  };

  // ---------------------------------------------------------------------------
  // 1. TRANSACTIONAL ACADEMIC YEAR ROLLOVER (BATCH STUDENT PROMOTION)
  // ---------------------------------------------------------------------------
  router.post('/students/promote-batch', allowRoles(promoRoles), (req, res) => {
    if (!requireDb(res)) return;
    ensureRolloverReminderTables(sqliteDb);
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);

    const b = req.body || {};
    const actionRaw = safeStr(b.action, 32, 'promote').toLowerCase();
    if (!['promote', 'retain', 'graduate'].includes(actionRaw)) {
      return res.status(400).json({ ok: false, error: 'INVALID_ACTION', message: 'action must be promote, retain, or graduate.' });
    }
    const fromSession = safeStr(b.fromSession, 64, `${new Date().getFullYear() - 1}-${String(new Date().getFullYear()).slice(-2)}`);
    const toSession = safeStr(b.toSession, 64, `${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`);
    const fromGrade = safeStr(b.fromGrade, 120);
    const toGrade = safeStr(b.toGrade, 120);
    const toSection = safeStr(b.toSection, 64);
    const dryRun = Boolean(b.dryRun);
    const carryForwardDueBakaya = b.carryForwardDueBakaya !== false;
    const rollUnpaidChallans = b.rollUnpaidChallans !== false;
    const createCarryForwardChallan = Boolean(b.createCarryForwardChallan);
    const hasNewFee = b.newMonthlyFee !== undefined && b.newMonthlyFee !== null && String(b.newMonthlyFee).trim() !== '';
    const newMonthlyFee = hasNewFee ? safeNum(b.newMonthlyFee, -1) : null;
    if (hasNewFee && (newMonthlyFee === null || newMonthlyFee < 0)) {
      return res.status(400).json({ ok: false, error: 'INVALID_FEE', message: 'newMonthlyFee must be a non-negative number.' });
    }
    if (actionRaw === 'promote' && !toGrade) {
      return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'toGrade is required when promoting students.' });
    }
    const studentIds = Array.isArray(b.studentIds)
      ? [...new Set(b.studentIds.map((x) => safeStr(x, 120)).filter(Boolean))]
      : [];
    if (studentIds.length === 0 && !fromGrade) {
      return res.status(400).json({ ok: false, error: 'VALIDATION_ERROR', message: 'Provide either studentIds or fromGrade.' });
    }

    const scopeSql = buildScopeSql(scope);
    const nameMaps = getBranchWingNameMaps(tid);
    let candidateRows = [];
    if (studentIds.length > 0) {
      const placeholders = studentIds.map(() => '?').join(',');
      candidateRows = sqliteDb
        .prepare(`SELECT * FROM local_school_students WHERE tenant_id = ? AND id IN (${placeholders})`)
        .all(tid, ...studentIds);
      for (const row of candidateRows) {
        const scopeErr = assertRecordScopeAllowed(scope, row);
        if (scopeErr) {
          return res.status(scopeErr.status || 403).json({
            ok: false,
            error: scopeErr.error || 'BRANCH_SCOPE_FORBIDDEN',
            message: scopeErr.message
          });
        }
      }
      candidateRows = candidateRows.filter((r) => String(r.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
    } else {
      candidateRows = sqliteDb
        .prepare(`
          SELECT * FROM local_school_students
          WHERE tenant_id = ?${scopeSql.sql}
            AND LOWER(TRIM(COALESCE(grade, ''))) = LOWER(?)
            AND UPPER(COALESCE(status, 'ACTIVE')) = 'ACTIVE'
          ORDER BY roll_no ASC
        `)
        .all(tid, ...scopeSql.params, fromGrade);
    }

    if (candidateRows.length === 0) {
      return res.status(404).json({
        ok: false,
        error: 'NO_ELIGIBLE_STUDENTS',
        message: 'No active students matched the specified rollover criteria.'
      });
    }

    const actorRole = resolveUserRole(req) || 'owner';
    const actorName = safeStr(req.user?.fullName || req.headers['x-user-name'] || 'School Owner', 160);
    const batchId = `PROMO-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const batchYear = extractBatchYear(toSession);
    const nowIso = new Date().toISOString();

    const executePlan = (mutate) => {
      const entries = [];
      let totalCarriedDue = 0;
      let graduatedCount = 0;

      for (const raw of candidateRows) {
        const mapped = mapStudentRow(raw, tid, nameMaps);
        const prevDue = Math.max(0, Number(raw.due_bakaya || 0));
        const prevFee = Math.max(0, Number(raw.fee_amount || 0));
        const unpaidRow = sqliteDb
          .prepare(`
            SELECT COALESCE(SUM(MAX(0, total - COALESCE(paid_amount, 0))), 0) AS unpaid_sum
            FROM local_school_fees
            WHERE tenant_id = ? AND student_id = ?
              AND UPPER(COALESCE(status, '')) IN ('PENDING', 'OVERDUE', 'PARTIAL')
          `)
          .get(tid, raw.id);
        const unpaidFeesAdded = carryForwardDueBakaya && rollUnpaidChallans
          ? Math.round(Math.max(0, Number(unpaidRow?.unpaid_sum || 0)) * 100) / 100
          : 0;
        const carriedDue = carryForwardDueBakaya
          ? Math.round((prevDue + unpaidFeesAdded) * 100) / 100
          : 0;
        const targetGrade = actionRaw === 'promote'
          ? toGrade
          : actionRaw === 'graduate'
            ? (toGrade || 'Graduated')
            : (raw.grade || fromGrade);
        const targetSection = toSection || raw.section || 'A';
        const nextFee = newMonthlyFee !== null ? newMonthlyFee : prevFee;
        const nextStatus = actionRaw === 'graduate' ? 'GRADUATED' : 'ACTIVE';
        const nextFeeStatus = carriedDue > 0 ? 'PENDING' : 'PAID';
        let alumniId = '';

        if (actionRaw === 'graduate') graduatedCount += 1;
        totalCarriedDue = Math.round((totalCarriedDue + carriedDue) * 100) / 100;

        if (mutate) {
          sqliteDb
            .prepare(`
              UPDATE local_school_students
              SET grade = ?, section = ?, fee_amount = ?, due_bakaya = ?, fee_status = ?, status = ?, is_synced = 0
              WHERE tenant_id = ? AND id = ?
            `)
            .run(targetGrade, targetSection, nextFee, carriedDue, nextFeeStatus, nextStatus, tid, raw.id);

          if (carryForwardDueBakaya && rollUnpaidChallans && unpaidFeesAdded > 0) {
            sqliteDb
              .prepare(`
                UPDATE local_school_fees
                SET status = 'CARRIED_FORWARD',
                    notes = TRIM(COALESCE(notes, '') || ' [Rolled over in ' || ? || ']'),
                    is_synced = 0
                WHERE tenant_id = ? AND student_id = ?
                  AND UPPER(COALESCE(status, '')) IN ('PENDING', 'OVERDUE', 'PARTIAL')
              `)
              .run(batchId, tid, raw.id);
          }

          if (createCarryForwardChallan && carriedDue > 0 && actionRaw !== 'graduate') {
            const feeId = `FEE-BF-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
            const challanNo = `CHLN-BF-${batchYear}-${raw.roll_no || raw.id.slice(-4)}`;
            sqliteDb
              .prepare(`
                INSERT INTO local_school_fees (
                  id, tenant_id, branch_id, wing_id, challan_no, student_id, student_name, roll_no, grade,
                  month, tuition, lab_fee, discount, total, status, notes, due_date, is_synced, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'PENDING', ?, ?, 0, ?)
              `)
              .run(
                feeId,
                tid,
                raw.branch_id || DEFAULT_BRANCH_ID,
                raw.wing_id || DEFAULT_WING_ID,
                challanNo,
                raw.id,
                enc(tid, mapped.fullName || 'Student'),
                raw.roll_no || '',
                targetGrade,
                `Arrears B/F ${toSession}`,
                carriedDue,
                carriedDue,
                `Opening balance carried forward from ${fromSession} (${batchId})`,
                new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
                nowIso
              );
          }

          if (actionRaw === 'graduate') {
            alumniId = `ALM-${raw.id}`;
            const slcNo = `SLC-${batchYear}-${safeStr(raw.roll_no, 40) || raw.id.slice(-5)}`;
            sqliteDb
              .prepare(`
                INSERT INTO local_school_alumni (
                  id, tenant_id, branch_id, wing_id, name, roll_no, batch_year, matric_class,
                  slc_number, phone, email, achievements, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(tenant_id, id) DO NOTHING
              `)
              .run(
                alumniId,
                tid,
                raw.branch_id || DEFAULT_BRANCH_ID,
                raw.wing_id || DEFAULT_WING_ID,
                mapped.fullName || 'Graduate',
                raw.roll_no || '',
                batchYear,
                raw.grade || '',
                slcNo,
                mapped.phone || '',
                mapped.guardianEmail || '',
                `Graduated in ${toSession} rollover (${batchId})`,
                nowIso
              );
          }

          const logId = `PLOG-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
          sqliteDb
            .prepare(`
              INSERT INTO local_school_promotion_logs (
                id, tenant_id, batch_id, branch_id, wing_id, student_id, roll_no, student_name,
                from_grade, from_section, to_grade, to_section, action,
                previous_due_bakaya, unpaid_fees_added, carried_due_bakaya,
                previous_fee_amount, new_fee_amount, alumni_id, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              logId,
              tid,
              batchId,
              raw.branch_id || DEFAULT_BRANCH_ID,
              raw.wing_id || DEFAULT_WING_ID,
              raw.id,
              raw.roll_no || '',
              mapped.fullName || 'Student',
              raw.grade || '',
              raw.section || 'A',
              targetGrade,
              targetSection,
              actionRaw,
              prevDue,
              unpaidFeesAdded,
              carriedDue,
              prevFee,
              nextFee,
              alumniId,
              nowIso
            );
        }

        entries.push({
          studentId: raw.id,
          rollNo: raw.roll_no || '',
          studentName: mapped.fullName || 'Student',
          fromGrade: raw.grade || '',
          fromSection: raw.section || 'A',
          toGrade: targetGrade,
          toSection: targetSection,
          action: actionRaw,
          previousDueBakaya: prevDue,
          unpaidFeesAdded,
          carriedDueBakaya: carriedDue,
          previousFeeAmount: prevFee,
          newFeeAmount: nextFee,
          alumniId
        });
      }

      if (mutate) {
        sqliteDb
          .prepare(`
            INSERT INTO local_school_promotion_batches (
              id, tenant_id, branch_id, wing_id, from_session, to_session, from_grade, to_grade, to_section,
              action, carry_forward_dues, students_count, total_carried_due, graduated_count,
              executed_by, executed_by_role, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            batchId,
            tid,
            scope.writeBranchId || DEFAULT_BRANCH_ID,
            scope.writeWingId || DEFAULT_WING_ID,
            fromSession,
            toSession,
            fromGrade || entries[0]?.fromGrade || '',
            toGrade || (actionRaw === 'graduate' ? 'Graduated' : fromGrade),
            toSection,
            actionRaw,
            carryForwardDueBakaya ? 1 : 0,
            entries.length,
            totalCarriedDue,
            graduatedCount,
            actorName,
            actorRole,
            safeStr(b.notes, 500),
            nowIso
          );
      }

      return { entries, totalCarriedDue, graduatedCount };
    };

    if (dryRun) {
      const preview = executePlan(false);
      return res.json({
        ok: true,
        dryRun: true,
        tenantId: tid,
        fromSession,
        toSession,
        action: actionRaw,
        studentsCount: preview.entries.length,
        totalCarriedDue: preview.totalCarriedDue,
        graduatedCount: preview.graduatedCount,
        preview: preview.entries
      });
    }

    const result = runAtomicSqliteTx(sqliteDb, () => executePlan(true));
    recordAudit(tid, {
      branchId: scope.writeBranchId || DEFAULT_BRANCH_ID,
      wingId: scope.writeWingId || DEFAULT_WING_ID,
      operatorName: actorName,
      operatorRole: actorRole,
      actionType: 'ACADEMIC_YEAR_ROLLOVER',
      category: 'Academics',
      entityId: batchId,
      entityDescription: `${actionRaw.toUpperCase()} ${result.entries.length} students (${fromSession} -> ${toSession})`,
      details: `Carried due_bakaya: PKR ${result.totalCarriedDue}; Graduated: ${result.graduatedCount}`,
      severity: 'info'
    });

    res.status(201).json({
      ok: true,
      dryRun: false,
      tenantId: tid,
      batch: {
        id: batchId,
        fromSession,
        toSession,
        fromGrade: fromGrade || result.entries[0]?.fromGrade || '',
        toGrade: toGrade || (actionRaw === 'graduate' ? 'Graduated' : fromGrade),
        toSection,
        action: actionRaw,
        carryForwardDueBakaya,
        studentsCount: result.entries.length,
        totalCarriedDue: result.totalCarriedDue,
        graduatedCount: result.graduatedCount,
        executedBy: actorName,
        executedByRole: actorRole,
        createdAt: nowIso
      },
      promoted: result.entries
    });
  });

  router.get('/students/promotions', allowRoles(promoRoles), (req, res) => {
    if (!requireDb(res)) return;
    ensureRolloverReminderTables(sqliteDb);
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const limit = Math.min(200, Math.max(1, safeInt(req.query.limit, 50)));
    const batchId = safeStr(req.query.batchId, 120);

    const batches = sqliteDb
      .prepare(`
        SELECT * FROM local_school_promotion_batches
        WHERE tenant_id = ?${scopeSql.sql}
        ORDER BY created_at DESC LIMIT ?
      `)
      .all(tid, ...scopeSql.params, limit)
      .map((r) => ({
        id: r.id,
        branchId: r.branch_id,
        wingId: r.wing_id,
        fromSession: r.from_session,
        toSession: r.to_session,
        fromGrade: r.from_grade,
        toGrade: r.to_grade,
        toSection: r.to_section,
        action: r.action,
        carryForwardDueBakaya: Boolean(r.carry_forward_dues),
        studentsCount: Number(r.students_count || 0),
        totalCarriedDue: Number(r.total_carried_due || 0),
        graduatedCount: Number(r.graduated_count || 0),
        executedBy: r.executed_by,
        executedByRole: r.executed_by_role,
        notes: r.notes || '',
        createdAt: r.created_at
      }));

    const logs = batchId
      ? sqliteDb
          .prepare(`
            SELECT * FROM local_school_promotion_logs
            WHERE tenant_id = ? AND batch_id = ?${scopeSql.sql}
            ORDER BY id ASC LIMIT 500
          `)
          .all(tid, batchId, ...scopeSql.params)
      : sqliteDb
          .prepare(`
            SELECT * FROM local_school_promotion_logs
            WHERE tenant_id = ?${scopeSql.sql}
            ORDER BY created_at DESC LIMIT ?
          `)
          .all(tid, ...scopeSql.params, limit);

    res.json({
      ok: true,
      tenantId: tid,
      batches,
      logs: logs.map((l) => ({
        id: l.id,
        batchId: l.batch_id,
        studentId: l.student_id,
        rollNo: l.roll_no,
        studentName: l.student_name,
        fromGrade: l.from_grade,
        fromSection: l.from_section,
        toGrade: l.to_grade,
        toSection: l.to_section,
        action: l.action,
        previousDueBakaya: Number(l.previous_due_bakaya || 0),
        unpaidFeesAdded: Number(l.unpaid_fees_added || 0),
        carriedDueBakaya: Number(l.carried_due_bakaya || 0),
        previousFeeAmount: Number(l.previous_fee_amount || 0),
        newFeeAmount: Number(l.new_fee_amount || 0),
        alumniId: l.alumni_id || '',
        createdAt: l.created_at
      }))
    });
  });

  // ---------------------------------------------------------------------------
  // 2. AUTOMATED REAL FEE-DEFAULTER REMINDERS (WHATSAPP / SMS / EMAIL)
  // ---------------------------------------------------------------------------
  router.get('/fees/defaulters', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const minDue = safeNum(req.query.minDue, 1, 0);
    const grade = safeStr(req.query.grade, 120);
    const limit = Math.min(500, Math.max(1, safeInt(req.query.limit, 200)));
    const includeGraduated = String(req.query.includeGraduated || '').toLowerCase() === 'true';

    const defaulters = computeDefaultersList(tid, scope, { grade, minDue, includeGraduated, limit });
    const totalArrears = Math.round(defaulters.reduce((sum, d) => sum + d.totalDue, 0) * 100) / 100;
    const providers = getNotificationProviderStatus(sqliteDb);
    res.json({
      ok: true,
      tenantId: tid,
      count: defaulters.length,
      totalArrears,
      providers,
      defaulters
    });
  });

  router.get('/fees/reminders/schedule', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    ensureRolloverReminderTables(sqliteDb);
    const tid = resolveTenantId(req);
    const row = sqliteDb
      .prepare('SELECT * FROM local_school_fee_reminder_schedules WHERE tenant_id = ?')
      .get(tid);
    let lastSummary = {};
    try {
      lastSummary = row?.last_run_summary_json ? JSON.parse(row.last_run_summary_json) : {};
    } catch {}
    res.json({
      ok: true,
      tenantId: tid,
      providers: getNotificationProviderStatus(sqliteDb),
      schedule: {
        enabled: Boolean(row?.enabled),
        channel: row?.channel || 'WHATSAPP',
        dayOfMonth: Number(row?.day_of_month || 10),
        minDueAmount: Number(row?.min_due_amount ?? 1),
        cooldownDays: Number(row?.cooldown_days ?? 7),
        messageTemplate: row?.message_template || DEFAULT_REMINDER_TEMPLATE,
        lastRunAt: row?.last_run_at || '',
        lastRunSummary: lastSummary,
        updatedBy: row?.updated_by || '',
        updatedAt: row?.updated_at || ''
      }
    });
  });

  router.put('/fees/reminders/schedule', allowRoles(promoRoles), (req, res) => {
    if (!requireDb(res)) return;
    ensureRolloverReminderTables(sqliteDb);
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const channel = safeStr(b.channel, 20, 'WHATSAPP').toUpperCase();
    if (!['WHATSAPP', 'SMS', 'EMAIL'].includes(channel)) {
      return res.status(400).json({ ok: false, error: 'INVALID_CHANNEL', message: 'channel must be WHATSAPP, SMS, or EMAIL.' });
    }
    const dayOfMonth = safeInt(b.dayOfMonth, 10, 1, 28);
    const minDueAmount = safeNum(b.minDueAmount, 1, 0);
    const cooldownDays = safeInt(b.cooldownDays, 7, 1, 60);
    const enabled = b.enabled ? 1 : 0;
    const messageTemplate = safeStr(b.messageTemplate, 1000) || DEFAULT_REMINDER_TEMPLATE;
    const actorName = safeStr(req.user?.fullName || req.headers['x-user-name'] || 'School Owner', 160);
    const nowIso = new Date().toISOString();

    sqliteDb
      .prepare(`
        INSERT INTO local_school_fee_reminder_schedules (
          tenant_id, branch_id, wing_id, enabled, channel, day_of_month,
          min_due_amount, cooldown_days, message_template, updated_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id) DO UPDATE SET
          enabled = excluded.enabled, channel = excluded.channel, day_of_month = excluded.day_of_month,
          min_due_amount = excluded.min_due_amount, cooldown_days = excluded.cooldown_days,
          message_template = excluded.message_template, updated_by = excluded.updated_by, updated_at = excluded.updated_at
      `)
      .run(
        tid,
        scope.branchFilter || 'ALL',
        scope.wingFilter || 'ALL',
        enabled,
        channel,
        dayOfMonth,
        minDueAmount,
        cooldownDays,
        messageTemplate,
        actorName,
        nowIso
      );

    res.json({
      ok: true,
      tenantId: tid,
      schedule: {
        enabled: Boolean(enabled),
        channel,
        dayOfMonth,
        minDueAmount,
        cooldownDays,
        messageTemplate,
        updatedBy: actorName,
        updatedAt: nowIso
      }
    });
  });

  router.post('/fees/reminders/dispatch', allowRoles(financeRoles), async (req, res) => {
    if (!requireDb(res)) return;
    ensureRolloverReminderTables(sqliteDb);
    ensureNotificationSchema(sqliteDb);
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);

    const b = req.body || {};
    const channel = safeStr(b.channel, 20, 'WHATSAPP').toUpperCase();
    if (!['WHATSAPP', 'SMS', 'EMAIL'].includes(channel)) {
      return res.status(400).json({ ok: false, error: 'INVALID_CHANNEL', message: 'channel must be WHATSAPP, SMS, or EMAIL.' });
    }
    const minDue = safeNum(b.minDue, 1, 0);
    const grade = safeStr(b.grade, 120);
    const dryRun = Boolean(b.dryRun);
    const respectCooldown = Boolean(b.respectCooldown);
    const cooldownDays = safeInt(b.cooldownDays, 7, 1, 60);
    const maxRecipients = Math.min(200, Math.max(1, safeInt(b.limit, 100)));
    const studentIds = Array.isArray(b.studentIds) ? b.studentIds.map((x) => safeStr(x, 120)).filter(Boolean) : null;

    const defaulters = computeDefaultersList(tid, scope, { grade, minDue, studentIds, limit: maxRecipients });
    const schoolName = getSchoolDisplayName(tid);
    const schedRow = sqliteDb
      .prepare('SELECT message_template FROM local_school_fee_reminder_schedules WHERE tenant_id = ?')
      .get(tid);
    const template = safeStr(b.messageTemplate, 1000) || schedRow?.message_template || DEFAULT_REMINDER_TEMPLATE;
    const providers = getNotificationProviderStatus(sqliteDb);

    if (defaulters.length === 0) {
      return res.json({
        ok: true,
        tenantId: tid,
        channel,
        dryRun,
        matchedCount: 0,
        sentCount: 0,
        failedCount: 0,
        skippedCount: 0,
        providers,
        results: []
      });
    }

    if (dryRun) {
      const preview = defaulters.map((d) => ({
        studentId: d.studentId,
        studentName: d.studentName,
        grade: d.grade,
        dueAmount: d.totalDue,
        recipient: channel === 'EMAIL' ? d.guardianEmail : d.phone,
        message: renderReminderTemplate(template, { ...d, dueAmount: d.totalDue, schoolName })
      }));
      return res.json({
        ok: true,
        tenantId: tid,
        channel,
        dryRun: true,
        matchedCount: defaulters.length,
        sentCount: 0,
        failedCount: 0,
        skippedCount: 0,
        providers,
        preview
      });
    }

    const batchId = `FREM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const actorRole = resolveUserRole(req) || 'owner';
    const actorName = safeStr(req.user?.fullName || req.headers['x-user-name'] || 'School Owner', 160);
    const cutoffIso = new Date(Date.now() - cooldownDays * 86400000).toISOString();
    const nowIso = new Date().toISOString();

    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    let unconfiguredFailures = 0;
    const results = [];

    const insertLogStmt = sqliteDb.prepare(`
      INSERT INTO local_school_fee_reminder_logs (
        id, tenant_id, batch_id, branch_id, wing_id, student_id, roll_no, student_name, grade,
        recipient, channel, due_amount, status, provider, provider_message_id,
        error_code, error_message, triggered_by, triggered_by_role, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const d of defaulters) {
      const recipient = safeStr(channel === 'EMAIL' ? d.guardianEmail : d.phone, 200);
      if (!recipient) {
        skippedCount += 1;
        results.push({ studentId: d.studentId, studentName: d.studentName, status: 'SKIPPED', reason: 'MISSING_CONTACT' });
        continue;
      }

      if (respectCooldown) {
        const recent = sqliteDb
          .prepare(`
            SELECT id FROM local_school_fee_reminder_logs
            WHERE tenant_id = ? AND student_id = ? AND channel = ? AND status = 'SENT' AND created_at >= ?
            LIMIT 1
          `)
          .get(tid, d.studentId, channel, cutoffIso);
        if (recent) {
          skippedCount += 1;
          results.push({ studentId: d.studentId, studentName: d.studentName, status: 'SKIPPED', reason: 'COOLDOWN_ACTIVE' });
          continue;
        }
      }

      const message = renderReminderTemplate(template, { ...d, dueAmount: d.totalDue, schoolName });
      const dispatch = await dispatchNotificationMessage({
        sqliteDb,
        db,
        channel,
        target: 'CUSTOMER',
        tenantId: tid,
        batchId,
        recipient,
        recipientName: d.guardianName || d.studentName,
        subject: `Fee Reminder — ${d.studentName} (${schoolName})`,
        message,
        category: 'SCHOOL_FEE_REMINDER',
        studentId: d.studentId,
        amount: d.totalDue
      });

      const logId = `FRL-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      if (dispatch.ok) {
        sentCount += 1;
        insertLogStmt.run(
          logId, tid, batchId, d.branchId, d.wingId, d.studentId, d.rollNo, d.studentName, d.grade,
          recipient, channel, d.totalDue, 'SENT',
          safeStr(dispatch.provider || dispatch.entry?.provider, 64),
          safeStr(dispatch.providerMessageId || dispatch.entry?.provider_message_id, 200),
          '', '', actorName, actorRole, nowIso
        );
        results.push({
          studentId: d.studentId,
          studentName: d.studentName,
          recipient,
          dueAmount: d.totalDue,
          status: 'SENT',
          provider: dispatch.provider || dispatch.entry?.provider || ''
        });
      } else {
        failedCount += 1;
        if (dispatch.code === 'PROVIDER_NOT_CONFIGURED' || dispatch.httpStatus === 503) {
          unconfiguredFailures += 1;
        }
        insertLogStmt.run(
          logId, tid, batchId, d.branchId, d.wingId, d.studentId, d.rollNo, d.studentName, d.grade,
          recipient, channel, d.totalDue, 'FAILED',
          safeStr(dispatch.provider || dispatch.entry?.provider, 64),
          '',
          safeStr(dispatch.code, 64),
          safeStr(dispatch.message, 300),
          actorName, actorRole, nowIso
        );
        results.push({
          studentId: d.studentId,
          studentName: d.studentName,
          recipient,
          dueAmount: d.totalDue,
          status: 'FAILED',
          error: dispatch.code || 'DELIVERY_FAILED',
          message: dispatch.message || 'Provider delivery failed.'
        });
      }
    }

    const summary = {
      batchId,
      channel,
      matchedCount: defaulters.length,
      sentCount,
      failedCount,
      skippedCount
    };

    try {
      sqliteDb
        .prepare(`
          INSERT INTO local_school_fee_reminder_schedules (
            tenant_id, channel, message_template, last_run_at, last_run_summary_json, updated_by, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id) DO UPDATE SET
            last_run_at = excluded.last_run_at,
            last_run_summary_json = excluded.last_run_summary_json,
            updated_at = excluded.updated_at
        `)
        .run(tid, channel, template, nowIso, JSON.stringify(summary), actorName, nowIso);
    } catch {}

    recordAudit(tid, {
      branchId: scope.writeBranchId || DEFAULT_BRANCH_ID,
      wingId: scope.writeWingId || DEFAULT_WING_ID,
      operatorName: actorName,
      operatorRole: actorRole,
      actionType: 'FEE_REMINDERS_DISPATCH',
      category: 'Finance',
      entityId: batchId,
      entityDescription: `Dispatched ${channel} fee reminders (${sentCount} sent, ${failedCount} failed, ${skippedCount} skipped)`,
      details: JSON.stringify(summary),
      severity: failedCount > 0 ? 'warning' : 'info'
    });

    const allUnconfigured = sentCount === 0 && failedCount > 0 && unconfiguredFailures === failedCount;
    const statusCode = allUnconfigured ? 503 : (sentCount === 0 && failedCount > 0 ? 502 : 200);
    res.status(statusCode).json({
      ok: sentCount > 0 || failedCount === 0,
      ...(allUnconfigured ? { error: 'PROVIDER_NOT_CONFIGURED', message: `${channel} provider credentials are not configured on the server.` } : {}),
      tenantId: tid,
      batchId,
      channel,
      matchedCount: defaulters.length,
      sentCount,
      failedCount,
      skippedCount,
      providers,
      results
    });
  });

  router.get('/fees/reminders/logs', allowRoles(financeRoles), (req, res) => {
    if (!requireDb(res)) return;
    ensureRolloverReminderTables(sqliteDb);
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);
    const limit = Math.min(500, Math.max(1, safeInt(req.query.limit, 100)));
    const rows = sqliteDb
      .prepare(`
        SELECT * FROM local_school_fee_reminder_logs
        WHERE tenant_id = ?${scopeSql.sql}
        ORDER BY created_at DESC LIMIT ?
      `)
      .all(tid, ...scopeSql.params, limit);

    res.json({
      ok: true,
      tenantId: tid,
      total: rows.length,
      logs: rows.map((r) => ({
        id: r.id,
        batchId: r.batch_id,
        branchId: r.branch_id,
        wingId: r.wing_id,
        studentId: r.student_id,
        rollNo: r.roll_no,
        studentName: r.student_name,
        grade: r.grade,
        recipient: r.recipient,
        channel: r.channel,
        dueAmount: Number(r.due_amount || 0),
        status: r.status,
        provider: r.provider || '',
        providerMessageId: r.provider_message_id || '',
        errorCode: r.error_code || '',
        errorMessage: r.error_message || '',
        triggeredBy: r.triggered_by || '',
        triggeredByRole: r.triggered_by_role || '',
        createdAt: r.created_at
      }))
    });
  });
}
