import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('.');

test('PostgreSQL schemas: cloud_schema.sql & school_postgres_schema.sql include Phase 1 Auth, RBAC, and School RLS tables', () => {
  const cloudSQL = fs.readFileSync(path.join(ROOT, 'backend/auth/database/cloud_schema.sql'), 'utf8');
  const schoolPG = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_postgres_schema.sql'), 'utf8');

  for (const tableName of [
    'auth_users',
    'auth_sessions',
    'auth_audit_logs',
    'auth_password_reset_requests',
    'rbac_roles',
    'rbac_role_permissions',
    'rbac_user_roles',
    'rbac_audit_logs',
    'platform_rbac_permissions',
    'platform_rbac_users',
    'platform_audit_logs',
    'local_school_workspaces',
    'local_school_students',
    'local_school_fees',
    'local_school_payment_gateways',
    'local_school_gateway_settings',
    'local_school_payment_transactions'
  ]) {
    assert.match(cloudSQL, new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName}\\b`), `cloud_schema.sql missing ${tableName}`);
  }

  for (const rlsTable of [
    'local_school_workspaces',
    'local_school_students',
    'local_school_fees',
    'local_school_payment_gateways',
    'local_school_gateway_settings',
    'local_school_payment_transactions'
  ]) {
    assert.match(
      cloudSQL,
      new RegExp(`ALTER TABLE ${rlsTable} ENABLE ROW LEVEL SECURITY;`),
      `cloud_schema.sql missing RLS on ${rlsTable}`
    );
  }

  for (const schoolTable of [
    'local_school_workspaces',
    'local_school_payment_gateways',
    'local_school_gateway_settings',
    'local_school_payment_transactions'
  ]) {
    assert.match(
      schoolPG,
      new RegExp(`CREATE TABLE IF NOT EXISTS ${schoolTable}\\b`),
      `school_postgres_schema.sql missing ${schoolTable}`
    );
    assert.match(
      schoolPG,
      new RegExp(`ALTER TABLE ${schoolTable} ENABLE ROW LEVEL SECURITY;`),
      `school_postgres_schema.sql missing RLS on ${schoolTable}`
    );
  }
});

test('Go Auth Security: VerifyArgon2Hash performs real Argon2id + ConstantTimeCompare without stubbing', () => {
  const authGo = fs.readFileSync(path.join(ROOT, 'backend/auth_security/auth.go'), 'utf8');
  assert.match(authGo, /argon2\.IDKey\(/);
  assert.match(authGo, /subtle\.ConstantTimeCompare\(/);
  assert.equal(/\/\/ In production, split salt/.test(authGo), false, 'Stub comment must be removed');
});

test('Go Backend Auth, Postgres Dual-Driver & Zero-Trust Middleware Parity', () => {
  const webCommon = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_common.go'), 'utf8');
  const webAuth = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_auth_api.go'), 'utf8');
  const webReg = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_register_api.go'), 'utf8');
  const webPK = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_pk_gateways_api.go'), 'utf8');
  const webSchool = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_api.go'), 'utf8');
  const webLive = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_live_api.go'), 'utf8');
  const webHW = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_hardware_api.go'), 'utf8');

  // Dual Postgres / SQLite + RLS context
  assert.match(webReg, /func isPostgresDriverConfigured\(\) bool/);
  assert.match(webReg, /openSoftCodeBackupDB\(ctx\)/);
  assert.match(webCommon, /set_config\('app\.current_tenant_id'/);

  // Zero-Trust middleware & Bearer/X-SCS-Session support
  assert.match(webAuth, /func extractRequestSessionToken\(/);
  assert.match(webAuth, /X-SCS-Session/);
  assert.match(webAuth, /"token":\s*sessionToken/);
  assert.equal(/datetime\('now',\s*'\+15 minutes'\)/.test(webAuth), false, 'SQLite-only datetime() breaks Postgres');

  assert.match(webCommon, /func requireAuthSessionGo\(/);
  assert.match(webCommon, /func resolveAuthenticatedTenantScopeGo\(/);
  assert.match(webCommon, /func enforceAuthenticatedRequestScopeGo\(/);

  // Protected routers enforce authenticated scope & avoid owner fallback
  assert.match(webPK, /if !enforceAuthenticatedRequestScopeGo\(w, r\)/);
  assert.equal(/resolveRoleFromReq\(r,\s*bodyRole,\s*"owner"\)/.test(webPK), false);

  assert.equal(
    (webSchool.match(/if !enforceAuthenticatedRequestScopeGo\(w, r\)/g) || []).length >= 6,
    true,
    'All 6 School Go route handlers must enforce authenticated scope'
  );
  assert.equal(
    (webLive.match(/if !enforceAuthenticatedRequestScopeGo\(w, r\)/g) || []).length >= 8,
    true,
    'All 8 School Live Classes Go HTTP handlers must enforce authenticated scope'
  );
  assert.equal(
    (webHW.match(/if !enforceAuthenticatedRequestScopeGo\(w, r\)/g) || []).length >= 3,
    true,
    'All 3 Hardware lookup Go handlers must enforce authenticated scope'
  );
});

test('Step 2.1 Go & PostgreSQL Parity: Platform Billing Tables, Checkout & Verified Webhooks', () => {
  const cloudSQL = fs.readFileSync(path.join(ROOT, 'backend/auth/database/cloud_schema.sql'), 'utf8');
  const goCheckout = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_platform_checkout_api.go'), 'utf8');
  const goPayTxn = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_payment_transaction_api.go'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  for (const tableName of [
    'platform_invoices',
    'platform_payment_gateways',
    'platform_transactions',
    'platform_subscriptions',
    'platform_webhook_events'
  ]) {
    assert.match(cloudSQL, new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName}\\b`), `cloud_schema.sql missing ${tableName}`);
    assert.match(goCheckout, new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName}\\b`), `web_platform_checkout_api.go missing ${tableName}`);
  }

  assert.match(goPayTxn, /registerPlatformCheckoutHTTPRoutes\(mux\)/);
  assert.match(goCheckout, /func verifyStripeWebhookSignatureGo\(/);
  assert.match(goCheckout, /func computeJazzCashSecureHashGo\(/);
  assert.match(goCheckout, /func computeEasyPaisaHashGo\(/);
  assert.match(goCheckout, /func settlePlatformTransactionGo\(/);
  assert.match(goCheckout, /client_business_register/);
  assert.match(goCheckout, /local_tenants/);
  assert.match(goCheckout, /GATEWAY_NOT_CONFIGURED/);
  assert.match(goCheckout, /INVALID_WEBHOOK_SIGNATURE/);
  assert.match(goCheckout, /AMOUNT_MISMATCH/);
  assert.match(goParityTests, /func TestStep21CheckoutAndWebhooksParity\(/);
});

test('Step 2.2 Go, PostgreSQL & SQLite Parity: Transactional Invoices, Rejections, Wallets, Coupons & Tax Rules', () => {
  const cloudSQL = fs.readFileSync(path.join(ROOT, 'backend/auth/database/cloud_schema.sql'), 'utf8');
  const platformSQL = fs.readFileSync(path.join(ROOT, 'backend/softcodesolution_platform/platform_schema.sql'), 'utf8');
  const goCheckout = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_platform_checkout_api.go'), 'utf8');
  const goBilling = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_platform_billing_api.go'), 'utf8');
  const goPayTxn = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_payment_transaction_api.go'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  for (const tableName of [
    'platform_wallets',
    'platform_wallet_transactions',
    'platform_coupons',
    'platform_coupon_redemptions',
    'platform_tax_rules'
  ]) {
    assert.match(cloudSQL, new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName}\\b`), `cloud_schema.sql missing ${tableName}`);
    assert.match(platformSQL, new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName}\\b`), `platform_schema.sql missing ${tableName}`);
    assert.match(goCheckout, new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName}\\b`), `web_platform_checkout_api.go missing ${tableName}`);
  }

  for (const route of [
    '/api/payment/approve',
    '/api/payment/reject',
    '/api/payment/pending-approvals',
    '/api/invoices',
    '/api/billing/invoices',
    '/api/invoices/generate',
    '/api/invoices/detail',
    '/api/invoices/cancel',
    '/api/wallet/balance',
    '/api/wallet/history',
    '/api/wallet/deposit',
    '/api/wallet/deduct',
    '/api/coupons',
    '/api/coupons/validate',
    '/api/coupons/toggle',
    '/api/tax/rules',
    '/api/tax/calculate'
  ]) {
    assert.equal(goPayTxn.includes(route), true, `web_payment_transaction_api.go missing route ${route}`);
  }

  for (const symbol of [
    'handlePlatformInvoicesListGo',
    'handlePlatformInvoiceGenerateGo',
    'handlePlatformInvoiceDetailGo',
    'handlePlatformInvoiceCancelGo',
    'handlePlatformPaymentApproveGo',
    'handlePlatformPaymentRejectGo',
    'handlePlatformWalletBalanceGo',
    'handlePlatformWalletHistoryGo',
    'handlePlatformWalletDepositGo',
    'handlePlatformWalletDeductGo',
    'handlePlatformCouponsRootGo',
    'handlePlatformCouponValidateGo',
    'handlePlatformCouponToggleGo',
    'handlePlatformTaxRulesRootGo',
    'handlePlatformTaxRuleToggleGo',
    'handlePlatformTaxCalculateGo'
  ]) {
    assert.equal(goBilling.includes(symbol), true, `web_platform_billing_api.go missing ${symbol}`);
  }

  assert.match(goBilling, /TENANT_FORBIDDEN/);
  assert.match(goBilling, /INSUFFICIENT_BALANCE/);
  assert.match(goBilling, /COUPON_ALREADY_USED/);
  assert.match(goCheckout, /requirePlatformSuperadminGo/);
  assert.match(goParityTests, /func TestStep22BillingWalletCouponsTaxParity\(/);
});

