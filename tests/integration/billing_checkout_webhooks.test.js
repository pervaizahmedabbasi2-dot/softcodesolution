import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../server.js';
import { computeJazzCashSecureHash, computeEasyPaisaHash } from '../../backend/softcodesolution_platform/billing.routes.js';
import { authHeaders, superAdminHeaders } from '../helpers/auth_test_helper.js';

let server;
let baseUrl;
let tempDir;
let sqliteDbPath;
let runtime;

const savedEnv = {};
const ENV_KEYS = [
  'STRIPE_SECRET_KEY',
  'STRIPE_PUBLISHABLE_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'JAZZCASH_MERCHANT_ID',
  'JAZZCASH_PASSWORD',
  'JAZZCASH_INTEGRITY_SALT',
  'EASYPAISA_STORE_ID',
  'EASYPAISA_HASH_KEY',
  'SCS_PUBLIC_APP_URL'
];

function signStripePayload(rawBody, secret, timestampSec = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`).digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

function insertPendingTenant(db, tenantId, email) {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO local_tenants
    (id, idempotency_key, tenant_id, full_name, email, country_code, phone, company_name, business_type, business_size, country, city, state, address, password_hash, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '+92', '03001234567', 'Test Store Co', 'retail_store', '1-10', 'Pakistan', 'Lahore', 'Punjab', 'Gulberg III', 'hash', 'PENDING', ?, ?)
  `).run(tenantId, `idem-${tenantId}`, tenantId, 'Store Owner', email, nowIso, nowIso);
}

