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


