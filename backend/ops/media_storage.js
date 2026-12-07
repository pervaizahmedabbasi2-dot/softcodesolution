import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MEDIA_URI_PREFIX = 'scs-media://';
const VALID_PROVIDERS = new Set(['local', 'gcs', 's3']);

function safeEnv(env, key) {
  return String((env && env[key]) ?? '').trim();
}

function clampTtl(raw, fallback = 900) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(60, Math.min(86400, Math.floor(n)));
}

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function encodeS3Path(key) {
  return String(key || '')
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeRfc3986(seg))
    .join('/');
}

function formatAmzDate(date = new Date()) {
  const iso = date.toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  const dateStamp = iso.slice(0, 10).replace(/-/g, '');
  const timeStamp = iso.slice(11, 19).replace(/:/g, '');
  return {
    dateStamp,
    amzDate: `${dateStamp}T${timeStamp}Z`
  };
}

function hmacSha256(key, data, encoding) {
  const h = crypto.createHmac('sha256', key).update(data, 'utf8');
  return encoding ? h.digest(encoding) : h.digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function sanitizeStorageSegment(raw, fallback = 'default', maxLen = 96) {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, maxLen);
  return clean || fallback;
}

export function normalizeMediaObjectKey(rawKey) {
  const raw = String(rawKey || '').trim();
  if (!raw || raw.includes('\0') || raw.includes('\\')) return '';
  const stripped = raw.startsWith(MEDIA_URI_PREFIX) ? raw.slice(MEDIA_URI_PREFIX.length) : raw;
  const parts = stripped.split('/').filter((s) => s.length > 0);
  if (parts.length === 0) return '';
  for (const part of parts) {
    if (part === '.' || part === '..') return '';
    if (!/^[a-zA-Z0-9._-]+$/.test(part)) return '';
  }
  return parts.join('/');
}

export function isMediaStorageUri(raw) {
  return String(raw || '').trim().startsWith(MEDIA_URI_PREFIX);
}

export function parseMediaStorageUri(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed.startsWith(MEDIA_URI_PREFIX)) return '';
  return normalizeMediaObjectKey(trimmed.slice(MEDIA_URI_PREFIX.length));
}

export function formatMediaStorageUri(key) {
  const norm = normalizeMediaObjectKey(key);
  return norm ? `${MEDIA_URI_PREFIX}${norm}` : '';
}

export function resolveMediaProvider(rawProvider) {
  const clean = String(rawProvider || 'local').trim().toLowerCase();
  if (clean === 'local_vault' || clean === 'cloud_server_vault' || clean === '') return 'local';
  if (VALID_PROVIDERS.has(clean)) return clean;
  return 'local';
}

export function parseGcsCredentials(env = process.env) {
  let clientEmail = safeEnv(env, 'GCS_CLIENT_EMAIL') || safeEnv(env, 'MEDIA_STORAGE_GCS_CLIENT_EMAIL');
  let privateKey = safeEnv(env, 'GCS_PRIVATE_KEY') || safeEnv(env, 'MEDIA_STORAGE_GCS_PRIVATE_KEY');
  const rawJson = safeEnv(env, 'GCS_SERVICE_ACCOUNT_JSON');

  if ((!clientEmail || !privateKey) && rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (!clientEmail && parsed?.client_email) clientEmail = String(parsed.client_email).trim();
      if (!privateKey && parsed?.private_key) privateKey = String(parsed.private_key).trim();
    } catch {}
  }

  if (privateKey) {
    privateKey = privateKey.replace(/\\n/g, '\n');
  }
  const accessToken = safeEnv(env, 'GCS_ACCESS_TOKEN');
  return { clientEmail, privateKey, accessToken };
}

