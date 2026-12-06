import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { verifyServerSession } from '../session-client';

export const superAdminGuard: CanActivateFn = async () => {
  const router = inject(Router);
  if (typeof localStorage === 'undefined') return true;

  const verification = await verifyServerSession('super_admin');
  if (verification.ok) {
    return true;
  }

  return router.createUrlTree(['/login']);
};
