const OWNER_ACCOUNT_ROLES = new Set([
  'owner',
  'admin',
  'client_admin',
  'school_admin',
  'business_owner',
]);

const NON_OWNER_PORTAL_ROLES = new Set([
  'principal',
  'accountant',
  'fee_clerk',
  'bursar',
  'teacher',
  'student',
  'parent',
  'student_guardian',
  'guardian',
  'staff',
]);

let runtimeAuditReadOnlyFlag: boolean | null = null;

export function setOwnerAuditReadOnlyRuntime(active: boolean | null): void {
  runtimeAuditReadOnlyFlag = active;
}

export function isOwnerAuditReadOnlyActive(): boolean {
  if (runtimeAuditReadOnlyFlag !== null) {
    return runtimeAuditReadOnlyFlag;
  }
  if (typeof localStorage === 'undefined') return false;
  try {
    const userDataRaw = localStorage.getItem('user_data');
    if (!userDataRaw) return false;
    const u = JSON.parse(userDataRaw);
    const role = String(u?.role || '').trim().toLowerCase();
    const pt = String(u?.portal_type || '').trim().toLowerCase();

    if (role === 'super_admin' || role === 'superadmin') return false;
    if (!OWNER_ACCOUNT_ROLES.has(role)) return false;
    if (NON_OWNER_PORTAL_ROLES.has(pt)) return false;

    const activePortalUserRaw = localStorage.getItem('activeSchoolPortalUser');
    if (activePortalUserRaw) {
      try {
        const pu = JSON.parse(activePortalUserRaw);
        const puRole = String(pu?.role || '').trim().toLowerCase();
        if (NON_OWNER_PORTAL_ROLES.has(puRole)) {
          return false;
        }
      } catch {}
    }

    const activeRole = String(localStorage.getItem('activeSchoolRole') || 'owner').trim().toLowerCase();
    return activeRole !== 'owner' && NON_OWNER_PORTAL_ROLES.has(activeRole);
  } catch {
    return false;
  }
}
