import crypto from 'crypto';
import { getCryptoVault, isStrictSecretsRequired } from './crypto_vault.js';

export const SCHOOL_OWNER_ROLES = new Set([
  'owner',
  'super_admin',
  'client_admin',
  'school_admin',
  'business_owner',
  'admin'
]);

const SCHOOL_PORTAL_ROLES = new Set([
  'principal',
  'teacher',
  'accountant',
  'student',
  'parent'
]);

const parseStringList = (raw) => {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
      else list = raw.split(',');
    } catch {
      list = raw.split(',');
    }
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
};

const PROCESS_FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export function createSessionAuth(sqliteDb) {
  const vault = getCryptoVault(sqliteDb);
  const envSessionSecret = String(process.env.SCS_SESSION_SECRET || '').trim();

  if (isStrictSecretsRequired() && envSessionSecret.length < 32) {
    throw new Error('Strict secrets mode requires SCS_SESSION_SECRET (>= 32 characters).');
  }

  const secretSeed = String(envSessionSecret || vault.blindKey || PROCESS_FALLBACK_SESSION_SECRET);
  const SESSION_HMAC_KEY = crypto
    .createHmac('sha3-512', secretSeed)
    .update('scs-session-v2')
    .digest();
  const SESSION_BLAKE2B_KEY = Buffer.from(
    crypto.hkdfSync('sha3-512', SESSION_HMAC_KEY, Buffer.from('softcode-session-v3'), Buffer.from('hmac-blake2b512'), 64)
  );
  const LEGACY_SESSION_HMAC_KEY = crypto
    .createHmac('sha256', secretSeed)
    .update('scs-session-v1')
    .digest();
  const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

  const issueSessionToken = (user) => {
    const role = String(user?.role || 'client_admin').trim().toLowerCase() || 'client_admin';
    const schoolRole = String(user?.schoolRole || user?.school_role || (SCHOOL_PORTAL_ROLES.has(role) ? role : '')).trim().toLowerCase();
    const linkedEntityId = String(user?.linkedEntityId || user?.linked_entity_id || '').trim();
    const linkedStudentIds = parseStringList(user?.linkedStudentIds ?? user?.linked_student_ids_json);
    if ((schoolRole === 'student' || role === 'student') && linkedEntityId && !linkedStudentIds.includes(linkedEntityId)) {
      linkedStudentIds.unshift(linkedEntityId);
    }
    const assignedClasses = parseStringList(user?.assignedClasses ?? user?.assigned_classes_json);
    const branchId = String(user?.branchId || user?.branch_id || '').trim();
    const wingId = String(user?.wingId || user?.wing_id || '').trim();
    const wingScopeLocked = Boolean(user?.wingScopeLocked ?? (user?.wing_scope_locked === 1 || user?.wing_scope_locked === true));
    const fullName = String(user?.fullName || user?.full_name || user?.name || '').trim();
    const portalUserId = String(user?.portalUserId || user?.portal_user_id || user?.id || '').trim();

    const payload = {
      uid: String(user?.id || ''),
      tid: String(user?.tenant_id || user?.tid || 'tenant-root-platform').trim() || 'tenant-root-platform',
      email: String(user?.email || '').toLowerCase().trim(),
      role,
      portalType: String(user?.portal_type || user?.portalType || (role === 'super_admin' ? 'superadmin' : (schoolRole || 'platform'))),
      ...(fullName ? { fullName } : {}),
      ...(schoolRole ? { schoolRole } : {}),
      ...(linkedEntityId ? { linkedEntityId } : {}),
      ...(linkedStudentIds.length > 0 ? { linkedStudentIds } : {}),
      ...(assignedClasses.length > 0 ? { assignedClasses } : {}),
      ...(branchId ? { branchId } : {}),
      ...(wingId ? { wingId } : {}),
      ...(wingScopeLocked ? { wingScopeLocked: true } : {}),
      ...(portalUserId ? { portalUserId } : {}),
      exp: Date.now() + SESSION_TTL_MS
    };
    const payloadB64u = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sha3MacB64u = crypto.createHmac('sha3-512', SESSION_HMAC_KEY).update(payloadB64u).digest('base64url');
    const blake2bMacB64u = crypto.createHmac('blake2b512', SESSION_BLAKE2B_KEY).update(payloadB64u).digest('base64url');
    return `scs_v3.${payloadB64u}.${sha3MacB64u}.${blake2bMacB64u}`;
  };

  const verifySessionRequest = (req) => {
    const authHeader = String(req?.headers?.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearer || String(req?.headers?.['x-scs-session'] || '').trim();
    if (!token) return null;

    const parts = token.split('.');
    try {
      if (token.startsWith('scs_v3.') && parts.length === 4) {
        const [, payloadB64u, sha3MacB64u, blake2bMacB64u] = parts;
        const expectedSha3 = crypto.createHmac('sha3-512', SESSION_HMAC_KEY).update(payloadB64u).digest('base64url');
        const expectedBlake2b = crypto.createHmac('blake2b512', SESSION_BLAKE2B_KEY).update(payloadB64u).digest('base64url');
        if (sha3MacB64u.length !== expectedSha3.length || blake2bMacB64u.length !== expectedBlake2b.length) return null;
        if (!crypto.timingSafeEqual(Buffer.from(sha3MacB64u), Buffer.from(expectedSha3))) return null;
        if (!crypto.timingSafeEqual(Buffer.from(blake2bMacB64u), Buffer.from(expectedBlake2b))) return null;
        const decoded = JSON.parse(Buffer.from(payloadB64u, 'base64url').toString('utf8'));
        if (!decoded || !decoded.email || !decoded.exp || decoded.exp < Date.now()) return null;
        return decoded;
      }

      if ((token.startsWith('scs_v2.') || token.startsWith('scs_v1.')) && parts.length === 3) {
        const [prefix, payloadB64u, sigB64u] = parts;
        const expectedSig = prefix === 'scs_v2'
          ? crypto.createHmac('sha3-512', SESSION_HMAC_KEY).update(payloadB64u).digest('base64url')
          : crypto.createHmac('sha256', LEGACY_SESSION_HMAC_KEY).update(payloadB64u).digest('base64url');
        if (sigB64u.length !== expectedSig.length) return null;
        if (!crypto.timingSafeEqual(Buffer.from(sigB64u), Buffer.from(expectedSig))) return null;
        const decoded = JSON.parse(Buffer.from(payloadB64u, 'base64url').toString('utf8'));
        if (!decoded || !decoded.email || !decoded.exp || decoded.exp < Date.now()) return null;
        return decoded;
      }
      return null;
    } catch {
      return null;
    }
  };

  const inspectLiveAccount = (session) => {
    if (!sqliteDb || !session || String(session.role || '').toLowerCase() === 'super_admin') {
      return { error: null, liveUser: null };
    }
    let liveUser = null;
    try {
      const emailLower = String(session.email || '').toLowerCase().trim();
      const emailBlindIdx = emailLower ? vault.blindIndex(emailLower, 'email') : '';
      const sessionTid = String(session.tid || '').trim();
      const tRow = sqliteDb
        .prepare('SELECT status FROM local_tenants WHERE id = ? OR (email_blind_idx != \'\' AND email_blind_idx = ?) LIMIT 1')
        .get(session.uid || '', emailBlindIdx || '');
      if (tRow) {
        const st = String(tRow.status || '').toUpperCase();
        if (st === 'LOCKED_FAILED_ATTEMPTS' || st === 'LOGIN_DISABLED' || st === 'SUSPENDED' || st === 'REJECTED') {
          return {
            error: {
              status: st === 'LOCKED_FAILED_ATTEMPTS' ? 423 : 403,
              code: 'ACCOUNT_DISABLED',
              message: 'Account access has been locked or suspended.'
            },
            liveUser: null
          };
        }
      }

      let uRow = null;
      try {
        uRow = sqliteDb
          .prepare(`
            SELECT id, tenant_id, status, role, full_name, school_role, linked_entity_id,
                   linked_student_ids_json, assigned_classes_json, branch_id, wing_id, wing_scope_locked, portal_user_id
            FROM auth_users
            WHERE id = ? OR (email_blind_idx IS NOT NULL AND email_blind_idx != '' AND email_blind_idx = ?)
            LIMIT 1
          `)
          .get(session.uid || '', emailBlindIdx || '');
      } catch {
        uRow = sqliteDb
          .prepare("SELECT id, tenant_id, status, role FROM auth_users WHERE id = ? OR (email_blind_idx IS NOT NULL AND email_blind_idx != '' AND email_blind_idx = ?) LIMIT 1")
          .get(session.uid || '', emailBlindIdx || '');
      }
      if (uRow) {
        const ust = String(uRow.status || '').toUpperCase();
        if (ust === 'LOCKED' || ust === 'DISABLED' || ust === 'SUSPENDED' || ust === 'REVOKED' || ust === 'DELETED') {
          return {
            error: {
              status: 403,
              code: 'ACCOUNT_DISABLED',
              message: 'User session is no longer active.'
            },
            liveUser: null
          };
        }
        let linkedFromLinks = [];
        try {
          const linkRows = sqliteDb
            .prepare('SELECT student_id FROM local_school_parent_student_links WHERE tenant_id = ? AND parent_user_id = ?')
            .all(uRow.tenant_id || sessionTid, uRow.id);
          linkedFromLinks = linkRows.map((lr) => String(lr.student_id || '').trim()).filter(Boolean);
        } catch {}
        liveUser = { ...uRow, _linkedFromLinks: linkedFromLinks };
      }
    } catch {
      // ignore optional lookup errors on partial test schemas
    }
    return { error: null, liveUser };
  };

  const attachSessionContext = (req, res, session, liveUser = null) => {
    const role = String(liveUser?.role || session.role || 'client_admin').trim().toLowerCase() || 'client_admin';
    const tokenTid = String(liveUser?.tenant_id || session.tid || 'tenant-root-platform').trim() || 'tenant-root-platform';
    const isSuperAdmin = role === 'super_admin';

    const reqHeaderTid = String(req.headers?.['x-tenant-id'] || '').trim();
    const reqQueryTid = String(req.query?.tenantId || '').trim();
    const reqBodyTid = String(req.body?.tenantId || req.body?.tenant_id || '').trim();

    if (!isSuperAdmin) {
      for (const candidate of [reqHeaderTid, reqQueryTid, reqBodyTid]) {
        if (candidate && candidate !== tokenTid) {
          res.status(403).json({
            ok: false,
            code: 'TENANT_FORBIDDEN',
            error: 'TENANT_FORBIDDEN',
            message: 'Cross-tenant access or tenant header override is forbidden.'
          });
          return false;
        }
      }
      req.headers['x-tenant-id'] = tokenTid;
    }

    const headerRole = String(req.headers?.['x-user-role'] || '').trim().toLowerCase();
    if (!SCHOOL_OWNER_ROLES.has(role) && headerRole && headerRole !== role) {
      res.status(403).json({
        ok: false,
        code: 'ROLE_SPOOFING_FORBIDDEN',
        error: 'ROLE_SPOOFING_FORBIDDEN',
        message: 'Role header escalation is forbidden.'
      });
      return false;
    }

    const effectiveTid = isSuperAdmin
      ? (reqHeaderTid || reqQueryTid || reqBodyTid || tokenTid)
      : tokenTid;

    const schoolRole = String(liveUser?.school_role || session.schoolRole || (SCHOOL_PORTAL_ROLES.has(role) ? role : '')).trim().toLowerCase();
    const linkedEntityId = String(liveUser?.linked_entity_id ?? session.linkedEntityId ?? '').trim();
    const linkedStudentIds = parseStringList([
      ...parseStringList(liveUser?.linked_student_ids_json),
      ...parseStringList(liveUser?._linkedFromLinks),
      ...parseStringList(session.linkedStudentIds),
      ...((schoolRole === 'student' || role === 'student') && linkedEntityId ? [linkedEntityId] : [])
    ]);
    const assignedClasses = parseStringList(
      liveUser && liveUser.assigned_classes_json !== undefined
        ? liveUser.assigned_classes_json
        : session.assignedClasses
    );
    const assignedBranchId = String(liveUser?.branch_id ?? session.branchId ?? '').trim();
    const assignedWingId = String(liveUser?.wing_id ?? session.wingId ?? '').trim();
    const wingScopeLocked = Boolean(
      liveUser && liveUser.wing_scope_locked !== undefined
        ? (liveUser.wing_scope_locked === 1 || liveUser.wing_scope_locked === true)
        : session.wingScopeLocked
    );
    const decryptedLiveName = liveUser?.full_name ? String(vault.decryptField(effectiveTid, liveUser.full_name) || '').trim() : '';
    const fullName = decryptedLiveName || String(session.fullName || '').trim();
    const portalUserId = String(liveUser?.portal_user_id || session.portalUserId || session.uid || '').trim();

    if (!SCHOOL_OWNER_ROLES.has(role)) {
      if (assignedBranchId && assignedBranchId.toUpperCase() !== 'ALL') {
        const branchCandidates = [
          req.headers?.['x-branch-id'],
          req.query?.branch_id,
          req.query?.branchId,
          req.body?.branchId,
          req.body?.branch_id
        ];
        for (const cand of branchCandidates) {
          const clean = String(cand || '').trim();
          if (clean && clean.toUpperCase() !== 'ALL' && clean !== assignedBranchId) {
            res.status(403).json({
              ok: false,
              code: 'BRANCH_SCOPE_FORBIDDEN',
              error: 'BRANCH_SCOPE_FORBIDDEN',
              message: `Account is locked to branch '${assignedBranchId}' and cannot access branch '${clean}'.`
            });
            return false;
          }
        }
        req.headers['x-branch-id'] = assignedBranchId;
      }
      if (wingScopeLocked && assignedWingId && assignedWingId.toUpperCase() !== 'ALL') {
        const wingCandidates = [
          req.headers?.['x-wing-id'],
          req.query?.wing_id,
          req.query?.wingId,
          req.body?.wingId,
          req.body?.wing_id
        ];
        for (const cand of wingCandidates) {
          const clean = String(cand || '').trim();
          if (clean && clean.toUpperCase() !== 'ALL' && clean !== assignedWingId) {
            res.status(403).json({
              ok: false,
              code: 'WING_SCOPE_FORBIDDEN',
              error: 'WING_SCOPE_FORBIDDEN',
              message: `Account is locked to wing '${assignedWingId}' and cannot access wing '${clean}'.`
            });
            return false;
          }
        }
        req.headers['x-wing-id'] = assignedWingId;
        req.headers['x-wing-scope-locked'] = 'true';
      }
      if (fullName && !req.headers['x-user-name']) {
        req.headers['x-user-name'] = fullName;
      }
    }

    req.session = session;
    req.tenantId = effectiveTid;
    req.user = {
      id: String(liveUser?.id || session.uid || ''),
      uid: String(liveUser?.id || session.uid || ''),
      tenant_id: effectiveTid,
      tid: effectiveTid,
      token_tenant_id: tokenTid,
      email: String(session.email || '').toLowerCase().trim(),
      role,
      portalType: String(session.portalType || (isSuperAdmin ? 'superadmin' : (schoolRole || 'platform'))),
      fullName,
      schoolRole,
      linkedEntityId,
      linkedStudentIds,
      assignedClasses,
      branchId: assignedBranchId,
      wingId: assignedWingId,
      wingScopeLocked,
      portalUserId
    };
    return true;
  };

  const requireAuthSession = (req, res, next) => {
    const session = verifySessionRequest(req);
    if (!session) {
      return res.status(401).json({
        ok: false,
        code: 'SESSION_REQUIRED',
        error: 'SESSION_REQUIRED',
        message: 'Signed authentication session required.'
      });
    }
    const { error: revoked, liveUser } = inspectLiveAccount(session);
    if (revoked) {
      return res.status(revoked.status).json({ ok: false, code: revoked.code, message: revoked.message });
    }
    if (!attachSessionContext(req, res, session, liveUser)) {
      return;
    }
    return next();
  };

  const requireSuperAdmin = (req, res, next) => {
    const runRoleCheck = () => {
      const role = String(req.user?.role || '').toLowerCase();
      if (role !== 'super_admin') {
        return res.status(403).json({
          ok: false,
          code: 'SUPERADMIN_REQUIRED',
          error: 'SUPERADMIN_REQUIRED',
          message: 'SuperAdmin authorization is required for this endpoint.'
        });
      }
      return next();
    };
    if (!req.user) {
      return requireAuthSession(req, res, runRoleCheck);
    }
    return runRoleCheck();
  };

  const requireRoles = (...allowedRoles) => {
    const normalized = new Set(allowedRoles.map((r) => String(r).trim().toLowerCase()));
    return (req, res, next) => {
      const check = () => {
        const role = String(req.user?.role || '').toLowerCase();
        if (!normalized.has(role)) {
          return res.status(403).json({
            ok: false,
            code: 'ROLE_FORBIDDEN',
            error: 'ROLE_FORBIDDEN',
            message: 'Your account role does not have permission for this action.'
          });
        }
        return next();
      };
      if (!req.user) {
        return requireAuthSession(req, res, check);
      }
      return check();
    };
  };

  const computeTenantActivationState = (tenantId, role = 'client_admin', email = '') => {
    const normRole = String(role || 'client_admin').trim().toLowerCase();
    if (normRole === 'super_admin') {
      return {
        accountStatus: 'ACTIVE',
        hasActiveSubscription: true,
        requiresActivation: false,
        pendingPaymentApproval: false,
        pendingInvoice: null,
        planId: 'enterprise',
        billingCycle: 'monthly',
        activeSubscription: null
      };
    }

    const cleanTid = String(tenantId || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!sqliteDb) {
      return {
        accountStatus: 'ACTIVE',
        hasActiveSubscription: true,
        requiresActivation: false,
        pendingPaymentApproval: false,
        pendingInvoice: null,
        planId: '',
        billingCycle: 'monthly',
        activeSubscription: null
      };
    }

    let subRow = null;
    try {
      if (cleanTid) {
        subRow = sqliteDb
          .prepare('SELECT plan_id, status, billing_cycle, amount, updated_at FROM platform_subscriptions WHERE tenant_id = ? LIMIT 1')
          .get(cleanTid);
      }
    } catch {}

    let tenantRow = null;
    try {
      if (cleanTid) {
        tenantRow = sqliteDb
          .prepare('SELECT id, tenant_id, status, business_type FROM local_tenants WHERE tenant_id = ? OR id = ? LIMIT 1')
          .get(cleanTid, cleanTid);
      }
      if (!tenantRow && cleanEmail) {
        const emailBlindIdx = vault.blindIndex(cleanEmail, 'email');
        if (emailBlindIdx) {
          tenantRow = sqliteDb
            .prepare('SELECT id, tenant_id, status, business_type FROM local_tenants WHERE email_blind_idx = ? LIMIT 1')
            .get(emailBlindIdx);
        }
      }
    } catch {}

    let authRow = null;
    try {
      if (cleanEmail) {
        const emailBlindIdx = vault.blindIndex(cleanEmail, 'email');
        if (emailBlindIdx) {
          authRow = sqliteDb
            .prepare('SELECT status, role FROM auth_users WHERE email_blind_idx = ? LIMIT 1')
            .get(emailBlindIdx);
        }
      }
      if (!authRow && cleanTid) {
        authRow = sqliteDb
          .prepare("SELECT status, role FROM auth_users WHERE tenant_id = ? AND role = 'client_admin' LIMIT 1")
          .get(cleanTid);
      }
    } catch {}

    let pendingTx = null;
    try {
      if (cleanTid) {
        pendingTx = sqliteDb
          .prepare(`
            SELECT id, invoice_number, amount, amount_numeric, gateway_id, payment_method, status, billing_cycle, created_at
            FROM platform_transactions
            WHERE tenant_id = ? AND status IN ('PENDING_APPROVAL', 'PENDING_PAYMENT')
            ORDER BY created_at DESC LIMIT 1
          `)
          .get(cleanTid);
      }
    } catch {}

    const subStatusLower = String(subRow?.status || '').trim().toLowerCase();
    const subActive = ['active', 'trial', 'manual'].includes(subStatusLower);
    const tStatusUpper = String(tenantRow?.status || '').trim().toUpperCase();
    const uStatusUpper = String(authRow?.status || '').trim().toUpperCase();
    const tenantActive = ['ACTIVE', 'APPROVED'].includes(tStatusUpper);

    const PENDING_SET = new Set([
      'PENDING',
      'PENDING_VERIFICATION',
      'PENDING_PAYMENT',
      'PAYMENT_VERIFICATION_PENDING',
      'PENDING_APPROVAL'
    ]);

    const explicitlyPending =
      (tenantRow && PENDING_SET.has(tStatusUpper)) ||
      (!tenantRow && authRow && PENDING_SET.has(uStatusUpper));

    const hasActiveSubscription = subActive || tenantActive || !explicitlyPending;
    const requiresActivation = !hasActiveSubscription;
    const pendingPaymentApproval =
      requiresActivation &&
      Boolean(pendingTx && String(pendingTx.status || '').toUpperCase() === 'PENDING_APPROVAL');

    let accountStatus = tStatusUpper || uStatusUpper || 'ACTIVE';
    if (hasActiveSubscription) {
      accountStatus = 'ACTIVE';
    } else if (pendingPaymentApproval) {
      accountStatus = 'PAYMENT_VERIFICATION_PENDING';
    } else if (!PENDING_SET.has(accountStatus)) {
      accountStatus = 'PENDING';
    }

    const pendingInvoice = pendingTx
      ? {
          id: pendingTx.id,
          invoice_number: pendingTx.invoice_number,
          amount: Number(pendingTx.amount_numeric || 0) || pendingTx.amount,
          gateway_id: pendingTx.gateway_id,
          payment_method: pendingTx.payment_method,
          status: pendingTx.status,
          created_at: pendingTx.created_at
        }
      : null;

    return {
      accountStatus,
      hasActiveSubscription,
      requiresActivation,
      pendingPaymentApproval,
      pendingInvoice,
      planId: String(subRow?.plan_id || '').trim().toLowerCase(),
      billingCycle: String(subRow?.billing_cycle || pendingTx?.billing_cycle || 'monthly').trim().toLowerCase(),
      activeSubscription: subRow
        ? {
            planId: subRow.plan_id,
            status: subRow.status,
            billingCycle: subRow.billing_cycle,
            amount: Number(subRow.amount || 0),
            updatedAt: subRow.updated_at || ''
          }
        : null
    };
  };

  const requireActiveSubscription = (req, res, next) => {
    if (req.demoSandbox) {
      return next();
    }
    const runCheck = () => {
      const role = String(req.user?.role || '').toLowerCase();
      if (role === 'super_admin') {
        return next();
      }
      const tid = String(req.tenantId || req.user?.tenant_id || '').trim();
      const state = computeTenantActivationState(tid, role, req.user?.email || '');
      if (state.requiresActivation) {
        return res.status(402).json({
          ok: false,
          code: 'SUBSCRIPTION_ACTIVATION_REQUIRED',
          error: 'SUBSCRIPTION_ACTIVATION_REQUIRED',
          requiresActivation: true,
          pendingPaymentApproval: state.pendingPaymentApproval,
          accountStatus: state.accountStatus,
          message: state.pendingPaymentApproval
            ? 'Payment verification is pending SuperAdmin approval. Workspace writes are locked until approved.'
            : 'Please activate a subscription plan to access production ERP modules.'
        });
      }
      return next();
    };
    if (!req.user) {
      return requireAuthSession(req, res, runCheck);
    }
    return runCheck();
  };

  return {
    issueSessionToken,
    verifySessionRequest,
    attachSessionContext,
    requireAuthSession,
    requireSuperAdmin,
    requireRoles,
    computeTenantActivationState,
    requireActiveSubscription
  };
}
