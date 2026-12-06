import crypto from 'crypto';
import express from 'express';
import nodemailer from 'nodemailer';
import { collection, addDoc } from '../auth_security/firebase_admin_db.js';
import { getCryptoVault } from '../auth_security/crypto_vault.js';
import { createSessionAuth } from '../auth_security/session_auth.js';

const ROOT_TID = 'tenant-root-platform';

// Runtime log mirror (populated only by genuine dispatch attempts; zero seeded dummy rows).
export const NOTIFICATION_LOGS = [];

const getSafeEnv = (name) => String(process.env[name] || '').trim();

const isLocalLoopbackHost = (hostname) => {
  const h = String(hostname || '').toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
};

const isPrivateOrMetadataHost = (hostname) => {
  const h = String(hostname || '').toLowerCase();
  if (!h) return true;
  if (h === 'metadata.google.internal' || h.endsWith('.internal')) return true;
  if (/^169\.254\./.test(h)) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  if (/^0\./.test(h)) return true;
  return false;
};

export function validateExternalGatewayUrl(rawUrl, fallbackUrl = '') {
  const candidate = String(rawUrl || fallbackUrl || '').trim();
  if (!candidate) {
    return { valid: false, reason: 'Gateway URL is empty.' };
  }
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, reason: 'Gateway URL is malformed.' };
  }
  const loopback = isLocalLoopbackHost(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
    return { valid: false, reason: 'Gateway URL must use HTTPS.' };
  }
  if (!loopback && isPrivateOrMetadataHost(parsed.hostname)) {
    return { valid: false, reason: 'Gateway URL points to a blocked private or metadata host.' };
  }
  return { valid: true, url: parsed.toString().replace(/\/+$/, '') };
}

export function normalizePhoneE164(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.includes('@')) {
    return { valid: false, e164: '', digits: '', reason: 'Recipient phone number is invalid.' };
  }
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    return { valid: false, e164: '', digits: '', reason: 'Recipient phone number contains no digits.' };
  }
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('03') && digits.length === 11) {
    digits = '92' + digits.slice(1);
  } else if (digits.startsWith('0') && digits.length >= 10 && digits.length <= 11) {
    digits = '92' + digits.slice(1);
  }
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, e164: '', digits: '', reason: 'Recipient phone number must be 7 to 15 E.164 digits.' };
  }
  return { valid: true, e164: `+${digits}`, digits };
}

