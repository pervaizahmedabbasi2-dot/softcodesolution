import express from 'express';
import crypto from 'crypto';
import { doc, setDoc, updateDoc } from '../auth_security/firebase_admin_db.js';
import { getCryptoVault } from '../auth_security/crypto_vault.js';
import { createSessionAuth } from '../auth_security/session_auth.js';

export const DEFAULT_LICENSES = [
  { id: 'lic-101', key: 'SCS-ENTP-9842-8819-4401', clientName: 'Apex Financial Holdings', companyName: 'Apex Financial', tier: 'ENTERPRISE_UNLIMITED', maxDevices: 50, activeDevices: 38, status: 'ACTIVE', issueDate: '2026-01-10', expiryDate: '2027-01-10', hardwareFingerprint: 'hw_99a8b1c4e2' },
  { id: 'lic-102', key: 'SCS-PROS-4712-3091-6628', clientName: 'Quantum Cloud Logistics', companyName: 'Quantum Logistics', tier: 'PROFESSIONAL_TIER', maxDevices: 15, activeDevices: 12, status: 'ACTIVE', issueDate: '2026-02-01', expiryDate: '2027-02-01', hardwareFingerprint: 'hw_33f7d2a1b9' },
  { id: 'lic-103', key: 'SCS-HYBR-8103-9941-1120', clientName: 'BioHealth Genomic Labs', companyName: 'BioHealth Labs', tier: 'ENTERPRISE_DEDICATED', maxDevices: 100, activeDevices: 91, status: 'ACTIVE', issueDate: '2025-11-15', expiryDate: '2026-11-15', hardwareFingerprint: 'hw_44b0c8d19e' },
  { id: 'lic-104', key: 'SCS-STRT-2041-5510-9082', clientName: 'Nordic Retail Group', companyName: 'Nordic Retail', tier: 'GROWTH_TIER', maxDevices: 10, activeDevices: 8, status: 'EXPIRING_SOON', issueDate: '2025-10-01', expiryDate: '2026-10-01', hardwareFingerprint: 'hw_77e1a3b5c6' }
];

function canonicalLicensePayload(lic) {
  return JSON.stringify({
    id: String(lic.id || ''),
    key: String(lic.key || ''),
    clientName: String(lic.clientName || ''),
    companyName: String(lic.companyName || ''),
    tier: String(lic.tier || ''),
    maxDevices: Number(lic.maxDevices || 0),
    issueDate: String(lic.issueDate || ''),
    expiryDate: String(lic.expiryDate || ''),
    hardwareFingerprint: String(lic.hardwareFingerprint || '')
  });
}

