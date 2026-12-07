import fs from 'fs';
import http from 'http';
import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { exec } from 'child_process';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import { initAdminFirebase, collection, getDocs, addDoc, setDoc, doc } from './backend/auth_security/firebase_admin_db.js';

// SoftCodeSolution Company & Platform Core Modules
import { mountSoftCodePlatform } from './backend/softcodesolution_platform/index.js';
import { createAuthRouter } from './backend/auth_security/auth.routes.js';
import { createSuperAdminRouter } from './backend/superadmin_core/superadmin.routes.js';
import { getCryptoVault, isEncryptedCiphertext, validateStrictSecrets } from './backend/auth_security/crypto_vault.js';
import { createSessionAuth } from './backend/auth_security/session_auth.js';
import { BoundedMap } from './backend/auth_security/surge_shield.js';
import { ObservabilityEngine, authorizeMetricsRequest } from './backend/ops/observability.js';

// 33 Business Domain Modules
import { createAccountingRouter } from './backend/accounting_tax/accounting.routes.js';
import { createAutoRouter } from './backend/auto_workshop/auto.routes.js';
import { createBakeryRouter } from './backend/bakery_confectionery/bakery.routes.js';
import { createSalonRouter } from './backend/beauty_salon/salon.routes.js';
import { createCarRentalRouter } from './backend/car_rental/carrental.routes.js';
import { createCateringRouter } from './backend/catering_services/catering.routes.js';
import { createCleaningRouter } from './backend/cleaning_janitorial/cleaning.routes.js';
import { createCoachingRouter } from './backend/coaching_academy/coaching.routes.js';
import { createConstructionRouter } from './backend/construction_contractor/construction.routes.js';
import { createDentalRouter } from './backend/dental_clinic/dental.routes.js';
import { createLabRouter } from './backend/diagnostic_lab/lab.routes.js';
import { createMarketingRouter } from './backend/digital_marketing_agency/marketing.routes.js';
import { createEcommerceRouter } from './backend/ecommerce_fulfillment/ecommerce.routes.js';
import { createFulfillmentRouter } from './backend/ecommerce_fulfillment/fulfillment.routes.js';
import { createEventsRouter } from './backend/event_management/events.routes.js';
import { createGymRouter } from './backend/gym_fitness/gym.routes.js';
import { createClinicRouter } from './backend/hospital_clinic/clinic.routes.js';
import { createHospitalRouter } from './backend/hospital_clinic/hospital.routes.js';
import { createHotelRouter } from './backend/hotel_hospitality/hotel.routes.js';
import { createLegalRouter } from './backend/law_firm/legal.routes.js';
import { createLogisticsRouter } from './backend/logistics_courier/logistics.routes.js';
import { createManufacturingRouter } from './backend/manufacturing_plant/manufacturing.routes.js';
import { createNgoRouter } from './backend/ngo_charity/ngo.routes.js';
import { createPharmacyRouter } from './backend/pharmacy_store/pharmacy.routes.js';
import { createMediaRouter } from './backend/photography_studio/media.routes.js';
import { createPropertyRouter } from './backend/real_estate/property.routes.js';
import { createRealEstateRouter } from './backend/real_estate/realestate.routes.js';
import { createRestaurantRouter } from './backend/restaurant_cafe/restaurant.routes.js';
import { createRetailRouter } from './backend/retail_pos/retail.routes.js';
import { createSchoolRouter } from './backend/school_business/school.routes.js';
import { attachLiveRoomSignaling } from './backend/school_business/live_signaling.js';
import { createSolarRouter } from './backend/solar_energy/solar.routes.js';
import { createSupermarketRouter } from './backend/supermarket_grocery/supermarket.routes.js';
import { createTravelRouter } from './backend/travel_agency/travel.routes.js';
import { createVeterinaryRouter } from './backend/veterinary_clinic/veterinary.routes.js';
import { createVocationalRouter } from './backend/vocational_training/vocational.routes.js';
import { createWholesaleRouter } from './backend/wholesale_distribution/wholesale.routes.js';

dotenv.config();

