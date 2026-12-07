import { importProvidersFrom } from '@angular/core';
import { Routes } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { dashboardIcons } from './dashboard-icons';

/**
 * Step 4.3 — Lazy Icon Registry & Dashboard Route Scope:
 * Registers the 161-icon Lucide dashboard registry strictly inside the
 * authenticated /dashboard and /superadmin route injector so public routes
 * (landing, login, register, legal) never download dashboard icon SVGs.
 */
export const DASHBOARD_ROUTES: Routes = [
  {
    path: '',
    providers: [importProvidersFrom(LucideAngularModule.pick(dashboardIcons))],
    loadComponent: () =>
      import('./dashboard.component').then((m) => m.DashboardComponent),
  },
];
