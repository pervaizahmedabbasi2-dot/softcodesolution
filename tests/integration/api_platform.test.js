import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createApp } from '../../server.js';
import { authHeaders, superAdminHeaders } from '../helpers/auth_test_helper.js';

let server;
let baseUrl;
let tempDir;
let sqliteDbPath;
let runtime;

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-integration-'));
  sqliteDbPath = path.join(tempDir, 'test_softcode.db');

  runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    quiet: true
  });

  await new Promise((resolve) => {
    server = runtime.app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (runtime?.close) {
    runtime.close();
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Health, readiness, WAL journal mode, and observability metrics endpoints respond cleanly', async () => {
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, 'HEALTHY');
  assert.ok(healthRes.headers.get('x-request-id'));
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(healthRes.headers.get('x-xss-protection'), '1; mode=block');

  const readyRes = await fetch(`${baseUrl}/readyz`);
  assert.equal(readyRes.status, 200);
  const ready = await readyRes.json();
  assert.equal(ready.status, 'READY');
  assert.equal(ready.sqlite, 'UP');

  const metricsRes = await fetch(`${baseUrl}/api/metrics`);
  assert.equal(metricsRes.status, 200);
  const metrics = await metricsRes.json();
  assert.equal(metrics.ok, true);
  assert.equal(metrics.sqlite.connected, true);
  assert.equal(String(metrics.sqlite.journalMode).toLowerCase(), 'wal');

  const promRes = await fetch(`${baseUrl}/api/metrics/prometheus`);
  assert.equal(promRes.status, 200);
  const promText = await promRes.text();
  assert.match(promText, /softcode_http_requests_total/);
});

test('Auth bot shield blocks honeypot submissions and validates registration with encrypted SQLite PII', async () => {
  const challengeRes = await fetch(`${baseUrl}/api/auth/challenge?mode=register_puzzle`);
  assert.equal(challengeRes.status, 200);
  const challenge = await challengeRes.json();
  assert.equal(challenge.ok, true);
  assert.ok(challenge.challengeToken);

  // Honeypot bot attack check
  const botRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'bot@spam.test',
      full_name: 'Spam Bot',
      company_name: 'Bot Corp',
      password: 'StrongPass#2026',
      website_hp: 'http://spam-link.example'
    })
  });
  assert.equal(botRes.status, 403);
  const botJson = await botRes.json();
  assert.equal(botJson.code, 'BOT_DETECTED');

  // Weak password check
  const weakRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'owner@karachistore.pk',
      full_name: 'Hamza Tariq',
      company_name: 'Karachi Mega Store',
      password: '123'
    })
  });
  assert.equal(weakRes.status, 400);
  const weakJson = await weakRes.json();
  assert.equal(weakJson.code, 'WEAK_PASSWORD');

  // Valid business registration (encrypts email/name/phone in SQLite + hashes password)
  const regPayload = {
    email: 'owner@karachistore.pk',
    full_name: 'Hamza Tariq',
    company_name: 'Karachi Mega Store',
    phone: '03001234567',
    business_type: 'retail_pos',
    city: 'Karachi',
    country: 'Pakistan',
    password: 'StrongPass#2026'
  };
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(regPayload)
  });
  assert.equal(regRes.status, 200);
  const regJson = await regRes.json();
  assert.equal(regJson.ok, true);
  const createdTenantId = regJson.data?.user?.tenant_id;
  assert.ok(createdTenantId);

  const storedRow = runtime.sqliteDb
    .prepare('SELECT email, full_name, password_hash FROM local_tenants WHERE tenant_id = ?')
    .get(createdTenantId);
  assert.ok(storedRow, 'Tenant row must exist in SQLite');
  assert.ok(storedRow.email.startsWith('enc:v2:') || storedRow.email.startsWith('enc:v1:'), 'Email must be encrypted at rest in SQLite');
  assert.ok(storedRow.full_name.startsWith('enc:v2:') || storedRow.full_name.startsWith('enc:v1:'), 'Full name must be encrypted at rest in SQLite');
  assert.ok(
    storedRow.password_hash.startsWith('$argon2id$') || storedRow.password_hash.startsWith('$2'),
    'Password must be hashed via Argon2id or bcrypt fallback'
  );

  // Duplicate email prevention
  const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(regPayload)
  });
  assert.equal(dupRes.status, 409);
  const dupJson = await dupRes.json();
  assert.equal(dupJson.code, 'EMAIL_EXISTS');
});

