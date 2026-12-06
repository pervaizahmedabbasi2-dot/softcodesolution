import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../server.js';
import { authHeaders, superAdminHeaders } from '../helpers/auth_test_helper.js';

let server;
let baseUrl;
let tempDir;
let sqliteDbPath;
let runtime;

function insertPendingTenant(db, tenantId, email) {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO local_tenants
    (id, idempotency_key, tenant_id, full_name, email, country_code, phone, company_name, business_type, business_size, country, city, state, address, password_hash, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '+92', '03001234567', 'Step22 Test Co', 'retail_store', '1-10', 'Pakistan', 'Lahore', 'Punjab', 'Gulberg III', 'hash', 'PENDING', ?, ?)
  `).run(tenantId, `idem-${tenantId}`, tenantId, 'Store Owner', email, nowIso, nowIso);
}

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step22-'));
  sqliteDbPath = path.join(tempDir, 'test_step22_billing.db');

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

test('Step 2.2: Transactional Invoices generate, detail, tenant isolation (403), and cancel rules', async () => {
  const tenantA = 'tenant-inv-a';
  const tenantB = 'tenant-inv-b';
  insertPendingTenant(runtime.sqliteDb, tenantA, 'inv-a@example.com');
  insertPendingTenant(runtime.sqliteDb, tenantB, 'inv-b@example.com');

  const superH = superAdminHeaders(runtime, { 'Content-Type': 'application/json' });
  const tenantAH = authHeaders(runtime, { tenantId: tenantA, role: 'owner', extra: { 'Content-Type': 'application/json' } });
  const tenantBH = authHeaders(runtime, { tenantId: tenantB, role: 'owner', extra: { 'Content-Type': 'application/json' } });

  // Non-superadmin cannot generate invoices
  const unauthGen = await fetch(`${baseUrl}/api/invoices/generate`, {
    method: 'POST',
    headers: tenantAH,
    body: JSON.stringify({ tenantId: tenantA, clientName: 'Forbidden Test', amount: 5000 })
  });
  assert.equal(unauthGen.status, 403);

  // SuperAdmin creates a long-lived promo coupon
  const cpnRes = await fetch(`${baseUrl}/api/coupons`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({
      code: 'LAUNCH20',
      type: 'percentage',
      value: 20,
      max_uses: 10,
      min_amount: 1000,
      valid_until: '2030-12-31T23:59:59.000Z'
    })
  });
  assert.equal(cpnRes.status, 201);

  // SuperAdmin generates an invoice with coupon LAUNCH20 + Pakistan GST (17%)
  // 10000 - 20% (2000) = 8000; 17% GST of 8000 = 1360; Total = 9360
  const genRes = await fetch(`${baseUrl}/api/invoices/generate`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({
      tenantId: tenantA,
      clientName: 'Al-Noor Retail',
      customerEmail: 'inv-a@example.com',
      planName: 'Retail Shop & Point of Sale',
      billingCycle: 'monthly',
      amount: 10000,
      couponCode: 'LAUNCH20',
      country: 'Pakistan',
      state: 'All',
      notes: 'Annual onboarding'
    })
  });
  assert.equal(genRes.status, 201);
  const genData = await genRes.json();
  assert.equal(genData.ok, true);
  assert.equal(genData.invoice.subtotal, 10000);
  assert.equal(genData.invoice.discount_amount, 2000);
  assert.equal(genData.invoice.coupon_code, 'LAUNCH20');
  assert.equal(genData.invoice.tax_rate, 17);
  assert.equal(genData.invoice.tax_amount, 1360);
  assert.equal(genData.invoice.total_numeric, 9360);
  assert.equal(genData.invoice.status, 'PENDING');

  const invNo = genData.invoice.invoice_number;

  // Tenant A can read its own invoice detail & list
  const detailA = await fetch(`${baseUrl}/api/invoices/detail?invoice_id=${encodeURIComponent(invNo)}`, { headers: tenantAH });
  assert.equal(detailA.status, 200);
  const detailAData = await detailA.json();
  assert.equal(detailAData.invoice.invoice_number, invNo);
  assert.equal(detailAData.invoice.tax_amount, 1360);

  // Tenant B receives 403 TENANT_FORBIDDEN for Tenant A's invoice detail or list query
  const detailB = await fetch(`${baseUrl}/api/invoices/detail?invoice_id=${encodeURIComponent(invNo)}`, { headers: tenantBH });
  assert.equal(detailB.status, 403);
  const detailBData = await detailB.json();
  assert.equal(detailBData.code, 'TENANT_FORBIDDEN');

  const listCross = await fetch(`${baseUrl}/api/invoices?tenant_id=${encodeURIComponent(tenantA)}`, { headers: tenantBH });
  assert.equal(listCross.status, 403);

  // Tenant A sees real summary KPIs scoped to Tenant A
  const listA = await fetch(`${baseUrl}/api/invoices`, { headers: tenantAH });
  assert.equal(listA.status, 200);
  const listAData = await listA.json();
  assert.equal(listAData.invoices.length >= 1, true);
  assert.equal(listAData.summary.pendingNumeric >= 9360, true);

  // SuperAdmin can cancel PENDING invoice
  const cancelRes = await fetch(`${baseUrl}/api/invoices/cancel`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({ invoiceId: invNo })
  });
  assert.equal(cancelRes.status, 200);
  const cancelData = await cancelRes.json();
  assert.equal(cancelData.invoice.status, 'CANCELLED');
});

test('Step 2.2: Bank transfer checkout with coupon -> SuperAdmin reject releases coupon & marks invoice REJECTED', async () => {
  const tenantId = 'tenant-bank-reject-01';
  insertPendingTenant(runtime.sqliteDb, tenantId, 'bank-reject@example.com');

  const superH = superAdminHeaders(runtime, { 'Content-Type': 'application/json' });
  const ownerH = authHeaders(runtime, { tenantId, role: 'owner', extra: { 'Content-Type': 'application/json' } });

  // Create fixed coupon
  const cpnRes = await fetch(`${baseUrl}/api/coupons`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({
      code: 'FIXED1500',
      type: 'fixed',
      value: 1500,
      max_uses: 5,
      valid_until: '2030-12-31T23:59:59.000Z'
    })
  });
  assert.equal(cpnRes.status, 201);

  // Validate coupon via client endpoint
  const valRes = await fetch(`${baseUrl}/api/coupons/validate`, {
    method: 'POST',
    headers: ownerH,
    body: JSON.stringify({ code: 'FIXED1500', amount: 10000, businessType: 'retail_store', tenantId })
  });
  assert.equal(valRes.status, 200);
  const valData = await valRes.json();
  assert.equal(valData.valid, true);
  assert.equal(valData.discountAmount, 1500);
  assert.equal(valData.finalAmount, 8500);

  // Bank transfer checkout with coupon & Pakistan GST
  // 10000 - 1500 = 8500; 17% GST = 1445; Total = 9945
  const checkoutRes = await fetch(`${baseUrl}/api/public/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Zainab Tariq',
      customerEmail: 'bank-reject@example.com',
      softwareTitle: 'Retail Shop & Point of Sale',
      billingCycle: 'monthly',
      gatewayId: 'bank_transfer',
      slipReference: 'SLIP-STEP22-9988',
      tenantId,
      businessType: 'retail_store',
      couponCode: 'FIXED1500',
      country: 'Pakistan'
    })
  });
  assert.equal(checkoutRes.status, 200);
  const checkoutData = await checkoutRes.json();
  assert.equal(checkoutData.transaction.status, 'PENDING_APPROVAL');
  assert.equal(checkoutData.transaction.amountNumeric, 9945);

  const txId = checkoutData.transaction.id;
  const invNo = checkoutData.transaction.invoiceNumber;

  // Duplicate redemption blocked while pending
  const dupVal = await fetch(`${baseUrl}/api/coupons/validate`, {
    method: 'POST',
    headers: ownerH,
    body: JSON.stringify({ code: 'FIXED1500', amount: 10000, businessType: 'retail_store', tenantId })
  });
  assert.equal(dupVal.status, 400);
  const dupValData = await dupVal.json();
  assert.equal(dupValData.code, 'COUPON_ALREADY_USED');

  // Pending approvals includes this transaction
  const pendRes = await fetch(`${baseUrl}/api/payment/pending-approvals`, { headers: superH });
  assert.equal(pendRes.status, 200);
  const pendData = await pendRes.json();
  assert.equal(pendData.transactions.some((t) => t.id === txId), true);

  // SuperAdmin rejects transaction with reason
  const rejRes = await fetch(`${baseUrl}/api/payment/reject`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({ transactionId: txId, reason: 'Slip reference illegible' })
  });
  assert.equal(rejRes.status, 200);
  const rejData = await rejRes.json();
  assert.equal(rejData.status, 'REJECTED');

  // Linked invoice is marked REJECTED
  const invRes = await fetch(`${baseUrl}/api/invoices/detail?invoice_id=${encodeURIComponent(invNo)}`, { headers: superH });
  assert.equal(invRes.status, 200);
  const invData = await invRes.json();
  assert.equal(invData.invoice.status, 'REJECTED');

  // Coupon redemption was released so tenant can validate & reuse it cleanly
  const postRejectVal = await fetch(`${baseUrl}/api/coupons/validate`, {
    method: 'POST',
    headers: ownerH,
    body: JSON.stringify({ code: 'FIXED1500', amount: 10000, businessType: 'retail_store', tenantId })
  });
  assert.equal(postRejectVal.status, 200);

  // Toggle coupon disabled & verify validation rejects inactive coupon
  const togRes = await fetch(`${baseUrl}/api/coupons/toggle`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({ code: 'FIXED1500' })
  });
  assert.equal(togRes.status, 200);
  const disabledVal = await fetch(`${baseUrl}/api/coupons/validate`, {
    method: 'POST',
    headers: ownerH,
    body: JSON.stringify({ code: 'FIXED1500', amount: 10000, businessType: 'retail_store', tenantId })
  });
  assert.equal(disabledVal.status, 400);
  const disabledData = await disabledVal.json();
  assert.equal(disabledData.code, 'COUPON_INACTIVE');
});

