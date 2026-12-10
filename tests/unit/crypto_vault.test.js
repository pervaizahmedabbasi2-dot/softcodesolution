import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SoftCodeCryptoVault, isEncryptedCiphertext } from '../../backend/auth_security/crypto_vault.js';

function createMemoryVault() {
  const db = new DatabaseSync(':memory:');
  const vault = new SoftCodeCryptoVault(db);
  return { db, vault };
}

test('SoftCodeCryptoVault: encrypts and decrypts tenant fields with Cascading AES-256-GCM + ChaCha20-Poly1305 (enc:v2:)', () => {
  const { db, vault } = createMemoryVault();
  try {
    const tenantId = 'tenant-alpha-01';
    const secretEmail = 'founder@softcodesolution.pk';
    const encrypted = vault.encryptField(tenantId, secretEmail);

    assert.ok(encrypted.startsWith('enc:v2:'), 'Encrypted value should carry enc:v2: prefix');
    assert.ok(isEncryptedCiphertext(encrypted));
    assert.notEqual(encrypted, secretEmail);

    const decrypted = vault.decryptField(tenantId, encrypted);
    assert.equal(decrypted, secretEmail);

    // Non-deterministic IV check
    const encryptedAgain = vault.encryptField(tenantId, secretEmail);
    assert.notEqual(encrypted, encryptedAgain, 'Same plaintext should produce distinct IV ciphertext');
  } finally {
    db.close();
  }
});

test('SoftCodeCryptoVault: enforces cross-tenant AAD isolation', () => {
  const { db, vault } = createMemoryVault();
  try {
    const cipherForA = vault.encryptField('tenant-a', 'Sensitive Ledger Data');
    const decryptedByB = vault.decryptField('tenant-b', cipherForA);
    assert.equal(decryptedByB, '[ENCRYPTED_PROTECTED]', 'Tenant B must never decrypt Tenant A ciphertext');
  } finally {
    db.close();
  }
});

test('SoftCodeCryptoVault: produces normalized deterministic HMAC-SHA256 blind indexes', () => {
  const { db, vault } = createMemoryVault();
  try {
    const idx1 = vault.blindIndex('  CEO@Company.PK ', 'email');
    const idx2 = vault.blindIndex('ceo@company.pk', 'email');
    const idxOtherPurpose = vault.blindIndex('ceo@company.pk', 'phone');

    assert.equal(idx1.length, 64);
    assert.equal(idx1, idx2);
    assert.notEqual(idx1, idxOtherPurpose);
    assert.equal(vault.blindIndex('', 'email'), '');
  } finally {
    db.close();
  }
});

test('SoftCodeCryptoVault: supports VIP zero-knowledge Argon2id lock, unlock, and crypto-shredding', async () => {
  const { db, vault } = createMemoryVault();
  try {
    const tenantId = 'tenant-vip-01';
    const passphrase = 'UltraStrong#VipPassphrase2026';

    const beforeCipher = vault.encryptField(tenantId, 'Confidential Salary Sheet');
    assert.equal(vault.decryptField(tenantId, beforeCipher), 'Confidential Salary Sheet');

    const vipStatus = await vault.enableVipZeroKnowledge(tenantId, passphrase);
    assert.equal(vipStatus.ok, true);
    assert.equal(vipStatus.mode, 'VIP_ZERO_KNOWLEDGE');

    // Lock session clears cached DEK
    vault.lockVipSession(tenantId);
    assert.equal(vault.isTenantLocked(tenantId), true);
    assert.equal(vault.decryptField(tenantId, beforeCipher), '[LOCKED_VIP_VAULT]');

    // Wrong passphrase must fail
    const wrongUnlock = await vault.unlockVipTenantKey(tenantId, 'WrongPassphrase123!');
    assert.equal(wrongUnlock, false);

    // Correct passphrase must unlock and decrypt
    const rightUnlock = await vault.unlockVipTenantKey(tenantId, passphrase);
    assert.equal(rightUnlock, true);
    assert.equal(vault.decryptField(tenantId, beforeCipher), 'Confidential Salary Sheet');

    // Crypto-shred permanently destroys key material
    vault.cryptoShredTenant(tenantId);
    assert.equal(vault.isTenantLocked(tenantId), true);
    assert.equal(await vault.unlockVipTenantKey(tenantId, passphrase), false);
    assert.equal(vault.decryptField(tenantId, beforeCipher), '[LOCKED_VIP_VAULT]');
  } finally {
    db.close();
  }
});

test('SoftCodeCryptoVault: masks nested sensitive fields when tenant vault is locked', () => {
  const { db, vault } = createMemoryVault();
  try {
    const masked = vault.maskSensitiveObject({
      id: 'ord-1',
      total: 1500,
      customerName: 'Ayesha Khan',
      nested: { phone: '03001234567', status: 'PAID' }
    });

    assert.equal(masked.id, 'ord-1');
    assert.equal(masked.total, 1500);
    assert.equal(masked.customerName, '[LOCKED_VIP_VAULT]');
    assert.equal(masked.nested.phone, '[LOCKED_VIP_VAULT]');
    assert.equal(masked.nested.status, 'PAID');
  } finally {
    db.close();
  }
});

