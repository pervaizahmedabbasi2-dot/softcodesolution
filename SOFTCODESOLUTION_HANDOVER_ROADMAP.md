# SoftCodeSolution & School Business — Production Readiness & Handover Roadmap

> **Purpose of This Document:**  
> This is the **single source of truth** for fixing all real security, architecture, billing, School ERP, performance, and infrastructure gaps across **SoftCodeSolution Platform** and **School Business**, so work can continue seamlessly across GitHub pushes, new accounts, or new AI/developer sessions without losing progress.

---

## Handover & Update Protocol (MUST FOLLOW ON EVERY SESSION)

1. **Before Starting Work:** Read **Current Snapshot** and find the top-most `[~] IN_PROGRESS` or `[ ] PENDING` step.
2. **While Working:** Do not skip security blockers (`Phase 1` & `Phase 2`) before public launch. Follow real integrations (no fake `PAID` / `DELIVERED` stubs).
3. **Mandatory Go + PostgreSQL + SQLite Parity:** The AI Studio container runs Angular + Node (`server.js`) + SQLite for live preview, while the owner's production SaaS target is **Angular + Go (`backend/desktop_wails/*.go`, `backend/auth_security/auth.go`) + PostgreSQL (`cloud_schema.sql`, `school_postgres_schema.sql`) + offline SQLite**. On **every** backend/database step, update **both** Node/SQLite **and** Go/PostgreSQL schemas/handlers together (plus JS parity tests covering the Go/SQL changes, since `go` is not installed in the preview container).
4. **Update This File Together With Code Changes:**
   - Change `[ ] PENDING` ➔ `[~] IN_PROGRESS` when starting a step (add brief notes on what is finished vs remaining if stopping mid-step).
   - Change `[~] IN_PROGRESS` ➔ `[x] DONE` **only after** code is written, compiled (`npm run build`), linted, and tested (`npm test`).
   - Use `[!] BLOCKED` if external credentials/keys (e.g. Stripe, JazzCash, WhatsApp API, LiveKit, Cloud SQL) are required from the owner.
5. **Before Pushing to GitHub:** Update the **Progress Tracker** and **Session Handover Log** at the bottom of this file.

---

## Current Snapshot (Last Verified: 2026-12-06)

- **Overall Readiness:** **Phase 1 (Critical Auth, RBAC, Firestore & KMS Secret Lock) 100% Complete (`6/6`)** — Backend Zero-Trust session middleware, SQLite-persisted RBAC + audit logs, Angular Bearer token interceptor/fetch bridge, server-verified `/api/auth/me` guards, backend `firebase-admin` + locked `firestore.rules`, and KMS/env strict-secret enforcement (Step 1.6, Node + Go parity) are verified. Next focus shifts to **Phase 2** (real Stripe/JazzCash/EasyPaisa payments & real WhatsApp/SMS notifications), plus user-side `firebase deploy --only firestore:rules` & IAM `roles/datastore.user` grant on `gen-lang-client-0477585150`.
- **Build & Tests Status:** `compile_applet` & `lint_applet` passing; `npx eslint firestore.rules` clean (`0` errors); `83/83` unit/integration/security tests passing (`npm test`).
- **Next Recommended Step:** **Step 2.1** (Replace simulated checkout in `billing.routes.js` & `store.component.ts` with real Stripe / JazzCash / EasyPaisa execution and verified webhooks).

### Progress Summary
| Phase | Status | Completed | Total |
| :--- | :--- | :---: | :---: |
| **Baseline** (Migration, Hero 3D, Crypto Primitives) | `[x] DONE` | 4 | 4 |
| **Phase 1** (Critical Auth, RBAC & Firestore Security) | `[x] DONE` | 6 | 6 |
| **Phase 2** (Real Payments, Billing & WhatsApp/SMS) | `[ ] PENDING` | 0 | 3 |
| **Phase 3** (School Business Security, DB & Workflows) | `[ ] PENDING` | 0 | 4 |
| **Phase 4** (Frontend Splitting & Bundle Optimization) | `[ ] PENDING` | 0 | 3 |
| **Phase 5** (Managed Cloud DB, Sync & LiveKit/Storage) | `[ ] PENDING` | 0 | 4 |
| **Phase 6** (Real Admin Modules & 33-Business Parity) | `[ ] PENDING` | 0 | 2 |
| **Phase 7** (Security QA, Load & Mobile Verification) | `[ ] PENDING` | 0 | 2 |

