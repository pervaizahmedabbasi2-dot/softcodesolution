import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createApp } from '../../server.js';
import { authHeaders, superAdminHeaders } from '../helpers/auth_test_helper.js';
import {
  createMediaStorageAdapter,
  generateS3PresignedUrl,
  generateGcsV4SignedUrl,
  normalizeMediaObjectKey
} from '../../backend/ops/media_storage.js';
import { evaluateDeploymentReadiness } from '../../backend/ops/deployment_readiness.js';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve('.');

const VALID_1PX_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const VALID_1PX_PNG_DATA_URI = `data:image/png;base64,${VALID_1PX_PNG_BASE64}`;

let tempDir;
let sqliteDbPath;
let mediaDir;
let runtime;
let server;
let baseUrl;
let prevEnv = {};

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-step-s2-'));
  sqliteDbPath = path.join(tempDir, 'step_s2_test.db');
  mediaDir = path.join(tempDir, 'media_vault');

  prevEnv = {
    MEDIA_STORAGE_PROVIDER: process.env.MEDIA_STORAGE_PROVIDER,
    MEDIA_STORAGE_LOCAL_DIR: process.env.MEDIA_STORAGE_LOCAL_DIR,
    SCS_OFFLOAD_PAYMENT_PROOFS: process.env.SCS_OFFLOAD_PAYMENT_PROOFS,
    ARGON2_MEMORY_KB: process.env.ARGON2_MEMORY_KB
  };
  process.env.MEDIA_STORAGE_PROVIDER = 'local';
  process.env.MEDIA_STORAGE_LOCAL_DIR = mediaDir;
  process.env.SCS_OFFLOAD_PAYMENT_PROOFS = 'true';
  process.env.ARGON2_MEMORY_KB = '8192';

  runtime = createApp({
    sqliteDbPath,
    disableFirebase: true,
    disableFrontendBuild: true,
    disableBackgroundSync: true,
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
  if (runtime) {
    runtime.close();
  }
  for (const [k, v] of Object.entries(prevEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Step S2 MediaStorageAdapter: local round-trip, key traversal guard, S3 SigV4 & GCS V4 signed URLs', async () => {
  assert.equal(normalizeMediaObjectKey('../secret.txt'), '');
  assert.equal(normalizeMediaObjectKey('recordings\\t1\\bad.webm'), '');
  assert.equal(normalizeMediaObjectKey('scs-media://payment-proofs/t1/PGTX-1.png'), 'payment-proofs/t1/PGTX-1.png');

  const localAdapter = createMediaStorageAdapter({
    env: { MEDIA_STORAGE_PROVIDER: 'local', MEDIA_STORAGE_LOCAL_DIR: mediaDir }
  });
  const key = localAdapter.buildRecordingKey('tenant-s2', 'REC-TEST.webm');
  const payload = Buffer.from('WEBMDUMMYMEDIA0123456789');
  const putRes = await localAdapter.putObject({ key, buffer: payload, contentType: 'video/webm', namespace: 'recordings' });
  assert.equal(putRes.ok, true);
  assert.equal(putRes.storageProvider, 'local_vault');

  const headRes = await localAdapter.headObject({ key, namespace: 'recordings' });
  assert.equal(headRes.exists, true);
  assert.equal(headRes.sizeBytes, payload.length);

  const readRes = await localAdapter.readObjectBuffer({ key, namespace: 'recordings' });
  assert.deepEqual(readRes.buffer, payload);

  const delRes = await localAdapter.deleteObject({ key, namespace: 'recordings' });
  assert.equal(delRes.ok, true);
  const headAfter = await localAdapter.headObject({ key, namespace: 'recordings' });
  assert.equal(headAfter.exists, false);

  // S3 SigV4 URL generation + validation
  const s3Url = generateS3PresignedUrl({
    method: 'GET',
    bucket: 'scs-prod-media',
    key: 'recordings/tenant-s2/REC-TEST.webm',
    region: 'ap-south-1',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    expiresSec: 600,
    downloadFilename: 'lecture.webm'
  });
  assert.match(s3Url, /^https:\/\/scs-prod-media\.s3\.ap-south-1\.amazonaws\.com\/recordings\/tenant-s2\/REC-TEST\.webm\?/);
  assert.match(s3Url, /X-Amz-Algorithm=AWS4-HMAC-SHA256/);
  assert.match(s3Url, /X-Amz-Signature=[0-9a-f]{64}/);

  // GCS V4 Signed URL with generated ephemeral RSA keypair
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' }
  });
  const gcsUrl = generateGcsV4SignedUrl({
    method: 'GET',
    bucket: 'scs-gcs-media',
    key: 'payment-proofs/tenant-s2/PGTX-99.png',
    clientEmail: 'storage-signer@softcode-prod.iam.gserviceaccount.com',
    privateKey,
    expiresSec: 300
  });
  assert.match(gcsUrl, /^https:\/\/storage\.googleapis\.com\/scs-gcs-media\/payment-proofs\/tenant-s2\/PGTX-99\.png\?/);
  assert.match(gcsUrl, /X-Goog-Algorithm=GOOG4-RSA-SHA256/);
  assert.match(gcsUrl, /X-Goog-Signature=[0-9a-f]+/);

  // Broken cloud config returns status: 'missing'
  const brokenS3 = createMediaStorageAdapter({ env: { MEDIA_STORAGE_PROVIDER: 's3' } });
  const brokenDiag = brokenS3.validateConfig();
  assert.equal(brokenDiag.status, 'missing');
  assert.equal(brokenDiag.configured, false);
});