export function createApp(options = {}) {
  validateStrictSecrets();
  const observability = options.observability || new ObservabilityEngine();
  const quiet = Boolean(options.quiet);

// ===========================================================================
// 1. DUAL-DATABASE ENGINE (SQLite3 Offline-First + Domain Schema Auto-Loader)
// ===========================================================================
let sqliteDb = null;
const SQLITE_DB_PATH = options.sqliteDbPath || process.env.SOFTCODE_SQLITE_DB || path.resolve('./backend/auth/database/local_softcodesolution.db');

try {
  const dbDir = path.dirname(SQLITE_DB_PATH);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  sqliteDb = new DatabaseSync(SQLITE_DB_PATH);
  try {
    sqliteDb.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA temp_store = MEMORY;
      PRAGMA foreign_keys = ON;
    `);
  } catch (pragmaErr) {
    if (!quiet) console.warn('[SoftCode Dual-DB Engine] PRAGMA notice:', pragmaErr.message);
  }

  // Execute SoftCodeSolution platform core schema first, then all 33 business domain schemas
  const platformSchemaPath = path.resolve('./backend/softcodesolution_platform/platform_schema.sql');
  if (fs.existsSync(platformSchemaPath)) {
    sqliteDb.exec(fs.readFileSync(platformSchemaPath, 'utf8'));
    if (!quiet) console.log('[Domain Schema Loader] Executed core schema: softcodesolution_platform/platform_schema.sql');
  }

  const backendBase = path.resolve('./backend');
  if (fs.existsSync(backendBase)) {
    const subdirs = fs
      .readdirSync(backendBase, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== 'softcodesolution_platform')
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const dir of subdirs) {
      const dirPath = path.join(backendBase, dir.name);
      const schemaFiles = fs
        .readdirSync(dirPath)
        .filter((f) => (f.endsWith('_schema.sql') || f.endsWith('.sql')) && !f.endsWith('_postgres_schema.sql') && !f.endsWith('.pg.sql'));
      for (const sf of schemaFiles) {
        try {
          const sqlText = fs.readFileSync(path.join(dirPath, sf), 'utf8');
          sqliteDb.exec(sqlText);
          if (!quiet) console.log(`[Domain Schema Loader] Executed schema: ${dir.name}/${sf}`);
        } catch (e) {
          if (!quiet) console.warn(`[Domain Schema Loader] Schema warning in ${dir.name}/${sf}:`, e.message);
        }
      }
    }
  }

  getCryptoVault(sqliteDb);
  if (!quiet) console.log(`[SoftCode Dual-DB Engine] SQLite3 Offline Database & Crypto Vault initialized at: ${SQLITE_DB_PATH}`);
} catch (sqliteErr) {
  console.warn('[SoftCode Dual-DB Engine] SQLite3 initialization notice:', sqliteErr.message);
}

// ===========================================================================
// 2. CLOUD FIRESTORE INITIALIZATION
// ===========================================================================
let db = null;
let auth = null;
if (!options.disableFirebase) {
  try {
    const adminFirebase = initAdminFirebase(path.resolve('./firebase-applet-config.json'));
    db = adminFirebase.db;
    auth = adminFirebase.auth;
    if (db && !quiet) {
      console.log('Firebase Admin SDK Initialized Successfully with db:', adminFirebase.config?.firestoreDatabaseId || 'default');
    }
  } catch (error) {
    console.error('Failed to initialize Firebase Admin SDK:', error?.message || error);
  }
}

// Safe Firestore collection reader with local fallback
async function getCollectionDocs(collName, defaultData) {
  if (!db) return defaultData;
  try {
    const snapshot = await getDocs(collection(db, collName));
    if (snapshot.empty) return defaultData;
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn(`Firestore read fallback for [${collName}]:`, err.message);
    return defaultData;
  }
}

// ===========================================================================
// 3. BACKGROUND CLOUD SYNC WORKER (SQLite is_synced=0 -> Firestore)
// ===========================================================================
let syncWorkerRunning = false;
async function runBackgroundAutoSync() {
  if (syncWorkerRunning || !sqliteDb || !db) return;
  syncWorkerRunning = true;
  let syncedThisRun = 0;
  try {
    const pendingTenants = sqliteDb.prepare('SELECT * FROM local_tenants WHERE is_synced = 0 LIMIT 25').all();
    for (const t of pendingTenants) {
      try {
        await setDoc(doc(db, 'clients', t.id), {
          id: t.id,
          tenant_id: t.tenant_id,
          idempotency_key: t.idempotency_key,
          full_name: t.full_name,
          email: t.email,
          email_blind_idx: t.email_blind_idx || '',
          company_name: t.company_name,
          business_type: t.business_type,
          business_size: t.business_size,
          country: t.country,
          city: t.city,
          address: t.address,
          vault_encrypted: isEncryptedCiphertext(t.email),
          status: t.status || 'PENDING',
          is_synced: 1,
          created_at: t.created_at,
          synced_at: new Date().toISOString()
        }, { merge: true });
        sqliteDb.prepare('UPDATE local_tenants SET is_synced = 1 WHERE id = ?').run(t.id);
        syncedThisRun += 1;
      } catch {
        break;
      }
    }

    const pendingOrders = sqliteDb.prepare('SELECT * FROM local_pos_orders WHERE is_synced = 0 LIMIT 25').all();
    for (const ord of pendingOrders) {
      try {
        await addDoc(collection(db, 'retail_orders'), { ...ord, is_synced: 1, synced_at: new Date().toISOString() });
        sqliteDb.prepare('UPDATE local_pos_orders SET is_synced = 1 WHERE id = ?').run(ord.id);
      } catch {
        break;
      }
    }

    const pendingStudents = sqliteDb.prepare('SELECT * FROM local_school_students WHERE is_synced = 0 LIMIT 25').all();
    for (const st of pendingStudents) {
      try {
        await setDoc(doc(db, 'school_students', st.id), {
          id: st.id,
          tenant_id: st.tenant_id || 'tenant-root-platform',
          rollNo: st.roll_no,
          fullName: st.full_name,
          grade: st.grade,
          section: st.section,
          guardianName: st.guardian_name,
          phone: st.phone,
          feeStatus: st.fee_status,
          admissionDate: st.admission_date,
          status: st.status,
          is_synced: 1,
          synced_at: new Date().toISOString()
        });
        sqliteDb.prepare('UPDATE local_school_students SET is_synced = 1 WHERE id = ?').run(st.id);
      } catch {
        break;
      }
    }

    const pendingFees = sqliteDb.prepare('SELECT * FROM local_school_fees WHERE is_synced = 0 LIMIT 25').all();
    for (const fee of pendingFees) {
      try {
        await setDoc(doc(db, 'school_fees', fee.id), {
          id: fee.id,
          tenant_id: fee.tenant_id || 'tenant-root-platform',
          challanNo: fee.challan_no,
          studentId: fee.student_id || '',
          studentName: fee.student_name,
          rollNo: fee.roll_no,
          grade: fee.grade,
          month: fee.month,
          tuition: fee.tuition,
          labFee: fee.lab_fee,
          discount: fee.discount,
          total: fee.total,
          status: fee.status,
          dueDate: fee.due_date,
          paidDate: fee.paid_date,
          is_synced: 1,
          synced_at: new Date().toISOString()
        });
        sqliteDb.prepare('UPDATE local_school_fees SET is_synced = 1 WHERE id = ?').run(fee.id);
      } catch {
        break;
      }
    }

    const pendingAtt = sqliteDb.prepare('SELECT * FROM local_school_attendance WHERE is_synced = 0 LIMIT 30').all();
    for (const att of pendingAtt) {
      try {
        await setDoc(doc(db, 'school_attendance', att.id), {
          id: att.id,
          tenant_id: att.tenant_id || 'tenant-root-platform',
          studentId: att.student_id,
          rollNo: att.roll_no,
          studentName: att.student_name,
          grade: att.grade,
          memberCategory: att.member_category || 'student',
          status: att.status,
          date: att.date,
          gateName: att.gate_name || 'Camera Face Terminal · IN',
          verificationMode: att.verification_mode,
          confidenceScore: Number(att.confidence_score ?? 0),
          verifiedBy: att.verified_by || 'Camera Face Verification',
          markedByRole: att.marked_by_role || 'kiosk',
          is_synced: 1,
          synced_at: new Date().toISOString()
        });
        sqliteDb.prepare('UPDATE local_school_attendance SET is_synced = 1 WHERE id = ?').run(att.id);
        syncedThisRun += 1;
      } catch {
        break;
      }
    }

    try {
      const pendingFaces = sqliteDb.prepare('SELECT * FROM local_school_face_profiles WHERE is_synced = 0 LIMIT 25').all();
      for (const fp of pendingFaces) {
        try {
          let desc = [];
          try { desc = JSON.parse(fp.face_descriptor_json || '[]'); } catch {}
          await setDoc(doc(db, 'school_face_profiles', fp.id), {
            id: fp.id,
            tenant_id: fp.tenant_id || 'tenant-root-platform',
            memberId: fp.member_id,
            memberCategory: fp.member_category,
            memberName: fp.member_name,
            memberCode: fp.member_code || '',
            gradeOrDept: fp.grade_or_dept || '',
            faceDescriptor: desc,
            facePhotoData: fp.face_photo_data || '',
            faceHash: fp.face_hash,
            qualityScore: Number(fp.quality_score ?? 92),
            liteEnabled: fp.lite_enabled !== 0,
            enrolledBy: fp.enrolled_by || 'kiosk',
            enrolledAt: fp.enrolled_at,
            is_synced: 1,
            synced_at: new Date().toISOString()
          });
          sqliteDb.prepare('UPDATE local_school_face_profiles SET is_synced = 1 WHERE id = ?').run(fp.id);
          syncedThisRun += 1;
        } catch {
          break;
        }
      }
    } catch {}

    try {
      const pendingFingerprints = sqliteDb.prepare('SELECT * FROM local_school_fingerprint_profiles WHERE is_synced = 0 LIMIT 25').all();
      for (const bfp of pendingFingerprints) {
        try {
          let desc = [];
          try { desc = JSON.parse(bfp.fingerprint_descriptor_json || '[]'); } catch {}
          await setDoc(doc(db, 'school_fingerprint_profiles', bfp.id), {
            id: bfp.id,
            tenant_id: bfp.tenant_id || 'tenant-root-platform',
            memberId: bfp.member_id,
            memberCategory: bfp.member_category,
            memberName: bfp.member_name,
            memberCode: bfp.member_code || '',
            gradeOrDept: bfp.grade_or_dept || '',
            fingerLabel: bfp.finger_label || 'Right Index',
            scannerType: bfp.scanner_type || 'device_webauthn',
            credentialId: bfp.credential_id || '',
            publicKeySpki: bfp.public_key_spki || '',
            fingerprintDescriptor: desc,
            fingerprintPreviewData: bfp.fingerprint_preview_data || '',
            fingerprintHash: bfp.fingerprint_hash,
            qualityScore: Number(bfp.quality_score ?? 95),
            liteEnabled: bfp.lite_enabled !== 0,
            enrolledBy: bfp.enrolled_by || 'kiosk',
            enrolledAt: bfp.enrolled_at,
            is_synced: 1,
            synced_at: new Date().toISOString()
          });
          sqliteDb.prepare('UPDATE local_school_fingerprint_profiles SET is_synced = 1 WHERE id = ?').run(bfp.id);
          syncedThisRun += 1;
        } catch {
          break;
        }
      }
    } catch {}

    try {
      const pendingPrincipals = sqliteDb.prepare('SELECT * FROM local_school_principals WHERE is_synced = 0 LIMIT 25').all();
      for (const p of pendingPrincipals) {
        try {
          await setDoc(doc(db, 'school_principals', p.id), {
            id: p.id,
            tenant_id: p.tenant_id || 'tenant-root-platform',
            empCode: p.emp_code,
            name: p.name,
            roleTitle: p.role_title,
            department: p.department || 'Executive Directorate',
            phone: p.phone || '',
            email: p.email || '',
            shift: p.shift || 'Full Day (07:30 AM - 04:00 PM)',
            status: p.status || 'ACTIVE',
            attendanceStatus: p.attendance_status || 'Absent',
            faceEnrolled: p.face_enrolled === 1,
            liteEnabled: p.lite_enabled !== 0,
            is_synced: 1,
            synced_at: new Date().toISOString()
          });
          sqliteDb.prepare('UPDATE local_school_principals SET is_synced = 1 WHERE id = ?').run(p.id);
          syncedThisRun += 1;
        } catch {
          break;
        }
      }
    } catch {}

    try {
      const pendingPasskeys = sqliteDb.prepare('SELECT * FROM auth_passkeys WHERE is_synced = 0 LIMIT 25').all();
      for (const pk of pendingPasskeys) {
        try {
          await setDoc(doc(db, 'passkeys', pk.id), {
            id: pk.id,
            credential_id: pk.credential_id,
            tenant_id: pk.tenant_id || 'tenant-root-platform',
            user_id: pk.user_id,
            email: pk.email,
            email_blind_idx: pk.email_blind_idx || '',
            public_key_spki: pk.public_key_spki || '',
            device_label: pk.device_label || 'Device Passkey',
            role: pk.role || 'client_admin',
            portal_type: pk.portal_type || 'platform',
            vault_encrypted: isEncryptedCiphertext(pk.email),
            is_synced: 1,
            created_at: pk.created_at || new Date().toISOString(),
            last_used_at: pk.last_used_at || null,
            synced_at: new Date().toISOString()
          });
          sqliteDb.prepare('UPDATE auth_passkeys SET is_synced = 1 WHERE id = ?').run(pk.id);
          syncedThisRun += 1;
        } catch {
          break;
        }
      }
    } catch {}

    try {
      const pendingGateways = sqliteDb.prepare('SELECT * FROM local_school_payment_gateways WHERE is_synced = 0 LIMIT 25').all();
      for (const gw of pendingGateways) {
        try {
          await setDoc(doc(db, 'school_payment_gateways', gw.id), {
            id: gw.id,
            tenant_id: gw.tenant_id || 'tenant-root-platform',
            branchId: gw.branch_id || 'ALL',
            wingId: gw.wing_id || 'ALL',
            providerKey: gw.provider_key,
            displayName: gw.display_name,
            category: gw.category,
            accountTitle: gw.account_title || '',
            accountNumber: gw.account_number || '',
            iban: gw.iban || '',
            raastId: gw.raast_id || '',
            bankName: gw.bank_name || '',
            branchCode: gw.branch_code || '',
            tillId: gw.till_id || '',
            billerCode: gw.biller_code || '',
            merchantId: gw.merchant_id || '',
            feeType: gw.fee_type || 'none',
            feeValue: Number(gw.fee_value || 0),
            verificationMode: gw.verification_mode || 'slip_review',
            isEnabled: gw.is_enabled === 1,
            isDefault: gw.is_default === 1,
            is_synced: 1,
            synced_at: new Date().toISOString()
          });
          sqliteDb.prepare('UPDATE local_school_payment_gateways SET is_synced = 1 WHERE id = ?').run(gw.id);
          syncedThisRun += 1;
        } catch {
          break;
        }
      }
    } catch {}

    try {
      const pendingPgTxns = sqliteDb.prepare('SELECT * FROM local_school_payment_transactions WHERE is_synced = 0 LIMIT 25').all();
      for (const tx of pendingPgTxns) {
        try {
          await setDoc(doc(db, 'school_payment_transactions', tx.id), {
            id: tx.id,
            tenant_id: tx.tenant_id || 'tenant-root-platform',
            branchId: tx.branch_id || 'BR-LHR-01',
            wingId: tx.wing_id || 'WNG-LHR-SR',
            txnRef: tx.txn_ref,
            challanNo: tx.challan_no || '',
            gatewayId: tx.gateway_id,
            gatewayName: tx.gateway_name,
            providerKey: tx.provider_key,
            studentId: tx.student_id || '',
            studentName: tx.student_name,
            rollNo: tx.roll_no || '',
            grade: tx.grade || '',
            baseAmount: Number(tx.base_amount || 0),
            gatewayFee: Number(tx.gateway_fee || 0),
            totalAmount: Number(tx.total_amount || 0),
            currency: tx.currency || 'PKR',
            status: tx.status || 'PENDING_VERIFICATION',
            proofReference: tx.proof_reference || '',
            proofNotes: tx.proof_notes || '',
            proofScreenshot: (tx.proof_screenshot && tx.proof_screenshot.length <= 450000) ? tx.proof_screenshot : '',
            hasProofScreenshot: Boolean(tx.proof_screenshot),
            submittedByName: tx.submitted_by_name || '',
            submittedByRole: tx.submitted_by_role || 'parent',
            verifiedBy: tx.verified_by || '',
            linkedFeeId: tx.linked_fee_id || '',
            createdAt: tx.created_at || new Date().toISOString(),
            is_synced: 1,
            synced_at: new Date().toISOString()
          });
          sqliteDb.prepare('UPDATE local_school_payment_transactions SET is_synced = 1 WHERE id = ?').run(tx.id);
          syncedThisRun += 1;
        } catch {
          break;
        }
      }
    } catch {}

    observability.recordSyncRun({ ok: true, syncedCount: syncedThisRun });
  } catch (syncErr) {
    observability.recordSyncRun({ ok: false, error: syncErr });
  } finally {
    syncWorkerRunning = false;
  }
}

let syncIntervalId = null;
let syncTimeoutId = null;
if (!options.disableBackgroundSync) {
  syncIntervalId = setInterval(runBackgroundAutoSync, 30000);
  syncIntervalId.unref();
  syncTimeoutId = setTimeout(runBackgroundAutoSync, 3000);
  syncTimeoutId.unref();
}

// ===========================================================================
// 4. EXPRESS API GATEWAY & MODULAR DOMAIN ROUTER MOUNTING
// ===========================================================================
const app = express();
app.disable('x-powered-by');
const TRUST_PROXY_HOPS = Math.max(1, Number(process.env.SCS_TRUST_PROXY_HOPS) || 1);
app.set('trust proxy', TRUST_PROXY_HOPS);
app.use(observability.requestMiddleware());

// Optional Edge WAF Origin-Lock: when SCS_EDGE_ORIGIN_SECRET is configured,
// only requests arriving through Cloudflare / Google Cloud Armor injecting X-SCS-Origin-Secret are allowed.
const EDGE_ORIGIN_SECRET = String(process.env.SCS_EDGE_ORIGIN_SECRET || '').trim();
if (EDGE_ORIGIN_SECRET) {
  const expectedBuf = Buffer.from(EDGE_ORIGIN_SECRET, 'utf8');
  app.use((req, res, next) => {
    if (req.path === '/healthz' || req.path === '/readyz') return next();
    const provided = String(req.headers['x-scs-origin-secret'] || '').trim();
    const providedBuf = Buffer.from(provided, 'utf8');
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return res.status(403).json({
        ok: false,
        code: 'ORIGIN_DIRECT_ACCESS_BLOCKED',
        message: 'Direct origin access denied. Route traffic through the configured edge WAF.'
      });
    }
    return next();
  });
}

// Enterprise Security Headers (Anti-XSS, Anti-MIME Sniffing, HSTS, No-Cache Auth; allow AI Studio iframe preview)
const FORCE_HTTPS_IN_PROD = Boolean(options.forceHttps ?? (process.env.SCS_FORCE_HTTPS === 'true'));
app.use((req, res, next) => {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isHttps = Boolean(req.secure || forwardedProto === 'https');
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  const isLocalHost = hostHeader.startsWith('localhost') || hostHeader.startsWith('127.0.0.1') || hostHeader.startsWith('[::1]');

  if (FORCE_HTTPS_IN_PROD && !isLocalHost && forwardedProto === 'http' && !['/healthz', '/_healthz', '/readyz', '/_readyz', '/health', '/_health'].includes(req.path)) {
    if (req.path.startsWith('/api')) {
      return res.status(403).json({
        ok: false,
        code: 'HTTPS_REQUIRED',
        message: 'Encrypted HTTPS transport is required in production.'
      });
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      return res.redirect(301, `https://${hostHeader}${req.originalUrl}`);
    }
    return res.status(403).json({ ok: false, code: 'HTTPS_REQUIRED', message: 'HTTPS required.' });
  }

  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=*, microphone=*, publickey-credentials-get=*, publickey-credentials-create=*, geolocation=(), payment=()');
  if (req.path.startsWith('/api/auth') || req.path.startsWith('/api/license')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
});

