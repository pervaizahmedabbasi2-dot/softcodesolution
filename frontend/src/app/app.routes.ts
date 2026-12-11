import { Routes } from '@angular/router';
import { authGuard } from './auth_security/guards/auth.guard';
import { superAdminGuard } from './auth_security/guards/superadmin.guard';

/**
 * Step 4.1 — Route-Level Lazy Loading:
 * Every top-level route uses dynamic `loadComponent` so unauthenticated visitors
 * only download the route they open, while DashboardComponent and its business
 * hubs are split into dedicated on-demand chunks.
 */
export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./softcodesolution_platform/landing-page/landing-page.component').then(
        (m) => m.LandingPageComponent
      ),
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./auth_security/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./auth_security/register/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadChildren: () =>
      import('./dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES),
  },
  {
    path: 'superadmin',
    canActivate: [superAdminGuard],
    loadChildren: () =>
      import('./dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES),
  },
  {
    path: 'legal',
    loadComponent: () =>
      import('./softcodesolution_platform/landing-page/legal/legal.component').then(
        (m) => m.LegalComponent
      ),
  },
  {
    path: 'mirroring',
    loadComponent: () =>
      import('./softcodesolution_platform/landing-page/mirroring/mirroring.component').then(
        (m) => m.MirroringComponent
      ),
  },
  {
    path: 'hybrid-sync',
    loadComponent: () =>
      import('./softcodesolution_platform/landing-page/hybrid-sync/hybrid-sync.component').then(
        (m) => m.HybridSyncComponent
      ),
  },
  {
    path: 'triple-backup',
    loadComponent: () =>
      import('./softcodesolution_platform/landing-page/triple-backup/triple-backup.component').then(
        (m) => m.TripleBackupComponent
      ),
  },
  {
    path: 'demo/:suite',
    loadChildren: () =>
      import('./softcodesolution_platform/demo/demo.routes').then((m) => m.DEMO_ROUTES),
  },
  { path: '**', redirectTo: '' },
];