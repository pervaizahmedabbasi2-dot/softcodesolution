import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import argon2 from 'argon2';
import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { doc, setDoc } from 'firebase/firestore';
import { sharedArgon2Guard } from './surge_shield.js';

export const CIPHER_PREFIX_V1 = 'enc:v1:';
export const CIPHER_PREFIX_V2 = 'enc:v2:';
const CIPHER_PREFIX = CIPHER_PREFIX_V2;
const VAULT_KEY_FILE = path.resolve('./backend/auth_security/.vault_master.key');

export function isEncryptedCiphertext(value) {
  if (value === null || value === undefined) return false;
  const str = String(value);
  return str.startsWith(CIPHER_PREFIX_V2) || str.startsWith(CIPHER_PREFIX_V1);
}

export const PROTECTED_DOMAIN_CATALOG = [
  'superadmin_core',
  'softcodesolution_platform',
  'accounting_tax',
  'auto_workshop',
  'bakery_confectionery',
  'beauty_salon',
  'car_rental',
  'catering_services',
  'cleaning_janitorial',
  'coaching_academy',
  'construction_contractor',
  'dental_clinic',
  'diagnostic_lab',
  'digital_marketing_agency',
  'ecommerce_fulfillment',
  'event_management',
  'gym_fitness',
  'hospital_clinic',
  'hotel_hospitality',
  'law_firm',
  'logistics_courier',
  'manufacturing_plant',
  'ngo_charity',
  'pharmacy_store',
  'photography_studio',
  'real_estate',
  'restaurant_cafe',
  'retail_pos',
  'school_business',
  'solar_energy',
  'supermarket_grocery',
  'travel_agency',
  'veterinary_clinic',
  'vocational_training',
  'wholesale_distribution'
];

const SENSITIVE_FIELD_SET = new Set([
  'name', 'fullName', 'full_name', 'email', 'customerEmail', 'customer_email',
  'phone', 'customerPhone', 'customer_phone', 'owner_phone', 'owner_name',
  'address', 'guardianName', 'guardian_name', 'studentName', 'student_name',
  'patient', 'patientName', 'patient_name', 'doctor', 'doctor_name',
  'customerName', 'customer_name', 'cashier', 'guestName', 'currentGuest',
  'client', 'clientName', 'recipient', 'recipientName', 'recipient_name',
  'advocate', 'judge', 'title', 'nar', 'diagnosis', 'chronic', 'notes',
  'details', 'passport', 'cnic', 'iban', 'slipReference', 'slip_reference',
  'camera_snapshot_base64', 'attendant', 'driver', 'beneficiary', 'donor',
  'vendor', 'contractor', 'owner', 'tenantName', 'contactDesk', 'memberName'
]);

const SKIP_OBJECT_KEYS = new Set(['security', 'syncStatus', 'vaultProtection', 'totals', 'algorithms', 'metrics']);

export class SoftCodeCryptoVault {
  constructor(sqliteDb) {
    this.sqliteDb = sqliteDb;
    this.dekCache = new Map(); // tenantId -> { dek: Buffer, aesKey: Buffer, chachaKey: Buffer, mode: string, expiresAt: number }
    const { masterKek, pqKek, blindKey, mlkemPublicKey, mlkemSecretKey } = this._loadOrCreateMasterKeys();
    this.masterKek = masterKek;
    this.pqKek = pqKek;
    this.blindKey = blindKey;
    this.mlkemPublicKey = mlkemPublicKey;
    this.mlkemSecretKey = mlkemSecretKey;
    this.mlkemFingerprint = crypto.createHash('blake2b512').update(this.mlkemPublicKey).digest('hex').slice(0, 32);
    this._ensureSchema();
  }