const EXTRA_CORS_ORIGINS = String(process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function isAllowedCorsOrigin(origin, req) {
  if (!origin) return true;
  if (
    origin === 'capacitor://localhost' ||
    origin === 'ionic://localhost' ||
    origin === 'https://localhost' ||
    origin === 'http://localhost'
  ) {
    return true;
  }
  if (EXTRA_CORS_ORIGINS.includes(origin)) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    const reqHost = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim().toLowerCase();
    if (reqHost && parsed.host.toLowerCase() === reqHost) {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return true;
    }
    if (parsed.protocol === 'https:' && host.endsWith('.run.app')) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

app.use((req, res, next) => {
  cors({
    origin: (origin, callback) => {
      if (isAllowedCorsOrigin(origin, req)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true
  })(req, res, next);
});
app.use(express.json({
  limit: '8mb',
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({
  extended: true,
  limit: '2mb',
  verify: (req, _res, buf) => {
    if (!req.rawBody) {
      req.rawBody = buf;
    }
  }
}));

// Prototype-Pollution & Null-Byte Payload Sanitizer
function scrubDangerousKeys(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 8) return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => scrubDangerousKeys(item, depth + 1));
  }
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (typeof v === 'string') {
      clean[k] = v.replace(/\0/g, '');
    } else {
      clean[k] = scrubDangerousKeys(v, depth + 1);
    }
  }
  return clean;
}

app.use('/api', (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = scrubDangerousKeys(req.body);
  }
  next();
});

// Global In-Flight Request Load Shedder (protects event loop & health probes under extreme floods)
let activeInFlightRequests = 0;
const maxInFlightRequests = Math.max(50, Number(options.maxInFlightRequests ?? process.env.SCS_MAX_INFLIGHT_REQUESTS ?? 2500));
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path.startsWith('/metrics')) return next();
  if (activeInFlightRequests >= maxInFlightRequests) {
    res.setHeader('Retry-After', '2');
    return res.status(503).json({
      ok: false,
      code: 'SERVICE_OVERLOADED',
      message: 'Traffic surge shield active. Please retry shortly.'
    });
  }
  activeInFlightRequests += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeInFlightRequests = Math.max(0, activeInFlightRequests - 1);
  };
  res.on('finish', release);
  res.on('close', release);
  next();
});