test('Retail POS enforces strict cross-tenant isolation across SQLite and API responses', async () => {
  const tenantA = 'tenant-isolated-a';
  const tenantB = 'tenant-isolated-b';

  const checkoutRes = await fetch(`${baseUrl}/api/retail/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(runtime, { tenantId: tenantA })
    },
    body: JSON.stringify({
      customerName: 'Tenant A Confidential Buyer',
      cashier: 'Cashier A',
      total: 4250,
      paymentMethod: 'Card',
      items: [{ id: 'prd-101', qty: 1 }]
    })
  });
  assert.equal(checkoutRes.status, 200);
  const checkoutJson = await checkoutRes.json();
  assert.equal(checkoutJson.ok, true);

  const ordersARes = await fetch(`${baseUrl}/api/retail/orders`, {
    headers: authHeaders(runtime, { tenantId: tenantA })
  });
  assert.equal(ordersARes.status, 200);
  const ordersA = await ordersARes.json();
  assert.ok(
    ordersA.orders.some((o) => o.id === checkoutJson.orderId && o.customerName === 'Tenant A Confidential Buyer'),
    'Tenant A must read its own decrypted checkout order'
  );

  const ordersBRes = await fetch(`${baseUrl}/api/retail/orders`, {
    headers: authHeaders(runtime, { tenantId: tenantB })
  });
  assert.equal(ordersBRes.status, 200);
  const ordersB = await ordersBRes.json();
  assert.equal(
    ordersB.orders.some((o) => o.id === checkoutJson.orderId),
    false,
    'Tenant B must NEVER see Tenant A orders'
  );
});

test('Platform catalog exposes 221-module catalog and scrubs prototype pollution keys', async () => {
  const modulesRes = await fetch(`${baseUrl}/api/modules`);
  assert.equal(modulesRes.status, 200);
  const modulesJson = await modulesRes.json();
  assert.equal(modulesJson.ok, true);
  assert.ok(Array.isArray(modulesJson.modules) && modulesJson.modules.length >= 200);

  // Send JSON containing escaped null byte & __proto__ key safely to verify sanitizer strips both
  const rawPayload = '{"customerName":"Safe\\u0000Name","__proto__":{"polluted":true},"total":100}';
  const checkoutRes = await fetch(`${baseUrl}/api/retail/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(runtime, { tenantId: 'tenant-sanitize-check' })
    },
    body: rawPayload
  });
  assert.equal(checkoutRes.status, 200);
  const checkoutJson = await checkoutRes.json();
  assert.equal(checkoutJson.order.customerName, 'SafeName', 'Null bytes must be scrubbed');
  assert.equal(({}).polluted, undefined, 'Object.prototype must never be polluted');
});

