# SoftCodeSolution — School-First Production Launch & Handover Roadmap

> **Purpose of This Document:**  
> This is the **single source of truth** for completing all **pre-hosting code work** required to launch **School Business (School ERP)** in production, while keeping all other **32 business verticals safely preserved (ZERO deletion)** and clearly separating the **Domain & Hosting Launch-Day Checklist**.  
> *(Replaces the original verbose v1 handover roadmap after completing Phases 1–4 + Step 6.1.)*

---

## Handover & Update Protocol (MUST FOLLOW ON EVERY SESSION)

1. **Before Starting Work:** Read **Current Snapshot** and pick the top-most `[~] IN_PROGRESS` or `[ ] PENDING` step.
2. **ZERO-DELETION Rule (Mandatory):** **Never delete** any existing business vertical, backend router, SQL table, or frontend folder for the other 32 businesses. Only hide, toggle, or mark them *Coming Soon / Inactive* via catalog flags so SuperAdmin can enable any vertical later in 1 click. Keep **School Business** fully untouched and active.
3. **Mandatory Go + PostgreSQL + SQLite Parity:** The preview container runs **Angular 21 + Node (`server.js`) + `node:sqlite`**, while the production SaaS target is **Angular 21 + Go (`backend/desktop_wails/*.go`, `backend/auth_security/auth.go`) + PostgreSQL (`cloud_schema.sql`, `school_postgres_schema.sql`) + optional offline SQLite**. On **every** backend/database step, update **both** Node/SQLite **and** Go/PostgreSQL schemas/handlers together (plus ESM integration & Go parity tests).
4. **Update This File Together With Code Changes:**
   - Change `[ ] PENDING` ➔ `[~] IN_PROGRESS` when starting a step.
   - Change `[~] IN_PROGRESS` ➔ `[x] DONE` **only after** code compiles (`compile_applet` within strict `2MB/3MB` budget), lints (`lint_applet`), and passes `npm test`.
   - Use `[!] HOSTING_DAY` for tasks that strictly require a live domain, hosting server, or production API keys.
5. **Communication Preference:** Explain clearly in **Roman Urdu** what was built and its practical benefit after finishing each step.

---

## Current Snapshot (Last Verified: 2026-12-07)

- **Active Launch Focus:** **School Business (School ERP) — Production Launch** with **Dual-DB (PostgreSQL + Offline SQLite) & Go + Angular parity** and **iOS/HiOS 3D frosted Tailwind UI/UX** (all other 34 business verticals preserved intact with ZERO deletion, toggleable by SuperAdmin).
- **Prior Foundation Status:** **100% Complete & Verified** — Baseline (`4/4`), Phase 1 Auth/RBAC/Firestore/KMS (`6/6`), Phase 2 Real Billing/WhatsApp/SMS (`3/3`), Phase 3 School ERP Core (`4/4`), Phase 4 Frontend Code Splitting & `2MB/3MB` Budgets (`3/3`), and SuperAdmin Live Ops (`Step 6.1`).
- **Build & Tests Status:** `compile_applet` (strict `2MB/3MB` budget, `0` warnings) & `lint_applet` passing; `npx eslint firestore.rules` clean (`0` errors); **`130/130` tests passing** (`23/23` targeted Step S1 + Go parity + auth lock verified after full `126/126` pass).
- **Next Step to Start:** **Step S2 — Cloud Storage & PostgreSQL Readiness Adapter (Code-Only Prep)**.

### Progress Summary

| Track | Status | Completed | Total |
| :--- | :--- | :---: | :---: |
| **Foundation Archive** (Baseline, Auth/RBAC, Billing, School Core, Lazy Splitting, SuperAdmin Live Ops) | `[x] DONE` | 21 | 21 |
| **Track A — Pre-Hosting Code Work** (Finish completely BEFORE buying domain/hosting) | `[~] IN_PROGRESS` | 1 | 4 |
| **Track B — Domain & Hosting Launch Day** (Only when deploying live) | `[!] HOSTING_DAY` | 0 | 5 |

---

## Completed Foundation Summary (`[x] DONE` — 21/21 Steps)

> All items below are already implemented, verified (`126/126` tests), and synced across Node/SQLite + Go/PostgreSQL. Do not rebuild unless fixing a bug.

