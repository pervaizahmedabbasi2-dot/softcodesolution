export const SCS_AUTH_SESSION_KEY = 'scs_auth_session';
export const SCS_USER_DATA_KEY = 'user_data';
export const SCS_TENANT_ID_KEY = 'scs_tenant_id';

const CACHE_TTL_MS = 45_000;

interface CachedVerification {
  token: string;
  user: any;
  verifiedAt: number;
}

let cachedVerification: CachedVerification | null = null;
let pendingVerification: Promise<{ ok: boolean; user?: any; status?: number }> | null = null;
let pendingToken = '';

export function isValidSignedSessionFormat(token: string | null | undefined): boolean {
  const t = String(token || '').trim();
  return t.startsWith('scs_v3.') || t.startsWith('scs_v2.') || t.startsWith('scs_v1.');
}

export function getStoredSessionToken(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    const token = String(localStorage.getItem(SCS_AUTH_SESSION_KEY) || '').trim();
    if (!token) return '';
    if (!isValidSignedSessionFormat(token)) {
      localStorage.removeItem(SCS_AUTH_SESSION_KEY);
      localStorage.removeItem(SCS_USER_DATA_KEY);
      localStorage.removeItem('scs_auth_mock');
      return '';
    }
    return token;
  } catch {
    return '';
  }
}

export function invalidateSessionCache(): void {
  cachedVerification = null;
  pendingVerification = null;
  pendingToken = '';
}

export function clearClientAuthState(): void {
  invalidateSessionCache();
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(SCS_AUTH_SESSION_KEY);
    localStorage.removeItem(SCS_USER_DATA_KEY);
    localStorage.removeItem('scs_auth_mock');
    localStorage.removeItem(SCS_TENANT_ID_KEY);
  } catch {}
}

export async function verifyServerSession(expectedRole?: 'super_admin'): Promise<{ ok: boolean; user?: any; status?: number }> {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return { ok: true };
  }

  const token = getStoredSessionToken();
  if (!token) {
    clearClientAuthState();
    return { ok: false, status: 401 };
  }

  const now = Date.now();
  if (
    cachedVerification &&
    cachedVerification.token === token &&
    now - cachedVerification.verifiedAt < CACHE_TTL_MS &&
    cachedVerification.user
  ) {
    const roleMatches =
      !expectedRole || String(cachedVerification.user.role || '').toLowerCase() === expectedRole;
    return roleMatches ? { ok: true, user: cachedVerification.user } : { ok: false, status: 403 };
  }

  if (pendingVerification && pendingToken === token) {
    const result = await pendingVerification;
    if (!result.ok) return result;
    const roleMatches = !expectedRole || String(result.user?.role || '').toLowerCase() === expectedRole;
    return roleMatches ? result : { ok: false, status: 403 };
  }

  pendingToken = token;
  pendingVerification = (async () => {
    try {
      const response = await fetch('/api/auth/me', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-scs-session': token
        },
        credentials: 'include',
        cache: 'no-store'
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403 || response.status === 423) {
          clearClientAuthState();
        }
        return { ok: false, status: response.status };
      }

      const data = await response.json().catch(() => null);
      if (!data?.ok || !data?.user?.email || !data?.user?.role) {
        clearClientAuthState();
        return { ok: false, status: 401 };
      }

      cachedVerification = {
        token,
        user: data.user,
        verifiedAt: Date.now()
      };

      try {
        localStorage.setItem(SCS_USER_DATA_KEY, JSON.stringify(data.user));
        if (data.user.tenant_id) {
          localStorage.setItem(SCS_TENANT_ID_KEY, data.user.tenant_id);
        }
      } catch {}

      return { ok: true, user: data.user };
    } catch {
      return { ok: false, status: 0 };
    } finally {
      pendingVerification = null;
      pendingToken = '';
    }
  })();

  const result = await pendingVerification;
  if (!result.ok) return result;
  const roleMatches = !expectedRole || String(result.user?.role || '').toLowerCase() === expectedRole;
  return roleMatches ? result : { ok: false, status: 403 };
}