test('Step 2.3 Go, PostgreSQL & SQLite Parity: Real WhatsApp Cloud API, Twilio/Custom SMS & Signed Webhook Delivery Status', () => {
  const cloudSQL = fs.readFileSync(path.join(ROOT, 'backend/auth/database/cloud_schema.sql'), 'utf8');
  const platformSQL = fs.readFileSync(path.join(ROOT, 'backend/softcodesolution_platform/platform_schema.sql'), 'utf8');
  const goCheckout = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_platform_checkout_api.go'), 'utf8');
  const goNotif = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_platform_notifications_api.go'), 'utf8');
  const goPayTxn = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_payment_transaction_api.go'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  assert.match(cloudSQL, /CREATE TABLE IF NOT EXISTS platform_notification_logs\b/);
  assert.match(platformSQL, /CREATE TABLE IF NOT EXISTS platform_notification_logs\b/);
  assert.match(goCheckout, /CREATE TABLE IF NOT EXISTS platform_notification_logs\b/);
  assert.match(cloudSQL, /provider_message_id/);
  assert.match(platformSQL, /provider_message_id/);

  for (const route of [
    '/api/notifications/providers',
    '/api/notifications/logs',
    '/api/notifications/send-test',
    '/api/tenant/notify-customer',
    '/api/notifications/dispatch-whatsapp-reminders',
    '/api/webhooks/whatsapp'
  ]) {
    assert.equal(goNotif.includes(route), true, `web_platform_notifications_api.go missing route ${route}`);
  }
  assert.match(goPayTxn, /registerPlatformNotificationHTTPRoutesGo\(mux\)/);

  for (const symbol of [
    'dispatchNotificationMessageGo',
    'handlePlatformNotificationsProvidersGo',
    'handlePlatformNotificationsLogsGo',
    'handlePlatformNotificationSendTestGo',
    'handleTenantNotifyCustomerGo',
    'handleDispatchWhatsappRemindersGo',
    'handleWhatsAppWebhookGo'
  ]) {
    assert.equal(goNotif.includes(symbol), true, `web_platform_notifications_api.go missing ${symbol}`);
  }

  assert.match(goNotif, /PROVIDER_NOT_CONFIGURED/);
  assert.match(goNotif, /PROVIDER_DELIVERY_FAILED/);
  assert.match(goNotif, /X-Hub-Signature-256/);
  assert.match(goNotif, /meta_whatsapp_cloud/);
  assert.match(goNotif, /twilio_sms/);
  assert.match(goParityTests, /func TestStep23RealWhatsAppSMSNotificationsParity\(/);
});

test('Step 3.1 Go, PostgreSQL & SQLite Parity: Per-User School Portal Credentials & Row-Level Isolation', () => {
  const cloudSQL = fs.readFileSync(path.join(ROOT, 'backend/auth/database/cloud_schema.sql'), 'utf8');
  const schoolPgSQL = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_postgres_schema.sql'), 'utf8');
  const platformSQL = fs.readFileSync(path.join(ROOT, 'backend/softcodesolution_platform/platform_schema.sql'), 'utf8');
  const goSchool = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_api.go'), 'utf8');
  const goPortal = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_portal_users_api.go'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  for (const col of [
    'school_role',
    'linked_entity_id',
    'linked_student_ids_json',
    'assigned_classes_json',
    'wing_scope_locked'
  ]) {
    assert.equal(cloudSQL.includes(col), true, `cloud_schema.sql missing auth_users column ${col}`);
    assert.equal(platformSQL.includes(col), true, `platform_schema.sql missing auth_users column ${col}`);
    assert.equal(goPortal.includes(col), true, `web_school_portal_users_api.go missing column ${col}`);
  }

  assert.match(cloudSQL, /CREATE TABLE IF NOT EXISTS local_school_parent_student_links\b/);
  assert.match(schoolPgSQL, /CREATE TABLE IF NOT EXISTS local_school_parent_student_links\b/);
  assert.match(schoolPgSQL, /CREATE POLICY isolate_tenant_school_ps_links ON local_school_parent_student_links/);
  assert.match(platformSQL, /CREATE TABLE IF NOT EXISTS local_school_parent_student_links\b/);

  for (const route of [
    '/api/school/portal-users',
    '/api/school/portal-users/',
    '/api/school/my-portal-profile'
  ]) {
    assert.equal(goPortal.includes(route), true, `web_school_portal_users_api.go missing route ${route}`);
  }
  assert.match(goSchool, /registerSchoolPortalUsersHTTPRoutesGo\(mux\)/);

  for (const symbol of [
    'ensureSchoolPortalUsersSchemaGo',
    'resolveSchoolRowIsolationGo',
    'gradeMatchesAssignedGo',
    'syncParentStudentLinksGo',
    'handleSchoolPortalUsersCollectionGo',
    'handleSchoolPortalUserItemGo',
    'handleSchoolMyPortalProfileGo'
  ]) {
    assert.equal(goPortal.includes(symbol), true, `web_school_portal_users_api.go missing ${symbol}`);
  }
  assert.match(goPortal, /INVALID_OR_PRIVILEGED_PORTAL_ROLE/);
  assert.match(goParityTests, /func TestStep31SchoolPortalUsersAndRowIsolationParity\(/);
});

