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
- **Build & Tests Status:** `compile_applet` (strict `2MB/3MB` budget, `0` warnings) & `lint_applet` passing; `npx eslint firestore.rules` clean (`0` errors); **`142/142` tests passing** (`hybrid_offline_sync.test.js` `3/3` + `go_postgres_parity.test.js` `14/14` + `media_storage_readiness.test.js` `3/3` + `school_live_classes.test.js` + `prelaunch_qa_smoke.test.js`); `npm run verify:postgres` verified (`37` SQL schemas `ok`).
- **Next Step to Start:** **Track A Complete (`4/4`)!** All pre-hosting code work is finished — proceed to **Track B (`H1–H5`)** on domain & hosting launch day.

### Progress Summary

| Track | Status | Completed | Total |
| :--- | :--- | :---: | :---: |
| **Foundation Archive** (Baseline, Auth/RBAC, Billing, School Core, Lazy Splitting, SuperAdmin Live Ops) | `[x] DONE` | 21 | 21 |
| **Track A — Pre-Hosting Code Work** (Finish completely BEFORE buying domain/hosting) | `[x] DONE` | 4 | 4 |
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

- [x] **Step S2 — Cloud Storage & PostgreSQL Readiness Adapter (Code-Only Prep)** — **DONE (`2026-12-07`)**
  - **What Was Built (Node/SQLite + Go/PostgreSQL Parity — `.env`-Driven Hosting Switch):**
    - Built unified `MediaStorageAdapter` (`backend/ops/media_storage.js` + Go parity `backend/desktop_wails/web_media_storage.go`) supporting `local` (default dev disk) and `gcs` (`GOOG4-RSA-SHA256` V4 signed URLs & OAuth2 JWT token) / `s3` (`AWS4-HMAC-SHA256` SigV4 presigned URLs) with strict path-traversal rejection (`normalizeMediaObjectKey`) and zero new external SDK dependencies.
    - Wired `MediaStorageAdapter` into **School Live Class Recordings** (`live-classes.routes.js` & Go `web_school_live_api.go`) under tenant-scoped `recordings/<tenantId>/<recordingId>.<ext>` keys with 302 signed URL redirects in cloud mode, local disk Range/206 fallback, and cloud cleanup on delete/expiry.
    - Wired optional **Fee Payment Proof Offload** (`payment-gateways.routes.js`, `school.context.js`, `live_signaling.js`, `server.js`, & Go `web_school_api.go` / `school_gateways.go`): stores `scs-media://payment-proofs/<tenantId>/<txnId>.<ext>` when cloud provider or `SCS_OFFLOAD_PAYMENT_PROOFS=true`, serves tenant/scope-checked images via signed `GET/HEAD /api/school/payment-transactions/:id/proof?pt=...` (blocking teachers, supporting inline base64 backward-compatibly), and deletes stored proof objects cleanly.
    - Built PostgreSQL schema & env preflight verifier (`scripts/verify-postgres-readiness.mjs`, `npm run verify:postgres`) and SuperAdmin-only `GET /api/superadmin/deployment-readiness` (`backend/ops/deployment_readiness.js`, `superadmin_ops.routes.js`, & Go `web_superadmin_ops_api.go`) returning truthful 7-point `ready`/`warning`/`missing` checks without exposing secret values.
    - Documented all required production environment variables alphabetically in `.env.example` (empty values, zero secrets).
    - Verified with `tests/integration/media_storage_readiness.test.js` (`3/3`), updated `tests/integration/school_live_classes.test.js` for tenant-scoped `local_vault` storage, `tests/integration/go_postgres_parity.test.js` (`13/13`), Go `TestStepS2MediaStorageAndDeploymentReadinessParity`, and `npm test` (`138/138`).

- [x] **Step S3 — Final Pre-Launch QA: Load, Backup/Restore, PWA & Mobile Verification** — **DONE (`2026-12-07`)**
  - **What Was Verified & Fixed:**
    - **Backup/Restore & Load Testing:** `scripts/verify-backup-restore.mjs` passed (`160` SQLite tables, `integrityCheck: ok`, `ML-KEM-1024+X25519+ML-DSA-87+SLH-DSA-SHA2-128f+Ed25519` seal). Fixed `scripts/load-test.mjs` to issue signed `scs_v3` Bearer sessions per tenant and cover School ERP + Platform endpoints (`/api/school/students`, `/api/school/fees`, `/api/retail/*`, `/api/business-types`, `/api/modules`, `/readyz`), passing at **`381.9 req/s` (`2,321` requests, `0` errors, `0` 5xx, `p95=84.58ms`)**.
    - **PWA & HTML Metadata:** Verified `frontend/public/manifest.json`, `frontend/public/sw.js` (all precached assets & face models present on disk), and `frontend/src/index.html` `<title>`/meta alignment with `metadata.json`.
    - **Capacitor Android/iOS HTTPS Hardening:** Updated `capacitor.config.ts`, `android/app/src/main/assets/capacitor.config.json`, `ios/App/App/capacitor.config.json`, and `native-runtime.service.ts` to the active Cloud Run HTTPS origin with `androidScheme: 'https'`, `allowMixedContent: false`, `webContentsDebuggingEnabled: false`, and zero hardcoded `localhost` server URLs.
    - **6 School Portals Audit & Pre-Launch Smoke Test:** Audited `owner`, `principal`, `teacher`, `accountant`, `student`, and `parent` portals (all `@defer`-wired, zero broken links, zero `window.alert`), and added `tests/integration/prelaunch_qa_smoke.test.js` (`4/4` passing).