// Global API Bot / Flood Rate Limiter (Bounded Sliding Window per IP - Zero-OOM under IP floods)
const apiRateMap = new BoundedMap(50000);
const ratePruneIntervalId = setInterval(() => {
  const cutoff = Date.now() - 60000;
  for (const [ip, hits] of Array.from(apiRateMap.entries())) {
    const recent = hits.filter((ts) => ts > cutoff);
    if (recent.length === 0) apiRateMap.delete(ip);
    else if (recent.length !== hits.length) apiRateMap.set(ip, recent);
  }
}, 60000);
ratePruneIntervalId.unref();

const rateLimitMaxPerMin = Number(options.rateLimitMaxPerMin ?? process.env.SCS_API_RATE_LIMIT ?? 240);
app.use('/api', (req, res, next) => {
  if (options.disableRateLimit || req.path === '/health' || req.path.startsWith('/metrics')) return next();
  const ip = req.ip || req.headers['x-forwarded-for'] || '127.0.0.1';
  const now = Date.now();
  const recent = (apiRateMap.get(ip) || []).filter((ts) => ts > now - 60000);
  if (recent.length >= rateLimitMaxPerMin) {
    res.setHeader('Retry-After', '5');
    return res.status(429).json({
      ok: false,
      code: 'GLOBAL_RATE_LIMIT',
      message: 'Too many requests detected from your network. Please slow down.'
    });
  }
  recent.push(now);
  apiRateMap.set(ip, recent);
  next();
});

