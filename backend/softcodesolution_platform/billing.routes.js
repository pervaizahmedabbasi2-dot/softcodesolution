import crypto from 'crypto';
import express from 'express';
import { NOTIFICATION_LOGS } from './notifications.routes.js';
import { getCryptoVault } from '../auth_security/crypto_vault.js';
import { createSessionAuth } from '../auth_security/session_auth.js';

export const DEFAULT_INVOICES = [
  { id: 'INV-2026-0091', invoiceNo: 'INV-2026-0091', client: 'Apex Financial Holdings', amount: '$12,450.00', currency: 'USD', status: 'PAID', plan: 'Enterprise Unlimited (Annual)', date: '2026-03-01', dueDate: '2026-03-15', pdfUrl: '#' },
  { id: 'INV-2026-0092', invoiceNo: 'INV-2026-0092', client: 'Quantum Cloud Logistics', amount: '$4,800.00', currency: 'USD', status: 'PAID', plan: 'Professional Multi-Region', date: '2026-03-05', dueDate: '2026-03-19', pdfUrl: '#' }
];

// Authoritative server-side suite pricing (PKR / month) synchronized with Store catalog.
export const SUITE_PRICING_PKR = {
  accounting_tax: 13000,
  agriculture_farming: 9500,
  auto_workshop: 12500,
  clinic_healthcare: 14000,
  hospital_management: 24000,
  dental_clinic: 11000,
  pharmacy_medical: 15000,
  school_college: 12000,
  coaching_academy: 8000,
  ecommerce_fulfillment: 16000,
  retail_store: 10000,
  supermarket_grocery: 15500,
  wholesale_distribution: 17000,
  restaurant_cafe: 13500,
  pizza_fastfood: 12500,
  hotel_hospitality: 19000,
  travel_tourism: 18000,
  beauty_salon: 9000,
  gym_fitness: 8500,
  real_estate_agency: 16500,
  construction_contractor: 21000,
  manufacturing_plant: 26000,
  logistics_courier: 19500,
  event_management: 14500,
  hr_payroll: 11500,
  law_firm: 17500,
  ngo_nonprofit: 7500,
  home_maintenance: 10500,
  cleaning_janitorial: 9000,
  digital_marketing_agency: 18500
};

const TITLE_TO_SUITE_SLUG = {
  'accounting & tax services': 'accounting_tax',
  'agriculture & farming': 'agriculture_farming',
  'auto workshop & garage': 'auto_workshop',
  'clinic / healthcare center': 'clinic_healthcare',
  'hospital management': 'hospital_management',
  'dental clinic': 'dental_clinic',
  'pharmacy & medical store': 'pharmacy_medical',
  'school / college management': 'school_college',
  'coaching & training center': 'coaching_academy',
  'ecommerce / online store': 'ecommerce_fulfillment',
  'retail shop & point of sale': 'retail_store',
  'super mart & grocery': 'supermarket_grocery',
  'wholesale & distribution': 'wholesale_distribution',
  'restaurant & fine dine': 'restaurant_cafe',
  'pizza & fast food pos': 'pizza_fastfood',
  'hotel & hospitality': 'hotel_hospitality',
  'travel & tourism agency': 'travel_tourism',
  'beauty salon & spa': 'beauty_salon',
  'gym & fitness center': 'gym_fitness',
  'property & real estate': 'real_estate_agency',
  'construction business': 'construction_contractor',
  'manufacturing & factory': 'manufacturing_plant',
  'logistics & transport': 'logistics_courier',
  'event management': 'event_management',
  'hr & payroll services': 'hr_payroll',
  'legal firm / law office': 'law_firm',
  'ngo / nonprofit organization': 'ngo_nonprofit',
  'home & maintenance services': 'home_maintenance',
  'cleaning services': 'cleaning_janitorial',
  'media & marketing agency': 'digital_marketing_agency'
};

export const PAYMENT_TRANSACTIONS = [];

function resolveSuitePricing({ businessType, softwareTitle, billingCycle }) {
  const cycle = String(billingCycle || 'monthly').toLowerCase() === 'yearly' ? 'yearly' : 'monthly';
  const normalizedSlug = String(businessType || '').trim().toLowerCase();
  const normalizedTitle = String(softwareTitle || '').trim().toLowerCase();
  const slug =
    (normalizedSlug && SUITE_PRICING_PKR[normalizedSlug] ? normalizedSlug : '') ||
    TITLE_TO_SUITE_SLUG[normalizedTitle] ||
    'retail_store';
  const monthlyPkr = SUITE_PRICING_PKR[slug] || 12000;
  const totalPkr = cycle === 'yearly' ? Math.round(monthlyPkr * 12 * 0.8) : monthlyPkr;
  return {
    slug,
    billingCycle: cycle,
    currency: 'PKR',
    monthlyPkr,
    amountNumeric: totalPkr,
    amountDisplay: `RS ${totalPkr.toLocaleString('en-US')}`
  };
}

function getSafeEnv(name) {
  return String(process.env[name] || '').trim();
}

function loadGatewayDbOverrides(sqliteDb) {
  const map = new Map();
  if (!sqliteDb) return map;
  try {
    const rows = sqliteDb.prepare('SELECT * FROM platform_payment_gateways').all();
    for (const row of rows) {
      let config = {};
      try {
        config = row.config_json ? JSON.parse(row.config_json) : {};
      } catch {
        config = {};
      }
      map.set(row.id, {
        name: row.name,
        enabled: Boolean(row.enabled),
        testMode: Boolean(row.test_mode),
        config
      });
    }
  } catch {
    // Table may not exist on first boot before schema init.
  }
  return map;
}

