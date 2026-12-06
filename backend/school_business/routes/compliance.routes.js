import { doc, setDoc } from '../../auth_security/firebase_admin_db.js';

export function registerComplianceRoutes(router, ctx) {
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

  const defaultComplianceProfile = () => ({
    requireBiometricConsentInIntl: true,
    allowFaceBiometrics: true,
    allowFingerprintBiometrics: true,
    ferpaDirectoryOptOutEnabled: true,
    gdprRetentionDays: 1825,
    academicScale: 'AUTO',
    ssoProviders: {
      googleWorkspace: { enabled: false, domain: '', clientId: '' },
      microsoftEntra: { enabled: false, tenantDomain: '', clientId: '' },
      samlClever: { enabled: false, entityId: '', ssoUrl: '' }
    },
    studentConsents: {}
  });

  const loadComplianceProfile = (tid) => {
    const def = defaultComplianceProfile();
    if (!sqliteDb) return def;
    try {
      const row = sqliteDb.prepare('SELECT profile_json FROM local_school_compliance_profiles WHERE tenant_id = ?').get(tid);
      if (row && row.profile_json) {
        const parsed = JSON.parse(row.profile_json);
        return {
          ...def,
          ...(parsed || {}),
          ssoProviders: { ...def.ssoProviders, ...(parsed?.ssoProviders || {}) },
          studentConsents: { ...(parsed?.studentConsents || {}) }
        };
      }
    } catch {}
    return def;
  };

  router.get('/compliance-profile', (req, res) => {
    const tid = resolveTenantId(req);
    const profile = loadComplianceProfile(tid);
    res.json({ ok: true, tenantId: tid, profile });
  });

  router.put('/compliance-profile', requireOwnerRole, (req, res) => {
    const tid = resolveTenantId(req);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const current = loadComplianceProfile(tid);
    const b = req.body || {};
    const next = {
      ...current,
      requireBiometricConsentInIntl: b.requireBiometricConsentInIntl !== undefined ? Boolean(b.requireBiometricConsentInIntl) : current.requireBiometricConsentInIntl,
      allowFaceBiometrics: b.allowFaceBiometrics !== undefined ? Boolean(b.allowFaceBiometrics) : current.allowFaceBiometrics,
      allowFingerprintBiometrics: b.allowFingerprintBiometrics !== undefined ? Boolean(b.allowFingerprintBiometrics) : current.allowFingerprintBiometrics,
      ferpaDirectoryOptOutEnabled: b.ferpaDirectoryOptOutEnabled !== undefined ? Boolean(b.ferpaDirectoryOptOutEnabled) : current.ferpaDirectoryOptOutEnabled,
      gdprRetentionDays: Math.max(30, Number(b.gdprRetentionDays || current.gdprRetentionDays || 1825)),
      academicScale: String(b.academicScale || current.academicScale || 'AUTO'),
      ssoProviders: b.ssoProviders ? { ...current.ssoProviders, ...b.ssoProviders } : current.ssoProviders
    };
    const now = new Date().toISOString();
    sqliteDb.prepare(`
      INSERT INTO local_school_compliance_profiles (tenant_id, profile_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(tenant_id) DO UPDATE SET profile_json = excluded.profile_json, updated_at = excluded.updated_at
    `).run(tid, JSON.stringify(next), now);
    recordAudit(tid, {
      operatorName: String(req.headers['x-user-name'] || 'School Owner'),
      operatorRole: 'School Owner',
      actionType: 'Compliance Update',
      category: 'Compliance',
      entityId: `COMP-${tid}`,
      entityDescription: 'Updated International GDPR/FERPA & SSO Compliance Settings',
      severity: 'Authorized Override'
    });
    res.json({ ok: true, profile: next });
  });

  router.post('/compliance-consent', rejectRestrictedRole(['student', 'teacher', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const b = req.body || {};
    const studentId = String(b.studentId || '').trim();
    if (!studentId) return res.status(400).json({ ok: false, message: 'studentId is required.' });
    const current = loadComplianceProfile(tid);
    const now = new Date().toISOString();
    current.studentConsents = current.studentConsents || {};
    current.studentConsents[studentId] = {
      biometricGranted: Boolean(b.biometricGranted),
      directoryOptOut: Boolean(b.directoryOptOut),
      guardianSignedBy: String(b.guardianSignedBy || 'Guardian / Parent').trim(),
      updatedAt: now
    };
    sqliteDb.prepare(`
      INSERT INTO local_school_compliance_profiles (tenant_id, profile_json, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(tenant_id) DO UPDATE SET profile_json = excluded.profile_json, updated_at = excluded.updated_at
    `).run(tid, JSON.stringify(current), now);
    recordAudit(tid, {
      operatorName: String(req.headers['x-user-name'] || 'Compliance Officer'),
      operatorRole: resolveUserRole(req) || 'owner',
      actionType: 'Privacy Consent Update',
      category: 'Compliance',
      entityId: studentId,
      entityDescription: `Updated biometric/FERPA consent for student ${studentId} (Biometric=${Boolean(b.biometricGranted)})`,
      severity: 'Normal Audit'
    });
    res.json({ ok: true, consent: current.studentConsents[studentId], profile: current });
  });

  router.get('/dsar-export/:studentId', rejectRestrictedRole(['teacher', 'accountant']), (req, res) => {
    const tid = resolveTenantId(req);
    const studentId = String(req.params.studentId || '').trim();
    if (!studentId) return res.status(400).json({ ok: false, message: 'studentId is required.' });
    const profile = loadComplianceProfile(tid);

    let student = null;
    let fees = [];
    let transactions = [];
    let attendance = [];

    if (sqliteDb) {
      try {
        const sRow = sqliteDb.prepare('SELECT * FROM local_school_students WHERE tenant_id = ? AND (id = ? OR roll_no = ?) LIMIT 1').get(tid, studentId, studentId);
        if (sRow) student = mapStudentRow(sRow, tid);
        fees = sqliteDb.prepare('SELECT id, challan_no, title, amount, paid_amount, status, month, paid_date, created_at FROM local_school_fees WHERE tenant_id = ? AND student_id = ? ORDER BY created_at DESC LIMIT 100').all(tid, studentId);
        transactions = sqliteDb.prepare('SELECT id, txn_ref, challan_no, gateway_name, base_amount, gateway_fee, total_amount, currency, status, created_at FROM local_school_payment_transactions WHERE tenant_id = ? AND student_id = ? ORDER BY created_at DESC LIMIT 100').all(tid, studentId);
        attendance = sqliteDb.prepare('SELECT id, date, status, check_in_time, gate_name, punch_type, verified_by FROM local_school_attendance WHERE tenant_id = ? AND student_id = ? ORDER BY date DESC LIMIT 120').all(tid, studentId);
      } catch {}
    }

    recordAudit(tid, {
      operatorName: String(req.headers['x-user-name'] || 'Data Protection Officer'),
      operatorRole: resolveUserRole(req) || 'owner',
      actionType: 'DSAR Data Export',
      category: 'Compliance',
      entityId: studentId,
      entityDescription: `Generated GDPR / FERPA DSAR package for ${studentId}`,
      severity: 'Authorized Override'
    });

    res.json({
      ok: true,
      exportedAt: new Date().toISOString(),
      standard: 'GDPR Art. 15 & US FERPA Subject Access Package',
      tenantId: tid,
      studentId,
      consentRecord: profile.studentConsents?.[studentId] || null,
      studentProfile: student,
      feeLedger: fees,
      paymentTransactions: transactions,
      attendanceHistory: attendance
    });
  });
}