// Health, Readiness & Live Observability Probes
app.get(['/healthz', '/_healthz', '/health', '/_health', '/api/health'], (req, res) => {
  res.status(200).json({ status: 'HEALTHY', service: 'SoftCode Enterprise', timestamp: new Date().toISOString() });
});

app.get(['/readyz', '/_readyz'], (req, res) => {
  let sqliteReady = false;
  if (sqliteDb) {
    try {
      sqliteDb.prepare('SELECT 1 AS ok').get();
      sqliteReady = true;
    } catch {}
  }
  const status = sqliteReady ? 200 : 503;
  res.status(status).json({
    status: sqliteReady ? 'READY' : 'DEGRADED',
    sqlite: sqliteReady ? 'UP' : 'DOWN',
    timestamp: new Date().toISOString()
  });
});

app.get('/api/metrics', (req, res) => {
  if (!authorizeMetricsRequest(req)) {
    return res.status(401).json({ ok: false, code: 'METRICS_UNAUTHORIZED', message: 'Valid metrics token required.' });
  }
  res.json(observability.getMetricsSnapshot(sqliteDb));
});

app.get('/api/metrics/prometheus', (req, res) => {
  if (!authorizeMetricsRequest(req)) {
    return res.status(401).type('text/plain').send('# unauthorized\n');
  }
  res.type('text/plain; version=0.0.4').send(observability.toPrometheusText(sqliteDb));
});