---

## Completed Baseline (`[x] DONE`)

- [x] **Baseline 0.1 — AI Studio & Node v22 Migration:** Server boots on `0.0.0.0:3000` (`server.js`), serves Angular 21 SPA + Express APIs, `argon2` verified, missing `backend/solar_energy/solar.routes.js` restored and `bun.lock` removed, `72/72` tests pass (`npm test`), `compile_applet` & `lint_applet` pass.
- [x] **Baseline 0.2 — Hero 3D Showcase (`app-scs-bot-3d`):** Replaced center glyph with circular `/logos/logo.png` medallion, matched `SCS CORE` typography/colors (`#0f172a` / `#4f46e5`) to header, softened equatorial ring, and removed orbiting `(</>)` logo rider (`frontend/src/app/components/scs-bot-3d/scs-bot-3d.component.ts`).
- [x] **Baseline 0.3 — Cryptographic & Anti-Bot Building Blocks:** `auth.routes.js` and `crypto_vault.js` implement `scs_v3` HMAC-SHA3/BLAKE2b tokens, Argon2id hashing, PoW anti-bot surge shield, per-tenant AES-256-GCM encryption (`enc:v2:`), and PQ license signatures (ML-DSA-87 / SLH-DSA / Ed25519). *(Note: Enforcement across API routers is pending in Phase 1.)*
- [x] **Baseline 0.4 — School ERP & Platform Scaffold:** 40+ SQLite tables (`school_schema.sql`), 6 school portal UIs (`school-dashboard.component.ts`), SMTP email transport (`support.routes.js`), and WebRTC room signaling (`live_signaling.js`) exist.

---

## Phase 1: Critical Security & Zero-Trust Auth Lock (P0 — Mandatory Before Launch)

- [x] **Step 1.1 — Global Session Middleware on All Protected API Routers**
  - **Completed (`2026-12-06`):** Created unified `backend/auth_security/session_auth.js` (`createSessionAuth(sqliteDb)`) and wired `requireAuthSession` / `requireSuperAdmin` across `server.js` (SuperAdmin, RBAC, Team, Services, PK Gateways, all 33 business domain routers, and scoped `requireSchoolSessionGate`), `auth.routes.js`, `superadmin.routes.js`, `platform.routes.js`, `licenses.routes.js`, `billing.routes.js`, `notifications.routes.js`, `support.routes.js`, `catalog.routes.js`, `i18n.routes.js`, `teams.routes.js`, and `services.routes.js`. Locked `school.context.js` and `business_gateways.routes.js` so `tenant_id` and non-owner roles derive strictly from `req.user`, rejecting unauthenticated calls (`401`), non-SuperAdmin access (`403 SUPERADMIN_REQUIRED`), cross-tenant overrides (`403 TENANT_FORBIDDEN`), role escalation (`403 ROLE_SPOOFING_FORBIDDEN`), and locked/suspended accounts (`403`/`423 ACCOUNT_DISABLED`), while keeping public storefront/auth/webhook/signed-media/device-secret routes working.

- [x] **Step 1.2 — Attach Verified Session Bearer Token in All Frontend HTTP Services**
  - **Completed (`2026-12-06`):** Added `frontend/src/app/auth_security/session-client.ts` and updated `frontend/src/app/services/native-runtime.service.ts` so both global `window.fetch` and Angular `HttpClient` (`nativeApiInterceptor`) automatically attach `Authorization: Bearer <scs_auth_session>` & `x-scs-session` across Web and Capacitor runtimes, handle `401`/`403` session cleanup + `/login` redirect, and removed insecure mock token fallbacks (`'scs_token_' + Date.now()`, `'scs_auth_mock'`) from `login.component.ts`, `register.component.ts`, `passkey-manager.component.ts`, and `dashboard.component.ts`.

- [x] **Step 1.3 — Server-Verified Angular Route Guards (`authGuard` & `superAdminGuard`)**
  - **Completed (`2026-12-06`):** Converted `authGuard` and `superAdminGuard` to async `CanActivateFn` calling `verifyServerSession()` against `GET /api/auth/me` (with 45s TTL cache, in-flight deduplication, logout/`401` cache invalidation), and updated `BackendService.authMe()` to verify live with the server rather than trusting editable `localStorage`.

