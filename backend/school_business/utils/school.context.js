import { doc, getDoc, setDoc, updateDoc, deleteDoc } from '../../auth_security/firebase_admin_db.js';
import { getCryptoVault } from '../../auth_security/crypto_vault.js';
import {
  SCHOOL_STUDENTS,
  SCHOOL_FEES,
  SCHOOL_TEACHERS,
  SCHOOL_BRANCHES,
  SCHOOL_WINGS,
  ROOT_TENANT_ID,
  DEFAULT_BRANCH_ID,
  DEFAULT_WING_ID
} from '../models/school.seed.js';
import { createLiveMediaService } from '../services/live-media.service.js';
import { isMediaStorageUri, parseMediaStorageUri } from '../../ops/media_storage.js';
import { signPaymentProofToken } from '../live_signaling.js';

export function createSchoolContext(sqliteDb, db, getCollectionDocs, memorySeedData) {
  const vault = getCryptoVault(sqliteDb);

  const resolveTenantId = (req) => {
    if (req?.user) {
      if (String(req.user.role || '').toLowerCase() === 'super_admin') {
        return String(req?.headers?.['x-tenant-id'] || req?.query?.tenantId || req?.body?.tenantId || req.user.tenant_id || ROOT_TENANT_ID).trim() || ROOT_TENANT_ID;
      }
      return String(req.user.tenant_id || ROOT_TENANT_ID).trim() || ROOT_TENANT_ID;
    }
    return String(req?.headers?.['x-tenant-id'] || req?.query?.tenantId || req?.body?.tenantId || ROOT_TENANT_ID).trim() || ROOT_TENANT_ID;
  };

  const OWNER_ROLES = new Set(['owner', 'super_admin', 'client_admin', 'school_admin', 'business_owner', 'admin']);

  const resolveUserRole = (req) => {
    const authRole = String(req?.user?.role || '').trim().toLowerCase();
    const headerRole = String(req?.headers?.['x-user-role'] || '').trim().toLowerCase();
    if (authRole && !OWNER_ROLES.has(authRole)) {
      return authRole;
    }
    return String(headerRole || authRole || '').trim().toLowerCase();
  };

  const requireOwnerRole = (req, res, next) => {
    const role = resolveUserRole(req);
    if (!role || !OWNER_ROLES.has(role)) {
      return res.status(403).json({
        ok: false,
        error: 'OWNER_ONLY_FORBIDDEN',
        message: 'Only School Business Owner can customize table schemas, form fields, or edit/delete submitted table records.'
      });
    }
    next();
  };

  const rejectRestrictedRole = (blockedRoles = ['student', 'parent']) => (req, res, next) => {
    const role = resolveUserRole(req);
    if (role && blockedRoles.includes(role)) {
      return res.status(403).json({
        ok: false,
        error: 'ROLE_FORBIDDEN',
        message: `Role '${role}' is not authorized to perform this administrative action.`
      });
    }
    next();
  };

  const defaultStudentsSeed = (memorySeedData?.SCHOOL_STUDENTS?.length ? memorySeedData.SCHOOL_STUDENTS : SCHOOL_STUDENTS);

  const defaultFeesSeed = (memorySeedData?.SCHOOL_FEES?.length ? memorySeedData.SCHOOL_FEES : SCHOOL_FEES);

  const defaultTeachersSeed = (memorySeedData?.SCHOOL_TEACHERS?.length ? memorySeedData.SCHOOL_TEACHERS : SCHOOL_TEACHERS);

  const dec = (tid, v) => (v == null ? '' : vault.decryptField(tid, v));

  const enc = (tid, v) => (v == null || v === '' ? '' : vault.encryptField(tid, String(v)));

  const normalizeScopeVal = (raw) => {
    const s = String(raw || '').trim();
    if (!s || s.toUpperCase() === 'ALL') return '';
    return s;
  };

  const isWingLockedHeader = (req) => {
    const v = String(req?.headers?.['x-wing-scope-locked'] || '').trim().toLowerCase();
    return v === 'true' || v === '1' || v === 'yes';
  };

  const resolveBranchWingScope = (req) => {
    const role = resolveUserRole(req);
    const isOwner = !role || OWNER_ROLES.has(role);
    const userBranchId = !isOwner ? normalizeScopeVal(req?.user?.branchId) : '';
    const userWingId = !isOwner ? normalizeScopeVal(req?.user?.wingId) : '';
    const assignedBranchId = userBranchId || normalizeScopeVal(req?.headers?.['x-branch-id']);
    const assignedWingId = userWingId || normalizeScopeVal(req?.headers?.['x-wing-id']);
    const wingLocked = (!isOwner && Boolean(req?.user?.wingScopeLocked)) || isWingLockedHeader(req);
    const queryBranchId = normalizeScopeVal(req?.query?.branch_id ?? req?.query?.branchId);
    const queryWingId = normalizeScopeVal(req?.query?.wing_id ?? req?.query?.wingId);
    const bodyBranchId = normalizeScopeVal(req?.body?.branchId ?? req?.body?.branch_id);
    const bodyWingId = normalizeScopeVal(req?.body?.wingId ?? req?.body?.wing_id);

    const isBranchLocked = !isOwner && Boolean(assignedBranchId);
    const isWingLocked = isBranchLocked && wingLocked && Boolean(assignedWingId);

    if (isBranchLocked) {
      if (queryBranchId && queryBranchId !== assignedBranchId) {
        return {
          errorStatus: 403,
          errorCode: 'BRANCH_SCOPE_FORBIDDEN',
          errorMessage: `Role '${role}' is locked to branch '${assignedBranchId}' and cannot access branch '${queryBranchId}'.`
        };
      }
      if (bodyBranchId && bodyBranchId !== assignedBranchId) {
        return {
          errorStatus: 403,
          errorCode: 'BRANCH_SCOPE_FORBIDDEN',
          errorMessage: `Role '${role}' is locked to branch '${assignedBranchId}' and cannot write to branch '${bodyBranchId}'.`
        };
      }
    }

    if (isWingLocked) {
      if (queryWingId && queryWingId !== assignedWingId) {
        return {
          errorStatus: 403,
          errorCode: 'WING_SCOPE_FORBIDDEN',
          errorMessage: `Role '${role}' is locked to wing '${assignedWingId}' and cannot access wing '${queryWingId}'.`
        };
      }
      if (bodyWingId && bodyWingId !== assignedWingId) {
        return {
          errorStatus: 403,
          errorCode: 'WING_SCOPE_FORBIDDEN',
          errorMessage: `Role '${role}' is locked to wing '${assignedWingId}' and cannot write to wing '${bodyWingId}'.`
        };
      }
    }

    const branchFilter = isBranchLocked ? assignedBranchId : (queryBranchId || assignedBranchId || '');
    const wingFilter = isWingLocked ? assignedWingId : (queryWingId || (isBranchLocked ? '' : assignedWingId) || '');
    const writeBranchId = bodyBranchId || assignedBranchId || queryBranchId || DEFAULT_BRANCH_ID;
    const writeWingId = bodyWingId || (isWingLocked ? assignedWingId : (queryWingId || assignedWingId)) || DEFAULT_WING_ID;

    return {
      errorStatus: 0,
      isOwner,
      isBranchLocked,
      isWingLocked,
      assignedBranchId,
      assignedWingId,
      branchFilter,
      wingFilter,
      writeBranchId,
      writeWingId
    };
  };

  const sendScopeError = (res, scope) =>
    res.status(scope.errorStatus || 403).json({
      ok: false,
      error: scope.errorCode || 'BRANCH_SCOPE_FORBIDDEN',
      message: scope.errorMessage || 'Branch or wing access forbidden.'
    });

  const assertRecordScopeAllowed = (scope, row) => {
    if (!row || !scope) return null;
    const recBranch = String(row.branch_id || row.branchId || '').trim();
    const recWing = String(row.wing_id || row.wingId || '').trim();
    if (scope.isBranchLocked && recBranch && recBranch !== scope.assignedBranchId) {
      return {
        status: 403,
        error: 'BRANCH_SCOPE_FORBIDDEN',
        message: `Record belongs to branch '${recBranch}', outside locked branch '${scope.assignedBranchId}'.`
      };
    }
    if (scope.isWingLocked && recWing && recWing !== scope.assignedWingId) {
      return {
        status: 403,
        error: 'WING_SCOPE_FORBIDDEN',
        message: `Record belongs to wing '${recWing}', outside locked wing '${scope.assignedWingId}'.`
      };
    }
    return null;
  };

  const buildScopeSql = (scope, alias = '') => {
    const prefix = alias ? `${alias}.` : '';
    const clauses = [];
    const params = [];
    if (scope?.branchFilter) {
      clauses.push(`${prefix}branch_id = ?`);
      params.push(scope.branchFilter);
    }
    if (scope?.wingFilter) {
      clauses.push(`${prefix}wing_id = ?`);
      params.push(scope.wingFilter);
    }
    return {
      sql: clauses.length ? ` AND ${clauses.join(' AND ')}` : '',
      params
    };
  };

  const mapBranchRow = (r, tid) => ({
    id: r.id,
    tenantId: r.tenant_id || tid,
    code: r.code,
    name: r.name,
    city: r.city || '',
    address: r.address || '',
    phone: r.phone || '',
    principalName: r.principal_name || '',
    accountantName: r.accountant_name || '',
    establishedYear: r.established_year || '',
    status: r.status || 'ACTIVE'
  });

  const mapWingRow = (r, tid) => ({
    id: r.id,
    tenantId: r.tenant_id || tid,
    branchId: r.branch_id,
    code: r.code,
    name: r.name,
    type: r.wing_type || 'General',
    gradeRange: r.grade_range || '',
    headName: r.head_name || '',
    status: r.status || 'ACTIVE'
  });

  const ensureTenantBranchesAndWings = (tid) => {
    if (!sqliteDb) return;
    try {
      const bCnt = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_branches WHERE tenant_id = ?').get(tid);
      if (!bCnt || Number(bCnt.cnt || 0) === 0) {
        const insBranch = sqliteDb.prepare(`
          INSERT OR IGNORE INTO local_school_branches
          (id, tenant_id, code, name, city, address, phone, principal_name, accountant_name, established_year, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const b of SCHOOL_BRANCHES) {
          const scopedId = tid === ROOT_TENANT_ID ? b.id : `${b.id}::${tid}`;
          // Keep clean canonical IDs if not yet used in table, else scope per tenant
          const existsGlobal = sqliteDb.prepare('SELECT id FROM local_school_branches WHERE id = ?').get(b.id);
          const finalId = existsGlobal ? scopedId : b.id;
          insBranch.run(finalId, tid, b.code, b.name, b.city, b.address, b.phone, b.principalName, b.accountantName || '', b.establishedYear || '', b.status || 'ACTIVE');
        }
      }
      const wCnt = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM local_school_wings WHERE tenant_id = ?').get(tid);
      if (!wCnt || Number(wCnt.cnt || 0) === 0) {
        const tenantBranches = sqliteDb.prepare('SELECT id, code FROM local_school_branches WHERE tenant_id = ?').all(tid);
        const branchIdByCode = new Map(tenantBranches.map((tb) => [tb.code, tb.id]));
        const insWing = sqliteDb.prepare(`
          INSERT OR IGNORE INTO local_school_wings
          (id, tenant_id, branch_id, code, name, wing_type, grade_range, head_name, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const w of SCHOOL_WINGS) {
          const baseCode = w.branchId.replace(/^BR-/, '');
          const mappedBranchId = branchIdByCode.get(baseCode) || w.branchId;
          const existsGlobal = sqliteDb.prepare('SELECT id FROM local_school_wings WHERE id = ?').get(w.id);
          const finalWingId = existsGlobal ? `${w.id}::${tid}` : w.id;
          insWing.run(finalWingId, tid, mappedBranchId, w.code, w.name, w.type, w.gradeRange, w.headName, w.status || 'ACTIVE');
        }
      }
    } catch {}
  };

  const getBranchWingNameMaps = (tid) => {
    const branchNames = new Map(SCHOOL_BRANCHES.map((b) => [b.id, b.name]));
    const wingNames = new Map(SCHOOL_WINGS.map((w) => [w.id, w.name]));
    if (sqliteDb) {
      try {
        for (const b of sqliteDb.prepare('SELECT id, name FROM local_school_branches WHERE tenant_id = ?').all(tid)) {
          branchNames.set(b.id, b.name);
        }
        for (const w of sqliteDb.prepare('SELECT id, name FROM local_school_wings WHERE tenant_id = ?').all(tid)) {
          wingNames.set(w.id, w.name);
        }
      } catch {}
    }
    return {
      branchName: (bid) => branchNames.get(bid) || (bid === 'ALL' ? 'All Branches' : 'Main Campus'),
      wingName: (wid) => wingNames.get(wid) || (wid === 'ALL' ? 'All Wings' : 'General Campus Wing')
    };
  };

  const recordAudit = (tid, entry) => {
    const id = entry.id || ('AUD-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900));
    const ts = entry.timestamp || new Date().toISOString().replace('T', ' ').substring(0, 19);
    const full = {
      id,
      tenantId: tid,
      branchId: String(entry.branchId || entry.branch_id || DEFAULT_BRANCH_ID),
      wingId: String(entry.wingId || entry.wing_id || DEFAULT_WING_ID),
      timestamp: ts,
      operatorName: String(entry.operatorName || 'Authorized Admin'),
      operatorRole: String(entry.operatorRole || 'Principal'),
      actionType: String(entry.actionType || 'General Audit Action'),
      category: String(entry.category || 'Administrative'),
      entityId: String(entry.entityId || 'ENTITY-001'),
      entityDescription: String(entry.entityDescription || 'Campus Registry Record'),
      details: String(entry.details || 'Action verified and committed.'),
      severity: String(entry.severity || 'Normal Audit'),
      verifiedBy: String(entry.verifiedBy || 'System Audit Trail'),
      ipAddress: String(entry.ipAddress || 'Campus Node')
    };
    if (sqliteDb) {
      try {
        sqliteDb.prepare(`
          INSERT OR REPLACE INTO local_school_audit_logs
          (id, tenant_id, branch_id, wing_id, timestamp, operator_name, operator_role, action_type, category, entity_id, entity_description, details, severity, verified_by, ip_address)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          full.id, tid, full.branchId, full.wingId, full.timestamp, full.operatorName, full.operatorRole, full.actionType,
          full.category, full.entityId, full.entityDescription, full.details, full.severity, full.verifiedBy, full.ipAddress
        );
      } catch {
        // non-fatal audit failure
      }
    }
    return full;
  };

  const mapStudentRow = (r, tid, nameMaps = null) => {
    const branchId = r.branch_id || DEFAULT_BRANCH_ID;
    const wingId = r.wing_id || DEFAULT_WING_ID;
    return {
      id: r.id,
      tenantId: r.tenant_id || tid,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : undefined,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : undefined,
      rollNo: r.roll_no,
      fullName: dec(r.tenant_id || tid, r.full_name),
      grade: r.grade,
      section: r.section || 'A',
      gender: r.gender || 'Male',
      dob: r.dob || '',
      studentBForm: dec(r.tenant_id || tid, r.student_bform),
      passportNo: dec(r.tenant_id || tid, r.passport_no),
      nationality: r.nationality || 'Pakistani',
      bloodGroup: r.blood_group || 'B+',
      guardianName: dec(r.tenant_id || tid, r.guardian_name),
      guardianRelation: r.guardian_relation || 'Father',
      guardianCnic: dec(r.tenant_id || tid, r.guardian_cnic),
      guardianOccupation: r.guardian_occupation || '',
      guardianEmail: dec(r.tenant_id || tid, r.guardian_email),
      phone: dec(r.tenant_id || tid, r.phone),
      emergencyContact: dec(r.tenant_id || tid, r.emergency_contact),
      address: dec(r.tenant_id || tid, r.address),
      previousSchool: r.previous_school || '',
      medicalConditions: r.medical_conditions || 'None',
      feeAmount: Number(r.fee_amount ?? 18000),
      dueBakaya: Number(r.due_bakaya ?? 0),
      feeStatus: r.fee_status || 'PENDING',
      attendanceRate: r.attendance_rate || '96%',
      admissionDate: r.admission_date || '',
      status: r.status || 'ACTIVE',
      isSynced: r.is_synced === 1
    };
  };

  const mapFeeRow = (r, tid, nameMaps = null) => {
    const branchId = r.branch_id || DEFAULT_BRANCH_ID;
    const wingId = r.wing_id || DEFAULT_WING_ID;
    return {
      id: r.id,
      tenantId: r.tenant_id || tid,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : undefined,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : undefined,
      challanNo: r.challan_no,
      studentId: r.student_id || '',
      studentName: dec(r.tenant_id || tid, r.student_name),
      rollNo: r.roll_no,
      grade: r.grade,
      month: r.month,
      tuition: Number(r.tuition || 0),
      labFee: Number(r.lab_fee || 0),
      discount: Number(r.discount || 0),
      total: Number(r.total || 0),
      paidAmount: Number(r.paid_amount ?? (r.status === 'PAID' ? r.total : 0)),
      status: r.status || 'PENDING',
      paymentMode: r.payment_mode || '',
      resourceReference: r.resource_reference || '',
      collectedBy: r.collected_by || '',
      collectorRole: r.collector_role || 'owner',
      notes: r.notes || '',
      dueDate: r.due_date || '',
      paidDate: r.paid_date || '',
      isSynced: r.is_synced === 1
    };
  };

  const mapTeacherRow = (r, tid, nameMaps = null) => {
    const branchId = r.branch_id || DEFAULT_BRANCH_ID;
    const wingId = r.wing_id || DEFAULT_WING_ID;
    return {
      id: r.id,
      tenantId: r.tenant_id || tid,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : undefined,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : undefined,
      empCode: r.emp_code,
      name: dec(r.tenant_id || tid, r.name),
      fatherName: dec(r.tenant_id || tid, r.father_name),
      designation: r.designation,
      department: r.department,
      subject: r.subject || r.department,
      qualification: r.qualification || 'Masters',
      classes: r.classes || 'All Assigned',
      inchargeClass: r.incharge_class || '',
      gender: r.gender || 'Male',
      dob: r.dob || '',
      bloodGroup: r.blood_group || 'B+',
      cnic: dec(r.tenant_id || tid, r.cnic),
      passportNo: dec(r.tenant_id || tid, r.passport_no),
      nationality: r.nationality || 'Pakistani',
      phone: dec(r.tenant_id || tid, r.phone),
      emergencyContact: dec(r.tenant_id || tid, r.emergency_contact),
      email: dec(r.tenant_id || tid, r.email),
      address: dec(r.tenant_id || tid, r.address),
      salary: dec(r.tenant_id || tid, r.salary),
      basicSalary: Number(r.basic_salary || 0),
      salaryStatus: r.salary_status || 'Pending',
      lastSalaryMonth: r.last_salary_month || 'Current',
      salaryPaid: String(r.salary_status || '').toLowerCase() === 'paid',
      status: r.status || 'ACTIVE',
      isSynced: r.is_synced === 1
    };
  };

  const mapStaffRow = (r, tid, nameMaps = null) => {
    const branchId = r.branch_id || DEFAULT_BRANCH_ID;
    const wingId = r.wing_id || DEFAULT_WING_ID;
    return {
      id: r.id,
      tenantId: r.tenant_id || tid,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : undefined,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : undefined,
      empCode: r.emp_code,
      name: dec(r.tenant_id || tid, r.name),
      fatherName: dec(r.tenant_id || tid, r.father_name),
      cnic: dec(r.tenant_id || tid, r.cnic),
      passportNo: dec(r.tenant_id || tid, r.passport_no),
      nationality: r.nationality || 'Pakistani',
      gender: r.gender || 'Male',
      dob: r.dob || '',
      bloodGroup: r.blood_group || 'B+',
      roleTitle: r.role_title,
      department: r.department || 'Administration',
      phone: dec(r.tenant_id || tid, r.phone),
      emergencyContact: dec(r.tenant_id || tid, r.emergency_contact),
      address: dec(r.tenant_id || tid, r.address),
      shift: r.shift || 'Morning (07:30 AM - 03:00 PM)',
      status: r.status || 'ACTIVE',
      attendanceStatus: r.attendance_status || 'Absent',
      faceEnrolled: r.face_enrolled === 1,
      fingerprintEnrolled: r.fingerprint_enrolled === 1,
      liteEnabled: r.lite_enabled !== 0
    };
  };

  const mapPrincipalRow = (r, tid, nameMaps = null) => {
    const branchId = r.branch_id || DEFAULT_BRANCH_ID;
    const wingId = r.wing_id || DEFAULT_WING_ID;
    return {
      id: r.id,
      tenantId: r.tenant_id || tid,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : undefined,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : undefined,
      empCode: r.emp_code,
      name: dec(r.tenant_id || tid, r.name),
      fatherName: dec(r.tenant_id || tid, r.father_name),
      cnic: dec(r.tenant_id || tid, r.cnic),
      passportNo: dec(r.tenant_id || tid, r.passport_no),
      nationality: r.nationality || 'Pakistani',
      gender: r.gender || 'Male',
      dob: r.dob || '',
      bloodGroup: r.blood_group || 'O+',
      roleTitle: r.role_title,
      department: r.department || 'Executive Directorate',
      phone: dec(r.tenant_id || tid, r.phone),
      emergencyContact: dec(r.tenant_id || tid, r.emergency_contact),
      email: dec(r.tenant_id || tid, r.email),
      address: dec(r.tenant_id || tid, r.address),
      shift: r.shift || 'Full Day (07:30 AM - 04:00 PM)',
      status: r.status || 'ACTIVE',
      attendanceStatus: r.attendance_status || 'Absent',
      faceEnrolled: r.face_enrolled === 1,
      fingerprintEnrolled: r.fingerprint_enrolled === 1,
      liteEnabled: r.lite_enabled !== 0
    };
  };

  const mapPaymentTransactionRow = (r, tid, nameMaps = null) => {
    const branchId = r.branch_id || DEFAULT_BRANCH_ID;
    const wingId = r.wing_id || DEFAULT_WING_ID;
    let customFields = {};
    try {
      const parsed = JSON.parse(r.custom_fields_json || '{}');
      if (parsed && typeof parsed === 'object') customFields = parsed;
    } catch {}
    return {
      id: r.id,
      tenantId: r.tenant_id || tid,
      branchId,
      branchName: nameMaps ? nameMaps.branchName(branchId) : branchId,
      wingId,
      wingName: nameMaps ? nameMaps.wingName(wingId) : wingId,
      txnRef: r.txn_ref,
      challanNo: r.challan_no || '',
      gatewayId: r.gateway_id,
      gatewayName: r.gateway_name,
      providerKey: r.provider_key,
      studentId: r.student_id || '',
      studentName: dec(tid, r.student_name) || 'Student',
      rollNo: r.roll_no || '',
      grade: r.grade || '',
      guardianName: dec(tid, r.guardian_name) || '',
      payerPhone: dec(tid, r.payer_phone) || '',
      payerAccountTitle: dec(tid, r.payer_account_title) || '',
      month: r.month || 'Current Session Fee',
      baseAmount: Number(r.base_amount || 0),
      gatewayFee: Number(r.gateway_fee || 0),
      totalAmount: Number(r.total_amount || 0),
      currency: r.currency || 'PKR',
      status: r.status || 'PENDING_VERIFICATION',
      verificationMode: String(r.verification_mode || 'slip_review').toLowerCase() === 'auto_instant' ? 'webhook_verified' : (r.verification_mode || 'slip_review'),
      proofReference: r.proof_reference || '',
      proofNotes: r.proof_notes || '',
      proofScreenshot: (() => {
        const rawShot = String(r.proof_screenshot || '').trim();
        if (!rawShot) return '';
        if (isMediaStorageUri(rawShot)) {
          const pt = signPaymentProofToken({ txnId: r.id, tenantId: r.tenant_id || tid, branchId, wingId });
          return pt ? `/api/school/payment-transactions/${r.id}/proof?pt=${encodeURIComponent(pt)}` : `/api/school/payment-transactions/${r.id}/proof`;
        }
        return rawShot;
      })(),
      proofStorageKey: isMediaStorageUri(r.proof_screenshot) ? parseMediaStorageUri(r.proof_screenshot) : '',
      hasProofScreenshot: Boolean(r.proof_screenshot),
      submittedByName: r.submitted_by_name || '',
      submittedByRole: r.submitted_by_role || 'parent',
      verifiedBy: r.verified_by || '',
      verifiedAt: r.verified_at || '',
      rejectionReason: r.rejection_reason || '',
      linkedFeeId: r.linked_fee_id || '',
      providerSessionId: r.provider_session_id || '',
      checkoutUrl: r.checkout_url || '',
      checkoutMode: r.checkout_mode || 'manual_slip',
      customFields,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    };
  };

  const liveMedia = createLiveMediaService({ sqliteDb, db });

  const PORTAL_ONLY_ROLES = new Set(['principal', 'teacher', 'accountant', 'student', 'parent']);

  const normalizeClassToken = (v) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');

  const gradeMatchesAssigned = (rowGrade, assignedClasses) => {
    const cleanRow = normalizeClassToken(rowGrade);
    if (!cleanRow || !Array.isArray(assignedClasses) || assignedClasses.length === 0) return false;
    for (const ac of assignedClasses) {
      const cleanAc = normalizeClassToken(ac);
      if (!cleanAc) continue;
      if (cleanAc === 'all' || cleanAc === 'allassigned' || cleanAc === cleanRow) return true;
      if (/^\D*\d+$/.test(cleanAc) && cleanRow.startsWith(cleanAc)) return true;
    }
    return false;
  };

  const resolveRowIsolation = (req, tid) => {
    const authRole = String(req?.user?.role || '').trim().toLowerCase();
    const isOwnerAccount = Boolean(req?.user && OWNER_ROLES.has(authRole));
    const isRealNonOwner = Boolean(req?.user && !isOwnerAccount && PORTAL_ONLY_ROLES.has(authRole));
    const effectiveRole = resolveUserRole(req) || (req?.user ? authRole : 'owner');
    const isOwnerEffective = !effectiveRole || OWNER_ROLES.has(effectiveRole);

    const linkedEntityId = String(req?.user?.linkedEntityId || '').trim();
    const linkedStudentIds = Array.isArray(req?.user?.linkedStudentIds) ? [...req.user.linkedStudentIds] : [];
    const assignedClasses = Array.isArray(req?.user?.assignedClasses) ? [...req.user.assignedClasses] : [];

    if (isRealNonOwner && sqliteDb) {
      if (effectiveRole === 'parent' && req.user?.id) {
        try {
          const linkRows = sqliteDb
            .prepare('SELECT student_id FROM local_school_parent_student_links WHERE tenant_id = ? AND parent_user_id = ?')
            .all(tid, req.user.id);
          for (const r of linkRows) {
            const sid = String(r.student_id || '').trim();
            if (sid && !linkedStudentIds.includes(sid)) linkedStudentIds.push(sid);
          }
        } catch {}
      }
      if (effectiveRole === 'teacher' && assignedClasses.length === 0 && linkedEntityId) {
        try {
          const tRow = sqliteDb
            .prepare('SELECT classes, incharge_class FROM local_school_teachers WHERE tenant_id = ? AND (id = ? OR emp_code = ?) LIMIT 1')
            .get(tid, linkedEntityId, linkedEntityId);
          if (tRow) {
            for (const raw of [tRow.classes, tRow.incharge_class]) {
              for (const part of String(raw || '').split(',')) {
                const p = part.trim();
                const lower = p.toLowerCase();
                if (p && lower !== 'all assigned' && lower !== 'assigned classes' && !assignedClasses.includes(p)) {
                  assignedClasses.push(p);
                }
              }
            }
          }
        } catch {}
      }
    }

    const allowedStudentIdSet = new Set(linkedStudentIds.filter(Boolean));
    if (effectiveRole === 'student' && linkedEntityId) {
      allowedStudentIdSet.add(linkedEntityId);
    }
    const allowedRollNoSet = new Set();
    const allowedStudentGradeList = [];

    if (sqliteDb && allowedStudentIdSet.size > 0) {
      try {
        const ids = Array.from(allowedStudentIdSet);
        const placeholders = ids.map(() => '?').join(',');
        const sRows = sqliteDb
          .prepare(`SELECT id, roll_no, grade FROM local_school_students WHERE tenant_id = ? AND (id IN (${placeholders}) OR roll_no IN (${placeholders}))`)
          .all(tid, ...ids, ...ids);
        for (const s of sRows) {
          if (s.id) allowedStudentIdSet.add(String(s.id).trim());
          if (s.roll_no) allowedRollNoSet.add(String(s.roll_no).trim().toLowerCase());
          if (s.grade && !allowedStudentGradeList.includes(String(s.grade).trim())) {
            allowedStudentGradeList.push(String(s.grade).trim());
          }
        }
      } catch {}
    }

    const isStrictStudent = isRealNonOwner && effectiveRole === 'student';
    const isStrictParent = isRealNonOwner && effectiveRole === 'parent';
    const isStrictTeacher = isRealNonOwner && effectiveRole === 'teacher';
    const isStrictSelfStudentOrParent = isStrictStudent || isStrictParent;

    const isStudentAllowed = (studentId, rollNo = '') => {
      if (!isStrictSelfStudentOrParent) return true;
      const sid = String(studentId || '').trim();
      const rno = String(rollNo || '').trim().toLowerCase();
      if (sid && allowedStudentIdSet.has(sid)) return true;
      if (rno && (allowedRollNoSet.has(rno) || allowedStudentIdSet.has(rno))) return true;
      return false;
    };

    const isGradeAllowedForTeacher = (grade) => {
      if (!isStrictTeacher) return true;
      return gradeMatchesAssigned(grade, assignedClasses);
    };

    const isGradeAllowedForStudentOrParent = (grade) => {
      if (!isStrictSelfStudentOrParent) return true;
      if (!grade) return false;
      const cleanG = normalizeClassToken(grade);
      if (!cleanG || cleanG === 'all' || cleanG === 'allgrades') return true;
      return allowedStudentGradeList.some((sg) => normalizeClassToken(sg) === cleanG);
    };

    return {
      effectiveRole,
      isOwnerEffective,
      isRealNonOwner,
      isStrictStudent,
      isStrictParent,
      isStrictTeacher,
      isStrictSelfStudentOrParent,
      linkedEntityId,
      allowedStudentIds: Array.from(allowedStudentIdSet),
      allowedStudentIdSet,
      allowedRollNoSet,
      allowedStudentGradeList,
      assignedClasses,
      isStudentAllowed,
      isGradeAllowedForTeacher,
      isGradeAllowedForStudentOrParent
    };
  };

  const redactTeacherForActor = (teacherObj, iso) => {
    if (!teacherObj || !iso) return teacherObj;
    const isSelf = Boolean(
      iso.linkedEntityId &&
      (teacherObj.id === iso.linkedEntityId || teacherObj.empCode === iso.linkedEntityId)
    );
    if (iso.isOwnerEffective || iso.effectiveRole === 'principal' || iso.effectiveRole === 'accountant' || isSelf) {
      return teacherObj;
    }
    return {
      ...teacherObj,
      cnic: '',
      passportNo: '',
      emergencyContact: '',
      address: '',
      salary: 'Protected',
      basicSalary: 0,
      salaryStatus: 'Restricted',
      lastSalaryMonth: ''
    };
  };

  const redactStaffForActor = (staffObj, iso) => {
    if (!staffObj || !iso) return staffObj;
    if (iso.isOwnerEffective || iso.effectiveRole === 'principal' || iso.effectiveRole === 'accountant') {
      return staffObj;
    }
    return {
      ...staffObj,
      cnic: '',
      passportNo: '',
      emergencyContact: '',
      address: ''
    };
  };

  return {
    sqliteDb,
    db,
    getCollectionDocs,
    memorySeedData,
    vault,
    resolveTenantId,
    OWNER_ROLES,
    resolveUserRole,
    requireOwnerRole,
    rejectRestrictedRole,
    defaultStudentsSeed,
    defaultFeesSeed,
    defaultTeachersSeed,
    dec,
    enc,
    normalizeScopeVal,
    isWingLockedHeader,
    resolveBranchWingScope,
    sendScopeError,
    assertRecordScopeAllowed,
    buildScopeSql,
    mapBranchRow,
    mapWingRow,
    ensureTenantBranchesAndWings,
    getBranchWingNameMaps,
    recordAudit,
    mapStudentRow,
    mapFeeRow,
    mapTeacherRow,
    mapStaffRow,
    mapPrincipalRow,
    mapPaymentTransactionRow,
    gradeMatchesAssigned,
    resolveRowIsolation,
    redactTeacherForActor,
    redactStaffForActor,
    ...liveMedia
  };
}
