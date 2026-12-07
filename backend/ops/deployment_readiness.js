import fs from 'node:fs';
import path from 'node:path';
import { createMediaStorageAdapter } from './media_storage.js';

function envVal(env, key) {
  return String((env && env[key]) ?? '').trim();
}

function hasAll(env, keys) {
  return keys.every((k) => envVal(env, k).length > 0);
}

function listMissing(env, keys) {
  return keys.filter((k) => envVal(env, k).length === 0);
}

function normalizeStatus(raw) {
  if (raw === 'ready' || raw === 'green') return 'ready';
  if (raw === 'missing' || raw === 'red') return 'missing';
  return 'warning';
}

export function evaluateDeploymentReadiness(options = {}) {
  const env = options.env || process.env;
  const rootDir = path.resolve(options.rootDir || process.cwd());
  const sqliteDb = options.sqliteDb || null;
  const nodeEnv = (envVal(env, 'NODE_ENV') || 'development').toLowerCase();
  const isProd = nodeEnv === 'production';

  // 1. Strict Environment Secrets
  const masterKey = envVal(env, 'SCS_VAULT_MASTER_KEY');
  const blindKey = envVal(env, 'SCS_BLIND_INDEX_KEY');
  const sessionSecret = envVal(env, 'SCS_SESSION_SECRET');
  const strictEnabled = envVal(env, 'SCS_REQUIRE_STRICT_SECRETS').toLowerCase() === 'true';

  const weakOrMissingSecrets = [];
  if (masterKey.length < 32) weakOrMissingSecrets.push('SCS_VAULT_MASTER_KEY');
  if (blindKey.length < 32) weakOrMissingSecrets.push('SCS_BLIND_INDEX_KEY');
  if (sessionSecret.length < 32) weakOrMissingSecrets.push('SCS_SESSION_SECRET');

  let secretsStatus = 'ready';
  let secretsSummary = 'Strict mode active with 32+ char AES-GCM, blind-index, and session secrets.';
  if (weakOrMissingSecrets.length > 0 || !strictEnabled) {
    secretsStatus = isProd && weakOrMissingSecrets.length > 0 ? 'missing' : 'warning';
    const parts = [];
    if (!strictEnabled) parts.push('SCS_REQUIRE_STRICT_SECRETS=true not enabled');
    if (weakOrMissingSecrets.length > 0) parts.push(`missing/short (<32 chars): ${weakOrMissingSecrets.join(', ')}`);
    secretsSummary = `Using development/fallback secrets (${parts.join('; ')}).`;
  }

  // 2. PostgreSQL / Cloud SQL & SQLite Readiness
  const cloudSchemaPath = path.join(rootDir, 'backend/auth/database/cloud_schema.sql');
  const schoolPgSchemaPath = path.join(rootDir, 'backend/school_business/school_postgres_schema.sql');
  const platformSchemaPath = path.join(rootDir, 'backend/softcodesolution_platform/platform_schema.sql');
  const requiredSchemasPresent = fs.existsSync(cloudSchemaPath) && fs.existsSync(schoolPgSchemaPath) && fs.existsSync(platformSchemaPath);

  const hasDatabaseUrl = envVal(env, 'DATABASE_URL').length > 0;
  const hasPgParts = hasAll(env, ['PGHOST', 'PGDATABASE', 'PGUSER']);
  const pgConfigured = hasDatabaseUrl || hasPgParts;
  const pgSslMode = envVal(env, 'PGSSLMODE');

  let sqliteTableCount = 0;
  if (sqliteDb) {
    try {
      const row = sqliteDb.prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get();
      sqliteTableCount = Number(row?.cnt || 0);
    } catch {}
  }

  let dbStatus = 'ready';
  let dbSummary = `PostgreSQL connection string configured (${hasDatabaseUrl ? 'DATABASE_URL' : 'PGHOST/PGDATABASE'}) with RLS schemas ready.`;
  if (!requiredSchemasPresent) {
    dbStatus = 'missing';
    dbSummary = 'Required PostgreSQL schema SQL files (cloud_schema.sql / school_postgres_schema.sql) are missing.';
  } else if (!pgConfigured) {
    dbStatus = 'warning';
    dbSummary = `SQLite offline engine active (${sqliteTableCount} tables). Set DATABASE_URL (or PGHOST/PGDATABASE/PGUSER) on hosting day to enable Cloud SQL PostgreSQL.`;
  } else if (isProd && !pgSslMode) {
    dbStatus = 'warning';
    dbSummary = 'PostgreSQL configured, but PGSSLMODE is unset (set PGSSLMODE=require in production).';
  }

  // 3. Media Storage Adapter (local vs GCS / S3)
  const storageAdapter = createMediaStorageAdapter({ env, rootDir });
  const storageDiag = storageAdapter.getDiagnostics();

  // 4. Payment Gateways
  const stripeReady = hasAll(env, ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']);
  const paypalReady = hasAll(env, ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET']);
  const jazzCashReady = hasAll(env, ['JAZZCASH_MERCHANT_ID', 'JAZZCASH_PASSWORD', 'JAZZCASH_INTEGRITY_SALT']);
  const easyPaisaReady = hasAll(env, ['EASYPAISA_STORE_ID', 'EASYPAISA_HASH_KEY']);
  const configuredGateways = [
    stripeReady ? 'stripe' : null,
    paypalReady ? 'paypal' : null,
    jazzCashReady ? 'jazzcash' : null,
    easyPaisaReady ? 'easypaisa' : null
  ].filter(Boolean);

  let paymentStatus = 'ready';
  let paymentSummary = `Configured payment gateways: ${configuredGateways.join(', ')}.`;
  if (configuredGateways.length === 0) {
    paymentStatus = isProd ? 'missing' : 'warning';
    paymentSummary = 'No live payment gateway credentials set (manual slip & offline receipt modes work; configure Stripe/PayPal/JazzCash/EasyPaisa for online checkout).';
  } else if (configuredGateways.length < 4) {
    paymentStatus = 'ready';
    paymentSummary = `${configuredGateways.length}/4 live gateways configured (${configuredGateways.join(', ')}).`;
  }

  // 5. Messaging Providers (WhatsApp Cloud, SMS/Twilio, SMTP)
  const waToken = envVal(env, 'WHATSAPP_CLOUD_ACCESS_TOKEN');
  const waPhoneId = envVal(env, 'WHATSAPP_PHONE_NUMBER_ID') || envVal(env, 'WHATSAPP_CLOUD_PHONE_NUMBER_ID');
  const whatsappReady = Boolean(waToken && waPhoneId);
  const twilioReady = hasAll(env, ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']);
  const customSmsReady = hasAll(env, ['SMS_GATEWAY_URL', 'SMS_API_KEY']);
  const smtpReady = hasAll(env, ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']);
  const configuredMessaging = [
    whatsappReady ? 'whatsapp_cloud' : null,
    twilioReady ? 'twilio_sms' : (customSmsReady ? 'custom_sms' : null),
    smtpReady ? 'smtp' : null
  ].filter(Boolean);

  let messagingStatus = 'ready';
  let messagingSummary = `Messaging channels configured: ${configuredMessaging.join(', ')}.`;
  if (configuredMessaging.length === 0) {
    messagingStatus = 'warning';
    messagingSummary = 'No live WhatsApp Cloud, Twilio/SMS, or SMTP credentials configured (dispatches are queued/simulated in dev).';
  }

  // 6. Live Classes (LiveKit SFU & STUN/TURN)
  const livekitReady = hasAll(env, ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']);
  const turnReady = Boolean(
    (envVal(env, 'LIVE_TURN_URL') || envVal(env, 'LIVE_TURN_URLS')) &&
    envVal(env, 'LIVE_TURN_USER') &&
    envVal(env, 'LIVE_TURN_PASS')
  );
  const stunConfigured = Boolean(envVal(env, 'LIVE_STUN_URL') || envVal(env, 'LIVE_STUN_URLS'));

  let liveMediaStatus = 'ready';
  let liveMediaSummary = 'LiveKit SFU and TURN relay credentials configured for multi-student WebRTC rooms.';
  if (!livekitReady && !turnReady) {
    liveMediaStatus = 'warning';
    liveMediaSummary = `Browser WebRTC P2P signaling active${stunConfigured ? ' with STUN' : ''}; set LIVEKIT_URL/API_KEY/API_SECRET + LIVE_TURN_* for large classes & strict NATs.`;
  } else if (!livekitReady || !turnReady) {
    liveMediaStatus = 'warning';
    liveMediaSummary = livekitReady
      ? 'LiveKit SFU configured; add LIVE_TURN_* credentials for symmetric-NAT fallback.'
      : 'TURN relay configured; add LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET for SFU scaling.';
  }

  // 7. Hosting, Public Origin & Proxy Hardening
  const publicUrl = envVal(env, 'SCS_PUBLIC_APP_URL');
  const corsOrigins = envVal(env, 'CORS_ALLOWED_ORIGINS');
  const forceHttps = envVal(env, 'SCS_FORCE_HTTPS').toLowerCase() === 'true';
  const redisReady = hasAll(env, ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']);

  let hostingStatus = 'ready';
  let hostingSummary = `Public origin (${publicUrl}), CORS allowlist, and HTTPS enforcement configured.`;
  if (!publicUrl || !corsOrigins || !forceHttps) {
    hostingStatus = 'warning';
    const missingHosting = listMissing(env, ['SCS_PUBLIC_APP_URL', 'CORS_ALLOWED_ORIGINS']);
    if (!forceHttps) missingHosting.push('SCS_FORCE_HTTPS=true');
    hostingSummary = `Hosting origin hardening pending (${missingHosting.join(', ')}).`;
  }

  const checks = [
    {
      id: 'environment_secrets',
      title: 'Strict Encryption & Session Secrets',
      category: 'security',
      status: normalizeStatus(secretsStatus),
      summary: secretsSummary,
      details: {
        nodeEnv,
        strictSecretsEnabled: strictEnabled,
        masterKeyConfigured: masterKey.length >= 32,
        blindIndexKeyConfigured: blindKey.length >= 32,
        sessionSecretConfigured: sessionSecret.length >= 32,
        missingOrWeakKeys: weakOrMissingSecrets
      }
    },
    {
      id: 'database_postgres',
      title: 'PostgreSQL / Cloud SQL & SQLite Engine',
      category: 'database',
      status: normalizeStatus(dbStatus),
      summary: dbSummary,
      details: {
        sqliteActive: Boolean(sqliteDb),
        sqliteTableCount,
        postgresConfigured: pgConfigured,
        databaseUrlSet: hasDatabaseUrl,
        pgSslMode: pgSslMode || null,
        cloudSchemaExists: fs.existsSync(cloudSchemaPath),
        schoolPostgresSchemaExists: fs.existsSync(schoolPgSchemaPath),
        platformSchemaExists: fs.existsSync(platformSchemaPath)
      }
    },
    {
      id: 'media_storage',
      title: 'Cloud Media Storage Adapter (Recordings & Fee Proofs)',
      category: 'storage',
      status: normalizeStatus(storageDiag.status),
      summary: storageDiag.reason,
      details: storageDiag
    },
    {
      id: 'payment_gateways',
      title: 'Live Payment Gateways (Stripe, PayPal, JazzCash, EasyPaisa)',
      category: 'payments',
      status: normalizeStatus(paymentStatus),
      summary: paymentSummary,
      details: {
        configuredGateways,
        stripe: stripeReady,
        paypal: paypalReady,
        jazzcash: jazzCashReady,
        easypaisa: easyPaisaReady
      }
    },
    {
      id: 'messaging_providers',
      title: 'Messaging Providers (WhatsApp Cloud, SMS, SMTP)',
      category: 'messaging',
      status: normalizeStatus(messagingStatus),
      summary: messagingSummary,
      details: {
        configuredChannels: configuredMessaging,
        whatsappCloud: whatsappReady,
        twilioSms: twilioReady,
        customSms: customSmsReady,
        smtp: smtpReady
      }
    },
    {
      id: 'live_classes_media',
      title: 'LiveKit SFU & STUN/TURN WebRTC Relay',
      category: 'live_media',
      status: normalizeStatus(liveMediaStatus),
      summary: liveMediaSummary,
      details: {
        livekitConfigured: livekitReady,
        turnConfigured: turnReady,
        stunConfigured
      }
    },
    {
      id: 'hosting_origins',
      title: 'Domain, HTTPS, CORS & Edge Rate-Limit Store',
      category: 'hosting',
      status: normalizeStatus(hostingStatus),
      summary: hostingSummary,
      details: {
        publicAppUrlSet: Boolean(publicUrl),
        corsAllowedOriginsSet: Boolean(corsOrigins),
        forceHttps,
        distributedRedisConfigured: redisReady
      }
    }
  ];

  const counts = {
    green: checks.filter((c) => c.status === 'ready').length,
    amber: checks.filter((c) => c.status === 'warning').length,
    red: checks.filter((c) => c.status === 'missing').length,
    total: checks.length
  };

  let overallStatus = 'ready';
  if (counts.red > 0) overallStatus = 'missing';
  else if (counts.amber > 0) overallStatus = 'warning';

  const readyForProduction = counts.red === 0 && pgConfigured && storageDiag.readyForProduction && strictEnabled && weakOrMissingSecrets.length === 0;

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    overallStatus,
    readyForProduction,
    counts,
    checks
  };
}