- [x] **Step 1.4 — Persist & Enforce Real RBAC (`rbac.routes.js`)**
  - **Completed (`2026-12-06`):** Added `platform_rbac_permissions`, `platform_rbac_users`, and `platform_audit_logs` tables (`platform_schema.sql`), rewrote `backend/softcodesolution_platform/rbac.routes.js` to persist roles, toggles, permissions matrix, user assignments, and mutation audit trails in SQLite behind `requireSuperAdmin`.

- [x] **Step 1.5 — Lock Down `firestore.rules` & Server-Side Firestore Access**
  - **Completed (`2026-12-06`):**
    1. Created `security_spec.md` and synced `firebase-blueprint.json` (`37` Firestore paths/schemas).
    2. Created `backend/auth_security/firebase_admin_db.js` (`firebase-admin/app`, `firebase-admin/firestore`, `firebase-admin/auth`) and migrated `server.js` + all `23` backend files off the client `firebase/firestore` SDK onto server-side `firebase-admin`.
    3. Updated `frontend/src/app/services/firebase-db.service.ts` to retain startup `testConnection()` (`test/connection`), add structured `handleFirestoreError()`, and proxy `saveSchoolData` / `loadSchoolData` through authenticated `/api/school/workspace` endpoints.
    4. Locked `firestore.rules` with global default-deny catch-all, read-only `get` on `/test/connection`, and `allow get, list, create, update, delete: if false` across all `36` operational collections; verified with `@firebase/eslint-plugin-security-rules` (`eslint.config.mjs`) and `tests/integration/firestore_rules_security.test.js`.
    5. **Owner Action Required on User-Owned Project (`gen-lang-client-0477585150`):** Automated AI Studio `DeployRules` returned `The caller does not have permission` because the Firebase project is user-owned; owner must run `firebase deploy --only firestore:rules` (or publish in Firebase Console) and grant IAM role `roles/datastore.user` to `ais-sandbox@ais-asia-northeast1-b272ec46c0.iam.gserviceaccount.com`.

- [x] **Step 1.6 — Remove `.vault_master.key` from Repo & Enforce KMS / Env Secrets**
  - **Completed (`2026-12-06`):** Deleted `backend/auth_security/.vault_master.key` from the workspace, broadened `.gitignore` (`**/.vault_master.key`, `*.vault.key`, `*.db`, `.env.*`, `!.env.example`), moved non-strict dev fallback keyfiles out of repo source into `SCS_RUNTIME_DATA_DIR` / OS temp dir (`crypto_vault.js` & Go `web_vault_helper.go`), removed static fallback signing literals (`web_vault_helper.go` & `qr-scanner.routes.js`), enforced fail-closed strict KMS/env validation (`SCS_VAULT_MASTER_KEY`, `SCS_BLIND_INDEX_KEY`, `SCS_SESSION_SECRET` >= 32 chars) across `server.js`, `session_auth.js`, `auth.routes.js`, `live_signaling.js`, Go `main.go`, `web_school_live_ws.go`, and `infra/cloudrun-service.yaml`, and verified via `tests/integration/secrets_kms_lock.test.js` (`83/83` tests passing).

---

## Phase 2: Real Billing, Payments & Communications (P0 — Revenue & Trust)

- [ ] **Step 2.1 — Replace Simulated Store Checkout (`billing.routes.js` & `store.component.ts`)**
  - **Real Flaw:** `POST /api/public/checkout` marks card/JazzCash/EasyPaisa orders `PAID` and activates tenants immediately without calling any real payment processor. `PAYMENT_GATEWAYS` contains hardcoded dummy keys (`pk_test_...`, `JC_MERCHANT_904128`, `EP_STORE_883109`).
  - **Work Required:**
    1. Integrate real **Stripe Checkout / PaymentIntents** (using server-side `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` signature verification).
    2. Integrate real **JazzCash & EasyPaisa** signed merchant checkout redirects + IPN webhook verification.
    3. Keep order status `PENDING_PAYMENT` until a cryptographically verified gateway webhook confirms settlement; only then mark `PAID` and activate `local_tenants` / `platform_subscriptions`.
    4. Remove all hardcoded dummy merchant/Stripe keys from source code.

