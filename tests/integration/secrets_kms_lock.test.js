import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import {
  SoftCodeCryptoVault,
  isStrictSecretsRequired,
  resolveVaultKeyFilePath,
  validateStrictSecrets,
  resetCryptoVaultForTesting
} from '../../backend/auth_security/crypto_vault.js';
import { createApp } from '../../server.js';
import { getLiveTokenSecret } from '../../backend/school_business/live_signaling.js';

function withTempEnv(overrides, fn) {
  const previous = {};
  for (const [k, v] of Object.entries(overrides)) {
    previous[k] = process.env[k];
    if (v === undefined || v === null) {
      delete process.env[k];
    } else {
      process.env[k] = String(v);
    }
  }
  try {
    return fn();
  } finally {
    for (const [k, prevVal] of Object.entries(previous)) {
      if (prevVal === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = prevVal;
      }
    }
    resetCryptoVaultForTesting();
  }
}

test('Step 1.6: in-repo .vault_master.key is absent and ignored by .gitignore along with SQLite DB files', () => {
  const repoKeyPath = path.resolve('./backend/auth_security/.vault_master.key');
  assert.equal(fs.existsSync(repoKeyPath), false, 'backend/auth_security/.vault_master.key must not exist inside repo');

  const gitignore = fs.readFileSync(path.resolve('./.gitignore'), 'utf8');
  assert.ok(gitignore.includes('.vault_master.key'), '.gitignore must ignore .vault_master.key');
  assert.ok(gitignore.includes('**/.vault_master.key'), '.gitignore must ignore nested .vault_master.key');
  assert.ok(gitignore.includes('*.db'), '.gitignore must ignore SQLite *.db files');
  assert.ok(gitignore.includes('.env'), '.gitignore must ignore .env files');
  assert.ok(gitignore.includes('!.env.example'), '.gitignore must keep .env.example tracked');
});

test('Step 1.6: non-strict dev mode writes fallback keyfile outside repository directory', () => {
  const externalRuntimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scs-ext-vault-'));
  try {
    withTempEnv(
      {
        NODE_ENV: 'development',
        SCS_REQUIRE_STRICT_SECRETS: 'false',
        SCS_VAULT_MASTER_KEY: undefined,
        SCS_BLIND_INDEX_KEY: undefined,
        SCS_VAULT_KEY_FILE: undefined,
        SCS_RUNTIME_DATA_DIR: externalRuntimeDir
      },
      () => {
        const resolvedPath = resolveVaultKeyFilePath();
        assert.ok(resolvedPath.startsWith(externalRuntimeDir), 'Default vault keyfile must live outside repo in runtime/temp dir');

        // Also attempting to point SCS_VAULT_KEY_FILE inside backend/auth_security must be rejected
        process.env.SCS_VAULT_KEY_FILE = path.resolve('./backend/auth_security/.vault_master.key');
        const safePath = resolveVaultKeyFilePath();
        assert.equal(safePath, path.join(externalRuntimeDir, 'softcodesolution-dev-vault.key'));

        delete process.env.SCS_VAULT_KEY_FILE;
        const db = new DatabaseSync(':memory:');
        try {
          const vault = new SoftCodeCryptoVault(db);
          assert.equal(fs.existsSync(path.resolve('./backend/auth_security/.vault_master.key')), false);
          assert.equal(fs.existsSync(resolvedPath), true);
          assert.equal(vault.getVaultSummary().productionHardening.masterKeyIsolatedFromRepo, true);
        } finally {
          db.close();
        }
      }
    );
  } finally {
    fs.rmSync(externalRuntimeDir, { recursive: true, force: true });
  }
});