test('Post-Quantum ML-DSA-87 + SLH-DSA + Ed25519 multi-family layer signs and verifies enterprise licenses and exposes fallback public keys', async () => {
  const pubRes = await fetch(`${baseUrl}/api/auth/vault/public-keys`);
  assert.equal(pubRes.status, 200);
  const pubJson = await pubRes.json();
  assert.equal(pubJson.ok, true);
  assert.equal(pubJson.kem.algorithm, 'ML-KEM-1024');
  assert.equal(pubJson.kem.fallbackKem.algorithm, 'X25519');
  assert.equal(pubJson.dsa.algorithm, 'ML-DSA-87');
  assert.equal(pubJson.dsa.fallbackHashBased.algorithm, 'SLH-DSA-SHA2-128f');
  assert.equal(pubJson.dsa.fallbackClassical.algorithm, 'Ed25519');

  const licPubRes = await fetch(`${baseUrl}/api/license/public-key`);
  assert.equal(licPubRes.status, 200);
  const licPubJson = await licPubRes.json();
  assert.equal(licPubJson.algorithm, 'ML-DSA-87');
  assert.equal(licPubJson.fallbackHashBased.algorithm, 'SLH-DSA-SHA2-128f');
  assert.equal(licPubJson.fallbackClassical.algorithm, 'Ed25519');
  assert.ok(licPubJson.publicKey.length > 1000);

  const genRes = await fetch(`${baseUrl}/api/license/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...superAdminHeaders(runtime) },
    body: JSON.stringify({
      clientName: 'Lahore Quantum Corp',
      companyName: 'Lahore Quantum Corp',
      tier: 'ENTERPRISE_UNLIMITED',
      maxDevices: 50,
      durationDays: 365
    })
  });
  assert.equal(genRes.status, 200);
  const genJson = await genRes.json();
  assert.equal(genJson.ok, true);
  assert.equal(genJson.license.pqAlgorithm, 'ML-DSA-87');
  assert.deepEqual(genJson.license.hybridAlgorithms, ['ML-DSA-87', 'SLH-DSA-SHA2-128f', 'Ed25519']);
  assert.ok(genJson.license.pqSignature.length > 1000);
  assert.ok(genJson.license.ed25519Signature.length > 50);
  assert.ok(genJson.license.slhDsaSignature.length > 10000);

  const clientAuth = authHeaders(runtime, { tenantId: 'tenant-license-verify' });
  const verifyValidRes = await fetch(`${baseUrl}/api/license/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...clientAuth },
    body: JSON.stringify({ license: genJson.license })
  });
  assert.equal(verifyValidRes.status, 200);
  const verifyValid = await verifyValidRes.json();
  assert.equal(verifyValid.valid, true);
  assert.equal(verifyValid.signatureValid, true);
  assert.equal(verifyValid.verifiedLayers.mlDsa87, true);
  assert.equal(verifyValid.verifiedLayers.slhDsaSha2, true);
  assert.equal(verifyValid.verifiedLayers.ed25519, true);
  assert.equal(verifyValid.algorithm, 'ML-DSA-87');

  const tamperedLicense = { ...genJson.license, maxDevices: 99999 };
  const verifyTamperedRes = await fetch(`${baseUrl}/api/license/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...clientAuth },
    body: JSON.stringify({ license: tamperedLicense })
  });
  assert.equal(verifyTamperedRes.status, 200);
  const verifyTampered = await verifyTamperedRes.json();
  assert.equal(verifyTampered.valid, false);
  assert.equal(verifyTampered.signatureValid, false);

  // Tampering a single fallback layer (Ed25519) must fail composite verification
  const tamperedFallbackRes = await fetch(`${baseUrl}/api/license/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...clientAuth },
    body: JSON.stringify({ license: { ...genJson.license, ed25519Signature: 'AAAA' } })
  });
  assert.equal(tamperedFallbackRes.status, 200);
  const tamperedFallback = await tamperedFallbackRes.json();
  assert.equal(tamperedFallback.valid, false);
  assert.equal(tamperedFallback.verifiedLayers.mlDsa87, true);
  assert.equal(tamperedFallback.verifiedLayers.ed25519, false);
});

test('Production transport hardening sets HSTS + no-store auth headers and enforces HTTPS when enabled', async () => {
  const httpsRes = await fetch(`${baseUrl}/api/auth/challenge?mode=login`, {
    headers: { 'x-forwarded-proto': 'https' }
  });
  assert.equal(httpsRes.status, 200);
  assert.ok(httpsRes.headers.get('strict-transport-security')?.includes('max-age=31536000'));
  assert.ok(httpsRes.headers.get('cache-control')?.includes('no-store'));
  assert.equal(httpsRes.headers.get('x-permitted-cross-domain-policies'), 'none');

  const strictDbPath = path.join(tempDir, 'test_strict_https.db');
  const strictRuntime = createApp({
    sqliteDbPath: strictDbPath,
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    forceHttps: true,
    quiet: true
  });
  let strictServer;
  try {
    const strictUrl = await new Promise((resolve) => {
      strictServer = strictRuntime.app.listen(0, '127.0.0.1', () => {
        const addr = strictServer.address();
        resolve(`http://127.0.0.1:${addr.port}`);
      });
    });

    const plainRes = await fetch(`${strictUrl}/api/auth/challenge`, {
      headers: {
        'x-forwarded-host': 'portal.softcodesolution.pk',
        'x-forwarded-proto': 'http'
      }
    });
    assert.equal(plainRes.status, 403);
    const plainJson = await plainRes.json();
    assert.equal(plainJson.code, 'HTTPS_REQUIRED');

    const secureRes = await fetch(`${strictUrl}/api/auth/challenge`, {
      headers: {
        'x-forwarded-host': 'portal.softcodesolution.pk',
        'x-forwarded-proto': 'https'
      }
    });
    assert.equal(secureRes.status, 200);
  } finally {
    if (strictServer) await new Promise((resolve) => strictServer.close(resolve));
    if (strictRuntime?.close) strictRuntime.close();
  }
});
