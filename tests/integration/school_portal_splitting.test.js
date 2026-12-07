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

test('Step 4.2: all 6 school portals and both modal bundles are lazy-loaded via @defer', () => {
  const html = readText(
    'frontend/src/app/businesses/school_business/school-dashboard/school-dashboard.component.html'
  );

  const portals = [
    'app-school-owner-portal',
    'app-school-principal-portal',
    'app-school-teacher-portal',
    'app-school-student-portal',
    'app-school-parent-portal',
    'app-school-accountant-portal',
  ];

  for (const tag of portals) {
    const idx = html.indexOf(`<${tag}`);
    assert.ok(idx !== -1, `Expected <${tag}> in school-dashboard.component.html`);
    const before = html.slice(Math.max(0, idx - 80), idx);
    assert.match(before, /@defer\s*\(\s*on immediate\s*\)\s*\{/, `Expected <${tag}> inside @defer (on immediate)`);
  }

  for (const modalTag of ['app-school-modals-primary', 'app-school-modals-secondary']) {
    const idx = html.indexOf(`<${modalTag}`);
    assert.ok(idx !== -1, `Expected <${modalTag}> in school-dashboard.component.html`);
    const before = html.slice(Math.max(0, idx - 80), idx);
    assert.match(before, /@defer\s*\(\s*on idle\s*\)\s*\{/, `Expected <${modalTag}> inside @defer (on idle)`);
  }
});

test('Step 4.2: heavy owner sub-modules are deferred inside owner portal & modules templates', () => {
  const ownerHtml = readText(
    'frontend/src/app/businesses/school_business/components/school-owner-portal/school-owner-portal.component.html'
  );
  assert.match(ownerHtml, /@defer\s*\(\s*on immediate\s*\)\s*\{\s*<app-school-attendance-hub/);
  assert.match(ownerHtml, /@defer\s*\(\s*on idle\s*\)\s*\{\s*<app-school-owner-modules/);

  const modulesHtml = readText(
    'frontend/src/app/businesses/school_business/components/school-owner-modules/school-owner-modules.component.html'
  );
  assert.match(modulesHtml, /@defer\s*\(\s*on immediate\s*\)\s*\{\s*<app-school-owner-reports/);
  assert.match(modulesHtml, /@defer\s*\(\s*on immediate\s*\)\s*\{\s*<app-school-print-studio/);
  assert.match(modulesHtml, /@defer\s*\(\s*on immediate\s*\)\s*\{\s*<app-school-live-stage/);
  assert.match(modulesHtml, /@defer\s*\(\s*on immediate\s*\)\s*\{\s*<app-school-international-compliance/);
});

test('Step 4.2: domain Angular signal stores exist with Reactive Form factories and dead imports are removed', () => {
  const storeFiles = [
    'frontend/src/app/businesses/school_business/stores/school-students.store.ts',
    'frontend/src/app/businesses/school_business/stores/school-fees.store.ts',
    'frontend/src/app/businesses/school_business/stores/school-attendance.store.ts',
    'frontend/src/app/businesses/school_business/stores/school-academics.store.ts',
    'frontend/src/app/businesses/school_business/stores/index.ts',
  ];
  for (const rel of storeFiles) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing store file: ${rel}`);
  }

  assert.match(readText(storeFiles[0]), /export class SchoolStudentsStore[\s\S]*signal<[\s\S]*computed\([\s\S]*createRolloverForm/);
  assert.match(readText(storeFiles[1]), /export class SchoolFeesStore[\s\S]*signal<[\s\S]*computed\([\s\S]*createReminderScheduleForm/);
  assert.match(readText(storeFiles[2]), /export class SchoolAttendanceStore[\s\S]*signal<[\s\S]*computed\([\s\S]*attendanceRatePercent/);
  assert.match(readText(storeFiles[3]), /export class SchoolAcademicsStore[\s\S]*signal<[\s\S]*computed\([\s\S]*createExamForm/);

  const dashboardHeader = readText(
    'frontend/src/app/businesses/school_business/school-dashboard/school-dashboard.component.ts'
  )
    .split('\n')
    .slice(0, 220)
    .join('\n');

  // Dead eager imports removed from root SchoolDashboardComponent
  assert.doesNotMatch(dashboardHeader, /import\s*\{\s*FormsModule\s*\}\s*from/);
  assert.doesNotMatch(dashboardHeader, /import\s*\{\s*SchoolAttendanceHubComponent\s*\}\s*from/);
  assert.doesNotMatch(dashboardHeader, /import\s*\{\s*SchoolPrintStudioComponent\s*\}\s*from/);
  assert.doesNotMatch(dashboardHeader, /import\s*\{\s*SchoolLiveStageComponent\s*\}\s*from/);

  // New signal stores wired in
  assert.match(dashboardHeader, /inject\(SchoolStudentsStore\)/);
  assert.match(dashboardHeader, /inject\(SchoolFeesStore\)/);
  assert.match(dashboardHeader, /inject\(SchoolAttendanceStore\)/);
  assert.match(dashboardHeader, /inject\(SchoolAcademicsStore\)/);
});

test('Step 4.2: largest lazy chunk is split well below the previous 6.2 MB SchoolDashboard monolith', () => {
  const browserDir = path.join(ROOT, 'frontend/dist/softcode-ui/browser');
  if (!fs.existsSync(browserDir)) return;

  const jsFiles = fs.readdirSync(browserDir).filter((f) => f.endsWith('.js'));
  let largestBytes = 0;
  let largestName = '';
  for (const f of jsFiles) {
    const s = fs.statSync(path.join(browserDir, f)).size;
    if (s > largestBytes) {
      largestBytes = s;
      largestName = f;
    }
  }

  // Previously chunk-6VMYZXOR.js was 6.2 MB
  assert.ok(
    largestBytes < 3.5 * 1024 * 1024,
    `Expected largest chunk ${largestName} (${(largestBytes / (1024 * 1024)).toFixed(2)} MB) to be < 3.50 MB (down from 6.2 MB)`
  );
  assert.ok(
    jsFiles.length >= 95,
    `Expected >= 95 total JS files after splitting 6 portals + modals + owner sub-modules, found ${jsFiles.length}`
  );
});
