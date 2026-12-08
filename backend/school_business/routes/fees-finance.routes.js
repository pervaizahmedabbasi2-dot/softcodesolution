import { doc, setDoc, deleteDoc } from '../../auth_security/firebase_admin_db.js';
import { ROOT_TENANT_ID, DEFAULT_BRANCH_ID, DEFAULT_WING_ID, SCHOOL_FEE_RECONCILIATION } from '../models/school.seed.js';

export function registerFeesFinanceRoutes(router, ctx) {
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

  router.get('/fees', async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    let list = [];
    let totalTenantRows = 0;
    if (sqliteDb) {
      try {
        const cntRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_fees WHERE tenant_id = ?').get(tid);
        totalTenantRows = Number(cntRow?.cnt || 0);
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_fees WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params);
        list = rows.map((r) => mapFeeRow(r, tid, nameMaps));
      } catch {}
    }
    if (totalTenantRows === 0 && list.length === 0 && tid === ROOT_TENANT_ID) {
      const rawFees = getCollectionDocs ? await getCollectionDocs('school_fees', defaultFeesSeed) : defaultFeesSeed;
      list = rawFees
        .map((f) => {
          const branchId = f.branchId || f.branch_id || DEFAULT_BRANCH_ID;
          const wingId = f.wingId || f.wing_id || DEFAULT_WING_ID;
          return { ...f, branchId, branchName: nameMaps.branchName(branchId), wingId, wingName: nameMaps.wingName(wingId) };
        })
        .filter((f) => (!scope.branchFilter || f.branchId === scope.branchFilter) && (!scope.wingFilter || f.wingId === scope.wingFilter));
    }
    const iso = resolveRowIsolation(req, tid);
    if (iso.isStrictSelfStudentOrParent) {
      list = list.filter((f) => iso.isStudentAllowed(f.studentId, f.rollNo));
    } else if (iso.isStrictTeacher) {
      list = list.filter((f) => iso.isGradeAllowedForTeacher(f.grade));
    }
    res.json({ ok: true, tenantId: tid, fees: list });
  });

  router.post('/fees', rejectRestrictedRole(['student', 'parent']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const iso = resolveRowIsolation(req, tid);
    if (iso.isStrictTeacher) {
      return res.status(403).json({ ok: false, error: 'ROLE_FORBIDDEN', message: 'Teachers are not authorized to generate fee challans.' });
    }
    const nameMaps = getBranchWingNameMaps(tid);
    const f = req.body || {};
    const studentName = String(f.studentName || '').trim();
    if (!studentName) {
      return res.status(400).json({ ok: false, message: 'studentName is required to generate a fee challan.' });
    }
    const tuition = Number(f.tuition ?? 12000);
    const labFee = Number(f.labFee ?? 1500);
    const discount = Number(f.discount ?? 0);
    const computedTotal = (tuition + labFee) - discount;
    const total = f.total !== undefined ? Number(f.total) : computedTotal;
    if (!Number.isFinite(tuition) || tuition < 0 || !Number.isFinite(labFee) || labFee < 0 || !Number.isFinite(discount) || discount < 0 || !Number.isFinite(total) || total < 0) {
      return res.status(400).json({ ok: false, message: 'Fee amounts must be valid non-negative numbers.' });
    }

    const reqRole = resolveUserRole(req);
    const collectorRole = String(f.collectorRole || reqRole || 'owner').toLowerCase();
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;

    const newFee = {
      id: f.id || ('FEE-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90)),
      tenantId: tid,
      branchId,
      branchName: nameMaps.branchName(branchId),
      wingId,
      wingName: nameMaps.wingName(wingId),
      challanNo: f.challanNo || (`CHLN-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 90)}`),
      studentId: String(f.studentId || ''),
      studentName,
      rollNo: String(f.rollNo || 'SCH-GEN'),
      grade: String(f.grade || 'Grade 8'),
      month: String(f.month || 'Current Month'),
      tuition,
      labFee,
      discount,
      total,
      status: String(f.status || 'PENDING').toUpperCase(),
      paymentMode: String(f.paymentMode || ''),
      resourceReference: String(f.resourceReference || ''),
      collectedBy: String(f.collectedBy || (collectorRole === 'accountant' ? 'Accountant / Fee Desk' : '')),
      collectorRole,
      dueDate: String(f.dueDate || new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0]),
      paidDate: String(f.paidDate || '')
    };

    const encStudentName = enc(tid, newFee.studentName);
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO local_school_fees (
          id, tenant_id, branch_id, wing_id, challan_no, student_id, student_name, roll_no, grade, month, tuition, lab_fee,
          discount, total, status, payment_mode, resource_reference, collected_by, collector_role, due_date, paid_date, is_synced, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        newFee.id, tid, newFee.branchId, newFee.wingId, newFee.challanNo, newFee.studentId, encStudentName, newFee.rollNo, newFee.grade,
        newFee.month, newFee.tuition, newFee.labFee, newFee.discount, newFee.total, newFee.status,
        newFee.paymentMode, newFee.resourceReference, newFee.collectedBy, newFee.collectorRole, newFee.dueDate, newFee.paidDate,
        new Date().toISOString()
      );
      if (collectorRole === 'accountant') {
        recordAudit(tid, {
          branchId: newFee.branchId,
          wingId: newFee.wingId,
          operatorName: newFee.collectedBy || 'Accountant / Fee Clerk',
          operatorRole: 'Accountant / Fee Clerk',
          actionType: 'Fee Challan Generated',
          category: 'Financial',
          entityId: newFee.challanNo,
          entityDescription: `${newFee.studentName} (${newFee.grade}) — ${newFee.month}`,
          details: `Fee challan #${newFee.challanNo} generated for PKR ${newFee.total}. Due: ${newFee.dueDate}.`,
          severity: 'Normal Audit',
          verifiedBy: 'Pending Collection / Owner Oversight'
        });
      }
    }

    if (db) {
      setDoc(doc(db, 'school_fees', newFee.id), {
        ...newFee,
        tenant_id: tid,
        studentName: encStudentName,
        is_synced: 1,
        synced_at: new Date().toISOString()
      }).then(() => {
        if (sqliteDb) {
          try { sqliteDb.prepare('UPDATE local_school_fees SET is_synced = 1 WHERE id = ? AND tenant_id = ?').run(newFee.id, tid); } catch {}
        }
      }).catch(() => {});
    }

    res.status(201).json({ ok: true, message: 'Fee challan recorded in SQLite & synced to Cloud', fee: newFee });
  });

  router.post('/fees/bulk-generate', rejectRestrictedRole(['student', 'parent']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const iso = resolveRowIsolation(req, tid);
    if (iso.isStrictTeacher) {
      return res.status(403).json({ ok: false, error: 'ROLE_FORBIDDEN', message: 'Teachers are not authorized to bulk-generate fee challans.' });
    }
    const nameMaps = getBranchWingNameMaps(tid);
    const body = req.body || {};
    const month = body.month || 'April 2026';
    const dueDate = body.dueDate;
    const baseTuition = Number(body.baseTuition ?? body.tuition ?? 18000);
    const labFee = Number(body.labFee ?? 1500);
    const grades = Array.isArray(body.grades)
      ? body.grades
      : (body.grade && body.grade !== 'All Classes' ? [body.grade] : undefined);
    if (Number(baseTuition) < 0 || Number(labFee) < 0) {
      return res.status(400).json({ ok: false, message: 'Base tuition and lab fee must be non-negative.' });
    }

    let targetStudents = [];
    let totalTenantStudents = 0;
    if (sqliteDb) {
      const cntRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_students WHERE tenant_id = ?').get(tid);
      totalTenantStudents = Number(cntRow?.cnt || 0);
      const scopeSql = buildScopeSql(scope);
      const rows = sqliteDb.prepare(`SELECT * FROM local_school_students WHERE tenant_id = ?${scopeSql.sql}`).all(tid, ...scopeSql.params);
      targetStudents = rows
        .map((r) => mapStudentRow(r, tid, nameMaps))
        .filter((s) => !String(s.status || '').includes('ALUMNI') && (!Array.isArray(grades) || grades.length === 0 || grades.some((g) => s.grade.includes(g) || g === s.grade)));
    }
    if (totalTenantStudents === 0 && targetStudents.length === 0 && tid === ROOT_TENANT_ID) {
      targetStudents = defaultStudentsSeed
        .map((s) => ({ ...s, branchId: s.branchId || DEFAULT_BRANCH_ID, wingId: s.wingId || DEFAULT_WING_ID }))
        .filter((s) => (!scope.branchFilter || s.branchId === scope.branchFilter) && (!scope.wingFilter || s.wingId === scope.wingFilter))
        .filter((s) => !Array.isArray(grades) || grades.length === 0 || grades.some((g) => s.grade.includes(g) || g === s.grade));
    }

    const resolvedDue = dueDate || new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0];
    const generated = [];
    const reqRole = resolveUserRole(req) || 'accountant';

    for (const st of targetStudents) {
      const exists = sqliteDb
        ? sqliteDb.prepare('SELECT id FROM local_school_fees WHERE tenant_id = ? AND roll_no = ? AND month = ?').get(tid, st.rollNo, month)
        : null;
      if (!exists) {
        const tuitionAmt = Number(st.feeAmount || baseTuition);
        const labAmt = Number(labFee);
        const total = tuitionAmt + labAmt;
        const stBranchId = st.branchId || scope.writeBranchId;
        const stWingId = st.wingId || scope.writeWingId;
        const challan = {
          id: 'FEE-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900),
          tenantId: tid,
          branchId: stBranchId,
          branchName: nameMaps.branchName(stBranchId),
          wingId: stWingId,
          wingName: nameMaps.wingName(stWingId),
          challanNo: 'CHLN-' + month.replace(/\s+/g, '').substring(0, 4).toUpperCase() + '-' + Math.floor(1000 + Math.random() * 9000),
          studentId: st.id,
          studentName: st.fullName,
          rollNo: st.rollNo,
          grade: st.grade,
          month,
          tuition: tuitionAmt,
          labFee: labAmt,
          discount: 0,
          total,
          paidAmount: 0,
          status: 'PENDING',
          collectorRole: reqRole,
          dueDate: resolvedDue
        };
        const encName = enc(tid, challan.studentName);
        if (sqliteDb) {
          sqliteDb.prepare(`
            INSERT INTO local_school_fees (
              id, tenant_id, branch_id, wing_id, challan_no, student_id, student_name, roll_no, grade, month,
              tuition, lab_fee, discount, total, paid_amount, status, collector_role, due_date, is_synced, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0, ?)
          `).run(
            challan.id, tid, challan.branchId, challan.wingId, challan.challanNo, challan.studentId, encName, challan.rollNo, challan.grade,
            challan.month, challan.tuition, challan.labFee, 0, challan.total, 'PENDING', challan.collectorRole, resolvedDue,
            new Date().toISOString()
          );
        }
        generated.push(challan);
        if (db) {
          try { setDoc(doc(db, 'school_fees', challan.id), { ...challan, tenant_id: tid, studentName: encName }); } catch {}
        }
      }
    }

    if (generated.length > 0) {
      recordAudit(tid, {
        branchId: scope.writeBranchId,
        wingId: scope.writeWingId,
        operatorName: reqRole === 'accountant' ? 'Accountant / Fee Clerk' : 'Admin Desk',
        operatorRole: reqRole === 'accountant' ? 'Accountant / Fee Clerk' : 'Principal',
        actionType: 'Bulk Challan Generation',
        category: 'Financial',
        entityId: month,
        entityDescription: `Generated ${generated.length} bulk challans for ${month}`,
        details: `Bulk challans issued for grades: ${Array.isArray(grades) && grades.length ? grades.join(', ') : 'All Grades'}.`,
        severity: 'Normal Audit'
      });
    }

    res.json({
      ok: true,
      message: `Bulk generation complete: ${generated.length} fee challan(s) created for ${month}.`,
      count: generated.length,
      challans: generated,
      generated
    });
  });

  router.post('/fees/collect', rejectRestrictedRole(['student', 'parent', 'teacher']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const body = req.body || {};
    const {
      id,
      studentId,
      studentName,
      rollNo = 'SCH-GEN',
      grade = 'Campus',
      month = 'Current Session Fee',
      amount,
      receiptNo,
      challanNo,
      paymentMode = body.paymentMethod || 'Cash Counter',
      resourceReference = '',
      collectedBy = 'Accounts Desk',
      partialPayment = false,
      notes = ''
    } = body;
    const reqRole = resolveUserRole(req);
    const collectorRole = String(reqRole || body.collectorRole || (String(collectedBy).toLowerCase().includes('principal') ? 'principal' : 'accountant')).toLowerCase();
    const paidDate = new Date().toISOString().split('T')[0];
    const numPaidNow = Number(amount || 0);

    let updatedFee = null;
    if (sqliteDb && id) {
      const row = sqliteDb.prepare('SELECT * FROM local_school_fees WHERE id = ? AND tenant_id = ?').get(id, tid);
      if (row) {
        const scopeErr = assertRecordScopeAllowed(scope, row);
        if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
        const totalDue = Number(row.total || 0);
        const previouslyPaid = Number(row.paid_amount || 0);
        const appliedPay = numPaidNow > 0 ? numPaidNow : Math.max(0, totalDue - previouslyPaid);
        const cumulativePaid = Math.min(totalDue > 0 ? totalDue : appliedPay, previouslyPaid + appliedPay);
        const nextStatus = (partialPayment && totalDue > 0 && cumulativePaid < totalDue) ? 'PARTIAL' : 'PAID';
        sqliteDb.prepare(`
          UPDATE local_school_fees
          SET status = ?, paid_amount = ?, paid_date = ?, payment_mode = ?, resource_reference = ?, collected_by = ?, collector_role = ?, notes = ?, is_synced = 0
          WHERE id = ? AND tenant_id = ?
        `).run(nextStatus, cumulativePaid, paidDate, paymentMode, resourceReference, collectedBy, collectorRole, String(notes || ''), id, tid);
        updatedFee = mapFeeRow(sqliteDb.prepare('SELECT * FROM local_school_fees WHERE id = ? AND tenant_id = ?').get(id, tid), tid, nameMaps);
      }
    }

    if (sqliteDb && studentId && !updatedFee) {
      const targetStuRow = sqliteDb.prepare('SELECT id, branch_id, wing_id FROM local_school_students WHERE id = ? AND tenant_id = ?').get(studentId, tid);
      if (targetStuRow) {
        const scopeErr = assertRecordScopeAllowed(scope, targetStuRow);
        if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
      }
    }

    if (sqliteDb && !updatedFee && studentName && numPaidNow > 0) {
      const feeId = 'FEE-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90);
      const resolvedChallanNo = String(challanNo || receiptNo || (`REC-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`));
      const encStuName = enc(tid, String(studentName).trim());
      const feeStatus = partialPayment ? 'PARTIAL' : 'PAID';
      sqliteDb.prepare(`
        INSERT INTO local_school_fees (
          id, tenant_id, branch_id, wing_id, challan_no, student_id, student_name, roll_no, grade, month, tuition, lab_fee,
          discount, total, paid_amount, status, payment_mode, resource_reference, collected_by, collector_role, notes, due_date, paid_date, is_synced, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        feeId, tid, scope.writeBranchId, scope.writeWingId, resolvedChallanNo, String(studentId || ''), encStuName, String(rollNo), String(grade),
        String(month), numPaidNow, numPaidNow, numPaidNow, feeStatus, String(paymentMode), String(resourceReference),
        String(collectedBy), collectorRole, String(notes || ''), paidDate, paidDate, new Date().toISOString()
      );
      updatedFee = mapFeeRow(sqliteDb.prepare('SELECT * FROM local_school_fees WHERE id = ? AND tenant_id = ?').get(feeId, tid), tid, nameMaps);
    }

    const targetStdId = studentId || updatedFee?.studentId;
    if (sqliteDb && targetStdId) {
      const stRow = sqliteDb.prepare('SELECT due_bakaya, fee_amount, branch_id, wing_id FROM local_school_students WHERE id = ? AND tenant_id = ?').get(targetStdId, tid);
      if (stRow) {
        const scopeErr = assertRecordScopeAllowed(scope, stRow);
        if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
        const currentDue = Number(stRow.due_bakaya ?? stRow.fee_amount ?? 0);
        if (partialPayment && numPaidNow > 0) {
          const remaining = Math.max(0, currentDue - numPaidNow);
          const nextStudentStatus = remaining === 0 ? 'PAID' : 'PARTIAL';
          sqliteDb.prepare('UPDATE local_school_students SET fee_status = ?, due_bakaya = ?, is_synced = 0 WHERE id = ? AND tenant_id = ?')
            .run(nextStudentStatus, remaining, targetStdId, tid);
        } else {
          sqliteDb.prepare("UPDATE local_school_students SET fee_status = 'PAID', due_bakaya = 0, is_synced = 0 WHERE id = ? AND tenant_id = ?")
            .run(targetStdId, tid);
        }
      }
    }

    if (updatedFee) {
      recordAudit(tid, {
        branchId: updatedFee.branchId,
        wingId: updatedFee.wingId,
        operatorName: collectedBy || (collectorRole === 'accountant' ? 'Accountant / Fee Clerk' : 'Principal Office'),
        operatorRole: collectorRole === 'accountant' ? 'Accountant / Fee Clerk' : (collectorRole === 'principal' ? 'Principal' : 'School Owner'),
        actionType: updatedFee.status === 'PARTIAL' ? 'Partial Fee Installment Collected' : 'Fee Receipt Collected',
        category: 'Financial',
        entityId: updatedFee.challanNo || updatedFee.id,
        entityDescription: `${updatedFee.studentName} (${updatedFee.grade})`,
        details: `Collected PKR ${numPaidNow > 0 ? numPaidNow : updatedFee.total} via ${paymentMode}${resourceReference ? ' (Ref: ' + resourceReference + ')' : ''} [${updatedFee.status} · Collector: ${collectorRole.toUpperCase()}].`,
        severity: 'Normal Audit',
        verifiedBy: collectorRole === 'accountant' ? 'Pending Owner Daily Closing' : 'Principal / Owner Desk'
      });
    }

    if (updatedFee && db) {
      try {
        await setDoc(doc(db, 'school_fees', updatedFee.id), {
          ...updatedFee,
          tenant_id: tid,
          studentName: enc(tid, updatedFee.studentName),
          is_synced: 1,
          synced_at: new Date().toISOString()
        }, { merge: true });
      } catch {}
    }

    res.json({
      ok: true,
      message: updatedFee ? `Fee collected for ${updatedFee.studentName}` : 'Fee status updated to PAID',
      fee: updatedFee
    });
  });

  router.delete('/fees/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT * FROM local_school_fees WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Fee challan not found for this tenant' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('DELETE FROM local_school_fees WHERE id = ? AND tenant_id = ?').run(id, tid);
    recordAudit(tid, {
      branchId: row.branch_id || scope.writeBranchId,
      wingId: row.wing_id || scope.writeWingId,
      actionType: 'Fee Voucher Deletion',
      category: 'Financial',
      entityId: row.challan_no || id,
      entityDescription: `Voided fee voucher for ${dec(tid, row.student_name)}`,
      severity: 'Compliance Flag'
    });
    res.json({ ok: true, id });
  });

  const mapReconciliationRow = (r, nameMaps = null) => {
    const branchId = r.branch_id || DEFAULT_BRANCH_ID;
    const wingId = r.wing_id || DEFAULT_WING_ID;
    return {
      id: r.id,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : undefined,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : undefined,
      date: r.date,
      counterCashReceived: Number(r.counter_cash || 0),
      bankDepositedMeezan: Number(r.bank_meezan || 0),
      bankDepositedHBL: Number(r.bank_hbl || 0),
      onlineDigitalKuickPay: Number(r.online_digital || 0),
      totalSystemBilled: Number(r.total_billed || 0),
      actualCollected: Number(r.actual_collected || 0),
      varianceAmount: Number(r.variance_amount || 0),
      reconciliationStatus: r.status || 'Balanced & Cleared',
      cashierName: r.cashier_name || 'Accountant / Fee Clerk',
      verifiedByAuditor: r.verified_by_auditor || 'Pending Owner Review',
      submittedByRole: r.submitted_by_role || 'accountant',
      principalCollected: Number(r.principal_collected || 0),
      accountantCollected: Number(r.accountant_collected || 0),
      onlineCollected: Number(r.online_collected || 0),
      openingVaultCash: Number(r.opening_vault_cash || 0),
      pettyExpenses: Number(r.petty_expenses || 0),
      closingVaultCash: Number(r.closing_vault_cash || 0),
      bankDepositSlipNo: r.bank_deposit_slip_no || '',
      ownerApprovalStatus: r.owner_approval_status || 'Pending Owner Review',
      ownerRemarks: r.owner_remarks || '',
      approvedBy: r.approved_by || '',
      approvedAt: r.approved_at || '',
      notes: r.notes || ''
    };
  };

  router.get('/reconciliation', rejectRestrictedRole(['student', 'parent', 'teacher']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    let reconciliations = [];
    let totalTenantRows = 0;
    if (sqliteDb) {
      try {
        const cntRow = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_reconciliation WHERE tenant_id = ?').get(tid);
        totalTenantRows = Number(cntRow?.cnt || 0);
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_reconciliation WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC LIMIT 100`).all(tid, ...scopeSql.params);
        reconciliations = rows.map((r) => mapReconciliationRow(r, nameMaps));
      } catch {}
    }
    if (totalTenantRows === 0 && tid === ROOT_TENANT_ID) {
      reconciliations = SCHOOL_FEE_RECONCILIATION.map((rec) => ({
        ...rec,
        branchId: rec.branchId || DEFAULT_BRANCH_ID,
        branchName: nameMaps.branchName(rec.branchId || DEFAULT_BRANCH_ID),
        wingId: rec.wingId || DEFAULT_WING_ID,
        wingName: nameMaps.wingName(rec.wingId || DEFAULT_WING_ID),
        submittedByRole: 'accountant',
        ownerApprovalStatus: 'Verified & Approved by Owner',
        approvedBy: 'School Owner Executive'
      })).filter((rec) => {
        if (scope.branchFilter && rec.branchId !== scope.branchFilter) return false;
        if (scope.wingFilter && rec.wingId !== scope.wingFilter) return false;
        return true;
      });
    }
    res.json({ ok: true, tenantId: tid, reconciliations });
  });

  router.post('/reconciliation', rejectRestrictedRole(['student', 'parent', 'teacher']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const r = req.body || {};
    const counterCashReceived = Number(r.counterCashReceived || 0);
    const bankDepositedMeezan = Number(r.bankDepositedMeezan || 0);
    const bankDepositedHBL = Number(r.bankDepositedHBL || 0);
    const onlineDigitalKuickPay = Number(r.onlineDigitalKuickPay || 0);
    const openingVaultCash = Number(r.openingVaultCash || 0);
    const pettyExpenses = Number(r.pettyExpenses || 0);
    const principalCollected = Number(r.principalCollected || 0);
    const onlineCollected = Number(r.onlineCollected || 0);
    const totalSystemBilled = Number(r.totalSystemBilled ?? (counterCashReceived + bankDepositedMeezan + bankDepositedHBL + onlineDigitalKuickPay));
    if ([counterCashReceived, bankDepositedMeezan, bankDepositedHBL, onlineDigitalKuickPay, totalSystemBilled, openingVaultCash, pettyExpenses].some((v) => !Number.isFinite(v) || v < 0)) {
      return res.status(400).json({ ok: false, message: 'Reconciliation amounts must be non-negative.' });
    }
    const actualCollected = counterCashReceived + bankDepositedMeezan + bankDepositedHBL + onlineDigitalKuickPay;
    const varianceAmount = actualCollected - totalSystemBilled;
    const accountantCollected = Number(r.accountantCollected ?? actualCollected);
    const closingVaultCash = Number(r.closingVaultCash ?? Math.max(0, openingVaultCash + counterCashReceived - pettyExpenses));
    const reqRole = resolveUserRole(req);
    const submittedByRole = String(reqRole || r.submittedByRole || 'accountant').toLowerCase();
    const isOwnerOrPrincipalSubmitter = OWNER_ROLES.has(submittedByRole) || submittedByRole === 'principal';
    const isAccountantSubmission = !isOwnerOrPrincipalSubmitter;
    const ownerApprovalStatus = isAccountantSubmission
      ? 'Pending Owner Review'
      : String(r.ownerApprovalStatus || 'Verified & Approved by Owner');
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;

    const newRec = {
      id: r.id || ('DCL-' + Date.now()),
      branchId,
      branchName: String(r.branchName || nameMaps.branchName(branchId)),
      wingId,
      wingName: String(r.wingName || nameMaps.wingName(wingId)),
      date: String(r.date || new Date().toISOString().split('T')[0]),
      counterCashReceived,
      bankDepositedMeezan,
      bankDepositedHBL,
      onlineDigitalKuickPay,
      totalSystemBilled,
      actualCollected,
      varianceAmount,
      reconciliationStatus: varianceAmount === 0 ? 'Balanced & Cleared' : (varianceAmount > 0 ? 'Surplus Recorded' : 'Audit Deficit Flagged'),
      cashierName: String(r.cashierName || (isAccountantSubmission ? 'Muhammad Rizwan (Accountant / Fee Clerk)' : 'Accounts Desk')),
      verifiedByAuditor: String(r.verifiedByAuditor || (isAccountantSubmission ? 'Pending School Owner Review' : 'School Owner Executive')),
      submittedByRole,
      principalCollected,
      accountantCollected,
      onlineCollected,
      openingVaultCash,
      pettyExpenses,
      closingVaultCash,
      bankDepositSlipNo: String(r.bankDepositSlipNo || ''),
      ownerApprovalStatus,
      ownerRemarks: String(r.ownerRemarks || ''),
      approvedBy: isAccountantSubmission ? '' : String(r.approvedBy || 'School Owner Executive'),
      approvedAt: isAccountantSubmission ? '' : new Date().toISOString(),
      notes: String(r.notes || 'Daily Cash & Bank Closing submitted for Owner review.')
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_reconciliation
        (
          id, tenant_id, branch_id, wing_id, date, counter_cash, bank_meezan, bank_hbl, online_digital,
          total_billed, actual_collected, variance_amount, status, cashier_name, verified_by_auditor,
          submitted_by_role, principal_collected, accountant_collected, online_collected,
          opening_vault_cash, petty_expenses, closing_vault_cash, bank_deposit_slip_no,
          owner_approval_status, owner_remarks, approved_by, approved_at, notes
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        newRec.id, tid, branchId, wingId, newRec.date, counterCashReceived, bankDepositedMeezan, bankDepositedHBL,
        onlineDigitalKuickPay, totalSystemBilled, actualCollected, varianceAmount,
        newRec.reconciliationStatus, newRec.cashierName, newRec.verifiedByAuditor,
        newRec.submittedByRole, principalCollected, accountantCollected, onlineCollected,
        openingVaultCash, pettyExpenses, closingVaultCash, newRec.bankDepositSlipNo,
        newRec.ownerApprovalStatus, newRec.ownerRemarks, newRec.approvedBy, newRec.approvedAt, newRec.notes
      );

      recordAudit(tid, {
        branchId,
        wingId,
        operatorName: newRec.cashierName,
        operatorRole: isAccountantSubmission ? 'Accountant / Fee Clerk' : 'Accounts Controller',
        actionType: 'Daily Closing Submission',
        category: 'Financial',
        entityId: newRec.id,
        entityDescription: `Daily Closing (${newRec.date}) — PKR ${actualCollected.toLocaleString()}`,
        details: `Cash: PKR ${counterCashReceived.toLocaleString()}, Meezan: PKR ${bankDepositedMeezan.toLocaleString()}, HBL: PKR ${bankDepositedHBL.toLocaleString()}, Digital: PKR ${onlineDigitalKuickPay.toLocaleString()}. Principal Desk: PKR ${principalCollected.toLocaleString()}. Status: ${newRec.ownerApprovalStatus}.`,
        severity: varianceAmount === 0 ? 'Normal Audit' : 'Compliance Flag',
        verifiedBy: newRec.verifiedByAuditor
      });
    }

    if (db) {
      try {
        await setDoc(doc(db, 'school_reconciliations', newRec.id), {
          ...newRec,
          tenant_id: tid,
          synced_at: new Date().toISOString()
        }, { merge: true });
      } catch {}
    }

    res.status(201).json({ ok: true, reconciliation: newRec });
  });

  router.put('/reconciliation/:id/verify', rejectRestrictedRole(['student', 'parent', 'teacher', 'accountant']), async (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    const b = req.body || {};
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });

    const row = sqliteDb.prepare('SELECT * FROM local_school_reconciliation WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Daily Closing / Reconciliation record not found' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });

    const ownerApprovalStatus = String(b.ownerApprovalStatus || 'Verified & Approved by Owner');
    const ownerRemarks = String(b.ownerRemarks || (ownerApprovalStatus.includes('Flag') ? 'Flagged by School Owner for counter review.' : 'Verified and approved by School Owner.'));
    const approvedBy = String(b.approvedBy || 'School Owner Executive');
    const approvedAt = new Date().toISOString();
    const verifiedByAuditor = ownerApprovalStatus.includes('Flag')
      ? `Flagged by ${approvedBy}`
      : `${approvedBy} (Verified)`;

    sqliteDb.prepare(`
      UPDATE local_school_reconciliation
      SET owner_approval_status = ?, owner_remarks = ?, approved_by = ?, approved_at = ?, verified_by_auditor = ?
      WHERE id = ? AND tenant_id = ?
    `).run(ownerApprovalStatus, ownerRemarks, approvedBy, approvedAt, verifiedByAuditor, id, tid);

    const nameMaps = getBranchWingNameMaps(tid);
    const updated = mapReconciliationRow(
      sqliteDb.prepare('SELECT * FROM local_school_reconciliation WHERE id = ? AND tenant_id = ?').get(id, tid),
      nameMaps
    );

    recordAudit(tid, {
      branchId: updated.branchId,
      wingId: updated.wingId,
      operatorName: approvedBy,
      operatorRole: 'School Owner',
      actionType: 'Owner Daily Closing Oversight',
      category: 'Financial',
      entityId: updated.id,
      entityDescription: `${ownerApprovalStatus} — ${updated.date}`,
      details: `Owner reviewed Accountant Daily Closing (${updated.cashierName}) totaling PKR ${updated.actualCollected.toLocaleString()}. Remarks: ${ownerRemarks}`,
      severity: ownerApprovalStatus.includes('Flag') ? 'Compliance Flag' : 'Normal Audit',
      verifiedBy: approvedBy
    });

    if (db) {
      try {
        await setDoc(doc(db, 'school_reconciliations', updated.id), {
          ...updated,
          tenant_id: tid,
          synced_at: approvedAt
        }, { merge: true });
      } catch {}
    }

    res.json({ ok: true, reconciliation: updated });
  });

  const mapPettyVoucherRow = (v, nameMaps = null) => {
    const branchId = v.branch_id || DEFAULT_BRANCH_ID;
    const wingId = v.wing_id || DEFAULT_WING_ID;
    return {
      id: v.id,
      tenantId: v.tenant_id,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : undefined,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : undefined,
      voucherNo: v.voucher_no,
      date: v.date,
      category: v.category || 'Stationery & Office',
      description: v.description,
      amount: Number(v.amount || 0),
      paidTo: v.paid_to || 'Campus Vendor',
      recordedBy: v.recorded_by || 'Accountant / Fee Clerk',
      collectorRole: v.collector_role || 'accountant',
      closingId: v.closing_id || ''
    };
  };

  router.get('/petty-vouchers', rejectRestrictedRole(['student', 'parent', 'teacher']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    let vouchers = [];
    if (sqliteDb) {
      try {
        const scopeSql = buildScopeSql(scope);
        const rows = sqliteDb.prepare(`SELECT * FROM local_school_petty_vouchers WHERE tenant_id = ?${scopeSql.sql} ORDER BY date DESC, created_at DESC LIMIT 200`).all(tid, ...scopeSql.params);
        vouchers = rows.map((r) => mapPettyVoucherRow(r, nameMaps));
      } catch {}
    }
    res.json({ ok: true, tenantId: tid, vouchers });
  });

  router.post('/petty-vouchers', rejectRestrictedRole(['student', 'parent', 'teacher']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const nameMaps = getBranchWingNameMaps(tid);
    const b = req.body || {};
    const description = String(b.description || '').trim();
    const amount = Number(b.amount || 0);
    if (!description || !Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ ok: false, message: 'Voucher description and positive amount are required.' });
    }
    const reqRole = resolveUserRole(req) || 'accountant';
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;
    const voucher = {
      id: b.id || ('PV-' + Date.now() + '-' + Math.floor(10 + Math.random() * 90)),
      tenantId: tid,
      branchId,
      branchName: String(b.branchName || nameMaps.branchName(branchId)),
      wingId,
      wingName: String(b.wingName || nameMaps.wingName(wingId)),
      voucherNo: String(b.voucherNo || ('PCV-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000))),
      date: String(b.date || new Date().toISOString().split('T')[0]),
      category: String(b.category || 'Stationery & Supplies'),
      description,
      amount,
      paidTo: String(b.paidTo || 'Cash Counter Vendor'),
      recordedBy: String(b.recordedBy || (reqRole === 'accountant' ? 'Muhammad Rizwan (Fee Clerk)' : 'Accounts Office')),
      collectorRole: reqRole,
      closingId: String(b.closingId || '')
    };

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT OR REPLACE INTO local_school_petty_vouchers
        (id, tenant_id, branch_id, wing_id, voucher_no, date, category, description, amount, paid_to, recorded_by, collector_role, closing_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        voucher.id, tid, branchId, wingId, voucher.voucherNo, voucher.date, voucher.category, voucher.description,
        voucher.amount, voucher.paidTo, voucher.recordedBy, voucher.collectorRole, voucher.closingId,
        new Date().toISOString()
      );
      recordAudit(tid, {
        branchId,
        wingId,
        operatorName: voucher.recordedBy,
        operatorRole: reqRole === 'accountant' ? 'Accountant / Fee Clerk' : 'Accounts Office',
        actionType: 'Petty Cash Voucher Logged',
        category: 'Financial',
        entityId: voucher.voucherNo,
        entityDescription: `${voucher.category}: ${voucher.description}`,
        details: `Disbursed PKR ${voucher.amount.toLocaleString()} to ${voucher.paidTo} (${voucher.date}).`,
        severity: 'Normal Audit',
        verifiedBy: 'Owner Daily Closing Oversight'
      });
    }
    res.status(201).json({ ok: true, voucher });
  });

  router.delete('/petty-vouchers/:id', rejectRestrictedRole(['student', 'parent', 'teacher']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const id = req.params.id;
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const row = sqliteDb.prepare('SELECT * FROM local_school_petty_vouchers WHERE id = ? AND tenant_id = ?').get(id, tid);
    if (!row) return res.status(404).json({ ok: false, message: 'Petty cash voucher not found.' });
    const scopeErr = assertRecordScopeAllowed(scope, row);
    if (scopeErr) return res.status(scopeErr.status).json({ ok: false, error: scopeErr.error, message: scopeErr.message });
    sqliteDb.prepare('DELETE FROM local_school_petty_vouchers WHERE id = ? AND tenant_id = ?').run(id, tid);
    res.json({ ok: true, id });
  });

  router.get('/finance/monitoring', rejectRestrictedRole(['student', 'parent']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const iso = resolveRowIsolation(req, tid);
    if (iso.isStrictTeacher) {
      return res.status(403).json({ ok: false, error: 'ROLE_FORBIDDEN', message: 'Teachers are not authorized to view campus-wide finance monitoring.' });
    }
    const nameMaps = getBranchWingNameMaps(tid);
    const daysParam = Math.min(90, Math.max(7, Number(req.query?.days || 14)));
    let fees = [];
    let students = [];
    let reconciliations = [];
    let pettyVouchers = [];
    let teachers = [];
    let totalTenantFees = 0;
    let totalTenantStudents = 0;

    if (sqliteDb) {
      try {
        totalTenantFees = Number(sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_fees WHERE tenant_id = ?').get(tid)?.cnt || 0);
        totalTenantStudents = Number(sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_students WHERE tenant_id = ?').get(tid)?.cnt || 0);
        const scopeSql = buildScopeSql(scope);
        fees = sqliteDb.prepare(`SELECT * FROM local_school_fees WHERE tenant_id = ?${scopeSql.sql} ORDER BY created_at DESC`).all(tid, ...scopeSql.params).map((r) => mapFeeRow(r, tid, nameMaps));
        students = sqliteDb.prepare(`SELECT * FROM local_school_students WHERE tenant_id = ?${scopeSql.sql}`).all(tid, ...scopeSql.params).map((r) => mapStudentRow(r, tid, nameMaps));
        reconciliations = sqliteDb.prepare(`SELECT * FROM local_school_reconciliation WHERE tenant_id = ?${scopeSql.sql} ORDER BY date DESC, created_at DESC LIMIT 100`).all(tid, ...scopeSql.params).map((r) => mapReconciliationRow(r, nameMaps));
        pettyVouchers = sqliteDb.prepare(`SELECT * FROM local_school_petty_vouchers WHERE tenant_id = ?${scopeSql.sql} ORDER BY date DESC, created_at DESC LIMIT 200`).all(tid, ...scopeSql.params).map((r) => mapPettyVoucherRow(r, nameMaps));
        teachers = sqliteDb.prepare(`SELECT * FROM local_school_teachers WHERE tenant_id = ?${scopeSql.sql}`).all(tid, ...scopeSql.params);
      } catch {}
    }

    if (totalTenantFees === 0 && totalTenantStudents === 0 && tid === ROOT_TENANT_ID) {
      const seedMatchesScope = (item) => {
        const bId = item.branchId || DEFAULT_BRANCH_ID;
        const wId = item.wingId || DEFAULT_WING_ID;
        if (scope.branchFilter && bId !== scope.branchFilter) return false;
        if (scope.wingFilter && wId !== scope.wingFilter) return false;
        return true;
      };
      fees = defaultFeesSeed.filter(seedMatchesScope);
      students = defaultStudentsSeed.filter(seedMatchesScope);
      reconciliations = SCHOOL_FEE_RECONCILIATION.filter(seedMatchesScope);
    }

    const paidFees = fees.filter((f) => String(f.status).toUpperCase() === 'PAID' || String(f.status).toUpperCase() === 'PARTIAL');
    let accountantCollected = 0;
    let accountantReceiptsCount = 0;
    let principalCollected = 0;
    let principalReceiptsCount = 0;
    let ownerOnlineCollected = 0;
    let ownerReceiptsCount = 0;

    let cashInflow = 0;
    let bankMeezanInflow = 0;
    let bankHblInflow = 0;
    let digitalInflow = 0;

    for (const f of paidFees) {
      const amt = Number(f.status === 'PARTIAL' ? (f.paidAmount || 0) : (f.paidAmount || f.total || 0));
      const role = String(f.collectorRole || '').toLowerCase();
      const by = String(f.collectedBy || '').toLowerCase();
      if (role === 'accountant' || by.includes('accountant') || by.includes('fee clerk')) {
        accountantCollected += amt;
        accountantReceiptsCount++;
      } else if (role === 'principal' || by.includes('principal')) {
        principalCollected += amt;
        principalReceiptsCount++;
      } else {
        ownerOnlineCollected += amt;
        ownerReceiptsCount++;
      }

      const mode = String(f.paymentMode || '').toLowerCase();
      if (mode.includes('meezan')) bankMeezanInflow += amt;
      else if (mode.includes('hbl')) bankHblInflow += amt;
      else if (mode.includes('jazz') || mode.includes('easy') || mode.includes('kuick') || mode.includes('1bill') || mode.includes('1link') || mode.includes('raast') || mode.includes('sadapay') || mode.includes('nayapay') || mode.includes('online') || mode.includes('gateway')) digitalInflow += amt;
      else cashInflow += amt;
    }

    const pettyVouchersTotal = pettyVouchers.reduce((s, v) => s + Number(v.amount || 0), 0);
    const closingPettyTotal = reconciliations.reduce((s, r) => s + Number(r.pettyExpenses || 0), 0);
    const pettyExpensesOutflow = Math.max(pettyVouchersTotal, closingPettyTotal);
    const staffPayrollOutflow = teachers.filter((t) => String(t.salary_status || '').toLowerCase() === 'paid').reduce((s, t) => s + Number(t.basic_salary || 0), 0);
    const grossRevenue = accountantCollected + principalCollected + ownerOnlineCollected;
    const latestClosing = reconciliations[0] || null;
    const openingVaultCash = Number(latestClosing?.openingVaultCash || 0);
    const netCashPosition = openingVaultCash + grossRevenue - pettyExpensesOutflow;

    const gradeDuesMap = new Map();
    let totalDueBakaya = 0;
    let defaulterStudentsCount = 0;
    for (const st of students) {
      const due = Number(st.dueBakaya || 0);
      if (due > 0 || String(st.feeStatus).toUpperCase() === 'PENDING' || String(st.feeStatus).toUpperCase() === 'OVERDUE' || String(st.feeStatus).toUpperCase() === 'PARTIAL') {
        const effectiveDue = due > 0 ? due : Number(st.feeAmount || 0);
        if (effectiveDue > 0) {
          defaulterStudentsCount++;
          totalDueBakaya += effectiveDue;
          const g = st.grade || 'Campus';
          const prev = gradeDuesMap.get(g) || { grade: g, dueAmount: 0, studentsCount: 0 };
          prev.dueAmount += effectiveDue;
          prev.studentsCount++;
          gradeDuesMap.set(g, prev);
        }
      }
    }

    const pendingChallansCount = fees.filter((f) => String(f.status).toUpperCase() === 'PENDING' || String(f.status).toUpperCase() === 'PARTIAL').length;
    const overdueChallansCount = fees.filter((f) => String(f.status).toUpperCase() === 'OVERDUE').length;
    const totalExpected = grossRevenue + totalDueBakaya;
    const recoveryRatePct = totalExpected > 0 ? Math.round((grossRevenue / totalExpected) * 100) : 100;

    // Daily revenue & cash flow series keyed by ISO YYYY-MM-DD
    const dayBucket = new Map();
    const ensureDay = (dateKey) => {
      if (!dayBucket.has(dateKey)) {
        dayBucket.set(dateKey, {
          date: dateKey,
          label: dateKey.slice(5),
          accountantRevenue: 0,
          principalRevenue: 0,
          onlineRevenue: 0,
          totalRevenue: 0,
          pettyOutflow: 0,
          netCashFlow: 0,
          receiptsCount: 0
        });
      }
      return dayBucket.get(dateKey);
    };

    for (const f of paidFees) {
      const dk = (f.paidDate && /^\d{4}-\d{2}-\d{2}/.test(f.paidDate)) ? f.paidDate.slice(0, 10) : new Date().toISOString().slice(0, 10);
      const b = ensureDay(dk);
      const amt = Number(f.status === 'PARTIAL' ? (f.paidAmount || 0) : (f.paidAmount || f.total || 0));
      const role = String(f.collectorRole || '').toLowerCase();
      if (role === 'accountant') b.accountantRevenue += amt;
      else if (role === 'principal') b.principalRevenue += amt;
      else b.onlineRevenue += amt;
      b.totalRevenue += amt;
      b.receiptsCount++;
    }

    for (const r of reconciliations) {
      const dk = (r.date && /^\d{4}-\d{2}-\d{2}/.test(r.date)) ? r.date.slice(0, 10) : null;
      if (dk) {
        const b = ensureDay(dk);
        if (b.totalRevenue === 0) {
          b.accountantRevenue += Number(r.accountantCollected || r.actualCollected || 0);
          b.principalRevenue += Number(r.principalCollected || 0);
          b.onlineRevenue += Number(r.onlineCollected || 0);
          b.totalRevenue += Number(r.actualCollected || 0) + Number(r.principalCollected || 0) + Number(r.onlineCollected || 0);
        }
        b.pettyOutflow = Math.max(b.pettyOutflow, Number(r.pettyExpenses || 0));
      }
    }

    for (const pv of pettyVouchers) {
      const dk = (pv.date && /^\d{4}-\d{2}-\d{2}/.test(pv.date)) ? pv.date.slice(0, 10) : new Date().toISOString().slice(0, 10);
      const b = ensureDay(dk);
      b.pettyOutflow += Number(pv.amount || 0);
    }

    const dailyRevenueSeries = Array.from(dayBucket.values())
      .map((d) => ({ ...d, netCashFlow: d.totalRevenue - d.pettyOutflow }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-daysParam);

    res.json({
      ok: true,
      tenantId: tid,
      branchId: scope.branchFilter || 'ALL',
      branchName: nameMaps.branchName(scope.branchFilter || 'ALL'),
      wingId: scope.wingFilter || 'ALL',
      wingName: nameMaps.wingName(scope.wingFilter || 'ALL'),
      summary: {
        cashFlow: {
          openingVaultCash,
          cashInflow,
          bankMeezanInflow,
          bankHblInflow,
          digitalInflow,
          grossRevenue,
          pettyExpensesOutflow,
          staffPayrollOutflow,
          netCashPosition
        },
        collectorBreakdown: {
          accountantCollected,
          accountantReceiptsCount,
          principalCollected,
          principalReceiptsCount,
          ownerOnlineCollected,
          ownerReceiptsCount
        },
        channelMix: {
          cash: cashInflow,
          meezan: bankMeezanInflow,
          hbl: bankHblInflow,
          digital: digitalInflow
        },
        pendingDues: {
          totalDueBakaya,
          defaulterStudentsCount,
          pendingChallansCount,
          overdueChallansCount,
          recoveryRatePct,
          byGrade: Array.from(gradeDuesMap.values()).sort((a, b) => b.dueAmount - a.dueAmount)
        },
        dailyRevenueSeries,
        closingsSummary: {
          totalClosings: reconciliations.length,
          pendingOwnerReviewCount: reconciliations.filter((r) => r.ownerApprovalStatus === 'Pending Owner Review').length,
          flaggedCount: reconciliations.filter((r) => r.ownerApprovalStatus === 'Flagged by Owner').length,
          approvedCount: reconciliations.filter((r) => !['Pending Owner Review', 'Flagged by Owner'].includes(r.ownerApprovalStatus || '')).length,
          latestClosing
        },
        paymentGateways: (() => {
          let pendingVerificationCount = 0;
          let pendingVerificationAmount = 0;
          let verifiedGatewayCount = 0;
          let verifiedGatewayAmount = 0;
          if (sqliteDb) {
            try {
              const scopeSql = buildScopeSql(scope);
              const pgRows = sqliteDb.prepare(`SELECT status, total_amount FROM local_school_payment_transactions WHERE tenant_id = ?${scopeSql.sql}`).all(tid, ...scopeSql.params);
              for (const r of pgRows) {
                const st = String(r.status || '').toUpperCase();
                const amt = Number(r.total_amount || 0);
                if (st === 'PENDING_VERIFICATION') {
                  pendingVerificationCount++;
                  pendingVerificationAmount += amt;
                } else if (st === 'VERIFIED' || st === 'SETTLED') {
                  verifiedGatewayCount++;
                  verifiedGatewayAmount += amt;
                }
              }
            } catch {}
          }
          return { pendingVerificationCount, pendingVerificationAmount, verifiedGatewayCount, verifiedGatewayAmount };
        })(),
        pettyVouchers
      }
    });
  });

  // -------------------------------------------------------------------------
  // Master Invoices (/api/school/master-invoices)
  // -------------------------------------------------------------------------
  router.get('/master-invoices', rejectRestrictedRole(['student', 'parent']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);

    let rows = [];
    if (sqliteDb) {
      try {
        rows = sqliteDb.prepare(`
          SELECT * FROM local_school_master_invoices
          WHERE tenant_id = ?${scopeSql.sql}
          ORDER BY created_at DESC, id DESC
        `).all(tid, ...scopeSql.params);
      } catch {
        rows = [];
      }
    }

    const invoices = rows.map((r) => {
      let lineItems = [];
      try {
        lineItems = JSON.parse(r.line_items_json || '[]');
      } catch {}
      return {
        id: r.id,
        tenantId: r.tenant_id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        invoiceNo: r.invoice_no,
        title: r.title,
        type: r.type,
        recipientName: dec(tid, r.recipient_name),
        recipientRole: r.recipient_role,
        amount: Number(r.amount || 0),
        discount: Number(r.discount || 0),
        tax: Number(r.tax || 0),
        netPayable: Number(r.net_payable ?? (Number(r.amount || 0) - Number(r.discount || 0) + Number(r.tax || 0))),
        dueDate: r.due_date,
        status: r.status,
        paymentMethod: r.payment_method,
        transactionRef: r.transaction_ref,
        lineItems,
        notes: r.notes,
        createdAt: r.created_at,
        updatedAt: r.updated_at
      };
    });

    res.json({ ok: true, tenantId: tid, invoices });
  });

  router.post('/master-invoices', rejectRestrictedRole(['student', 'parent', 'teacher']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (!title) {
      return res.status(400).json({ ok: false, message: 'Invoice title is required.' });
    }
    const id = b.id || ('INV-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900));
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;
    const type = String(b.type || 'Vendor');
    const recipientName = String(b.recipientName || 'Recipient').trim();
    const recipientRole = String(b.recipientRole || 'Vendor');
    const amount = Number(b.amount || 0);
    const discount = Number(b.discount || 0);
    const tax = Number(b.tax || 0);
    const netPayable = amount - discount + tax;
    const dueDate = String(b.dueDate || '');
    const status = String(b.status || 'UNPAID');
    const paymentMethod = String(b.paymentMethod || '');
    const transactionRef = String(b.transactionRef || '');
    const lineItems = Array.isArray(b.lineItems) ? b.lineItems : [];
    const notes = String(b.notes || '');

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO local_school_master_invoices
        (id, tenant_id, branch_id, wing_id, invoice_no, title, type, recipient_name, recipient_role, amount, discount, tax, net_payable, due_date, status, payment_method, transaction_ref, line_items_json, notes, is_synced)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        id, tid, branchId, wingId, id, title, type, enc(tid, recipientName), recipientRole,
        amount, discount, tax, netPayable, dueDate, status, paymentMethod, transactionRef,
        JSON.stringify(lineItems), notes
      );
    }

    res.status(201).json({
      ok: true,
      invoice: {
        id,
        tenantId: tid,
        branchId,
        wingId,
        invoiceNo: id,
        title,
        type,
        recipientName,
        recipientRole,
        amount,
        discount,
        tax,
        netPayable,
        dueDate,
        status,
        paymentMethod,
        transactionRef,
        lineItems,
        notes
      }
    });
  });

  router.put('/master-invoices/:id', rejectRestrictedRole(['student', 'parent', 'teacher']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database offline.' });

    const existing = sqliteDb.prepare('SELECT * FROM local_school_master_invoices WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Invoice not found.' });
    }

    const b = req.body || {};
    const status = b.status !== undefined ? String(b.status) : existing.status;
    const paymentMethod = b.paymentMethod !== undefined ? String(b.paymentMethod) : existing.payment_method;
    const transactionRef = b.transactionRef !== undefined ? String(b.transactionRef) : existing.transaction_ref;
    const amount = b.amount !== undefined ? Number(b.amount) : existing.amount;
    const discount = b.discount !== undefined ? Number(b.discount) : existing.discount;
    const tax = b.tax !== undefined ? Number(b.tax) : existing.tax;
    const netPayable = amount - discount + tax;
    const dueDate = b.dueDate !== undefined ? String(b.dueDate) : existing.due_date;
    const notes = b.notes !== undefined ? String(b.notes) : existing.notes;
    const lineItems = b.lineItems !== undefined ? JSON.stringify(b.lineItems) : existing.line_items_json;

    sqliteDb.prepare(`
      UPDATE local_school_master_invoices
      SET status = ?, payment_method = ?, transaction_ref = ?, amount = ?, discount = ?, tax = ?, net_payable = ?, due_date = ?, notes = ?, line_items_json = ?, updated_at = CURRENT_TIMESTAMP, is_synced = 0
      WHERE tenant_id = ? AND id = ?
    `).run(status, paymentMethod, transactionRef, amount, discount, tax, netPayable, dueDate, notes, lineItems, tid, req.params.id);

    const updated = sqliteDb.prepare('SELECT * FROM local_school_master_invoices WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    let parsedItems = [];
    try { parsedItems = JSON.parse(updated.line_items_json || '[]'); } catch {}

    res.json({
      ok: true,
      invoice: {
        id: updated.id,
        tenantId: updated.tenant_id,
        branchId: updated.branch_id,
        wingId: updated.wing_id,
        title: updated.title,
        type: updated.type,
        recipientName: dec(tid, updated.recipient_name),
        recipientRole: updated.recipient_role,
        amount: Number(updated.amount || 0),
        discount: Number(updated.discount || 0),
        tax: Number(updated.tax || 0),
        netPayable: Number(updated.net_payable),
        dueDate: updated.due_date,
        status: updated.status,
        paymentMethod: updated.payment_method,
        transactionRef: updated.transaction_ref,
        lineItems: parsedItems,
        notes: updated.notes
      }
    });
  });

  router.delete('/master-invoices/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    if (sqliteDb) {
      sqliteDb.prepare('DELETE FROM local_school_master_invoices WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    }
    res.json({ ok: true, deleted: true, id: req.params.id });
  });

  // -------------------------------------------------------------------------
  // Promissory Bonds (/api/school/promissory-bonds)
  // -------------------------------------------------------------------------
  router.get('/promissory-bonds', rejectRestrictedRole(['student', 'parent']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const scopeSql = buildScopeSql(scope);

    let rows = [];
    if (sqliteDb) {
      try {
        rows = sqliteDb.prepare(`
          SELECT * FROM local_school_promissory_bonds
          WHERE tenant_id = ?${scopeSql.sql}
          ORDER BY created_at DESC, id DESC
        `).all(tid, ...scopeSql.params);
      } catch {
        rows = [];
      }
    }

    const bonds = rows.map((r) => {
      let installments = [];
      try { installments = JSON.parse(r.installments_json || '[]'); } catch {}
      return {
        id: r.id,
        tenantId: r.tenant_id,
        branchId: r.branch_id || DEFAULT_BRANCH_ID,
        wingId: r.wing_id || DEFAULT_WING_ID,
        bondNo: r.bond_no,
        studentId: r.student_id,
        rollNo: r.roll_no || r.rollNo,
        studentName: dec(tid, r.student_name),
        grade: r.grade,
        guardianName: dec(tid, r.guardian_name),
        guardianPhone: dec(tid, r.guardian_phone),
        cnicNo: dec(tid, r.cnic_no),
        totalRemainingBakaya: Number(r.total_remaining_bakaya || 0),
        downPayment: Number(r.down_payment || 0),
        waiverAmount: Number(r.waiver_amount || 0),
        installmentsCount: Number(r.installments_count || 1),
        installments,
        status: r.status,
        notes: r.notes,
        createdAt: r.created_at,
        updatedAt: r.updated_at
      };
    });

    res.json({ ok: true, tenantId: tid, bonds });
  });

  router.post('/promissory-bonds', rejectRestrictedRole(['student', 'parent', 'teacher']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    const b = req.body || {};
    const id = b.id || ('BND-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900));
    const branchId = scope.writeBranchId;
    const wingId = scope.writeWingId;
    const studentId = String(b.studentId || '');
    const rollNo = String(b.rollNo || '');
    const studentName = String(b.studentName || 'Student').trim();
    const grade = String(b.grade || '');
    const guardianName = String(b.guardianName || '');
    const guardianPhone = String(b.guardianPhone || '');
    const cnicNo = String(b.cnicNo || '');
    const totalRemainingBakaya = Number(b.totalRemainingBakaya || 0);
    const downPayment = Number(b.downPayment || 0);
    const waiverAmount = Number(b.waiverAmount || 0);
    const installmentsCount = Number(b.installmentsCount || 1);
    const installments = Array.isArray(b.installments) ? b.installments : [];
    const status = String(b.status || 'ACTIVE');
    const notes = String(b.notes || '');

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO local_school_promissory_bonds
        (id, tenant_id, branch_id, wing_id, bond_no, student_id, roll_no, student_name, grade, guardian_name, guardian_phone, cnic_no, total_remaining_bakaya, down_payment, waiver_amount, installments_count, installments_json, status, notes, is_synced)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        id, tid, branchId, wingId, id, studentId, rollNo, enc(tid, studentName), grade,
        enc(tid, guardianName), enc(tid, guardianPhone), enc(tid, cnicNo),
        totalRemainingBakaya, downPayment, waiverAmount, installmentsCount,
        JSON.stringify(installments), status, notes
      );
    }

    res.status(201).json({
      ok: true,
      bond: {
        id,
        tenantId: tid,
        branchId,
        wingId,
        bondNo: id,
        studentId,
        rollNo,
        studentName,
        grade,
        guardianName,
        guardianPhone,
        cnicNo,
        totalRemainingBakaya,
        downPayment,
        waiverAmount,
        installmentsCount,
        installments,
        status,
        notes
      }
    });
  });

  router.put('/promissory-bonds/:id', rejectRestrictedRole(['student', 'parent', 'teacher']), (req, res) => {
    const tid = resolveTenantId(req);
    const scope = resolveBranchWingScope(req);
    if (scope.errorStatus) return sendScopeError(res, scope);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database offline.' });

    const existing = sqliteDb.prepare('SELECT * FROM local_school_promissory_bonds WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Bond not found.' });
    }

    const b = req.body || {};
    const status = b.status !== undefined ? String(b.status) : existing.status;
    const notes = b.notes !== undefined ? String(b.notes) : existing.notes;
    const installments = b.installments !== undefined ? JSON.stringify(b.installments) : existing.installments_json;

    sqliteDb.prepare(`
      UPDATE local_school_promissory_bonds
      SET status = ?, notes = ?, installments_json = ?, updated_at = CURRENT_TIMESTAMP, is_synced = 0
      WHERE tenant_id = ? AND id = ?
    `).run(status, notes, installments, tid, req.params.id);

    const updated = sqliteDb.prepare('SELECT * FROM local_school_promissory_bonds WHERE tenant_id = ? AND id = ?').get(tid, req.params.id);
    let parsedInst = [];
    try { parsedInst = JSON.parse(updated.installments_json || '[]'); } catch {}

    res.json({
      ok: true,
      bond: {
        id: updated.id,
        tenantId: updated.tenant_id,
        branchId: updated.branch_id,
        wingId: updated.wing_id,
        bondNo: updated.bond_no,
        studentId: updated.student_id,
        rollNo: updated.roll_no,
        studentName: dec(tid, updated.student_name),
        grade: updated.grade,
        guardianName: dec(tid, updated.guardian_name),
        guardianPhone: dec(tid, updated.guardian_phone),
        cnicNo: dec(tid, updated.cnic_no),
        totalRemainingBakaya: Number(updated.total_remaining_bakaya || 0),
        downPayment: Number(updated.down_payment || 0),
        waiverAmount: Number(updated.waiver_amount || 0),
        installmentsCount: Number(updated.installments_count || 1),
        installments: parsedInst,
        status: updated.status,
        notes: updated.notes
      }
    });
  });

  router.delete('/promissory-bonds/:id', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    if (sqliteDb) {
      sqliteDb.prepare('DELETE FROM local_school_promissory_bonds WHERE tenant_id = ? AND id = ?').run(tid, req.params.id);
    }
    res.json({ ok: true, deleted: true, id: req.params.id });
  });
}