export function isValidEmailAddress(raw) {
  const email = String(raw || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function ensureNotificationSchema(sqliteDb) {
  if (!sqliteDb) return;
  try {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS platform_notification_logs (
        id TEXT PRIMARY KEY,
        tenant_id TEXT,
        batch_id TEXT,
        channel TEXT NOT NULL,
        target TEXT NOT NULL,
        recipient TEXT NOT NULL,
        recipient_name TEXT,
        subject TEXT,
        message TEXT NOT NULL,
        status TEXT DEFAULT 'PENDING',
        provider TEXT,
        provider_message_id TEXT,
        error_message TEXT,
        category TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_platform_notif_tenant ON platform_notification_logs(tenant_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_platform_notif_msg ON platform_notification_logs(provider_message_id);
    `);
  } catch {}
  for (const colDef of [
    'tenant_id TEXT',
    'provider TEXT',
    'provider_message_id TEXT',
    'error_message TEXT'
  ]) {
    try {
      sqliteDb.exec(`ALTER TABLE platform_notification_logs ADD COLUMN ${colDef}`);
    } catch {}
  }
}

function getSmtpConfig(sqliteDb, vault) {
  let row = null;
  if (sqliteDb) {
    try {
      row = sqliteDb.prepare('SELECT * FROM platform_smtp_settings WHERE id = ? LIMIT 1').get('default');
    } catch {}
  }
  const host = String(row?.smtp_host || getSafeEnv('SMTP_HOST')).trim();
  const port = Number(row?.smtp_port || getSafeEnv('SMTP_PORT') || 587);
  const user = String(row?.smtp_user || getSafeEnv('SMTP_USER')).trim();
  let dbPass = '';
  if (row?.smtp_pass_enc && vault) {
    try {
      dbPass = vault.decryptField(ROOT_TID, row.smtp_pass_enc);
    } catch {}
  }
  const pass = String(dbPass || getSafeEnv('SMTP_PASS')).trim();
  const secure = row ? row.smtp_secure === 1 : getSafeEnv('SMTP_SECURE').toLowerCase() === 'true';
  const fromEmail = String(row?.from_email || getSafeEnv('SMTP_FROM') || user || '').trim();
  const fromName = String(row?.from_name || 'SoftCodeSolution Notifications').trim();
  const configured = Boolean(host && user && pass);
  return { host, port, user, pass, secure, fromEmail: fromEmail || user, fromName, configured };
}

export function getNotificationProviderStatus(sqliteDb = null) {
  const vault = sqliteDb ? getCryptoVault(sqliteDb) : null;
  const waToken = getSafeEnv('WHATSAPP_CLOUD_ACCESS_TOKEN');
  const waPhoneId = getSafeEnv('WHATSAPP_PHONE_NUMBER_ID');
  const waApiVersion = getSafeEnv('WHATSAPP_API_VERSION') || 'v21.0';
  const waVerifyToken = getSafeEnv('WHATSAPP_WEBHOOK_VERIFY_TOKEN');
  const waAppSecret = getSafeEnv('WHATSAPP_APP_SECRET');

  const twilioSid = getSafeEnv('TWILIO_ACCOUNT_SID');
  const twilioAuth = getSafeEnv('TWILIO_AUTH_TOKEN');
  const twilioFrom = getSafeEnv('TWILIO_FROM_NUMBER');
  const twilioConfigured = Boolean(twilioSid && twilioAuth && twilioFrom);

  const smsGatewayUrl = getSafeEnv('SMS_GATEWAY_URL');
  const smsGatewayCheck = smsGatewayUrl ? validateExternalGatewayUrl(smsGatewayUrl) : { valid: false };
  const smsCustomConfigured = Boolean(smsGatewayUrl && smsGatewayCheck.valid);

  const smsProvider = twilioConfigured
    ? 'twilio_sms'
    : smsCustomConfigured
      ? 'custom_sms_gateway'
      : 'none';

  const smtp = getSmtpConfig(sqliteDb, vault);

  return {
    whatsapp: {
      configured: Boolean(waToken && waPhoneId),
      provider: 'meta_whatsapp_cloud',
      apiVersion: waApiVersion,
      phoneNumberIdConfigured: Boolean(waPhoneId),
      webhookVerifyConfigured: Boolean(waVerifyToken && waAppSecret)
    },
    sms: {
      configured: twilioConfigured || smsCustomConfigured,
      provider: smsProvider,
      senderConfigured: Boolean(twilioFrom || getSafeEnv('SMS_SENDER_ID'))
    },
    email: {
      configured: smtp.configured,
      provider: 'smtp_nodemailer',
      fromConfigured: Boolean(smtp.fromEmail)
    }
  };
}

function maskRecipientForSafeLog(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.includes('@')) {
    const [local, domain] = val.split('@');
    if (local.length <= 2) return `*@${domain}`;
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (val.length <= 4) return '****';
  return `${val.slice(0, 3)}***${val.slice(-2)}`;
}

function recordNotificationLog({ sqliteDb, vault, entry }) {
  NOTIFICATION_LOGS.unshift(entry);
  if (NOTIFICATION_LOGS.length > 200) {
    NOTIFICATION_LOGS.length = 200;
  }

  if (sqliteDb) {
    ensureNotificationSchema(sqliteDb);
    const encTenant = entry.tenantId || ROOT_TID;
    const enc = (val) => (vault ? vault.encryptField(encTenant, String(val || '')) : String(val || ''));
    try {
      sqliteDb
        .prepare(`
          INSERT OR REPLACE INTO platform_notification_logs
          (id, tenant_id, batch_id, channel, target, recipient, recipient_name, subject, message, status, provider, provider_message_id, error_message, category, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          entry.id,
          entry.tenantId || null,
          entry.batchId || null,
          entry.channel,
          entry.target,
          enc(entry.recipient),
          enc(entry.recipientName),
          entry.subject || '',
          enc(entry.message),
          entry.status,
          entry.provider || 'none',
          entry.providerMessageId || null,
          entry.errorMessage || null,
          entry.category || 'GENERAL',
          entry.timestamp
        );
    } catch {}
  }
}

export async function dispatchNotificationMessage({
  sqliteDb = null,
  db = null,
  channel = 'WHATSAPP',
  target = 'CUSTOMER',
  tenantId = '',
  batchId = null,
  recipient = '',
  recipientName = 'Subscriber',
  subject = '',
  message = '',
  category = 'GENERAL',
  templateName = '',
  templateLanguage = 'en_US',
  templateComponents = null,
  whatsappUrl = null,
  studentId = null,
  amount = null
}) {
  const vault = sqliteDb ? getCryptoVault(sqliteDb) : null;
  const normChannel = String(channel || 'WHATSAPP').trim().toUpperCase();
  const normTarget = String(target || 'CUSTOMER').trim().toUpperCase();
  const cleanRecipient = String(recipient || '').trim();
  const cleanName = String(recipientName || 'Subscriber').trim();
  const cleanMessage = String(message || '').trim();
  const cleanSubject = String(subject || `${normChannel} Message Alert`).trim();
  const cleanTenantId = String(tenantId || ROOT_TID).trim() || ROOT_TID;
  const nowIso = new Date().toISOString();
  const logId = `notif-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  if (!['WHATSAPP', 'SMS', 'EMAIL'].includes(normChannel)) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_CHANNEL',
      message: 'Channel must be WHATSAPP, SMS, or EMAIL.',
      entry: null
    };
  }

  if (!cleanMessage) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_MESSAGE',
      message: 'Message content is required.',
      entry: null
    };
  }

  let normalizedRecipient = cleanRecipient;
  let phoneDigits = '';

  if (normChannel === 'EMAIL') {
    if (!isValidEmailAddress(cleanRecipient)) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'INVALID_RECIPIENT',
        message: 'A valid recipient email address is required for EMAIL notifications.',
        entry: null
      };
    }
    normalizedRecipient = cleanRecipient.toLowerCase();
  } else {
    const phone = normalizePhoneE164(cleanRecipient);
    if (!phone.valid) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'INVALID_RECIPIENT',
        message: phone.reason || 'A valid phone number is required.',
        entry: null
      };
    }
    normalizedRecipient = phone.e164;
    phoneDigits = phone.digits;
  }

  let status = 'FAILED';
  let provider = 'none';
  let providerMessageId = '';
  let errorMessage = '';
  let httpStatus = 500;
  let errorCode = 'DISPATCH_FAILED';

  if (normChannel === 'WHATSAPP') {
    provider = 'meta_whatsapp_cloud';
    const token = getSafeEnv('WHATSAPP_CLOUD_ACCESS_TOKEN');
    const phoneNumberId = getSafeEnv('WHATSAPP_PHONE_NUMBER_ID');
    const apiVersion = getSafeEnv('WHATSAPP_API_VERSION') || 'v21.0';
    const baseUrlCheck = validateExternalGatewayUrl(getSafeEnv('WHATSAPP_GRAPH_BASE_URL'), 'https://graph.facebook.com');

    if (!token || !phoneNumberId) {
      status = 'FAILED';
      httpStatus = 503;
      errorCode = 'PROVIDER_NOT_CONFIGURED';
      errorMessage = 'WhatsApp Cloud API is not configured (set WHATSAPP_CLOUD_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID).';
    } else if (!baseUrlCheck.valid) {
      status = 'FAILED';
      httpStatus = 500;
      errorCode = 'INVALID_PROVIDER_CONFIG';
      errorMessage = `WhatsApp Graph URL configuration rejected: ${baseUrlCheck.reason}`;
    } else {
      const endpoint = `${baseUrlCheck.url}/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;
      const payload = templateName
        ? {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: phoneDigits,
            type: 'template',
            template: {
              name: String(templateName).trim(),
              language: { code: String(templateLanguage || 'en_US').trim() },
              ...(Array.isArray(templateComponents) && templateComponents.length > 0 ? { components: templateComponents } : {})
            }
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: phoneDigits,
            type: 'text',
            text: { preview_url: false, body: cleanMessage }
          };

      try {
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(12000)
        });
        const respText = await resp.text();
        let respJson = {};
        try {
          respJson = respText ? JSON.parse(respText) : {};
        } catch {}

        const waMsgId = String(respJson?.messages?.[0]?.id || '').trim();
        if (resp.ok && waMsgId) {
          status = 'SENT';
          providerMessageId = waMsgId;
          httpStatus = 200;
          errorCode = '';
          errorMessage = '';
        } else {
          status = 'FAILED';
          httpStatus = 502;
          errorCode = 'PROVIDER_DELIVERY_FAILED';
          const apiErr = respJson?.error?.message || respJson?.message || `HTTP ${resp.status}`;
          errorMessage = `WhatsApp Cloud API rejected message: ${String(apiErr).slice(0, 350)}`;
        }
      } catch (err) {
        status = 'FAILED';
        httpStatus = 502;
        errorCode = 'PROVIDER_DELIVERY_FAILED';
        errorMessage = `WhatsApp Cloud API transport error: ${String(err?.message || err).slice(0, 350)}`;
      }
    }
  } else if (normChannel === 'SMS') {
    const twilioSid = getSafeEnv('TWILIO_ACCOUNT_SID');
    const twilioToken = getSafeEnv('TWILIO_AUTH_TOKEN');
    const twilioFrom = getSafeEnv('TWILIO_FROM_NUMBER');
    const customSmsUrl = getSafeEnv('SMS_GATEWAY_URL');
    const customSmsKey = getSafeEnv('SMS_API_KEY');
    const customSenderId = getSafeEnv('SMS_SENDER_ID') || 'SOFTCODE';

    if (twilioSid && twilioToken && twilioFrom) {
      provider = 'twilio_sms';
      const twilioBaseCheck = validateExternalGatewayUrl(getSafeEnv('TWILIO_API_BASE_URL'), 'https://api.twilio.com');
      if (!twilioBaseCheck.valid) {
        status = 'FAILED';
        httpStatus = 500;
        errorCode = 'INVALID_PROVIDER_CONFIG';
        errorMessage = `Twilio base URL rejected: ${twilioBaseCheck.reason}`;
      } else {
        const endpoint = `${twilioBaseCheck.url}/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`;
        const authBasic = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const formBody = new URLSearchParams({
          To: normalizedRecipient,
          From: twilioFrom,
          Body: cleanMessage
        });

        try {
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authBasic}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: formBody.toString(),
            signal: AbortSignal.timeout(12000)
          });
          const respText = await resp.text();
          let respJson = {};
          try {
            respJson = respText ? JSON.parse(respText) : {};
          } catch {}

          const sid = String(respJson?.sid || '').trim();
          if (resp.ok && sid) {
            status = 'SENT';
            providerMessageId = sid;
            httpStatus = 200;
            errorCode = '';
          } else {
            status = 'FAILED';
            httpStatus = 502;
            errorCode = 'PROVIDER_DELIVERY_FAILED';
            const apiErr = respJson?.message || respJson?.error_message || `HTTP ${resp.status}`;
            errorMessage = `Twilio SMS rejected message: ${String(apiErr).slice(0, 350)}`;
          }
        } catch (err) {
          status = 'FAILED';
          httpStatus = 502;
          errorCode = 'PROVIDER_DELIVERY_FAILED';
          errorMessage = `Twilio SMS transport error: ${String(err?.message || err).slice(0, 350)}`;
        }
      }
    } else if (customSmsUrl) {
      provider = 'custom_sms_gateway';
      const urlCheck = validateExternalGatewayUrl(customSmsUrl);
      if (!urlCheck.valid) {
        status = 'FAILED';
        httpStatus = 500;
        errorCode = 'INVALID_PROVIDER_CONFIG';
        errorMessage = `SMS_GATEWAY_URL rejected: ${urlCheck.reason}`;
      } else {
        const headers = { 'Content-Type': 'application/json' };
        if (customSmsKey) {
          headers.Authorization = `Bearer ${customSmsKey}`;
          headers['x-api-key'] = customSmsKey;
        }
        try {
          const resp = await fetch(urlCheck.url, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              to: normalizedRecipient,
              phone: phoneDigits,
              senderId: customSenderId,
              message: cleanMessage,
              category
            }),
            signal: AbortSignal.timeout(12000)
          });
          const respText = await resp.text();
          let respJson = {};
          try {
            respJson = respText ? JSON.parse(respText) : {};
          } catch {}

          const gatewayRejected = respJson?.ok === false || respJson?.success === false || Boolean(respJson?.error);
          if (resp.ok && !gatewayRejected) {
            status = 'SENT';
            providerMessageId = String(respJson?.messageId || respJson?.id || respJson?.sid || logId);
            httpStatus = 200;
            errorCode = '';
          } else {
            status = 'FAILED';
            httpStatus = 502;
            errorCode = 'PROVIDER_DELIVERY_FAILED';
            const apiErr = respJson?.message || respJson?.error || `HTTP ${resp.status}`;
            errorMessage = `SMS Gateway rejected message: ${String(apiErr).slice(0, 350)}`;
          }
        } catch (err) {
          status = 'FAILED';
          httpStatus = 502;
          errorCode = 'PROVIDER_DELIVERY_FAILED';
          errorMessage = `SMS Gateway transport error: ${String(err?.message || err).slice(0, 350)}`;
        }
      }
    } else {
      status = 'FAILED';
      provider = 'none';
      httpStatus = 503;
      errorCode = 'PROVIDER_NOT_CONFIGURED';
      errorMessage = 'SMS Gateway is not configured (set TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER or SMS_GATEWAY_URL).';
    }
  } else if (normChannel === 'EMAIL') {
    provider = 'smtp_nodemailer';
    const smtp = getSmtpConfig(sqliteDb, vault);
    if (!smtp.configured) {
      status = 'FAILED';
      httpStatus = 503;
      errorCode = 'PROVIDER_NOT_CONFIGURED';
      errorMessage = 'SMTP email transport is not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS).';
    } else {
      try {
        const transporter = nodemailer.createTransport({
          host: smtp.host,
          port: smtp.port,
          secure: smtp.secure || smtp.port === 465,
          auth: { user: smtp.user, pass: smtp.pass },
          connectionTimeout: 8000,
          greetingTimeout: 8000
        });
        const info = await transporter.sendMail({
          from: `"${smtp.fromName}" <${smtp.fromEmail}>`,
          to: cleanName ? `"${cleanName}" <${normalizedRecipient}>` : normalizedRecipient,
          subject: cleanSubject,
          text: cleanMessage
        });
        status = 'SENT';
        providerMessageId = String(info?.messageId || logId);
        httpStatus = 200;
        errorCode = '';
      } catch (err) {
        status = 'FAILED';
        httpStatus = 502;
        errorCode = 'PROVIDER_DELIVERY_FAILED';
        errorMessage = `SMTP transport error: ${String(err?.message || err).slice(0, 350)}`;
      }
    }
  }

  const entry = {
    id: logId,
    tenantId: cleanTenantId,
    ...(batchId ? { batchId } : {}),
    channel: normChannel,
    target: normTarget,
    recipient: normalizedRecipient,
    recipientName: cleanName,
    subject: cleanSubject,
    message: cleanMessage,
    status,
    provider,
    providerMessageId: providerMessageId || null,
    errorMessage: errorMessage || null,
    category,
    ...(whatsappUrl ? { whatsappUrl } : {}),
    ...(studentId ? { studentId } : {}),
    ...(amount !== null && amount !== undefined ? { amount } : {}),
    timestamp: nowIso
  };

  recordNotificationLog({ sqliteDb, vault, entry });

  if (db && batchId && normChannel === 'WHATSAPP') {
    try {
      await addDoc(collection(db, 'whatsapp_reminders'), {
        id: entry.id,
        tenantId: entry.tenantId,
        batchId: entry.batchId,
        channel: entry.channel,
        recipient: maskRecipientForSafeLog(entry.recipient),
        status: entry.status,
        provider: entry.provider,
        providerMessageId: entry.providerMessageId,
        errorMessage: entry.errorMessage,
        studentId: entry.studentId || null,
        timestamp: entry.timestamp
      });
    } catch {}
  }

  return {
    ok: status === 'SENT',
    httpStatus,
    code: errorCode || undefined,
    message:
      status === 'SENT'
        ? `${normChannel} message accepted by ${provider} for ${normalizedRecipient}.`
        : errorMessage || `${normChannel} delivery failed.`,
    entry
  };
}

