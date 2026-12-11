import crypto from 'crypto';
import express from 'express';
import { dispatchNotificationMessage } from './notifications.routes.js';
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
  school_college: 4500,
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

function resolveSuitePricing({ businessType, softwareTitle, billingCycle, planId = '', sqliteDb = null }) {
  const cycle = String(billingCycle || 'monthly').toLowerCase() === 'yearly' ? 'yearly' : 'monthly';
  const normalizedSlug = String(businessType || '').trim().toLowerCase();
  const normalizedTitle = String(softwareTitle || '').trim().toLowerCase();
  const normalizedPlan = String(planId || '').trim().toLowerCase();
  const slug =
    (normalizedSlug && SUITE_PRICING_PKR[normalizedSlug] ? normalizedSlug : '') ||
    TITLE_TO_SUITE_SLUG[normalizedTitle] ||
    'retail_store';

  let monthlyPkr = SUITE_PRICING_PKR[slug] || 12000;
  let totalPkr = cycle === 'yearly' ? Math.round(monthlyPkr * 12 * 0.8) : monthlyPkr;

  const schoolTierFallback = { starter: 4500, pro: 9500, enterprise: 16500 };
  if (normalizedPlan && ['starter', 'pro', 'enterprise'].includes(normalizedPlan)) {
    let matchedMatrix = null;
    if (sqliteDb) {
      try {
        matchedMatrix = sqliteDb
          .prepare('SELECT monthly_price, yearly_price FROM platform_business_plan_matrix WHERE business_type = ? AND plan_id = ?')
          .get(slug, normalizedPlan);
      } catch {}
    }
    if (matchedMatrix && Number(matchedMatrix.monthly_price || 0) > 0) {
      monthlyPkr = Number(matchedMatrix.monthly_price);
      totalPkr = cycle === 'yearly'
        ? (Number(matchedMatrix.yearly_price || 0) > 0 ? Number(matchedMatrix.yearly_price) : Math.round(monthlyPkr * 12 * 0.8))
        : monthlyPkr;
    } else if (slug === 'school_college' && schoolTierFallback[normalizedPlan]) {
      monthlyPkr = schoolTierFallback[normalizedPlan];
      totalPkr = cycle === 'yearly' ? Math.round(monthlyPkr * 12 * 0.8) : monthlyPkr;
    }
  }

  return {
    slug,
    planId: normalizedPlan || 'starter',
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
      CREATE TABLE IF NOT EXISTS platform_invoices (
        id TEXT PRIMARY KEY,
        invoice_no TEXT UNIQUE NOT NULL,
        tenant_id TEXT,
        transaction_id TEXT,
        client_name TEXT NOT NULL,
        customer_email TEXT,
        amount TEXT NOT NULL,
        currency TEXT DEFAULT 'PKR',
        subtotal REAL DEFAULT 0,
        discount_amount REAL DEFAULT 0,
        coupon_code TEXT,
        tax_name TEXT,
        tax_rate REAL DEFAULT 0,
        tax_amount REAL DEFAULT 0,
        total_numeric REAL DEFAULT 0,
        status TEXT DEFAULT 'PENDING',
        plan_name TEXT,
        billing_cycle TEXT DEFAULT 'monthly',
        payment_method TEXT,
        issued_date TEXT,
        due_date TEXT,
        paid_at TEXT,
        line_items_json TEXT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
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
        rejection_reason TEXT,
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
      CREATE TABLE IF NOT EXISTS platform_wallets (
        tenant_id TEXT PRIMARY KEY,
        balance REAL NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'PKR',
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS platform_wallet_transactions (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        txn_type TEXT NOT NULL,
        amount REAL NOT NULL,
        balance_after REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'PKR',
        reference TEXT,
        created_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS platform_coupons (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        type TEXT NOT NULL DEFAULT 'percentage',
        value REAL NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'PKR',
        max_uses INTEGER DEFAULT 0,
        current_uses INTEGER DEFAULT 0,
        min_amount REAL DEFAULT 0,
        applicable_plans TEXT,
        valid_from TEXT,
        valid_until TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS platform_coupon_redemptions (
        id TEXT PRIMARY KEY,
        coupon_id TEXT NOT NULL,
        coupon_code TEXT NOT NULL,
        tenant_id TEXT,
        invoice_number TEXT,
        discount_amount REAL NOT NULL DEFAULT 0,
        redeemed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(coupon_code, tenant_id, invoice_number)
      );
      CREATE TABLE IF NOT EXISTS platform_tax_rules (
        id TEXT PRIMARY KEY,
        country TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'All',
        tax_name TEXT NOT NULL,
        tax_rate REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(country, state, tax_name)
      );
    `);

    const txCols = new Set(sqliteDb.prepare('PRAGMA table_info(platform_transactions)').all().map((c) => c.name));
    const txAdditions = [
      ['tenant_id', 'TEXT'],
      ['business_type', 'TEXT'],
      ['currency', "TEXT DEFAULT 'PKR'"],
      ['amount_numeric', 'REAL DEFAULT 0'],
      ['rejection_reason', 'TEXT'],
      ['gateway_session_id', 'TEXT'],
      ['gateway_payment_intent', 'TEXT'],
      ['paid_at', 'TEXT'],
      ['metadata_json', 'TEXT'],
      ['updated_at', 'DATETIME DEFAULT CURRENT_TIMESTAMP']
    ];
    for (const [col, def] of txAdditions) {
      if (!txCols.has(col)) {
        sqliteDb.exec(`ALTER TABLE platform_transactions ADD COLUMN ${col} ${def}`);
      }
    }

    const invCols = new Set(sqliteDb.prepare('PRAGMA table_info(platform_invoices)').all().map((c) => c.name));
    const invAdditions = [
      ['tenant_id', 'TEXT'],
      ['transaction_id', 'TEXT'],
      ['customer_email', 'TEXT'],
      ['subtotal', 'REAL DEFAULT 0'],
      ['discount_amount', 'REAL DEFAULT 0'],
      ['coupon_code', 'TEXT'],
      ['tax_name', 'TEXT'],
      ['tax_rate', 'REAL DEFAULT 0'],
      ['tax_amount', 'REAL DEFAULT 0'],
      ['total_numeric', 'REAL DEFAULT 0'],
      ['billing_cycle', "TEXT DEFAULT 'monthly'"],
      ['payment_method', 'TEXT'],
      ['paid_at', 'TEXT'],
      ['line_items_json', 'TEXT'],
      ['notes', 'TEXT'],
      ['updated_at', 'DATETIME DEFAULT CURRENT_TIMESTAMP']
    ];
    for (const [col, def] of invAdditions) {
      if (!invCols.has(col)) {
        sqliteDb.exec(`ALTER TABLE platform_invoices ADD COLUMN ${col} ${def}`);
      }
    }

    sqliteDb.exec(`
      CREATE INDEX IF NOT EXISTS idx_platform_tx_invoice ON platform_transactions(invoice_number);
      CREATE INDEX IF NOT EXISTS idx_platform_tx_session ON platform_transactions(gateway_session_id);
      CREATE INDEX IF NOT EXISTS idx_platform_tx_tenant ON platform_transactions(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_platform_inv_tenant ON platform_invoices(tenant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_platform_inv_status ON platform_invoices(status);
      CREATE INDEX IF NOT EXISTS idx_platform_wallet_tx_tenant ON platform_wallet_transactions(tenant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_platform_coupon_red_tenant ON platform_coupon_redemptions(coupon_code, tenant_id);
    `);

    const nowIso = new Date().toISOString();
    const couponCount = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM platform_coupons').get()?.cnt || 0;
    if (couponCount === 0) {
      sqliteDb.prepare(`
        INSERT OR IGNORE INTO platform_coupons (id, code, type, value, currency, max_uses, current_uses, min_amount, valid_from, valid_until, status, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'active', 'system', ?, ?)
      `).run('cpn-default-ent2026', 'ENTERPRISE2026', 'percentage', 20, 'PKR', 500, 0, '2026-01-01T00:00:00.000Z', '2026-12-31T23:59:59.000Z', nowIso, nowIso);
    }

    const taxCount = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM platform_tax_rules').get()?.cnt || 0;
    if (taxCount === 0) {
      const defaults = [
        ['tax-pk-all', 'Pakistan', 'All', 'Sales Tax / GST', 17.0],
        ['tax-us-all', 'US', 'All', 'Reverse Charge (B2B)', 0.0],
        ['tax-eu-all', 'EU', 'All', 'Standard VAT', 21.0],
        ['tax-uk-all', 'UK', 'All', 'Standard VAT', 20.0],
        ['tax-uae-all', 'UAE', 'All', 'UAE VAT', 5.0]
      ];
      const insTax = sqliteDb.prepare(`
        INSERT OR IGNORE INTO platform_tax_rules (id, country, state, tax_name, tax_rate, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
      `);
      for (const [id, country, state, taxName, rate] of defaults) {
        insTax.run(id, country, state, taxName, rate, nowIso, nowIso);
      }
    }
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

  const decryptTxRow = (r) => {
    let parsedMeta = {};
    try {
      parsedMeta = r.metadata_json ? JSON.parse(r.metadata_json) : {};
    } catch {
      parsedMeta = {};
    }
    return {
      id: r.id,
      invoiceNumber: r.invoice_number,
      tenantId: r.tenant_id || '',
      businessType: r.business_type || '',
      planId: String(parsedMeta?.planId || ''),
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
      rejectionReason: r.rejection_reason || '',
      gatewaySessionId: r.gateway_session_id || '',
      gatewayPaymentIntent: r.gateway_payment_intent || '',
      paidAt: r.paid_at || null,
      createdAt: r.created_at
    };
  };

  const formatMoneyDisplay = (amountNum, currency = 'PKR') => {
    const val = Number(amountNum || 0);
    const cur = String(currency || 'PKR').toUpperCase();
    const formatted = Math.round(val * 100) / 100;
    return `${cur === 'PKR' ? 'PKR' : cur} ${formatted.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  };

  const evaluateCouponForOrder = (codeRaw, { amount = 0, tenantId = '', planSlug = '' } = {}) => {
    const code = String(codeRaw || '').trim().toUpperCase();
    if (!code) {
      return { ok: false, status: 400, code: 'MISSING_COUPON_CODE', message: 'Coupon code is required.' };
    }
    if (!sqliteDb) {
      return { ok: false, status: 503, code: 'DB_UNAVAILABLE', message: 'Coupon store unavailable.' };
    }
    const row = sqliteDb.prepare('SELECT * FROM platform_coupons WHERE UPPER(code) = ? LIMIT 1').get(code);
    if (!row) {
      return { ok: false, status: 404, code: 'COUPON_NOT_FOUND', message: 'Coupon code not found.' };
    }
    if (String(row.status || '').toLowerCase() !== 'active') {
      return { ok: false, status: 400, code: 'COUPON_INACTIVE', message: 'This coupon is currently inactive.' };
    }
    if (Number(row.max_uses || 0) > 0 && Number(row.current_uses || 0) >= Number(row.max_uses)) {
      return { ok: false, status: 400, code: 'COUPON_LIMIT_REACHED', message: 'This coupon has reached its maximum usage limit.' };
    }
    const nowMs = Date.now();
    if (row.valid_from) {
      const fromMs = Date.parse(row.valid_from);
      if (Number.isFinite(fromMs) && nowMs < fromMs) {
        return { ok: false, status: 400, code: 'COUPON_NOT_STARTED', message: 'This coupon is not valid yet.' };
      }
    }
    if (row.valid_until) {
      const untilMs = Date.parse(row.valid_until);
      if (Number.isFinite(untilMs) && nowMs > untilMs) {
        return { ok: false, status: 400, code: 'COUPON_EXPIRED', message: 'This coupon has expired.' };
      }
    }
    const orderAmt = Number(amount || 0);
    if (Number(row.min_amount || 0) > 0 && orderAmt > 0 && orderAmt < Number(row.min_amount)) {
      return {
        ok: false,
        status: 400,
        code: 'COUPON_MIN_AMOUNT',
        message: `Minimum order of ${row.currency || 'PKR'} ${row.min_amount} required for this coupon.`
      };
    }
    if (row.applicable_plans && planSlug) {
      try {
        const plans = JSON.parse(row.applicable_plans);
        if (Array.isArray(plans) && plans.length > 0 && !plans.includes(planSlug)) {
          return { ok: false, status: 400, code: 'COUPON_PLAN_MISMATCH', message: 'Coupon does not apply to the selected software suite.' };
        }
      } catch {}
    }
    if (tenantId) {
      const prior = sqliteDb
        .prepare('SELECT id FROM platform_coupon_redemptions WHERE UPPER(coupon_code) = ? AND tenant_id = ? LIMIT 1')
        .get(code, String(tenantId));
      if (prior) {
        return { ok: false, status: 400, code: 'COUPON_ALREADY_USED', message: 'This coupon has already been redeemed by your workspace.' };
      }
    }

    let discountAmount = 0;
    if (String(row.type || 'percentage').toLowerCase() === 'percentage') {
      discountAmount = Math.round(orderAmt * (Number(row.value || 0) / 100));
    } else {
      discountAmount = Number(row.value || 0);
    }
    if (orderAmt > 0 && discountAmount > orderAmt) {
      discountAmount = orderAmt;
    }
    if (discountAmount < 0 || !Number.isFinite(discountAmount)) discountAmount = 0;
    const finalAmount = Math.max(0, Math.round((orderAmt - discountAmount) * 100) / 100);

    return {
      ok: true,
      coupon: {
        id: row.id,
        code: row.code,
        type: row.type,
        value: Number(row.value || 0),
        currency: row.currency || 'PKR',
        max_uses: Number(row.max_uses || 0),
        current_uses: Number(row.current_uses || 0),
        valid_until: row.valid_until || ''
      },
      discountAmount,
      finalAmount
    };
  };

  const resolveRegionalTaxRule = (countryRaw, stateRaw = 'All') => {
    const country = String(countryRaw || '').trim();
    const state = String(stateRaw || 'All').trim() || 'All';
    if (!sqliteDb || !country) {
      return { taxName: 'Tax', taxRate: 0, country: country || 'Global', state };
    }
    const exact = sqliteDb
      .prepare("SELECT country, state, tax_name, tax_rate FROM platform_tax_rules WHERE LOWER(country) = LOWER(?) AND LOWER(state) = LOWER(?) AND status = 'active' LIMIT 1")
      .get(country, state);
    if (exact) {
      return { taxName: exact.tax_name, taxRate: Number(exact.tax_rate || 0), country: exact.country, state: exact.state };
    }
    const fallback = sqliteDb
      .prepare("SELECT country, state, tax_name, tax_rate FROM platform_tax_rules WHERE LOWER(country) = LOWER(?) AND status = 'active' ORDER BY CASE WHEN LOWER(state) = 'all' THEN 0 ELSE 1 END LIMIT 1")
      .get(country);
    if (fallback) {
      return { taxName: fallback.tax_name, taxRate: Number(fallback.tax_rate || 0), country: fallback.country, state: fallback.state };
    }
    return { taxName: 'Tax (0%)', taxRate: 0, country, state };
  };

  const syncMissingTransactionInvoices = () => {
    if (!sqliteDb) return;
    try {
      const missing = sqliteDb.prepare(`
        SELECT t.* FROM platform_transactions t
        LEFT JOIN platform_invoices i ON i.invoice_no = t.invoice_number
        WHERE i.id IS NULL
        ORDER BY t.created_at DESC LIMIT 100
      `).all();
      if (!missing.length) return;
      const ins = sqliteDb.prepare(`
        INSERT OR IGNORE INTO platform_invoices
        (id, invoice_no, tenant_id, transaction_id, client_name, customer_email, amount, currency, subtotal, discount_amount, tax_name, tax_rate, tax_amount, total_numeric, status, plan_name, billing_cycle, payment_method, issued_date, due_date, paid_at, line_items_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'Tax', 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of missing) {
        const createdIso = r.created_at || new Date().toISOString();
        const dueDate = new Date(Date.parse(createdIso) + 14 * 86400000).toISOString().slice(0, 10);
        const amtNum = Number(r.amount_numeric || 0);
        const lineItems = JSON.stringify([
          { description: `${r.software_title} (${r.billing_cycle || 'monthly'})`, quantity: 1, unitPrice: amtNum, total: amtNum }
        ]);
        ins.run(
          `inv-${r.id}`,
          r.invoice_number,
          r.tenant_id || null,
          r.id,
          r.customer_name,
          r.customer_email || null,
          r.amount,
          r.currency || 'PKR',
          amtNum,
          amtNum,
          r.status || 'PENDING_PAYMENT',
          r.software_title,
          r.billing_cycle || 'monthly',
          r.payment_method || r.gateway_id,
          String(createdIso).slice(0, 10),
          dueDate,
          r.paid_at || null,
          lineItems,
          createdIso,
          r.updated_at || createdIso
        );
      }
    } catch {}
  };

  const mapInvoiceRow = (r) => {
    const clientName = vault.decryptField(rootTid, r.client_name);
    const customerEmail = vault.decryptField(rootTid, r.customer_email);
    const totalNum = Number(r.total_numeric || 0);
    const subtotal = Number(r.subtotal || totalNum);
    const discountAmount = Number(r.discount_amount || 0);
    const taxRate = Number(r.tax_rate || 0);
    const taxAmount = Number(r.tax_amount || 0);
    let lineItems = [];
    if (r.line_items_json) {
      try {
        const parsed = JSON.parse(r.line_items_json);
        if (Array.isArray(parsed)) lineItems = parsed;
      } catch {}
    }
    if (lineItems.length === 0) {
      lineItems = [
        {
          description: `${r.plan_name || 'Enterprise Cloud Subscription'} (${r.billing_cycle || 'monthly'})`,
          quantity: 1,
          unitPrice: subtotal,
          total: subtotal
        }
      ];
    }
    return {
      id: r.id,
      invoice_number: r.invoice_no,
      invoiceNo: r.invoice_no,
      tenant_id: r.tenant_id || 'Unassigned',
      tenantId: r.tenant_id || '',
      transaction_id: r.transaction_id || '',
      client: clientName,
      client_name: clientName,
      customer_email: customerEmail,
      plan: r.plan_name || 'Enterprise Suite',
      plan_name: r.plan_name || 'Enterprise Suite',
      billing_cycle: r.billing_cycle || 'monthly',
      currency: r.currency || 'PKR',
      subtotal,
      discount_amount: discountAmount,
      coupon_code: r.coupon_code || '',
      tax_name: r.tax_name || 'Tax',
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total: totalNum,
      total_numeric: totalNum,
      amount: r.amount || formatMoneyDisplay(totalNum, r.currency || 'PKR'),
      status: r.status || 'PENDING',
      payment_method: r.payment_method || 'Platform Billing',
      date: r.issued_date || String(r.created_at || '').slice(0, 10),
      dueDate: r.due_date || '',
      due_date: r.due_date || '',
      paid_at: r.paid_at || null,
      line_items: lineItems,
      notes: r.notes || '',
      created_at: r.created_at
    };
  };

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

      sqliteDb.exec('BEGIN IMMEDIATE');
      try {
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

          sqliteDb.prepare(`
            UPDATE platform_invoices
            SET status = 'PAID',
                paid_at = COALESCE(paid_at, ?),
                updated_at = ?
            WHERE invoice_no = ? OR transaction_id = ?
          `).run(nowIso, nowIso, txRecord.invoiceNumber, txRecord.id);
        }

        if (txRecord.tenantId) {
          const tenantKey = String(txRecord.tenantId);
          let resolvedPlanId = String(txRecord.planId || '').trim().toLowerCase();
          if (!resolvedPlanId) {
            try {
              const existingSub = sqliteDb
                .prepare('SELECT plan_id FROM platform_subscriptions WHERE tenant_id = ?')
                .get(tenantKey);
              const existingPlan = String(existingSub?.plan_id || '').trim().toLowerCase();
              if (['starter', 'pro', 'enterprise', 'custom'].includes(existingPlan)) {
                resolvedPlanId = existingPlan;
              }
            } catch {}
          }
          if (!['starter', 'pro', 'enterprise', 'custom'].includes(resolvedPlanId)) {
            resolvedPlanId = 'enterprise';
          }

          sqliteDb.prepare(`
            INSERT OR REPLACE INTO platform_subscriptions (tenant_id, plan_id, status, billing_cycle, amount, updated_at)
            VALUES (?, ?, 'active', ?, ?, ?)
          `).run(
            tenantKey,
            resolvedPlanId,
            txRecord.billingCycle || 'monthly',
            Number(txRecord.amountNumeric || 0),
            nowIso
          );

          try {
            sqliteDb.prepare(`
              UPDATE platform_subscriptions
              SET plan_base_amount = ?, module_addons_amount = COALESCE(module_addons_amount, 0)
              WHERE tenant_id = ?
            `).run(Number(txRecord.amountNumeric || 0), tenantKey);
          } catch {}

          // Provision included plan modules for the settled tier in platform_tenant_modules (preserving manual add-ons)
          let matchedPlanName = resolvedPlanId;
          try {
            const bizType = String(txRecord.businessType || 'school_college').trim().toLowerCase() || 'school_college';
            const matrixRow = sqliteDb
              .prepare('SELECT name, module_ids_json FROM platform_business_plan_matrix WHERE business_type = ? AND plan_id = ?')
              .get(bizType, resolvedPlanId);
            if (matrixRow?.name) {
              matchedPlanName = String(matrixRow.name);
            }
            const includedIds = matrixRow?.module_ids_json ? JSON.parse(matrixRow.module_ids_json) : [];
            if (Array.isArray(includedIds) && includedIds.length > 0) {
              sqliteDb.prepare(`
                UPDATE platform_tenant_modules
                SET enabled = 0, updated_at = ?
                WHERE tenant_id = ? AND source = 'plan'
              `).run(nowIso, tenantKey);

              const getModMeta = sqliteDb.prepare('SELECT price_monthly, price_yearly FROM platform_modules WHERE id = ?');
              const upsertTenantMod = sqliteDb.prepare(`
                INSERT INTO platform_tenant_modules (
                  id, tenant_id, module_id, enabled, source, monthly_price_snapshot, yearly_price_snapshot, price_override, updated_at
                ) VALUES (?, ?, ?, 1, 'plan', ?, ?, 0, ?)
                ON CONFLICT(id) DO UPDATE SET
                  enabled = 1,
                  source = CASE WHEN platform_tenant_modules.source = 'manual' THEN 'manual' ELSE 'plan' END,
                  updated_at = excluded.updated_at
              `);

              for (const rawMid of includedIds) {
                const mid = String(rawMid || '').trim();
                if (!mid) continue;
                const meta = getModMeta.get(mid);
                upsertTenantMod.run(
                  `${tenantKey}__${mid}`,
                  tenantKey,
                  mid,
                  Number(meta?.price_monthly || 0),
                  Number(meta?.price_yearly || 0),
                  nowIso
                );
              }
            }
          } catch {}

          sqliteDb.prepare(`
            UPDATE local_tenants
            SET status = 'ACTIVE',
                business_type = COALESCE(NULLIF(?, ''), business_type),
                updated_at = ?
            WHERE tenant_id = ? OR id = ?
          `).run(String(txRecord.businessType || ''), nowIso, tenantKey, tenantKey);

          try {
            sqliteDb.prepare(`
              UPDATE local_tenants
              SET plan_name = ?, billing_cycle = ?, amount = ?
              WHERE tenant_id = ? OR id = ?
            `).run(matchedPlanName, txRecord.billingCycle || 'monthly', Number(txRecord.amountNumeric || 0), tenantKey, tenantKey);
          } catch {}

          try {
            sqliteDb.prepare(`
              UPDATE auth_users
              SET status = 'active', updated_at = ?
              WHERE tenant_id = ? AND status IN ('pending', 'pending_verification', 'pending_payment')
            `).run(nowIso, tenantKey);
          } catch {}
        }
        sqliteDb.exec('COMMIT');
      } catch (txErr) {
        try { sqliteDb.exec('ROLLBACK'); } catch {}
        throw txErr;
      }
      const updated = findPlatformTransaction({ txId: txRecord.id });
      const memIdx = PAYMENT_TRANSACTIONS.findIndex((t) => t.id === txRecord.id);
      if (memIdx !== -1 && updated) {
        PAYMENT_TRANSACTIONS[memIdx] = updated;
      }
      const settledTx = updated || txRecord;
      if (txRecord.status !== 'PAID') {
        if (settledTx.customerEmail) {
          void dispatchNotificationMessage({
            sqliteDb,
            channel: 'EMAIL',
            target: 'CUSTOMER',
            tenantId: settledTx.tenantId || 'tenant-root-platform',
            recipient: settledTx.customerEmail,
            recipientName: settledTx.customerName,
            subject: `Official Receipt: ${settledTx.softwareTitle} [${settledTx.invoiceNumber}]`,
            message: `Dear ${settledTx.customerName}, your payment of ${settledTx.amount} (${settledTx.billingCycle}) is verified. Invoice ${settledTx.invoiceNumber} is now PAID.`,
            category: 'SOFTWARE_PURCHASE'
          }).catch(() => {});
        }
        if (settledTx.customerPhone) {
          void dispatchNotificationMessage({
            sqliteDb,
            channel: 'WHATSAPP',
            target: 'CUSTOMER',
            tenantId: settledTx.tenantId || 'tenant-root-platform',
            recipient: settledTx.customerPhone,
            recipientName: settledTx.customerName,
            subject: `License Activated: ${settledTx.softwareTitle}`,
            message: `Assalam-o-Alaikum ${settledTx.customerName}! Payment of ${settledTx.amount} verified for ${settledTx.softwareTitle}. Invoice ${settledTx.invoiceNumber} is ACTIVE.`,
            category: 'SOFTWARE_PURCHASE'
          }).catch(() => {});
        }
      }
      return { found: true, alreadyPaid: txRecord.status === 'PAID', duplicateEvent: false, transaction: settledTx };
    }

    txRecord.status = 'PAID';
    txRecord.paidAt = nowIso;
    return { found: true, alreadyPaid: false, duplicateEvent: false, transaction: txRecord };
  };

  const markPlatformTransactionFailed = ({ txId, invoiceNumber, sessionId, provider, webhookEventId, payloadHash, status = 'FAILED', reason = '' }) => {
    const nowIso = new Date().toISOString();
    const txRecord = findPlatformTransaction({ txId, invoiceNumber, sessionId });
    if (!txRecord) return { found: false };
    if (sqliteDb) {
      sqliteDb.exec('BEGIN IMMEDIATE');
      try {
        if (webhookEventId) {
          sqliteDb.prepare(`
            INSERT OR IGNORE INTO platform_webhook_events (event_id, provider, txn_id, status, payload_hash, processed_at)
            VALUES (?, ?, ?, ?, ?, ?)
          `).run(String(webhookEventId), String(provider || txRecord.gatewayId), txRecord.id, status, String(payloadHash || ''), nowIso);
        }
        if (txRecord.status !== 'PAID') {
          sqliteDb.prepare(`
            UPDATE platform_transactions SET status = ?, rejection_reason = COALESCE(NULLIF(?, ''), rejection_reason), updated_at = ? WHERE id = ?
          `).run(status, String(reason || ''), nowIso, txRecord.id);

          sqliteDb.prepare(`
            UPDATE platform_invoices SET status = ?, updated_at = ? WHERE invoice_no = ? OR transaction_id = ?
          `).run(status, nowIso, txRecord.invoiceNumber, txRecord.id);

          if (txRecord.tenantId) {
            sqliteDb.prepare(`
              UPDATE platform_subscriptions
              SET status = CASE WHEN status = 'active' THEN 'active' ELSE ? END, updated_at = ?
              WHERE tenant_id = ?
            `).run(status === 'REJECTED' ? 'rejected' : 'payment_failed', nowIso, String(txRecord.tenantId));
          }

          // Release coupon redemption if the transaction was rejected/failed before settlement.
          const redemptions = sqliteDb
            .prepare('SELECT id, coupon_id FROM platform_coupon_redemptions WHERE invoice_number = ?')
            .all(txRecord.invoiceNumber);
          for (const red of redemptions) {
            sqliteDb
              .prepare('UPDATE platform_coupons SET current_uses = CASE WHEN current_uses > 0 THEN current_uses - 1 ELSE 0 END, updated_at = ? WHERE id = ?')
              .run(nowIso, red.coupon_id);
            sqliteDb.prepare('DELETE FROM platform_coupon_redemptions WHERE id = ?').run(red.id);
          }
        }
        sqliteDb.exec('COMMIT');
      } catch (err) {
        try { sqliteDb.exec('ROLLBACK'); } catch {}
        throw err;
      }
      const updated = findPlatformTransaction({ txId: txRecord.id });
      const memIdx = PAYMENT_TRANSACTIONS.findIndex((t) => t.id === txRecord.id);
      if (memIdx !== -1 && updated) {
        PAYMENT_TRANSACTIONS[memIdx] = updated;
      }
      return { found: true, status: updated?.status || status, transaction: updated };
    }
    return { found: true, status: txRecord.status === 'PAID' ? 'PAID' : status };
  };

  router.get(['/invoices', '/billing/invoices'], requireAuthSession, (req, res) => {
    syncMissingTransactionInvoices();
    const isSuper = String(req.user?.role || '').toLowerCase() === 'super_admin';
    const userTid = String(req.user?.tid || '').trim();
    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query?.limit || '50'), 10) || 50));
    const offset = Math.max(0, Number.parseInt(String(req.query?.offset || '0'), 10) || 0);
    const requestedTenant = String(req.query?.tenant_id || req.query?.tenantId || '').trim();
    if (!isSuper && requestedTenant && requestedTenant !== userTid) {
      return res.status(403).json({ ok: false, code: 'TENANT_FORBIDDEN', message: 'Cannot access another tenant invoices.' });
    }
    const filterTid = isSuper ? requestedTenant : userTid;

    let rows = [];
    let totalCount = 0;
    let paidSum = 0;
    let pendingSum = 0;
    let overdueSum = 0;
    let mrrSum = 0;
    let activeSubscriptionsCount = 0;

    if (sqliteDb) {
      const whereClause = filterTid ? 'WHERE tenant_id = ?' : '';
      const params = filterTid ? [filterTid] : [];
      totalCount = sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM platform_invoices ${whereClause}`).get(...params)?.cnt || 0;
      rows = sqliteDb
        .prepare(`SELECT * FROM platform_invoices ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
        .all(...params, limit, offset);

      const allInvStats = sqliteDb
        .prepare(`SELECT status, total_numeric, billing_cycle, due_date FROM platform_invoices ${whereClause}`)
        .all(...params);
      const todayIso = new Date().toISOString().slice(0, 10);
      for (const st of allInvStats) {
        const amt = Number(st.total_numeric || 0);
        const statusUpper = String(st.status || '').toUpperCase();
        if (statusUpper === 'PAID') {
          paidSum += amt;
          mrrSum += String(st.billing_cycle || '').toLowerCase() === 'yearly' ? Math.round(amt / 12) : amt;
        } else if (statusUpper === 'PENDING' || statusUpper === 'PENDING_PAYMENT' || statusUpper === 'PENDING_APPROVAL') {
          pendingSum += amt;
          if (st.due_date && String(st.due_date) < todayIso) {
            overdueSum += amt;
          }
        }
      }

      if (isSuper) {
        activeSubscriptionsCount = sqliteDb.prepare("SELECT COUNT(*) AS cnt FROM platform_subscriptions WHERE status = 'active'").get()?.cnt || 0;
      } else if (filterTid) {
        activeSubscriptionsCount = sqliteDb.prepare("SELECT COUNT(*) AS cnt FROM platform_subscriptions WHERE tenant_id = ? AND status = 'active'").get(filterTid)?.cnt || 0;
      }
    }

    const invoices = rows.map(mapInvoiceRow);
    res.json({
      ok: true,
      invoices,
      total: totalCount,
      totalPaid: formatMoneyDisplay(paidSum, 'PKR'),
      totalPending: formatMoneyDisplay(pendingSum, 'PKR'),
      summary: {
        collectedRevenueNumeric: paidSum,
        collectedRevenueDisplay: formatMoneyDisplay(paidSum, 'PKR'),
        pendingNumeric: pendingSum,
        pendingDisplay: formatMoneyDisplay(pendingSum, 'PKR'),
        overdueNumeric: overdueSum,
        overdueDisplay: formatMoneyDisplay(overdueSum, 'PKR'),
        monthlyRecurringNumeric: mrrSum,
        monthlyRecurringDisplay: formatMoneyDisplay(mrrSum, 'PKR'),
        activeSubscriptionsCount
      }
    });
  });

  router.post('/invoices/generate', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) {
      return res.status(503).json({ ok: false, code: 'DB_UNAVAILABLE', message: 'SQLite database unavailable.' });
    }
    const body = req.body || {};
    const tenantId = String(body.tenantId || body.tenant_id || '').trim();
    const clientName = String(body.clientName || body.client_name || '').trim();
    const customerEmail = String(body.customerEmail || body.customer_email || '').trim();
    const businessType = String(body.businessType || body.business_type || '').trim();
    const planName = String(body.planName || body.plan_name || body.softwareTitle || 'Enterprise Software Suite').trim();
    const billingCycle = String(body.billingCycle || body.billing_cycle || 'monthly').toLowerCase() === 'yearly' ? 'yearly' : 'monthly';
    const currency = String(body.currency || 'PKR').trim().toUpperCase() || 'PKR';
    const country = String(body.country || '').trim();
    const state = String(body.state || 'All').trim() || 'All';
    const couponCode = String(body.couponCode || body.coupon_code || '').trim().toUpperCase();
    const notes = String(body.notes || '').trim();

    if (!clientName && !tenantId) {
      return res.status(400).json({ ok: false, code: 'MISSING_CLIENT', message: 'tenantId or clientName is required.' });
    }

    let resolvedClientName = clientName;
    let resolvedEmail = customerEmail;
    let resolvedCountry = country;
    if (tenantId && (!resolvedClientName || !resolvedEmail)) {
      const tRow = sqliteDb.prepare('SELECT company_name, full_name, email, country FROM local_tenants WHERE tenant_id = ? OR id = ? LIMIT 1').get(tenantId, tenantId);
      if (tRow) {
        if (!resolvedClientName) resolvedClientName = tRow.company_name || tRow.full_name || tenantId;
        if (!resolvedEmail) resolvedEmail = tRow.email || '';
        if (!resolvedCountry) resolvedCountry = tRow.country || '';
      }
    }
    if (!resolvedClientName) resolvedClientName = tenantId;

    let lineItems = [];
    let subtotal = 0;
    if (Array.isArray(body.lineItems) && body.lineItems.length > 0) {
      for (const item of body.lineItems) {
        const qty = Math.max(1, Number(item.quantity || 1));
        const unit = Number(item.unitPrice ?? item.amount ?? 0);
        if (!Number.isFinite(unit) || unit < 0) {
          return res.status(400).json({ ok: false, code: 'INVALID_LINE_ITEM', message: 'Invalid line item unit price.' });
        }
        const lineTotal = Math.round(qty * unit * 100) / 100;
        subtotal += lineTotal;
        lineItems.push({
          description: String(item.description || planName).trim(),
          quantity: qty,
          unitPrice: unit,
          total: lineTotal
        });
      }
    } else if (body.amount !== undefined && Number(body.amount) > 0) {
      subtotal = Number(body.amount);
      lineItems = [{ description: `${planName} (${billingCycle})`, quantity: 1, unitPrice: subtotal, total: subtotal }];
    } else {
      const pricing = resolveSuitePricing({ businessType, softwareTitle: planName, billingCycle });
      subtotal = pricing.amountNumeric;
      lineItems = [{ description: `${planName} (${pricing.billingCycle})`, quantity: 1, unitPrice: subtotal, total: subtotal }];
    }

    if (subtotal <= 0 || !Number.isFinite(subtotal)) {
      return res.status(400).json({ ok: false, code: 'INVALID_AMOUNT', message: 'Invoice amount must be greater than zero.' });
    }

    let discountAmount = 0;
    let appliedCoupon = null;
    if (couponCode) {
      const evalRes = evaluateCouponForOrder(couponCode, { amount: subtotal, tenantId, planSlug: businessType });
      if (!evalRes.ok) {
        return res.status(evalRes.status).json({ ok: false, code: evalRes.code, message: evalRes.message });
      }
      discountAmount = evalRes.discountAmount;
      appliedCoupon = evalRes.coupon;
    }

    const taxableBase = Math.max(0, subtotal - discountAmount);
    const taxInfo = resolvedCountry ? resolveRegionalTaxRule(resolvedCountry, state) : { taxName: 'Tax', taxRate: 0 };
    const taxAmount = Math.round(taxableBase * (Number(taxInfo.taxRate || 0) / 100) * 100) / 100;
    const totalNumeric = Math.round((taxableBase + taxAmount) * 100) / 100;
    const displayAmount = formatMoneyDisplay(totalNumeric, currency);

    const now = new Date();
    const nowIso = now.toISOString();
    const issuedDate = nowIso.slice(0, 10);
    const dueDate = String(body.dueDate || new Date(now.getTime() + 14 * 86400000).toISOString().slice(0, 10));
    const invoiceId = `inv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invoiceNo = `INV-${now.getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      sqliteDb.prepare(`
        INSERT INTO platform_invoices
        (id, invoice_no, tenant_id, client_name, customer_email, amount, currency, subtotal, discount_amount, coupon_code, tax_name, tax_rate, tax_amount, total_numeric, status, plan_name, billing_cycle, payment_method, issued_date, due_date, line_items_json, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        invoiceId,
        invoiceNo,
        tenantId || null,
        vault.encryptField(rootTid, resolvedClientName),
        resolvedEmail ? vault.encryptField(rootTid, resolvedEmail) : null,
        displayAmount,
        currency,
        subtotal,
        discountAmount,
        appliedCoupon ? appliedCoupon.code : null,
        taxInfo.taxName,
        Number(taxInfo.taxRate || 0),
        taxAmount,
        totalNumeric,
        planName,
        billingCycle,
        'Invoice / Bank Wire',
        issuedDate,
        dueDate,
        JSON.stringify(lineItems),
        notes,
        nowIso,
        nowIso
      );

      if (appliedCoupon) {
        sqliteDb.prepare(`
          INSERT INTO platform_coupon_redemptions (id, coupon_id, coupon_code, tenant_id, invoice_number, discount_amount, redeemed_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(`red-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, appliedCoupon.id, appliedCoupon.code, tenantId || 'direct', invoiceNo, discountAmount, nowIso);
        sqliteDb.prepare('UPDATE platform_coupons SET current_uses = current_uses + 1, updated_at = ? WHERE id = ?').run(nowIso, appliedCoupon.id);
      }

      sqliteDb.exec('COMMIT');
    } catch (err) {
      try { sqliteDb.exec('ROLLBACK'); } catch {}
      return res.status(500).json({ ok: false, code: 'INVOICE_CREATE_FAILED', message: 'Failed to generate invoice.' });
    }

    const row = sqliteDb.prepare('SELECT * FROM platform_invoices WHERE id = ?').get(invoiceId);
    return res.status(201).json({ ok: true, invoice: mapInvoiceRow(row), message: `Invoice ${invoiceNo} generated.` });
  });

  router.get('/invoices/detail', requireAuthSession, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const ref = String(req.query?.invoice_id || req.query?.invoice_no || req.query?.id || '').trim();
    if (!ref) {
      return res.status(400).json({ ok: false, code: 'MISSING_INVOICE_ID', message: 'invoice_id is required.' });
    }
    syncMissingTransactionInvoices();
    const row = sqliteDb.prepare('SELECT * FROM platform_invoices WHERE id = ? OR invoice_no = ? LIMIT 1').get(ref, ref);
    if (!row) {
      return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'Invoice not found.' });
    }
    const isSuper = String(req.user?.role || '').toLowerCase() === 'super_admin';
    if (!isSuper && String(row.tenant_id || '') !== String(req.user?.tid || '')) {
      return res.status(403).json({ ok: false, code: 'TENANT_FORBIDDEN', message: 'Access denied to another tenant invoice.' });
    }
    res.json({ ok: true, invoice: mapInvoiceRow(row) });
  });

  router.post('/invoices/cancel', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const ref = String(req.body?.invoiceId || req.body?.invoice_id || req.body?.invoice_no || '').trim();
    if (!ref) {
      return res.status(400).json({ ok: false, code: 'MISSING_INVOICE_ID', message: 'invoice_id is required.' });
    }
    const row = sqliteDb.prepare('SELECT * FROM platform_invoices WHERE id = ? OR invoice_no = ? LIMIT 1').get(ref, ref);
    if (!row) {
      return res.status(404).json({ ok: false, code: 'INVOICE_NOT_FOUND', message: 'Invoice not found.' });
    }
    if (String(row.status || '').toUpperCase() === 'PAID') {
      return res.status(400).json({ ok: false, code: 'INVALID_STATUS', message: 'Cannot cancel an already paid invoice.' });
    }
    const nowIso = new Date().toISOString();
    sqliteDb.prepare("UPDATE platform_invoices SET status = 'CANCELLED', updated_at = ? WHERE id = ?").run(nowIso, row.id);
    const updated = sqliteDb.prepare('SELECT * FROM platform_invoices WHERE id = ?').get(row.id);
    res.json({ ok: true, invoice: mapInvoiceRow(updated), message: `Invoice ${row.invoice_no} cancelled.` });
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
    if (existing.status === 'FAILED' || existing.status === 'REJECTED') {
      return res.status(400).json({ ok: false, code: 'INVALID_STATUS', message: 'Cannot approve a failed or rejected transaction.' });
    }
    if (existing.status === 'PAID') {
      return res.json({ ok: true, alreadyPaid: true, message: 'Transaction already verified and approved', transaction: existing });
    }
    const result = settlePlatformTransaction({
      txId: existing.id,
      provider: existing.gatewayId || 'bank_transfer',
      paymentIntent: existing.slipReference || `MANUAL_ADMIN_${Date.now()}`
    });
    res.json({ ok: true, message: 'Transaction verified and approved', transaction: result.transaction });
  });

  router.post('/payment/reject', requireSuperAdmin, (req, res) => {
    const txId = String(req.body?.transactionId || req.body?.transaction_id || req.body?.id || '').trim();
    const invoiceNumber = String(req.body?.invoiceNumber || '').trim();
    const reason = String(req.body?.reason || 'Bank slip / payment reference could not be verified.').trim().slice(0, 300);
    if (!txId && !invoiceNumber) {
      return res.status(400).json({ ok: false, code: 'MISSING_TRANSACTION_ID', message: 'transactionId is required.' });
    }
    const existing = findPlatformTransaction({ txId, invoiceNumber });
    if (!existing) {
      return res.status(404).json({ ok: false, code: 'TRANSACTION_NOT_FOUND', message: 'Transaction not found.' });
    }
    if (existing.status === 'PAID') {
      return res.status(400).json({ ok: false, code: 'INVALID_STATUS', message: 'Cannot reject a transaction that is already PAID.' });
    }
    if (existing.status === 'REJECTED' || existing.status === 'FAILED') {
      return res.status(400).json({ ok: false, code: 'INVALID_STATUS', message: 'Transaction is already rejected or failed.' });
    }
    const result = markPlatformTransactionFailed({
      txId: existing.id,
      provider: existing.gatewayId || 'bank_transfer',
      status: 'REJECTED',
      reason
    });
    res.json({
      ok: true,
      message: 'Payment rejected and invoice marked REJECTED.',
      status: result.status,
      transaction: result.transaction || existing
    });
  });

  router.get('/wallet/balance', requireAuthSession, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const isSuper = String(req.user?.role || '').toLowerCase() === 'super_admin';
    const userTid = String(req.user?.tid || '').trim() || rootTid;
    const requestedTid = String(req.query?.tenant_id || req.query?.tenantId || '').trim();
    if (!isSuper && requestedTid && requestedTid !== userTid) {
      return res.status(403).json({ ok: false, code: 'TENANT_FORBIDDEN', message: 'Cannot view another tenant wallet.' });
    }
    const targetTid = isSuper ? (requestedTid || rootTid) : userTid;
    const walletRow = sqliteDb.prepare('SELECT tenant_id, balance, currency, updated_at FROM platform_wallets WHERE tenant_id = ?').get(targetTid);
    const balanceNumeric = Number(walletRow?.balance || 0);
    const currency = String(walletRow?.currency || 'PKR');
    const history = sqliteDb
      .prepare('SELECT id, tenant_id, txn_type, amount, balance_after, currency, reference, created_by, created_at FROM platform_wallet_transactions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(targetTid);

    res.json({
      ok: true,
      tenantId: targetTid,
      balanceNumeric,
      balance: formatMoneyDisplay(balanceNumeric, currency),
      currency,
      updatedAt: walletRow?.updated_at || null,
      transactions: history,
      ledger: history
    });
  });

  router.get('/wallet/history', requireAuthSession, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const isSuper = String(req.user?.role || '').toLowerCase() === 'super_admin';
    const userTid = String(req.user?.tid || '').trim() || rootTid;
    const requestedTid = String(req.query?.tenant_id || req.query?.tenantId || '').trim();
    if (!isSuper && requestedTid && requestedTid !== userTid) {
      return res.status(403).json({ ok: false, code: 'TENANT_FORBIDDEN', message: 'Cannot view another tenant wallet history.' });
    }
    const targetTid = isSuper ? (requestedTid || rootTid) : userTid;
    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query?.limit || '50'), 10) || 50));
    const offset = Math.max(0, Number.parseInt(String(req.query?.offset || '0'), 10) || 0);
    const rows = sqliteDb
      .prepare('SELECT id, tenant_id, txn_type, amount, balance_after, currency, reference, created_by, created_at FROM platform_wallet_transactions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?')
      .all(targetTid, limit, offset);
    res.json({ ok: true, tenantId: targetTid, transactions: rows, data: rows });
  });

  router.post('/wallet/deposit', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const body = req.body || {};
    const tenantId = String(body.tenantId || body.tenant_id || rootTid).trim() || rootTid;
    const amount = Number(body.amount);
    const currency = String(body.currency || 'PKR').trim().toUpperCase() || 'PKR';
    const reference = String(body.reference || body.method || 'Manual SuperAdmin Wallet Credit').trim().slice(0, 200);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ ok: false, code: 'INVALID_AMOUNT', message: 'Deposit amount must be greater than zero.' });
    }

    const nowIso = new Date().toISOString();
    const ledgerId = `wtx-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    let newBalance = 0;

    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      sqliteDb.prepare(`
        INSERT INTO platform_wallets (tenant_id, balance, currency, updated_at)
        VALUES (?, 0, ?, ?)
        ON CONFLICT(tenant_id) DO NOTHING
      `).run(tenantId, currency, nowIso);

      const cur = sqliteDb.prepare('SELECT balance, currency FROM platform_wallets WHERE tenant_id = ?').get(tenantId);
      newBalance = Math.round((Number(cur?.balance || 0) + amount) * 100) / 100;
      const effectiveCurrency = cur?.currency || currency;

      sqliteDb.prepare('UPDATE platform_wallets SET balance = ?, updated_at = ? WHERE tenant_id = ?').run(newBalance, nowIso, tenantId);
      sqliteDb.prepare(`
        INSERT INTO platform_wallet_transactions (id, tenant_id, txn_type, amount, balance_after, currency, reference, created_by, created_at)
        VALUES (?, ?, 'CREDIT', ?, ?, ?, ?, ?, ?)
      `).run(ledgerId, tenantId, amount, newBalance, effectiveCurrency, reference, req.user?.email || req.user?.uid || 'super_admin', nowIso);

      sqliteDb.exec('COMMIT');
    } catch {
      try { sqliteDb.exec('ROLLBACK'); } catch {}
      return res.status(500).json({ ok: false, code: 'WALLET_DEPOSIT_FAILED', message: 'Failed to credit wallet.' });
    }

    res.json({
      ok: true,
      tenantId,
      balanceNumeric: newBalance,
      balance: formatMoneyDisplay(newBalance, currency),
      currency,
      message: `Deposited ${formatMoneyDisplay(amount, currency)} to ${tenantId}`
    });
  });

  router.post('/wallet/deduct', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const body = req.body || {};
    const tenantId = String(body.tenantId || body.tenant_id || rootTid).trim() || rootTid;
    const amount = Number(body.amount);
    const reference = String(body.reference || 'Manual SuperAdmin Wallet Debit').trim().slice(0, 200);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ ok: false, code: 'INVALID_AMOUNT', message: 'Deduct amount must be greater than zero.' });
    }

    const nowIso = new Date().toISOString();
    const ledgerId = `wtx-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    let newBalance = 0;
    let effectiveCurrency = 'PKR';

    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      const cur = sqliteDb.prepare('SELECT balance, currency FROM platform_wallets WHERE tenant_id = ?').get(tenantId);
      const currentBalance = Number(cur?.balance || 0);
      effectiveCurrency = String(cur?.currency || 'PKR');
      if (currentBalance < amount) {
        sqliteDb.exec('ROLLBACK');
        return res.status(400).json({
          ok: false,
          code: 'INSUFFICIENT_BALANCE',
          message: `Insufficient wallet balance (${formatMoneyDisplay(currentBalance, effectiveCurrency)}).`
        });
      }
      newBalance = Math.round((currentBalance - amount) * 100) / 100;
      sqliteDb.prepare('UPDATE platform_wallets SET balance = ?, updated_at = ? WHERE tenant_id = ?').run(newBalance, nowIso, tenantId);
      sqliteDb.prepare(`
        INSERT INTO platform_wallet_transactions (id, tenant_id, txn_type, amount, balance_after, currency, reference, created_by, created_at)
        VALUES (?, ?, 'DEBIT', ?, ?, ?, ?, ?, ?)
      `).run(ledgerId, tenantId, amount, newBalance, effectiveCurrency, reference, req.user?.email || req.user?.uid || 'super_admin', nowIso);

      sqliteDb.exec('COMMIT');
    } catch {
      try { sqliteDb.exec('ROLLBACK'); } catch {}
      return res.status(500).json({ ok: false, code: 'WALLET_DEDUCT_FAILED', message: 'Failed to debit wallet.' });
    }

    res.json({
      ok: true,
      tenantId,
      balanceNumeric: newBalance,
      balance: formatMoneyDisplay(newBalance, effectiveCurrency),
      currency: effectiveCurrency,
      message: `Deducted ${formatMoneyDisplay(amount, effectiveCurrency)} from ${tenantId}`
    });
  });

  router.get('/coupons', requireAuthSession, (req, res) => {
    if (!sqliteDb) return res.json({ ok: true, coupons: [] });
    const isSuper = String(req.user?.role || '').toLowerCase() === 'super_admin';
    const rows = isSuper
      ? sqliteDb.prepare('SELECT * FROM platform_coupons ORDER BY created_at DESC LIMIT 100').all()
      : sqliteDb.prepare("SELECT id, code, type, value, currency, min_amount, valid_until, status FROM platform_coupons WHERE status = 'active' ORDER BY created_at DESC LIMIT 100").all();
    res.json({
      ok: true,
      coupons: rows.map((c) => ({
        id: c.id,
        code: c.code,
        type: c.type,
        value: Number(c.value || 0),
        discount: c.type === 'percentage' ? `${c.value}%` : `${c.currency} ${c.value}`,
        currency: c.currency || 'PKR',
        max_uses: Number(c.max_uses || 0),
        current_uses: Number(c.current_uses || 0),
        min_amount: Number(c.min_amount || 0),
        valid_from: c.valid_from || '',
        valid_until: c.valid_until || '',
        validTill: c.valid_until ? String(c.valid_until).slice(0, 10) : '',
        status: c.status
      }))
    });
  });

  router.post('/coupons', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const body = req.body || {};
    const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const type = String(body.type || 'percentage').toLowerCase() === 'fixed' ? 'fixed' : 'percentage';
    const value = Number(body.value);
    const currency = String(body.currency || 'PKR').trim().toUpperCase() || 'PKR';
    const maxUses = Math.max(0, Number.parseInt(String(body.maxUses ?? body.max_uses ?? 0), 10) || 0);
    const minAmount = Math.max(0, Number(body.minAmount ?? body.min_amount ?? 0) || 0);
    const validFrom = body.validFrom || body.valid_from || new Date().toISOString();
    const validUntil = body.validUntil || body.valid_until || '';

    if (!code || code.length < 3) {
      return res.status(400).json({ ok: false, code: 'INVALID_COUPON_CODE', message: 'Coupon code must be at least 3 alphanumeric characters.' });
    }
    if (!Number.isFinite(value) || value <= 0) {
      return res.status(400).json({ ok: false, code: 'INVALID_COUPON_VALUE', message: 'Coupon value must be greater than zero.' });
    }
    if (type === 'percentage' && value > 100) {
      return res.status(400).json({ ok: false, code: 'INVALID_COUPON_VALUE', message: 'Percentage coupon cannot exceed 100%.' });
    }

    const exists = sqliteDb.prepare('SELECT id FROM platform_coupons WHERE UPPER(code) = ?').get(code);
    if (exists) {
      return res.status(409).json({ ok: false, code: 'COUPON_EXISTS', message: `Coupon ${code} already exists.` });
    }

    const id = `cpn-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const nowIso = new Date().toISOString();
    const plansJson = Array.isArray(body.applicablePlans || body.applicable_plans)
      ? JSON.stringify(body.applicablePlans || body.applicable_plans)
      : '';

    sqliteDb.prepare(`
      INSERT INTO platform_coupons (id, code, type, value, currency, max_uses, current_uses, min_amount, applicable_plans, valid_from, valid_until, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'active', ?, ?, ?)
    `).run(id, code, type, value, currency, maxUses, minAmount, plansJson, validFrom, validUntil, req.user?.email || req.user?.uid || 'super_admin', nowIso, nowIso);

    const created = sqliteDb.prepare('SELECT * FROM platform_coupons WHERE id = ?').get(id);
    res.status(201).json({ ok: true, coupon: created, message: `Coupon ${code} created.` });
  });

  router.post('/coupons/validate', requireAuthSession, (req, res) => {
    const body = req.body || {};
    const code = String(body.code || '').trim();
    const planSlug = String(body.businessType || body.planId || body.plan_id || '').trim();
    const amount = Number(body.amount || 0);
    const isSuper = String(req.user?.role || '').toLowerCase() === 'super_admin';
    const requestedTid = String(body.tenantId || body.tenant_id || '').trim();
    const effectiveTid = isSuper ? requestedTid : String(req.user?.tid || '');

    const result = evaluateCouponForOrder(code, { amount, tenantId: effectiveTid, planSlug });
    if (!result.ok) {
      return res.status(result.status).json({ ok: false, valid: false, code: result.code, message: result.message });
    }
    res.json({
      ok: true,
      valid: true,
      coupon: result.coupon,
      discount: result.discountAmount,
      discountAmount: result.discountAmount,
      finalAmount: result.finalAmount
    });
  });

  router.post(['/coupons/toggle', '/coupons/disable'], requireSuperAdmin, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const id = String(req.body?.id || '').trim();
    const code = String(req.body?.code || '').trim().toUpperCase();
    if (!id && !code) {
      return res.status(400).json({ ok: false, code: 'MISSING_COUPON', message: 'Coupon id or code is required.' });
    }
    const existing = id
      ? sqliteDb.prepare('SELECT * FROM platform_coupons WHERE id = ?').get(id)
      : sqliteDb.prepare('SELECT * FROM platform_coupons WHERE UPPER(code) = ?').get(code);
    if (!existing) {
      return res.status(404).json({ ok: false, code: 'COUPON_NOT_FOUND', message: 'Coupon not found.' });
    }
    const forceDisable = req.path.endsWith('/disable');
    const nextStatus = forceDisable ? 'disabled' : (existing.status === 'active' ? 'disabled' : 'active');
    const nowIso = new Date().toISOString();
    sqliteDb.prepare('UPDATE platform_coupons SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, nowIso, existing.id);
    const updated = sqliteDb.prepare('SELECT * FROM platform_coupons WHERE id = ?').get(existing.id);
    res.json({ ok: true, coupon: updated, message: `Coupon ${existing.code} is now ${nextStatus}.` });
  });

  router.get('/tax/rules', requireAuthSession, (req, res) => {
    if (!sqliteDb) return res.json({ ok: true, rules: [] });
    const rows = sqliteDb.prepare('SELECT id, country, state, tax_name, tax_rate, status, created_at, updated_at FROM platform_tax_rules ORDER BY country ASC, state ASC').all();
    res.json({ ok: true, rules: rows });
  });

  router.post('/tax/rules', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const body = req.body || {};
    const country = String(body.country || '').trim();
    const state = String(body.state || 'All').trim() || 'All';
    const taxName = String(body.taxName || body.tax_name || '').trim();
    const taxRate = Number(body.taxRate ?? body.tax_rate);
    const status = String(body.status || 'active').toLowerCase() === 'disabled' ? 'disabled' : 'active';

    if (!country || !taxName) {
      return res.status(400).json({ ok: false, code: 'MISSING_TAX_FIELDS', message: 'country and tax_name are required.' });
    }
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
      return res.status(400).json({ ok: false, code: 'INVALID_TAX_RATE', message: 'tax_rate must be between 0 and 100.' });
    }

    const id = String(body.id || '').trim() || `tax-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const nowIso = new Date().toISOString();
    sqliteDb.prepare(`
      INSERT INTO platform_tax_rules (id, country, state, tax_name, tax_rate, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(country, state, tax_name) DO UPDATE SET
        tax_rate = excluded.tax_rate,
        status = excluded.status,
        updated_at = excluded.updated_at
    `).run(id, country, state, taxName, taxRate, status, nowIso, nowIso);

    const saved = sqliteDb.prepare('SELECT * FROM platform_tax_rules WHERE country = ? AND state = ? AND tax_name = ?').get(country, state, taxName);
    res.status(201).json({ ok: true, rule: saved, message: `Tax rule ${taxName} (${country}) saved.` });
  });

  router.put('/tax/rules/:id/toggle', requireSuperAdmin, (req, res) => {
    if (!sqliteDb) return res.status(503).json({ ok: false, message: 'Database unavailable' });
    const existing = sqliteDb.prepare('SELECT * FROM platform_tax_rules WHERE id = ?').get(req.params.id);
    if (!existing) {
      return res.status(404).json({ ok: false, code: 'TAX_RULE_NOT_FOUND', message: 'Tax rule not found.' });
    }
    const nextStatus = existing.status === 'active' ? 'disabled' : 'active';
    const nowIso = new Date().toISOString();
    sqliteDb.prepare('UPDATE platform_tax_rules SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, nowIso, existing.id);
    const updated = sqliteDb.prepare('SELECT * FROM platform_tax_rules WHERE id = ?').get(existing.id);
    res.json({ ok: true, rule: updated, message: `${updated.tax_name} (${updated.country}) is now ${nextStatus}.` });
  });

  router.post('/tax/calculate', requireAuthSession, (req, res) => {
    const body = req.body || {};
    const amount = Number(body.amount || 0);
    if (!Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ ok: false, code: 'INVALID_AMOUNT', message: 'Valid non-negative amount required.' });
    }
    const taxInfo = resolveRegionalTaxRule(body.country, body.state);
    const taxAmount = Math.round(amount * (Number(taxInfo.taxRate || 0) / 100) * 100) / 100;
    const total = Math.round((amount + taxAmount) * 100) / 100;
    res.json({
      ok: true,
      country: taxInfo.country,
      state: taxInfo.state,
      taxName: taxInfo.taxName,
      taxRate: taxInfo.taxRate,
      taxAmount,
      total
    });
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
          const paidMinor = Number(stripeSess?.amount_total);
          const expectedMinor = Math.round(Number(txRecord.amountNumeric || 0) * 100);
          const amountMatches = !Number.isFinite(paidMinor) || expectedMinor <= 0 || Math.abs(paidMinor - expectedMinor) <= 100;
          if (stripeSess?.payment_status === 'paid' && stripeSess?.status === 'complete' && amountMatches) {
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
    const planId = String(body.planId || body.plan_id || '').trim().toLowerCase();
    const couponCode = String(body.couponCode || body.coupon_code || '').trim().toUpperCase();
    const taxCountry = String(body.country || body.taxCountry || '').trim();
    const taxState = String(body.state || 'All').trim() || 'All';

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

    if (req.demoSandbox || req.headers?.['x-scs-demo-token']) {
      return res.status(403).json({
        ok: false,
        code: 'DEMO_ACTION_BLOCKED',
        message: 'Real checkout execution is disabled in Live Demo mode.'
      });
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

    const pricing = resolveSuitePricing({ businessType, softwareTitle, billingCycle, planId, sqliteDb });
    const subtotal = pricing.amountNumeric;
    let discountAmount = 0;
    let appliedCoupon = null;
    if (couponCode) {
      const couponRes = evaluateCouponForOrder(couponCode, {
        amount: subtotal,
        tenantId: effectiveTenantId,
        planSlug: pricing.slug
      });
      if (!couponRes.ok) {
        return res.status(couponRes.status).json({
          ok: false,
          code: couponRes.code,
          message: couponRes.message
        });
      }
      discountAmount = couponRes.discountAmount;
      appliedCoupon = couponRes.coupon;
    }

    const taxableBase = Math.max(0, subtotal - discountAmount);
    const taxInfo = taxCountry
      ? resolveRegionalTaxRule(taxCountry, taxState)
      : { taxName: 'Tax', taxRate: 0, country: '', state: 'All' };
    const taxRate = Number(taxInfo.taxRate || 0);
    const taxAmount = Math.round(taxableBase * (taxRate / 100) * 100) / 100;
    const finalAmountNumeric = Math.round((taxableBase + taxAmount) * 100) / 100;
    const finalAmountDisplay = (discountAmount === 0 && taxAmount === 0)
      ? pricing.amountDisplay
      : `RS ${Math.round(finalAmountNumeric)}`;

    const txId = `tx-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const dueDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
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
      params.set('line_items[0][price_data][unit_amount]', String(Math.round(finalAmountNumeric * 100)));
      params.set('line_items[0][price_data][product_data][name]', `${softwareTitle} (${pricing.billingCycle})`);
      params.set('metadata[tx_id]', txId);
      params.set('metadata[invoice_number]', invoiceNumber);
      params.set('metadata[tenant_id]', effectiveTenantId);
      params.set('metadata[business_type]', pricing.slug);
      params.set('metadata[billing_cycle]', pricing.billingCycle);
      if (appliedCoupon) {
        params.set('metadata[coupon_code]', appliedCoupon.code);
      }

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
        pp_Amount: String(Math.round(finalAmountNumeric * 100)),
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
        amount: finalAmountNumeric.toFixed(2),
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
      subtotal,
      discountAmount,
      couponCode: appliedCoupon ? appliedCoupon.code : '',
      taxName: taxInfo.taxName,
      taxRate,
      taxAmount,
      amount: finalAmountDisplay,
      amountNumeric: finalAmountNumeric,
      gatewayId,
      paymentMethod: paymentMethodLabel,
      status,
      slipReference,
      gatewaySessionId,
      tenantId: effectiveTenantId,
      businessType: pricing.slug,
      planId: pricing.planId,
      createdAt: nowIso
    };

    PAYMENT_TRANSACTIONS.unshift(transaction);

    if (sqliteDb) {
      const encCustomerName = vault.encryptField(rootTid, transaction.customerName);
      const encCustomerEmail = vault.encryptField(rootTid, transaction.customerEmail);
      const encCustomerPhone = vault.encryptField(rootTid, transaction.customerPhone);
      const encSlip = vault.encryptField(rootTid, transaction.slipReference);
      const lineItemsJson = JSON.stringify([
        {
          description: `${softwareTitle} (${pricing.billingCycle})`,
          quantity: 1,
          unitPrice: subtotal,
          total: subtotal
        }
      ]);

      sqliteDb.exec('BEGIN IMMEDIATE');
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
          encCustomerName,
          encCustomerEmail,
          encCustomerPhone,
          transaction.softwareTitle,
          transaction.billingCycle,
          transaction.currency,
          transaction.amount,
          transaction.amountNumeric,
          transaction.gatewayId,
          transaction.paymentMethod,
          transaction.status,
          encSlip,
          transaction.gatewaySessionId || null,
          JSON.stringify({
            source: 'public_checkout',
            planId: pricing.planId,
            cycle: pricing.billingCycle,
            subtotal,
            discountAmount,
            couponCode: appliedCoupon ? appliedCoupon.code : '',
            taxName: taxInfo.taxName,
            taxRate,
            taxAmount
          }),
          transaction.createdAt,
          nowIso
        );

        sqliteDb.prepare(`
          INSERT INTO platform_invoices
          (id, invoice_no, tenant_id, transaction_id, client_name, customer_email, amount, currency, subtotal, discount_amount, coupon_code, tax_name, tax_rate, tax_amount, total_numeric, status, plan_name, billing_cycle, payment_method, issued_date, due_date, line_items_json, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          `inv-${txId}`,
          invoiceNumber,
          effectiveTenantId || null,
          txId,
          encCustomerName,
          encCustomerEmail,
          finalAmountDisplay,
          pricing.currency,
          subtotal,
          discountAmount,
          appliedCoupon ? appliedCoupon.code : null,
          taxInfo.taxName,
          taxRate,
          taxAmount,
          finalAmountNumeric,
          status,
          softwareTitle,
          pricing.billingCycle,
          paymentMethodLabel,
          nowIso.slice(0, 10),
          dueDate,
          lineItemsJson,
          nowIso,
          nowIso
        );

        if (appliedCoupon) {
          sqliteDb.prepare(`
            INSERT INTO platform_coupon_redemptions (id, coupon_id, coupon_code, tenant_id, invoice_number, discount_amount, redeemed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(
            `red-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            appliedCoupon.id,
            appliedCoupon.code,
            effectiveTenantId || customerEmail.toLowerCase(),
            invoiceNumber,
            discountAmount,
            nowIso
          );
          sqliteDb.prepare('UPDATE platform_coupons SET current_uses = current_uses + 1, updated_at = ? WHERE id = ?').run(nowIso, appliedCoupon.id);
        }

        // Only record pending subscription entry; NEVER activate local_tenants or 'active' subscription before payment confirmation.
        if (effectiveTenantId) {
          const pendingSubStatus = status === 'PENDING_APPROVAL' ? 'pending_approval' : 'pending_payment';
          sqliteDb.prepare(`
            INSERT INTO platform_subscriptions (tenant_id, plan_id, status, billing_cycle, amount, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(tenant_id) DO UPDATE SET
              plan_id = excluded.plan_id,
              status = CASE WHEN platform_subscriptions.status = 'active' THEN 'active' ELSE excluded.status END,
              billing_cycle = excluded.billing_cycle,
              amount = excluded.amount,
              updated_at = excluded.updated_at
          `).run(effectiveTenantId, pricing.planId, pendingSubStatus, pricing.billingCycle, finalAmountNumeric, nowIso);
        }

        sqliteDb.exec('COMMIT');
      } catch (err) {
        try { sqliteDb.exec('ROLLBACK'); } catch {}
        return res.status(500).json({ ok: false, code: 'CHECKOUT_PERSIST_FAILED', message: 'Failed to initialize checkout transaction.' });
      }
    }

    if (status === 'PENDING_APPROVAL') {
      const adminNotifyEmail = String(process.env.SCS_BILLING_ADMIN_EMAIL || 'billing@softcodesolution.com').trim();
      void dispatchNotificationMessage({
        sqliteDb,
        channel: 'EMAIL',
        target: 'ADMIN_COMPANY',
        tenantId: effectiveTenantId || 'tenant-root-platform',
        recipient: adminNotifyEmail,
        recipientName: 'SoftCodeSolution Billing Approvals',
        subject: `Manual Bank Slip Submitted: ${invoiceNumber} (${finalAmountDisplay})`,
        message: `${customerName} (${customerEmail}) submitted deposit reference ${slipReference} for ${softwareTitle} (${pricing.billingCycle}). Awaiting SuperAdmin verification.`,
        category: 'COMPANY_REVENUE_ALERT'
      }).catch(() => {});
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
      const existingTx = findPlatformTransaction({ txId, invoiceNumber, sessionId: txnRefNo });
      if (existingTx && body.pp_Amount !== undefined && String(body.pp_Amount).trim() !== '' && existingTx.amountNumeric > 0) {
        const paidMinor = Number(body.pp_Amount);
        const expectedMinor = Math.round(existingTx.amountNumeric * 100);
        if (!Number.isFinite(paidMinor) || Math.abs(paidMinor - expectedMinor) > 100) {
          return res.status(400).json({ ok: false, code: 'AMOUNT_MISMATCH', message: 'JazzCash paid amount does not match invoice total.' });
        }
      }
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
      const existingTx = findPlatformTransaction({ invoiceNumber: orderRefNum, sessionId: orderRefNum });
      const rawPaidAmt = body.amount ?? body.transactionAmount;
      if (existingTx && rawPaidAmt !== undefined && String(rawPaidAmt).trim() !== '' && existingTx.amountNumeric > 0) {
        const paidAmt = Number(rawPaidAmt);
        if (!Number.isFinite(paidAmt) || Math.abs(paidAmt - existingTx.amountNumeric) > 1) {
          return res.status(400).json({ ok: false, code: 'AMOUNT_MISMATCH', message: 'EasyPaisa paid amount does not match invoice total.' });
        }
      }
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
