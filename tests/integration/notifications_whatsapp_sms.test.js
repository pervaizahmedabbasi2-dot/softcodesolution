import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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

const savedEnv = {};
const ENV_KEYS = [
  'WHATSAPP_CLOUD_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_API_VERSION',
  'WHATSAPP_GRAPH_BASE_URL',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_FROM_NUMBER',
  'TWILIO_API_BASE_URL',
  'SMS_GATEWAY_URL',
  'SMS_API_KEY',
  'SMS_SENDER_ID',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM'
];

function clearProviderEnv() {
  for (const k of ENV_KEYS) {
    delete process.env[k];
  }
}

before(async () => {
  process.env.ARGON2_MEMORY_KB = process.env.ARGON2_MEMORY_KB || '16384';
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
  }
  clearProviderEnv();

  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step23-'));
  sqliteDbPath = path.join(tempDir, 'test_step23_notif.db');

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

test('Step 2.3: Provider readiness fails closed and unconfigured send-test returns 503 with persisted FAILED log (never fake DELIVERED)', async () => {
  clearProviderEnv();
  const superH = superAdminHeaders(runtime, { 'Content-Type': 'application/json' });

  const provRes = await fetch(`${baseUrl}/api/notifications/providers`, { headers: superH });
  assert.equal(provRes.status, 200);
  const provJson = await provRes.json();
  assert.equal(provJson.ok, true);
  assert.equal(provJson.providers.whatsapp.configured, false);
  assert.equal(provJson.providers.sms.configured, false);
  assert.equal(provJson.providers.email.configured, false);

  for (const [channel, recipient] of [
    ['WHATSAPP', '03001234567'],
    ['SMS', '+923211234567'],
    ['EMAIL', 'buyer@example.com']
  ]) {
    const res = await fetch(`${baseUrl}/api/notifications/send-test`, {
      method: 'POST',
      headers: superH,
      body: JSON.stringify({
        channel,
        recipient,
        recipientName: 'Unconfigured Check',
        message: `Verify ${channel} fails closed without env secrets`
      })
    });
    assert.equal(res.status, 503);
    const json = await res.json();
    assert.equal(json.ok, false);
    assert.equal(json.code, 'PROVIDER_NOT_CONFIGURED');
    assert.equal(json.entry.status, 'FAILED');
    assert.ok(json.entry.errorMessage);
  }

  const logsRes = await fetch(`${baseUrl}/api/notifications/logs`, { headers: superH });
  assert.equal(logsRes.status, 200);
  const logsJson = await logsRes.json();
  assert.equal(logsJson.ok, true);
  assert.equal(logsJson.logs.length, 3);
  assert.equal(logsJson.logs.every((l) => l.status === 'FAILED'), true);
});

test('Step 2.3: Real Meta WhatsApp Cloud API dispatch & signed X-Hub-Signature-256 webhook status progression', async () => {
  clearProviderEnv();
  const capturedCalls = [];
  const originalFetch = globalThis.fetch;

  process.env.WHATSAPP_CLOUD_ACCESS_TOKEN = 'wa_live_secret_token_test';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '9988776655';
  process.env.WHATSAPP_API_VERSION = 'v21.0';
  process.env.WHATSAPP_APP_SECRET = 'wa_app_secret_step23';
  process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'wa_verify_token_step23';

  globalThis.fetch = async (url, init) => {
    const urlStr = String(url);
    if (urlStr.startsWith('https://graph.facebook.com/')) {
      capturedCalls.push({ url: urlStr, headers: init?.headers, body: JSON.parse(init?.body || '{}') });
      return new Response(
        JSON.stringify({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.Step23MetaOK' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return originalFetch(url, init);
  };

  try {
    const superH = superAdminHeaders(runtime, { 'Content-Type': 'application/json' });
    const sendRes = await originalFetch(`${baseUrl}/api/notifications/send-test`, {
      method: 'POST',
      headers: superH,
      body: JSON.stringify({
        channel: 'WHATSAPP',
        recipient: '0300-7654321',
        recipientName: 'Haji Abdul',
        message: 'Your software license INV-2026-55 is active.'
      })
    });
    assert.equal(sendRes.status, 200);
    const sendJson = await sendRes.json();
    assert.equal(sendJson.ok, true);
    assert.equal(sendJson.entry.status, 'SENT');
    assert.equal(sendJson.entry.provider, 'meta_whatsapp_cloud');
    assert.equal(sendJson.entry.providerMessageId, 'wamid.Step23MetaOK');

    assert.equal(capturedCalls.length, 1);
    assert.equal(capturedCalls[0].url, 'https://graph.facebook.com/v21.0/9988776655/messages');
    assert.equal(capturedCalls[0].headers.Authorization, 'Bearer wa_live_secret_token_test');
    assert.equal(capturedCalls[0].body.to, '923007654321');
    assert.equal(capturedCalls[0].body.messaging_product, 'whatsapp');

    // Webhook GET verification challenge
    const badVerify = await originalFetch(`${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123`);
    assert.equal(badVerify.status, 403);
    const goodVerify = await originalFetch(`${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wa_verify_token_step23&hub.challenge=CHALLENGE_OK`);
    assert.equal(goodVerify.status, 200);
    assert.equal(await goodVerify.text(), 'CHALLENGE_OK');

    // Webhook POST signed delivery update (SENT -> DELIVERED)
    const hookBody = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.Step23MetaOK', status: 'delivered' }] } }] }]
    });
    const unsignedHook = await originalFetch(`${baseUrl}/api/webhooks/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) },
      body: hookBody
    });
    assert.equal(unsignedHook.status, 401);

    const sig = 'sha256=' + crypto.createHmac('sha256', 'wa_app_secret_step23').update(hookBody).digest('hex');
    const signedHook = await originalFetch(`${baseUrl}/api/webhooks/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body: hookBody
    });
    assert.equal(signedHook.status, 200);
    const signedJson = await signedHook.json();
    assert.equal(signedJson.updatedCount, 1);

    const logsRes = await originalFetch(`${baseUrl}/api/notifications/logs?channel=WHATSAPP&status=DELIVERED`, { headers: superH });
    const logsJson = await logsRes.json();
    assert.equal(logsJson.logs.some((l) => l.providerMessageId === 'wamid.Step23MetaOK' && l.status === 'DELIVERED'), true);
  } finally {
    globalThis.fetch = originalFetch;
    clearProviderEnv();
  }
});

test('Step 2.3: Real Twilio SMS dispatch succeeds on 201 and marks FAILED (502) on upstream error', async () => {
  clearProviderEnv();
  const originalFetch = globalThis.fetch;
  let shouldFailUpstream = false;

  process.env.TWILIO_ACCOUNT_SID = 'AC_STEP23_MOCK';
  process.env.TWILIO_AUTH_TOKEN = 'AUTH_STEP23_MOCK';
  process.env.TWILIO_FROM_NUMBER = '+15005550006';

  globalThis.fetch = async (url, init) => {
    const urlStr = String(url);
    if (urlStr.startsWith('https://api.twilio.com/')) {
      if (shouldFailUpstream) {
        return new Response(
          JSON.stringify({ code: 21211, message: 'The To number is not a valid phone number.' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      assert.equal(urlStr, 'https://api.twilio.com/2010-04-01/Accounts/AC_STEP23_MOCK/Messages.json');
      assert.ok(String(init?.headers?.Authorization || '').startsWith('Basic '));
      return new Response(
        JSON.stringify({ sid: 'SM_STEP23_TXN_1', status: 'queued' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return originalFetch(url, init);
  };

  try {
    const superH = superAdminHeaders(runtime, { 'Content-Type': 'application/json' });
    const okRes = await originalFetch(`${baseUrl}/api/notifications/send-test`, {
      method: 'POST',
      headers: superH,
      body: JSON.stringify({ channel: 'SMS', recipient: '03211122334', message: 'OTP 8842' })
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.ok, true);
    assert.equal(okJson.entry.status, 'SENT');
    assert.equal(okJson.entry.provider, 'twilio_sms');
    assert.equal(okJson.entry.providerMessageId, 'SM_STEP23_TXN_1');

    shouldFailUpstream = true;
    const errRes = await originalFetch(`${baseUrl}/api/notifications/send-test`, {
      method: 'POST',
      headers: superH,
      body: JSON.stringify({ channel: 'SMS', recipient: '03211122334', message: 'OTP fail test' })
    });
    assert.equal(errRes.status, 502);
    const errJson = await errRes.json();
    assert.equal(errJson.ok, false);
    assert.equal(errJson.code, 'PROVIDER_DELIVERY_FAILED');
    assert.equal(errJson.entry.status, 'FAILED');
    assert.match(errJson.entry.errorMessage, /not a valid phone number/i);
  } finally {
    globalThis.fetch = originalFetch;
    clearProviderEnv();
  }
});

test('Step 2.3: Tenant customer notification enforces tenant isolation (403) and batch WhatsApp reminders report accurate sent vs failed counts', async () => {
  clearProviderEnv();
  const originalFetch = globalThis.fetch;
  process.env.WHATSAPP_CLOUD_ACCESS_TOKEN = 'wa_batch_token_23';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '5544332211';

  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://graph.facebook.com/')) {
      const payload = JSON.parse(init?.body || '{}');
      if (payload.to === '923009999999') {
        return new Response(
          JSON.stringify({ error: { message: 'Recipient phone not on WhatsApp' } }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ messaging_product: 'whatsapp', messages: [{ id: `wamid.${payload.to}` }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return originalFetch(url, init);
  };

  try {
    const tenantH = authHeaders(runtime, { tenantId: 'tenant-school-23', role: 'owner', extra: { 'Content-Type': 'application/json' } });

    // Cross-tenant override rejected
    const crossRes = await originalFetch(`${baseUrl}/api/tenant/notify-customer`, {
      method: 'POST',
      headers: tenantH,
      body: JSON.stringify({
        tenantId: 'tenant-other-99',
        customerPhone: '03001112233',
        businessName: 'School A',
        operationType: 'Fee',
        referenceCode: 'FEE-1'
      })
    });
    assert.equal(crossRes.status, 403);

    // Same-tenant notify succeeds
    const ownRes = await originalFetch(`${baseUrl}/api/tenant/notify-customer`, {
      method: 'POST',
      headers: tenantH,
      body: JSON.stringify({
        customerPhone: '03001112233',
        customerName: 'Usman',
        businessName: 'School A',
        operationType: 'Fee Receipt',
        referenceCode: 'FEE-100'
      })
    });
    assert.equal(ownRes.status, 200);
    const ownJson = await ownRes.json();
    assert.equal(ownJson.ok, true);
    assert.equal(ownJson.notification.tenantId, 'tenant-school-23');
    assert.equal(ownJson.notification.status, 'SENT');

    // Mixed batch reminder (1 succeeds, 1 upstream rejects, 1 invalid phone)
    const batchRes = await originalFetch(`${baseUrl}/api/notifications/dispatch-whatsapp-reminders`, {
      method: 'POST',
      headers: tenantH,
      body: JSON.stringify({
        schoolName: 'Bright Future Academy',
        templateType: 'gentle',
        reminders: [
          { id: 'STU-1', parentName: 'Parent One', studentName: 'Ali', parentPhone: '03001112222', amount: 4500 },
          { id: 'STU-2', parentName: 'Parent Two', studentName: 'Bilal', parentPhone: '03009999999', amount: 5000 },
          { id: 'STU-3', parentName: 'Parent Three', studentName: 'Zain', parentPhone: 'bad', amount: 3000 }
        ]
      })
    });
    assert.equal(batchRes.status, 200);
    const batchJson = await batchRes.json();
    assert.equal(batchJson.ok, true);
    assert.equal(batchJson.totalProcessed, 3);
    assert.equal(batchJson.sentCount, 1);
    assert.equal(batchJson.failedCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearProviderEnv();
  }
});