test('Go/PostgreSQL parity: Step 3.2 real school fee gateway checkout & unsafe auto_instant disabled', () => {
  const goCheckout = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_fee_checkout_api.go'), 'utf8');
  const goSchoolApi = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_api.go'), 'utf8');
  const goGatewaysSeed = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_gateways.go'), 'utf8');
  const pgSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_postgres_schema.sql'), 'utf8');
  const sqliteSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_schema.sql'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  // Seed files must not use unsafe auto_instant
  assert.equal(goGatewaysSeed.includes('VerificationMode: "auto_instant"'), false, 'school_gateways.go still seeds auto_instant');
  assert.equal(goSchoolApi.includes('if verMode == "auto_instant"'), false, 'web_school_api.go still auto-verifies auto_instant');
  assert.match(goSchoolApi, /registerSchoolFeeCheckoutHTTPRoutesGo\(mux\)/);
  assert.match(goSchoolApi, /handleSchoolFeeTransactionStatusGo/);

  // Checkout columns & replay-idempotency table in both SQLite and PostgreSQL schemas
  for (const [name, sql] of [['school_postgres_schema.sql', pgSchoolSchema], ['school_schema.sql', sqliteSchoolSchema]]) {
    for (const token of ['provider_session_id', 'checkout_url', 'checkout_mode', 'local_school_webhook_events']) {
      assert.equal(sql.includes(token), true, `${name} missing ${token}`);
    }
  }
  assert.match(pgSchoolSchema, /isolate_tenant_school_webhook_events/);

  // Required Go checkout, status, signature, and replay-protection symbols
  for (const sym of [
    'registerSchoolFeeCheckoutHTTPRoutesGo',
    'normalizeSchoolVerificationModeGo',
    'ensureSchoolFeeCheckoutSchemaGo',
    'handleSchoolFeeCheckoutInitiationGo',
    'handleSchoolFeeTransactionStatusGo',
    'handleSchoolFeeGatewayWebhookGo',
    'verifySchoolStripeSigHeaderGo',
    'signSchoolJazzCashFieldsGo',
    'signSchoolEasyPaisaFieldsGo',
    'AMOUNT_MISMATCH',
    'WEBHOOK_SECRET_REQUIRED',
    'GATEWAY_NOT_CONFIGURED'
  ]) {
    assert.equal(goCheckout.includes(sym), true, `web_school_fee_checkout_api.go missing ${sym}`);
  }
  assert.match(goParityTests, /func TestStep32SchoolFeeGatewayCheckoutAndNoAutoInstantParity\(/);
});

test('Go/PostgreSQL parity: Step 3.3 normalized school workspace tables & RLS policies', () => {
  const goNorm = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_normalized_workspace_api.go'), 'utf8');
  const goSchoolApi = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_api.go'), 'utf8');
  const pgSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_postgres_schema.sql'), 'utf8');
  const sqliteSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_schema.sql'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  const tables = [
    'local_school_timetables',
    'local_school_transport_routes',
    'local_school_library_books',
    'local_school_library_circulation',
    'local_school_hostel_rooms',
    'local_school_payroll',
    'local_school_alumni'
  ];

  for (const tbl of tables) {
    assert.equal(sqliteSchoolSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_schema.sql missing ${tbl}`);
    assert.equal(pgSchoolSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_postgres_schema.sql missing ${tbl}`);
    assert.equal(pgSchoolSchema.includes(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`), true, `school_postgres_schema.sql missing RLS for ${tbl}`);
    assert.equal(goNorm.includes(tbl), true, `web_school_normalized_workspace_api.go missing ${tbl}`);
  }

  assert.match(goSchoolApi, /registerSchoolNormalizedWorkspaceHTTPRoutesGo\(mux\)/);
  for (const sym of [
    'registerSchoolNormalizedWorkspaceHTTPRoutesGo',
    'ensureSchoolNormalizedWorkspaceSchemaGo',
    'handleSchoolWorkspaceMigrateNormalizedGo',
    'handleSchoolWorkspaceNormalizedSummaryGo',
    'handleSchoolLibraryCirculationGo',
    'NO_AVAILABLE_COPIES'
  ]) {
    assert.equal(goNorm.includes(sym), true, `web_school_normalized_workspace_api.go missing ${sym}`);
  }
  assert.match(goParityTests, /func TestStep33NormalizedSchoolWorkspaceTablesParity\(/);
});

test('Go/PostgreSQL parity: Step 3.4 academic year rollover & real fee-defaulter reminders', () => {
  const goRollover = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_rollover_reminders_api.go'), 'utf8');
  const goSchoolApi = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_api.go'), 'utf8');
  const pgSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_postgres_schema.sql'), 'utf8');
  const sqliteSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_schema.sql'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  const tables = [
    'local_school_promotion_batches',
    'local_school_promotion_logs',
    'local_school_fee_reminder_schedules',
    'local_school_fee_reminder_logs'
  ];
  for (const tbl of tables) {
    assert.equal(sqliteSchoolSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_schema.sql missing ${tbl}`);
    assert.equal(pgSchoolSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_postgres_schema.sql missing ${tbl}`);
    assert.equal(pgSchoolSchema.includes(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`), true, `school_postgres_schema.sql missing RLS for ${tbl}`);
    assert.equal(goRollover.includes(tbl), true, `web_school_rollover_reminders_api.go missing ${tbl}`);
  }

  assert.match(goSchoolApi, /registerSchoolRolloverRemindersHTTPRoutesGo\(mux\)/);
  for (const sym of [
    'registerSchoolRolloverRemindersHTTPRoutesGo',
    'ensureSchoolRolloverReminderSchemaGo',
    'handleSchoolStudentsPromoteBatchGo',
    'handleSchoolFeeReminderDispatchGo',
    'dispatchNotificationMessageGo',
    'CARRIED_FORWARD'
  ]) {
    assert.equal(goRollover.includes(sym), true, `web_school_rollover_reminders_api.go missing ${sym}`);
  }
  assert.match(goParityTests, /func TestStep34AcademicRolloverAndFeeRemindersParity\(/);
});

test('Step 6.1 Go, PostgreSQL & SQLite Parity: SuperAdmin Live Ops (Webhooks, Edge Telemetry, Releases, Restore Verification)', () => {
  const cloudSQL = fs.readFileSync(path.join(ROOT, 'backend/auth/database/cloud_schema.sql'), 'utf8');
  const platformSQL = fs.readFileSync(path.join(ROOT, 'backend/softcodesolution_platform/platform_schema.sql'), 'utf8');
  const goOps = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_superadmin_ops_api.go'), 'utf8');
  const goPayTxn = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_payment_transaction_api.go'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  for (const tbl of [
    'platform_webhooks',
    'platform_webhook_deliveries',
    'platform_releases',
    'platform_backup_verifications'
  ]) {
    assert.equal(platformSQL.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `platform_schema.sql missing ${tbl}`);
    assert.equal(cloudSQL.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `cloud_schema.sql missing ${tbl}`);
    assert.equal(goOps.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `web_superadmin_ops_api.go missing ${tbl}`);
  }

  assert.match(goPayTxn, /registerSuperAdminOpsHTTPRoutesGo\(mux\)/);
  for (const route of [
    '/api/superadmin/webhooks',
    '/api/superadmin/edge-telemetry',
    '/api/superadmin/releases',
    '/api/superadmin/backups/restore-verification',
    '/api/superadmin/backups/verify-restore'
  ]) {
    assert.equal(goOps.includes(route), true, `web_superadmin_ops_api.go missing route ${route}`);
  }

  for (const sym of [
    'ensureSuperAdminOpsSchemaGo',
    'isSafeWebhookURLGo',
    'maskWebhookSecretGo',
    'signWebhookPayloadGo',
    'dispatchSignedWebhookGo',
    'handleSuperAdminWebhooksRootGo',
    'handleSuperAdminWebhooksSubGo',
    'handleSuperAdminEdgeTelemetryGo',
    'handleSuperAdminReleasesGo',
    'handleSuperAdminBackupRestoreVerificationGo',
    'X-SCS-Signature-256'
  ]) {
    assert.equal(goOps.includes(sym), true, `web_superadmin_ops_api.go missing ${sym}`);
  }

  assert.match(goParityTests, /func TestStep61SuperAdminLiveOpsParity\(/);
});