- [ ] **Step 2.2 — Real Transactional Invoices, Approvals, Wallet & Coupons (`billing.routes.js`)**
  - **Real Flaw:** `POST /api/payment/approve` is a no-op stub returning success without DB updates; `/invoices`, `/payment/pending-approvals`, `/wallet/balance`, `/coupons`, and `/tax/rules` return static hardcoded arrays.
  - **Work Required:** Create/wire SQLite + Cloud DB tables for invoices, bank-slip approval workflows (updating `platform_transactions`, `platform_subscriptions`, and `local_tenants` inside an atomic DB transaction), coupon validation, and regional tax rules.

- [ ] **Step 2.3 — Real WhatsApp Cloud API & SMS Gateway (`notifications.routes.js`)**
  - **Real Flaw:** `POST /api/notifications/send-test` and checkout notifications push `status: 'DELIVERED'` into memory/SQLite without sending any real WhatsApp or SMS message.
  - **Work Required:** Connect real **Meta WhatsApp Cloud API** and an **SMS provider** (e.g., Twilio / Pakistani SMS aggregator) using server-side env secrets; record `DELIVERED`/`SENT` only on real provider `2xx` responses, and `FAILED` with error message otherwise.

---

## Phase 3: School Business (`school_business`) Hardening & Completion (P1)

- [ ] **Step 3.1 — Per-User School Portal Credentials & Row-Level Data Isolation**
  - **Real Flaw:** All 6 portals (Owner, Principal, Teacher, Accountant, Student, Parent) run inside a single dashboard switcher and trust `x-user-role` headers; backend does not bind a logged-in student/parent/teacher token to their specific `student_id` or `teacher_id`.
  - **Work Required:**
    1. Implement real account provisioning (invite/login credentials) for Principal, Teacher, Accountant, Student, and Parent in `auth_users` with scoped claims (`school_role`, `linked_entity_id`, `branch_id`, `wing_id`).
    2. Enforce row-level filtering in `students-admissions.routes.js`, `fees-finance.routes.js`, `staff-attendance.routes.js`, and `academics-comms.routes.js` so students/parents only see their own/children's records and teachers only see assigned classes.

- [ ] **Step 3.2 — Real School Fee Gateway Execution & Disable Unsafe `auto_instant`**
  - **Real Flaw:** `backend/school_business/routes/payment-gateways.routes.js` supports manual slip uploads and webhook IPN, but has no real outbound checkout initiation for Stripe/PayPal/JazzCash/EasyPaisa, and `auto_instant` mode lets student/parent self-portals mark fees `VERIFIED` without external payment verification.
  - **Work Required:** Restrict `VERIFIED` transitions strictly to verified gateway webhooks or authenticated Accountant/Owner manual slip approval; wire real checkout sessions for enabled school gateways.

- [ ] **Step 3.3 — Normalize `local_school_workspaces` JSON Blob into Proper SQLite/SQL Tables**
  - **Real Flaw:** Timetable, Transport Routes, Library Catalog & Circulation, Hostel Rooms, Petty Expenses/Payrolls, and Alumni/SLC records are stored inside a single `payload_json` column in `local_school_workspaces` (`table-workspace.routes.js`), risking concurrent overwrite bugs and blocking SQL reporting/pagination.
  - **Work Required:** Create normalized tables (`local_school_timetables`, `local_school_transport_routes`, `local_school_library_books`, `local_school_library_circulation`, `local_school_hostel_rooms`, `local_school_payroll`, `local_school_alumni`) with `tenant_id`, `branch_id`, `wing_id` indexes and CRUD endpoints, migrating existing workspace payloads cleanly.

- [ ] **Step 3.4 — Complete Academic Year Rollover & Automated Fee Reminders**
  - **Real Flaw:** End-of-year class promotion (batch student promotion + `due_bakaya` carry-forward + section reassignment) and automated real WhatsApp/SMS fee-defaulter reminders are missing/stubbed.
  - **Work Required:** Build transactional `POST /api/school/students/promote-batch` endpoint + UI modal, and wire scheduled fee-defaulter reminders through Step 2.3's real notification dispatcher.