test('Step S2 School Media: Live recording upload/stream/delete & Fee proof screenshot offload via MediaStorageAdapter', async () => {
  const tid = 'tenant-s2-media';
  const ownerHdrs = {
    ...authHeaders(runtime, { tenantId: tid, role: 'owner', email: 'owner@s2media.test' }),
    'x-branch-id': 'BR-LHR-01',
    'x-wing-id': 'WNG-LHR-SR'
  };

  // 1. Live Class recording upload -> stored under tenant-scoped key + streamed via ?mt= + deleted
  const recBytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x86, 0x81, 0x01, 0x55, 0x66]);
  const upRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/upload?title=${encodeURIComponent('Physics Ch1')}`, {
    method: 'POST',
    headers: {
      ...ownerHdrs,
      'Content-Type': 'video/webm'
    },
    body: recBytes
  });
  assert.equal(upRes.status, 201);
  const upData = await upRes.json();
  assert.equal(upData.ok, true);
  assert.equal(upData.storageSummary.storageDriver, 'local');
  assert.ok(upData.recording.playableUrl.includes('?mt='));

  const dbRecRow = runtime.sqliteDb
    .prepare('SELECT id, file_path, storage_provider FROM local_school_live_recordings WHERE id = ?')
    .get(upData.recording.id);
  assert.ok(dbRecRow.file_path.startsWith(`recordings/${tid}/`), `expected tenant-scoped key, got ${dbRecRow.file_path}`);

  const playRes = await fetch(`${baseUrl}${upData.recording.playableUrl}`);
  assert.equal(playRes.status, 200);
  const streamedBuf = Buffer.from(await playRes.arrayBuffer());
  assert.deepEqual(streamedBuf, recBytes);

  const delRecRes = await fetch(`${baseUrl}/api/school/live-classes/recordings/${upData.recording.id}`, {
    method: 'DELETE',
    headers: ownerHdrs
  });
  assert.equal(delRecRes.status, 200);
  const playAfterDel = await fetch(`${baseUrl}${upData.recording.playableUrl}`);
  assert.equal(playAfterDel.status, 404);

  // 2. Fee Payment Proof Screenshot offload (scs-media:// in SQLite -> signed /proof?pt= endpoint -> binary PNG -> delete cleanup)
  const gwRes = await fetch(`${baseUrl}/api/school/payment-gateways`, { headers: ownerHdrs });
  assert.equal(gwRes.status, 200);
  const gwJson = await gwRes.json();
  const slipGateway = gwJson.gateways.find((g) => g.verificationMode === 'slip_review') || gwJson.gateways[0];
  assert.ok(slipGateway);

  const txnRes = await fetch(`${baseUrl}/api/school/payment-transactions`, {
    method: 'POST',
    headers: { ...ownerHdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gatewayId: slipGateway.id,
      studentName: 'Ayesha Siddiqui',
      rollNo: 'S2-88',
      grade: 'Grade 8',
      challanNo: 'CH-S2-88',
      baseAmount: 14500,
      proofReference: 'TRX-S2-9910',
      proofScreenshot: VALID_1PX_PNG_DATA_URI
    })
  });
  assert.equal(txnRes.status, 201);
  const txnData = await txnRes.json();
  assert.equal(txnData.ok, true);
  assert.ok(txnData.transaction.proofStorageKey.startsWith(`payment-proofs/${tid}/${txnData.transaction.id}.png`));
  assert.ok(txnData.transaction.proofScreenshot.startsWith(`/api/school/payment-transactions/${txnData.transaction.id}/proof?pt=`));

  const dbTxnRow = runtime.sqliteDb
    .prepare('SELECT proof_screenshot FROM local_school_payment_transactions WHERE id = ?')
    .get(txnData.transaction.id);
  assert.equal(dbTxnRow.proof_screenshot, `scs-media://payment-proofs/${tid}/${txnData.transaction.id}.png`);

  // Authorized retrieval via signed ?pt= token
  const proofRes = await fetch(`${baseUrl}${txnData.transaction.proofScreenshot}`);
  assert.equal(proofRes.status, 200);
  assert.equal(proofRes.headers.get('content-type'), 'image/png');
  const proofBytes = Buffer.from(await proofRes.arrayBuffer());
  assert.deepEqual(proofBytes, Buffer.from(VALID_1PX_PNG_BASE64, 'base64'));

  // Teachers cannot fetch student proof images
  const teacherHdrs = authHeaders(runtime, { tenantId: tid, role: 'teacher', email: 'teacher@s2media.test' });
  const teacherProof = await fetch(`${baseUrl}/api/school/payment-transactions/${txnData.transaction.id}/proof`, { headers: teacherHdrs });
  assert.equal(teacherProof.status, 403);

  // Delete cleans up stored media file
  const delTxnRes = await fetch(`${baseUrl}/api/school/payment-transactions/${txnData.transaction.id}`, {
    method: 'DELETE',
    headers: ownerHdrs
  });
  assert.equal(delTxnRes.status, 200);
  const proofAfterDel = await fetch(`${baseUrl}${txnData.transaction.proofScreenshot}`);
  assert.equal(proofAfterDel.status, 404);
});