test('Step S1 Go, PostgreSQL & SQLite Parity: School-Only Launch Mode (Non-Destructive Business Catalog Flags)', () => {
  const cloudSQL = fs.readFileSync(path.join(ROOT, 'backend/auth/database/cloud_schema.sql'), 'utf8');
  const platformSQL = fs.readFileSync(path.join(ROOT, 'backend/softcodesolution_platform/platform_schema.sql'), 'utf8');
  const goBiz = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_business_types_api.go'), 'utf8');
  const goPayTxn = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_payment_transaction_api.go'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  assert.equal(platformSQL.includes('CREATE TABLE IF NOT EXISTS platform_business_types'), true);
  assert.equal(cloudSQL.includes('CREATE TABLE IF NOT EXISTS platform_business_types'), true);
  assert.equal(platformSQL.includes('launch_status'), true);
  assert.equal(cloudSQL.includes('is_public_visible'), true);

  assert.match(goPayTxn, /registerBusinessTypesLaunchRoutesGo\(mux\)/);
  for (const sym of [
    'isValidBusinessLaunchStatusGo',
    'summarizeBusinessTypesGo',
    'queryAllBusinessTypesGo',
    'handlePublicBusinessTypes',
    'handleSuperAdminBusinessTypesGo',
    'handleSuperAdminBusinessTypesSubGo',
    'registerBusinessTypesLaunchRoutesGo',
    '/api/superadmin/business-types',
    'launch_status',
    'is_public_visible',
    'school_only'
  ]) {
    assert.equal(goBiz.includes(sym), true, `web_business_types_api.go missing ${sym}`);
  }

  assert.match(goParityTests, /func TestStepS1SchoolOnlyLaunchModeParity\(/);
});

test('Step S2 Go, PostgreSQL & Cloud Storage Parity: MediaStorageAdapter, Proof Offload & Deployment Readiness', () => {
  const goMedia = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_media_storage.go'), 'utf8');
  const goSchool = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_api.go'), 'utf8');
  const goLive = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_live_api.go'), 'utf8');
  const goOps = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_superadmin_ops_api.go'), 'utf8');
  const goGateways = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_gateways.go'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  for (const sym of [
    'NormalizeMediaObjectKeyGo',
    'BuildSchoolRecordingKeyGo',
    'BuildPaymentProofKeyGo',
    'SignS3PresignedURLGo',
    'SignGCSV4URLGo',
    'PutMediaObjectGo',
    'ReadMediaObjectBytesGo',
    'DeleteMediaObjectGo',
    'EvaluateDeploymentReadinessGo'
  ]) {
    assert.equal(goMedia.includes(sym), true, `web_media_storage.go missing ${sym}`);
  }

  assert.equal(goSchool.includes('maybeOffloadProofScreenshotGo'), true);
  assert.equal(goSchool.includes('handleSchoolPaymentProofGo'), true);
  assert.equal(goGateways.includes('ParseProofImageDataURL'), true);
  assert.equal(goGateways.includes('scs-media://'), true);
  assert.equal(goLive.includes('BuildSchoolRecordingKeyGo'), true);
  assert.equal(goLive.includes('PutMediaObjectGo'), true);
  assert.equal(goLive.includes('DeleteMediaObjectGo'), true);
  assert.equal(goOps.includes('/api/superadmin/deployment-readiness'), true);
  assert.equal(goOps.includes('handleSuperAdminDeploymentReadinessGo'), true);
  assert.match(goParityTests, /func TestStepS2MediaStorageAndDeploymentReadinessParity\(/);
});