| Phase | Scope Completed | Verified |
| :--- | :--- | :---: |
| **Baseline (`4/4`)** | Angular 21 + Express migration, port 3000 setup, Hero 3D WebGL, Argon2id/AES-256-GCM crypto primitives | `[x] DONE` |
| **Phase 1 (`6/6`)** | Zero-trust auth lock, signed Bearer sessions, SQLite RBAC, server-side `firebase-admin` migration + locked `firestore.rules`, fail-closed KMS/env secrets (`.vault_master.key` moved out of repo) | `[x] DONE` |
| **Phase 2 (`3/3`)** | Atomic Stripe / PayPal / JazzCash / EasyPaisa checkout & signed webhooks; transactional Invoices, Wallets, Coupons & Tax Rules; real Meta WhatsApp Cloud API, Twilio/Custom SMS & SMTP notifications | `[x] DONE` |
| **Phase 3 (`4/4`)** | **School ERP Core:** 6 isolated role portals (`owner`, `principal`, `teacher`, `accountant`, `student`, `parent`) with per-user Argon2id logins; real fee checkout & unsafe `auto_instant` disabled; 7 normalized SQL tables (Timetable, Transport, Library Books/Circulation, Hostel, Payroll, Alumni) with PostgreSQL RLS; atomic Academic Year Rollover (`promote-batch`) & real WhatsApp/SMS fee-defaulter reminders | `[x] DONE` |
| **Phase 4 (`3/3`)** | Route-level `loadComponent` / `loadChildren` lazy loading, 6 school portals + heavy owner sub-modules `@defer`-split, 4 domain Signal Stores, lazy Lucide icon registry, strict `2MB/3MB` `angular.json` budget (`0.98 MB` initial bundle) | `[x] DONE` |
| **Step 6.1 (`1/1`)** | Replaced 4 static SuperAdmin placeholder screens (`WebhooksComponent` HMAC-SHA256 signed, `GlobalEdgeComponent` live `ObservabilityEngine` telemetry, `DashboardUpdaterComponent` atomic OTA release registry, `BackupManagerComponent` real SQLite `PRAGMA integrity_check` restore drill) | `[x] DONE` |

---

## Track A: Pre-Hosting Code Work (Finish Right Now — No Domain/Hosting Needed)

- [x] **Step S1 — School-Only Launch Mode (Non-Destructive Toggle for Other Businesses)** — **DONE (`2026-12-07`)**
  - **What Was Built (Node/SQLite + Go/PostgreSQL Parity — ZERO Deletion):**
    - Added persisted `platform_business_types` table (`launch_status`: `live` | `coming_soon` | `hidden`, `is_public_visible`, `updated_by`, `updated_at`) to `platform_schema.sql` and `cloud_schema.sql`, and extended `business_types` in Go (`backend/desktop_wails/web_business_types_api.go`).
    - All **35** business verticals remain safely preserved in both SQLite & PostgreSQL; `school_college` defaults to `live` (`is_public_visible = 1`) and the other 34 default to `coming_soon` (`is_public_visible = 0`).
    - Updated `GET /api/business-types` & `GET /api/public/business-types` to return only public-live verticals by default (supports `?includeComingSoon=true`, never leaks `hidden` rows).
    - Added SuperAdmin-only `PUT /api/superadmin/business-types/:id/launch-status` and atomic `POST /api/superadmin/business-types/preset` (`school_only` | `enable_all`) in both Node (`catalog.routes.js`) and Go (`web_business_types_api.go` wired in `web_payment_transaction_api.go` + `TestStepS1SchoolOnlyLaunchModeParity`).
    - Added iOS/HiOS 3D frosted-glass **Business Verticals Launch Control** panel inside SuperAdmin **Plans & Pricing** (`plans-pricing.component.*`) with KPI tiles, search, segmented filter tabs, 1-click preset buttons, and 3-way `Live | Soon | Hidden` switch per vertical.
    - Updated `register.component.ts` to auto-select `school_college` when only 1 vertical is live and align offline fallback to School ERP.
    - Verified with `tests/integration/school_launch_mode.test.js` (`3/3`) and `go_postgres_parity.test.js` (`12/12`).

- [ ] **Step S2 — Cloud Storage & PostgreSQL Readiness Adapter (Code-Only Prep)**
  - **Goal:** Prepare clean storage and database-readiness adapters in code so that on hosting day, switching from local disk to **Cloud SQL (PostgreSQL) + Cloud Storage / S3** requires **only `.env` variables** (zero code changes).
  - **Work Required:**
    1. Build a unified `MediaStorageAdapter` (`backend/ops/media_storage.js` + Go parity) supporting `local` (default dev disk) and `gcs` / `s3` (signed URLs when `MEDIA_STORAGE_PROVIDER=gcs|s3` & bucket env vars are set) for:
       - School live class recordings (`recordings_vault/`)
       - Fee payment proof screenshots (`proof_screenshot` — optional object storage path instead of large base64 strings)
    2. Add a PostgreSQL schema & connection preflight script (`scripts/verify-postgres-readiness.mjs`) and `/api/superadmin/deployment-readiness` endpoint showing truthful green/amber/red checks for `.env` keys, storage driver, strict secrets, payment gateways, messaging providers, and LiveKit/TURN.
    3. Document all required production `.env` variables cleanly in `.env.example` (no secrets).
    4. Add ESM integration test + Go parity check.