test('Step S2 SuperAdmin Deployment Readiness & PostgreSQL Preflight CLI', async () => {
  const unauth = await fetch(`${baseUrl}/api/superadmin/deployment-readiness`);
  assert.equal(unauth.status, 401);

  const nonSaHdrs = authHeaders(runtime, { tenantId: 'tenant-s2-media', role: 'owner' });
  const nonSa = await fetch(`${baseUrl}/api/superadmin/deployment-readiness`, { headers: nonSaHdrs });
  assert.equal(nonSa.status, 403);

  const saHdrs = superAdminHeaders(runtime.sqliteDb);
  const res = await fetch(`${baseUrl}/api/superadmin/deployment-readiness`, { headers: saHdrs });
  assert.equal(res.status, 200);
  const report = await res.json();
  assert.equal(report.ok, true);
  assert.equal(report.checks.length, 7);
  assert.ok(['ready', 'warning', 'missing'].includes(report.overallStatus));
  const checkIds = report.checks.map((c) => c.id);
  for (const expectedId of [
    'environment_secrets',
    'database_postgres',
    'media_storage',
    'payment_gateways',
    'messaging_providers',
    'live_classes_media',
    'hosting_origins'
  ]) {
    assert.ok(checkIds.includes(expectedId), `missing readiness check: ${expectedId}`);
  }

  // Truthful evaluator check when full production keys ARE supplied
  const prodReport = evaluateDeploymentReadiness({
    rootDir: ROOT,
    sqliteDb: runtime.sqliteDb,
    env: {
      NODE_ENV: 'production',
      SCS_REQUIRE_STRICT_SECRETS: 'true',
      SCS_VAULT_MASTER_KEY: 'a'.repeat(32),
      SCS_BLIND_INDEX_KEY: 'b'.repeat(32),
      SCS_SESSION_SECRET: 'c'.repeat(32),
      DATABASE_URL: 'postgres://user:pass@10.0.0.10:5432/softcode',
      PGSSLMODE: 'require',
      MEDIA_STORAGE_PROVIDER: 's3',
      MEDIA_STORAGE_BUCKET: 'softcode-prod',
      MEDIA_STORAGE_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      MEDIA_STORAGE_SECRET_ACCESS_KEY: 'SECRETEXAMPLE',
      STRIPE_SECRET_KEY: 'sk_live_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      WHATSAPP_CLOUD_ACCESS_TOKEN: 'wa_tok',
      WHATSAPP_PHONE_NUMBER_ID: '123456',
      LIVEKIT_URL: 'wss://lk.example.com',
      LIVEKIT_API_KEY: 'lk_key',
      LIVEKIT_API_SECRET: 'lk_sec',
      LIVE_TURN_URL: 'turn:turn.example.com:3478',
      LIVE_TURN_USER: 'u',
      LIVE_TURN_PASS: 'p',
      SCS_PUBLIC_APP_URL: 'https://school.example.com',
      CORS_ALLOWED_ORIGINS: 'https://school.example.com',
      SCS_FORCE_HTTPS: 'true'
    }
  });
  assert.equal(prodReport.overallStatus, 'ready');
  assert.equal(prodReport.readyForProduction, true);
  assert.equal(prodReport.counts.green, 7);

  // Preflight CLI script passes in default dev mode and inspects core schemas
  const { stdout } = await execFileAsync('node', ['scripts/verify-postgres-readiness.mjs', '--json'], { cwd: ROOT });
  const cliReport = JSON.parse(stdout);
  assert.equal(cliReport.ok, true);
  assert.equal(cliReport.schemas.schemasOk, true);
  assert.ok(cliReport.schemas.totalSqlFiles >= 35);
});