test('Step S4 Go, PostgreSQL & SQLite Parity: Bi-Directional Hybrid Sync Engine, RLS Tables & Conflict Resolution', () => {
  const cloudSQL = fs.readFileSync(path.join(ROOT, 'backend/auth/database/cloud_schema.sql'), 'utf8');
  const schoolPgSQL = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_postgres_schema.sql'), 'utf8');
  const nodeHybrid = fs.readFileSync(path.join(ROOT, 'backend/ops/hybrid_sync.js'), 'utf8');
  const goHybrid = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_hybrid_sync_api.go'), 'utf8');
  const goOps = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_superadmin_ops_api.go'), 'utf8');
  const goSchool = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_api.go'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  for (const tbl of [
    'local_school_branches',
    'local_school_wings',
    'local_school_staff',
    'local_school_principals',
    'local_school_teachers',
    'local_school_exams',
    'local_school_results',
    'local_school_homework',
    'local_school_messages',
    'local_hybrid_sync_state',
    'local_hybrid_sync_conflicts'
  ]) {
    assert.equal(schoolPgSQL.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_postgres_schema.sql missing ${tbl}`);
  }
  assert.equal(cloudSQL.includes('is_synced INTEGER DEFAULT 1'), true);
  assert.equal(cloudSQL.includes('version INTEGER DEFAULT 1'), true);

  for (const sym of [
    'HYBRID_SYNC_TABLE_CATALOG',
    'computeBackoffSeconds',
    'resolveVersionConflict',
    'HybridSyncEngine',
    "set_config('app.current_tenant_id'"
  ]) {
    assert.equal(nodeHybrid.includes(sym), true, `hybrid_sync.js missing ${sym}`);
  }

  for (const sym of [
    'HybridSyncTableCatalogGo',
    'ComputeHybridSyncBackoffSecondsGo',
    'ResolveHybridSyncConflictGo',
    'EnsureHybridSyncSchemaGo',
    'handleSuperAdminSyncStatusGo',
    'handleSuperAdminSyncNowGo',
    'handleSuperAdminSyncConflictResolveGo',
    'handleSchoolSyncStatusGo',
    'handleSchoolSyncNowGo',
    'handleSchoolSyncConflictResolveGo'
  ]) {
    assert.equal(goHybrid.includes(sym), true, `web_hybrid_sync_api.go missing ${sym}`);
  }

  assert.equal(goOps.includes('/api/superadmin/sync-status'), true);
  assert.equal(goSchool.includes('registerSchoolHybridSyncHTTPRoutesGo(mux)'), true);
  assert.match(goParityTests, /func TestStepS4BiDirectionalHybridSyncParity\(/);
});

test('Go/PostgreSQL/HybridSync parity: +10 secondary normalized School ERP tables, RLS policies & atomic stock logs', () => {
  const goNorm = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_normalized_workspace_api.go'), 'utf8');
  const goHybrid = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_hybrid_sync_api.go'), 'utf8');
  const nodeHybrid = fs.readFileSync(path.join(ROOT, 'backend/ops/hybrid_sync.js'), 'utf8');
  const pgSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_postgres_schema.sql'), 'utf8');
  const sqliteSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_schema.sql'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');

  const tables = [
    'local_school_visitor_passes',
    'local_school_medical_records',
    'local_school_disciplinary_incidents',
    'local_school_assets',
    'local_school_stock_logs',
    'local_school_expenses',
    'local_school_events',
    'local_school_campus_feed',
    'local_school_inspections',
    'local_school_syllabus'
  ];

  for (const tbl of tables) {
    assert.equal(sqliteSchoolSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_schema.sql missing ${tbl}`);
    assert.equal(pgSchoolSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_postgres_schema.sql missing ${tbl}`);
    assert.equal(pgSchoolSchema.includes(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`), true, `school_postgres_schema.sql missing RLS for ${tbl}`);
    assert.equal(goNorm.includes(tbl), true, `web_school_normalized_workspace_api.go missing ${tbl}`);
    assert.equal(goHybrid.includes(tbl), true, `web_hybrid_sync_api.go missing ${tbl}`);
    assert.equal(nodeHybrid.includes(tbl), true, `hybrid_sync.js missing ${tbl}`);
  }

  for (const sym of [
    'handleSchoolVisitorPassesGo',
    'handleSchoolMedicalRecordsGo',
    'handleSchoolDisciplinaryIncidentsGo',
    'handleSchoolAssetsGo',
    'handleSchoolStockLogsGo',
    'handleSchoolExpensesGo',
    'handleSchoolEventsGo',
    'handleSchoolCampusFeedGo',
    'handleSchoolInspectionsGo',
    'handleSchoolSyllabusGo',
    'INSUFFICIENT_STOCK'
  ]) {
    assert.equal(goNorm.includes(sym), true, `web_school_normalized_workspace_api.go missing ${sym}`);
  }
  assert.match(goParityTests, /func TestStep33PlusTenNormalizedOpsTablesParity\(/);
});

