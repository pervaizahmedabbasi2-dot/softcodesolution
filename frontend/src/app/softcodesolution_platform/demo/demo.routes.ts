import { importProvidersFrom } from '@angular/core';
import { Routes } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { dashboardIcons } from '../../dashboard/dashboard-icons';

/**
 * Lazy Icon Registry & Demo Route Scope:
 * Provides the Lucide icon registry strictly inside the /demo/:suite lazy route injector
 * so every School portal, sidebar, and child widget renders identical icons to /dashboard
 * without eagerly bundling Lucide icons into app.config.ts.
 */
export const DEMO_ROUTES: Routes = [
  {
    path: '',
    providers: [importProvidersFrom(LucideAngularModule.pick(dashboardIcons))],
    loadComponent: () =>
      import('./live-demo.component').then((m) => m.LiveDemoComponent),
  },
];