test('Step 2.2: Wallet atomic deposit, deduct, overdraft guard (400 INSUFFICIENT_BALANCE), history & RBAC', async () => {
  const tenantW1 = 'tenant-wallet-01';
  const tenantW2 = 'tenant-wallet-02';
  const superH = superAdminHeaders(runtime, { 'Content-Type': 'application/json' });
  const w1H = authHeaders(runtime, { tenantId: tenantW1, role: 'owner', extra: { 'Content-Type': 'application/json' } });
  const w2H = authHeaders(runtime, { tenantId: tenantW2, role: 'owner', extra: { 'Content-Type': 'application/json' } });

  // Tenant owner cannot credit their own wallet (403)
  const forbiddenDep = await fetch(`${baseUrl}/api/wallet/deposit`, {
    method: 'POST',
    headers: w1H,
    body: JSON.stringify({ tenantId: tenantW1, amount: 5000 })
  });
  assert.equal(forbiddenDep.status, 403);

  // SuperAdmin deposits 5000 PKR
  const depRes = await fetch(`${baseUrl}/api/wallet/deposit`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({ tenantId: tenantW1, amount: 5000, currency: 'PKR', reference: 'Wire credit #101' })
  });
  assert.equal(depRes.status, 200);
  const depData = await depRes.json();
  assert.equal(depData.balanceNumeric, 5000);

  // SuperAdmin deducts 1250 PKR -> remaining 3750
  const dedRes = await fetch(`${baseUrl}/api/wallet/deduct`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({ tenantId: tenantW1, amount: 1250, reference: 'SMS overage settlement' })
  });
  assert.equal(dedRes.status, 200);
  const dedData = await dedRes.json();
  assert.equal(dedData.balanceNumeric, 3750);

  // Deducting 9999 fails atomically with 400 INSUFFICIENT_BALANCE
  const overRes = await fetch(`${baseUrl}/api/wallet/deduct`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({ tenantId: tenantW1, amount: 9999, reference: 'Overdraft attempt' })
  });
  assert.equal(overRes.status, 400);
  const overData = await overRes.json();
  assert.equal(overData.code, 'INSUFFICIENT_BALANCE');

  // Tenant W1 sees balance 3750 and 2 ledger rows; Tenant W2 gets 403 for W1
  const bal1 = await fetch(`${baseUrl}/api/wallet/balance`, { headers: w1H });
  assert.equal(bal1.status, 200);
  const bal1Data = await bal1.json();
  assert.equal(bal1Data.balanceNumeric, 3750);
  assert.equal(bal1Data.ledger.length, 2);

  const hist1 = await fetch(`${baseUrl}/api/wallet/history`, { headers: w1H });
  assert.equal(hist1.status, 200);
  const hist1Data = await hist1.json();
  assert.equal(hist1Data.transactions.length, 2);

  const crossBal = await fetch(`${baseUrl}/api/wallet/balance?tenant_id=${encodeURIComponent(tenantW1)}`, { headers: w2H });
  assert.equal(crossBal.status, 403);
});