---

## Phase 4: Frontend Architecture, Code Splitting & Performance (P1)

- [ ] **Step 4.1 — Route-Level Lazy Loading (`app.routes.ts` & `dashboard.component.ts`)**
  - **Real Flaw:** `DashboardComponent` (`7,280` lines) eagerly imports SuperAdmin modules, platform tabs, and 15+ business hubs, producing a **9.9 MB `main-*.js` + 1.3 MB chunk (~11.2 MB initial JS download)** and forcing `angular.json` budgets up to `12MB–16MB`.
  - **Work Required:** Convert `app.routes.ts` and internal business/platform hubs inside `DashboardComponent` to dynamic `loadComponent` / lazy child routes so each business only downloads its own code when opened.

- [ ] **Step 4.2 — Refactor 36,899-Line `school-dashboard.component.ts` Monolith**
  - **Real Flaw:** `frontend/src/app/businesses/school_business/school-dashboard/school-dashboard.component.ts` is **36,899 lines (1.63 MB)** in one class, still uses `FormsModule`/`[(ngModel)]`, and mixes UI orchestration, API calls, PDF printing, and state for all 6 portals.
  - **Work Required:** Extract domain signal stores/services (`SchoolStudentsStore`, `SchoolFeesStore`, `SchoolAttendanceStore`, `SchoolAcademicsStore`), lazy-load each portal (`owner`, `principal`, `teacher`, `student`, `parent`, `accountant`) as separate route chunks, and migrate forms to Angular Reactive Forms.

- [ ] **Step 4.3 — Icon Tree-Shaking & Strict Bundle Budgets (`angular.json`)**
  - **Real Flaw:** Hundreds of `lucide-angular` icons are imported eagerly; `angular.json` budgets were raised to `12MB/16MB`.
  - **Work Required:** Use `@angular/material/icon` or per-feature icon imports, bring initial bundle size under **2 MB**, and restore strict `angular.json` budgets (`2MB` warning / `3MB` error).

---

## Phase 5: Managed Cloud Database, Sync & Media Infrastructure (P1)

- [ ] **Step 5.1 — Move Off Ephemeral Local Disk (SQLite, `.vault_master.key`, `recordings_vault`)**
  - **Real Flaw:** Storing `local_softcodesolution.db`, `.vault_master.key`, and recorded class videos (`backend/school_business/recordings_vault/`) on container disk risks **total data & encryption-key loss** on stateless cloud restarts (e.g., Cloud Run) and breaks multi-instance scaling.
  - **Work Required:**
    1. Wire `server.js` to **Managed PostgreSQL (Cloud SQL)** in cloud mode using the existing `cloud_schema.sql` / `school_postgres_schema.sql` schemas (reserve SQLite strictly for optional desktop/Capacitor offline client mode).
    2. Move live class recordings and fee proof screenshots (`proof_screenshot` base64) to **Google Cloud Storage / S3** with signed URLs.

- [ ] **Step 5.2 — Fix Partial / One-Way Cloud Sync (`server.js`)**
  - **Real Flaw:** `runBackgroundAutoSync` in `server.js` only pushes `is_synced = 0` from SQLite -> Firestore for ~10 tables, ignores ~30+ other school tables (teachers, exams, results, homework, admissions, workspace), and has **zero Cloud -> SQLite pull or conflict resolution**.
  - **Work Required:** If hybrid offline mode is kept for desktop/campus kiosks, implement versioned (`updated_at` / revision) bi-directional sync across all domain tables, or standardize cloud deployments on PostgreSQL directly.

- [ ] **Step 5.3 — Configure Production LiveKit SFU & TURN Media Infrastructure**
  - **Real Flaw:** Peer-to-peer WebRTC signaling works locally, but multi-student classrooms behind school/mobile NATs require external LiveKit SFU + TURN servers (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `TURN_URLS`).
  - **Work Required:** Provision LiveKit + TURN service, configure env vars/per-tenant encrypted media credentials, and verify multi-participant audio/video/screen-share stability.