export function createLicensesRouter(sqliteDb, db, getCollectionDocs, existingSessionAuth = null) {
  const router = express.Router();
  const vault = getCryptoVault(sqliteDb);
  const { requireAuthSession, requireSuperAdmin } = existingSessionAuth || createSessionAuth(sqliteDb);

  if (sqliteDb) {
    for (const colDef of [
      'pq_signature TEXT',
      "pq_algorithm TEXT DEFAULT 'ML-DSA-87'",
      'pq_fingerprint TEXT',
      'ed25519_signature TEXT',
      'slh_dsa_signature TEXT'
    ]) {
      try {
        sqliteDb.exec(`ALTER TABLE platform_licenses ADD COLUMN ${colDef};`);
      } catch {
        // Column already exists
      }
    }
  }

  router.get('/license/public-key', (req, res) => {
    const pqKeys = vault.getPqPublicKeys();
    res.json({
      ok: true,
      algorithm: pqKeys.dsa.algorithm,
      standard: pqKeys.dsa.standard,
      fingerprint: pqKeys.dsa.fingerprint,
      publicKey: pqKeys.dsa.publicKey,
      fallbackHashBased: pqKeys.dsa.fallbackHashBased,
      fallbackClassical: pqKeys.dsa.fallbackClassical
    });
  });

  router.get(['/license/list', '/licenses'], requireSuperAdmin, async (req, res) => {
    let dbRows = [];
    if (sqliteDb) {
      try {
        dbRows = sqliteDb.prepare('SELECT * FROM platform_licenses ORDER BY created_at DESC').all().map((r) => ({
          id: r.id,
          key: r.license_key,
          clientName: r.client_name,
          companyName: r.company_name,
          tier: r.tier,
          maxDevices: Number(r.max_devices || 25),
          activeDevices: Number(r.active_devices || 0),
          status: r.status || 'ACTIVE',
          issueDate: r.issue_date,
          expiryDate: r.expiry_date,
          hardwareFingerprint: r.hardware_fingerprint,
          pqSignature: r.pq_signature || null,
          ed25519Signature: r.ed25519_signature || null,
          slhDsaSignature: r.slh_dsa_signature || null,
          pqAlgorithm: r.pq_algorithm || (r.pq_signature ? 'ML-DSA-87' : null),
          hybridAlgorithms: [
            r.pq_signature ? 'ML-DSA-87' : null,
            r.slh_dsa_signature ? 'SLH-DSA-SHA2-128f' : null,
            r.ed25519_signature ? 'Ed25519' : null
          ].filter(Boolean),
          pqFingerprint: r.pq_fingerprint || null,
          created_at: r.created_at
        }));
      } catch {}
    }

    const remoteLicenses = getCollectionDocs ? await getCollectionDocs('licenses', DEFAULT_LICENSES) : DEFAULT_LICENSES;
    const merged = [...dbRows];
    const seen = new Set(dbRows.map((l) => l.id));
    for (const lic of remoteLicenses) {
      if (!seen.has(lic.id)) {
        merged.push(lic);
        seen.add(lic.id);
      }
    }
    res.json({ ok: true, licenses: merged });
  });

  router.post('/license/generate', requireSuperAdmin, async (req, res) => {
    try {
      const { clientName, companyName, tier = 'ENTERPRISE_UNLIMITED', maxDevices = 25, durationDays = 365 } = req.body || {};

      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const randSegment = () => Array.from({ length: 4 }, () => chars[crypto.randomInt(0, chars.length)]).join('');
      const key = `SCS-${randSegment()}-${randSegment()}-${randSegment()}-${randSegment()}`;

      const now = new Date();
      const expiry = new Date(now.getTime() + (Number(durationDays) * 24 * 60 * 60 * 1000));

      const baseLicense = {
        id: `lic-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        key,
        clientName: clientName || companyName || 'Enterprise Partner',
        companyName: companyName || clientName || 'Enterprise Partner',
        tier,
        maxDevices: Number(maxDevices),
        activeDevices: 0,
        status: 'ACTIVE',
        issueDate: now.toISOString().split('T')[0],
        expiryDate: expiry.toISOString().split('T')[0],
        hardwareFingerprint: 'pending_first_binding',
        created_at: now.toISOString()
      };

      const pqSeal = vault.signPq(canonicalLicensePayload(baseLicense), 'softcode-license-v1');
      const newLicense = {
        ...baseLicense,
        pqSignature: pqSeal.signature,
        ed25519Signature: pqSeal.ed25519Signature,
        slhDsaSignature: pqSeal.slhDsaSignature,
        pqAlgorithm: pqSeal.algorithm,
        hybridAlgorithms: pqSeal.hybridAlgorithms,
        pqFingerprint: pqSeal.publicKeyFingerprint
      };

      if (sqliteDb) {
        try {
          sqliteDb.prepare(`
            INSERT OR REPLACE INTO platform_licenses
            (id, license_key, client_name, company_name, tier, max_devices, active_devices, status, issue_date, expiry_date, hardware_fingerprint, pq_signature, pq_algorithm, pq_fingerprint, ed25519_signature, slh_dsa_signature, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            newLicense.id, newLicense.key, newLicense.clientName, newLicense.companyName,
            newLicense.tier, newLicense.maxDevices, 0, newLicense.status,
            newLicense.issueDate, newLicense.expiryDate, newLicense.hardwareFingerprint,
            newLicense.pqSignature, newLicense.pqAlgorithm, newLicense.pqFingerprint,
            newLicense.ed25519Signature, newLicense.slhDsaSignature, newLicense.created_at
          );
        } catch (e) {}
      }

      if (db) {
        try {
          await setDoc(doc(db, 'licenses', newLicense.id), newLicense);
        } catch (err) {
          console.warn('Save license error:', err.message);
        }
      }

      res.json({ ok: true, message: 'License key created and signed with ML-DSA-87 + SLH-DSA-SHA2-128f + Ed25519', license: newLicense });
    } catch (e) {
      res.status(500).json({ ok: false, message: e.message });
    }
  });

  router.post('/license/verify', requireAuthSession, (req, res) => {
    try {
      const { license, key, id, pqSignature, ed25519Signature, slhDsaSignature } = req.body || {};
      let target = license && typeof license === 'object' ? { ...license } : null;
      const lookupKey = String(key || target?.key || '').trim();
      const lookupId = String(id || target?.id || '').trim();

      let dbRow = null;
      if (sqliteDb && (lookupKey || lookupId)) {
        try {
          dbRow = lookupId
            ? sqliteDb.prepare('SELECT * FROM platform_licenses WHERE id = ? LIMIT 1').get(lookupId)
            : sqliteDb.prepare('SELECT * FROM platform_licenses WHERE license_key = ? LIMIT 1').get(lookupKey);
        } catch {}
      }

      if (!target && dbRow) {
        target = {
          id: dbRow.id,
          key: dbRow.license_key,
          clientName: dbRow.client_name,
          companyName: dbRow.company_name,
          tier: dbRow.tier,
          maxDevices: Number(dbRow.max_devices || 25),
          status: dbRow.status,
          issueDate: dbRow.issue_date,
          expiryDate: dbRow.expiry_date,
          hardwareFingerprint: dbRow.hardware_fingerprint,
          pqSignature: dbRow.pq_signature,
          ed25519Signature: dbRow.ed25519_signature,
          slhDsaSignature: dbRow.slh_dsa_signature
        };
      }

      if (!target) {
        return res.status(404).json({ ok: false, valid: false, code: 'LICENSE_NOT_FOUND', message: 'License record not found.' });
      }

      const mldsaSig = String(pqSignature || target.pqSignature || dbRow?.pq_signature || '').trim();
      const edSig = String(ed25519Signature || target.ed25519Signature || dbRow?.ed25519_signature || '').trim();
      const slhSig = String(slhDsaSignature || target.slhDsaSignature || dbRow?.slh_dsa_signature || '').trim();

      const canonical = canonicalLicensePayload(target);
      const bundle = {};
      if (mldsaSig) bundle.signature = mldsaSig;
      if (edSig) bundle.ed25519Signature = edSig;
      if (slhSig) bundle.slhDsaSignature = slhSig;

      const signatureValid = Object.keys(bundle).length > 0
        ? vault.verifyPq(canonical, bundle, 'softcode-license-v1')
        : false;

      const verifiedLayers = {
        mlDsa87: mldsaSig ? vault.verifyPq(canonical, { signature: mldsaSig }, 'softcode-license-v1') : null,
        slhDsaSha2: slhSig ? vault.verifyPq(canonical, { slhDsaSignature: slhSig }, 'softcode-license-v1') : null,
        ed25519: edSig ? vault.verifyPq(canonical, { ed25519Signature: edSig }, 'softcode-license-v1') : null
      };

      const currentStatus = String(dbRow?.status || target.status || 'ACTIVE').toUpperCase();
      const isRevoked = currentStatus === 'REVOKED' || currentStatus === 'SUSPENDED';
      const isExpired = target.expiryDate ? new Date(`${target.expiryDate}T23:59:59Z`).getTime() < Date.now() : false;
      const valid = Boolean(signatureValid && !isRevoked && !isExpired);

      return res.json({
        ok: true,
        valid,
        signatureValid,
        verifiedLayers,
        algorithm: 'ML-DSA-87',
        hybridAlgorithms: [
          mldsaSig ? 'ML-DSA-87' : null,
          slhSig ? 'SLH-DSA-SHA2-128f' : null,
          edSig ? 'Ed25519' : null
        ].filter(Boolean),
        fingerprint: vault.mldsaFingerprint,
        status: isRevoked ? currentStatus : isExpired ? 'EXPIRED' : currentStatus,
        licenseId: target.id,
        key: target.key
      });
    } catch (e) {
      res.status(500).json({ ok: false, valid: false, message: e.message });
    }
  });

  router.post('/license/revoke', requireSuperAdmin, async (req, res) => {
    const { id } = req.body || {};
    if (sqliteDb && id) {
      try { sqliteDb.prepare("UPDATE platform_licenses SET status = 'REVOKED' WHERE id = ?").run(id); } catch (e) {}
    }
    if (db && id) {
      try {
        await setDoc(doc(db, 'licenses', id), { id, status: 'REVOKED', revoked_at: new Date().toISOString() }, { merge: true });
      } catch (e) {}
    }
    res.json({ ok: true, message: `License ${id} revoked` });
  });

  return router;
}