export function generateS3PresignedUrl({
  method = 'GET',
  bucket,
  key,
  region = 'us-east-1',
  endpoint = '',
  forcePathStyle = false,
  accessKeyId,
  secretAccessKey,
  expiresSec = 900,
  downloadFilename = '',
  now = new Date()
}) {
  const normMethod = String(method || 'GET').toUpperCase();
  const normKey = normalizeMediaObjectKey(key);
  if (!bucket || !normKey || !accessKeyId || !secretAccessKey) {
    throw new Error('S3_SIGN_MISSING_PARAMS');
  }

  const resolvedRegion = String(region || 'us-east-1').trim() || 'us-east-1';
  const ttl = clampTtl(expiresSec, 900);
  const { dateStamp, amzDate } = formatAmzDate(now);
  const credentialScope = `${dateStamp}/${resolvedRegion}/s3/aws4_request`;

  let scheme = 'https';
  let hostHeader = '';
  let basePath = '';

  const trimmedEndpoint = String(endpoint || '').trim();
  if (trimmedEndpoint) {
    const u = new URL(trimmedEndpoint.includes('://') ? trimmedEndpoint : `https://${trimmedEndpoint}`);
    scheme = u.protocol.replace(':', '') || 'https';
    const pathStyle = forcePathStyle || u.hostname !== 's3.amazonaws.com';
    const cleanBase = u.pathname.replace(/\/+$/, '');
    if (pathStyle) {
      hostHeader = u.host;
      basePath = `${cleanBase}/${encodeRfc3986(bucket)}`;
    } else {
      hostHeader = `${bucket}.${u.host}`;
      basePath = cleanBase;
    }
  } else if (forcePathStyle || bucket.includes('.')) {
    hostHeader = `s3.${resolvedRegion}.amazonaws.com`;
    basePath = `/${encodeRfc3986(bucket)}`;
  } else {
    hostHeader = `${bucket}.s3.${resolvedRegion}.amazonaws.com`;
    basePath = '';
  }

  const canonicalUri = `${basePath}/${encodeS3Path(normKey)}`.replace(/\/{2,}/g, '/');

  const queryEntries = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(ttl)],
    ['X-Amz-SignedHeaders', 'host']
  ];
  if (normMethod === 'GET' && downloadFilename) {
    const safeName = String(downloadFilename).replace(/[\r\n"\\/:*?<>|]+/g, '_').slice(0, 120) || 'download.bin';
    queryEntries.push(['response-content-disposition', `attachment; filename="${safeName}"`]);
  }
  queryEntries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const canonicalQuery = queryEntries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `host:${hostHeader}\n`;
  const canonicalRequest = `${normMethod}\n${canonicalUri}\n${canonicalQuery}\n${canonicalHeaders}\nhost\nUNSIGNED-PAYLOAD`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${sha256Hex(canonicalRequest)}`;

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, resolvedRegion);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign, 'hex');

  return `${scheme}://${hostHeader}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export function generateGcsV4SignedUrl({
  method = 'GET',
  bucket,
  key,
  clientEmail,
  privateKey,
  endpoint = 'https://storage.googleapis.com',
  expiresSec = 900,
  downloadFilename = '',
  now = new Date()
}) {
  const normMethod = String(method || 'GET').toUpperCase();
  const normKey = normalizeMediaObjectKey(key);
  if (!bucket || !normKey || !clientEmail || !privateKey) {
    throw new Error('GCS_SIGN_MISSING_PARAMS');
  }

  const ttl = clampTtl(expiresSec, 900);
  const { dateStamp, amzDate } = formatAmzDate(now);
  const credentialScope = `${dateStamp}/auto/storage/goog4_request`;
  const parsedEndpoint = new URL(String(endpoint || 'https://storage.googleapis.com').trim());
  const hostHeader = parsedEndpoint.host;
  const origin = `${parsedEndpoint.protocol}//${parsedEndpoint.host}`;
  const canonicalUri = `/${encodeRfc3986(bucket)}/${encodeS3Path(normKey)}`;

  const queryEntries = [
    ['X-Goog-Algorithm', 'GOOG4-RSA-SHA256'],
    ['X-Goog-Credential', `${clientEmail}/${credentialScope}`],
    ['X-Goog-Date', amzDate],
    ['X-Goog-Expires', String(ttl)],
    ['X-Goog-SignedHeaders', 'host']
  ];
  if (normMethod === 'GET' && downloadFilename) {
    const safeName = String(downloadFilename).replace(/[\r\n"\\/:*?<>|]+/g, '_').slice(0, 120) || 'download.bin';
    queryEntries.push(['response-content-disposition', `attachment; filename="${safeName}"`]);
  }
  queryEntries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const canonicalQuery = queryEntries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `host:${hostHeader}\n`;
  const canonicalRequest = `${normMethod}\n${canonicalUri}\n${canonicalQuery}\n${canonicalHeaders}\nhost\nUNSIGNED-PAYLOAD`;
  const stringToSign = `GOOG4-RSA-SHA256\n${amzDate}\n${credentialScope}\n${sha256Hex(canonicalRequest)}`;

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(stringToSign, 'utf8');
  const signature = signer.sign(privateKey, 'hex');

  return `${origin}${canonicalUri}?${canonicalQuery}&X-Goog-Signature=${signature}`;
}

export function createMediaStorageAdapter(options = {}) {
  const env = options.env || process.env;
  const rootDir = path.resolve(options.rootDir || process.cwd());
  const provider = resolveMediaProvider(options.provider ?? safeEnv(env, 'MEDIA_STORAGE_PROVIDER'));
  const bucket = String(
    options.bucket ??
    (safeEnv(env, 'MEDIA_STORAGE_BUCKET') || safeEnv(env, 'GCS_BUCKET') || safeEnv(env, 'S3_BUCKET'))
  ).trim();
  const keyPrefix = normalizeMediaObjectKey(options.keyPrefix ?? safeEnv(env, 'MEDIA_STORAGE_PREFIX'));
  const region = String(options.region ?? (safeEnv(env, 'MEDIA_STORAGE_REGION') || safeEnv(env, 'AWS_REGION') || 'us-east-1')).trim() || 'us-east-1';
  const endpoint = String(options.endpoint ?? safeEnv(env, 'MEDIA_STORAGE_ENDPOINT')).trim();
  const forcePathStyle = options.forcePathStyle !== undefined
    ? Boolean(options.forcePathStyle)
    : safeEnv(env, 'MEDIA_STORAGE_FORCE_PATH_STYLE').toLowerCase() === 'true';
  const accessKeyId = String(options.accessKeyId ?? (safeEnv(env, 'MEDIA_STORAGE_ACCESS_KEY_ID') || safeEnv(env, 'AWS_ACCESS_KEY_ID'))).trim();
  const secretAccessKey = String(options.secretAccessKey ?? (safeEnv(env, 'MEDIA_STORAGE_SECRET_ACCESS_KEY') || safeEnv(env, 'AWS_SECRET_ACCESS_KEY'))).trim();
  const signedUrlTtlSec = clampTtl(options.signedUrlTtlSec ?? safeEnv(env, 'MEDIA_STORAGE_SIGNED_URL_TTL_SEC'), 900);
  const gcsEndpoint = String(options.gcsEndpoint ?? (safeEnv(env, 'GCS_ENDPOINT') || 'https://storage.googleapis.com')).trim();
  const gcsCreds = {
    clientEmail: options.gcsClientEmail ?? parseGcsCredentials(env).clientEmail,
    privateKey: options.gcsPrivateKey ?? parseGcsCredentials(env).privateKey,
    accessToken: options.gcsAccessToken ?? parseGcsCredentials(env).accessToken
  };

  const localBaseOverride = safeEnv(env, 'MEDIA_STORAGE_LOCAL_DIR') || options.localBaseDir || '';
  const localRecordingsDir = options.recordingsDir
    ? path.resolve(options.recordingsDir)
    : (localBaseOverride
      ? path.resolve(localBaseOverride, 'recordings_vault')
      : path.resolve(rootDir, 'backend', 'school_business', 'recordings_vault'));
  const localProofsDir = options.proofsDir
    ? path.resolve(options.proofsDir)
    : (localBaseOverride
      ? path.resolve(localBaseOverride, 'proof_vault')
      : path.resolve(rootDir, 'backend', 'school_business', 'proof_vault'));
  const localGenericDir = localBaseOverride
    ? path.resolve(localBaseOverride)
    : path.resolve(rootDir, 'backend', 'school_business', 'media_vault');

  const offloadPaymentProofs = options.offloadPaymentProofs !== undefined
    ? Boolean(options.offloadPaymentProofs)
    : (provider !== 'local' || safeEnv(env, 'SCS_OFFLOAD_PAYMENT_PROOFS').toLowerCase() === 'true');

  let cachedGcsToken = null;

  const isCloudProvider = () => provider === 'gcs' || provider === 's3';

  const applyPrefix = (rawKey) => {
    const clean = normalizeMediaObjectKey(rawKey);
    if (!clean) return '';
    if (!keyPrefix) return clean;
    if (clean === keyPrefix || clean.startsWith(`${keyPrefix}/`)) return clean;
    return `${keyPrefix}/${clean}`;
  };

  const resolveLocalBaseForNamespace = (namespace = '') => {
    const ns = String(namespace || '').toLowerCase();
    if (ns === 'recordings' || ns === 'recordings_vault') return localRecordingsDir;
    if (ns === 'payment-proofs' || ns === 'proof_vault' || ns === 'proofs') return localProofsDir;
    return localGenericDir;
  };

  const resolveLocalPath = (rawKey, namespace = '') => {
    const norm = normalizeMediaObjectKey(rawKey);
    if (!norm) return '';
    let baseDir = resolveLocalBaseForNamespace(namespace);
    let relativeKey = norm;

    if (!namespace) {
      if (norm.startsWith('recordings/')) {
        baseDir = localRecordingsDir;
        relativeKey = norm.slice('recordings/'.length);
      } else if (norm.startsWith('payment-proofs/')) {
        baseDir = localProofsDir;
        relativeKey = norm.slice('payment-proofs/'.length);
      }
    } else if (namespace === 'recordings' && norm.startsWith('recordings/')) {
      relativeKey = norm.slice('recordings/'.length);
    } else if (namespace === 'payment-proofs' && norm.startsWith('payment-proofs/')) {
      relativeKey = norm.slice('payment-proofs/'.length);
    }

    const resolved = path.resolve(baseDir, relativeKey);
    if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) return '';
    return resolved;
  };

  const buildRecordingKey = (tenantId, filename) => {
    const tid = sanitizeStorageSegment(tenantId, 'tenant', 64);
    const file = sanitizeStorageSegment(filename, 'recording.webm', 120);
    return `recordings/${tid}/${file}`;
  };

  const buildPaymentProofKey = (tenantId, txnId, ext = 'png') => {
    const tid = sanitizeStorageSegment(tenantId, 'tenant', 64);
    const id = sanitizeStorageSegment(txnId, `proof_${Date.now()}`, 80);
    const cleanExt = sanitizeStorageSegment(ext, 'png', 10).toLowerCase();
    return `payment-proofs/${tid}/${id}.${cleanExt}`;
  };

  const validateConfig = () => {
    if (provider === 'local') {
      return {
        provider,
        configured: true,
        status: 'warning',
        readyForProduction: false,
        reason: 'Using local disk storage (dev/offline mode). Set MEDIA_STORAGE_PROVIDER=gcs or s3 with bucket credentials for multi-instance production.'
      };
    }

    const missing = [];
    if (!bucket) missing.push('MEDIA_STORAGE_BUCKET');

    if (provider === 's3') {
      if (!accessKeyId) missing.push('MEDIA_STORAGE_ACCESS_KEY_ID');
      if (!secretAccessKey) missing.push('MEDIA_STORAGE_SECRET_ACCESS_KEY');
      if (missing.length > 0) {
        return {
          provider,
          configured: false,
          status: 'missing',
          readyForProduction: false,
          missingKeys: missing,
          reason: `S3 storage selected but missing required env vars: ${missing.join(', ')}`
        };
      }
      return {
        provider,
        configured: true,
        status: 'ready',
        readyForProduction: true,
        missingKeys: [],
        reason: `S3-compatible object storage ready (bucket=${bucket}, region=${region}).`
      };
    }

    if (provider === 'gcs') {
      const hasSigner = Boolean(gcsCreds.clientEmail && gcsCreds.privateKey);
      if (!hasSigner && !gcsCreds.accessToken) {
        missing.push('GCS_CLIENT_EMAIL', 'GCS_PRIVATE_KEY');
      }
      if (missing.length > 0) {
        return {
          provider,
          configured: false,
          status: 'missing',
          readyForProduction: false,
          missingKeys: missing,
          reason: `GCS storage selected but missing required env vars: ${missing.join(', ')}`
        };
      }
      return {
        provider,
        configured: true,
        status: 'ready',
        readyForProduction: true,
        missingKeys: [],
        reason: hasSigner
          ? `Google Cloud Storage V4 signer ready (bucket=${bucket}).`
          : `Google Cloud Storage token ready (bucket=${bucket}); add GCS_CLIENT_EMAIL/GCS_PRIVATE_KEY for V4 signed URLs.`
      };
    }

    return {
      provider,
      configured: false,
      status: 'missing',
      readyForProduction: false,
      reason: `Unsupported MEDIA_STORAGE_PROVIDER: ${provider}`
    };
  };

  const getGcsBearerToken = async () => {
    if (gcsCreds.accessToken) return gcsCreds.accessToken;
    if (cachedGcsToken && cachedGcsToken.expiresAtMs > Date.now() + 30000) {
      return cachedGcsToken.token;
    }
    if (!gcsCreds.clientEmail || !gcsCreds.privateKey) {
      throw new Error('GCS_CREDENTIALS_MISSING');
    }
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + 3600;
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const claim = Buffer.from(JSON.stringify({
      iss: gcsCreds.clientEmail,
      scope: 'https://www.googleapis.com/auth/devstorage.read_write',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp
    })).toString('base64url');
    const unsigned = `${header}.${claim}`;
    const sig = crypto.createSign('RSA-SHA256').update(unsigned, 'utf8').sign(gcsCreds.privateKey, 'base64url');
    const assertion = `${unsigned}.${sig}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion
      }).toString()
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.access_token) {
      throw new Error(json?.error_description || `GCS OAuth token failed (${res.status})`);
    }
    cachedGcsToken = {
      token: String(json.access_token),
      expiresAtMs: Date.now() + Math.max(60, Number(json.expires_in || 3600)) * 1000
    };
    return cachedGcsToken.token;
  };

  const getSignedUrl = ({ key, method = 'GET', expiresSec = signedUrlTtlSec, downloadFilename = '' }) => {
    const objectKey = applyPrefix(key);
    if (!objectKey) throw new Error('INVALID_MEDIA_OBJECT_KEY');
    if (provider === 'local') return null;
    if (provider === 's3') {
      return generateS3PresignedUrl({
        method,
        bucket,
        key: objectKey,
        region,
        endpoint,
        forcePathStyle,
        accessKeyId,
        secretAccessKey,
        expiresSec,
        downloadFilename
      });
    }
    if (provider === 'gcs') {
      if (!gcsCreds.clientEmail || !gcsCreds.privateKey) return null;
      return generateGcsV4SignedUrl({
        method,
        bucket,
        key: objectKey,
        clientEmail: gcsCreds.clientEmail,
        privateKey: gcsCreds.privateKey,
        endpoint: gcsEndpoint,
        expiresSec,
        downloadFilename
      });
    }
    return null;
  };

  const putObject = async ({ key, buffer, contentType = 'application/octet-stream', namespace = '' }) => {
    const normKey = normalizeMediaObjectKey(key);
    if (!normKey) throw new Error('INVALID_MEDIA_OBJECT_KEY');
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('EMPTY_MEDIA_BUFFER');

    if (provider === 'local') {
      const absPath = resolveLocalPath(normKey, namespace);
      if (!absPath) throw new Error('INVALID_LOCAL_MEDIA_PATH');
      await fs.promises.mkdir(path.dirname(absPath), { recursive: true });
      await fs.promises.writeFile(absPath, buffer);
      return {
        ok: true,
        provider: 'local',
        storageProvider: 'local_vault',
        key: normKey,
        absPath,
        sizeBytes: buffer.length
      };
    }

    const cfg = validateConfig();
    if (!cfg.configured) throw new Error(cfg.reason);

    if (provider === 's3') {
      const putUrl = getSignedUrl({ key: normKey, method: 'PUT', expiresSec: 300 });
      const res = await fetch(putUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: buffer
      });
      if (!res.ok) {
        throw new Error(`S3 upload failed (${res.status})`);
      }
      return {
        ok: true,
        provider: 's3',
        storageProvider: 's3',
        key: normKey,
        sizeBytes: buffer.length,
        etag: res.headers.get('etag') || ''
      };
    }

    if (provider === 'gcs') {
      const objectKey = applyPrefix(normKey);
      const token = await getGcsBearerToken();
      const base = gcsEndpoint.replace(/\/+$/, '');
      const uploadUrl = `${base}/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=media&name=${encodeURIComponent(objectKey)}`;
      const res = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': contentType
        },
        body: buffer
      });
      if (!res.ok) {
        throw new Error(`GCS upload failed (${res.status})`);
      }
      return {
        ok: true,
        provider: 'gcs',
        storageProvider: 'gcs',
        key: normKey,
        sizeBytes: buffer.length
      };
    }

    throw new Error(`Unsupported storage provider: ${provider}`);
  };

  const headObject = async ({ key, namespace = '' }) => {
    const normKey = normalizeMediaObjectKey(key);
    if (!normKey) return { exists: false, sizeBytes: 0, absPath: '' };

    if (provider === 'local') {
      const absPath = resolveLocalPath(normKey, namespace);
      if (!absPath) return { exists: false, sizeBytes: 0, absPath: '' };
      try {
        const st = fs.statSync(absPath);
        return {
          exists: st.isFile() && st.size > 0,
          sizeBytes: Number(st.size || 0),
          absPath
        };
      } catch {
        return { exists: false, sizeBytes: 0, absPath };
      }
    }

    const cfg = validateConfig();
    if (!cfg.configured) return { exists: false, sizeBytes: 0, absPath: '' };

    try {
      if (provider === 's3') {
        const headUrl = getSignedUrl({ key: normKey, method: 'HEAD', expiresSec: 120 });
        const res = await fetch(headUrl, { method: 'HEAD' });
        if (!res.ok) return { exists: false, sizeBytes: 0, absPath: '' };
        return {
          exists: true,
          sizeBytes: Number(res.headers.get('content-length') || 0),
          contentType: res.headers.get('content-type') || ''
        };
      }
      if (provider === 'gcs') {
        const objectKey = applyPrefix(normKey);
        const token = await getGcsBearerToken();
        const base = gcsEndpoint.replace(/\/+$/, '');
        const res = await fetch(`${base}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectKey)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) return { exists: false, sizeBytes: 0, absPath: '' };
        const json = await res.json().catch(() => ({}));
        return {
          exists: true,
          sizeBytes: Number(json?.size || 0),
          contentType: String(json?.contentType || '')
        };
      }
    } catch {}
    return { exists: false, sizeBytes: 0, absPath: '' };
  };

  const readObjectBuffer = async ({ key, namespace = '' }) => {
    const normKey = normalizeMediaObjectKey(key);
    if (!normKey) return null;

    if (provider === 'local') {
      const absPath = resolveLocalPath(normKey, namespace);
      if (!absPath) return null;
      try {
        const buf = await fs.promises.readFile(absPath);
        return { buffer: buf, sizeBytes: buf.length, absPath };
      } catch {
        return null;
      }
    }

    const cfg = validateConfig();
    if (!cfg.configured) return null;

    if (provider === 's3') {
      const url = getSignedUrl({ key: normKey, method: 'GET', expiresSec: 300 });
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return {
        buffer: buf,
        sizeBytes: buf.length,
        contentType: res.headers.get('content-type') || ''
      };
    }

    if (provider === 'gcs') {
      const objectKey = applyPrefix(normKey);
      const token = await getGcsBearerToken();
      const base = gcsEndpoint.replace(/\/+$/, '');
      const res = await fetch(`${base}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectKey)}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return {
        buffer: buf,
        sizeBytes: buf.length,
        contentType: res.headers.get('content-type') || ''
      };
    }
    return null;
  };

  const deleteObject = async ({ key, namespace = '' }) => {
    const normKey = normalizeMediaObjectKey(key);
    if (!normKey) return { ok: false, freedBytes: 0 };

    if (provider === 'local') {
      const absPath = resolveLocalPath(normKey, namespace);
      if (!absPath) return { ok: false, freedBytes: 0 };
      try {
        const st = fs.statSync(absPath);
        fs.unlinkSync(absPath);
        return { ok: true, freedBytes: Number(st.size || 0) };
      } catch {
        return { ok: false, freedBytes: 0 };
      }
    }

    const cfg = validateConfig();
    if (!cfg.configured) return { ok: false, freedBytes: 0 };

    try {
      if (provider === 's3') {
        const delUrl = getSignedUrl({ key: normKey, method: 'DELETE', expiresSec: 120 });
        const res = await fetch(delUrl, { method: 'DELETE' });
        return { ok: res.ok || res.status === 404, freedBytes: 0 };
      }
      if (provider === 'gcs') {
        const objectKey = applyPrefix(normKey);
        const token = await getGcsBearerToken();
        const base = gcsEndpoint.replace(/\/+$/, '');
        const res = await fetch(`${base}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectKey)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        });
        return { ok: res.ok || res.status === 404, freedBytes: 0 };
      }
    } catch {
      return { ok: false, freedBytes: 0 };
    }
    return { ok: false, freedBytes: 0 };
  };

  const getDiagnostics = () => {
    const validation = validateConfig();
    return {
      provider,
      isCloudProvider: isCloudProvider(),
      bucket: bucket || null,
      keyPrefix: keyPrefix || null,
      region,
      endpointConfigured: Boolean(endpoint),
      signedUrlTtlSec,
      offloadPaymentProofs,
      configured: validation.configured,
      status: validation.status,
      readyForProduction: validation.readyForProduction,
      reason: validation.reason
    };
  };

  return {
    provider,
    bucket,
    region,
    signedUrlTtlSec,
    offloadPaymentProofs,
    isCloudProvider,
    validateConfig,
    getDiagnostics,
    buildRecordingKey,
    buildPaymentProofKey,
    resolveLocalPath,
    getSignedUrl,
    putObject,
    headObject,
    readObjectBuffer,
    deleteObject
  };
}