test('SoftCodeCryptoVault: supports ML-KEM-1024 backup sealing, legacy enc:v1 decryption, and SHA3-512 / BLAKE2b-512 digests', () => {
  const { db, vault } = createMemoryVault();
  try {
    const tenantId = 'tenant-pq-01';
    const dek = vault.ensureTenantKey(tenantId);
    assert.equal(dek.length, 32);

    // Verify legacy enc:v1 ciphertext can still be decrypted cleanly
    const legacyV1 = vault._wrapWithKeyV1(dek, Buffer.from('Legacy V1 Payload', 'utf8'), tenantId);
    assert.ok(legacyV1.startsWith('enc:v1:'));
    assert.equal(vault.decryptField(tenantId, legacyV1), 'Legacy V1 Payload');

    // Verify ML-KEM-1024 + X25519 + ML-DSA-87 + SLH-DSA + Ed25519 + Cascading AES-256-GCM + ChaCha20-Poly1305 backup key sealing
    const backupSecret = Buffer.from('0123456789abcdef0123456789abcdef', 'utf8');
    const sealed = vault.encapsulateBackupKey(backupSecret, 'pg-sqlite-backup');
    assert.ok(sealed.kemCiphertext.length > 100);
    assert.ok(sealed.x25519EphemeralPub.length > 20);
    assert.ok(sealed.wrappedKey.startsWith('enc:v2:'));
    assert.equal(sealed.signatureAlgorithm, 'ML-DSA-87');
    assert.deepEqual(sealed.hybridSignatureAlgorithms, ['ML-DSA-87', 'SLH-DSA-SHA2-128f', 'Ed25519']);
    assert.ok(sealed.pqSignature.length > 1000);
    assert.ok(sealed.ed25519Signature.length > 50);
    assert.ok(sealed.slhDsaSignature.length > 10000);

    const unsealed = vault.decapsulateBackupKey(sealed, 'pg-sqlite-backup');
    assert.ok(unsealed);
    assert.equal(Buffer.from(unsealed).toString('utf8'), backupSecret.toString('utf8'));

    // Tampered or signature-stripped backup envelope must fail verification
    const tamperedSealed = { ...sealed, wrappedKey: `${sealed.wrappedKey}x` };
    assert.equal(vault.decapsulateBackupKey(tamperedSealed, 'pg-sqlite-backup'), null);
    const strippedSealed = { ...sealed, pqSignature: '', ed25519Signature: '', slhDsaSignature: '' };
    assert.equal(vault.decapsulateBackupKey(strippedSealed, 'pg-sqlite-backup'), null);

    // Verify triple-family signPq / verifyPq & getPqPublicKeys (ML-DSA-87 + SLH-DSA-SHA2-128f + Ed25519)
    const pqSig = vault.signPq({ doc: 'license-001', tier: 'ENTERPRISE' }, 'softcode-test-ctx');
    assert.equal(pqSig.algorithm, 'ML-DSA-87');
    assert.deepEqual(pqSig.hybridAlgorithms, ['ML-DSA-87', 'SLH-DSA-SHA2-128f', 'Ed25519']);
    assert.equal(vault.verifyPq({ doc: 'license-001', tier: 'ENTERPRISE' }, pqSig.signature, 'softcode-test-ctx'), true);
    assert.equal(vault.verifyPq({ doc: 'license-001', tier: 'ENTERPRISE' }, pqSig, 'softcode-test-ctx'), true);
    assert.equal(vault.verifyPq({ doc: 'license-001', tier: 'TAMPERED' }, pqSig, 'softcode-test-ctx'), false);
    assert.equal(vault.verifyPq({ doc: 'license-001', tier: 'ENTERPRISE' }, pqSig, 'wrong-ctx'), false);
    assert.equal(vault.verifyPq({ doc: 'license-001', tier: 'ENTERPRISE' }, { ...pqSig, ed25519Signature: 'AAAA' }, 'softcode-test-ctx'), false);
    assert.equal(vault.verifyPq({ doc: 'license-001', tier: 'ENTERPRISE' }, { ...pqSig, slhDsaSignature: 'AAAA' }, 'softcode-test-ctx'), false);

    const pubKeys = vault.getPqPublicKeys();
    assert.equal(pubKeys.kem.algorithm, 'ML-KEM-1024');
    assert.equal(pubKeys.kem.fallbackKem.algorithm, 'X25519');
    assert.equal(pubKeys.dsa.algorithm, 'ML-DSA-87');
    assert.equal(pubKeys.dsa.fallbackHashBased.algorithm, 'SLH-DSA-SHA2-128f');
    assert.equal(pubKeys.dsa.fallbackClassical.algorithm, 'Ed25519');
    assert.ok(pubKeys.dsa.publicKey.length > 1000);

    // Verify SHA3-512 & BLAKE2b-512 512-bit (128 hex char) digests, resilienceMatrix & summary
    assert.equal(vault.digestSha3('softcodesolution').length, 128);
    assert.equal(vault.digestBlake2b('softcodesolution').length, 128);
    const summary = vault.getVaultSummary();
    assert.equal(summary.suite, 'NIST_PQ_LEVEL_5_HYBRID');
    assert.ok(summary.algorithms.keyProtection.includes('ML-KEM-1024'));
    assert.ok(summary.algorithms.keyProtection.includes('X25519'));
    assert.ok(summary.algorithms.digitalSignatures.includes('ML-DSA-87'));
    assert.ok(summary.algorithms.digitalSignatures.includes('SLH-DSA-SHA2-128f'));
    assert.ok(summary.algorithms.digitalSignatures.includes('Ed25519'));
    assert.ok(summary.algorithms.fieldEncryption.includes('ChaCha20-Poly1305'));
    assert.ok(summary.resilienceMatrix?.symmetricCipher?.backupLayer);
    assert.ok(summary.resilienceMatrix?.keyEncapsulation?.backupLayer);
    assert.ok(summary.resilienceMatrix?.digitalSignatures?.backupLayer);
    assert.ok(summary.resilienceMatrix?.kdfAndPasswords?.backupLayer);
    assert.ok(summary.resilienceMatrix?.hashesAndTokens?.backupLayer);
    assert.equal(summary.productionHardening?.masterKeyIsolatedFromDb, true);
    assert.equal(summary.productionHardening?.hstsHeaderEnabled, true);
    assert.equal(summary.productionHardening?.noStoreAuthHeaders, true);
    assert.ok(summary.mldsaFingerprint);
    assert.ok(summary.slhdsaFingerprint);
    assert.ok(summary.ed25519Fingerprint);
    assert.ok(summary.x25519Fingerprint);
    assert.ok(summary.metrics.pqProtectedTenantKeys >= 1);
  } finally {
    db.close();
  }
});