- [x] **Step S4 — Bi-Directional Offline Hybrid Sync *(REQUIRED — Dual-DB SQLite + PostgreSQL)*** — **DONE (`2026-12-07`)**
  - **What Was Built (Node/SQLite + Go/PostgreSQL Parity — 54-Table Catalog):**
    - Added PostgreSQL RLS parity tables & sync metadata columns (`version`, `is_synced`, `updated_at`) across `cloud_schema.sql`, `local_schema.sql`, `school_postgres_schema.sql` (25 School ERP RLS tables added + `local_hybrid_sync_state` / `local_hybrid_sync_conflicts`), and `school.migrations.js`.
    - Built the bi-directional `HybridSyncEngine` (`backend/ops/hybrid_sync.js`) wired into `server.js` and `observability.js`: covers all **54** platform + retail + School ERP + normalized workspace + rollover/reminder tables; pushes offline SQLite `is_synced = 0` edits and pulls remote PostgreSQL (`SELECT set_config('app.current_tenant_id', $1, true)`) / Firestore deltas; resolves version & `updated_at` LWW conflicts into `local_hybrid_sync_conflicts`; and queues transient failures into `local_hybrid_sync_failures` with `5s -> 300s` exponential backoff.
    - Exposed SuperAdmin & tenant-scoped School endpoints (`GET /api/*/sync-status`, `POST /api/*/sync-now`, `POST /api/*/sync-conflicts/:id/resolve`) in Node (`superadmin_ops.routes.js`, `hybrid-sync.routes.js`) and Go parity (`backend/desktop_wails/web_hybrid_sync_api.go`, `web_superadmin_ops_api.go`, `web_school_api.go`, `parity_test.go`).
    - Added compact sync queue & conflict resolution UI in SuperAdmin **Edge & Cluster Operations** (`global-edge.component.*`) and School Owner Portal header (`school-owner-portal.component.html`, `school-dashboard.component.ts`, `backend.service.ts`) while keeping the `2MB/3MB` bundle budget intact.
    - Verified with `tests/integration/hybrid_offline_sync.test.js` (`3/3`), `tests/integration/go_postgres_parity.test.js` (`14/14`), `npm test` (`142/142`), `npm run lint`, and `npm run verify:postgres`.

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
| 2026-12-07 | Completed **Step S3** (Final Pre-Launch QA: Load, Backup/Restore, PWA & Mobile Verification): fixed `scripts/load-test.mjs` for `scs_v3` auth + School ERP load (`2,321` req, `0%` errors, `0` 5xx), verified `scripts/verify-backup-restore.mjs` (`160` tables `ok`), updated Capacitor/Native HTTPS origins (`capacitor.config.ts`, Android/iOS configs, `native-runtime.service.ts`), audited PWA/SW assets & all 6 School portals, and added `tests/integration/prelaunch_qa_smoke.test.js`. | **Step S3** (`Track A: 2/4`) marked `[x] DONE` | `compile_applet`, `lint_applet`, `eslint firestore.rules`, & **`134/134` tests passing**. Remaining Track A steps: **Step S2** & **Step S4**. |
| 2026-12-07 | Completed **Step S2** (Cloud Storage & PostgreSQL Readiness Adapter — Code-Only Prep): built unified `MediaStorageAdapter` (`local` + `gcs` V4 + `s3` SigV4) for Live Class recordings & optional Fee Payment Proof offload (`scs-media://` + signed `/proof?pt=`), added `GET /api/superadmin/deployment-readiness` & `scripts/verify-postgres-readiness.mjs`, updated `.env.example` + Go parity (`web_media_storage.go`, `web_school_live_api.go`, `web_school_api.go`, `web_superadmin_ops_api.go`, `parity_test.go`), and added `media_storage_readiness.test.js`. | **Step S2** (`Track A: 3/4`) marked `[x] DONE` | `compile_applet`, `lint_applet`, `eslint firestore.rules`, `npm run verify:postgres`, & **`138/138` tests passing**. Remaining Track A step: **Step S4**. |
| 2026-12-07 | Completed **Step S4** (Bi-Directional Offline Hybrid Sync — SQLite + PostgreSQL): built 54-table `HybridSyncEngine` (`hybrid_sync.js`) with push+pull delta sync, RLS `app.current_tenant_id` binding, version/LWW conflict log + manual resolution (`keep_local`/`keep_remote`), `5s..300s` exponential backoff retry queue, full PostgreSQL RLS schema parity (`school_postgres_schema.sql`, `cloud_schema.sql`), Go parity (`web_hybrid_sync_api.go`, `parity_test.go`), compact SuperAdmin/School UI queue visibility, and `hybrid_offline_sync.test.js`. | **Step S4** (`Track A: 4/4`) marked `[x] DONE` | `compile_applet`, `lint_applet`, `eslint firestore.rules`, `npm run verify:postgres`, & **`142/142` tests passing**. **All Track A Pre-Hosting Steps Complete!** |