function verifyWhatsAppWebhookSignature(rawBody, sigHeader, appSecret) {
  const sig = String(sigHeader || '').trim();
  const secret = String(appSecret || '').trim();
  if (!secret || !sig.startsWith('sha256=')) {
    return false;
  }
  const providedHex = sig.slice('sha256='.length).trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedHex)) {
    return false;
  }
  const payloadBuf = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}), 'utf8');
  const expectedHex = crypto.createHmac('sha256', secret).update(payloadBuf).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(providedHex, 'hex'), Buffer.from(expectedHex, 'hex'));
  } catch {
    return false;
  }
}

export function createNotificationsRouter(sqliteDb, db, existingSessionAuth = null) {
  const router = express.Router();
  const vault = getCryptoVault(sqliteDb);
  const { requireAuthSession, requireSuperAdmin } = existingSessionAuth || createSessionAuth(sqliteDb);

  ensureNotificationSchema(sqliteDb);

  const resolveTid = (req) =>
    String(req?.user?.tenant_id || req?.user?.tid || req?.headers?.['x-tenant-id'] || req?.query?.tenantId || req?.body?.tenantId || ROOT_TID).trim();

  router.get('/notifications/providers', requireAuthSession, (req, res) => {
    const providers = getNotificationProviderStatus(sqliteDb);
    res.json({ ok: true, providers });
  });

  router.get('/notifications/logs', requireSuperAdmin, (req, res) => {
    const filterChannel = String(req.query?.channel || '').trim().toUpperCase();
    const filterStatus = String(req.query?.status || '').trim().toUpperCase();
    const filterTenant = String(req.query?.tenantId || '').trim();
    const limit = Math.min(200, Math.max(1, Number(req.query?.limit || 100) || 100));

    let logs = [];
    if (sqliteDb) {
      try {
        ensureNotificationSchema(sqliteDb);
        const clauses = [];
        const params = [];
        if (filterChannel) {
          clauses.push('channel = ?');
          params.push(filterChannel);
        }
        if (filterStatus) {
          clauses.push('status = ?');
          params.push(filterStatus);
        }
        if (filterTenant) {
          clauses.push('tenant_id = ?');
          params.push(filterTenant);
        }
        const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        const rows = sqliteDb
          .prepare(`SELECT * FROM platform_notification_logs ${whereSql} ORDER BY created_at DESC LIMIT ?`)
          .all(...params, limit);

        const safeDecrypt = (tid, cipher) => {
          const val = String(cipher || '');
          if (!val) return '';
          try {
            const first = vault.decryptField(tid || ROOT_TID, val);
            if (first && !first.startsWith('enc:v2:')) return first;
          } catch {}
          try {
            return vault.decryptField(ROOT_TID, val);
          } catch {
            return val;
          }
        };

        logs = rows.map((r) => ({
          id: r.id,
          tenantId: r.tenant_id || ROOT_TID,
          batchId: r.batch_id || undefined,
          channel: r.channel,
          target: r.target,
          recipient: safeDecrypt(r.tenant_id, r.recipient),
          recipientName: safeDecrypt(r.tenant_id, r.recipient_name),
          subject: r.subject,
          message: safeDecrypt(r.tenant_id, r.message),
          status: r.status,
          provider: r.provider || 'none',
          providerMessageId: r.provider_message_id || null,
          errorMessage: r.error_message || null,
          category: r.category,
          timestamp: r.created_at
        }));
      } catch {
        logs = [];
      }
    } else {
      logs = NOTIFICATION_LOGS.filter((entry) => {
        if (filterChannel && entry.channel !== filterChannel) return false;
        if (filterStatus && entry.status !== filterStatus) return false;
        if (filterTenant && entry.tenantId !== filterTenant) return false;
        return true;
      }).slice(0, limit);
    }

    const summary = {
      total: logs.length,
      sent: logs.filter((l) => l.status === 'SENT').length,
      delivered: logs.filter((l) => l.status === 'DELIVERED').length,
      read: logs.filter((l) => l.status === 'READ').length,
      failed: logs.filter((l) => l.status === 'FAILED').length
    };

    res.json({ ok: true, logs, total: logs.length, summary, tenantId: resolveTid(req) });
  });

  router.post('/notifications/send-test', requireSuperAdmin, async (req, res) => {
    const {
      channel = 'WHATSAPP',
      recipient,
      recipientName,
      message,
      subject,
      target = 'CUSTOMER',
      templateName,
      templateLanguage
    } = req.body || {};

    const result = await dispatchNotificationMessage({
      sqliteDb,
      db,
      channel,
      target,
      tenantId: resolveTid(req),
      recipient,
      recipientName,
      subject,
      message,
      category: 'MANUAL_TEST_DISPATCH',
      templateName,
      templateLanguage
    });

    return res.status(result.httpStatus).json({
      ok: result.ok,
      ...(result.code ? { code: result.code } : {}),
      message: result.message,
      entry: result.entry
    });
  });

  router.post('/tenant/notify-customer', requireAuthSession, async (req, res) => {
    const callerTid = String(req.user?.tenant_id || req.user?.tid || '').trim();
    const isSuper = String(req.user?.role || '').toLowerCase() === 'super_admin';
    const requestedTid = String(req.body?.tenantId || '').trim();

    if (requestedTid && !isSuper && callerTid && requestedTid !== callerTid) {
      return res.status(403).json({
        ok: false,
        code: 'TENANT_FORBIDDEN',
        message: 'Cross-tenant notification dispatch is not permitted.'
      });
    }

    const effectiveTid = isSuper ? (requestedTid || callerTid || ROOT_TID) : (callerTid || ROOT_TID);
    const {
      customerName,
      customerPhone,
      customerEmail,
      channel: requestedChannel,
      businessName,
      operationType,
      referenceCode,
      message
    } = req.body || {};

    const channel = String(requestedChannel || (customerPhone ? 'WHATSAPP' : 'EMAIL')).trim().toUpperCase();
    const recipient = channel === 'EMAIL' ? customerEmail : (customerPhone || customerEmail);
    const textMsg = String(
      message ||
        `${businessName || 'SoftCode Business'}: Your ${operationType || 'order'} (${referenceCode || 'REF'}) has been updated.`
    ).trim();

    if (!recipient) {
      return res.status(400).json({
        ok: false,
        code: 'MISSING_RECIPIENT',
        message: 'customerPhone or customerEmail is required.'
      });
    }

    const result = await dispatchNotificationMessage({
      sqliteDb,
      db,
      channel,
      target: 'TENANT_CUSTOMER',
      tenantId: effectiveTid,
      recipient,
      recipientName: customerName || 'Valued Client',
      subject: `${businessName || 'Business'}: ${operationType || 'Service'} Update (${referenceCode || 'REF'})`,
      message: textMsg,
      category: 'TENANT_BUSINESS_OPERATION'
    });

    return res.status(result.httpStatus).json({
      ok: result.ok,
      ...(result.code ? { code: result.code } : {}),
      message: result.message,
      notification: result.entry
    });
  });

  router.post('/notifications/dispatch-whatsapp-reminders', requireAuthSession, async (req, res) => {
    try {
      const callerTid = String(req.user?.tenant_id || req.user?.tid || ROOT_TID).trim();
      const isSuper = String(req.user?.role || '').toLowerCase() === 'super_admin';
      const requestedTid = String(req.body?.tenantId || '').trim();
      if (requestedTid && !isSuper && requestedTid !== callerTid) {
        return res.status(403).json({
          ok: false,
          code: 'TENANT_FORBIDDEN',
          message: 'Cross-tenant reminder dispatch is forbidden.'
        });
      }
      const effectiveTid = isSuper ? (requestedTid || callerTid || ROOT_TID) : callerTid;

      const {
        reminders = [],
        templateType = 'gentle',
        customTemplate = '',
        schoolName = 'SoftCode Academy',
        templateName = ''
      } = req.body || {};

      if (!Array.isArray(reminders) || reminders.length === 0) {
        return res.status(400).json({ ok: false, code: 'EMPTY_REMINDERS', message: 'No student/parent records provided for dispatch.' });
      }
      if (reminders.length > 100) {
        return res.status(400).json({ ok: false, code: 'BATCH_LIMIT_EXCEEDED', message: 'Maximum 100 reminders per batch.' });
      }

      const batchId = `BATCH-WA-${Date.now()}`;
      const results = [];
      let sentCount = 0;
      let failedCount = 0;
      let notConfiguredCount = 0;

      for (const item of reminders) {
        const parentName = String(item.parentName || 'Respected Guardian').trim();
        const studentName = String(item.studentName || 'Student').trim();
        const amount = item.amount ? `PKR ${Number(item.amount).toLocaleString()}` : 'PKR 0';
        const dueDate = String(item.dueDate || new Date().toISOString().slice(0, 10)).trim();
        const agingDays = Number(item.agingDays || 15);
        const rawPhone = String(item.parentPhone || item.phone || '').trim();
        const phoneCheck = normalizePhoneE164(rawPhone);
        const paymentLink = `https://${String(schoolName).toLowerCase().replace(/[^a-z0-9]/g, '') || 'portal'}.softcode.app/pay?id=${encodeURIComponent(String(item.id || 'INV-101'))}`;

        let bodyText = '';
        if (templateType === 'gentle') {
          bodyText = `*Fee Payment Reminder - ${schoolName}*\n\nRespected *${parentName}*,\n\nGentle reminder regarding the outstanding tuition fee for *${studentName}* (${item.grade || 'Class 10'}).\n\nOutstanding Amount: ${amount}\nDue Date: ${dueDate}\nOverdue: ${agingDays} Days\nOnline Portal: ${paymentLink}`;
        } else if (templateType === 'urgent') {
          bodyText = `*URGENT FEE NOTICE - ${schoolName}*\n\nDear *${parentName}*,\n\nTuition fee for *${studentName}* (${amount}) is ${agingDays} days overdue (Due: ${dueDate}). Please settle promptly via ${paymentLink}.`;
        } else if (templateType === 'khata_hold') {
          bodyText = `*FINAL NOTICE / KHATA HOLD WARNING - ${schoolName}*\n\nAttention: *${parentName}*,\n\nRe: *${studentName}* (${amount}, ${agingDays}+ days overdue). Settle immediately: ${paymentLink}`;
        } else {
          bodyText = String(customTemplate || '')
            .replace(/\{parent_name\}/g, parentName)
            .replace(/\{student_name\}/g, studentName)
            .replace(/\{amount\}/g, amount)
            .replace(/\{due_date\}/g, dueDate)
            .replace(/\{aging_days\}/g, String(agingDays))
            .replace(/\{school_name\}/g, schoolName)
            .replace(/\{payment_link\}/g, paymentLink);
        }

        if (!phoneCheck.valid) {
          failedCount += 1;
          results.push({
            id: `notif-wa-invalid-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
            batchId,
            tenantId: effectiveTid,
            channel: 'WHATSAPP',
            target: 'PARENT_GUARDIAN',
            recipient: rawPhone,
            recipientName: `${parentName} (${studentName})`,
            subject: `WhatsApp Fee Reminder: ${studentName}`,
            message: bodyText,
            status: 'FAILED',
            provider: 'meta_whatsapp_cloud',
            errorMessage: phoneCheck.reason || 'Invalid guardian phone number.',
            studentId: item.id || null,
            amount: item.amount ?? null,
            timestamp: new Date().toISOString()
          });
          continue;
        }

        const whatsappDirectUrl = `https://wa.me/${phoneCheck.digits}?text=${encodeURIComponent(bodyText)}`;
        const dispatchRes = await dispatchNotificationMessage({
          sqliteDb,
          db,
          channel: 'WHATSAPP',
          target: 'PARENT_GUARDIAN',
          tenantId: effectiveTid,
          batchId,
          recipient: phoneCheck.e164,
          recipientName: `${parentName} (${studentName})`,
          subject: `WhatsApp Fee Reminder: ${studentName}`,
          message: bodyText,
          category: 'FEE_PAYMENT_REMINDER',
          templateName,
          whatsappUrl: whatsappDirectUrl,
          studentId: item.id || null,
          amount: item.amount ?? null
        });

        if (dispatchRes.ok) {
          sentCount += 1;
        } else {
          failedCount += 1;
          if (dispatchRes.code === 'PROVIDER_NOT_CONFIGURED') {
            notConfiguredCount += 1;
          }
        }
        if (dispatchRes.entry) {
          results.push(dispatchRes.entry);
        }
      }

      if (sentCount === 0 && notConfiguredCount === results.length) {
        return res.status(503).json({
          ok: false,
          code: 'PROVIDER_NOT_CONFIGURED',
          batchId,
          message: 'WhatsApp Cloud API is not configured. Configure WHATSAPP_CLOUD_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID.',
          totalProcessed: results.length,
          sentCount: 0,
          deliveredCount: 0,
          failedCount,
          reminders: results
        });
      }

      if (sentCount === 0) {
        return res.status(502).json({
          ok: false,
          code: 'PROVIDER_DELIVERY_FAILED',
          batchId,
          message: `All ${failedCount} WhatsApp reminders failed to deliver.`,
          totalProcessed: results.length,
          sentCount: 0,
          deliveredCount: 0,
          failedCount,
          reminders: results
        });
      }

      return res.json({
        ok: true,
        batchId,
        message: `Dispatched ${sentCount} WhatsApp reminder(s)${failedCount > 0 ? ` (${failedCount} failed)` : ''}.`,
        totalProcessed: results.length,
        sentCount,
        deliveredCount: sentCount,
        failedCount,
        reminders: results
      });
    } catch (error) {
      return res.status(500).json({ ok: false, code: 'DISPATCH_ERROR', message: error.message });
    }
  });

  // Meta WhatsApp Cloud API Webhook Verification (Challenge)
  router.get('/webhooks/whatsapp', (req, res) => {
    const mode = String(req.query?.['hub.mode'] || '').trim();
    const token = String(req.query?.['hub.verify_token'] || '').trim();
    const challenge = String(req.query?.['hub.challenge'] || '').trim();
    const expected = getSafeEnv('WHATSAPP_WEBHOOK_VERIFY_TOKEN');

    if (!expected) {
      return res.status(503).json({ ok: false, code: 'WEBHOOK_NOT_CONFIGURED', message: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN not configured.' });
    }
    if (
      mode === 'subscribe' &&
      token.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))
    ) {
      return res.status(200).type('text/plain').send(challenge);
    }
    return res.status(403).json({ ok: false, code: 'WEBHOOK_VERIFY_FAILED', message: 'Invalid verification token.' });
  });

  // Meta WhatsApp Cloud API Delivery Status Webhook (HMAC-SHA256 X-Hub-Signature-256)
  router.post('/webhooks/whatsapp', (req, res) => {
    const appSecret = getSafeEnv('WHATSAPP_APP_SECRET');
    if (!appSecret) {
      return res.status(503).json({ ok: false, code: 'WEBHOOK_NOT_CONFIGURED', message: 'WHATSAPP_APP_SECRET is not configured.' });
    }
    const sigHeader = String(req.headers['x-hub-signature-256'] || '');
    const rawPayload = Buffer.isBuffer(req.rawBody) ? req.rawBody : req.body;
    if (!verifyWhatsAppWebhookSignature(rawPayload, sigHeader, appSecret)) {
      return res.status(401).json({ ok: false, code: 'INVALID_WEBHOOK_SIGNATURE', message: 'WhatsApp webhook signature check failed.' });
    }

    const payload = typeof req.body === 'object' && req.body !== null ? req.body : {};
    const entries = Array.isArray(payload.entry) ? payload.entry : [];
    let updatedCount = 0;

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const ch of changes) {
        const statuses = Array.isArray(ch?.value?.statuses) ? ch.value.statuses : [];
        for (const st of statuses) {
          const msgId = String(st?.id || '').trim();
          const rawStatus = String(st?.status || '').trim().toLowerCase();
          if (!msgId || !rawStatus) continue;

          let mappedStatus = '';
          if (rawStatus === 'delivered') mappedStatus = 'DELIVERED';
          else if (rawStatus === 'read') mappedStatus = 'READ';
          else if (rawStatus === 'sent') mappedStatus = 'SENT';
          else if (rawStatus === 'failed') mappedStatus = 'FAILED';
          if (!mappedStatus) continue;

          const errMsg =
            mappedStatus === 'FAILED'
              ? String(st?.errors?.[0]?.message || st?.errors?.[0]?.title || 'WhatsApp delivery failure').slice(0, 350)
              : null;

          if (sqliteDb) {
            try {
              const info = sqliteDb
                .prepare(`
                  UPDATE platform_notification_logs
                  SET status = ?,
                      error_message = COALESCE(?, error_message)
                  WHERE provider_message_id = ?
                `)
                .run(mappedStatus, errMsg, msgId);
              if (info?.changes > 0) updatedCount += Number(info.changes);
            } catch {}
          }

          for (const log of NOTIFICATION_LOGS) {
            if (log.providerMessageId === msgId) {
              log.status = mappedStatus;
              if (errMsg) log.errorMessage = errMsg;
            }
          }
        }
      }
    }

    return res.json({ ok: true, received: true, updatedCount });
  });

  return router;
}
