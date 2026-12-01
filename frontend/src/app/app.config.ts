import { ApplicationConfig, importProvidersFrom } from '@angular/core';
import { provideRouter, withInMemoryScrolling, withRouterConfig } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { LucideAngularModule } from 'lucide-angular';
import { dashboardIcons } from './dashboard/dashboard.component';
import { nativeApiInterceptor } from './services/native-runtime.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'top',
        anchorScrolling: 'enabled'
      }),
      withRouterConfig({
        onSameUrlNavigation: 'reload'
      })
    ),
    provideHttpClient(withInterceptors([nativeApiInterceptor])),
    importProvidersFrom(
      LucideAngularModule.pick(dashboardIcons)
    )
  ]
};
