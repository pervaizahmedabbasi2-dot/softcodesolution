import { createPlatformRouter } from './platform.routes.js';
import { createBillingRouter } from './billing.routes.js';
import { createNotificationsRouter } from './notifications.routes.js';
import { createCatalogRouter, ALL_ENTERPRISE_MODULES } from './catalog.routes.js';
import { createRbacRouter } from './rbac.routes.js';
import { createLicensesRouter } from './licenses.routes.js';
import { createTeamsRouter } from './teams.routes.js';
import { createServicesRouter } from './services.routes.js';
import { createSupportRouter } from './support.routes.js';
import { createI18nRouter } from './i18n.routes.js';
import { createBusinessGatewaysRouter } from './business_gateways.routes.js';
import { createSuperAdminOpsRouter } from './superadmin_ops.routes.js';

import { getCryptoVault } from '../auth_security/crypto_vault.js';
import { createSessionAuth } from '../auth_security/session_auth.js';

export function mountSoftCodePlatform(app, { sqliteDb, db, sqliteDbPath, getCollectionDocs, sessionAuth, observability, fetchImpl, syncEngine }) {
  const vault = getCryptoVault(sqliteDb);
  const authGuard = sessionAuth || createSessionAuth(sqliteDb);
  const platformVault = vault.createDomainVaultMiddleware('softcodesolution_platform', db);

  // 1. Platform Core Health, Modules & Dual-DB Status
  const platformRouter = createPlatformRouter(sqliteDb, db, () => ALL_ENTERPRISE_MODULES, sqliteDbPath, authGuard);
  app.use('/api/platform', platformVault, platformRouter);
  app.use('/api', platformRouter); // Exposes /api/database/status & public /api/health, /api/modules

  // 2. SuperAdmin RBAC (Roles, Permissions, Users, Audit)
  app.use('/api/superadmin/rbac', authGuard.requireSuperAdmin, platformVault, createRbacRouter(sqliteDb, db, getCollectionDocs, authGuard));

  // 2B. SuperAdmin Live Ops (Webhooks, Edge Telemetry, OTA Releases, Restore Verification, Hybrid Sync)
  app.use('/api/superadmin', authGuard.requireSuperAdmin, createSuperAdminOpsRouter({ sqliteDb, sqliteDbPath, observability, fetchImpl, syncEngine }));

  // 3. Enterprise License Key Management
  app.use('/api', createLicensesRouter(sqliteDb, db, getCollectionDocs, authGuard));

  // 4. Company Team & Members Management
  app.use('/api/team', authGuard.requireSuperAdmin, platformVault, createTeamsRouter(sqliteDb, db, getCollectionDocs, authGuard));

  // 5. Microservices Orchestration Catalog
  app.use('/api/services', authGuard.requireSuperAdmin, platformVault, createServicesRouter(sqliteDb, db, getCollectionDocs, authGuard));

  // 6. Billing, Invoices, Wallet, Coupons, Tax, Payment Gateways & Public Checkout
  app.use('/api', createBillingRouter(sqliteDb, db, getCollectionDocs, authGuard));

  // 6B. Multi-Business Pakistan Payment Gateways (Raast, JazzCash, Easypaisa, 1Bill, Meezan/HBL)
  app.use('/api/pk-gateways', authGuard.requireAuthSession, createBusinessGatewaysRouter(sqliteDb, db));

  // 7. Multi-Channel Notification & WhatsApp Dispatch Engine
  app.use('/api', createNotificationsRouter(sqliteDb, db, authGuard));

  // 8. Support Helpdesk, Client Complaints, Auto-Bot, Live Chat & Promo Email Engine
  app.use('/api', createSupportRouter(sqliteDb, db, authGuard));

  // 9. Business Types, 221-Module Catalog, Plans, Subscriptions & Matrix
  app.use('/api', createCatalogRouter(sqliteDb, db, authGuard));

  // 10. Multi-Language Real-Time Translation & SQLite Cache
  app.use('/api', createI18nRouter(sqliteDb, authGuard));
}