// A. SoftCodeSolution Company Platform, Auth Security & SuperAdmin Governance
const cryptoVault = getCryptoVault(sqliteDb);
const vaultFor = (domainKey) => cryptoVault.createDomainVaultMiddleware(domainKey, db);
const sessionAuth = createSessionAuth(sqliteDb);
const { requireAuthSession, requireSuperAdmin } = sessionAuth;

mountSoftCodePlatform(app, { sqliteDb, db, sqliteDbPath: SQLITE_DB_PATH, getCollectionDocs, sessionAuth, observability, fetchImpl: options.fetchImpl });

const authRouter = createAuthRouter(sqliteDb, db, sessionAuth);
app.use('/api/auth', authRouter);
app.use('/api/superadmin/security', authRouter);
app.use('/api', authRouter);

const superAdminRouter = createSuperAdminRouter(sqliteDb, db, sessionAuth);
app.use('/api/superadmin', requireSuperAdmin, vaultFor('superadmin_core'), superAdminRouter);
app.use('/api', superAdminRouter);

// Scoped authentication gate for /api/school:
// All tenant school endpoints require a valid signed Bearer session EXCEPT:
//   1. HMAC-signed video recording playback (?mt=...) used directly by HTML <video src>
//   2. Payment gateway IPN callbacks (/payment-gateways/webhook*), verified via gateway secret/HMAC
//   3. Hardware biometric terminal punches (/attendance/hardware-punch) authenticating via deviceId + deviceSecret
const requireSchoolSessionGate = (req, res, next) => {
  if ((req.method === 'GET' || req.method === 'HEAD') && /^\/live-classes\/recordings\/[^/]+\/media$/.test(req.path) && String(req.query?.mt || '').trim()) {
    return next();
  }
  if (req.method === 'POST' && (req.path === '/payment-gateways/webhook' || /^\/payment-gateways\/webhook\/[^/]+$/.test(req.path))) {
    return next();
  }
  if (req.method === 'POST' && req.path === '/attendance/hardware-punch') {
    const authHeader = String(req.headers?.authorization || '');
    const rawBearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const isSessionBearer = rawBearer.startsWith('scs_v');
    const deviceSecret = String(req.headers?.['x-device-secret'] || req.body?.deviceSecret || (!isSessionBearer ? rawBearer : '') || '').trim();
    const deviceId = String(req.headers?.['x-device-id'] || req.body?.deviceId || req.body?.hardwareDeviceId || '').trim();
    if (deviceId && deviceSecret) {
      return next();
    }
  }
  return requireAuthSession(req, res, next);
};

// B. All 33 Business Domain Routers (Mounted cleanly on /api/<domain> with Zero-Trust Session Auth & CryptoVault Encryption)
app.use('/api/accounting', requireAuthSession, vaultFor('accounting_tax'), createAccountingRouter(sqliteDb, db));
app.use('/api/auto', requireAuthSession, vaultFor('auto_workshop'), createAutoRouter(sqliteDb, db));
app.use('/api/bakery', requireAuthSession, vaultFor('bakery_confectionery'), createBakeryRouter(sqliteDb, db));
app.use('/api/salon', requireAuthSession, vaultFor('beauty_salon'), createSalonRouter(sqliteDb, db));
app.use('/api/car-rental', requireAuthSession, vaultFor('car_rental'), createCarRentalRouter(sqliteDb, db));
app.use('/api/catering', requireAuthSession, vaultFor('catering_services'), createCateringRouter(sqliteDb, db));
app.use('/api/cleaning', requireAuthSession, vaultFor('cleaning_janitorial'), createCleaningRouter(sqliteDb, db));
app.use('/api/coaching', requireAuthSession, vaultFor('coaching_academy'), createCoachingRouter(sqliteDb, db));
app.use('/api/construction', requireAuthSession, vaultFor('construction_contractor'), createConstructionRouter(sqliteDb, db));
app.use('/api/dental', requireAuthSession, vaultFor('dental_clinic'), createDentalRouter(sqliteDb, db));
app.use('/api/diagnostic-lab', requireAuthSession, vaultFor('diagnostic_lab'), createLabRouter(sqliteDb, db));
app.use('/api/marketing', requireAuthSession, vaultFor('digital_marketing_agency'), createMarketingRouter(sqliteDb, db));