test('Go/PostgreSQL/HybridSync parity: complete School ERP route shift (core, academics, bulk marks, library reminders, master invoices, promissory bonds, compliance & QR)', () => {
  const goSchool = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_api.go'), 'utf8');
  const goCore = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_core_api.go'), 'utf8');
  const goFinOps = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_finance_ops_api.go'), 'utf8');
  const goStaffBio = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_staff_biometric_api.go'), 'utf8');
  const goAcad = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_academics_api.go'), 'utf8');
  const goCompQR = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_compliance_qr_api.go'), 'utf8');
  const goNorm = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_normalized_workspace_api.go'), 'utf8');
  const goHybrid = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_hybrid_sync_api.go'), 'utf8');
  const nodeHybrid = fs.readFileSync(path.join(ROOT, 'backend/ops/hybrid_sync.js'), 'utf8');
  const pgSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_postgres_schema.sql'), 'utf8');
  const sqliteSchoolSchema = fs.readFileSync(path.join(ROOT, 'backend/school_business/school_schema.sql'), 'utf8');
  const goParityTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/parity_test.go'), 'utf8');
  const goCompleteTests = fs.readFileSync(path.join(ROOT, 'backend/desktop_wails/web_school_parity_complete_test.go'), 'utf8');

  for (const regCall of [
    'registerSchoolCoreHTTPRoutesGo(mux)',
    'registerSchoolFinanceOpsHTTPRoutesGo(mux)',
    'registerSchoolStaffBiometricHTTPRoutesGo(mux)',
    'registerSchoolAcademicsHTTPRoutesGo(mux)',
    'registerSchoolComplianceQRHTTPRoutesGo(mux)'
  ]) {
    assert.equal(goSchool.includes(regCall), true, `web_school_api.go missing ${regCall}`);
  }

  for (const tbl of [
    'local_school_master_invoices',
    'local_school_promissory_bonds',
    'local_school_library_alert_logs'
  ]) {
    assert.equal(sqliteSchoolSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_schema.sql missing ${tbl}`);
    assert.equal(pgSchoolSchema.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), true, `school_postgres_schema.sql missing ${tbl}`);
    assert.equal(pgSchoolSchema.includes(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`), true, `school_postgres_schema.sql missing RLS for ${tbl}`);
    assert.equal(goHybrid.includes(tbl), true, `web_hybrid_sync_api.go missing ${tbl}`);
    assert.equal(nodeHybrid.includes(tbl), true, `hybrid_sync.js missing ${tbl}`);
  }

  for (const [srcName, src, syms] of [
    ['web_school_core_api.go', goCore, [
      '/api/school/branches',
      '/api/school/wings',
      '/api/school/students',
      '/api/school/students/promote',
      '/api/school/students/slc',
      '/api/school/admissions',
      'rebindSchoolNormSQLGo',
      'enforceAuthenticatedRequestScopeGo',
      'vaultEncryptField'
    ]],
    ['web_school_finance_ops_api.go', goFinOps, [
      '/api/school/fees',
      '/api/school/fees/bulk-generate',
      '/api/school/fees/collect',
      '/api/school/reconciliation',
      '/api/school/petty-vouchers',
      '/api/school/master-invoices',
      '/api/school/promissory-bonds',
      '/api/school/finance/monitoring',
      '/api/school/infra/status',
      'rebindSchoolNormSQLGo',
      'enforceAuthenticatedRequestScopeGo',
      'vaultEncryptField'
    ]],
    ['web_school_staff_biometric_api.go', goStaffBio, [
      '/api/school/teachers',
      '/api/school/teachers/salary/disburse',
      '/api/school/staff',
      '/api/school/principals',
      '/api/school/attendance',
      '/api/school/attendance/hardware-punch',
      'rebindSchoolNormSQLGo',
      'enforceAuthenticatedRequestScopeGo',
      'vaultEncryptField'
    ]],
    ['web_school_academics_api.go', goAcad, [
      '/api/school/exams',
      '/api/school/results',
      '/api/school/results/bulk',
      '/api/school/homework',
      '/api/school/study-materials',
      '/api/school/messages',
      '/api/school/leaves',
      '/api/school/concessions',
      '/api/school/complaints',
      '/api/school/lesson-plans',
      '/api/school/substitutions',
      '/api/school/academic-docs/issue',
      '/api/school/audit-logs',
      '/api/school/table-schemas',
      '/api/school/print-branding',
      '/api/school/workspace',
      'rebindSchoolNormSQLGo',
      'enforceAuthenticatedRequestScopeGo'
    ]],
    ['web_school_compliance_qr_api.go', goCompQR, [
      '/api/school/qr-scanner/access',
      '/api/school/print-verifications',
      '/api/school/qr-verify',
      '/api/school/compliance-profile',
      '/api/school/compliance-consent',
      '/api/school/dsar-export/',
      'rebindSchoolNormSQLGo',
      'enforceAuthenticatedRequestScopeGo'
    ]],
    ['web_school_normalized_workspace_api.go', goNorm, [
      '/api/school/library-circulation/alerts',
      '/api/school/library-circulation/remind',
      'dispatchNotificationMessageGo'
    ]]
  ]) {
    for (const sym of syms) {
      assert.equal(src.includes(sym), true, `${srcName} missing ${sym}`);
    }
  }

  assert.match(goParityTests, /func TestFullSchoolRoutesAndLedgerParity\(/);
  assert.match(goCompleteTests, /func TestSchoolCoreBranchesWingsStudentsAdmissionsParity\(/);
  assert.match(goCompleteTests, /func TestSchoolFinanceOpsFullParity\(/);
  assert.match(goCompleteTests, /func TestSchoolStaffBiometricHardwareAndAcademicsParity\(/);
});