test('SoftCodeCryptoVault: auto-upgrades legacy 64MB enc:v1 VIP vault to 256MB enc:v2 Argon2id+scrypt on unlock', async () => {
  const { db, vault } = createMemoryVault();
  try {
    const argon2 = (await import('argon2')).default;
    const crypto = await import('node:crypto');
    const tenantId = 'tenant-legacy-vip';
    const passphrase = 'LegacyVipPass#2026';

    const dek = vault.ensureTenantKey(tenantId);
    const cipherText = vault.encryptField(tenantId, 'VIP Legacy Record');

    // Simulate legacy 64MB + enc:v1 VIP vault row
    const legacySalt = crypto.randomBytes(16);
    const legacyKek = await argon2.hash(passphrase, {
      type: argon2.argon2id,
      raw: true,
      salt: legacySalt,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 2,
      hashLength: 32
    });
    const legacyWrappedVip = vault._wrapWithKeyV1(legacyKek, dek, `vip:${tenantId}`);
    db.prepare(`
      UPDATE tenant_crypto_keys
      SET wrapped_dek = NULL,
          wrapped_dek_vip = ?,
          pq_kem_ciphertext = NULL,
          crypto_suite = 'AES_256_GCM',
          vip_salt = ?,
          argon2_params = ?,
          encryption_mode = 'VIP_ZERO_KNOWLEDGE'
      WHERE tenant_id = ?
    `).run(
      legacyWrappedVip,
      legacySalt.toString('base64url'),
      JSON.stringify({ algorithm: 'argon2id', memoryCost: 65536, timeCost: 3, parallelism: 2 }),
      tenantId
    );
    vault.lockVipSession(tenantId);

    // First unlock decrypts legacy 64MB enc:v1 and automatically upgrades to 256MB enc:v2 Argon2id+scrypt
    const unlocked = await vault.unlockVipTenantKey(tenantId, passphrase);
    assert.equal(unlocked, true);
    assert.equal(vault.decryptField(tenantId, cipherText), 'VIP Legacy Record');

    const upgradedRow = db.prepare('SELECT wrapped_dek_vip, crypto_suite, argon2_params FROM tenant_crypto_keys WHERE tenant_id = ?').get(tenantId);
    const upgradedParams = JSON.parse(upgradedRow.argon2_params);
    const expectedMemoryCost = Number(process.env.ARGON2_VIP_MEMORY_KB || process.env.ARGON2_MEMORY_KB) || 262144;
    assert.equal(upgradedRow.crypto_suite, 'PQ_L5_HYBRID');
    assert.ok(upgradedRow.wrapped_dek_vip.startsWith('enc:v2:'));
    assert.equal(upgradedParams.memoryCost, expectedMemoryCost);
    assert.equal(upgradedParams.kdfSuite, 'ARGON2ID+SCRYPT_HYBRID');

    // Lock again and confirm upgraded 256MB enc:v2 Argon2id+scrypt VIP vault unlocks cleanly
    vault.lockVipSession(tenantId);
    assert.equal(await vault.unlockVipTenantKey(tenantId, passphrase), true);
    assert.equal(vault.decryptField(tenantId, cipherText), 'VIP Legacy Record');
  } finally {
    db.close();
  }
});