before(async () => {
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step21-'));
  sqliteDbPath = path.join(tempDir, 'test_billing.db');

  runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableBackgroundSync: true,
    disableFrontendBuild: true,
    disableRateLimit: true,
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
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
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

test('Step 2.1: Unconfigured Stripe/JazzCash/EasyPaisa gateways fail closed (503) and never leak hardcoded secrets', async () => {
  const gwRes = await fetch(`${baseUrl}/api/payment-gateways`);
  assert.equal(gwRes.status, 200);
  const gwData = await gwRes.json();
  assert.equal(gwData.ok, true);

  const stripe = gwData.gateways.find((g) => g.id === 'stripe');
  const jc = gwData.gateways.find((g) => g.id === 'jazzcash');
  const ep = gwData.gateways.find((g) => g.id === 'easypaisa');
  assert.equal(stripe.configured, false);
  assert.equal(jc.configured, false);
  assert.equal(ep.configured, false);
  assert.equal(stripe.publishableKey, '');
  assert.equal(jc.merchantId, '');
  assert.equal(ep.merchantId, '');

  for (const gatewayId of ['stripe', 'jazzcash', 'easypaisa']) {
    const res = await fetch(`${baseUrl}/api/public/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Usman Ali',
        customerEmail: 'usman@example.com',
        softwareTitle: 'Retail Shop & Point of Sale',
        billingCycle: 'monthly',
        gatewayId
      })
    });
    assert.equal(res.status, 503, `${gatewayId} should return 503 when unconfigured`);
    const body = await res.json();
    assert.equal(body.code, 'GATEWAY_NOT_CONFIGURED');
  }
});

test('Step 2.1: Stripe checkout keeps PENDING_PAYMENT until verified webhook signature & amount match, with replay protection', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_mock_secret_key';
  process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_mock_pub_key';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_step21_stripe';
  process.env.SCS_PUBLIC_APP_URL = 'https://app.softcodesolution.test';

  const tenantId = 'tenant-stripe-01';
  insertPendingTenant(runtime.sqliteDb, tenantId, 'stripe-owner@example.com');

  const origFetch = globalThis.fetch;
  let capturedStripeCall = null;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.stripe.com/v1/checkout/sessions')) {
      capturedStripeCall = { url: String(url), init };
      return new Response(JSON.stringify({
        id: 'cs_test_session_01',
        url: 'https://checkout.stripe.com/c/pay/cs_test_session_01',
        payment_status: 'paid',
        status: 'complete',
        payment_intent: 'pi_test_01',
        amount_total: 1000000
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return origFetch(url, init);
  };

  try {
    const checkoutRes = await origFetch(`${baseUrl}/api/public/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Sara Khan',
        customerEmail: 'sara@example.com',
        softwareTitle: 'Retail Shop & Point of Sale',
        billingCycle: 'monthly',
        gatewayId: 'stripe',
        tenantId
      })
    });
    assert.equal(checkoutRes.status, 200);
    const checkoutData = await checkoutRes.json();
    assert.equal(checkoutData.ok, true);
    assert.equal(checkoutData.status, 'PENDING_PAYMENT');
    assert.equal(checkoutData.tenantActivated, false);
    assert.equal(checkoutData.checkoutUrl, 'https://checkout.stripe.com/c/pay/cs_test_session_01');
    assert.equal(checkoutData.sessionId, 'cs_test_session_01');
    assert.ok(capturedStripeCall, 'Must invoke Stripe Checkout Sessions API');

    // Tenant & subscription remain unactivated before webhook confirmation
    const tenantBefore = runtime.sqliteDb.prepare('SELECT status FROM local_tenants WHERE tenant_id = ?').get(tenantId);
    const subBefore = runtime.sqliteDb.prepare('SELECT status FROM platform_subscriptions WHERE tenant_id = ?').get(tenantId);
    assert.equal(tenantBefore.status, 'PENDING');
    assert.equal(subBefore.status, 'pending_payment');

    const txId = checkoutData.transaction.id;
    const invoiceNumber = checkoutData.transaction.invoiceNumber;

    // 1) Forged signature rejected
    const validEventPayload = JSON.stringify({
      id: 'evt_stripe_1001',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_session_01',
          client_reference_id: txId,
          payment_status: 'paid',
          payment_intent: 'pi_stripe_1001',
          amount_total: 1000000,
          metadata: { tx_id: txId, invoice_number: invoiceNumber, tenant_id: tenantId }
        }
      }
    });
    const forgedRes = await origFetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': `t=${Math.floor(Date.now() / 1000)},v1=deadbeef`
      },
      body: validEventPayload
    });
    assert.equal(forgedRes.status, 401);

    // 2) Expired timestamp rejected
    const expiredTs = Math.floor(Date.now() / 1000) - 900;
    const expiredRes = await origFetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': signStripePayload(validEventPayload, process.env.STRIPE_WEBHOOK_SECRET, expiredTs)
      },
      body: validEventPayload
    });
    assert.equal(expiredRes.status, 401);

    // 3) Underpaid amount rejected (400 AMOUNT_MISMATCH)
    const underpaidPayload = JSON.stringify({
      id: 'evt_stripe_1002_bad_amt',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_session_01',
          client_reference_id: txId,
          payment_status: 'paid',
          amount_total: 100,
          metadata: { tx_id: txId, invoice_number: invoiceNumber }
        }
      }
    });
    const underpaidRes = await origFetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': signStripePayload(underpaidPayload, process.env.STRIPE_WEBHOOK_SECRET)
      },
      body: underpaidPayload
    });
    assert.equal(underpaidRes.status, 400);
    assert.equal((await underpaidRes.json()).code, 'AMOUNT_MISMATCH');

    // 4) Valid Stripe webhook settles PAID and activates tenant + subscription
    const goodRes = await origFetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': signStripePayload(validEventPayload, process.env.STRIPE_WEBHOOK_SECRET)
      },
      body: validEventPayload
    });
    assert.equal(goodRes.status, 200);
    const goodData = await goodRes.json();
    assert.equal(goodData.settled, true);
    assert.equal(goodData.duplicate, false);
    assert.equal(goodData.status, 'PAID');

    const tenantAfter = runtime.sqliteDb.prepare('SELECT status FROM local_tenants WHERE tenant_id = ?').get(tenantId);
    const subAfter = runtime.sqliteDb.prepare('SELECT status FROM platform_subscriptions WHERE tenant_id = ?').get(tenantId);
    assert.equal(tenantAfter.status, 'ACTIVE');
    assert.equal(subAfter.status, 'active');

    // 5) Replay of same event id returns duplicate: true without error
    const replayRes = await origFetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': signStripePayload(validEventPayload, process.env.STRIPE_WEBHOOK_SECRET)
      },
      body: validEventPayload
    });
    assert.equal(replayRes.status, 200);
    const replayData = await replayRes.json();
    assert.equal(replayData.duplicate, true);
    assert.equal(replayData.status, 'PAID');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Step 2.1: JazzCash & EasyPaisa signed redirect forms and verified webhooks with amount checks', async () => {
  process.env.JAZZCASH_MERCHANT_ID = 'JC_LIVE_TEST_01';
  process.env.JAZZCASH_PASSWORD = 'jc_secret_password';
  process.env.JAZZCASH_INTEGRITY_SALT = 'jc_integrity_salt_2026';
  process.env.EASYPAISA_STORE_ID = 'EP_LIVE_STORE_01';
  process.env.EASYPAISA_HASH_KEY = 'ep_hash_key_2026';

  const jcTenant = 'tenant-jc-01';
  const epTenant = 'tenant-ep-01';
  insertPendingTenant(runtime.sqliteDb, jcTenant, 'jc-owner@example.com');
  insertPendingTenant(runtime.sqliteDb, epTenant, 'ep-owner@example.com');

  // --- JazzCash ---
  const jcCheckoutRes = await fetch(`${baseUrl}/api/public/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Bilal Ahmed',
      customerEmail: 'bilal@example.com',
      softwareTitle: 'Retail Shop & Point of Sale',
      billingCycle: 'monthly',
      gatewayId: 'jazzcash',
      tenantId: jcTenant
    })
  });
  assert.equal(jcCheckoutRes.status, 200);
  const jcData = await jcCheckoutRes.json();
  assert.equal(jcData.status, 'PENDING_PAYMENT');
  assert.equal(jcData.tenantActivated, false);
  assert.ok(jcData.redirectForm?.fields?.pp_SecureHash);

  // Forged JazzCash callback -> 401
  const badJcRes = await fetch(`${baseUrl}/api/webhooks/jazzcash`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pp_TxnRefNo: jcData.redirectForm.fields.pp_TxnRefNo,
      pp_BillReference: jcData.transaction.invoiceNumber,
      pp_Amount: jcData.redirectForm.fields.pp_Amount,
      pp_ResponseCode: '000',
      ppmpf_1: jcData.transaction.id,
      pp_SecureHash: 'INVALIDHASH'
    })
  });
  assert.equal(badJcRes.status, 401);

  // Valid signature but tampered amount -> 400 AMOUNT_MISMATCH
  const tamperedJcFields = {
    pp_TxnRefNo: jcData.redirectForm.fields.pp_TxnRefNo,
    pp_BillReference: jcData.transaction.invoiceNumber,
    pp_Amount: '100',
    pp_ResponseCode: '000',
    ppmpf_1: jcData.transaction.id
  };
  tamperedJcFields.pp_SecureHash = computeJazzCashSecureHash(tamperedJcFields, process.env.JAZZCASH_INTEGRITY_SALT);
  const amtBadJcRes = await fetch(`${baseUrl}/api/webhooks/jazzcash`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tamperedJcFields)
  });
  assert.equal(amtBadJcRes.status, 400);

  // Valid JazzCash webhook settles PAID & activates tenant
  const goodJcFields = {
    pp_TxnRefNo: jcData.redirectForm.fields.pp_TxnRefNo,
    pp_BillReference: jcData.transaction.invoiceNumber,
    pp_Amount: jcData.redirectForm.fields.pp_Amount,
    pp_ResponseCode: '000',
    pp_RetreivalReferenceNo: 'RRN-991002',
    ppmpf_1: jcData.transaction.id
  };
  goodJcFields.pp_SecureHash = computeJazzCashSecureHash(goodJcFields, process.env.JAZZCASH_INTEGRITY_SALT);
  const goodJcRes = await fetch(`${baseUrl}/api/webhooks/jazzcash`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(goodJcFields)
  });
  assert.equal(goodJcRes.status, 200);
  const goodJcJson = await goodJcRes.json();
  assert.equal(goodJcJson.settled, true);
  assert.equal(goodJcJson.status, 'PAID');
  assert.equal(runtime.sqliteDb.prepare('SELECT status FROM local_tenants WHERE tenant_id = ?').get(jcTenant).status, 'ACTIVE');

  // --- EasyPaisa ---
  const epCheckoutRes = await fetch(`${baseUrl}/api/public/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Zain Raza',
      customerEmail: 'zain@example.com',
      softwareTitle: 'Retail Shop & Point of Sale',
      billingCycle: 'monthly',
      gatewayId: 'easypaisa',
      tenantId: epTenant
    })
  });
  assert.equal(epCheckoutRes.status, 200);
  const epData = await epCheckoutRes.json();
  assert.equal(epData.status, 'PENDING_PAYMENT');
  assert.ok(epData.redirectForm?.fields?.merchantHashedReq);

  const badEpRes = await fetch(`${baseUrl}/api/webhooks/easypaisa`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderRefNum: epData.transaction.invoiceNumber,
      status: '0000',
      amount: '10000.00',
      secureHash: 'FORGED'
    })
  });
  assert.equal(badEpRes.status, 401);

  const goodEpFields = {
    orderRefNum: epData.transaction.invoiceNumber,
    transactionId: 'EP-TX-5501',
    amount: '10000.00',
    status: '0000'
  };
  goodEpFields.secureHash = computeEasyPaisaHash(goodEpFields, process.env.EASYPAISA_HASH_KEY);
  const goodEpRes = await fetch(`${baseUrl}/api/webhooks/easypaisa`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(goodEpFields)
  });
  assert.equal(goodEpRes.status, 200);
  const goodEpJson = await goodEpRes.json();
  assert.equal(goodEpJson.settled, true);
  assert.equal(goodEpJson.status, 'PAID');
  assert.equal(runtime.sqliteDb.prepare('SELECT status FROM local_tenants WHERE tenant_id = ?').get(epTenant).status, 'ACTIVE');
});