- [ ] **Step S3 — Final Pre-Launch QA: Load, Backup/Restore, PWA & Mobile Verification**
  - **Goal:** Run and verify every existing pre-launch verification script and checklist on the School ERP build before hosting.
  - **Work Required:**
    1. Run `scripts/verify-backup-restore.mjs` and `scripts/load-test.mjs` against the local server and fix any real bottlenecks or errors found.
    2. Verify PWA configuration (`frontend/public/manifest.json`, `frontend/public/sw.js`) and HTML `<title>` / meta tags for School ERP launch readiness.
    3. Verify `capacitor.config.ts` Android/iOS production HTTPS settings (no hardcoded `localhost` in prod build).
    4. Audit all 6 School portals (`owner`, `principal`, `teacher`, `accountant`, `student`, `parent`) for broken links, console errors, or remaining static text.
    5. Add automated pre-launch smoke test covering key School ERP end-to-end flows.

- [ ] **Step S4 — Bi-Directional Offline Hybrid Sync *(REQUIRED — Dual-DB SQLite + PostgreSQL)***
  - **Goal:** Upgrade `runBackgroundAutoSync` in `server.js` (+ Go parity) so schools work seamlessly **both online (PostgreSQL) and offline (SQLite)** whenever internet drops, syncing cleanly in both directions once back online.
  - **Work Required:**
    1. Extend sync beyond the current ~10 tables to cover all core School ERP tables (including the 7 normalized tables + promotion/reminder logs).
    2. Add versioned (`updated_at` / revision) push **and** pull sync with conflict resolution, queue visibility in SuperAdmin/Owner UI, and retry backoff.
    3. Keep full Go + PostgreSQL + SQLite parity and add automated offline-sync integration tests.

---

## Track B: Domain & Hosting Launch Day (`[!] HOSTING_DAY` — Do Only When Going Live)

> Nothing in Track B is needed until you buy your domain & hosting server.

- [ ] **H1 — Domain, SSL & Server Hosting**
  - Provision Cloud Run / VPS, connect custom domain + HTTPS/SSL, enable health probes (`/healthz`, `/readyz`).
- [ ] **H2 — Managed PostgreSQL (Cloud SQL) & Cloud Storage Bucket**
  - Provision PostgreSQL instance, apply `cloud_schema.sql` & `school_postgres_schema.sql` (with RLS), create GCS/S3 bucket for recordings & fee receipts, set `MEDIA_STORAGE_PROVIDER` + DB connection string in `.env`.
- [ ] **H3 — Production `.env` Secrets & Live API Keys**
  - Strict security: `SCS_REQUIRE_STRICT_SECRETS=true`, strong 32+ char `SCS_VAULT_MASTER_KEY`, `SCS_BLIND_INDEX_KEY`, `SCS_SESSION_SECRET`.
  - Payments: `JAZZCASH_*`, `EASYPAISA_*`, `STRIPE_*`, `PAYPAL_*` (+ webhook secrets).
  - Messaging: `WHATSAPP_CLOUD_*`, `TWILIO_*` or `SMS_*`, `SMTP_*`.
- [ ] **H4 — LiveKit SFU & TURN Server *(Only for Multi-Student Live Video Classes)***
  - Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `TURN_URLS` and verify multi-student audio/video behind mobile/school NATs.
- [ ] **H5 — Firebase Rules & Go Binary Verification *(If Enabled in Prod)***
  - Run `firebase deploy --only firestore:rules` (if Firestore is active) and `go test ./...` on a host with Go + PostgreSQL installed (if deploying the Go backend binary).

---

## Session Handover Log

| Date | Session / Summary | Steps Updated | Status / Notes |
| :--- | :--- | :--- | :--- |
| 2026-12-07 | Completed **Step 6.1** (replaced 4 static SuperAdmin placeholder screens with live Node/SQLite + Go/PostgreSQL endpoints: Webhooks HMAC-SHA256, Edge Telemetry, OTA Releases, Backup Restore Drill) and replaced the old verbose roadmap with this clean **School-First Pre-Launch Roadmap** (preserving all 32 other businesses with ZERO deletion). | Foundation (`21/21`) archived `[x] DONE`; created **Track A (`S1–S4`)** & **Track B (`H1–H5`)** | `compile_applet` (`0.98 MB` initial bundle, `2MB/3MB` budget), `lint_applet`, & **`126/126` tests passing**. Ready to start **Step S1 (School-Only Launch Mode)**. |
| 2026-12-07 | Completed **Step S1** (School-Only Launch Mode — ZERO Deletion) across SQLite (`platform_schema.sql`), PostgreSQL (`cloud_schema.sql`), Node (`catalog.routes.js`), Go (`web_business_types_api.go`, `web_payment_transaction_api.go`, `parity_test.go`), Angular SuperAdmin **Plans & Pricing** iOS/HiOS 3D frosted Launch Control panel (`plans-pricing.component.*`), and `register.component.ts` auto-preselect; marked **Step S4** dual-DB offline sync as REQUIRED. | **Step S1** (`Track A: 1/4`) marked `[x] DONE`; **Step S4** marked REQUIRED | `compile_applet`, `lint_applet`, & **`130/130` tests passing** (`school_launch_mode.test.js` `3/3`, `go_postgres_parity.test.js` `12/12`, `security_auth_lock.test.js` `8/8`). Next step: **Step S2** (Cloud Storage & PostgreSQL Readiness Adapter). |
