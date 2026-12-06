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
    const payload = {
      uid: String(user?.id || ''),
      tid: String(user?.tenant_id || user?.tid || 'tenant-root-platform').trim() || 'tenant-root-platform',
      email: String(user?.email || '').toLowerCase().trim(),
      role,
      portalType: String(user?.portal_type || user?.portalType || (role === 'super_admin' ? 'superadmin' : 'platform')),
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

  const checkAccountRevoked = (session) => {
    if (!sqliteDb || !session || String(session.role || '').toLowerCase() === 'super_admin') {
      return null;
    }
    try {
      const emailLower = String(session.email || '').toLowerCase().trim();
      const emailBlindIdx = emailLower ? vault.blindIndex(emailLower, 'email') : '';
      const tRow = sqliteDb
        .prepare('SELECT status FROM local_tenants WHERE id = ? OR email_blind_idx = ? LIMIT 1')
        .get(session.uid || '', emailBlindIdx);
      if (tRow) {
        const st = String(tRow.status || '').toUpperCase();
        if (st === 'LOCKED_FAILED_ATTEMPTS' || st === 'LOGIN_DISABLED' || st === 'SUSPENDED' || st === 'REJECTED') {
          return {
            status: st === 'LOCKED_FAILED_ATTEMPTS' ? 423 : 403,
            code: 'ACCOUNT_DISABLED',
            message: 'Account access has been locked or suspended.'
          };
        }
      }
      const uRow = sqliteDb
        .prepare('SELECT status FROM auth_users WHERE id = ? OR email_blind_idx = ? LIMIT 1')
        .get(session.uid || '', emailBlindIdx);
      if (uRow) {
        const ust = String(uRow.status || '').toUpperCase();
        if (ust === 'LOCKED' || ust === 'DISABLED' || ust === 'SUSPENDED' || ust === 'REVOKED') {
          return {
            status: 403,
            code: 'ACCOUNT_DISABLED',
            message: 'User session is no longer active.'
          };
        }
      }
    } catch {
      // ignore optional lookup errors on partial test schemas
    }
    return null;
  };

  const attachSessionContext = (req, res, session) => {
    const role = String(session.role || 'client_admin').trim().toLowerCase() || 'client_admin';
    const tokenTid = String(session.tid || 'tenant-root-platform').trim() || 'tenant-root-platform';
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

    req.session = session;
    req.tenantId = effectiveTid;
    req.user = {
      id: String(session.uid || ''),
      uid: String(session.uid || ''),
      tenant_id: effectiveTid,
      tid: effectiveTid,
      token_tenant_id: tokenTid,
      email: String(session.email || '').toLowerCase().trim(),
      role,
      portalType: String(session.portalType || (isSuperAdmin ? 'superadmin' : 'platform'))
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
    const revoked = checkAccountRevoked(session);
    if (revoked) {
      return res.status(revoked.status).json({ ok: false, code: revoked.code, message: revoked.message });
    }
    if (!attachSessionContext(req, res, session)) {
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

  return {
    issueSessionToken,
    verifySessionRequest,
    attachSessionContext,
    requireAuthSession,
    requireSuperAdmin,
    requireRoles
  };
}