  _loadOrCreateMasterKeys() {
    let rawMaster = process.env.SCS_VAULT_MASTER_KEY;
    let rawBlind = process.env.SCS_BLIND_INDEX_KEY;

    if (!rawMaster || !rawBlind) {
      try {
        const dir = path.dirname(VAULT_KEY_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        if (fs.existsSync(VAULT_KEY_FILE)) {
          const parsed = JSON.parse(fs.readFileSync(VAULT_KEY_FILE, 'utf8'));
          rawMaster = rawMaster || parsed.masterKey;
          rawBlind = rawBlind || parsed.blindKey;
        } else {
          rawMaster = rawMaster || crypto.randomBytes(32).toString('hex');
          rawBlind = rawBlind || crypto.randomBytes(32).toString('hex');
          fs.writeFileSync(
            VAULT_KEY_FILE,
            JSON.stringify({ masterKey: rawMaster, blindKey: rawBlind, createdAt: new Date().toISOString() }, null, 2),
            { mode: 0o600 }
          );
        }
      } catch (err) {
        console.warn('[CryptoVault] Using ephemeral master key fallback:', err.message);
        rawMaster = rawMaster || crypto.randomBytes(32).toString('hex');
        rawBlind = rawBlind || crypto.randomBytes(32).toString('hex');
      }
    }

    const masterKek = Buffer.from(
      crypto.hkdfSync('sha256', Buffer.from(rawMaster, 'utf8'), Buffer.from('softcode-envelope-kek-v1'), Buffer.from('aes-256-gcm'), 32)
    );
    const pqKek = Buffer.from(
      crypto.hkdfSync('sha3-512', Buffer.from(rawMaster, 'utf8'), Buffer.from('softcode-pq-envelope-kek-v2'), Buffer.from('mlkem1024-aes256gcm-chacha20poly1305'), 32)
    );
    const pqSeed = Buffer.from(
      crypto.hkdfSync('sha3-512', Buffer.from(rawMaster, 'utf8'), Buffer.from('softcode-mlkem1024-seed-v1'), Buffer.from('ml-kem-1024'), 64)
    );
    const mlkemKeys = ml_kem1024.keygen(pqSeed);
    const blindKey = Buffer.from(
      crypto.hkdfSync('sha256', Buffer.from(rawBlind, 'utf8'), Buffer.from('softcode-blind-index-v1'), Buffer.from('hmac-sha256'), 32)
    );
    return {
      masterKek,
      pqKek,
      blindKey,
      mlkemPublicKey: mlkemKeys.publicKey,
      mlkemSecretKey: mlkemKeys.secretKey
    };
  }

  _ensureSchema() {
    if (!this.sqliteDb) return;
    try {
      this.sqliteDb.exec(`
        CREATE TABLE IF NOT EXISTS tenant_crypto_keys (
          tenant_id TEXT PRIMARY KEY,
          wrapped_dek TEXT,
          wrapped_dek_vip TEXT,
          pq_kem_ciphertext TEXT,
          crypto_suite TEXT DEFAULT 'PQ_L5_HYBRID',
          vip_salt TEXT,
          argon2_params TEXT,
          encryption_mode TEXT DEFAULT 'SERVER_MANAGED_ENVELOPE',
          key_version INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS encrypted_domain_records (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
          domain_key TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          encrypted_payload TEXT NOT NULL,
          payload_hmac TEXT,
          payload_blake2b TEXT,
          is_synced INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);

      const safeAddCol = (table, colDef) => {
        try {
          this.sqliteDb.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef};`);
        } catch {
          // Column already exists
        }
      };

      safeAddCol('tenant_crypto_keys', 'pq_kem_ciphertext TEXT');
      safeAddCol('tenant_crypto_keys', "crypto_suite TEXT DEFAULT 'PQ_L5_HYBRID'");
      safeAddCol('encrypted_domain_records', 'payload_blake2b TEXT');
      safeAddCol('local_tenants', 'email_blind_idx TEXT');
      safeAddCol('auth_users', 'email_blind_idx TEXT');
      safeAddCol('local_intruder_logs', 'email_blind_idx TEXT');
      safeAddCol('local_school_students', "tenant_id TEXT DEFAULT 'tenant-root-platform'");
      safeAddCol('local_school_teachers', "tenant_id TEXT DEFAULT 'tenant-root-platform'");
      safeAddCol('local_pos_orders', "tenant_id TEXT DEFAULT 'tenant-root-platform'");
      safeAddCol('local_pharmacy_sales', "tenant_id TEXT DEFAULT 'tenant-root-platform'");

      try {
        this.sqliteDb.exec('CREATE INDEX IF NOT EXISTS idx_local_tenants_blind_email ON local_tenants(email_blind_idx);');
        this.sqliteDb.exec('CREATE INDEX IF NOT EXISTS idx_auth_users_blind_email ON auth_users(email_blind_idx);');
        this.sqliteDb.exec('CREATE INDEX IF NOT EXISTS idx_intruder_blind_email ON local_intruder_logs(email_blind_idx);');
        this.sqliteDb.exec('CREATE INDEX IF NOT EXISTS idx_enc_domain_lookup ON encrypted_domain_records(tenant_id, domain_key, entity_type);');
      } catch {}
    } catch (err) {
      console.warn('[CryptoVault] Schema initialization notice:', err.message);
    }
  }

  _deriveCascadingKeys(baseKey32) {
    const aesKey = Buffer.from(
      crypto.hkdfSync('sha3-512', baseKey32, Buffer.from('softcode-cipher-layer-v2'), Buffer.from('aes-256-gcm'), 32)
    );
    const chachaKey = Buffer.from(
      crypto.hkdfSync('sha3-512', baseKey32, Buffer.from('softcode-cipher-layer-v2'), Buffer.from('chacha20-poly1305'), 32)
    );
    return { aesKey, chachaKey };
  }

  _derivePqHybridKek(pqSharedSecret, tid) {
    const combined = Buffer.concat([this.masterKek, Buffer.from(pqSharedSecret)]);
    return Buffer.from(
      crypto.hkdfSync('sha3-512', combined, Buffer.from('softcode-pq-hybrid-kek-v2'), Buffer.from(String(tid || 'tenant-root-platform'), 'utf8'), 32)
    );
  }

  _cacheTenantDek(tid, dek, mode = 'SERVER_MANAGED_ENVELOPE') {
    const { aesKey, chachaKey } = this._deriveCascadingKeys(dek);
    this.dekCache.set(tid, {
      dek,
      aesKey,
      chachaKey,
      mode,
      expiresAt: Date.now() + 15 * 60 * 1000
    });
    return { dek, aesKey, chachaKey, mode };
  }

  _wrapWithKeyV1(kekBuffer, dekBuffer, aad = 'softcode-dek') {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', kekBuffer, iv);
    cipher.setAAD(Buffer.from(String(aad), 'utf8'));
    const encrypted = Buffer.concat([cipher.update(dekBuffer), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${CIPHER_PREFIX_V1}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
  }

  _unwrapWithKeyV1(kekBuffer, wrappedStr, aad = 'softcode-dek') {
    if (!wrappedStr || !String(wrappedStr).startsWith(CIPHER_PREFIX_V1)) return null;
    const raw = String(wrappedStr).slice(CIPHER_PREFIX_V1.length);
    const [ivB64, tagB64, encB64] = raw.split(':');
    if (!ivB64 || !tagB64 || !encB64) return null;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const enc = Buffer.from(encB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', kekBuffer, iv);
    decipher.setAAD(Buffer.from(String(aad), 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]);
  }

  _wrapWithCascadingKeysV2(aesKey, chachaKey, plainBuffer, aad = 'softcode-dek') {
    const aadStr = String(aad);
    // Layer 1: AES-256-GCM
    const iv1 = crypto.randomBytes(12);
    const aesCipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv1, { authTagLength: 16 });
    aesCipher.setAAD(Buffer.from(aadStr, 'utf8'));
    const ct1 = Buffer.concat([aesCipher.update(plainBuffer), aesCipher.final()]);
    const tag1 = aesCipher.getAuthTag();

    // Inner envelope: iv1(12) || tag1(16) || ct1
    const innerEnvelope = Buffer.concat([iv1, tag1, ct1]);

    // Layer 2 (Cascading): ChaCha20-Poly1305 with independent derived key & nonce
    const iv2 = crypto.randomBytes(12);
    const chachaCipher = crypto.createCipheriv('chacha20-poly1305', chachaKey, iv2, { authTagLength: 16 });
    chachaCipher.setAAD(Buffer.from(`${aadStr}:v2`, 'utf8'));
    const ct2 = Buffer.concat([chachaCipher.update(innerEnvelope), chachaCipher.final()]);
    const tag2 = chachaCipher.getAuthTag();

    return `${CIPHER_PREFIX_V2}${iv2.toString('base64url')}:${tag2.toString('base64url')}:${ct2.toString('base64url')}`;
  }

  _unwrapWithCascadingKeysV2(aesKey, chachaKey, wrappedStr, aad = 'softcode-dek') {
    if (!wrappedStr || !String(wrappedStr).startsWith(CIPHER_PREFIX_V2)) return null;
    const aadStr = String(aad);
    const raw = String(wrappedStr).slice(CIPHER_PREFIX_V2.length);
    const [iv2B64, tag2B64, ct2B64] = raw.split(':');
    if (!iv2B64 || !tag2B64 || !ct2B64) return null;

    const iv2 = Buffer.from(iv2B64, 'base64url');
    const tag2 = Buffer.from(tag2B64, 'base64url');
    const ct2 = Buffer.from(ct2B64, 'base64url');
    if (iv2.length !== 12 || tag2.length !== 16) return null;

    // Reverse Layer 2: ChaCha20-Poly1305
    const chachaDecipher = crypto.createDecipheriv('chacha20-poly1305', chachaKey, iv2, { authTagLength: 16 });
    chachaDecipher.setAAD(Buffer.from(`${aadStr}:v2`, 'utf8'));
    chachaDecipher.setAuthTag(tag2);
    const innerEnvelope = Buffer.concat([chachaDecipher.update(ct2), chachaDecipher.final()]);
    if (innerEnvelope.length < 28) return null;

    const iv1 = innerEnvelope.subarray(0, 12);
    const tag1 = innerEnvelope.subarray(12, 28);
    const ct1 = innerEnvelope.subarray(28);

    // Reverse Layer 1: AES-256-GCM
    const aesDecipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv1, { authTagLength: 16 });
    aesDecipher.setAAD(Buffer.from(aadStr, 'utf8'));
    aesDecipher.setAuthTag(tag1);
    return Buffer.concat([aesDecipher.update(ct1), aesDecipher.final()]);
  }

  _wrapWithKey(baseKey32, dekBuffer, aad = 'softcode-dek') {
    const { aesKey, chachaKey } = this._deriveCascadingKeys(baseKey32);
    return this._wrapWithCascadingKeysV2(aesKey, chachaKey, dekBuffer, aad);
  }

  _unwrapWithKey(baseKey32, wrappedStr, aad = 'softcode-dek') {
    if (!wrappedStr) return null;
    const str = String(wrappedStr);
    if (str.startsWith(CIPHER_PREFIX_V2)) {
      const { aesKey, chachaKey } = this._deriveCascadingKeys(baseKey32);
      return this._unwrapWithCascadingKeysV2(aesKey, chachaKey, str, aad);
    }
    if (str.startsWith(CIPHER_PREFIX_V1)) {
      return this._unwrapWithKeyV1(baseKey32, str, aad);
    }
    return null;
  }

  digestSha3(data) {
    return crypto.createHash('sha3-512').update(data).digest('hex');
  }

  digestBlake2b(data) {
    return crypto.createHash('blake2b512').update(data).digest('hex');
  }

  hmacSha3(keyBuffer, data) {
    return crypto.createHmac('sha3-512', keyBuffer).update(data).digest('hex');
  }

  encapsulateBackupKey(secretBuffer, context = 'backup-envelope') {
    const { cipherText, sharedSecret } = ml_kem1024.encapsulate(this.mlkemPublicKey);
    const hybridKek = this._derivePqHybridKek(sharedSecret, context);
    const wrappedKey = this._wrapWithKey(hybridKek, Buffer.from(secretBuffer), context);
    return {
      algorithm: 'ML-KEM-1024+HKDF-SHA3-512+AES-256-GCM+ChaCha20-Poly1305',
      kemCiphertext: Buffer.from(cipherText).toString('base64url'),
      wrappedKey,
      blake2bFingerprint: this.digestBlake2b(wrappedKey).slice(0, 32),
      sha3Fingerprint: this.digestSha3(wrappedKey).slice(0, 32)
    };
  }

  decapsulateBackupKey(envelope, context = 'backup-envelope') {
    if (!envelope || !envelope.kemCiphertext || !envelope.wrappedKey) return null;
    const ct = Uint8Array.from(Buffer.from(String(envelope.kemCiphertext), 'base64url'));
    const sharedSecret = ml_kem1024.decapsulate(ct, this.mlkemSecretKey);
    const hybridKek = this._derivePqHybridKek(sharedSecret, context);
    return this._unwrapWithKey(hybridKek, envelope.wrappedKey, context);
  }

  blindIndex(value, purpose = 'email') {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return '';
    return crypto
      .createHmac('sha256', this.blindKey)
      .update(`${purpose}:${normalized}`)
      .digest('hex');
  }

  blindIndexPq(value, purpose = 'email') {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return '';
    return crypto
      .createHmac('sha3-512', this.blindKey)
      .update(`${purpose}:${normalized}`)
      .digest('hex');
  }

  getTenantMode(tenantId = 'tenant-root-platform') {
    const tid = String(tenantId || 'tenant-root-platform').trim();
    const cached = this.dekCache.get(tid);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.mode || 'SERVER_MANAGED_ENVELOPE';
    }
    if (this.sqliteDb) {
      try {
        const row = this.sqliteDb.prepare('SELECT encryption_mode FROM tenant_crypto_keys WHERE tenant_id = ? LIMIT 1').get(tid);
        if (row?.encryption_mode) return row.encryption_mode;
      } catch {}
    }
    return 'SERVER_MANAGED_ENVELOPE';
  }

  isTenantLocked(tenantId = 'tenant-root-platform') {
    const tid = String(tenantId || 'tenant-root-platform').trim();
    const cached = this.dekCache.get(tid);
    if (cached && cached.expiresAt > Date.now()) {
      return false;
    }
    if (this.sqliteDb) {
      try {
        const row = this.sqliteDb.prepare('SELECT encryption_mode FROM tenant_crypto_keys WHERE tenant_id = ? LIMIT 1').get(tid);
        if (row && (row.encryption_mode === 'VIP_ZERO_KNOWLEDGE' || row.encryption_mode === 'SHREDDED')) {
          return true;
        }
      } catch {}
    }
    return false;
  }

  _ensureTenantEntry(tenantId = 'tenant-root-platform') {
    const tid = String(tenantId || 'tenant-root-platform').trim();
    const cached = this.dekCache.get(tid);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }

    if (this.sqliteDb) {
      try {
        const row = this.sqliteDb.prepare('SELECT * FROM tenant_crypto_keys WHERE tenant_id = ? LIMIT 1').get(tid);
        if (row) {
          if (row.encryption_mode === 'SHREDDED') return null;
          if (row.encryption_mode === 'VIP_ZERO_KNOWLEDGE') {
            return null; // Requires explicit VIP passphrase unlock via unlockVipTenantKey
          }
          if (row.wrapped_dek) {
            let dek = null;
            if (row.pq_kem_ciphertext && String(row.wrapped_dek).startsWith(CIPHER_PREFIX_V2)) {
              try {
                const ct = Uint8Array.from(Buffer.from(String(row.pq_kem_ciphertext), 'base64url'));
                const pqSs = ml_kem1024.decapsulate(ct, this.mlkemSecretKey);
                const hybridKek = this._derivePqHybridKek(pqSs, tid);
                dek = this._unwrapWithKey(hybridKek, row.wrapped_dek, tid);
              } catch {}
            } else {
              dek = this._unwrapWithKey(this.masterKek, row.wrapped_dek, tid);
              // Transparently upgrade legacy enc:v1 wrapped DEK to ML-KEM-1024 + enc:v2 without changing DEK bytes
              if (dek && String(row.wrapped_dek).startsWith(CIPHER_PREFIX_V1)) {
                try {
                  const { cipherText, sharedSecret } = ml_kem1024.encapsulate(this.mlkemPublicKey);
                  const hybridKek = this._derivePqHybridKek(sharedSecret, tid);
                  const upgradedWrapped = this._wrapWithKey(hybridKek, dek, tid);
                  const pqCtB64 = Buffer.from(cipherText).toString('base64url');
                  this.sqliteDb.prepare(`
                    UPDATE tenant_crypto_keys
                    SET wrapped_dek = ?, pq_kem_ciphertext = ?, crypto_suite = 'PQ_L5_HYBRID', updated_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ?
                  `).run(upgradedWrapped, pqCtB64, tid);
                } catch {}
              }
            }
            if (dek) {
              return this._cacheTenantDek(tid, dek, row.encryption_mode);
            }
          }
        }
      } catch (err) {
        console.warn('[CryptoVault] Key lookup warning:', err.message);
      }
    }

    // Provision fresh 256-bit DEK protected by ML-KEM-1024 + Cascading AES-256-GCM & ChaCha20-Poly1305
    const freshDek = crypto.randomBytes(32);
    const { cipherText, sharedSecret } = ml_kem1024.encapsulate(this.mlkemPublicKey);
    const hybridKek = this._derivePqHybridKek(sharedSecret, tid);
    const wrappedDek = this._wrapWithKey(hybridKek, freshDek, tid);
    const pqCtB64 = Buffer.from(cipherText).toString('base64url');

    if (this.sqliteDb) {
      try {
        this.sqliteDb.prepare(`
          INSERT OR IGNORE INTO tenant_crypto_keys (tenant_id, wrapped_dek, pq_kem_ciphertext, crypto_suite, encryption_mode, key_version)
          VALUES (?, ?, ?, 'PQ_L5_HYBRID', 'SERVER_MANAGED_ENVELOPE', 2)
        `).run(tid, wrappedDek, pqCtB64);
      } catch (err) {
        console.warn('[CryptoVault] Key insert warning:', err.message);
      }
    }

    return this._cacheTenantDek(tid, freshDek, 'SERVER_MANAGED_ENVELOPE');
  }

  ensureTenantKey(tenantId = 'tenant-root-platform') {
    const entry = this._ensureTenantEntry(tenantId);
    return entry ? entry.dek : null;
  }

  async enableVipZeroKnowledge(tenantId, vipPassphrase) {
    const tid = String(tenantId || '').trim();
    if (!tid || !vipPassphrase || vipPassphrase.length < 8) {
      throw new Error('VIP passphrase must be at least 8 characters.');
    }

    const dek = this.ensureTenantKey(tid) || crypto.randomBytes(32);
    const salt = crypto.randomBytes(16);
    const vipMemCost = Number(process.env.ARGON2_VIP_MEMORY_KB || process.env.ARGON2_MEMORY_KB) || 262144; // 256 MB
    const vipTimeCost = 3;
    const vipParallelism = 2;
    const vipKek = await sharedArgon2Guard.run(() => argon2.hash(vipPassphrase, {
      type: argon2.argon2id,
      raw: true,
      salt,
      memoryCost: vipMemCost,
      timeCost: vipTimeCost,
      parallelism: vipParallelism,
      hashLength: 32
    }));

    const wrappedVip = this._wrapWithKey(vipKek, dek, `vip:${tid}`);
    const paramsMeta = JSON.stringify({ algorithm: 'argon2id', memoryCost: vipMemCost, timeCost: vipTimeCost, parallelism: vipParallelism });

    if (this.sqliteDb) {
      this.sqliteDb.prepare(`
        INSERT INTO tenant_crypto_keys (tenant_id, wrapped_dek, wrapped_dek_vip, pq_kem_ciphertext, crypto_suite, vip_salt, argon2_params, encryption_mode, key_version, updated_at)
        VALUES (?, NULL, ?, NULL, 'PQ_L5_HYBRID', ?, ?, 'VIP_ZERO_KNOWLEDGE', 2, CURRENT_TIMESTAMP)
        ON CONFLICT(tenant_id) DO UPDATE SET
          wrapped_dek = NULL,
          wrapped_dek_vip = excluded.wrapped_dek_vip,
          pq_kem_ciphertext = NULL,
          crypto_suite = 'PQ_L5_HYBRID',
          vip_salt = excluded.vip_salt,
          argon2_params = excluded.argon2_params,
          encryption_mode = 'VIP_ZERO_KNOWLEDGE',
          key_version = key_version + 1,
          updated_at = CURRENT_TIMESTAMP
      `).run(tid, wrappedVip, salt.toString('base64url'), paramsMeta);
    }

    // Unlock in short-lived session cache (15 min TTL)
    this._cacheTenantDek(tid, dek, 'VIP_ZERO_KNOWLEDGE');
    return {
      ok: true,
      tenantId: tid,
      mode: 'VIP_ZERO_KNOWLEDGE',
      kdf: `Argon2id (${Math.round(vipMemCost / 1024)}MB) -> Cascading AES-256-GCM + ChaCha20-Poly1305`
    };
  }

  async unlockVipTenantKey(tenantId, vipPassphrase) {
    const tid = String(tenantId || '').trim();
    if (!this.sqliteDb || !tid || !vipPassphrase) return false;

    const row = this.sqliteDb.prepare('SELECT * FROM tenant_crypto_keys WHERE tenant_id = ? LIMIT 1').get(tid);
    if (!row || !row.wrapped_dek_vip || !row.vip_salt) return false;

    let savedParams = {};
    try {
      savedParams = row.argon2_params ? JSON.parse(row.argon2_params) : {};
    } catch {}

    const usedMemCost = Number(savedParams.memoryCost) || 65536;
    const salt = Buffer.from(row.vip_salt, 'base64url');
    const vipKek = await sharedArgon2Guard.run(() => argon2.hash(vipPassphrase, {
      type: argon2.argon2id,
      raw: true,
      salt,
      memoryCost: usedMemCost,
      timeCost: Number(savedParams.timeCost) || 3,
      parallelism: Number(savedParams.parallelism) || 2,
      hashLength: 32
    }));

    try {
      const dek = this._unwrapWithKey(vipKek, row.wrapped_dek_vip, `vip:${tid}`);
      if (!dek) return false;

      // Auto-upgrade legacy <256MB VIP vaults or enc:v1 wrappings to 256MB + enc:v2 on unlock
      const targetMemCost = Number(process.env.ARGON2_VIP_MEMORY_KB || process.env.ARGON2_MEMORY_KB) || 262144;
      const needsUpgrade =
        usedMemCost < targetMemCost ||
        !String(row.wrapped_dek_vip).startsWith(CIPHER_PREFIX_V2) ||
        row.crypto_suite !== 'PQ_L5_HYBRID';

      if (needsUpgrade) {
        const newSalt = crypto.randomBytes(16);
        const newTimeCost = 3;
        const newParallelism = 2;
        const upgradedKek = await sharedArgon2Guard.run(() => argon2.hash(vipPassphrase, {
          type: argon2.argon2id,
          raw: true,
          salt: newSalt,
          memoryCost: targetMemCost,
          timeCost: newTimeCost,
          parallelism: newParallelism,
          hashLength: 32
        }));
        const upgradedWrapped = this._wrapWithKey(upgradedKek, dek, `vip:${tid}`);
        const upgradedParams = JSON.stringify({
          algorithm: 'argon2id',
          memoryCost: targetMemCost,
          timeCost: newTimeCost,
          parallelism: newParallelism
        });
        this.sqliteDb.prepare(`
          UPDATE tenant_crypto_keys
          SET wrapped_dek_vip = ?,
              crypto_suite = 'PQ_L5_HYBRID',
              vip_salt = ?,
              argon2_params = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE tenant_id = ?
        `).run(upgradedWrapped, newSalt.toString('base64url'), upgradedParams, tid);
      }

      this._cacheTenantDek(tid, dek, 'VIP_ZERO_KNOWLEDGE');
      return true;
    } catch (err) {
      if (err?.name === 'SurgeBusyError') throw err;
      return false;
    }
  }

  lockVipSession(tenantId) {
    this.dekCache.delete(String(tenantId || '').trim());
  }

  cryptoShredTenant(tenantId) {
    const tid = String(tenantId || '').trim();
    this.dekCache.delete(tid);
    if (this.sqliteDb && tid) {
      this.sqliteDb.prepare(`
        UPDATE tenant_crypto_keys
        SET wrapped_dek = NULL, wrapped_dek_vip = NULL, vip_salt = NULL, encryption_mode = 'SHREDDED', updated_at = CURRENT_TIMESTAMP
        WHERE tenant_id = ?
      `).run(tid);
    }
  }

  encryptField(tenantId, plaintext) {
    if (plaintext === null || plaintext === undefined || plaintext === '') return plaintext;
    const str = String(plaintext);
    if (isEncryptedCiphertext(str)) return str; // Already encrypted (enc:v1: or enc:v2:)

    const tid = String(tenantId || 'tenant-root-platform').trim();
    const entry = this._ensureTenantEntry(tid);
    if (!entry) return str;

    return this._wrapWithCascadingKeysV2(entry.aesKey, entry.chachaKey, Buffer.from(str, 'utf8'), tid);
  }

  decryptField(tenantId, storedValue) {
    if (storedValue === null || storedValue === undefined) return storedValue;
    const str = String(storedValue);
    if (!isEncryptedCiphertext(str)) return storedValue; // Backward-compatible plaintext

    const tid = String(tenantId || 'tenant-root-platform').trim();
    const entry = this._ensureTenantEntry(tid);
    if (!entry) return '[LOCKED_VIP_VAULT]';

    try {
      if (str.startsWith(CIPHER_PREFIX_V2)) {
        const plainBuf = this._unwrapWithCascadingKeysV2(entry.aesKey, entry.chachaKey, str, tid);
        return plainBuf ? plainBuf.toString('utf8') : '[ENCRYPTED_PROTECTED]';
      }
      const plainBuf = this._unwrapWithKeyV1(entry.dek, str, tid);
      return plainBuf ? plainBuf.toString('utf8') : '[ENCRYPTED_PROTECTED]';
    } catch {
      return '[ENCRYPTED_PROTECTED]';
    }
  }

  encryptFields(tenantId, record, fieldNames) {
    if (!record || typeof record !== 'object') return record;
    const copy = { ...record };
    for (const field of fieldNames) {
      if (copy[field] !== undefined && copy[field] !== null && copy[field] !== '') {
        copy[field] = this.encryptField(tenantId, copy[field]);
      }
    }
    return copy;
  }

  decryptFields(tenantId, record, fieldNames) {
    if (!record || typeof record !== 'object') return record;
    const copy = { ...record };
    for (const field of fieldNames) {
      if (typeof copy[field] === 'string' && isEncryptedCiphertext(copy[field])) {
        copy[field] = this.decryptField(tenantId, copy[field]);
      }
    }
    return copy;
  }

  maskSensitiveObject(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map((item) => this.maskSensitiveObject(item));
    const masked = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SENSITIVE_FIELD_SET.has(k) && v !== undefined && v !== null && v !== '') {
        masked[k] = '[LOCKED_VIP_VAULT]';
      } else if (v && typeof v === 'object') {
        masked[k] = this.maskSensitiveObject(v);
      } else {
        masked[k] = v;
      }
    }
    return masked;
  }

  saveEncryptedDomainRecord(domainKey, entityType, tenantId, record, db = null) {
    if (!this.sqliteDb || !record || typeof record !== 'object') return null;
    const tid = String(tenantId || 'tenant-root-platform').trim();
    const recId = String(record.id || `${domainKey}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`);
    const compositeId = `${tid}::${domainKey}::${entityType}::${recId}`;
    const serialized = JSON.stringify(record);
    const encryptedPayload = this.encryptField(tid, serialized);
    if (!isEncryptedCiphertext(encryptedPayload)) return null;

    const payloadHmac = this.hmacSha3(this.blindKey, `${tid}:${domainKey}:${recId}:${encryptedPayload}`);
    const payloadBlake2b = this.digestBlake2b(encryptedPayload);
    const nowIso = new Date().toISOString();

    try {
      this.sqliteDb.prepare(`
        INSERT INTO encrypted_domain_records (id, tenant_id, domain_key, entity_type, encrypted_payload, payload_hmac, payload_blake2b, is_synced, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          encrypted_payload = excluded.encrypted_payload,
          payload_hmac = excluded.payload_hmac,
          payload_blake2b = excluded.payload_blake2b,
          is_synced = 0,
          updated_at = excluded.updated_at
      `).run(compositeId, tid, domainKey, entityType, encryptedPayload, payloadHmac, payloadBlake2b, nowIso, nowIso);

      if (db) {
        setDoc(doc(db, 'encrypted_domain_records', compositeId.replace(/[:/]/g, '_')), {
          id: compositeId,
          tenant_id: tid,
          domain_key: domainKey,
          entity_type: entityType,
          encrypted_payload: encryptedPayload,
          payload_hmac: payloadHmac,
          payload_blake2b: payloadBlake2b,
          crypto_suite: 'PQ_L5_HYBRID',
          is_synced: 1,
          synced_at: nowIso
        }).then(() => {
          try {
            this.sqliteDb.prepare('UPDATE encrypted_domain_records SET is_synced = 1 WHERE id = ?').run(compositeId);
          } catch {}
        }).catch(() => {});
      }
      return compositeId;
    } catch (err) {
      console.warn(`[CryptoVault:${domainKey}] Save warning:`, err.message);
      return null;
    }
  }

  loadDecryptedDomainRecords(domainKey, entityType, tenantId) {
    if (!this.sqliteDb) return [];
    const tid = String(tenantId || 'tenant-root-platform').trim();
    try {
      const rows = this.sqliteDb.prepare(`
        SELECT * FROM encrypted_domain_records
        WHERE tenant_id = ? AND domain_key = ? AND entity_type = ?
        ORDER BY updated_at DESC, created_at DESC
        LIMIT 200
      `).all(tid, domainKey, entityType);

      const locked = this.isTenantLocked(tid);
      return rows.map((row) => {
        if (locked) {
          return {
            id: row.id.split('::').pop(),
            tenant_id: tid,
            status: 'LOCKED_VIP_VAULT',
            title: '[LOCKED_VIP_VAULT]',
            name: '[LOCKED_VIP_VAULT]',
            fullName: '[LOCKED_VIP_VAULT]',
            vault_encrypted: true
          };
        }
        const dec = this.decryptField(tid, row.encrypted_payload);
        if (dec === '[LOCKED_VIP_VAULT]' || dec === '[ENCRYPTED_PROTECTED]') {
          return { id: row.id.split('::').pop(), status: dec, vault_encrypted: true };
        }
        try {
          return JSON.parse(dec);
        } catch {
          return null;
        }
      }).filter(Boolean);
    } catch {
      return [];
    }
  }

  createDomainVaultMiddleware(domainKey, db = null) {
    const vault = this;
    return (req, res, next) => {
      const tid = String(req?.headers?.['x-tenant-id'] || req?.query?.tenantId || req?.body?.tenantId || 'tenant-root-platform').trim();
      if (!vault.isTenantLocked(tid)) {
        vault.ensureTenantKey(tid);
      }

      const originalJson = res.json.bind(res);
      res.json = (body) => {
        try {
          const reqPath = String(req?.path || '');
          const isLiveClassesRoute = reqPath.startsWith('/live-classes') || reqPath.startsWith('/academic-docs');
          if (body && typeof body === 'object' && body.ok === true) {
            const method = String(req.method || 'GET').toUpperCase();
            const locked = vault.isTenantLocked(tid);

            if (!isLiveClassesRoute && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
              for (const [k, v] of Object.entries(body)) {
                if (SKIP_OBJECT_KEYS.has(k)) continue;
                if (v && typeof v === 'object' && !Array.isArray(v) && v.id) {
                  const entityGuess = k === 'legalCase' ? 'cases' : (k.endsWith('s') ? k : k + 's');
                  vault.saveEncryptedDomainRecord(domainKey, entityGuess, tid, v, db);
                } else if (Array.isArray(v)) {
                  for (const item of v) {
                    if (item && typeof item === 'object' && item.id) {
                      vault.saveEncryptedDomainRecord(domainKey, k, tid, item, db);
                    }
                  }
                }
              }
            } else if (method === 'DELETE') {
              const deletedId = String(body.id || req?.params?.id || '').trim();
              if (deletedId && vault.sqliteDb) {
                try {
                  vault.sqliteDb
                    .prepare('DELETE FROM encrypted_domain_records WHERE tenant_id = ? AND domain_key = ? AND id LIKE ?')
                    .run(tid, domainKey, `${tid}::${domainKey}::%::${deletedId}`);
                } catch {}
              }
            } else if (!isLiveClassesRoute && method === 'GET') {
              const queryCategory = String(req?.query?.category || '').trim().toLowerCase();
              const hasFilterQuery = Object.keys(req?.query || {}).some((qk) => qk !== 'tenantId');
              const roleHeader = String(req?.headers?.['x-user-role'] || '').trim().toLowerCase();
              const isOwnerRole = !roleHeader || ['owner', 'super_admin', 'client_admin', 'admin'].includes(roleHeader);
              const headerBranch = !isOwnerRole ? String(req?.headers?.['x-branch-id'] || '').trim() : '';
              const wingLockHeader = String(req?.headers?.['x-wing-scope-locked'] || '').trim().toLowerCase();
              const isWingLocked = !isOwnerRole && Boolean(headerBranch) && (wingLockHeader === 'true' || wingLockHeader === '1' || wingLockHeader === 'yes');
              const headerWing = isWingLocked ? String(req?.headers?.['x-wing-id'] || '').trim() : '';
              const bodyBranch = String(body.branchId || '').trim();
              const bodyWing = String(body.wingId || '').trim();
              const activeBranchFilter = (bodyBranch && bodyBranch.toUpperCase() !== 'ALL')
                ? bodyBranch
                : (headerBranch && headerBranch.toUpperCase() !== 'ALL' ? headerBranch : '');
              const activeWingFilter = (bodyWing && bodyWing.toUpperCase() !== 'ALL')
                ? bodyWing
                : (headerWing && headerWing.toUpperCase() !== 'ALL' ? headerWing : '');

              for (const [k, v] of Object.entries(body)) {
                if (!Array.isArray(v) || SKIP_OBJECT_KEYS.has(k)) continue;
                let persisted = vault.loadDecryptedDomainRecords(domainKey, k, tid);
                if (queryCategory) {
                  persisted = persisted.filter((item) =>
                    String(item?.memberCategory || item?.category || '').trim().toLowerCase() === queryCategory
                  );
                } else if (hasFilterQuery) {
                  persisted = [];
                }
                if (activeBranchFilter && persisted.length) {
                  persisted = persisted.filter((item) => {
                    if (k === 'branches') return String(item?.id || '').trim() === activeBranchFilter;
                    return String(item?.branchId || item?.branch_id || '').trim() === activeBranchFilter;
                  });
                }
                if (activeWingFilter && persisted.length) {
                  persisted = persisted.filter((item) => {
                    if (k === 'wings') return String(item?.id || '').trim() === activeWingFilter;
                    return String(item?.wingId || item?.wing_id || '').trim() === activeWingFilter;
                  });
                }
                const merged = [...v];
                const seen = new Set(merged.map((item) => item?.id).filter(Boolean));
                for (const pRec of persisted) {
                  if (pRec?.id && !seen.has(pRec.id)) {
                    merged.unshift(pRec);
                    seen.add(pRec.id);
                  }
                }
                body[k] = locked ? merged.map((item) => vault.maskSensitiveObject(item)) : merged;
              }
            }

            if (!body.vaultProtection) {
              body.vaultProtection = {
                domain: domainKey,
                tenantId: tid,
                suite: 'NIST_PQ_LEVEL_5_HYBRID',
                keyProtection: 'ML-KEM-1024',
                algorithm: 'AES-256-GCM + ChaCha20-Poly1305',
                integrity: 'SHA3-512 + BLAKE2b-512',
                mode: vault.getTenantMode(tid),
                blindIndex: 'HMAC-SHA256 / HMAC-SHA3-512',
                passwordKdf: 'Argon2id'
              };
            }
          }
        } catch (err) {
          console.warn(`[CryptoVault:${domainKey}] Middleware notice:`, err.message);
        }
        return originalJson(body);
      };
      next();
    };
  }

  getVaultSummary() {
    let totalKeys = 0;
    let envelopeCount = 0;
    let vipCount = 0;
    let shreddedCount = 0;
    let pqProtectedCount = 0;
    let encryptedDomainRecordsCount = 0;
    const domainCounts = {};

    if (this.sqliteDb) {
      try {
        const rows = this.sqliteDb.prepare('SELECT encryption_mode, COUNT(*) as cnt FROM tenant_crypto_keys GROUP BY encryption_mode').all();
        for (const r of rows) {
          totalKeys += Number(r.cnt || 0);
          if (r.encryption_mode === 'SERVER_MANAGED_ENVELOPE') envelopeCount += Number(r.cnt || 0);
          if (r.encryption_mode === 'VIP_ZERO_KNOWLEDGE') vipCount += Number(r.cnt || 0);
          if (r.encryption_mode === 'SHREDDED') shreddedCount += Number(r.cnt || 0);
        }

        const pqRow = this.sqliteDb.prepare("SELECT COUNT(*) as cnt FROM tenant_crypto_keys WHERE pq_kem_ciphertext IS NOT NULL OR crypto_suite = 'PQ_L5_HYBRID'").get();
        pqProtectedCount = Number(pqRow?.cnt || 0);

        const domRows = this.sqliteDb.prepare('SELECT domain_key, COUNT(*) as cnt FROM encrypted_domain_records GROUP BY domain_key').all();
        for (const d of domRows) {
          const count = Number(d.cnt || 0);
          encryptedDomainRecordsCount += count;
          domainCounts[d.domain_key] = count;
        }
      } catch {}
    }

    return {
      ok: true,
      suite: 'NIST_PQ_LEVEL_5_HYBRID',
      architecture: 'Post-Quantum ML-KEM-1024 + Cascading AES-256-GCM & ChaCha20-Poly1305 + Argon2id + SHA3-512 / BLAKE2b-512',
      algorithms: {
        passwordsAndKdf: `Argon2id v=19 (${Math.round((Number(process.env.ARGON2_MEMORY_KB) || 262144) / 1024)}MB auth / ${Math.round((Number(process.env.ARGON2_VIP_MEMORY_KB || process.env.ARGON2_MEMORY_KB) || 262144) / 1024)}MB VIP KDF)`,
        keyProtection: 'ML-KEM-1024 (NIST FIPS 203 Level-5) + HKDF-SHA3-512',
        fieldEncryption: 'Cascading AES-256-GCM + ChaCha20-Poly1305 (enc:v2 + Per-Tenant AAD)',
        keyDerivation: 'HKDF-SHA3-512 Independent Key Separation (Backward-compatible enc:v1)',
        integrityAndBackups: 'SHA3-512 + BLAKE2b-512 Dual Digest',
        sessionSigning: 'HMAC-SHA3-512 (scs_v2)',
        searchableLookup: 'HMAC-SHA256 / HMAC-SHA3-512 Deterministic Blind Index'
      },
      mlkemFingerprint: this.mlkemFingerprint,
      masterKeyLocation: fs.existsSync(VAULT_KEY_FILE) ? 'Isolated External Keyfile (Outside SQLite DB)' : 'Environment KMS',
      coverage: {
        superAdminCore: true,
        clientsRegistry: true,
        platformModules: true,
        allBusinessDomainsProtected: PROTECTED_DOMAIN_CATALOG.length,
        protectedDomains: PROTECTED_DOMAIN_CATALOG
      },
      metrics: {
        totalTenantKeys: totalKeys,
        pqProtectedTenantKeys: pqProtectedCount,
        serverManagedEnvelope: envelopeCount,
        vipZeroKnowledge: vipCount,
        cryptoShredded: shreddedCount,
        encryptedDomainRecords: encryptedDomainRecordsCount,
        domainRecordBreakdown: domainCounts,
        cachedActiveSessions: this.dekCache.size,
        argon2Concurrency: sharedArgon2Guard.getStats()
      }
    };
  }
}

let sharedVault = null;
export function getCryptoVault(sqliteDb) {
  if (!sharedVault) {
    sharedVault = new SoftCodeCryptoVault(sqliteDb);
  }
  return sharedVault;
}