- [~] **Step 5.4 — Resolve Node vs Go (`*.go`) Architecture Duplication (Go + PostgreSQL Parity Active)**
  - **Completed (`2026-12-06` Partial — Parity Hardened):** Synced `backend/auth/database/cloud_schema.sql` & `backend/school_business/school_postgres_schema.sql` with all Phase 1 Auth/RBAC/School tables and PostgreSQL Row-Level Security (`app.current_tenant_id`); fixed `VerifyArgon2Hash` stub in `backend/auth_security/auth.go`; upgraded `backend/desktop_wails/web_auth_api.go`, `web_common.go`, and `web_register_api.go` for Bearer/`X-SCS-Session`/cookie auth, `isPostgresDriverConfigured()` dual Postgres/SQLite routing, `setPostgresTenantContext()`, and Zero-Trust `enforceAuthenticatedRequestScopeGo` across `web_pk_gateways_api.go`, `web_school_api.go`, `web_school_live_api.go`, and `web_hardware_api.go` (verified via `tests/integration/go_postgres_parity.test.js`).
  - **Remaining:** Run full `go test ./...` and live PostgreSQL migration verification in an environment with Go + PostgreSQL installed (AI Studio Web container runs Node `server.js` + SQLite), and keep updating Go + PostgreSQL alongside Node in all upcoming steps.

---

## Phase 6: Eliminate Static/Mock Admin Tabs & Unify Business Parity (P2)

- [ ] **Step 6.1 — Replace or Hide Static SuperAdmin Placeholder Screens**
  - **Real Flaw:** Several SuperAdmin tabs show static hardcoded data instead of live telemetry/backend state:
    - `GlobalEdgeComponent` (hardcoded `45,231 req/s`, `128 replicas`)
    - `WebhooksComponent` (static Salesforce/ERP/Zapier array, never calls `/api`)
    - `DashboardUpdaterComponent` (`setTimeout` fake release rollout)
    - `BackupManagerComponent` (`restoreVerificationStatus` hardcoded `'NOT CONFIGURED'`)
  - **Work Required:** Connect Webhooks to a real persisted webhook queue + HMAC dispatcher, connect Global Edge/Health to `ObservabilityEngine` metrics, wire `scripts/verify-backup-restore.mjs` results into Backup Manager, and hide/remove unbacked marketing mock tabs.

- [ ] **Step 6.2 — Audit & Complete All 33 Sellable Business Verticals**
  - **Real Flaw:** Backend contains 33 business domain routers while `frontend/src/app/businesses/` only has ~15 dedicated business folders; several advertised verticals rely on generic stubs.
  - **Work Required:** Audit each of the 33 business verticals listed in `catalog.routes.js` (`DEFAULT_BUSINESS_TYPES`), mark which are launch-ready vs beta, and build/connect dedicated frontend hubs for every advertised active vertical.

---

## Phase 7: Pre-Launch Security, Load & Mobile QA (P2)

- [~] **Step 7.1 — Automated Security & Tenant Isolation Test Suite**
  - **Partial (`2026-12-06`):** Created `tests/integration/security_auth_lock.test.js` (8 passing tests covering unauthenticated `401`, public endpoint allowlist, `403 SUPERADMIN_REQUIRED`, cross-tenant `403 TENANT_FORBIDDEN`, `403 ROLE_SPOOFING_FORBIDDEN`, support privacy scoping, RBAC SQLite persistence + audit logs, and revoked/locked token rejection), `tests/integration/firestore_rules_security.test.js` (4 passing tests covering `firestore.rules` default-deny, `firebase-blueprint.json` parity, ESLint security rules check, server-side `firebase-admin` migration, and frontend workspace proxy), `tests/integration/go_postgres_parity.test.js` (3 passing tests covering PostgreSQL RLS schemas, Go Argon2id verification, Bearer/session auth, Postgres dual-driver support, and Zero-Trust route enforcement), `tests/integration/secrets_kms_lock.test.js` (4 passing tests covering out-of-repo vault key isolation, strict KMS/env enforcement in Node & Go, and `.gitignore` protections), and updated all `83` tests across the suite to pass. **Remaining:** Webhook signature & payment-edge coverage once **Phase 2** is completed.

- [ ] **Step 7.2 — Load, Backup/Restore, PWA & Capacitor Mobile Verification**
  - **Work Required:** Run `scripts/load-test.mjs`, verify `scripts/verify-backup-restore.mjs` end-to-end, test Angular production build (`< 2 MB` initial bundle) on slow 3G throttling, and verify `capacitor.config.ts` Android/iOS builds against HTTPS production APIs.

