export const DEMO_TOKEN_SESSION_KEY = 'scs_active_demo_token';
export const DEMO_EXPIRES_SESSION_KEY = 'scs_demo_expires_at';

let runtimeDemoActive = false;
let runtimeDemoToken = '';
let runtimeDemoRole = 'owner';
let runtimeDemoExpiredHandler: (() => void) | null = null;
let expiredDispatched = false;

export function setActiveDemoSandbox(
  opts: { active: boolean; token?: string; role?: string; onExpired?: () => void } | null
): void {
  if (!opts || !opts.active) {
    runtimeDemoActive = false;
    runtimeDemoToken = '';
    runtimeDemoRole = 'owner';
    runtimeDemoExpiredHandler = null;
    expiredDispatched = false;
    return;
  }
  runtimeDemoActive = true;
  if (opts.token) runtimeDemoToken = String(opts.token).trim();
  if (opts.role) runtimeDemoRole = String(opts.role).trim().toLowerCase() || 'owner';
  if (opts.onExpired) runtimeDemoExpiredHandler = opts.onExpired;
  expiredDispatched = false;
}

export function clearActiveDemoSandbox(clearSession = true): void {
  runtimeDemoActive = false;
  runtimeDemoToken = '';
  runtimeDemoRole = 'owner';
  runtimeDemoExpiredHandler = null;
  expiredDispatched = false;
  if (clearSession && typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(DEMO_TOKEN_SESSION_KEY);
      sessionStorage.removeItem(DEMO_EXPIRES_SESSION_KEY);
    } catch {}
  }
}

export function isActiveDemoSandbox(): boolean {
  if (runtimeDemoActive) return true;
  if (typeof window !== 'undefined' && String(window.location?.pathname || '').startsWith('/demo')) {
    return Boolean(getActiveDemoToken());
  }
  return false;
}

export function getActiveDemoToken(): string {
  if (runtimeDemoToken) return runtimeDemoToken;
  if (typeof sessionStorage !== 'undefined') {
    try {
      return String(sessionStorage.getItem(DEMO_TOKEN_SESSION_KEY) || '').trim();
    } catch {}
  }
  return '';
}

export function setActiveDemoRole(role: string): void {
  const clean = String(role || 'owner').trim().toLowerCase();
  if (clean) runtimeDemoRole = clean;
}

export function getActiveDemoRole(): string {
  return runtimeDemoRole || 'owner';
}

export function persistDemoSessionStorage(token: string, expiresAtMs: number): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(DEMO_TOKEN_SESSION_KEY, token);
    sessionStorage.setItem(DEMO_EXPIRES_SESSION_KEY, String(expiresAtMs));
  } catch {}
}

export function readStoredDemoToken(): string {
  if (typeof sessionStorage === 'undefined') return '';
  try {
    return String(sessionStorage.getItem(DEMO_TOKEN_SESSION_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function notifyDemoSessionExpired(): void {
  if (expiredDispatched) return;
  expiredDispatched = true;
  const handler = runtimeDemoExpiredHandler;
  clearActiveDemoSandbox(true);
  if (handler) {
    try {
      handler();
    } catch {}
  }
}
