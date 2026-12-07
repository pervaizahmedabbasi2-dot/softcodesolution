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

test('Step 4.1: app.routes.ts uses dynamic loadComponent for all routes and preserves guards', () => {
  const src = readText('frontend/src/app/app.routes.ts');

  // No eager static component imports
  assert.doesNotMatch(src, /import\s*\{\s*LandingPageComponent\s*\}\s*from/);
  assert.doesNotMatch(src, /import\s*\{\s*LoginComponent\s*\}\s*from/);
  assert.doesNotMatch(src, /import\s*\{\s*RegisterComponent\s*\}\s*from/);
  assert.doesNotMatch(src, /import\s*\{\s*DashboardComponent\s*\}\s*from/);
  assert.doesNotMatch(src, /import\s*\{\s*LegalComponent\s*\}\s*from/);

  // Every route uses lazy loadComponent or loadChildren
  const lazyMatches = src.match(/(loadComponent|loadChildren)\s*:/g) || [];
  assert.ok(
    lazyMatches.length >= 9,
    `Expected >= 9 lazy routes (loadComponent/loadChildren), found ${lazyMatches.length}`
  );

  // Route guards remain intact
  assert.match(src, /path:\s*'dashboard'[\s\S]*?canActivate:\s*\[authGuard\]/);
  assert.match(src, /path:\s*'superadmin'[\s\S]*?canActivate:\s*\[superAdminGuard\]/);
});

test('Step 4.1: dashboardIcons is extracted out of dashboard.component.ts to avoid eager bundling and circular imports', () => {
  assert.ok(
    fs.existsSync(path.join(ROOT, 'frontend/src/app/dashboard/dashboard-icons.ts')),
    'dashboard-icons.ts must exist'
  );

  const appConfig = readText('frontend/src/app/app.config.ts');
  assert.doesNotMatch(appConfig, /from\s*'\.\/dashboard\/dashboard\.component'/);
  assert.doesNotMatch(appConfig, /from\s*'\.\/dashboard\/dashboard-icons'/);

  const dashboardRoutes = readText('frontend/src/app/dashboard/dashboard.routes.ts');
  assert.match(dashboardRoutes, /from\s*'\.\/dashboard-icons'/);

  const schoolDashboard = readText(
    'frontend/src/app/businesses/school_business/school-dashboard/school-dashboard.component.ts'
  );
  assert.match(schoolDashboard, /from\s*'\.\.\/\.\.\/\.\.\/dashboard\/dashboard-icons'/);
  assert.doesNotMatch(schoolDashboard, /from\s*'\.\.\/\.\.\/\.\.\/dashboard\/dashboard\.component'/);
});

test('Step 4.1: dashboard.component.html lazy-loads platform tabs and business hubs via @defer', () => {
  const html = readText('frontend/src/app/dashboard/dashboard.component.html');

  const deferBlocks = html.match(/@defer\s*\(\s*on immediate\s*\)/g) || [];
  assert.ok(
    deferBlocks.length >= 35,
    `Expected >= 35 @defer (on immediate) blocks in dashboard.component.html, found ${deferBlocks.length}`
  );

  const requiredDeferredSelectors = [
    '<app-dashboard-overview',
    '<app-dashboard-all-clients',
    '<app-dashboard-payments',
    '<app-dashboard-rbac',
    '<app-school-dashboard',
    '<app-dashboard-retail-pos',
    '<app-dashboard-restaurant-hub',
    '<app-dashboard-clinic-hub',
    '<app-dashboard-property-hub',
    '<app-dashboard-pharmacy-hub',
    '<app-dashboard-hotel-hub',
    '<app-dashboard-business-suites',
    '<app-passkey-manager',
  ];

  for (const selector of requiredDeferredSelectors) {
    const idx = html.indexOf(selector);
    assert.ok(idx !== -1, `Expected selector ${selector} in dashboard.component.html`);
    const preceding = html.slice(Math.max(0, idx - 120), idx);
    assert.match(
      preceding,
      /@defer\s*\(\s*on immediate\s*\)\s*\{/,
      `Expected ${selector} to be mounted inside an @defer (on immediate) block`
    );
  }
});

test('Step 4.1: production build splits initial main bundle far below the legacy 10 MB monolith', () => {
  const browserDir = path.join(ROOT, 'frontend/dist/softcode-ui/browser');
  if (!fs.existsSync(browserDir)) {
    return; // Skip artifact assertion if dist has not been built yet
  }

  const jsFiles = fs.readdirSync(browserDir).filter((f) => f.endsWith('.js'));
  const mainFiles = jsFiles.filter((f) => /^main-[A-Z0-9]+\.js$/i.test(f));
  const chunkFiles = jsFiles.filter((f) => /^chunk-[A-Z0-9]+\.js$/i.test(f));

  assert.equal(mainFiles.length, 1, `Expected exactly 1 main-*.js file, found ${mainFiles.length}`);
  const mainSizeBytes = fs.statSync(path.join(browserDir, mainFiles[0])).size;
  const maxAllowedMainBytes = 1024 * 1024; // 1 MB ceiling (down from 10.0 MB monolith)

  assert.ok(
    mainSizeBytes < maxAllowedMainBytes,
    `Expected ${mainFiles[0]} (${(mainSizeBytes / 1024).toFixed(1)} KB) to be < 1024 KB`
  );
  assert.ok(
    chunkFiles.length >= 40,
    `Expected >= 40 lazy JS chunks after route & @defer splitting, found ${chunkFiles.length}`
  );
});