---

## Session Handover Log

| Date | Session / Summary | Steps Updated | Current Blockers / Notes |
| :--- | :--- | :--- | :--- |
| 2026-12-06 | Initial full-platform & School Business codebase audit + handover roadmap creation | Baseline `0.1–0.4` marked `[x] DONE`; Phases `1–7` created | No app code modified during audit; ready to begin **Step 1.1** in next session |
| 2026-12-06 | Zero-Trust Auth Lock & SQLite RBAC implementation across backend routers, Angular guards/HTTP bridge, and security integration tests | Steps `1.1–1.4` marked `[x] DONE`; Step `7.1` marked `[~] IN_PROGRESS` | `72/72` `npm test`, `compile_applet`, & `lint_applet` all pass; next session starts directly at **Step 1.5** (Firestore rules lock & deploy via Firebase skill) |
| 2026-12-06 | Verified all completed Baseline (`0.1–0.4`) and Phase 1 (`1.1–1.4`) steps; fixed missing `backend/solar_energy/solar.routes.js` & removed `bun.lock` | Baseline `0.1` verified & fixed; `1.1–1.4` confirmed intact | `72/72` `npm test`, `compile_applet`, & `lint_applet` pass; ready to proceed with **Step 1.5** |
| 2026-12-06 | Completed **Step 1.5** (server-side `firebase-admin` migration across `server.js` + 23 backend files, `FirebaseDbService` authenticated backend proxy, `firebase-blueprint.json` 37-path sync, locked `firestore.rules` + `@firebase/eslint-plugin-security-rules`, and `firestore_rules_security.test.js`) | Step `1.5` marked `[x] DONE`; Step `7.1` updated | `76/76` `npm test`, `npx eslint firestore.rules`, `compile_applet`, & `lint_applet` pass; owner must publish `firestore.rules` (`firebase deploy --only firestore:rules`) & grant `roles/datastore.user` to `ais-sandbox@ais-asia-northeast1-b272ec46c0.iam.gserviceaccount.com` on user-owned project `gen-lang-client-0477585150`; next session starts at **Step 1.6** |
| 2026-12-06 | Brought **Go Backend & PostgreSQL Schemas** up to Phase 1 Zero-Trust parity (`cloud_schema.sql`, `school_postgres_schema.sql`, `auth.go`, `web_common.go`, `web_auth_api.go`, `web_register_api.go`, `web_pk_gateways_api.go`, `web_school_api.go`, `web_school_live_api.go`, `web_hardware_api.go`, and `go_postgres_parity.test.js`) | Step `5.4` marked `[~] IN_PROGRESS` (parity hardened); Step `7.1` updated | `79/79` `npm test`, `compile_applet`, & `lint_applet` pass; Go compiler (`go`) is not installed in AI Studio container, so run `go test ./...` externally before Go/PostgreSQL SaaS deployment; next session continues at **Step 1.6** |
| 2026-12-06 | Completed **Step 1.6** — Removed in-repo `.vault_master.key`, broadened `.gitignore`, moved non-strict runtime keyfiles outside repo into OS temp/`SCS_RUNTIME_DATA_DIR`, eliminated static fallback signing literals, enforced fail-closed strict KMS/env secrets across Node & Go (`crypto_vault.js`, `session_auth.js`, `auth.routes.js`, `live_signaling.js`, `server.js`, `web_vault_helper.go`, `web_school_live_ws.go`, `main.go`, `infra/cloudrun-service.yaml`), and added `tests/integration/secrets_kms_lock.test.js` | Step `1.6` & **Phase 1 (`6/6`)** marked `[x] DONE`; Step `7.1` updated | `83/83` `npm test`, `compile_applet`, & `lint_applet` pass; production hosts must inject strong `SCS_VAULT_MASTER_KEY`, `SCS_BLIND_INDEX_KEY`, `SCS_SESSION_SECRET` (`>= 32` chars) + `SCS_REQUIRE_STRICT_SECRETS=true`; next step is **Step 2.1** (Real Stripe/JazzCash/EasyPaisa payments) |