const ecommerceRouter = createEcommerceRouter(sqliteDb, db);
const fulfillmentRouter = createFulfillmentRouter(sqliteDb, db);
app.use('/api/ecommerce', requireAuthSession, vaultFor('ecommerce_fulfillment'), ecommerceRouter);
app.use('/api/ecommerce', requireAuthSession, vaultFor('ecommerce_fulfillment'), fulfillmentRouter);
app.use('/api/fulfillment', requireAuthSession, vaultFor('ecommerce_fulfillment'), fulfillmentRouter);

app.use('/api/events', requireAuthSession, vaultFor('event_management'), createEventsRouter(sqliteDb, db));
app.use('/api/gym', requireAuthSession, vaultFor('gym_fitness'), createGymRouter(sqliteDb, db));
app.use('/api/clinic', requireAuthSession, vaultFor('hospital_clinic'), createClinicRouter(sqliteDb, db));
app.use('/api/hospital', requireAuthSession, vaultFor('hospital_clinic'), createHospitalRouter(sqliteDb, db));
app.use('/api/hotel', requireAuthSession, vaultFor('hotel_hospitality'), createHotelRouter(sqliteDb, db));

const legalRouter = createLegalRouter(sqliteDb, db);
app.use('/api/law-firm', requireAuthSession, vaultFor('law_firm'), legalRouter);
app.use('/api/legal', requireAuthSession, vaultFor('law_firm'), legalRouter);

const logisticsRouter = createLogisticsRouter(sqliteDb, db);
app.use('/api/logistics', requireAuthSession, vaultFor('logistics_courier'), logisticsRouter);
app.use('/api/cargo', requireAuthSession, vaultFor('logistics_courier'), logisticsRouter);

app.use('/api/manufacturing', requireAuthSession, vaultFor('manufacturing_plant'), createManufacturingRouter(sqliteDb, db));
app.use('/api/ngo', requireAuthSession, vaultFor('ngo_charity'), createNgoRouter(sqliteDb, db));
app.use('/api/pharmacy', requireAuthSession, vaultFor('pharmacy_store'), createPharmacyRouter(sqliteDb, db));
app.use('/api/media-studio', requireAuthSession, vaultFor('photography_studio'), createMediaRouter(sqliteDb, db));

const propertyRouter = createPropertyRouter(sqliteDb, db);
const realEstateRouter = createRealEstateRouter(sqliteDb, db);
app.use('/api/properties', requireAuthSession, vaultFor('real_estate'), propertyRouter);
app.use('/api/realty', requireAuthSession, vaultFor('real_estate'), realEstateRouter);
app.use('/api/real-estate', requireAuthSession, vaultFor('real_estate'), realEstateRouter);

app.use('/api/restaurant', requireAuthSession, vaultFor('restaurant_cafe'), createRestaurantRouter(sqliteDb, db));
app.use('/api/retail', requireAuthSession, vaultFor('retail_pos'), createRetailRouter(sqliteDb, db));
app.use('/api/school', requireSchoolSessionGate, vaultFor('school_business'), createSchoolRouter(sqliteDb, db, getCollectionDocs));
app.use('/api/solar', requireAuthSession, vaultFor('solar_energy'), createSolarRouter(sqliteDb, db));
app.use('/api/supermarket', requireAuthSession, vaultFor('supermarket_grocery'), createSupermarketRouter(sqliteDb, db));
app.use('/api/travel', requireAuthSession, vaultFor('travel_agency'), createTravelRouter(sqliteDb, db));
app.use('/api/veterinary', requireAuthSession, vaultFor('veterinary_clinic'), createVeterinaryRouter(sqliteDb, db));
app.use('/api/vocational', requireAuthSession, vaultFor('vocational_training'), createVocationalRouter(sqliteDb, db));
app.use('/api/wholesale', requireAuthSession, vaultFor('wholesale_distribution'), createWholesaleRouter(sqliteDb, db));

// ===========================================================================
// 5. STATIC FRONTEND HOSTING, AUTOMATED BUILD GUARD & SPA FALLBACK
// ===========================================================================
const candidateDistDirs = [
  path.resolve('./frontend/dist/softcode-ui/browser'),
  path.resolve('./dist/softcode-ui/browser'),
  path.resolve('./frontend/dist/browser'),
  path.resolve('./dist/browser'),
  path.resolve('./frontend/dist/softcode-ui'),
  path.resolve('./dist/softcode-ui'),
  path.resolve('./dist/softcodesolution/browser'),
  path.resolve('./dist/frontend/browser'),
  path.resolve('./frontend/dist'),
  path.resolve('./dist'),
  path.resolve('./frontend/public'),
  path.resolve('./public')
];

for (const dir of candidateDistDirs) {
  if (fs.existsSync(dir)) {
    app.use(express.static(dir, {
      maxAge: '1h',
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js') || filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      }
    }));
  }
}

app.use((req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/health')) {
    return next();
  }
  for (const dir of candidateDistDirs) {
    if (fs.existsSync(dir)) {
      const cleanPath = decodeURIComponent(req.path).replace(/^\/+/, '');
      if (cleanPath) {
        const filePath = path.join(dir, cleanPath);
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          return res.sendFile(filePath);
        }
      }
    }
  }
  next();
});

