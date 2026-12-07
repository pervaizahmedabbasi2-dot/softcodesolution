import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function parseBudgetToBytes(value) {
  const m = String(value).trim().match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb)$/i);
  assert.ok(m, `Unrecognized Angular budget unit: ${value}`);
  const num = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === 'mb') return num * 1024 * 1024;
  if (unit === 'kb') return num * 1024;
  return num;
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts')) out.push(full);
  }
  return out;
}

test('Step 4.3: angular.json enforces strict initial bundle budgets (<= 2MB warning, <= 3MB error)', () => {
  const angularJson = JSON.parse(readText('frontend/angular.json'));
  const budgets =
    angularJson?.projects?.['softcode-ui']?.architect?.build?.configurations?.production?.budgets || [];
  const initialBudget = budgets.find((b) => b.type === 'initial');

  assert.ok(initialBudget, 'Expected an "initial" production budget in frontend/angular.json');
  assert.ok(
    parseBudgetToBytes(initialBudget.maximumWarning) <= 2 * 1024 * 1024,
    `Expected initial maximumWarning <= 2MB, got ${initialBudget.maximumWarning}`
  );
  assert.ok(
    parseBudgetToBytes(initialBudget.maximumError) <= 3 * 1024 * 1024,
    `Expected initial maximumError <= 3MB, got ${initialBudget.maximumError}`
  );
});

test('Step 4.3: root app.config.ts does not eagerly import lucide-angular; icons load lazily on dashboard routes', () => {
  const appConfig = readText('frontend/src/app/app.config.ts');
  assert.doesNotMatch(appConfig, /lucide-angular/);
  assert.doesNotMatch(appConfig, /dashboardIcons/);

  const dashboardRoutes = readText('frontend/src/app/dashboard/dashboard.routes.ts');
  assert.match(dashboardRoutes, /LucideAngularModule\.pick\(dashboardIcons\)/);
  assert.match(dashboardRoutes, /loadComponent\s*:/);

  // Ensure zero wildcard `import * as ... from 'lucide-angular'` across the entire Angular app
  const tsFiles = walkFiles(path.join(ROOT, 'frontend/src/app'));
  for (const f of tsFiles) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(
      src,
      /import\s+\*\s+as\s+\w+\s+from\s+['"]lucide-angular['"]/,
      `Wildcard lucide-angular import breaks tree-shaking in ${path.relative(ROOT, f)}`
    );
  }
});

test('Step 4.3: total initial production bundle (JS + CSS in index.html) stays well under 2 MB', () => {
  const browserDir = path.join(ROOT, 'frontend/dist/softcode-ui/browser');
  const indexPath = path.join(browserDir, 'index.html');
  if (!fs.existsSync(indexPath)) return;

  const html = fs.readFileSync(indexPath, 'utf8');
  const assetFiles = [
    ...new Set(
      [...html.matchAll(/(?:src|href)="((?:main|chunk|styles)-[^"]+\.(?:js|css))"/g)].map((m) => m[1])
    ),
  ];

  let totalBytes = 0;
  for (const file of assetFiles) {
    totalBytes += fs.statSync(path.join(browserDir, file)).size;
  }

  assert.ok(totalBytes > 0, 'Expected initial assets in built index.html');
  assert.ok(
    totalBytes < 1.5 * 1024 * 1024,
    `Expected total initial bundle (JS+CSS) < 1.50 MB, got ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`
  );
});