export function buildGatewayRegistry(sqliteDb = null) {
  const overrides = loadGatewayDbOverrides(sqliteDb);

  const stripeSecret = getSafeEnv('STRIPE_SECRET_KEY');
  const stripePub = getSafeEnv('STRIPE_PUBLISHABLE_KEY');
  const stripeWebhookSecret = getSafeEnv('STRIPE_WEBHOOK_SECRET');
  const stripeOverride = overrides.get('stripe');

  const jcMerchantId = getSafeEnv('JAZZCASH_MERCHANT_ID');
  const jcPassword = getSafeEnv('JAZZCASH_PASSWORD');
  const jcIntegritySalt = getSafeEnv('JAZZCASH_INTEGRITY_SALT');
  const jcOverride = overrides.get('jazzcash');

  const epStoreId = getSafeEnv('EASYPAISA_STORE_ID');
  const epHashKey = getSafeEnv('EASYPAISA_HASH_KEY');
  const epOverride = overrides.get('easypaisa');

  const bankOverride = overrides.get('bank_transfer');
  const bankConf = bankOverride?.config || {};

  return [
    {
      id: 'stripe',
      name: stripeOverride?.name || 'Stripe Payments (Global Cards)',
      type: 'CREDIT_CARD',
      currency: stripeOverride?.config?.currency || 'PKR, USD, EUR, GBP',
      enabled: stripeOverride ? stripeOverride.enabled : true,
      testMode: stripeSecret
        ? stripeSecret.startsWith('sk_test_')
        : (stripePub ? stripePub.startsWith('pk_test_') : true),
      publishableKey: stripePub || stripeOverride?.config?.publishableKey || '',
      configured: Boolean(stripeSecret),
      secretKeyConfigured: Boolean(stripeSecret),
      webhookSecretConfigured: Boolean(stripeWebhookSecret),
      feePercent: Number(stripeOverride?.config?.feePercent ?? 2.9),
      feeFixed: Number(stripeOverride?.config?.feeFixed ?? 0.3),
      acceptedMethods: ['Visa', 'MasterCard', 'American Express', 'Apple Pay', 'Google Pay'],
      description: 'Hosted Stripe Checkout processing with 3D Secure and cryptographic webhook settlement.'
    },
    {
      id: 'jazzcash',
      name: jcOverride?.name || 'JazzCash Mobile Account',
      type: 'MOBILE_WALLET',
      currency: jcOverride?.config?.currency || 'PKR',
      enabled: jcOverride ? jcOverride.enabled : true,
      testMode: getSafeEnv('JAZZCASH_CHECKOUT_URL').includes('sandbox'),
      merchantId: jcMerchantId || jcOverride?.config?.merchantId || '',
      configured: Boolean(jcMerchantId && jcPassword && jcIntegritySalt),
      secretKeyConfigured: Boolean(jcMerchantId && jcPassword && jcIntegritySalt),
      webhookSecretConfigured: Boolean(jcIntegritySalt),
      feePercent: Number(jcOverride?.config?.feePercent ?? 1.5),
      feeFixed: Number(jcOverride?.config?.feeFixed ?? 0),
      acceptedMethods: ['JazzCash Wallet', 'Voucher Payment', 'Debit Card'],
      description: 'Hosted JazzCash payment gateway with HMAC-SHA256 signed request and IPN callback.'
    },
    {
      id: 'easypaisa',
      name: epOverride?.name || 'EasyPaisa Merchant Gateway',
      type: 'MOBILE_WALLET',
      currency: epOverride?.config?.currency || 'PKR',
      enabled: epOverride ? epOverride.enabled : true,
      testMode: getSafeEnv('EASYPAISA_CHECKOUT_URL').includes('stg'),
      merchantId: epStoreId || epOverride?.config?.merchantId || '',
      configured: Boolean(epStoreId && epHashKey),
      secretKeyConfigured: Boolean(epStoreId && epHashKey),
      webhookSecretConfigured: Boolean(epHashKey),
      feePercent: Number(epOverride?.config?.feePercent ?? 1.5),
      feeFixed: Number(epOverride?.config?.feeFixed ?? 0),
      acceptedMethods: ['EasyPaisa Wallet', 'QR Code Scan', 'OTC Tokens'],
      description: 'Hosted EasyPaisa merchant checkout with HMAC-SHA256 postback signature verification.'
    },
    {
      id: 'bank_transfer',
      name: bankOverride?.name || 'Direct Bank Wire (Meezan / HBL / Raast)',
      type: 'MANUAL_BANK',
      currency: bankConf.currency || 'PKR, USD',
      enabled: bankOverride ? bankOverride.enabled : true,
      testMode: false,
      configured: true,
      secretKeyConfigured: true,
      webhookSecretConfigured: true,
      bankName: bankConf.bankName || getSafeEnv('SCS_BANK_NAME') || 'Meezan Bank Limited',
      accountTitle: bankConf.accountTitle || getSafeEnv('SCS_BANK_ACCOUNT_TITLE') || 'SoftCodeSolution Tech Pvt Ltd',
      iban: bankConf.iban || getSafeEnv('SCS_BANK_IBAN') || 'PK42MEZN0001090123456789',
      accountNumber: bankConf.accountNumber || getSafeEnv('SCS_BANK_ACCOUNT_NUMBER') || '01090123456789',
      swiftCode: bankConf.swiftCode || getSafeEnv('SCS_BANK_SWIFT') || 'MEZNPKKA',
      feePercent: Number(bankConf.feePercent ?? 0),
      feeFixed: 0,
      acceptedMethods: ['Online Banking', 'ATM Transfer', 'Raast Instant ID', 'Cheque Deposit'],
      description: 'Direct wire transfer. Client uploads deposit slip reference, queued for SuperAdmin approval.'
    }
  ];
}

function resolvePublicAppBaseUrl(req) {
  const configured = getSafeEnv('SCS_PUBLIC_APP_URL');
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid env URL and fall back safely to validated request host.
    }
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const proto = forwardedProto === 'https' || req.secure ? 'https' : 'http';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1:3000').split(',')[0].trim();
  const safeHost = /^[a-z0-9.\-:[\]]+$/i.test(rawHost) ? rawHost : '127.0.0.1:3000';
  return `${proto}://${safeHost}`;
}

export function computeJazzCashSecureHash(fields, integritySalt) {
  const keys = Object.keys(fields || {})
    .filter((k) => k !== 'pp_SecureHash' && (k.startsWith('pp_') || k.startsWith('ppmpf_')))
    .filter((k) => String(fields[k] ?? '').trim() !== '')
    .sort();
  const joined = keys.map((k) => String(fields[k]).trim()).join('&');
  const payload = `${integritySalt}&${joined}`;
  return crypto.createHmac('sha256', integritySalt).update(payload).digest('hex').toUpperCase();
}

export function computeEasyPaisaHash(fields, hashKey) {
  const keys = Object.keys(fields || {})
    .filter((k) => k !== 'merchantHashedReq' && k !== 'secureHash' && k !== 'hash')
    .filter((k) => String(fields[k] ?? '').trim() !== '')
    .sort();
  const canonical = keys.map((k) => `${k}=${String(fields[k]).trim()}`).join('&');
  return crypto.createHmac('sha256', hashKey).update(canonical).digest('hex').toUpperCase();
}

function timingSafeHexEqual(a, b) {
  const normA = String(a || '').trim().toLowerCase();
  const normB = String(b || '').trim().toLowerCase();
  if (!normA || !normB || normA.length !== normB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(normA, 'utf8'), Buffer.from(normB, 'utf8'));
}

export function verifyStripeWebhookSignature(rawPayloadStr, signatureHeader, webhookSecret, toleranceSec = 300) {
  if (!signatureHeader || !webhookSecret || !rawPayloadStr) {
    return { valid: false, reason: 'MISSING_SIGNATURE_OR_SECRET' };
  }
  const parts = String(signatureHeader).split(',').map((s) => s.trim());
  let timestamp = '';
  const v1Sigs = [];
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === 't') timestamp = val;
    else if (key === 'v1' && val) v1Sigs.push(val);
  }
  const tsNum = Number(timestamp);
  if (!timestamp || !Number.isFinite(tsNum) || v1Sigs.length === 0) {
    return { valid: false, reason: 'MALFORMED_SIGNATURE_HEADER' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > toleranceSec) {
    return { valid: false, reason: 'SIGNATURE_TIMESTAMP_EXPIRED' };
  }
  const signedPayload = `${timestamp}.${rawPayloadStr}`;
  const expected = crypto.createHmac('sha256', webhookSecret).update(signedPayload).digest('hex');
  const matched = v1Sigs.some((sig) => timingSafeHexEqual(sig, expected));
  return matched ? { valid: true } : { valid: false, reason: 'SIGNATURE_MISMATCH' };
}

function formatJazzCashTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    String(date.getUTCFullYear()) +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds())
  );
}

function ensurePlatformBillingSchema(sqliteDb) {
  if (!sqliteDb) return;
  try {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS platform_payment_gateways (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        gateway_type TEXT NOT NULL,
        currency TEXT NOT NULL,
        enabled INTEGER DEFAULT 1,
        test_mode INTEGER DEFAULT 1,
        config_json TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS platform_transactions (
        id TEXT PRIMARY KEY,
        invoice_number TEXT UNIQUE NOT NULL,
        tenant_id TEXT,
        business_type TEXT,
        customer_name TEXT NOT NULL,
        customer_email TEXT,
        customer_phone TEXT,
        software_title TEXT NOT NULL,
        billing_cycle TEXT DEFAULT 'monthly',
        currency TEXT DEFAULT 'PKR',
        amount TEXT NOT NULL,
        amount_numeric REAL DEFAULT 0,
        gateway_id TEXT NOT NULL,
        payment_method TEXT NOT NULL,
        status TEXT DEFAULT 'PENDING_PAYMENT',
        slip_reference TEXT,
        gateway_session_id TEXT,
        gateway_payment_intent TEXT,
        paid_at TEXT,
        metadata_json TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS platform_webhook_events (
        event_id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        txn_id TEXT,
        status TEXT NOT NULL,
        payload_hash TEXT,
        processed_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    const cols = new Set(sqliteDb.prepare('PRAGMA table_info(platform_transactions)').all().map((c) => c.name));
    const additions = [
      ['tenant_id', 'TEXT'],
      ['business_type', 'TEXT'],
      ['currency', "TEXT DEFAULT 'PKR'"],
      ['amount_numeric', 'REAL DEFAULT 0'],
      ['gateway_session_id', 'TEXT'],
      ['gateway_payment_intent', 'TEXT'],
      ['paid_at', 'TEXT'],
      ['metadata_json', 'TEXT'],
      ['updated_at', 'DATETIME DEFAULT CURRENT_TIMESTAMP']
    ];
    for (const [col, def] of additions) {
      if (!cols.has(col)) {
        sqliteDb.exec(`ALTER TABLE platform_transactions ADD COLUMN ${col} ${def}`);
      }
    }
    sqliteDb.exec(`
      CREATE INDEX IF NOT EXISTS idx_platform_tx_invoice ON platform_transactions(invoice_number);
      CREATE INDEX IF NOT EXISTS idx_platform_tx_session ON platform_transactions(gateway_session_id);
      CREATE INDEX IF NOT EXISTS idx_platform_tx_tenant ON platform_transactions(tenant_id);
    `);
  } catch {
    // Non-fatal in case SQLite handle is read-only in restricted tests.
  }
}

export function createBillingRouter(sqliteDb, db, getCollectionDocs, existingSessionAuth = null) {
  const router = express.Router();
  const vault = getCryptoVault(sqliteDb);
  const { requireAuthSession, requireSuperAdmin, verifySessionRequest } = existingSessionAuth || createSessionAuth(sqliteDb);
  const rootTid = 'tenant-root-platform';

  ensurePlatformBillingSchema(sqliteDb);

  const decryptTxRow = (r) => ({
    id: r.id,
    invoiceNumber: r.invoice_number,
    tenantId: r.tenant_id || '',
    businessType: r.business_type || '',
    customerName: vault.decryptField(rootTid, r.customer_name),
    customerEmail: vault.decryptField(rootTid, r.customer_email),
    customerPhone: vault.decryptField(rootTid, r.customer_phone),
    softwareTitle: r.software_title,
    billingCycle: r.billing_cycle,
    currency: r.currency || 'PKR',
    amount: r.amount,
    amountNumeric: Number(r.amount_numeric || 0),
    gatewayId: r.gateway_id,
    paymentMethod: r.payment_method,
    status: r.status,
    slipReference: vault.decryptField(rootTid, r.slip_reference),
    gatewaySessionId: r.gateway_session_id || '',
    gatewayPaymentIntent: r.gateway_payment_intent || '',
    paidAt: r.paid_at || null,
    createdAt: r.created_at
  });

  const findPlatformTransaction = ({ txId, invoiceNumber, sessionId }) => {
    if (sqliteDb) {
      if (txId) {
        const byId = sqliteDb.prepare('SELECT * FROM platform_transactions WHERE id = ?').get(String(txId));
        if (byId) return decryptTxRow(byId);
      }
      if (invoiceNumber) {
        const byInv = sqliteDb.prepare('SELECT * FROM platform_transactions WHERE invoice_number = ?').get(String(invoiceNumber));
        if (byInv) return decryptTxRow(byInv);
      }
      if (sessionId) {
        const bySess = sqliteDb.prepare('SELECT * FROM platform_transactions WHERE gateway_session_id = ?').get(String(sessionId));
        if (bySess) return decryptTxRow(bySess);
      }
    }
    return PAYMENT_TRANSACTIONS.find(
      (t) =>
        (txId && t.id === txId) ||
        (invoiceNumber && t.invoiceNumber === invoiceNumber) ||
        (sessionId && t.gatewaySessionId === sessionId)
    ) || null;
  };

  const settlePlatformTransaction = ({ txId, invoiceNumber, sessionId, paymentIntent, provider, webhookEventId, payloadHash }) => {
    const nowIso = new Date().toISOString();
    const txRecord = findPlatformTransaction({ txId, invoiceNumber, sessionId });
    if (!txRecord) {
      return { found: false, alreadyPaid: false, duplicateEvent: false, transaction: null };
    }

    if (sqliteDb) {
      if (webhookEventId) {
        const existingEvent = sqliteDb.prepare('SELECT event_id FROM platform_webhook_events WHERE event_id = ?').get(String(webhookEventId));
        if (existingEvent) {
          return { found: true, alreadyPaid: txRecord.status === 'PAID', duplicateEvent: true, transaction: txRecord };
        }
      }

      const runAtomic = sqliteDb.transaction(() => {
        if (webhookEventId) {
          sqliteDb.prepare(`
            INSERT OR IGNORE INTO platform_webhook_events (event_id, provider, txn_id, status, payload_hash, processed_at)
            VALUES (?, ?, ?, ?, ?, ?)
          `).run(String(webhookEventId), String(provider || txRecord.gatewayId), txRecord.id, 'PAID', String(payloadHash || ''), nowIso);
        }

        if (txRecord.status !== 'PAID') {
          sqliteDb.prepare(`
            UPDATE platform_transactions
            SET status = 'PAID',
                gateway_payment_intent = COALESCE(NULLIF(?, ''), gateway_payment_intent),
                paid_at = COALESCE(paid_at, ?),
                updated_at = ?
            WHERE id = ?
          `).run(String(paymentIntent || ''), nowIso, nowIso, txRecord.id);
        }

        if (txRecord.tenantId) {
          const planSlug = txRecord.businessType || txRecord.softwareTitle || 'enterprise';
          sqliteDb.prepare(`
            INSERT OR REPLACE INTO platform_subscriptions (tenant_id, plan_id, status, billing_cycle, amount, updated_at)
            VALUES (?, ?, 'active', ?, ?, ?)
          `).run(
            String(txRecord.tenantId),
            String(planSlug),
            txRecord.billingCycle || 'monthly',
            Number(txRecord.amountNumeric || 0),
            nowIso
          );

          sqliteDb.prepare(`
            UPDATE local_tenants
            SET status = 'ACTIVE',
                business_type = COALESCE(NULLIF(?, ''), business_type),
                updated_at = ?
            WHERE tenant_id = ? OR id = ?
          `).run(String(txRecord.businessType || ''), nowIso, String(txRecord.tenantId), String(txRecord.tenantId));
        }
      });

      runAtomic();
      const updated = findPlatformTransaction({ txId: txRecord.id });
      const memIdx = PAYMENT_TRANSACTIONS.findIndex((t) => t.id === txRecord.id);
      if (memIdx !== -1 && updated) {
        PAYMENT_TRANSACTIONS[memIdx] = updated;
      }
      return { found: true, alreadyPaid: txRecord.status === 'PAID', duplicateEvent: false, transaction: updated || txRecord };
    }

    txRecord.status = 'PAID';
    txRecord.paidAt = nowIso;
    return { found: true, alreadyPaid: false, duplicateEvent: false, transaction: txRecord };
  };

  const markPlatformTransactionFailed = ({ txId, invoiceNumber, sessionId, provider, webhookEventId, payloadHash, status = 'FAILED' }) => {
    const nowIso = new Date().toISOString();
    const txRecord = findPlatformTransaction({ txId, invoiceNumber, sessionId });
    if (!txRecord) return { found: false };
    if (sqliteDb) {
      if (webhookEventId) {
        sqliteDb.prepare(`
          INSERT OR IGNORE INTO platform_webhook_events (event_id, provider, txn_id, status, payload_hash, processed_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(String(webhookEventId), String(provider || txRecord.gatewayId), txRecord.id, status, String(payloadHash || ''), nowIso);
      }
      if (txRecord.status !== 'PAID') {
        sqliteDb.prepare(`
          UPDATE platform_transactions SET status = ?, updated_at = ? WHERE id = ?
        `).run(status, nowIso, txRecord.id);
      }
    }
    return { found: true, status: txRecord.status === 'PAID' ? 'PAID' : status };
  };

  router.get(['/invoices', '/billing/invoices'], requireAuthSession, async (req, res) => {
    const invoices = getCollectionDocs ? await getCollectionDocs('invoices', DEFAULT_INVOICES) : DEFAULT_INVOICES;
    res.json({ ok: true, invoices, totalPending: '$1,950.00', totalPaid: '$44,150.00' });
  });

  router.get('/payment/pending-approvals', requireSuperAdmin, (req, res) => {
    const rows = sqliteDb
      ? sqliteDb.prepare("SELECT * FROM platform_transactions WHERE status = 'PENDING_APPROVAL' ORDER BY created_at DESC LIMIT 100").all()
      : [];
    const transactions = rows.map((r) => {
      const dec = decryptTxRow(r);
      return {
        id: dec.id,
        tenant_id: dec.tenantId || dec.invoiceNumber,
        company_name: dec.customerName,
        invoice_id: dec.invoiceNumber,
        method: dec.paymentMethod,
        currency: dec.currency,
        amount: dec.amount,
        proof_note: dec.slipReference || '',
        status: dec.status,
        created_at: dec.createdAt
      };
    });
    res.json({
      ok: true,
      approvals: transactions,
      transactions
    });
  });

  router.post('/payment/approve', requireSuperAdmin, (req, res) => {
    const txId = String(req.body?.transactionId || req.body?.transaction_id || req.body?.id || '').trim();
    const invoiceNumber = String(req.body?.invoiceNumber || '').trim();
    if (!txId && !invoiceNumber) {
      return res.status(400).json({ ok: false, code: 'MISSING_TRANSACTION_ID', message: 'transactionId is required.' });
    }
    const existing = findPlatformTransaction({ txId, invoiceNumber });
    if (!existing) {
      return res.status(404).json({ ok: false, code: 'TRANSACTION_NOT_FOUND', message: 'Pending transaction not found.' });
    }
    const result = settlePlatformTransaction({
      txId: existing.id,
      provider: existing.gatewayId || 'bank_transfer',
      paymentIntent: existing.slipReference || `MANUAL_ADMIN_${Date.now()}`
    });
    res.json({ ok: true, message: 'Transaction verified and approved', transaction: result.transaction });
  });

  router.get('/wallet/balance', requireSuperAdmin, (req, res) => {
    res.json({
      ok: true,
      balance: '$48,500.00',
      availableCredits: '250,000 API Credits',
      currency: 'USD',
      nextRechargeDate: '2026-04-01'
    });
  });

  router.get('/coupons', requireAuthSession, (req, res) => {
    res.json({ ok: true, coupons: [{ code: 'ENTERPRISE2026', discount: '20%', validTill: '2026-12-31' }] });
  });

  router.get('/tax/rules', requireAuthSession, (req, res) => {
    res.json({ ok: true, rules: [{ region: 'US', rate: '0.00% (Reverse Charge)' }, { region: 'EU', rate: 'Standard VAT 21%' }] });
  });

  router.get('/payment-gateways', (req, res) => {
    res.json({ ok: true, gateways: buildGatewayRegistry(sqliteDb) });
  });

  router.put('/payment-gateways/:id/toggle', requireSuperAdmin, (req, res) => {
    const { id } = req.params;
    const current = buildGatewayRegistry(sqliteDb).find((g) => g.id === id);
    if (!current) {
      return res.status(404).json({ ok: false, message: 'Gateway not found' });
    }
    const nextEnabled = !current.enabled;
    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO platform_payment_gateways (id, name, gateway_type, currency, enabled, test_mode, config_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at
      `).run(
        current.id,
        current.name,
        current.type,
        current.currency,
        nextEnabled ? 1 : 0,
        current.testMode ? 1 : 0,
        JSON.stringify({
          feePercent: current.feePercent,
          feeFixed: current.feeFixed,
          currency: current.currency,
          publishableKey: current.publishableKey || '',
          merchantId: current.merchantId || '',
          bankName: current.bankName || '',
          accountTitle: current.accountTitle || '',
          iban: current.iban || ''
        }),
        new Date().toISOString()
      );
    }
    const updated = buildGatewayRegistry(sqliteDb).find((g) => g.id === id) || { ...current, enabled: nextEnabled };
    res.json({ ok: true, gateway: updated, message: `${updated.name} is now ${updated.enabled ? 'Enabled' : 'Disabled'}` });
  });

  router.put('/payment-gateways/:id', requireSuperAdmin, (req, res) => {
    const { id } = req.params;
    const current = buildGatewayRegistry(sqliteDb).find((g) => g.id === id);
    if (!current) {
      return res.status(404).json({ ok: false, message: 'Gateway not found' });
    }
    const body = req.body || {};
    // Whitelist strictly non-secret configuration fields; secrets live exclusively in env vars.
    const nextConfig = {
      currency: typeof body.currency === 'string' && body.currency.trim() ? body.currency.trim().slice(0, 64) : current.currency,
      feePercent: Number.isFinite(Number(body.feePercent)) ? Number(body.feePercent) : current.feePercent,
      feeFixed: Number.isFinite(Number(body.feeFixed)) ? Number(body.feeFixed) : current.feeFixed,
      publishableKey: typeof body.publishableKey === 'string' ? body.publishableKey.trim().slice(0, 256) : (current.publishableKey || ''),
      merchantId: typeof body.merchantId === 'string' ? body.merchantId.trim().slice(0, 128) : (current.merchantId || ''),
      bankName: typeof body.bankName === 'string' ? body.bankName.trim().slice(0, 128) : (current.bankName || ''),
      accountTitle: typeof body.accountTitle === 'string' ? body.accountTitle.trim().slice(0, 128) : (current.accountTitle || ''),
      iban: typeof body.iban === 'string' ? body.iban.trim().slice(0, 64) : (current.iban || '')
    };
    const nextName = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 128) : current.name;
    const nextEnabled = typeof body.enabled === 'boolean' ? body.enabled : current.enabled;
    const nextTestMode = typeof body.testMode === 'boolean' ? body.testMode : current.testMode;

    if (sqliteDb) {
      sqliteDb.prepare(`
        INSERT INTO platform_payment_gateways (id, name, gateway_type, currency, enabled, test_mode, config_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          currency = excluded.currency,
          enabled = excluded.enabled,
          test_mode = excluded.test_mode,
          config_json = excluded.config_json,
          updated_at = excluded.updated_at
      `).run(
        current.id,
        nextName,
        current.type,
        nextConfig.currency,
        nextEnabled ? 1 : 0,
        nextTestMode ? 1 : 0,
        JSON.stringify(nextConfig),
        new Date().toISOString()
      );
    }

    const updated = buildGatewayRegistry(sqliteDb).find((g) => g.id === id) || current;
    res.json({ ok: true, gateway: updated, message: 'Gateway display configuration updated successfully' });
  });

  router.get('/public/checkout/transactions', requireSuperAdmin, (req, res) => {
    const list = [];
    if (sqliteDb) {
      try {
        const rows = sqliteDb.prepare('SELECT * FROM platform_transactions ORDER BY created_at DESC LIMIT 100').all();
        for (const r of rows) {
          list.push(decryptTxRow(r));
        }
      } catch {}
    }
    if (list.length === 0 && PAYMENT_TRANSACTIONS.length > 0) {
      list.push(...PAYMENT_TRANSACTIONS);
    }
    res.json({ ok: true, transactions: list });
  });

  router.get('/public/checkout/status', async (req, res) => {
    const invoice = String(req.query?.invoice || '').trim();
    const sessionId = String(req.query?.session_id || '').trim();
    if (!invoice && !sessionId) {
      return res.status(400).json({ ok: false, code: 'MISSING_REFERENCE', message: 'invoice or session_id is required.' });
    }

    let txRecord = findPlatformTransaction({ invoiceNumber: invoice, sessionId });
    if (!txRecord) {
      return res.status(404).json({ ok: false, code: 'ORDER_NOT_FOUND', message: 'Checkout transaction not found.' });
    }

    // Server-to-server Stripe Checkout Session verification when returning from hosted Stripe before webhook delivery.
    const stripeSecret = getSafeEnv('STRIPE_SECRET_KEY');
    if (
      txRecord.status === 'PENDING_PAYMENT' &&
      txRecord.gatewayId === 'stripe' &&
      sessionId &&
      txRecord.gatewaySessionId &&
      sessionId === txRecord.gatewaySessionId &&
      stripeSecret
    ) {
      try {
        const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${stripeSecret}` }
        });
        if (stripeRes.ok) {
          const stripeSess = await stripeRes.json();
          if (stripeSess?.payment_status === 'paid' && stripeSess?.status === 'complete') {
            const settled = settlePlatformTransaction({
              txId: txRecord.id,
              sessionId,
              paymentIntent: String(stripeSess.payment_intent || ''),
              provider: 'stripe'
            });
            if (settled.transaction) {
              txRecord = settled.transaction;
            }
          }
        }
      } catch {
        // Keep PENDING_PAYMENT if Stripe verification cannot be completed yet.
      }
    }

    res.json({
      ok: true,
      status: txRecord.status,
      tenantActivated: txRecord.status === 'PAID' && Boolean(txRecord.tenantId),
      transaction: {
        id: txRecord.id,
        invoiceNumber: txRecord.invoiceNumber,
        softwareTitle: txRecord.softwareTitle,
        billingCycle: txRecord.billingCycle,
        currency: txRecord.currency,
        amount: txRecord.amount,
        gatewayId: txRecord.gatewayId,
        paymentMethod: txRecord.paymentMethod,
        status: txRecord.status,
        paidAt: txRecord.paidAt,
        createdAt: txRecord.createdAt
      }
    });
  });

  router.post('/public/checkout', async (req, res) => {
    const body = req.body || {};
    const customerName = String(body.customerName || '').trim();
    const customerEmail = String(body.customerEmail || '').trim();
    const customerPhone = String(body.customerPhone || '').trim();
    const softwareTitle = String(body.softwareTitle || 'Enterprise Software Suite').trim();
    const billingCycle = String(body.billingCycle || 'monthly').trim().toLowerCase();
    const gatewayId = String(body.gatewayId || 'stripe').trim().toLowerCase();
    const slipReference = String(body.slipReference || '').trim();
    const requestedTenantId = String(body.tenantId || '').trim();
    const businessType = String(body.businessType || '').trim();

    if (!customerName || customerName.length < 2) {
      return res.status(400).json({ ok: false, code: 'INVALID_CUSTOMER_NAME', message: 'Please provide your full name.' });
    }
    if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      return res.status(400).json({ ok: false, code: 'INVALID_CUSTOMER_EMAIL', message: 'Please provide a valid email address.' });
    }

    const supportedGateways = ['stripe', 'jazzcash', 'easypaisa', 'bank_transfer'];
    if (!supportedGateways.includes(gatewayId)) {
      return res.status(400).json({ ok: false, code: 'UNSUPPORTED_GATEWAY', message: `Unsupported payment gateway: ${gatewayId}` });
    }

    const gwEntry = buildGatewayRegistry(sqliteDb).find((g) => g.id === gatewayId);
    if (gwEntry && !gwEntry.enabled) {
      return res.status(400).json({ ok: false, code: 'GATEWAY_DISABLED', message: `${gwEntry.name} is currently disabled.` });
    }

    // Tenant scope integrity: logged-in users cannot attach orders to a different tenant_id.
    const callerSession = verifySessionRequest(req);
    let effectiveTenantId = '';
    if (requestedTenantId) {
      if (callerSession) {
        const isSuper = String(callerSession.role || '').toLowerCase() === 'super_admin';
        if (!isSuper && String(callerSession.tid || '') !== requestedTenantId) {
          return res.status(403).json({ ok: false, code: 'TENANT_FORBIDDEN', message: 'Cannot bind checkout to a different tenant workspace.' });
        }
        effectiveTenantId = requestedTenantId;
      } else if (sqliteDb) {
        const existingTenant = sqliteDb.prepare('SELECT tenant_id, email_blind_idx FROM local_tenants WHERE tenant_id = ? OR id = ?').get(requestedTenantId, requestedTenantId);
        if (existingTenant) {
          const emailIdx = vault.blindIndex(customerEmail.toLowerCase());
          if (existingTenant.email_blind_idx && emailIdx !== existingTenant.email_blind_idx) {
            return res.status(403).json({ ok: false, code: 'TENANT_FORBIDDEN', message: 'Sign in required to attach checkout to this tenant workspace.' });
          }
          effectiveTenantId = existingTenant.tenant_id;
        }
      }
    } else if (callerSession?.tid) {
      effectiveTenantId = String(callerSession.tid);
    }

    const pricing = resolveSuitePricing({ businessType, softwareTitle, billingCycle });
    const txId = `tx-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const appBaseUrl = resolvePublicAppBaseUrl(req);
    const paymentMethodLabel = String(body.paymentMethod || gwEntry?.name || gatewayId).trim();

    let status = 'PENDING_PAYMENT';
    let gatewaySessionId = '';
    let checkoutUrl = '';
    let redirectForm = null;

    if (gatewayId === 'stripe') {
      const stripeSecretKey = getSafeEnv('STRIPE_SECRET_KEY');
      if (!stripeSecretKey) {
        return res.status(503).json({
          ok: false,
          code: 'GATEWAY_NOT_CONFIGURED',
          gatewayId: 'stripe',
          message: 'Stripe payment gateway is not configured on this server (STRIPE_SECRET_KEY missing). Please select Bank Wire or configure Stripe credentials.'
        });
      }

      const params = new URLSearchParams();
      params.set('mode', 'payment');
      params.set('client_reference_id', txId);
      params.set('customer_email', customerEmail);
      params.set('success_url', `${appBaseUrl}/?checkout_status=success&gateway=stripe&invoice=${encodeURIComponent(invoiceNumber)}&session_id={CHECKOUT_SESSION_ID}#store`);
      params.set('cancel_url', `${appBaseUrl}/?checkout_status=cancelled&gateway=stripe&invoice=${encodeURIComponent(invoiceNumber)}#store`);
      params.set('line_items[0][quantity]', '1');
      params.set('line_items[0][price_data][currency]', 'pkr');
      params.set('line_items[0][price_data][unit_amount]', String(Math.round(pricing.amountNumeric * 100)));
      params.set('line_items[0][price_data][product_data][name]', `${softwareTitle} (${pricing.billingCycle})`);
      params.set('metadata[tx_id]', txId);
      params.set('metadata[invoice_number]', invoiceNumber);
      params.set('metadata[tenant_id]', effectiveTenantId);
      params.set('metadata[business_type]', pricing.slug);
      params.set('metadata[billing_cycle]', pricing.billingCycle);

      try {
        const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeSecretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
            'Idempotency-Key': txId
          },
          body: params.toString()
        });
        const stripeBody = await stripeRes.json().catch(() => null);
        if (!stripeRes.ok || !stripeBody?.id || !stripeBody?.url) {
          return res.status(502).json({
            ok: false,
            code: 'STRIPE_SESSION_FAILED',
            message: stripeBody?.error?.message || 'Unable to initialize Stripe Checkout session.'
          });
        }
        gatewaySessionId = String(stripeBody.id);
        checkoutUrl = String(stripeBody.url);
      } catch {
        return res.status(502).json({
          ok: false,
          code: 'STRIPE_UPSTREAM_UNREACHABLE',
          message: 'Unable to reach Stripe Checkout API right now.'
        });
      }
    } else if (gatewayId === 'jazzcash') {
      const merchantId = getSafeEnv('JAZZCASH_MERCHANT_ID');
      const password = getSafeEnv('JAZZCASH_PASSWORD');
      const integritySalt = getSafeEnv('JAZZCASH_INTEGRITY_SALT');
      if (!merchantId || !password || !integritySalt) {
        return res.status(503).json({
          ok: false,
          code: 'GATEWAY_NOT_CONFIGURED',
          gatewayId: 'jazzcash',
          message: 'JazzCash merchant gateway is not configured on this server (JAZZCASH_* credentials missing).'
        });
      }

      const now = new Date();
      const expiry = new Date(now.getTime() + 60 * 60 * 1000);
      const txnRefNo = `T${formatJazzCashTimestamp(now)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const fields = {
        pp_Version: '1.1',
        pp_TxnType: 'MWALLET',
        pp_Language: 'EN',
        pp_MerchantID: merchantId,
        pp_Password: password,
        pp_TxnRefNo: txnRefNo,
        pp_Amount: String(Math.round(pricing.amountNumeric * 100)),
        pp_TxnCurrency: 'PKR',
        pp_TxnDateTime: formatJazzCashTimestamp(now),
        pp_BillReference: invoiceNumber,
        pp_Description: `${softwareTitle} (${pricing.billingCycle})`.slice(0, 120),
        pp_TxnExpiryDateTime: formatJazzCashTimestamp(expiry),
        pp_ReturnURL: `${appBaseUrl}/api/webhooks/jazzcash`,
        ppmpf_1: txId,
        ppmpf_2: effectiveTenantId
      };
      fields.pp_SecureHash = computeJazzCashSecureHash(fields, integritySalt);
      gatewaySessionId = txnRefNo;
      redirectForm = {
        actionUrl: getSafeEnv('JAZZCASH_CHECKOUT_URL') || 'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/',
        method: 'POST',
        fields
      };
    } else if (gatewayId === 'easypaisa') {
      const storeId = getSafeEnv('EASYPAISA_STORE_ID');
      const hashKey = getSafeEnv('EASYPAISA_HASH_KEY');
      if (!storeId || !hashKey) {
        return res.status(503).json({
          ok: false,
          code: 'GATEWAY_NOT_CONFIGURED',
          gatewayId: 'easypaisa',
          message: 'EasyPaisa merchant gateway is not configured on this server (EASYPAISA_STORE_ID / EASYPAISA_HASH_KEY missing).'
        });
      }

      const expiry = new Date(Date.now() + 60 * 60 * 1000);
      const fields = {
        storeId,
        amount: pricing.amountNumeric.toFixed(2),
        postBackURL: `${appBaseUrl}/api/webhooks/easypaisa`,
        orderRefNum: invoiceNumber,
        expiryDate: formatJazzCashTimestamp(expiry),
        autoRedirect: '1',
        paymentMethod: 'MA_PAYMENT_METHOD',
        emailAddr: customerEmail,
        mobileNum: customerPhone || ''
      };
      fields.merchantHashedReq = computeEasyPaisaHash(fields, hashKey);
      gatewaySessionId = invoiceNumber;
      redirectForm = {
        actionUrl: getSafeEnv('EASYPAISA_CHECKOUT_URL') || 'https://easypay.easypaisa.com.pk/easypay/Index.jsf',
        method: 'POST',
        fields
      };
    } else if (gatewayId === 'bank_transfer') {
      if (slipReference.length < 4) {
        return res.status(400).json({
          ok: false,
          code: 'MISSING_SLIP_REFERENCE',
          message: 'Please provide your Bank Transaction ID or Deposit Slip Reference (at least 4 characters).'
        });
      }
      status = 'PENDING_APPROVAL';
    }

    const transaction = {
      id: txId,
      invoiceNumber,
      customerName,
      customerEmail,
      customerPhone: customerPhone || 'N/A',
      softwareTitle,
      billingCycle: pricing.billingCycle,
      currency: pricing.currency,
      amount: pricing.amountDisplay,
      amountNumeric: pricing.amountNumeric,
      gatewayId,
      paymentMethod: paymentMethodLabel,
      status,
      slipReference,
      gatewaySessionId,
      tenantId: effectiveTenantId,
      businessType: pricing.slug,
      createdAt: nowIso
    };

    PAYMENT_TRANSACTIONS.unshift(transaction);

    if (sqliteDb) {
      try {
        sqliteDb.prepare(`
          INSERT INTO platform_transactions
          (id, invoice_number, tenant_id, business_type, customer_name, customer_email, customer_phone, software_title, billing_cycle, currency, amount, amount_numeric, gateway_id, payment_method, status, slip_reference, gateway_session_id, metadata_json, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          transaction.id,
          transaction.invoiceNumber,
          effectiveTenantId || null,
          pricing.slug,
          vault.encryptField(rootTid, transaction.customerName),
          vault.encryptField(rootTid, transaction.customerEmail),
          vault.encryptField(rootTid, transaction.customerPhone),
          transaction.softwareTitle,
          transaction.billingCycle,
          transaction.currency,
          transaction.amount,
          transaction.amountNumeric,
          transaction.gatewayId,
          transaction.paymentMethod,
          transaction.status,
          vault.encryptField(rootTid, transaction.slipReference),
          transaction.gatewaySessionId || null,
          JSON.stringify({ source: 'public_checkout', cycle: pricing.billingCycle }),
          transaction.createdAt,
          nowIso
        );
      } catch {}

      // Only record pending subscription entry; NEVER activate local_tenants or 'active' subscription before payment confirmation.
      if (effectiveTenantId) {
        const pendingSubStatus = status === 'PENDING_APPROVAL' ? 'pending_approval' : 'pending_payment';
        try {
          sqliteDb.prepare(`
            INSERT INTO platform_subscriptions (tenant_id, plan_id, status, billing_cycle, amount, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(tenant_id) DO UPDATE SET
              plan_id = excluded.plan_id,
              status = CASE WHEN platform_subscriptions.status = 'active' THEN 'active' ELSE excluded.status END,
              billing_cycle = excluded.billing_cycle,
              amount = excluded.amount,
              updated_at = excluded.updated_at
          `).run(effectiveTenantId, pricing.slug, pendingSubStatus, pricing.billingCycle, pricing.amountNumeric, nowIso);
        } catch {}
      }
    }

    if (status === 'PENDING_APPROVAL') {
      NOTIFICATION_LOGS.unshift({
        id: `notif-${Date.now()}-manual`,
        channel: 'EMAIL',
        target: 'ADMIN_COMPANY',
        recipient: 'billing@softcodesolution.com',
        recipientName: 'SoftCodeSolution Billing Approvals',
        subject: `Manual Bank Slip Submitted: ${invoiceNumber} (${pricing.amountDisplay})`,
        message: `${customerName} (${customerEmail}) submitted deposit reference ${slipReference} for ${softwareTitle} (${pricing.billingCycle}). Awaiting SuperAdmin verification.`,
        status: 'QUEUED',
        category: 'COMPANY_REVENUE_ALERT',
        timestamp: nowIso
      });
    }

    res.json({
      ok: true,
      message:
        status === 'PENDING_APPROVAL'
          ? 'Order submitted! Your bank deposit reference is queued for SuperAdmin approval.'
          : 'Checkout session initialized. Complete payment on the secure gateway to activate your workspace.',
      transaction,
      status,
      checkoutUrl: checkoutUrl || undefined,
      sessionId: gatewaySessionId || undefined,
      redirectForm: redirectForm || undefined,
      tenantActivated: false,
      tenantId: effectiveTenantId || null
    });
  });

  // Stripe Webhook (Raw Body HMAC-SHA256 Stripe-Signature Verification + Replay Protection)
  router.post('/webhooks/stripe', (req, res) => {
    const webhookSecret = getSafeEnv('STRIPE_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return res.status(503).json({
        ok: false,
        code: 'WEBHOOK_NOT_CONFIGURED',
        message: 'STRIPE_WEBHOOK_SECRET is not configured on this server.'
      });
    }

    const sigHeader = String(req.headers['stripe-signature'] || '');
    const rawPayloadStr = Buffer.isBuffer(req.rawBody)
      ? req.rawBody.toString('utf8')
      : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

    const sigCheck = verifyStripeWebhookSignature(rawPayloadStr, sigHeader, webhookSecret);
    if (!sigCheck.valid) {
      return res.status(401).json({
        ok: false,
        code: 'INVALID_WEBHOOK_SIGNATURE',
        reason: sigCheck.reason,
        message: 'Stripe webhook signature verification failed.'
      });
    }

    let event;
    try {
      event = JSON.parse(rawPayloadStr);
    } catch {
      return res.status(400).json({ ok: false, code: 'INVALID_WEBHOOK_JSON', message: 'Invalid Stripe webhook JSON.' });
    }

    const eventId = String(event?.id || '').trim();
    const eventType = String(event?.type || '').trim();
    const obj = event?.data?.object || {};
    if (!eventId || !eventType) {
      return res.status(400).json({ ok: false, code: 'INVALID_WEBHOOK_EVENT', message: 'Missing Stripe event id or type.' });
    }

    const payloadHash = crypto.createHash('sha256').update(rawPayloadStr).digest('hex');
    const txId = String(obj?.metadata?.tx_id || obj?.client_reference_id || '').trim();
    const invoiceNumber = String(obj?.metadata?.invoice_number || '').trim();
    const sessionId = String(obj?.id || '').trim();

    if (
      eventType === 'checkout.session.completed' ||
      eventType === 'checkout.session.async_payment_succeeded'
    ) {
      if (String(obj?.payment_status || '').toLowerCase() !== 'paid') {
        return res.json({ ok: true, received: true, settled: false, reason: 'PAYMENT_STATUS_NOT_PAID' });
      }
      const existingTx = findPlatformTransaction({ txId, invoiceNumber, sessionId });
      if (existingTx && Number.isFinite(Number(obj?.amount_total)) && existingTx.amountNumeric > 0) {
        const expectedMinor = Math.round(existingTx.amountNumeric * 100);
        if (Math.abs(Number(obj.amount_total) - expectedMinor) > 100) {
          return res.status(400).json({ ok: false, code: 'AMOUNT_MISMATCH', message: 'Paid amount does not match invoice total.' });
        }
      }
      const settled = settlePlatformTransaction({
        txId,
        invoiceNumber,
        sessionId,
        paymentIntent: String(obj?.payment_intent || ''),
        provider: 'stripe',
        webhookEventId: `stripe:${eventId}`,
        payloadHash
      });
      return res.json({
        ok: true,
        received: true,
        settled: settled.found,
        duplicate: settled.duplicateEvent,
        status: settled.transaction?.status || null
      });
    }

    if (eventType === 'checkout.session.expired' || eventType === 'payment_intent.payment_failed') {
      const failed = markPlatformTransactionFailed({
        txId,
        invoiceNumber,
        sessionId,
        provider: 'stripe',
        webhookEventId: `stripe:${eventId}`,
        payloadHash,
        status: 'FAILED'
      });
      return res.json({ ok: true, received: true, settled: false, status: failed.status || 'FAILED' });
    }

    return res.json({ ok: true, received: true, ignoredEventType: eventType });
  });

  // JazzCash IPN / Return Callback (HMAC-SHA256 pp_SecureHash Verification)
  router.post('/webhooks/jazzcash', (req, res) => {
    const integritySalt = getSafeEnv('JAZZCASH_INTEGRITY_SALT');
    if (!integritySalt) {
      return res.status(503).json({
        ok: false,
        code: 'WEBHOOK_NOT_CONFIGURED',
        message: 'JAZZCASH_INTEGRITY_SALT is not configured on this server.'
      });
    }

    const body = req.body || {};
    const providedHash = String(body.pp_SecureHash || '').trim();
    const expectedHash = computeJazzCashSecureHash(body, integritySalt);
    if (!providedHash || !timingSafeHexEqual(providedHash, expectedHash)) {
      return res.status(401).json({
        ok: false,
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'JazzCash pp_SecureHash verification failed.'
      });
    }

    const txnRefNo = String(body.pp_TxnRefNo || '').trim();
    const invoiceNumber = String(body.pp_BillReference || '').trim();
    const txId = String(body.ppmpf_1 || '').trim();
    const responseCode = String(body.pp_ResponseCode || '').trim();
    const retrievalRef = String(body.pp_RetreivalReferenceNo || txnRefNo || '').trim();
    const eventId = `jazzcash:${txnRefNo || invoiceNumber}:${responseCode}`;
    const payloadHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');

    const isSuccess = responseCode === '000';
    let settledResult = null;
    if (isSuccess) {
      settledResult = settlePlatformTransaction({
        txId,
        invoiceNumber,
        sessionId: txnRefNo,
        paymentIntent: retrievalRef,
        provider: 'jazzcash',
        webhookEventId: eventId,
        payloadHash
      });
    } else {
      markPlatformTransactionFailed({
        txId,
        invoiceNumber,
        sessionId: txnRefNo,
        provider: 'jazzcash',
        webhookEventId: eventId,
        payloadHash,
        status: 'FAILED'
      });
    }

    const prefersHtml = String(req.headers.accept || '').includes('text/html') && !String(req.headers['content-type'] || '').includes('application/json');
    if (prefersHtml) {
      const appBaseUrl = resolvePublicAppBaseUrl(req);
      const qs = new URLSearchParams({
        checkout_status: isSuccess ? 'success' : 'failed',
        gateway: 'jazzcash',
        invoice: invoiceNumber || settledResult?.transaction?.invoiceNumber || ''
      });
      return res.redirect(302, `${appBaseUrl}/?${qs.toString()}#store`);
    }

    return res.json({
      ok: true,
      received: true,
      settled: Boolean(isSuccess && settledResult?.found),
      duplicate: Boolean(settledResult?.duplicateEvent),
      status: isSuccess ? (settledResult?.transaction?.status || 'PAID') : 'FAILED'
    });
  });

  // EasyPaisa IPN / Postback Callback (HMAC-SHA256 Verification)
  router.post('/webhooks/easypaisa', (req, res) => {
    const hashKey = getSafeEnv('EASYPAISA_HASH_KEY');
    if (!hashKey) {
      return res.status(503).json({
        ok: false,
        code: 'WEBHOOK_NOT_CONFIGURED',
        message: 'EASYPAISA_HASH_KEY is not configured on this server.'
      });
    }

    const body = req.body || {};
    const providedHash = String(body.secureHash || body.merchantHashedReq || body.hash || '').trim();
    const expectedHash = computeEasyPaisaHash(body, hashKey);
    if (!providedHash || !timingSafeHexEqual(providedHash, expectedHash)) {
      return res.status(401).json({
        ok: false,
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'EasyPaisa signature verification failed.'
      });
    }

    const orderRefNum = String(body.orderRefNum || body.orderId || '').trim();
    const transactionId = String(body.transactionId || body.authToken || '').trim();
    const rawStatus = String(body.status || body.responseCode || '').trim().toUpperCase();
    const isSuccess = rawStatus === '0000' || rawStatus === 'PAID' || rawStatus === 'SUCCESS';
    const eventId = `easypaisa:${orderRefNum}:${rawStatus}`;
    const payloadHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');

    let settledResult = null;
    if (isSuccess) {
      settledResult = settlePlatformTransaction({
        invoiceNumber: orderRefNum,
        sessionId: orderRefNum,
        paymentIntent: transactionId,
        provider: 'easypaisa',
        webhookEventId: eventId,
        payloadHash
      });
    } else {
      markPlatformTransactionFailed({
        invoiceNumber: orderRefNum,
        sessionId: orderRefNum,
        provider: 'easypaisa',
        webhookEventId: eventId,
        payloadHash,
        status: 'FAILED'
      });
    }

    const prefersHtml = String(req.headers.accept || '').includes('text/html') && !String(req.headers['content-type'] || '').includes('application/json');
    if (prefersHtml) {
      const appBaseUrl = resolvePublicAppBaseUrl(req);
      const qs = new URLSearchParams({
        checkout_status: isSuccess ? 'success' : 'failed',
        gateway: 'easypaisa',
        invoice: orderRefNum
      });
      return res.redirect(302, `${appBaseUrl}/?${qs.toString()}#store`);
    }

    return res.json({
      ok: true,
      received: true,
      settled: Boolean(isSuccess && settledResult?.found),
      duplicate: Boolean(settledResult?.duplicateEvent),
      status: isSuccess ? (settledResult?.transaction?.status || 'PAID') : 'FAILED'
    });
  });

  return router;
}