function findIndexHtml() {
  const candidateIndexFiles = [
    path.resolve('./dist/index.html'),
    path.resolve('./dist/softcode-ui/browser/index.html'),
    path.resolve('./frontend/dist/softcode-ui/browser/index.html'),
    path.resolve('./frontend/dist/browser/index.html'),
    path.resolve('./dist/browser/index.html'),
    path.resolve('./frontend/dist/softcode-ui/index.html'),
    path.resolve('./dist/softcode-ui/index.html'),
    path.resolve('./dist/softcodesolution/browser/index.html'),
    path.resolve('./frontend/dist/index.html')
  ];
  for (const f of candidateIndexFiles) {
    if (fs.existsSync(f)) return f;
  }
  return null;
}

let isBuilding = false;
let lastBuildAttemptAt = 0;
function triggerBuildIfNeeded() {
  if (options.disableFrontendBuild || findIndexHtml() || isBuilding) return;
  const now = Date.now();
  if (now - lastBuildAttemptAt < 15000) return;
  isBuilding = true;
  lastBuildAttemptAt = now;
  exec('pgrep -f "[n]g build"', (pgrepErr, pgrepOut) => {
    if (!pgrepErr && pgrepOut && pgrepOut.trim()) {
      console.log('[Softcode] External ng build already running, waiting before retry...');
      isBuilding = false;
      return;
    }
    console.log('[Softcode] Frontend build not detected. Initiating automated build...');
    exec('npm run build', { maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      isBuilding = false;
      if (err) {
        console.error('[Softcode] Build failed:', err.message || err);
        if (stderr) console.error(stderr.slice(-2000));
      } else {
        console.log('[Softcode] Frontend build completed successfully!');
      }
    });
  });
}
triggerBuildIfNeeded();

app.use((req, res, next) => {
  if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api') || req.path.startsWith('/health')) {
    return next();
  }
  const indexFile = findIndexHtml();
  if (indexFile) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(indexFile);
  }
  triggerBuildIfNeeded();
  res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>SoftCode Solution</title>
  <meta http-equiv="refresh" content="2">
  <style>
    body { background: #090d16; color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
    .card { text-align: center; padding: 2.5rem 3rem; border-radius: 1.25rem; background: #0f172a; border: 1px solid #1e293b; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5); max-width: 480px; }
    .spinner { width: 44px; height: 44px; border: 3px solid rgba(99,102,241,0.2); border-top-color: #6366f1; border-radius: 50%; animation: spin 0.9s linear infinite; margin: 0 auto 1.5rem; }
    @keyframes spin { to { transform: rotate(360deg); } }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0 0 0.5rem; color: #fff; letter-spacing: -0.02em; }
    p { font-size: 0.9rem; color: #94a3b8; margin: 0; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <div class="spinner"></div>
    <h2>SoftCode Enterprise</h2>
    <p>Initializing enterprise modules and routing...</p>
  </div>
</body>
</html>`);
});

// Global Express Error Tracking & Alerting Boundary
app.use(observability.errorMiddleware());

  let liveSignalingHub = null;

  return {
    app,
    sqliteDb,
    db,
    observability,
    sessionAuth,
    attachLiveSignaling: (httpServer) => {
      liveSignalingHub = attachLiveRoomSignaling({ httpServer, sqliteDb });
      return liveSignalingHub;
    },
    close: () => {
      if (liveSignalingHub && typeof liveSignalingHub.close === 'function') {
        try { liveSignalingHub.close(); } catch {}
      }
      if (syncIntervalId) clearInterval(syncIntervalId);
      if (syncTimeoutId) clearTimeout(syncTimeoutId);
      if (ratePruneIntervalId) clearInterval(ratePruneIntervalId);
      if (sqliteDb && typeof sqliteDb.close === 'function') {
        try { sqliteDb.close(); } catch {}
      }
    }
  };
}

// ===========================================================================
// 6. PROCESS LIFECYCLE & PORT BINDING
// ===========================================================================
const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const { app, observability, attachLiveSignaling, close } = createApp();

  process.on('uncaughtException', (err) => {
    observability.captureError(err);
  });
  process.on('unhandledRejection', (reason) => {
    observability.captureError(reason instanceof Error ? reason : new Error(String(reason)));
  });

  const portArgIndex = process.argv.indexOf('--port');
  const portEqualsArg = process.argv.find((arg) => arg.startsWith('--port='));
  const portFromArg = portEqualsArg
    ? portEqualsArg.slice('--port='.length)
    : portArgIndex !== -1 && process.argv[portArgIndex + 1]
      ? process.argv[portArgIndex + 1]
      : null;
  const envPort =
    process.env.PORT && process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
      ? process.env.DEFAULT_APP_PORT || '3000'
      : process.env.PORT;
  const PORT = parseInt(portFromArg || envPort || process.env.DEFAULT_APP_PORT || '3000', 10);

  const server = http.createServer(app);
  // Slowloris & socket-exhaustion protection
  server.headersTimeout = 15000;
  server.requestTimeout = 30000;
  server.keepAliveTimeout = 5000;
  server.maxRequestsPerSocket = 1000;
  attachLiveSignaling(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Enterprise Platform Backend + Live Signaling running on 0.0.0.0:${PORT}`);
  });

  server.on('error', (err) => {
    console.error(`Failed to bind HTTP server on 0.0.0.0:${PORT}:`, err?.message || err);
    observability.captureError(err);
    process.exit(1);
  });

  const shutdown = (signal) => {
    console.log(`${signal} signal received: closing HTTP server`);
    server.close(() => {
      close();
      console.log('HTTP server closed');
      process.exit(0);
    });
    setTimeout(() => {
      close();
      process.exit(0);
    }, 4000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}