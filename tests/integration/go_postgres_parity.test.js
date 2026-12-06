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
