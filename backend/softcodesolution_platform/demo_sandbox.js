import crypto from 'crypto';
import express from 'express';
import { getCryptoVault } from '../auth_security/crypto_vault.js';

export const DEMO_TTL_MS = 60 * 60 * 1000; // Strict 1 hour (3600 seconds)
export const DEMO_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const DEMO_DEFAULT_MAX_STARTS_PER_WINDOW = 8;
export const DEMO_DEFAULT_COOLDOWN_MS = 4000; // 4s rapid-burst cooldown on explicit forceNew restarts

const VALID_DEMO_PLANS = new Set(['starter', 'pro', 'enterprise']);
const VALID_DEMO_ROLES = new Set(['owner', 'principal', 'teacher', 'student', 'parent', 'accountant']);
const VALID_LIVE_DEMO_SUITES = new Set(['school_college', 'school', 'school_business']);

const EPHEMERAL_SECRET_FALLBACK = crypto.randomBytes(32).toString('hex');

function getClientIp(req) {
  const fwd = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req?.ip || req?.socket?.remoteAddress || '127.0.0.1').trim();
}

function normalizeSuite(raw) {
  const clean = String(raw || 'school_college').trim().toLowerCase();
  if (!clean || clean === 'school' || clean === 'school_business' || clean === 'school_college') {
    return 'school_college';
  }
  return clean;
}

