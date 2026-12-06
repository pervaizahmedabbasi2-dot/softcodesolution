import { createSessionAuth } from '../../backend/auth_security/session_auth.js';

function getSessionAuthInstance(runtimeOrDb) {
  if (runtimeOrDb?.sessionAuth) return runtimeOrDb.sessionAuth;
  const db = runtimeOrDb?.sqliteDb ?? runtimeOrDb;
  return createSessionAuth(db);
}

export function mintSessionToken(runtimeOrDb, {
  id,
  tenantId = 'tenant-root-platform',
  email,
  role = 'owner',
  portalType
} = {}) {
  const sessionAuth = getSessionAuthInstance(runtimeOrDb);
  const normalizedRole = String(role || 'owner').trim().toLowerCase();
  const normalizedTid = String(tenantId || 'tenant-root-platform').trim();
  const resolvedEmail = String(
    email || `${normalizedRole}.${normalizedTid.replace(/[^a-z0-9_-]/gi, '')}@softcode.test`
  ).toLowerCase();
  return sessionAuth.issueSessionToken({
    id: id || `usr-${normalizedRole}-${normalizedTid}`,
    tenant_id: normalizedTid,
    email: resolvedEmail,
    role: normalizedRole,
    portal_type: portalType || (normalizedRole === 'super_admin' ? 'superadmin' : 'platform')
  });
}

export function authHeaders(runtimeOrDb, {
  tenantId = 'tenant-root-platform',
  role = 'owner',
  userId,
  email,
  extra = {}
} = {}) {
  const token = mintSessionToken(runtimeOrDb, {
    id: userId,
    tenantId,
    email,
    role
  });
  return {
    'x-tenant-id': tenantId,
    Authorization: `Bearer ${token}`,
    ...extra
  };
}

export function superAdminHeaders(runtimeOrDb, extra = {}) {
  const token = mintSessionToken(runtimeOrDb, {
    id: 'usr-superadmin-root',
    tenantId: 'tenant-root-platform',
    email: 'pervaizahmedabbasi786@gmail.com',
    role: 'super_admin',
    portalType: 'superadmin'
  });
  return {
    Authorization: `Bearer ${token}`,
    ...extra
  };
}

/**
 * Wraps global fetch for tenant-scoped school test suites so existing multi-role
 * tests automatically attach a valid signed owner Bearer token for each
 * request's x-tenant-id while keeping webhooks, device-secret hardware
 * punches, and signed ?mt= media stream tests unauthenticated.
 */
export function createTenantScopedFetch(getRuntime, baseFetch = globalThis.fetch) {
  const tokenCache = new Map();
  return async (input, init = {}) => {
    const urlStr = typeof input === 'string' ? input : String(input?.url || '');
    const headers = new Headers(init?.headers || (typeof input !== 'string' ? input?.headers : undefined) || {});

    const isWebhook = urlStr.includes('/payment-gateways/webhook');
    const isDeviceHardwarePunch =
      urlStr.includes('/attendance/hardware-punch') &&
      (headers.has('x-device-secret') || headers.has('x-device-id'));

    if (!headers.has('authorization') && headers.has('x-tenant-id') && !isWebhook && !isDeviceHardwarePunch) {
      const tenantId = String(headers.get('x-tenant-id') || '').trim();
      const runtime = getRuntime();
      if (tenantId && runtime) {
        let token = tokenCache.get(tenantId);
        if (!token) {
          token = mintSessionToken(runtime, {
            tenantId,
            role: 'owner'
          });
          tokenCache.set(tenantId, token);
        }
        headers.set('authorization', `Bearer ${token}`);
      }
    }

    return baseFetch(input, { ...init, headers });
  };
}
