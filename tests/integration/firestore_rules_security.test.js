import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as adminDb from '../../backend/auth_security/firebase_admin_db.js';

const ROOT_DIR = path.resolve('.');
const RULES_PATH = path.join(ROOT_DIR, 'firestore.rules');
const BLUEPRINT_PATH = path.join(ROOT_DIR, 'firebase-blueprint.json');

function walkJsFiles(dirPath) {
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      results.push(...walkJsFiles(full));
    } else if (entry.isFile() && /\.(m?js|cjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('Firestore Rules: default-deny catch-all, probe-only /test/connection, and strict deny across all 36 operational collections', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8'));

  assert.match(
    rules,
    /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/,
    'firestore.rules must include top-level default-deny catch-all'
  );

  assert.match(
    rules,
    /match\s+\/test\/connection\s*\{\s*allow\s+get:\s*if\s+true;\s*allow\s+list,\s*create,\s*update,\s*delete:\s*if\s+false;\s*\}/,
    '/test/connection must only permit single-doc get and deny list/writes'
  );

  // Ensure no blanket allow read/write: if true anywhere outside /test/connection
  const withoutProbe = rules.replace(
    /match\s+\/test\/connection\s*\{[\s\S]*?\}/,
    ''
  );
  assert.equal(
    /allow\s+[^;]*:\s*if\s+true\s*;/.test(withoutProbe),
    false,
    'No operational collection may have `if true`'
  );

  const blueprintPaths = Object.keys(blueprint.firestore || {});
  assert.equal(blueprintPaths.length, 37, 'firebase-blueprint.json must declare all 37 Firestore paths');

  for (const bpPath of blueprintPaths) {
    if (bpPath === '/test/connection') continue;
    const escaped = bpPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const blockRegex = new RegExp(
      `match\\s+${escaped}\\s*\\{\\s*allow\\s+get,\\s*list,\\s*create,\\s*update,\\s*delete:\\s*if\\s+false;\\s*\\}`
    );
    assert.match(
      rules,
      blockRegex,
      `Operational collection ${bpPath} must explicitly deny all client reads and writes`
    );
  }
});

test('Firestore Rules: ESLint @firebase/eslint-plugin-security-rules passes cleanly', () => {
  const output = execFileSync('npx', ['eslint', 'firestore.rules'], {
    cwd: ROOT_DIR,
    encoding: 'utf8'
  });
  assert.equal(output.trim(), '');
});

test('Server-side Firebase Admin Migration: zero client SDK imports remain in server.js or backend/', () => {
  const filesToCheck = [
    path.join(ROOT_DIR, 'server.js'),
    ...walkJsFiles(path.join(ROOT_DIR, 'backend'))
  ];

  const forbiddenPattern = /from\s+['"]firebase\/(app|firestore|auth|analytics|storage)['"]/;
  const offenders = [];

  for (const file of filesToCheck) {
    const content = fs.readFileSync(file, 'utf8');
    if (forbiddenPattern.test(content)) {
      offenders.push(path.relative(ROOT_DIR, file));
    }
  }

  assert.deepEqual(offenders, [], `Found forbidden client Firebase SDK imports in: ${offenders.join(', ')}`);

  for (const fnName of [
    'initAdminFirebase',
    'collection',
    'doc',
    'getDoc',
    'getDocs',
    'setDoc',
    'updateDoc',
    'deleteDoc',
    'addDoc',
    'query',
    'where',
    'limit'
  ]) {
    assert.equal(typeof adminDb[fnName], 'function', `firebase_admin_db must export ${fnName}()`);
  }
});

test('Frontend FirebaseDbService: workspace operations proxy through authenticated /api/school/workspace', () => {
  const servicePath = path.join(ROOT_DIR, 'frontend/src/app/services/firebase-db.service.ts');
  const source = fs.readFileSync(servicePath, 'utf8');

  assert.match(source, /getDocFromServer\(doc\(this\.db,\s*'test',\s*'connection'\)\)/);
  assert.match(source, /handleFirestoreError\(/);
  assert.match(source, /\/api\/school\/workspace/);
  assert.equal(
    /setDoc\(|getDoc\(doc\(this\.db,\s*'school_workspaces'/.test(source),
    false,
    'Frontend FirebaseDbService must not directly read/write school_workspaces in Firestore'
  );
});