test('Step 2.2: Tax rules CRUD, toggle & tax calculation parity', async () => {
  const superH = superAdminHeaders(runtime, { 'Content-Type': 'application/json' });
  const ownerH = authHeaders(runtime, { tenantId: 'tenant-tax-01', role: 'owner', extra: { 'Content-Type': 'application/json' } });

  // Non-superadmin cannot create tax rules
  const forbiddenTax = await fetch(`${baseUrl}/api/tax/rules`, {
    method: 'POST',
    headers: ownerH,
    body: JSON.stringify({ country: 'Canada', state: 'ON', tax_name: 'HST', tax_rate: 13 })
  });
  assert.equal(forbiddenTax.status, 403);

  // Create rule for Canada / ON (13%)
  const createTax = await fetch(`${baseUrl}/api/tax/rules`, {
    method: 'POST',
    headers: superH,
    body: JSON.stringify({ country: 'Canada', state: 'ON', tax_name: 'Ontario HST', tax_rate: 13 })
  });
  assert.equal(createTax.status, 201);
  const createdTaxData = await createTax.json();
  const taxId = createdTaxData.rule.id;

  // Calculate tax for 10000 -> 1300 tax, 11300 total
  const calcRes = await fetch(`${baseUrl}/api/tax/calculate`, {
    method: 'POST',
    headers: ownerH,
    body: JSON.stringify({ amount: 10000, country: 'Canada', state: 'ON' })
  });
  assert.equal(calcRes.status, 200);
  const calcData = await calcRes.json();
  assert.equal(calcData.taxRate, 13);
  assert.equal(calcData.taxAmount, 1300);
  assert.equal(calcData.total, 11300);

  // Toggle disabled -> fallback to 0%
  const togRes = await fetch(`${baseUrl}/api/tax/rules/${encodeURIComponent(taxId)}/toggle`, {
    method: 'PUT',
    headers: superH
  });
  assert.equal(togRes.status, 200);

  const calcAfterDisable = await fetch(`${baseUrl}/api/tax/calculate`, {
    method: 'POST',
    headers: ownerH,
    body: JSON.stringify({ amount: 10000, country: 'Canada', state: 'ON' })
  });
  assert.equal(calcAfterDisable.status, 200);
  const calcAfterData = await calcAfterDisable.json();
  assert.equal(calcAfterData.taxRate, 0);
  assert.equal(calcAfterData.total, 10000);
});