test('Step 1.6: strict secrets mode (SCS_REQUIRE_STRICT_SECRETS=true or NODE_ENV=production) fails closed if KMS secrets are missing or weak', () => {
  withTempEnv(
    {
      NODE_ENV: 'production',
      SCS_REQUIRE_STRICT_SECRETS: undefined,
      SCS_VAULT_MASTER_KEY: undefined,
      SCS_BLIND_INDEX_KEY: undefined,
      SCS_SESSION_SECRET: undefined,
      SCS_LIVE_ROOM_SECRET: undefined
    },
    () => {
      assert.equal(isStrictSecretsRequired(), true);
      assert.throws(() => validateStrictSecrets(), /SCS_VAULT_MASTER_KEY/);
      assert.throws(() => createApp({ disableFirebase: true, disableBackgroundSync: true, disableFrontendBuild: true, quiet: true }), /SCS_VAULT_MASTER_KEY/);
      assert.throws(() => getLiveTokenSecret(), /SCS_LIVE_ROOM_SECRET|SCS_SESSION_SECRET/);
    }
  );

  withTempEnv(
    {
      NODE_ENV: 'development',
      SCS_REQUIRE_STRICT_SECRETS: 'true',
      SCS_VAULT_MASTER_KEY: 'too-short',
      SCS_BLIND_INDEX_KEY: 'b'.repeat(64),
      SCS_SESSION_SECRET: 'c'.repeat(64)
    },
    () => {
      assert.throws(() => validateStrictSecrets(), /SCS_VAULT_MASTER_KEY/);
    }
  );

  // Valid strong secrets >= 32 chars succeed cleanly in strict mode
  withTempEnv(
    {
      NODE_ENV: 'production',
      SCS_REQUIRE_STRICT_SECRETS: 'true',
      SCS_VAULT_MASTER_KEY: 'a'.repeat(64),
      SCS_BLIND_INDEX_KEY: 'b'.repeat(64),
      SCS_SESSION_SECRET: 'c'.repeat(64)
    },
    () => {
      assert.equal(validateStrictSecrets(), true);
      const db = new DatabaseSync(':memory:');
      try {
        const vault = new SoftCodeCryptoVault(db);
        const summary = vault.getVaultSummary();
        assert.equal(summary.masterKeyLocation, 'Environment Secret (KMS)');
        assert.equal(summary.productionHardening.strictSecretsRequired, true);
      } finally {
        db.close();
      }
    }
  );
});

test('Step 1.6: Go backend and Cloud Run manifest enforce KMS secrets with no static fallback strings', () => {
  const goVaultSrc = fs.readFileSync(path.resolve('./backend/desktop_wails/web_vault_helper.go'), 'utf8');
  const goMainSrc = fs.readFileSync(path.resolve('./backend/desktop_wails/main.go'), 'utf8');
  const goLiveSrc = fs.readFileSync(path.resolve('./backend/desktop_wails/web_school_live_ws.go'), 'utf8');
  const qrRoutesSrc = fs.readFileSync(path.resolve('./backend/school_business/routes/qr-scanner.routes.js'), 'utf8');
  const cloudRunYaml = fs.readFileSync(path.resolve('./infra/cloudrun-service.yaml'), 'utf8');

  assert.equal(goVaultSrc.includes('rawMaster = "softcode-ephemeral-master-fallback"'), false, 'Go vault helper must not assign static master fallback literal');
  assert.equal(qrRoutesSrc.includes("update('softcodesolution-qr-signing-fallback-key')"), false, 'QR routes must not sign with static fallback literal');
  assert.ok(goVaultSrc.includes('validateStrictSecretsGo()'), 'Go vault helper must expose validateStrictSecretsGo');
  assert.ok(goVaultSrc.includes('os.TempDir()'), 'Go non-strict dev keyfile must default outside repo');
  assert.ok(goMainSrc.includes('validateStrictSecretsGo()'), 'Go main() must fail closed on missing strict secrets');
  assert.ok(goLiveSrc.includes('isStrictSecretsRequiredGo()'), 'Go live signaling must enforce strict secrets in production');
  assert.ok(cloudRunYaml.includes('SCS_REQUIRE_STRICT_SECRETS'), 'Cloud Run manifest must enforce SCS_REQUIRE_STRICT_SECRETS');
});
