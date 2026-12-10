# SoftCodeSolution — School-First Production Launch & Handover Roadmap

> **Purpose of This Document:**  
> This is the **single source of truth** and **AI Studio Instant Handover Guide** for **SoftCodeSolution (School-First ERP + 34 Preserved Business Verticals)**.  
> Whenever you import this repository into a new AI Studio session, read **Sections 1–3** first to immediately understand what is already done, how the workspace runs, where any environment caveats are, and what remains.  
> *(All pre-hosting code work — Foundation `21/21`, Track A `S1–S4`, and GitHub CI/CD + Go Parity stabilization — is 100% complete.)*

---

## 1. AI Studio Instant Handover (Read First on Every New Session)

### Current Verified Snapshot (Last Verified: `2026-12-10`, Commit `ffe410f` on `main`)

| Area | Status | Verified Details |
|---|---|---|
| **GitHub CI/CD (`.github/workflows/ci-cd.yml`)** | **5 / 5 Passing** | `Backend Lint, Unit/Integration Tests & Backup Integrity` (151 Node tests + backup verify), `Angular 21 Unit Tests & Production Build`, `Go Backend Build & Unit Tests`, `Concurrency & SQLite WAL Load Gate`, and `Deploy to Cloud Run` (cleanly gated on GCP secrets). |
| **School Business ERP (Track A `S1–S4`)** | **100% Complete** | Full Angular 21 UI (`frontend/`), Express/SQLite API (`server.js` + `backend/school_business/`), and Go parity (`backend/desktop_wails/web_school_*.go` + `backend/backup/`). |
| **Other 34 Business Verticals** | **Preserved (ZERO-DELETION)** | Catalog/folders/schemas intact under `backend/` & `frontend/`, kept `coming_soon` / `hidden` until SuperAdmin activates or expands them one by one. |
| **Firebase / Firestore Integration** | **Configured** | `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, and `security_spec.md` are present (server-side Admin authority; direct client reads/writes denied except `/test/connection`). |
| **Remaining Work (`Track B`)** | **`[!] HOSTING_DAY` (0 / 5)** | Only live Domain, Hosting, Managed PostgreSQL, Production Secrets, and optional LiveKit/Firebase/Go deployment remain (see Section 4). |

### Where Potential Issues / Environment Caveats Are (Do Not Misdiagnose!)

1. **`bun.lock` Causes `bun install failed: exit status 1` in AI Studio:**
   - **Root Cause:** This project uses **Node.js 22 + `npm`** (`package.json` + `.github/workflows/ci-cd.yml` use `npm ci --legacy-peer-deps`). It does **not** use Bun.
   - **Action if Import Fails:** Delete `/bun.lock` if it re-appears in the repo (and remove it from GitHub `main` with `git rm bun.lock`), then run `npm install --legacy-peer-deps`.
2. **AI Studio Preview vs. Production Cloud Stack:**
   - **AI Studio Preview:** Runs `node server.js` on port `3000` with local `node:sqlite` (`SOFTCODE_SQLITE_DB`) + Angular SSR/dist (`dist/softcode-ui/browser`).
   - **Production SaaS:** Requires external **Managed PostgreSQL** (`DATABASE_URL` — Cloud SQL / Neon / Supabase) with **`backend/auth/database/cloud_schema.sql`** and **`backend/school_business/school_postgres_schema.sql`** applied, because Cloud Run containers are stateless.
3. **Go Backend (`backend/desktop_wails/`, `backend/backup/`) in Sandboxed Containers:**
   - Building/testing Go locally requires Go + CGo + GTK/WebKit headers (`libgtk-3-dev libwebkit2gtk-4.1-dev build-essential pkg-config`) and `.git` metadata (used by `backend/backup/office_mirror.go`).
   - If the AI Studio container lacks Go/GTK or `.git`, rely on GitHub Actions job `go-backend-verify` (already passing on `main`) or install Go toolchain + `.git` before running `go test -tags webkit2_41 ./backend/desktop_wails ./backend/backup/... ./backend/guardian/... ./backend/code_source_recovery/...`.
4. **Argon2 RAM Limit in Low-Memory Containers:**
   - Default VIP Argon2 memory is `262144` KB (`256 MB`). In constrained sandboxes/CI, run tests with `ARGON2_MEMORY_KB=16384 npm test` (as configured in `.github/workflows/ci-cd.yml`).
5. **Cloud Run Auto-Deploy (`deploy-production` in `.github/workflows/ci-cd.yml`):**
   - Currently **skips cleanly** until GitHub Repository Secrets `GCP_PROJECT_ID` and `GCP_SA_KEY` (and optional variable `GCP_REGION`, default `asia-southeast1`) are added.
6. **Related Documentation Files:**
   - **`SECURITY_AND_DEVELOPMENT_GUIDE.md`** — Full security layers, Go/PostgreSQL/SQLite development rules, AI Studio Free-ID Relay workflow (`dev` -> `main`), and Domain/Hosting Buying Checklist (Section 8).
   - **`security_spec.md`** — Firestore security rules specification (`firestore.rules`) & "Dirty Dozen" access-denial checks.

---

## 2. Handover & Update Protocol (MUST FOLLOW ON EVERY SESSION)

1. **Before Starting Work:** Read Section 1 (**Current Verified Snapshot** & **Known Caveats**) and pick the top-most `[~] IN_PROGRESS` or `[ ]` step, or the user's explicit next feature request.
2. **ZERO-DELETION Rule (Mandatory):** **Never delete** any existing business vertical, backend router, SQL table, or frontend folder for the other 34 businesses. Only hide, toggle, or mark them *Coming Soon / Inactive* via catalog flags so SuperAdmin can enable any vertical later in 1 click. Keep **School Business** fully active.
3. **Mandatory Go + PostgreSQL + SQLite Parity:** The preview container runs **Angular 21 + Node (`server.js`) + `node:sqlite`**, while the production SaaS target is **Angular 21 + Go (`backend/desktop_wails/*.go`, `backend/auth_security/auth.go`) + PostgreSQL (`backend/auth/database/cloud_schema.sql`, `backend/school_business/school_postgres_schema.sql`) + optional offline SQLite**. On **every** backend/database step, update **both** Node/SQLite **and** Go/PostgreSQL schemas/handlers together (plus ESM integration & Go parity tests).
4. **Update This File Together With Code Changes:**
   - Change `[ ]` ➔ `[~] IN_PROGRESS` when starting a step.
   - Mark `[x] DONE` **only after** `npm run lint`, `ARGON2_MEMORY_KB=16384 npm test`, `npm run verify:backup`, `npm run test:frontend`, `npm run build`, and (when Go files change) `go test -tags webkit2_41 ...` pass.
   - Use `[!] HOSTING_DAY` for tasks that strictly require a live domain, hosting server, or production API keys.
5. **Communication Preference:** Explain clearly in **Roman Urdu** what was built/checked and its practical benefit.

---

## 3. Verification Commands Quick Reference

```bash
# Node backend lint + unit/integration tests + backup integrity
npm run lint
ARGON2_MEMORY_KB=16384 npm test
npm run verify:backup
npm run test:load

# Angular frontend unit tests + production build
npm run test:frontend
npm run build

# Go backend build + parity/backup/recovery tests (requires Go + GTK3/WebKit2GTK + .git)
go test -tags webkit2_41 ./backend/desktop_wails ./backend/backup/... ./backend/guardian/... ./backend/code_source_recovery/...
```

---

## 4. Track B: Domain & Hosting Launch Day (`[!] HOSTING_DAY` — Do Only When Going Live)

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
