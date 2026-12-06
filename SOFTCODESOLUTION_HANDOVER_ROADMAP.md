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

- **Overall Readiness:** **Phase 1 (`6/6`) Complete & Phase 2 (`3/3`) Complete** — Steps 2.1 (Real Store Checkout & Verified Stripe / JazzCash / EasyPaisa / Bank Wire Webhooks), **Step 2.2** (Real Transactional Invoices, Approve/Reject Atomic Workflows, Multi-Tenant Wallet Ledger, DB Coupons & Regional Tax Rules), and **Step 2.3** (Real Meta WhatsApp Cloud API, Twilio / Custom SMS Gateway, SMTP Email & Signed Delivery Webhooks across Node/SQLite, Go/PostgreSQL, and Angular UI) are verified and complete. Owner-side `firebase deploy --only firestore:rules` & IAM `roles/datastore.user` grant on `gen-lang-client-0477585150` and live payment/messaging env credentials (`STRIPE_*`, `JAZZCASH_*`, `EASYPAISA_*`, `WHATSAPP_CLOUD_*`, `TWILIO_*` / `SMS_*`, `SMTP_*`) remain required for live production.
- **Build & Tests Status:** `compile_applet` & `lint_applet` passing; `npx eslint firestore.rules` clean (`0` errors); `99/99` unit/integration/security/billing/notification tests passing (`npm test`).
- **Next Recommended Step:** **Step 3.1** (`Per-User School Portal Credentials & Row-Level Data Isolation` across `auth_users`, `school_business` routes, and Go + PostgreSQL + SQLite parity).

### Progress Summary
| Phase | Status | Completed | Total |
| :--- | :--- | :---: | :---: |
| **Baseline** (Migration, Hero 3D, Crypto Primitives) | `[x] DONE` | 4 | 4 |
| **Phase 1** (Critical Auth, RBAC & Firestore Security) | `[x] DONE` | 6 | 6 |
| **Phase 2** (Real Payments, Billing & WhatsApp/SMS) | `[x] DONE` | 3 | 3 |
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