test('Step 2.1: Bank transfer stays PENDING_APPROVAL until SuperAdmin approval atomically activates tenant', async () => {
  const bankTenant = 'tenant-bank-01';
  insertPendingTenant(runtime.sqliteDb, bankTenant, 'bank-owner@example.com');

  const res = await fetch(`${baseUrl}/api/public/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Nadia Tariq',
      customerEmail: 'nadia@example.com',
      softwareTitle: 'Retail Shop & Point of Sale',
      billingCycle: 'yearly',
      gatewayId: 'bank_transfer',
      slipReference: 'MEZN-WIRE-88412',
      tenantId: bankTenant
    })
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'PENDING_APPROVAL');
  assert.equal(data.tenantActivated, false);
  assert.equal(runtime.sqliteDb.prepare('SELECT status FROM local_tenants WHERE tenant_id = ?').get(bankTenant).status, 'PENDING');

  // Non-superadmin cannot approve
  const memberHeaders = authHeaders(runtime.sqliteDb, {
    role: 'client_admin',
    tenantId: bankTenant,
    extra: { 'Content-Type': 'application/json' }
  });
  const forbidRes = await fetch(`${baseUrl}/api/payment/approve`, {
    method: 'POST',
    headers: memberHeaders,
    body: JSON.stringify({ transactionId: data.transaction.id })
  });
  assert.equal(forbidRes.status, 403);

  // SuperAdmin approval atomically activates tenant and subscription
  const adminHeaders = superAdminHeaders(runtime.sqliteDb, { 'Content-Type': 'application/json' });
  const approveRes = await fetch(`${baseUrl}/api/payment/approve`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ transactionId: data.transaction.id })
  });
  assert.equal(approveRes.status, 200);
  const approveJson = await approveRes.json();
  assert.equal(approveJson.transaction.status, 'PAID');
  assert.equal(runtime.sqliteDb.prepare('SELECT status FROM local_tenants WHERE tenant_id = ?').get(bankTenant).status, 'ACTIVE');
  assert.equal(runtime.sqliteDb.prepare('SELECT status FROM platform_subscriptions WHERE tenant_id = ?').get(bankTenant).status, 'active');
});

test('Step 2.1: GET /api/public/checkout/status verifies Stripe session server-to-server with amount guard', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_mock_status_key';
  const statusTenant = 'tenant-stripe-status-01';
  insertPendingTenant(runtime.sqliteDb, statusTenant, 'status-owner@example.com');

  const origFetch = globalThis.fetch;
  let mockSessionPayment = {
    id: 'cs_status_01',
    url: 'https://checkout.stripe.com/c/pay/cs_status_01',
    payment_status: 'paid',
    status: 'complete',
    payment_intent: 'pi_status_01',
    amount_total: 100
  };
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u === 'https://api.stripe.com/v1/checkout/sessions') {
      return new Response(JSON.stringify({
        id: 'cs_status_01',
        url: 'https://checkout.stripe.com/c/pay/cs_status_01'
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u === 'https://api.stripe.com/v1/checkout/sessions/cs_status_01') {
      return new Response(JSON.stringify(mockSessionPayment), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return origFetch(url, init);
  };

  try {
    const checkoutRes = await origFetch(`${baseUrl}/api/public/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'Kamran Malik',
        customerEmail: 'kamran@example.com',
        softwareTitle: 'Retail Shop & Point of Sale',
        billingCycle: 'monthly',
        gatewayId: 'stripe',
        tenantId: statusTenant
      })
    });
    assert.equal(checkoutRes.status, 200);
    const co = await checkoutRes.json();
    const inv = co.transaction.invoiceNumber;

    // Underpaid Stripe session returned from status lookup must keep PENDING_PAYMENT
    const mismatchStatusRes = await origFetch(`${baseUrl}/api/public/checkout/status?invoice=${encodeURIComponent(inv)}&session_id=cs_status_01`);
    assert.equal(mismatchStatusRes.status, 200);
    const mismatchData = await mismatchStatusRes.json();
    assert.equal(mismatchData.status, 'PENDING_PAYMENT');
    assert.equal(mismatchData.tenantActivated, false);

    // Matching Stripe session settles PAID and activates tenant
    mockSessionPayment = { ...mockSessionPayment, amount_total: 1000000 };
    const matchedStatusRes = await origFetch(`${baseUrl}/api/public/checkout/status?invoice=${encodeURIComponent(inv)}&session_id=cs_status_01`);
    assert.equal(matchedStatusRes.status, 200);
    const matchedData = await matchedStatusRes.json();
    assert.equal(matchedData.status, 'PAID');
    assert.equal(matchedData.tenantActivated, true);
    assert.equal(runtime.sqliteDb.prepare('SELECT status FROM local_tenants WHERE tenant_id = ?').get(statusTenant).status, 'ACTIVE');
  } finally {
    globalThis.fetch = origFetch;
  }
});