function createInitialSchoolDemoCollections() {
  const nowDate = new Date().toISOString().slice(0, 10);
  const collections = new Map();
  collections.set('branches', [
    {
      id: 'BR-LHR-01',
      code: 'MAIN-01',
      name: 'Main Executive Campus',
      city: 'Lahore',
      address: '14-B Model Town Link Road',
      phone: '+92 42 35881200',
      principalName: 'Prof. Tariq Mahmood',
      accountantName: 'Bilal Ahmed',
      establishedYear: '2016',
      status: 'ACTIVE'
    }
  ]);
  collections.set('wings', [
    { id: 'WNG-LHR-JR', branchId: 'BR-LHR-01', code: 'JR', name: 'Junior Wing (PG - Grade 5)', wingType: 'Junior', gradeRange: 'PG - Grade 5', headName: 'Ms. Ayesha Khan', status: 'ACTIVE' },
    { id: 'WNG-LHR-SR', branchId: 'BR-LHR-01', code: 'SR', name: 'Senior Wing (Grade 6 - Matric)', wingType: 'Senior', gradeRange: 'Grade 6 - Grade 10', headName: 'Sir Kamran Siddiqui', status: 'ACTIVE' }
  ]);
  collections.set('students', [
    { id: 'STU-DEMO-101', rollNo: 'SCH-2026-01', name: 'Daniyal Raza', grade: 'Grade 10', section: 'A', guardian: 'Raza ul Haq', guardianPhone: '+92 300 1234567', monthlyFee: 18000, status: 'Active', attendance: '96%' },
    { id: 'STU-DEMO-102', rollNo: 'SCH-2026-02', name: 'Hania Fatima', grade: 'Grade 9', section: 'B', guardian: 'Imran Qureshi', guardianPhone: '+92 321 4455667', monthlyFee: 16500, status: 'Active', attendance: '98%' },
    { id: 'STU-DEMO-103', rollNo: 'SCH-2026-03', name: 'Zainab Tariq', grade: 'Grade 5', section: 'A', guardian: 'Tariq Jamil', guardianPhone: '+92 333 9988776', monthlyFee: 14000, status: 'Active', attendance: '94%' }
  ]);
  collections.set('admissions', [
    { id: 'ADM-DEMO-01', applicant: 'Hamza Bilal', appliedFor: 'Grade 8', section: 'A', fatherName: 'Bilal Saeed', phone: '+92 301 5544332', score: 'Pending Assessment', status: 'Pending', date: nowDate },
    { id: 'ADM-DEMO-02', applicant: 'Amina Usman', appliedFor: 'Grade 3', section: 'B', fatherName: 'Usman Khalid', phone: '+92 302 7788990', score: '89% Passed', status: 'Approved', date: nowDate }
  ]);
  collections.set('teachers', [
    { id: 'TCH-DEMO-01', name: 'Farhan Ali', subject: 'Mathematics & Physics', qualification: 'M.Phil Physics', phone: '+92 300 7766554', salary: 65000, status: 'Active' },
    { id: 'TCH-DEMO-02', name: 'Sana Mir', subject: 'English & Literature', qualification: 'MA English', phone: '+92 322 1122334', salary: 58000, status: 'Active' }
  ]);
  collections.set('fees', [
    { id: 'FEE-DEMO-01', challanNo: 'CH-2026-8801', studentId: 'STU-DEMO-101', studentName: 'Daniyal Raza', grade: 'Grade 10', month: 'Current Month', amount: 18000, status: 'PAID', paidDate: nowDate },
    { id: 'FEE-DEMO-02', challanNo: 'CH-2026-8802', studentId: 'STU-DEMO-102', studentName: 'Hania Fatima', grade: 'Grade 9', month: 'Current Month', amount: 16500, status: 'PENDING', paidDate: '' }
  ]);
  collections.set('attendance', [
    { id: 'ATT-DEMO-01', studentId: 'STU-DEMO-101', rollNo: 'SCH-2026-01', studentName: 'Daniyal Raza', grade: 'Grade 10', status: 'Present', date: nowDate, checkInTime: '07:55 AM' },
    { id: 'ATT-DEMO-02', studentId: 'STU-DEMO-102', rollNo: 'SCH-2026-02', studentName: 'Hania Fatima', grade: 'Grade 9', status: 'Present', date: nowDate, checkInTime: '07:58 AM' }
  ]);
  collections.set('expenses', [
    { id: 'EXP-DEMO-01', title: 'Science Lab Consumables', category: 'Academics', amount: 12500, date: nowDate, recordedBy: 'Bilal Ahmed' }
  ]);
  collections.set('exams', [
    { id: 'EXM-DEMO-01', title: 'Mid-Term Examination 2026', grade: 'Grade 10', subject: 'Mathematics', totalMarks: 100, date: nowDate, status: 'Published' }
  ]);
  collections.set('timetables', [
    { id: 'TT-DEMO-01', grade: 'Grade 10', day: 'Monday', period: 'Period 1 (08:00 - 08:45)', subject: 'Mathematics', teacher: 'Farhan Ali', room: 'Room 101' }
  ]);
  collections.set('homework', [
    { id: 'HW-DEMO-01', title: 'Quadratic Equations Worksheet #4', grade: 'Grade 10', subject: 'Mathematics', teacherName: 'Farhan Ali', dueDate: nowDate, status: 'Assigned' }
  ]);
  collections.set('announcements', [
    { id: 'ANN-DEMO-01', title: 'Welcome to 1-Hour Interactive Campus Sandbox', body: 'Switch between Starter, Pro Campus, and Enterprise or preview any role portal. Changes stay ephemeral for this 1-hour session.', audience: 'All Portals', date: nowDate }
  ]);
  collections.set('portalUsers', [
    { id: 'usr-demo-principal', name: 'Prof. Tariq Mahmood', email: 'principal@campus.edu', role: 'principal', status: 'ACTIVE', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SR' },
    { id: 'usr-demo-teacher', name: 'Farhan Ali', email: 'farhan@school.edu', role: 'teacher', status: 'ACTIVE', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SR' },
    { id: 'usr-demo-accountant', name: 'Bilal Ahmed', email: 'accountant@campus.edu', role: 'accountant', status: 'ACTIVE', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SR' },
    { id: 'usr-demo-student', name: 'Daniyal Raza', email: 'SCH-2026-01', role: 'student', status: 'ACTIVE', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SR' },
    { id: 'usr-demo-parent', name: 'Raza ul Haq', email: '+92 300 1234567', role: 'parent', status: 'ACTIVE', branchId: 'BR-LHR-01', wingId: 'WNG-LHR-SR' }
  ]);
  collections.set('liveRooms', [
    { id: 'ROOM-DEMO-01', title: 'Grade 10 Physics Live Studio', subject: 'Physics', grade: 'Grade 10', hostName: 'Farhan Ali', status: 'SCHEDULED', startedAt: '' }
  ]);
  collections.set('livePolicy', {
    allowStudentAudio: true,
    allowStudentVideo: false,
    allowWhiteboard: true,
    allowRecording: false
  });
  return collections;
}

export function isDemoRouteBlockedPath(pathname, method = 'GET', contentType = '') {
  const path = String(pathname || '').toLowerCase();
  const upperMethod = String(method || 'GET').toUpperCase();
  const ct = String(contentType || '').toLowerCase();

  // Hard-block SuperAdmin, payments/checkout, support/messaging, webhooks, SMS/email, and file uploads
  if (path.startsWith('/api/superadmin')) return { blocked: true, reason: 'SuperAdmin governance routes are disabled in Live Demo.' };
  if (path.startsWith('/api/public/checkout') || path.startsWith('/api/payment-gateways') || path.startsWith('/api/billing') || path.startsWith('/api/wallet') || path.startsWith('/api/webhooks')) {
    return { blocked: true, reason: 'Payment execution and financial webhooks are disabled in Live Demo.' };
  }
  if (path.startsWith('/api/support') || path.startsWith('/api/notifications') || path.startsWith('/api/sms') || path.startsWith('/api/whatsapp')) {
    return { blocked: true, reason: 'External messaging (SMS, WhatsApp, Email, Support) is disabled in Live Demo.' };
  }
  if (path.startsWith('/api/school/payment-gateways') || path.startsWith('/api/school/webhooks') || path.startsWith('/api/school/reminders/dispatch') || path.startsWith('/api/school/whatsapp') || path.startsWith('/api/school/sms') || path.startsWith('/api/school/email')) {
    return { blocked: true, reason: 'Live payment gateways and external SMS/Email dispatch are disabled in Live Demo.' };
  }
  if (path.includes('/recordings/upload') || path.includes('/upload') || (upperMethod !== 'GET' && ct.includes('multipart/form-data'))) {
    return { blocked: true, reason: 'Persistent file uploads are disabled in Live Demo.' };
  }
  if (upperMethod !== 'GET' && upperMethod !== 'HEAD' && upperMethod !== 'OPTIONS' && !path.startsWith('/api/school') && !path.startsWith('/api/public/demo')) {
    return { blocked: true, reason: 'Real database mutations outside the School Live Demo sandbox are disabled.' };
  }
  return { blocked: false, reason: '' };
}

export function createDemoSandbox(sqliteDb, options = {}) {
  const vault = getCryptoVault(sqliteDb);
  const envSecret = String(process.env.SCS_SESSION_SECRET || '').trim();
  const secretSeed = String(envSecret || vault?.blindKey || EPHEMERAL_SECRET_FALLBACK);
  const DEMO_HMAC_KEY = crypto
    .createHmac('sha3-512', secretSeed)
    .update('scs-ephemeral-demo-v1')
    .digest();

  const ttlMs = Number(options.demoTtlMs) > 0 ? Number(options.demoTtlMs) : DEMO_TTL_MS;
  const maxStartsPerWindow = Number(options.maxStartsPerWindow) > 0 ? Number(options.maxStartsPerWindow) : DEMO_DEFAULT_MAX_STARTS_PER_WINDOW;
  const cooldownMs = options.disableRateLimit ? 0 : (Number(options.cooldownMs) >= 0 ? Number(options.cooldownMs) : DEMO_DEFAULT_COOLDOWN_MS);

  // Strictly in-memory store — ZERO SQLite / PostgreSQL / Firestore persistence
  const demoSessions = new Map();
  const ipRateBuckets = new Map();

  const hashIp = (ip) => crypto.createHmac('sha256', DEMO_HMAC_KEY).update(String(ip || '127.0.0.1')).digest('hex').slice(0, 24);

  const pruneExpired = (now = Date.now()) => {
    for (const [sid, sess] of demoSessions.entries()) {
      if (!sess || sess.exp <= now) {
        demoSessions.delete(sid);
      }
    }
    for (const [key, bucket] of ipRateBuckets.entries()) {
      bucket.timestamps = (bucket.timestamps || []).filter((ts) => now - ts < DEMO_RATE_WINDOW_MS);
      if (bucket.timestamps.length === 0 && now - (bucket.lastStartAt || 0) > DEMO_RATE_WINDOW_MS) {
        ipRateBuckets.delete(key);
      }
    }
  };

  const signDemoToken = (payload) => {
    const bodyB64u = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const macB64u = crypto.createHmac('sha256', DEMO_HMAC_KEY).update(bodyB64u).digest('base64url');
    return `scs_demo_v1.${bodyB64u}.${macB64u}`;
  };

  const verifyDemoToken = (token) => {
    const raw = String(token || '').trim();
    if (!raw || !raw.startsWith('scs_demo_v1.')) return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    const parts = raw.split('.');
    if (parts.length !== 3) return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    const [, bodyB64u, macB64u] = parts;
    const expectedMac = crypto.createHmac('sha256', DEMO_HMAC_KEY).update(bodyB64u).digest('base64url');
    if (macB64u.length !== expectedMac.length) return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    if (!crypto.timingSafeEqual(Buffer.from(macB64u), Buffer.from(expectedMac))) {
      return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    }
    try {
      const decoded = JSON.parse(Buffer.from(bodyB64u, 'base64url').toString('utf8'));
      if (!decoded?.sid || !decoded?.exp) return { ok: false, code: 'DEMO_TOKEN_INVALID' };
      const now = Date.now();
      if (now >= Number(decoded.exp)) {
        demoSessions.delete(decoded.sid);
        return { ok: false, code: 'DEMO_SESSION_EXPIRED', sid: decoded.sid };
      }
      return { ok: true, payload: decoded };
    } catch {
      return { ok: false, code: 'DEMO_TOKEN_INVALID' };
    }
  };

  const extractDemoToken = (req) => {
    const headerTok = String(req?.headers?.['x-scs-demo-token'] || '').trim();
    if (headerTok) return headerTok;
    const queryTok = String(req?.query?.demoToken || '').trim();
    if (queryTok) return queryTok;
    const authHeader = String(req?.headers?.authorization || '').trim();
    if (authHeader.startsWith('Demo ')) return authHeader.slice(5).trim();
    return '';
  };

  const ensureInMemorySession = (decoded) => {
    let sess = demoSessions.get(decoded.sid);
    if (!sess) {
      sess = {
        sid: decoded.sid,
        suite: normalizeSuite(decoded.suite),
        planId: VALID_DEMO_PLANS.has(decoded.planId) ? decoded.planId : 'starter',
        role: VALID_DEMO_ROLES.has(decoded.role) ? decoded.role : 'owner',
        ipHash: decoded.ipHash || '',
        iat: Number(decoded.iat || Date.now()),
        exp: Number(decoded.exp),
        collections: createInitialSchoolDemoCollections()
      };
      demoSessions.set(decoded.sid, sess);
    }
    return sess;
  };

  const handleDemoSchoolApi = (req, res, sess) => {
    const subPath = String(req.originalUrl || req.url || req.path || '').split('?')[0].replace(/^\/(?:api\/)?school\/?/, '');
    const method = String(req.method || 'GET').toUpperCase();
    const parts = subPath.split('/').filter(Boolean);
    const colKeyRaw = parts[0] || 'workspace';
    const itemId = parts[1] ? decodeURIComponent(parts[1]) : '';

    const keyMap = {
      'branches': 'branches',
      'wings': 'wings',
      'students': 'students',
      'admissions': 'admissions',
      'teachers': 'teachers',
      'fees': 'fees',
      'challans': 'fees',
      'attendance': 'attendance',
      'expenses': 'expenses',
      'exams': 'exams',
      'timetables': 'timetables',
      'homework': 'homework',
      'announcements': 'announcements',
      'portal-users': 'portalUsers',
      'live-classes': 'liveRooms'
    };

    if (colKeyRaw === 'my-portal-profile') {
      return res.json({
        ok: true,
        sandbox: true,
        profile: {
          id: `usr-demo-${sess.role}`,
          role: sess.role,
          tenantId: sess.sid,
          planId: sess.planId
        }
      });
    }

    if (colKeyRaw === 'live-classes' && parts[1] === 'policy') {
      if (method === 'GET') {
        return res.json({ ok: true, sandbox: true, policy: sess.collections.get('livePolicy') });
      }
      const nextPolicy = { ...(sess.collections.get('livePolicy') || {}), ...(req.body || {}) };
      sess.collections.set('livePolicy', nextPolicy);
      return res.json({ ok: true, sandbox: true, policy: nextPolicy });
    }

    if (colKeyRaw === 'live-classes' && parts[1] === 'recordings') {
      if (method === 'GET') {
        return res.json({ ok: true, sandbox: true, recordings: [] });
      }
      return res.status(403).json({ ok: false, code: 'DEMO_ACTION_BLOCKED', message: 'Recording persistence is disabled in Live Demo.' });
    }

    const colName = keyMap[colKeyRaw] || `custom_${colKeyRaw.replace(/[^a-z0-9_-]/gi, '_')}`;
    if (!sess.collections.has(colName)) {
      sess.collections.set(colName, []);
    }
    const items = sess.collections.get(colName);

    if (method === 'GET' || method === 'HEAD') {
      if (itemId && Array.isArray(items)) {
        const found = items.find((it) => String(it?.id || '') === itemId) || null;
        return res.json({ ok: true, sandbox: true, tenantId: sess.sid, item: found, [colName]: items });
      }
      return res.json({
        ok: true,
        sandbox: true,
        tenantId: sess.sid,
        planId: sess.planId,
        role: sess.role,
        items,
        records: items,
        rooms: colName === 'liveRooms' ? items : undefined,
        [colName]: items
      });
    }

    if (method === 'POST') {
      const payload = req.body && typeof req.body === 'object' ? { ...req.body } : {};
      const newId = String(payload.id || `${colName.toUpperCase().slice(0, 4)}-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`);
      const record = { ...payload, id: newId, tenantId: sess.sid, sandbox: true, createdAt: new Date().toISOString() };
      if (Array.isArray(items)) {
        items.unshift(record);
      }
      return res.status(200).json({ ok: true, sandbox: true, ephemeral: true, id: newId, item: record, record, [colName]: items });
    }

    if (method === 'PUT' || method === 'PATCH') {
      const payload = req.body && typeof req.body === 'object' ? { ...req.body } : {};
      const targetId = itemId || String(payload.id || '');
      if (Array.isArray(items) && targetId) {
        const idx = items.findIndex((it) => String(it?.id || '') === targetId);
        if (idx !== -1) {
          items[idx] = { ...items[idx], ...payload, id: targetId, updatedAt: new Date().toISOString() };
          return res.json({ ok: true, sandbox: true, ephemeral: true, item: items[idx], [colName]: items });
        }
      }
      return res.json({ ok: true, sandbox: true, ephemeral: true, [colName]: items });
    }

    if (method === 'DELETE') {
      if (Array.isArray(items) && itemId) {
        const filtered = items.filter((it) => String(it?.id || '') !== itemId);
        sess.collections.set(colName, filtered);
        return res.json({ ok: true, sandbox: true, ephemeral: true, deletedId: itemId, [colName]: filtered });
      }
      return res.json({ ok: true, sandbox: true, ephemeral: true });
    }

    return res.json({ ok: true, sandbox: true, ephemeral: true });
  };

  // Middleware applied early on /api to enforce strict Demo Sandbox isolation & expiry
  const demoGuardMiddleware = (req, res, next) => {
    const rawToken = extractDemoToken(req);
    const fullPath = String(req.originalUrl || req.url || '').split('?')[0];

    // Public demo lifecycle endpoints handle their own tokens
    if (fullPath.startsWith('/api/public/demo/')) {
      return next();
    }

    if (!rawToken) {
      return next();
    }

    const verified = verifyDemoToken(rawToken);
    if (!verified.ok) {
      return res.status(410).json({
        ok: false,
        code: verified.code || 'DEMO_SESSION_EXPIRED',
        expired: true,
        redirectTo: '/#store',
        message: 'Your 1-hour Live Demo session has expired. Redirecting back to the SoftCodeSolution Store.'
      });
    }

    const sess = ensureInMemorySession(verified.payload);
    req.demoSandbox = sess;

    const blockCheck = isDemoRouteBlockedPath(fullPath, req.method, req.headers?.['content-type']);
    if (blockCheck.blocked) {
      return res.status(403).json({
        ok: false,
        code: 'DEMO_ACTION_BLOCKED',
        sandbox: true,
        message: blockCheck.reason
      });
    }

    // Intercept ALL /api/school/* requests inside Demo mode — strictly ephemeral in-memory!
    if (fullPath.startsWith('/api/school')) {
      return handleDemoSchoolApi(req, res, sess);
    }

    return next();
  };

  const router = express.Router();

  router.post('/public/demo/start', (req, res) => {
    const now = Date.now();
    pruneExpired(now);

    const suite = normalizeSuite(req.body?.suite || req.query?.suite);
    if (!VALID_LIVE_DEMO_SUITES.has(suite)) {
      return res.status(400).json({
        ok: false,
        code: 'DEMO_SUITE_UNAVAILABLE',
        message: 'Interactive Live Demo is currently available only for Live Now suites (School & College ERP).'
      });
    }

    const ipHash = hashIp(getClientIp(req));
    const existingHeaderToken = extractDemoToken(req);
    const forceNew = Boolean(req.body?.forceNew || req.body?.reset);

    if (!forceNew && existingHeaderToken) {
      const check = verifyDemoToken(existingHeaderToken);
      if (check.ok && (!check.payload.ipHash || check.payload.ipHash === ipHash) && normalizeSuite(check.payload.suite) === suite) {
        const sess = ensureInMemorySession(check.payload);
        const remainingSec = Math.max(0, Math.floor((sess.exp - now) / 1000));
        return res.json({
          ok: true,
          reused: true,
          sandbox: true,
          token: existingHeaderToken,
          sid: sess.sid,
          suite: sess.suite,
          planId: sess.planId,
          role: sess.role,
          iat: sess.iat,
          exp: sess.exp,
          ttlSec: Math.floor(ttlMs / 1000),
          remainingSec,
          expiresAt: new Date(sess.exp).toISOString(),
          serverNow: now
        });
      }
    }

    // Per-IP anti-abuse rate limit & cooldown check
    let bucket = ipRateBuckets.get(ipHash);
    if (!bucket) {
      bucket = { timestamps: [], lastStartAt: 0 };
      ipRateBuckets.set(ipHash, bucket);
    }
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < DEMO_RATE_WINDOW_MS);

    if (cooldownMs > 0 && bucket.lastStartAt > 0 && now - bucket.lastStartAt < cooldownMs) {
      const retryAfterSec = Math.max(1, Math.ceil((cooldownMs - (now - bucket.lastStartAt)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        code: 'DEMO_RATE_LIMITED',
        retryAfterSec,
        message: `Demo launch cooldown active. Please wait ${retryAfterSec}s before starting another sandbox.`
      });
    }

    if (!options.disableRateLimit && bucket.timestamps.length >= maxStartsPerWindow) {
      const oldest = bucket.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((DEMO_RATE_WINDOW_MS - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        code: 'DEMO_RATE_LIMITED',
        retryAfterSec,
        message: `Live Demo launch limit reached (${maxStartsPerWindow} sessions per 15 min). Please wait ${retryAfterSec}s.`
      });
    }

    bucket.timestamps.push(now);
    bucket.lastStartAt = now;

    const reqPlan = String(req.body?.planId || 'starter').trim().toLowerCase();
    const reqRole = String(req.body?.role || 'owner').trim().toLowerCase();
    const planId = VALID_DEMO_PLANS.has(reqPlan) ? reqPlan : 'starter';
    const role = VALID_DEMO_ROLES.has(reqRole) ? reqRole : 'owner';

    const sid = `demo-${crypto.randomBytes(6).toString('hex')}`;
    const exp = now + ttlMs;
    const tokenPayload = { sid, suite, planId, role, ipHash, iat: now, exp };
    const token = signDemoToken(tokenPayload);

    demoSessions.set(sid, {
      ...tokenPayload,
      collections: createInitialSchoolDemoCollections()
    });

    return res.json({
      ok: true,
      reused: false,
      sandbox: true,
      token,
      sid,
      suite,
      planId,
      role,
      iat: now,
      exp,
      ttlSec: Math.floor(ttlMs / 1000),
      remainingSec: Math.floor(ttlMs / 1000),
      expiresAt: new Date(exp).toISOString(),
      serverNow: now
    });
  });

  router.get('/public/demo/session', (req, res) => {
    const now = Date.now();
    pruneExpired(now);
    const rawToken = extractDemoToken(req);
    const verified = verifyDemoToken(rawToken);
    if (!verified.ok) {
      return res.status(410).json({
        ok: false,
        code: verified.code || 'DEMO_SESSION_EXPIRED',
        expired: true,
        redirectTo: '/#store',
        message: 'Live Demo session expired.'
      });
    }
    const sess = ensureInMemorySession(verified.payload);
    return res.json({
      ok: true,
      sandbox: true,
      expired: false,
      sid: sess.sid,
      suite: sess.suite,
      planId: sess.planId,
      role: sess.role,
      iat: sess.iat,
      exp: sess.exp,
      remainingSec: Math.max(0, Math.floor((sess.exp - now) / 1000)),
      expiresAt: new Date(sess.exp).toISOString(),
      serverNow: now
    });
  });

  router.patch('/public/demo/session', (req, res) => {
    const now = Date.now();
    const rawToken = extractDemoToken(req);
    const verified = verifyDemoToken(rawToken);
    if (!verified.ok) {
      return res.status(410).json({
        ok: false,
        code: verified.code || 'DEMO_SESSION_EXPIRED',
        expired: true,
        redirectTo: '/#store',
        message: 'Live Demo session expired.'
      });
    }
    const sess = ensureInMemorySession(verified.payload);
    const nextPlan = String(req.body?.planId || '').trim().toLowerCase();
    const nextRole = String(req.body?.role || '').trim().toLowerCase();
    if (VALID_DEMO_PLANS.has(nextPlan)) sess.planId = nextPlan;
    if (VALID_DEMO_ROLES.has(nextRole)) sess.role = nextRole;
    return res.json({
      ok: true,
      sandbox: true,
      sid: sess.sid,
      suite: sess.suite,
      planId: sess.planId,
      role: sess.role,
      remainingSec: Math.max(0, Math.floor((sess.exp - now) / 1000))
    });
  });

  router.post('/public/demo/end', (req, res) => {
    const rawToken = extractDemoToken(req);
    if (rawToken) {
      const verified = verifyDemoToken(rawToken);
      if (verified.payload?.sid) {
        demoSessions.delete(verified.payload.sid);
      } else if (verified.sid) {
        demoSessions.delete(verified.sid);
      }
    }
    return res.json({ ok: true, ended: true, sandbox: true });
  });

  return {
    router,
    demoGuardMiddleware,
    verifyDemoToken,
    extractDemoToken,
    getActiveCount: () => demoSessions.size
  };
}
