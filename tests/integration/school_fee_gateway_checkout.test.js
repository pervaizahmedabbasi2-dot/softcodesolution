import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../../server.js';
import { authHeaders } from '../helpers/auth_test_helper.js';

const TENANT_ID = 'tenant-school-gw-32';

async function jsonReq(baseUrl, method, urlPath, headers = {}, body = undefined) {
  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    }
  };
  if (body !== undefined) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function signJazzCash(fields, salt) {
  const keys = Object.keys(fields)
    .filter((k) => k.startsWith('pp_') && k !== 'pp_SecureHash' && String(fields[k] ?? '').trim() !== '')
    .sort();
  return crypto.createHmac('sha256', salt).update([salt, ...keys.map((k) => String(fields[k]))].join('&')).digest('hex').toUpperCase();
}

test('Step 3.2: Disable unsafe auto_instant & enforce real school fee gateway checkout + hardened webhooks', async (t) => {
  const savedEnv = {
    ARGON2_MEMORY_KB: process.env.ARGON2_MEMORY_KB,
    SCS_REQUIRE_BOT_DEFENSE: process.env.SCS_REQUIRE_BOT_DEFENSE,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    PAYPAL_CLIENT_ID: process.env.PAYPAL_CLIENT_ID,
    PAYPAL_CLIENT_SECRET: process.env.PAYPAL_CLIENT_SECRET,
    JAZZCASH_MERCHANT_ID: process.env.JAZZCASH_MERCHANT_ID,
    JAZZCASH_PASSWORD: process.env.JAZZCASH_PASSWORD,
    JAZZCASH_INTEGRITY_SALT: process.env.JAZZCASH_INTEGRITY_SALT,
    EASYPAISA_STORE_ID: process.env.EASYPAISA_STORE_ID,
    EASYPAISA_HASH_KEY: process.env.EASYPAISA_HASH_KEY,
    SCS_ALLOW_UNSIGNED_WEBHOOKS: process.env.SCS_ALLOW_UNSIGNED_WEBHOOKS
  };
  process.env.ARGON2_MEMORY_KB = '8192';
  process.env.SCS_REQUIRE_BOT_DEFENSE = 'false';
  for (const k of [
    'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET',
    'JAZZCASH_MERCHANT_ID', 'JAZZCASH_PASSWORD', 'JAZZCASH_INTEGRITY_SALT',
    'EASYPAISA_STORE_ID', 'EASYPAISA_HASH_KEY', 'SCS_ALLOW_UNSIGNED_WEBHOOKS'
  ]) {
    delete process.env[k];
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step32-'));
  const sqliteDbPath = path.join(tmpDir, 'step32.db');
  const runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableFrontendBuild: true,
    quiet: true
  });
  const server = http.createServer(runtime.app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    runtime.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const ownerHdrs = {
    ...authHeaders(runtime, { tenantId: TENANT_ID, role: 'owner', email: 'owner@school32.test' }),
    'x-branch-id': 'BR-MAIN'
  };
  const teacherHdrs = {
    ...authHeaders(runtime, { tenantId: TENANT_ID, role: 'teacher', email: 'teacher@school32.test' }),
    'x-branch-id': 'BR-MAIN'
  };

  // Seed two students with dueBakaya = 10000
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/students', ownerHdrs, {
    id: 'STD-GW-1', rollNo: 'GW-101', fullName: 'Hamza Raza', grade: 'Grade 9', feeAmount: 10000, dueBakaya: 10000
  })).status, 201);
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/students', ownerHdrs, {
    id: 'STD-GW-2', rollNo: 'GW-102', fullName: 'Sara Malik', grade: 'Grade 9', feeAmount: 10000, dueBakaya: 10000
  })).status, 201);

  // Provision real student account for STD-GW-1
  assert.equal((await jsonReq(baseUrl, 'POST', '/api/school/portal-users', ownerHdrs, {
    fullName: 'Hamza Raza', email: 'hamza@school32.test', password: 'StudentPass!2026',
    schoolRole: 'student', linkedEntityId: 'STD-GW-1', branchId: 'BR-MAIN'
  })).status, 201);
  const loginRes = await jsonReq(baseUrl, 'POST', '/api/auth/login', {}, {
    email: 'hamza@school32.test', password: 'StudentPass!2026'
  });
  assert.equal(loginRes.status, 200);
  const studentHdrs = { Authorization: `Bearer ${loginRes.data.token}` };

  // 1. Seeded gateways must NOT use unsafe auto_instant
  const listRes = await jsonReq(baseUrl, 'GET', '/api/school/payment-gateways', ownerHdrs);
  assert.equal(listRes.status, 200);
  for (const gw of listRes.data.gateways) {
    assert.notEqual(gw.verificationMode, 'auto_instant', `gateway ${gw.providerKey} still seeded as auto_instant`);
  }
  const stripeGw = listRes.data.gateways.find((g) => g.providerKey === 'stripe');
  const jazzGw = listRes.data.gateways.find((g) => g.providerKey === 'jazzcash');
  const easyGw = listRes.data.gateways.find((g) => g.providerKey === 'easypaisa');
  const meezanGw = listRes.data.gateways.find((g) => g.providerKey === 'meezan_bank');
  assert.ok(stripeGw && jazzGw && easyGw && meezanGw);

  // 2. Owner attempting to create a gateway with verificationMode: 'auto_instant' is normalized to 'webhook_verified'
  const createGw = await jsonReq(baseUrl, 'POST', '/api/school/payment-gateways', ownerHdrs, {
    displayName: 'Legacy Instant Test', providerKey: 'custom_api', verificationMode: 'auto_instant', merchantId: 'PUB-MERCHANT-ID'
  });
  assert.equal(createGw.status, 201);
  assert.equal(createGw.data.gateway.verificationMode, 'webhook_verified');

  // Even if someone manually forces verification_mode='auto_instant' in SQLite, student self-portal CANNOT self-verify!
  runtime.sqliteDb.prepare("UPDATE local_school_payment_gateways SET verification_mode = 'auto_instant' WHERE id = ?").run(createGw.data.gateway.id);

  const studentSelfPay = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions', studentHdrs, {
    gatewayId: createGw.data.gateway.id,
    studentId: 'STD-GW-1',
    rollNo: 'GW-101',
    studentName: 'Hamza Raza',
    grade: 'Grade 9',
    challanNo: 'CH-NO-AUTO-1',
    baseAmount: 4000,
    proofReference: 'FAKE-SELF-REF',
    status: 'VERIFIED',
    markVerified: true
  });
  assert.equal(studentSelfPay.status, 201);
  assert.equal(studentSelfPay.data.transaction.status, 'PENDING_VERIFICATION');
  assert.equal(studentSelfPay.data.linkedFeeId || '', '');

  // Confirm student dueBakaya is untouched (still 10000)
  const stuCheck1 = runtime.sqliteDb.prepare('SELECT due_bakaya FROM local_school_students WHERE id = ? AND tenant_id = ?').get('STD-GW-1', TENANT_ID);
  assert.equal(Number(stuCheck1.due_bakaya), 10000);

  // 3. Unsigned webhook using public merchant_id as x-webhook-secret MUST be rejected (401 WEBHOOK_SECRET_REQUIRED)
  const badMerchantWebhook = await jsonReq(baseUrl, 'POST', '/api/school/payment-gateways/webhook/custom_api', {
    'x-webhook-secret': 'PUB-MERCHANT-ID'
  }, {
    transactionId: studentSelfPay.data.transaction.id,
    txnRef: studentSelfPay.data.transaction.txnRef,
    amount: 4000,
    status: 'PAID'
  });
  assert.equal(badMerchantWebhook.status, 401);
  assert.equal(badMerchantWebhook.data.error, 'WEBHOOK_SECRET_REQUIRED');

  // 4. Checkout endpoint fails closed (503 GATEWAY_NOT_CONFIGURED) when Stripe credentials are not configured
  const unconfCheckout = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions/checkout', studentHdrs, {
    gatewayId: stripeGw.id,
    studentId: 'STD-GW-1',
    rollNo: 'GW-101',
    studentName: 'Hamza Raza',
    grade: 'Grade 9',
    challanNo: 'CH-STRIPE-1',
    baseAmount: 100
  });
  assert.equal(unconfCheckout.status, 503);
  assert.equal(unconfCheckout.data.error, 'GATEWAY_NOT_CONFIGURED');

  // Manual bank gateway returns 400 CHECKOUT_NOT_SUPPORTED
  const manualCheckout = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions/checkout', studentHdrs, {
    gatewayId: meezanGw.id,
    studentId: 'STD-GW-1',
    rollNo: 'GW-101',
    studentName: 'Hamza Raza',
    challanNo: 'CH-MZ-1',
    baseAmount: 2000
  });
  assert.equal(manualCheckout.status, 400);
  assert.equal(manualCheckout.data.error, 'CHECKOUT_NOT_SUPPORTED');

  // Cross-student checkout attempt blocked by row isolation
  const crossCheckout = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions/checkout', studentHdrs, {
    gatewayId: jazzGw.id,
    studentId: 'STD-GW-2',
    rollNo: 'GW-102',
    studentName: 'Sara Malik',
    challanNo: 'CH-CROSS-1',
    baseAmount: 2000
  });
  assert.equal(crossCheckout.status, 403);
  assert.equal(crossCheckout.data.error, 'ROW_SCOPE_FORBIDDEN');

  // Configure JazzCash & EasyPaisa merchant credentials on tenant gateways
  const jcSalt = 'jc_test_integrity_salt_991122';
  const epHash = 'ep_test_hash_key_887766';
  assert.equal((await jsonReq(baseUrl, 'PUT', `/api/school/payment-gateways/${jazzGw.id}`, ownerHdrs, {
    merchantId: 'MC998877',
    merchantSecret: 'jc_pass_12345',
    integritySalt: jcSalt,
    feeType: 'fixed',
    feeValue: 100
  })).status, 200);
  assert.equal((await jsonReq(baseUrl, 'PUT', `/api/school/payment-gateways/${easyGw.id}`, ownerHdrs, {
    merchantId: 'EP554433',
    integritySalt: epHash
  })).status, 200);

  // Reject unsafe javascript: returnUrl
  const badUrlCheckout = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions/checkout', studentHdrs, {
    gatewayId: jazzGw.id,
    studentId: 'STD-GW-1',
    rollNo: 'GW-101',
    studentName: 'Hamza Raza',
    challanNo: 'CH-JC-BADURL',
    baseAmount: 3000,
    returnUrl: 'javascript:alert(1)'
  });
  assert.equal(badUrlCheckout.status, 400);
  assert.equal(badUrlCheckout.data.error, 'INVALID_RETURN_URL');

  // 5. Real JazzCash signed redirectForm checkout initiation
  const jcCheckout = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions/checkout', studentHdrs, {
    gatewayId: jazzGw.id,
    studentId: 'STD-GW-1',
    rollNo: 'GW-101',
    studentName: 'Hamza Raza',
    grade: 'Grade 9',
    challanNo: 'CH-JC-3201',
    baseAmount: 3000,
    returnUrl: 'https://school.example.com/fee/return'
  });
  assert.equal(jcCheckout.status, 201);
  assert.equal(jcCheckout.data.checkoutMode, 'redirect_form');
  assert.equal(jcCheckout.data.transaction.status, 'PENDING_VERIFICATION');
  assert.equal(jcCheckout.data.transaction.gatewayFee, 100);
  assert.equal(jcCheckout.data.transaction.totalAmount, 3100);
  assert.ok(jcCheckout.data.redirectForm?.fields?.pp_SecureHash);
  assert.equal(
    jcCheckout.data.redirectForm.fields.pp_SecureHash,
    signJazzCash(jcCheckout.data.redirectForm.fields, jcSalt)
  );

  // EasyPaisa signed redirectForm checkout initiation
  const epCheckout = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions/checkout', studentHdrs, {
    gatewayId: easyGw.id,
    studentId: 'STD-GW-1',
    rollNo: 'GW-101',
    studentName: 'Hamza Raza',
    challanNo: 'CH-EP-3202',
    baseAmount: 1500
  });
  assert.equal(epCheckout.status, 201);
  assert.equal(epCheckout.data.checkoutMode, 'redirect_form');
  assert.ok(epCheckout.data.redirectForm?.fields?.merchantHashedReq);
  assert.equal(epCheckout.data.transaction.status, 'PENDING_VERIFICATION');

  // 6. Status endpoint: student can check own, teacher gets 403
  const ownStatus = await jsonReq(baseUrl, 'GET', `/api/school/payment-transactions/${jcCheckout.data.transaction.id}/status`, studentHdrs);
  assert.equal(ownStatus.status, 200);
  assert.equal(ownStatus.data.verified, false);
  assert.equal(ownStatus.data.status, 'PENDING_VERIFICATION');

  const tchStatus = await jsonReq(baseUrl, 'GET', `/api/school/payment-transactions/${jcCheckout.data.transaction.id}/status`, teacherHdrs);
  assert.equal(tchStatus.status, 403);

  // 7. Webhook: invalid signature -> 401
  const jcTxnId = jcCheckout.data.transaction.id;
  const jcTxnRef = jcCheckout.data.redirectForm.fields.pp_TxnRefNo;
  const forgedWh = await jsonReq(baseUrl, 'POST', '/api/school/payment-gateways/webhook/jazzcash', {}, {
    pp_TxnRefNo: jcTxnRef,
    pp_Amount: '310000',
    pp_ResponseCode: '000',
    ppmpf_1: TENANT_ID,
    ppmpf_2: jcTxnId,
    pp_SecureHash: '0'.repeat(64)
  });
  assert.equal(forgedWh.status, 401);
  assert.equal(forgedWh.data.error, 'INVALID_WEBHOOK_SIGNATURE');

  // 8. Webhook: amount mismatch -> 400 AMOUNT_MISMATCH
  const tamperedPayload = {
    pp_TxnRefNo: jcTxnRef,
    pp_Amount: '100', // PKR 1.00 instead of 3100.00!
    pp_ResponseCode: '000',
    ppmpf_1: TENANT_ID,
    ppmpf_2: jcTxnId
  };
  tamperedPayload.pp_SecureHash = signJazzCash(tamperedPayload, jcSalt);
  const amtMismatch = await jsonReq(baseUrl, 'POST', '/api/school/payment-gateways/webhook/jazzcash', {}, tamperedPayload);
  assert.equal(amtMismatch.status, 400);
  assert.equal(amtMismatch.data.error, 'AMOUNT_MISMATCH');

  // 9. Webhook: valid signed JazzCash IPN settles atomically & replays idempotently
  const validJcPayload = {
    pp_TxnRefNo: jcTxnRef,
    pp_Amount: '310000',
    pp_ResponseCode: '000',
    pp_RetreivalReferenceNo: 'RRN-JC-9988',
    ppmpf_1: TENANT_ID,
    ppmpf_2: jcTxnId,
    eventId: 'evt_jc_3201'
  };
  validJcPayload.pp_SecureHash = signJazzCash(validJcPayload, jcSalt);
  const okWh = await jsonReq(baseUrl, 'POST', '/api/school/payment-gateways/webhook/jazzcash', {}, validJcPayload);
  assert.equal(okWh.status, 200);
  assert.equal(okWh.data.status, 'VERIFIED');
  assert.ok(okWh.data.linkedFeeId);

  const stuAfter1 = runtime.sqliteDb.prepare('SELECT due_bakaya FROM local_school_students WHERE id = ? AND tenant_id = ?').get('STD-GW-1', TENANT_ID);
  assert.equal(Number(stuAfter1.due_bakaya), 7000); // 10000 - 3000 baseAmount

  // Replay same webhook event -> idempotent, due_bakaya MUST stay 7000
  const replayWh = await jsonReq(baseUrl, 'POST', '/api/school/payment-gateways/webhook/jazzcash', {}, validJcPayload);
  assert.equal(replayWh.status, 200);
  assert.equal(replayWh.data.idempotent, true);
  assert.equal(replayWh.data.linkedFeeId, okWh.data.linkedFeeId);

  const stuAfter2 = runtime.sqliteDb.prepare('SELECT due_bakaya FROM local_school_students WHERE id = ? AND tenant_id = ?').get('STD-GW-1', TENANT_ID);
  assert.equal(Number(stuAfter2.due_bakaya), 7000);

  // 10. Stripe-Signature timestamp-bounded webhook verification
  const stripeWhSecret = 'whsec_school_test_secret_32';
  assert.equal((await jsonReq(baseUrl, 'PUT', `/api/school/payment-gateways/${stripeGw.id}`, ownerHdrs, {
    integritySalt: stripeWhSecret
  })).status, 200);
  const pendingStripe = await jsonReq(baseUrl, 'POST', '/api/school/payment-transactions', studentHdrs, {
    gatewayId: stripeGw.id,
    studentId: 'STD-GW-1',
    rollNo: 'GW-101',
    studentName: 'Hamza Raza',
    challanNo: 'CH-STR-3205',
    baseAmount: 1000
  });
  assert.equal(pendingStripe.status, 201);
  assert.equal(pendingStripe.data.transaction.status, 'PENDING_VERIFICATION');
  const expectedMinor = Math.round(pendingStripe.data.transaction.totalAmount * 100);
  const stripeEvent = {
    id: 'evt_stripe_school_3205',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test_3205',
        payment_status: 'paid',
        payment_intent: 'pi_test_3205',
        amount_total: expectedMinor,
        client_reference_id: pendingStripe.data.transaction.txnRef,
        metadata: {
          tenant_id: TENANT_ID,
          txn_id: pendingStripe.data.transaction.id,
          txn_ref: pendingStripe.data.transaction.txnRef
        }
      }
    }
  };
  const ts = Math.floor(Date.now() / 1000);
  const rawStripe = JSON.stringify(stripeEvent);
  const v1 = crypto.createHmac('sha256', stripeWhSecret).update(`${ts}.${rawStripe}`).digest('hex');
  const stripeWhRes = await fetch(`${baseUrl}/api/school/payment-gateways/webhook/stripe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Stripe-Signature': `t=${ts},v1=${v1}`
    },
    body: rawStripe
  });
  const stripeWhData = await stripeWhRes.json();
  assert.equal(stripeWhRes.status, 200);
  assert.equal(stripeWhData.status, 'VERIFIED');
  assert.ok(stripeWhData.linkedFeeId);
});
