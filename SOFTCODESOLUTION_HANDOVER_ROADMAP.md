# SoftCodeSolution — School-First Go + Angular 21 Production & Migration Roadmap

> **Purpose of This Document:**  
> This is the **single source of truth** and **AI Studio Instant Handover Guide** for **SoftCodeSolution (Go Backend + Angular 21 Frontend, School-First ERP + 34 Preserved Business Verticals)**.  
> Whenever you import this repository into a new AI Studio session, read **Sections 1–3** and **Track G** first to immediately understand what is already done, which step is `[~] IN_PROGRESS` or `[ ] PENDING`, and what remains.  
> **Target Stack:** **Go (`backend/desktop_wails/*.go`, `backend/`) + Angular 21 (`frontend/`) + PostgreSQL / SQLite**. Node.js (`server.js` / `*.routes.js`) is **legacy / being retired** — **DO NOT** build any new backend features in Node.js.

---

## 1. AI Studio Instant Handover (Read First on Every New Session)

### Current Verified Snapshot (Last Verified: `2026-12-11`)

| Area | Status | Verified Details |
|---|---|---|
| **GitHub CI/CD (`.github/workflows/ci-cd.yml`)** | **5 / 5 Active** | `Go Backend Build & Unit Tests` (`go-backend-verify`), `Angular 21 Unit Tests & Production Build`, `Backend Lint & Tests`, `Concurrency Load Gate`, and `Deploy to Cloud Run`. |
| **School Business ERP (Track A `S1–S4`)** | **100% Complete in Go** | Full Angular 21 UI (`frontend/`) + complete Go API & WebSocket signaling (`backend/desktop_wails/web_school_*.go`, 12 files covering all `261` school endpoints + `backend/school_business/*.go`). |
| **SoftCodeSolution Platform & Auth (`Node -> Go`)** | **`[x] G1–G6 DONE` (100% Backend Parity in Go)** | **G1–G6 Complete in Go:** Auth, Register, Intruder Vault, VIP Zero-Knowledge Vault, WebAuthn Passkeys, Platform Core, Catalog/Teams, Ed25519 Licenses, i18n Engine, Support/SMTP Desk, SuperAdmin, RBAC, Billing, Checkout, Webhooks, Releases, Sync, PK Gateways, **all 32 Business Verticals (`web_verticals_api.go` — 98 endpoints)**, & **Go-First Cloud Run `/Dockerfile`** (`web_platform_parity_test.go` covers G1–G6). |
| **Storefront Live Demo, Plan Checkout & Activation Gate (`Track H`)** | **`[x] H1–H8 DONE` (Go + Node + Angular 21 Parity)** | **1-Hour Ephemeral Demo Sandbox (`/demo/:suite`)**, unified Storefront Eye Preview Modal (plan comparison + plan-synced 6 role portal launcher cards with zero duplicate demo modal/button), canonical 28 short School module names synced 1:1 across sidebar/hero/pills/portals/Store/Demo, sticky top bar (`Starter \| Pro Campus \| Enterprise` live matrix switcher, 6 role portals, unique isolated per-visitor Demo ID + 1-hour auto-expiry to 0 active sessions, separate demo school `Al-Huda International Academy` with zero production DB overlap, automatic real-portal UI/Store parity, zero persistence + 403/410/429 guards), plan-preserved Auth➔Checkout flow, & unpaid tenant 402 Activation Gate (`web_demo_sandbox_api.go`, `web_platform_parity_test.go`, `demo_sandbox.js`, `store.component.ts`, `live-demo.component.ts`). |
| **Other 34 Business Verticals** | **Preserved & Ported to Go (`web_verticals_api.go`)** | All 32 vertical HTTP routers + schemas/catalog intact under `backend/` & `frontend/`, backed by `encrypted_domain_records`, `local_pos_orders`, & `local_pharmacy_sales` in Go. Kept `coming_soon` / `hidden` until SuperAdmin activates them. |
| **Firebase / Firestore Integration** | **Configured** | `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, and `security_spec.md` are present (server-side authority; direct client reads/writes denied except `/test/connection`). |
| **Hosting Launch (`Track B`)** | **`[!] HOSTING_DAY` (0 / 5)** | Ready for Cloud Run Go-First rollout (`/Dockerfile` builds Angular SPA + `softcode-server` binary with zero Node.js runtime). Only live Domain, Hosting, Managed PostgreSQL, Production Secrets, and optional LiveKit remain (see Section 5). |

### Where Potential Issues / Environment Caveats Are (Do Not Misdiagnose!)

1. **AI Studio Sandbox Preview Runtime (`NO_GO` in Sandbox Container):**
   - **Important:** AI Studio's web sandbox container has **Node.js 22** installed and **does NOT have the `go` compiler installed** (`NO_GO`).
   - Because of this sandbox constraint, `package.json` (`"dev": "node server.js"`) and `server.js` are kept **strictly as an AI Studio preview shim** so sandbox preview boots on port 3000. In **production (`/Dockerfile` + Cloud Run)**, the container builds Angular 21 and runs **pure Go (`softcode-server`, `SOFTCODE_WEB_ONLY=1`) with ZERO Node.js runtime**.
   - **Rule:** Never add new backend features to Node.js. Write all backend features/migrations in **Go (`backend/desktop_wails/*.go`)** and validate Go compilation via GitHub Actions job `go-backend-verify` (`.github/workflows/ci-cd.yml`) or a machine with Go installed.
2. **`bun.lock` Causes `bun install failed: exit status 1` in AI Studio:**
   - **Root Cause:** Frontend/CI uses **npm** (`package.json` + `npm ci --legacy-peer-deps`). Do **not** commit `bun.lock`.
3. **Production Cloud Stack (Go + Angular 21 + PostgreSQL):**
   - **Production Target:** Go server (`backend/desktop_wails/`) serving compiled Angular 21 (`frontend/dist/softcode-ui/browser`) + Managed **PostgreSQL** (`DATABASE_URL` — Cloud SQL / Neon / Supabase) with **`backend/auth/database/cloud_schema.sql`** and **`backend/school_business/school_postgres_schema.sql`** applied, plus optional offline SQLite.
4. **Go Backend Build Tags & Dependencies:**
   - Building/testing Go locally requires Go + CGo + GTK/WebKit headers (`libgtk-3-dev libwebkit2gtk-4.1-dev build-essential pkg-config`) and `.git` metadata (used by `backend/backup/office_mirror.go`), or `SOFTCODE_WEB_ONLY=1` for web-only Go preview/Cloud Run.
   - CI check command: `go test -tags webkit2_41 ./backend/desktop_wails ./backend/backup/... ./backend/guardian/... ./backend/code_source_recovery/...`
5. **Related Documentation Files:**
   - **`SECURITY_AND_DEVELOPMENT_GUIDE.md`** — Full security layers, Go-First + PostgreSQL/SQLite development rules, AI Studio Free-ID Relay workflow (`dev` -> `main`), and Domain/Hosting Buying Checklist.
   - **`security_spec.md`** — Firestore security rules specification (`firestore.rules`) & "Dirty Dozen" access-denial checks.

---

## 2. Mandatory Handover & Update Protocol (MUST FOLLOW ON EVERY SESSION)

1. **Before Starting Work:** Read **Section 1**, **Section 2**, and **Section 3 (Track G)** first. Pick the top-most `[~] IN_PROGRESS` or `[ ] PENDING` step (or the user's explicit request).
2. **GO-FIRST RULE (No New Node.js Code):**
   - **Backend = Go (`backend/desktop_wails/*.go`, `backend/<domain>/*.go`) + PostgreSQL/SQLite.**
   - **Frontend = Angular 21 (`frontend/src/app/`).**
   - Do **NOT** write new backend logic in Node.js (`server.js` or `*.routes.js`). Keep Node.js untouched/minimal only for AI Studio preview compatibility until **Step G6** removes Node.js completely.
3. **ZERO-DELETION Rule for Business Verticals:** **Never delete** any existing business vertical, Go model/schema, or frontend folder for the other 34 businesses. Keep **School Business** fully active and other verticals toggled `coming_soon` / `hidden` via catalog flags until activated.
4. **Canonical Short Module Naming & Zero-Duplicate Rule (School ERP):**
   - Every School module has **one short, functional canonical name** defined in `SCHOOL_CANONICAL_CATALOG_MODULES` (`/frontend/src/app/businesses/school_business/utils/school-module-sync.util.ts`) and seeded identically in `web_modules_api.go` & `modules_enterprise_221.sql`.
   - Sidebars (`school-sidebar.util.ts`), hero quick-actions/bars under the top dashboard card, all 6 role portals (`owner`, `principal`, `accountant`, `teacher`, `student`, `parent`), Store cards/comparison tables (`store.component.ts`), and Demo (`live-demo.component.ts`) **MUST** use the exact same canonical name via `SCHOOL_DIRECT_TAB_CATALOG_ID` / `resolveSchoolTabLabel` — never create two different names for the same feature or duplicate tabs across portals.
5. **Real Portal ➔ Store Auto-Sync Rule:**
   - Whenever any real School ERP module or feature is built or improved in real portals (`SchoolDashboardComponent`, 6 role portals, or `backend/desktop_wails/web_school_*.go`), you **MUST** update the School Module Store catalog & Storefront (`SCHOOL_CANONICAL_CATALOG_MODULES`, `SCHOOL_DEFAULT_PLAN_TIERS` / `SCHOOL_BASE_COMPARISON_GROUPS`, `school-sidebar.util.ts`, `modules_enterprise_221.sql`, `web_modules_api.go`, and `store.component.ts`) in the **SAME turn** so Store plans, feature counts, and comparisons always match real production features.
6. **Real Portal ➔ Isolated Demo Auto-Parity Rule (Zero Duplicate Demo UI):**
   - `/demo/:suite` (`LiveDemoComponent`) **MUST** reuse the real shared `<app-school-dashboard>` + 6 role portals + `school-sidebar.util.ts` + Store live matrix (`/api/public/business-plan-matrix?business_type=school_college`) rather than maintaining a separate copy of portal UI. Any bugfix or feature built in real portals automatically applies to Demo.
   - **Strict School Identity Isolation:** Demo **MUST** remain a separate, non-production school entity (`Al-Huda International Academy`, ephemeral per-visitor `demoId`/`sid`, in-memory state only via `web_demo_sandbox_api.go` / `demo_sandbox.js`, zero real-tenant DB reads/writes). Whenever a new `/api/school/*` read endpoint is added to real portals, register its in-memory handler in `web_demo_sandbox_api.go` (and preview shim `demo_sandbox.js`) in the same turn so Demo never breaks while staying 100% isolated.
7. **Update This File Together With Every Step (CRITICAL FOR FREE-ID RELAY):**
   - Whenever you start a step, mark it `[~] IN_PROGRESS` in **Track G** below.
   - Whenever you finish a step, **update this `.md` file in the SAME turn** (`[x] DONE` with exact Go files/routes added and what remains next), so if AI Studio hits its limit and the user pushes to GitHub and imports into another AI Studio account, the next AI continues smoothly from the exact next step.
8. **Communication Preference:** Explain clearly in **Roman Urdu** what was built/checked, which step is `[x] DONE`, and which step is next.

---

## 3. Track G — Node.js ➔ Go Complete Backend Migration Roadmap

> **Goal:** Replace every remaining Node.js (`server.js` + `backend/*/*.routes.js`) capability with pure **Go** in `backend/desktop_wails/` + `backend/`, keeping **Angular 21** intact, and finally retire Node.js (`G6`).

- [x] **G1 — Platform Core, Microservices Catalog, Teams & Public Matrix Parity in Go** *(Done)*
  - **Implemented & Wired:** `backend/desktop_wails/web_platform_core_api.go` + wired in `web_register_api.go` (`registerPlatformCoreHTTPRoutesGo(mux)`) + `web_business_types_api.go`.
  - **Routes Covered:** `GET /api/health`, `/api/platform/health`, `GET /api/modules`, `/api/platform/modules`, `GET /api/database/status`, `/api/platform/database/status`, `GET /api/business-types`, `/api/public/business-types`, `GET /api/public/business-plan-matrix`, `GET /api/services/catalog`, `POST /api/services/toggle`, `GET /api/team/members`, `POST /api/team/invite`, `DELETE /api/team/members/{id}` (SQLite + Postgres portable + SuperAdmin Vault PII encryption).
- [x] **G2 — Enterprise Licenses (PQ/Ed25519 Signed) & Multi-Language i18n Engine in Go** *(Done)*
  - **Implemented & Wired:** `backend/desktop_wails/web_licenses_api.go`, `backend/desktop_wails/web_i18n_api.go`, Ed25519 + HMAC-SHA3-512 helpers in `web_vault_helper.go`, wired in `web_register_api.go`.
  - **Routes Covered:** `GET /api/license/public-key`, `GET /api/license/list`, `/api/licenses`, `POST /api/license/generate`, `POST /api/license/verify`, `POST /api/license/revoke`; `POST /api/i18n/translate`, `GET /api/i18n/packs/summary`, `GET /api/i18n/pack/{lang}`, `POST /api/i18n/pack/import` (SQLite/Postgres cache + `i18n-core-packs.json` + MinT/Clients5/GTX/MyMemory upstream translation).
- [x] **G3 — School Business ERP (`backend/school_business/`) Full Go Parity Audit** *(Verified Complete)*
  - **Verified:** All 15 School Node route modules (`261` endpoints) + WebSocket live signaling already have Go parity across the 12 `backend/desktop_wails/web_school_*.go` files (`web_school_api.go`, `web_school_core_api.go`, `web_school_academics_api.go`, `web_school_finance_ops_api.go`, `web_school_fee_checkout_api.go`, `web_school_staff_biometric_api.go`, `web_school_compliance_qr_api.go`, `web_school_live_api.go` including `/recordings/upload` & `/recordings/cleanup`, `web_school_live_ws.go`, `web_school_normalized_workspace_api.go`, `web_school_portal_users_api.go`, `web_school_rollover_reminders_api.go`) + `web_hybrid_sync_api.go`.
- [x] **G4 — Support Helpdesk, Live Chat Bot, Campaigns & SMTP Engine in Go** *(Done)*
  - **Implemented & Wired:** `backend/desktop_wails/web_support_api.go` (all 16 routes wired in `web_register_api.go` via `registerSupportHTTPRoutesGo(mux)`).
  - **Routes Covered:** `POST/GET /api/support/tickets`, `GET /api/support/tickets/track`, `POST /api/support/tickets/public-reply`, `GET /api/support/tickets/{id}`, `POST /api/support/tickets/{id}/reply`, `PUT /api/support/tickets/{id}/status`, `POST /api/support/chat`, `GET /api/support/client-tickets`, `GET/PUT /api/support/bot-config`, `GET /api/support/campaigns`, `POST /api/support/campaigns/send`, `GET/PUT /api/support/smtp-settings`, `POST /api/support/smtp-test` (`net/smtp` CRLF-safe mailer, vault-encrypted SMTP credentials, SQLite/Postgres portable, `persistNotificationLogGo` outbox logging).
- [x] **G5 — Auth Security Lockout, Intruder Snapshots, VIP Vault & WebAuthn Passkeys in Go** *(Done)*
  - **Implemented & Wired:** `backend/desktop_wails/web_auth_security_api.go` (all 19 endpoints wired in `web_register_api.go` via `registerAuthSecurityHTTPRoutesGo(mux)`) + Blind Index / VIP Argon2id+scrypt Zero-Knowledge / PQ Public Keys / Crypto-Shred helpers in `web_vault_helper.go` + Go `httptest` parity suite (`backend/desktop_wails/web_platform_parity_test.go` covering G1, G2, G4, and G5).
  - **Routes Covered:** `GET /api/auth/challenge`, `POST /api/auth/record-intruder-snapshot`, `GET /api/auth/security/intruders`, `POST /api/auth/security/unlock`, `POST /api/auth/security/lock`, `POST /api/auth/security/reset-password`, `GET /api/auth/vault/status`, `GET /api/auth/vault/public-keys`, `POST /api/auth/vault/vip-enable`, `POST /api/auth/vault/vip-unlock`, `POST /api/auth/vault/vip-lock`, `POST /api/auth/vault/crypto-shred`, `POST /api/auth/passkey/register-options`, `GET /api/auth/passkey/list`, `POST /api/auth/passkey/enroll`, `POST /api/auth/passkey/remove`, `DELETE /api/auth/passkey/{id}`, `POST /api/auth/passkey/login-options`, `POST /api/auth/passkey/login-verify` (Pure Go RFC 8949 CBOR + COSE_Key SPKI + ECDSA/RSA/Ed25519 WebAuthn assertion verification).
- [x] **G6 — Other 32 Verticals Go Routers + Go-First Deployment Packaging (`server.js` & `*.routes.js` Retirement Prep)** *(Done)*
  - **Implemented & Wired:** `backend/desktop_wails/web_verticals_api.go` wired via `registerBusinessVerticalsHTTPRoutesGo(mux)` in `web_register_api.go`, plus Go `httptest` test `TestBusinessVerticals32G6Parity` in `web_platform_parity_test.go`, multi-stage Go-First `/Dockerfile` + `.dockerignore`, Cloud Run env updates in `infra/cloudrun-service.yaml`, and CI `go-backend-verify` gate before `deploy-production` in `.github/workflows/ci-cd.yml`.
  - **Routes Covered (All 32 Verticals / 35 Node Router Mounts + Aliases):** `/api/accounting/`, `/api/auto/`, `/api/bakery/`, `/api/salon/`, `/api/car-rental/`, `/api/catering/`, `/api/cleaning/`, `/api/coaching/`, `/api/construction/`, `/api/dental/`, `/api/diagnostic-lab/`, `/api/marketing/`, `/api/ecommerce/`, `/api/fulfillment/`, `/api/events/`, `/api/gym/`, `/api/clinic/`, `/api/hospital/`, `/api/hotel/`, `/api/law-firm/` & `/api/legal/`, `/api/logistics/` & `/api/cargo/`, `/api/manufacturing/`, `/api/ngo/`, `/api/pharmacy/`, `/api/media-studio/`, `/api/properties` + `/api/realty/` + `/api/real-estate/`, `/api/restaurant/`, `/api/retail/`, `/api/solar/`, `/api/supermarket/`, `/api/travel/`, `/api/veterinary/`, `/api/vocational/`, `/api/wholesale/` — all enforcing `resolveAuthenticatedTenantScopeGo`, PQ-Hybrid `encrypted_domain_records`, VIP Zero-Knowledge masking (`vaultProtection`), plus SQLite/Postgres `local_pos_orders` and `local_pharmacy_sales` encrypted persistence.
  - **Production vs AI Studio Preview (`NO_GO`):** `/Dockerfile` compiles Angular 21 (`dist/softcode-ui/browser`) + pure Go binary (`/app/softcode-server` with `SOFTCODE_WEB_ONLY=1`, zero Node.js runtime). Inside AI Studio's Node-only sandbox container, `server.js` & `package.json` remain strictly as the sandbox preview runner.

---

## 3B. Track H — Storefront Live Demo Sandbox, Plan-Preserved Auth➔Checkout & Activation Gate

> **Goal:** Give prospective clients a real 1-hour ephemeral sandbox directly inside `SchoolDashboardComponent` with Starter | Pro Campus | Enterprise plan switching and all 6 role portals, preserve exact `{ title, businessType, planId, billingCycle }` through Register/Login ➔ Checkout, and lock unpaid production tenants on `/dashboard` behind an Activation Gate across **both Go (`backend/desktop_wails/`) and Node preview (`server.js`)**.

- [x] **H1 — 1-Hour Ephemeral Demo Sandbox Backend (Go + Node Parity)** *(Done)*
  - **Node Preview (`backend/softcodesolution_platform/demo_sandbox.js` + `server.js`):** Signed 3600s HMAC `scs_demo_v1` token, per-IP rate-limit/cooldown (`429 DEMO_RATE_LIMITED`), **strict School-only API allowlist** (`/api/public/demo/*`, read-only catalog `/api/health` + `/api/public/business-plan-matrix|business-types|plans`, and `/api/school/*` with read-only payment gateways/transactions) returning exact production School ERP JSON schemas strictly in memory (zero SQLite/Postgres/Firestore persistence), `410 DEMO_SESSION_EXPIRED` on timeout, and hard `403 DEMO_ACTION_BLOCKED` on all non-school routes (clinic, properties, superadmin, etc.), real checkout/gateway mutations, SMS/WhatsApp/email dispatch, and uploads.
  - **Go Target (`backend/desktop_wails/web_demo_sandbox_api.go` + `web_register_api.go` + `web_common.go` + `web_platform_parity_test.go`):** `POST /api/public/demo/start`, `GET/PATCH /api/public/demo/session`, `POST /api/public/demo/end`, `GET /api/public/demo/status`, HMAC token verification, per-IP rate limit/cooldown, full in-memory `/api/school/*` parity responder (`workspace`, `print-branding`, `table-schemas`, `qr-scanner/access`, `academic-docs`, `attendance/policy`, `finance/monitoring`, canonical 3-branch/12-wing/student/teacher/staff/principal seeds), strict non-school 403 guards, & `TestDemoSandboxAndActivationGateParity` test.
- [x] **H2 — Unpaid Tenant Login, Activation Metadata & Production ERP Lock (Go + Node Parity)** *(Done)*
  - **Go & Node Parity (`web_auth_api.go`, `web_auth_security_api.go`, `web_platform_checkout_api.go`, `web_common.go`, `web_superadmin_api.go`, `session_auth.js`, `auth.routes.js`, `billing.routes.js`, `superadmin.routes.js`):** Allow `PENDING` accounts to authenticate, compute `accountStatus`, `hasActiveSubscription`, `requiresActivation`, `pendingPaymentApproval`, `pendingInvoice`, `planId`, `billingCycle` on `/api/auth/login`, `/api/auth/passkey/login-verify`, & `/api/auth/me`, honor `planId` in checkout & settlement (`business_plan_matrix` + `business_plan_modules`), and return `402 SUBSCRIPTION_ACTIVATION_REQUIRED` when unpaid non-SuperAdmin tenants hit School/Vertical ERP endpoints outside demo mode.
- [x] **H3 — Unified Eye Preview Portal Launcher & Angular 21 Live Demo Route (`/demo/:suite`)** *(Done)*
  - **Angular (`store.component.ts`, `store.component.html`, `live-demo.component.ts`, `school-dashboard.component.ts`, `demo-sandbox.util.ts`, `backend.service.ts`, `school-live-room.service.ts`, `school-table-schema.service.ts`, `app.routes.ts`):** Unified Storefront Eye Preview Modal (`openModal`) combining Billing cycle switcher, 4 Plan cards, plan-synced **6 Live Role Portal cards** (`getSchoolPortalPreviewForPlan` displaying exact active module count & tags per chosen tier without any duplicate store demo button or separate demo popup), and 28-Module Comparison table; clicking any portal launches `/demo/:suite?role=...&plan=...&billingCycle=...` with **100% exact real School ERP header parity** (`SoftCode / School Hub`, live calendar date/time, client `Raise Ticket` desk drawer, and corner profile avatar dropdown with account settings, active workspace, and store return; zero demo pills/switches/clutter in header), zero `localStorage`/Firestore persistence in demo mode, and automatic `X-SCS-Demo-Token` attachment.
- [x] **H4 — Exact Plan + BillingCycle Preservation & Dashboard Activation Gate** *(Done)*
  - **Angular (`store.component.ts`, `register.component.ts`, `login.component.ts`, `dashboard.component.ts`, `dashboard.component.html`):** Persist `{ title, businessType, planId, billingCycle }` across `scs_pending_checkout` + queryParams from Store/Eye modal/Demo into `/register` & `/login` ➔ `/#store` pre-selected Checkout; verify `/api/auth/me` inside `DashboardComponent` to render live activation tier cards, hide ERP hubs behind activation gate until active/approved, and auto-unlock upon refresh/payment.
  - **Verified By:** `tests/integration/demo_sandbox_activation_gate.test.js` (Node parity), Angular unit tests + production build, & Go CI test `TestDemoSandboxAndActivationGateParity` (`backend/desktop_wails/web_platform_parity_test.go`; note sandbox has `NO_GO`).
- [x] **H5 — Strict Plan-Scoped 6-Portal Sidebar, Navigation Routing & Component Module Parity** *(Done)*
  - **Angular (`store.component.ts`, `school-module-sync.util.ts`, `school-sidebar.util.ts`, `live-demo.component.ts`, `school-dashboard.component.ts`, all 6 portal HTML/TS templates):** Mapped every single tab across all 6 portals (`owner`, `principal`, `accountant`, `teacher`, `student`, `parent`) to canonical `business_plan_modules` IDs (`SCHOOL_TAB_TO_CATALOG_IDS` + `resolveRoleFeatureKey`), synced Eye-modal role preview cards and Owner/Principal/Teacher/Student/Parent/Accountant sidebars & internal portal tabs/KPI cards/charts/quick actions strictly to the selected plan (`Starter` [9] | `Pro Campus` [19] | `Enterprise` [28]) with zero leakage of excluded modules, fixed sidebar navigation clicks & routing (`accountant-live_classes`, `principal-all_certificates`, Teacher Starter `attendance`, demo-mode `qr_scanner`/`biometric`), added responsive `<select>` 6-portal switcher for smaller screens, and suppressed duplicate inner desktop sidebar in demo mode.
- [x] **H6 — Per-Visitor Isolated 1-Hour Ephemeral Demo IDs & Zero-Mix Multi-User Sandbox** *(Done)*
  - **Go + Node Parity (`backend/desktop_wails/web_demo_sandbox_api.go`, `backend/softcodesolution_platform/demo_sandbox.js`, `live-demo.component.ts`):** Removed cross-visitor IP session reuse in Go & non-`forceNew` cooldown blocks in Node so concurrent visitors even on the same WiFi/IP always receive distinct unique Demo IDs (`sid` / `demoId`) with strict 3600s TTL and zero data mixing; enriched in-memory collections (`salaries`, `leaves`, `events`, `libraryBooks`, `transportRoutes`, `hostelRooms`, etc.) with **zero** SQLite/Postgres/Firestore/`localStorage` persistence; added background auto-pruning + `GET /api/public/demo/status` naturally dropping active demos to **0** when idle or after 1-hour expiry.
- [x] **H7 — Verification & Roadmap Sync Across 6 Portals, Plan Switcher & Concurrent Sessions** *(Done)*
  - **Tests & Build (`tests/integration/demo_sandbox_activation_gate.test.js`, `backend/desktop_wails/web_platform_parity_test.go`, Angular 21 `npm run build` + `npm run test:frontend`):** Verified concurrent multi-visitor Demo ID isolation on shared IPs, 1-hour TTL auto-expiry back to 0 active sessions, strict School-only Demo API allowlist (`403 DEMO_ACTION_BLOCKED` on non-school routes) + exact real School ERP schemas & portal policy parity (removed `_demoMode` QR/biometric permission overrides in `SchoolDashboardComponent` + routed remaining table schema endpoints through `schoolFetch`), strict Starter/Pro/Enterprise sidebar & portal visibility parity across all 6 portals, and clickable routing.
- [x] **H8 — Canonical Short Module Naming, Real➔Store Auto-Sync & Isolated Demo Auto-Parity Governance** *(Done)*
  - **Single Canonical Names Across All Surfaces (`school-module-sync.util.ts`, `school-sidebar.util.ts`, `school-dashboard.component.ts`, all 6 role portal HTML templates, `web_modules_api.go`, `modules_enterprise_221.sql`, `catalog.routes.js`):** Shortened verbose School module and sidebar names to clean functional names (`Campus Core`, `Students`, `Admissions`, `Faculty & Staff`, `Classes & Wings`, `Attendance`, `Fees & Ledger`, `Invoices & Expenses`, `Reports`, `Biometric & Face AI`, `QR Scanner`, `Live Classes`, `Timetable`, `Lesson Plans`, `Homework`, `Exams & Grades`, `Certificates`, `Role Portals`, `Library`, `Payment Gateways`, `Print Studio`, `Staff Payroll`, `Transport`, `Hostel`, `Visitors & Assets`, `Feed & Events`, `Alumni`, `Audit & Compliance`) and synchronized hero quick-actions, top pill bars, sidebars, table headers, Store catalog/matrix/comparison, and Demo views with zero duplicate labels.
  - **Permanent Sync Rules Codified in Section 2 (Rules 4–6):** Enforced that every real School development/improvement updates Store modules in the same turn and automatically applies to the shared `<app-school-dashboard>` Live Demo while keeping Demo isolated (`Al-Huda International Academy`, per-visitor `demoId`, zero real-tenant DB writes) and leaving other verticals untouched.

---

## 4. Verification Commands Quick Reference

```bash
# Go backend build + parity/backup/recovery tests (Go + GTK3/WebKit2GTK + .git — runs in CI job go-backend-verify)
go build -tags webkit2_41 ./backend/desktop_wails ./backend/backup/... ./backend/guardian/... ./backend/code_source_recovery/... ./backend/softcodesolution_platform/... ./backend/school_business/...
go test -tags webkit2_41 ./backend/desktop_wails ./backend/backup/... ./backend/guardian/... ./backend/code_source_recovery/...

# Angular frontend unit tests + production build
npm run test:frontend
npm run build

# Legacy Node preview smoke checks (only while server.js preview shim exists before Step G6)
npm run lint
ARGON2_MEMORY_KB=16384 npm test
npm run verify:backup
```

---

## 5. Track B: Domain & Hosting Launch Day (`[!] HOSTING_DAY` — Do Only When Going Live)

> Nothing below blocks code development; complete these steps when buying your live domain & hosting server.  
> **Buying Checklist (Namecheap `.com` + Google Cloud Run + Managed PostgreSQL):** See **`SECURITY_AND_DEVELOPMENT_GUIDE.md` — Section 8**.

- [ ] **H1 — Domain, SSL & Server Hosting**
  - Provision Google Cloud Run (add GitHub Secrets `GCP_PROJECT_ID` & `GCP_SA_KEY` for `.github/workflows/ci-cd.yml`) or VPS, connect custom `.com` domain + HTTPS/SSL, enable health probes (`/healthz`, `/readyz`).
- [ ] **H2 — Managed PostgreSQL (Cloud SQL / Neon / Supabase) & Cloud Storage Bucket**
  - Provision PostgreSQL instance, apply **`backend/auth/database/cloud_schema.sql`** & **`backend/school_business/school_postgres_schema.sql`** (with RLS), create GCS/S3 bucket for recordings & fee receipts, set `DATABASE_URL` + `MEDIA_STORAGE_PROVIDER` in `.env` / Secret Manager.
- [ ] **H3 — Production `.env` Secrets & Live API Keys** *(see `.env.example`)*
  - Strict security: `NODE_ENV=production`, `SCS_FORCE_HTTPS=true`, `SCS_REQUIRE_STRICT_SECRETS=true`, `SCS_REQUIRE_BOT_DEFENSE=true`, strong 64-hex `SCS_VAULT_MASTER_KEY`, `SCS_BLIND_INDEX_KEY`, `SCS_SESSION_SECRET`, `SCS_QR_SIGNING_SECRET`, `SCS_BOT_SECRET`, `SCS_METRICS_TOKEN`.
  - Payments: `JAZZCASH_*`, `EASYPAISA_*`, `STRIPE_*`, `PAYPAL_*` (+ webhook secrets).
  - Messaging: `WHATSAPP_CLOUD_*`, `TWILIO_*` or `SMS_*`, `SMTP_*`.
- [ ] **H4 — LiveKit SFU & TURN Server *(Only for Multi-Student Live Video Classes)***
  - Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVE_TURN_URL` / `LIVE_TURN_URLS` and verify multi-student audio/video behind mobile/school NATs.
- [ ] **H5 — Firebase Rules & Production Verification**
  - Run `firebase deploy --only firestore:rules` (if Firestore is enabled in prod), run `npm run verify:postgres`, and verify live `/healthz` + `/readyz`.