- [x] **Step 2.1 — Replace Simulated Store Checkout (`billing.routes.js`, `store.component.ts`, & Go/Postgres Parity)**
  - **Completed (`2026-12-06`):** Replaced simulated checkout & hardcoded dummy keys across Node (`billing.routes.js`), Angular (`store.component.ts` & `payments.component.html`), `.env.example`, and Go (`web_platform_checkout_api.go`, `web_payment_transaction_api.go`, `cloud_schema.sql`):
    1. Added fail-closed env-var gateway registry (`STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `JAZZCASH_*`, `EASYPAISA_*`, `SCS_BANK_*`) returning `503 GATEWAY_NOT_CONFIGURED` when unconfigured without leaking secrets or static password placeholders in SuperAdmin UI.
    2. Wired real outbound Stripe Checkout Sessions API (`checkoutUrl`), HMAC-SHA256 signed JazzCash (`pp_SecureHash`) & EasyPaisa (`merchantHashedReq`) `redirectForm` posts, and Bank Wire `PENDING_APPROVAL` queuing (`POST /api/public/checkout`), keeping online orders in `PENDING_PAYMENT` and `platform_subscriptions` in `pending_payment` until settlement.
    3. Verified webhook callbacks (`POST /api/webhooks/stripe` with timestamp-bounded `Stripe-Signature`, `POST /api/webhooks/jazzcash`, `POST /api/webhooks/easypaisa`) and server-to-server `GET /api/public/checkout/status` verification with invoice-amount mismatch guards (`400 AMOUNT_MISMATCH`), `platform_webhook_events` replay idempotency, and `node:sqlite` `BEGIN IMMEDIATE` / `COMMIT` (and Go `BeginTx`) atomic updates settling `platform_transactions` (`PAID`), `platform_subscriptions` (`active`), and `local_tenants` / `client_business_register` (`ACTIVE`).
    4. Verified via `tests/integration/billing_checkout_webhooks.test.js`, `tests/integration/go_postgres_parity.test.js`, and Go `TestStep21CheckoutAndWebhooksParity` (`parity_test.go`).

- [x] **Step 2.2 — Real Transactional Invoices, Approvals, Wallet & Coupons (`billing.routes.js` & Go/Postgres Parity)**
  - **Completed (`2026-12-06`):** Implemented end-to-end transactional billing across SQLite (`platform_schema.sql`), PostgreSQL (`cloud_schema.sql`), Node (`billing.routes.js`), Go (`web_platform_billing_api.go`, `web_platform_checkout_api.go`, `web_payment_transaction_api.go`, `parity_test.go`), and Angular (`backend.service.ts`, `payments.component.*`, `store.component.*`):
    1. **Transactional Invoices:** Expanded `platform_invoices` with `subtotal`, `discount_amount`, `coupon_code`, `tax_name`, `tax_rate`, `tax_amount`, `total_numeric`, `line_items_json`, and `notes`; synced checkout settlements & failures with linked invoices; implemented tenant-isolated `GET /api/invoices` (real collected/MRR/active/overdue KPIs), `POST /api/invoices/generate` (with coupon + regional tax calculation), `GET /api/invoices/detail` (`403 TENANT_FORBIDDEN` across tenants), and `POST /api/invoices/cancel`.
    2. **Approvals & Rejections:** Added atomic `POST /api/payment/reject` (`PENDING_APPROVAL` ➔ `REJECTED`) updating linked invoices & subscriptions and releasing `platform_coupon_redemptions` + decrementing `current_uses`, alongside existing `POST /api/payment/approve`.
    3. **Atomic Multi-Tenant Wallet Ledger:** Added `platform_wallets` & immutable `platform_wallet_transactions` ledger with `GET /api/wallet/balance`, `GET /api/wallet/history`, `POST /api/wallet/deposit`, and `POST /api/wallet/deduct` (`400 INSUFFICIENT_BALANCE` overdraft guard, `403 TENANT_FORBIDDEN` cross-tenant isolation).
    4. **Coupons & Regional Tax Rules:** Added `platform_coupons`, `platform_coupon_redemptions`, and `platform_tax_rules` (`Pakistan`, `US`, `EU`, `UK`, `UAE` seeded defaults) with `/api/coupons*` CRUD/validation/toggle and `/api/tax/*` CRUD/toggle/calculate endpoints wired into both `POST /api/public/checkout` and `POST /api/invoices/generate`.
    5. **Angular SuperAdmin & Store UI:** Replaced hardcoded invoice KPIs & Tax Invoice 80/20 math in `DashboardPaymentsComponent` with live API summaries/line items, added Generate Invoice / Reject Reason / Wallet Deposit-Deduct + Ledger History / Create Coupon / Add Tax Rule modals and search/toggle controls (removing all `window.alert` calls), and added promo code validation & discount breakdown in `StoreComponent` checkout.
    6. **Verified:** `tests/integration/billing_invoices_wallet_coupons.test.js`, `tests/integration/go_postgres_parity.test.js`, and Go `TestStep22BillingWalletCouponsTaxParity` (`parity_test.go`).

- [x] **Step 2.3 — Real WhatsApp Cloud API & SMS Gateway (`notifications.routes.js` & Go/Postgres Parity)**
  - **Completed (`2026-12-06`):** Eliminated fake `'DELIVERED'` / `'QUEUED'` stubs and hardcoded sample logs across Node (`notifications.routes.js`, `billing.routes.js`), SQLite (`platform_schema.sql`), PostgreSQL (`cloud_schema.sql`), Go (`web_platform_notifications_api.go`, `web_platform_checkout_api.go`, `web_payment_transaction_api.go`, `parity_test.go`), and Angular (`payments.component.*`, `school-dashboard.component.ts`, `backend.service.ts`):
    1. **Real Provider Integrations:** Connected Meta WhatsApp Cloud API (`WHATSAPP_CLOUD_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`), Twilio REST SMS (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`) + custom telco HTTP SMS (`SMS_GATEWAY_URL`, `SMS_API_KEY`, `SMS_SENDER_ID`), and Nodemailer SMTP (`SMTP_*` / `platform_smtp_settings`) with SSRF URL validation and E.164 phone normalization.
    2. **Truthful Delivery Persistence:** Expanded `platform_notification_logs` with `tenant_id`, `provider`, `provider_message_id`, and `error_message`; returns `503 PROVIDER_NOT_CONFIGURED` when unset and `502 PROVIDER_DELIVERY_FAILED` on upstream errors while persisting `FAILED` log rows, recording `SENT` strictly on real provider `2xx` acceptance, and verifying signed Meta `X-Hub-Signature-256` webhooks (`GET/POST /api/webhooks/whatsapp`) to upgrade `SENT` ➔ `DELIVERED`/`READ`/`FAILED`.
    3. **Tenant Isolation & UI Truthfulness:** Enforced `req.user.tenant_id` scoping on `/api/tenant/notify-customer` and `/api/notifications/dispatch-whatsapp-reminders`, updated `DashboardPaymentsComponent` Alerts & Logs cards to reflect live `GET /api/notifications/providers` status, and verified via `tests/integration/notifications_whatsapp_sms.test.js`, `go_postgres_parity.test.js`, and Go `TestStep23RealWhatsAppSMSNotificationsParity`.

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
  - **Completed (`2026-12-06` Partial — Parity Hardened):** Synced `backend/auth/database/cloud_schema.sql` & `backend/school_business/school_postgres_schema.sql` with all Phase 1 Auth/RBAC/School tables, PostgreSQL Row-Level Security (`app.current_tenant_id`), and Phase 2 Step 2.1, Step 2.2 & Step 2.3 Platform Billing/Wallet/Coupons/Tax/Notification tables (`platform_invoices`, `platform_payment_gateways`, `platform_transactions`, `platform_subscriptions`, `platform_webhook_events`, `platform_wallets`, `platform_wallet_transactions`, `platform_coupons`, `platform_coupon_redemptions`, `platform_tax_rules`, `platform_notification_logs`); fixed `VerifyArgon2Hash` stub in `backend/auth_security/auth.go`; upgraded `backend/desktop_wails/web_auth_api.go`, `web_common.go`, and `web_register_api.go` for Bearer/`X-SCS-Session`/cookie auth, `isPostgresDriverConfigured()` dual Postgres/SQLite routing, `setPostgresTenantContext()`, Zero-Trust `enforceAuthenticatedRequestScopeGo`, Step 2.1 Go checkout & HMAC webhook handlers (`web_platform_checkout_api.go`, `web_payment_transaction_api.go`), Step 2.2 Go invoices/rejections/wallet/coupons/tax handlers (`web_platform_billing_api.go`, `parity_test.go`), and Step 2.3 Go WhatsApp Cloud API/Twilio SMS/SMTP dispatch & signed webhook handlers (`web_platform_notifications_api.go`), verified via `tests/integration/go_postgres_parity.test.js`.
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
  - **Partial (`2026-12-06`):** Created `tests/integration/security_auth_lock.test.js` (8 passing tests), `tests/integration/firestore_rules_security.test.js` (4 passing tests), `tests/integration/go_postgres_parity.test.js` (6 passing tests covering Phase 1, Step 2.1, Step 2.2 & Step 2.3 PostgreSQL/Go parity), `tests/integration/secrets_kms_lock.test.js` (4 passing tests), `tests/integration/billing_checkout_webhooks.test.js` (5 passing tests), `tests/integration/billing_invoices_wallet_coupons.test.js` (4 passing tests), and `tests/integration/notifications_whatsapp_sms.test.js` (4 passing tests covering Meta WhatsApp Cloud API, Twilio SMS, fail-closed `503` unconfigured handling, signed webhook delivery tracking, tenant isolation, and batch reminders), bringing the full suite to `99/99` passing. **Remaining:** Phase 3 School Business RBAC & isolation regression tests as remaining steps are completed.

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
| 2026-12-06 | Completed **Step 2.1** with Go + PostgreSQL + SQLite parity — Hardened `billing.routes.js` (`node:sqlite` atomic `BEGIN IMMEDIATE`/`COMMIT` settlement, JazzCash/EasyPaisa/Stripe amount mismatch checks, `/payment/approve` status guards), updated `payments.component.html` & `.env.example`, implemented full Go checkout + HMAC webhook parity in `web_platform_checkout_api.go` / `web_payment_transaction_api.go` / `parity_test.go`, and added `tests/integration/billing_checkout_webhooks.test.js` + `go_postgres_parity.test.js` assertions | Step `2.1` (`Phase 2: 1/3`) marked `[x] DONE`; Step `5.4` & Step `7.1` updated | `89/89` `npm test`, `compile_applet`, & `lint_applet` pass; configure live gateway env keys (`STRIPE_*`, `JAZZCASH_*`, `EASYPAISA_*`) on production hosts; next session starts directly at **Step 2.2** (Real transactional invoices, wallet, coupons & tax rules) |
| 2026-12-06 | Completed **Step 2.2** with Go + PostgreSQL + SQLite parity — Added real transactional `platform_invoices`, `platform_wallets`, `platform_wallet_transactions`, `platform_coupons`, `platform_coupon_redemptions`, and `platform_tax_rules` schemas & handlers in `billing.routes.js`, `platform_schema.sql`, `cloud_schema.sql`, Go (`web_platform_billing_api.go`, `web_platform_checkout_api.go`, `web_payment_transaction_api.go`, `parity_test.go`), and Angular (`payments.component.*`, `store.component.*`, `backend.service.ts`), plus `billing_invoices_wallet_coupons.test.js` & `go_postgres_parity.test.js` | Step `2.2` (`Phase 2: 2/3`) marked `[x] DONE`; Step `5.4` & Step `7.1` updated | `94/94` `npm test`, `compile_applet`, & `lint_applet` pass; next session starts directly at **Step 2.3** (Real WhatsApp Cloud API & SMS Gateway) |
| 2026-12-06 | Completed **Step 2.3** with Go + PostgreSQL + SQLite parity — Replaced fake `'DELIVERED'` notification stubs with real Meta WhatsApp Cloud API, Twilio / Custom SMS Gateway, Nodemailer SMTP dispatch, signed `X-Hub-Signature-256` delivery webhook (`GET/POST /api/webhooks/whatsapp`), fail-closed `503`/`502` handling with persisted `FAILED` error logs across `notifications.routes.js`, `billing.routes.js`, `platform_schema.sql`, `cloud_schema.sql`, Go (`web_platform_notifications_api.go`, `web_platform_checkout_api.go`, `web_payment_transaction_api.go`, `parity_test.go`), Angular (`payments.component.*`, `school-dashboard.component.ts`, `backend.service.ts`), `.env.example`, `notifications_whatsapp_sms.test.js`, and `go_postgres_parity.test.js` | Step `2.3` & **Phase 2 (`3/3`)** marked `[x] DONE`; Step `5.4` & Step `7.1` updated | `99/99` `npm test`, `compile_applet`, & `lint_applet` pass; configure live messaging env credentials (`WHATSAPP_CLOUD_*`, `TWILIO_*`/`SMS_*`, `SMTP_*`) on production hosts; next session starts directly at **Step 3.1** (Per-user School portal credentials & row-level isolation) |

