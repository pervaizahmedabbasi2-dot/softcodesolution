# SoftCodeSolution — School-First Production Launch & Handover Roadmap

> **Purpose of This Document:**  
> This is the **single source of truth** for the remaining **Domain & Hosting Launch-Day Checklist** required to take **School Business (School ERP)** live in production, while keeping all other **34 business verticals safely preserved (ZERO deletion)**.  
> *(All pre-hosting code work — Foundation `21/21` + Track A `S1–S4` — has been completed and cleared from this file.)*

---

## Handover & Update Protocol (MUST FOLLOW ON EVERY SESSION)

1. **Before Starting Work:** Read **Current Snapshot** and pick the top-most `[~] IN_PROGRESS` or `[ ]` step.
2. **ZERO-DELETION Rule (Mandatory):** **Never delete** any existing business vertical, backend router, SQL table, or frontend folder for the other 34 businesses. Only hide, toggle, or mark them *Coming Soon / Inactive* via catalog flags so SuperAdmin can enable any vertical later in 1 click. Keep **School Business** fully active.
3. **Mandatory Go + PostgreSQL + SQLite Parity:** The preview container runs **Angular 21 + Node (`server.js`) + `node:sqlite`**, while the production SaaS target is **Angular 21 + Go (`backend/desktop_wails/*.go`, `backend/auth_security/auth.go`) + PostgreSQL (`cloud_schema.sql`, `school_postgres_schema.sql`) + optional offline SQLite**. On **every** backend/database step, update **both** Node/SQLite **and** Go/PostgreSQL schemas/handlers together (plus ESM integration & Go parity tests).
4. **Update This File Together With Code Changes:**
   - Change `[ ]` ➔ `[~] IN_PROGRESS` when starting a step.
   - Remove or mark `[x] DONE` **only after** code compiles (`compile_applet` within strict `2MB/3MB` budget), lints (`lint_applet`), and passes `npm test`.
   - Use `[!] HOSTING_DAY` for tasks that strictly require a live domain, hosting server, or production API keys.
5. **Communication Preference:** Explain clearly in **Roman Urdu** what was built and its practical benefit after finishing each step.

---

## Current Snapshot (Last Verified: 2026-12-07)

- **Active Launch Focus:** **School Business (School ERP) — Production Launch** with **Dual-DB (PostgreSQL + Offline SQLite) & Go + Angular parity** and **iOS/HiOS 3D frosted Tailwind UI/UX** (all other 34 business verticals preserved intact with ZERO deletion, toggleable by SuperAdmin).
- **Pre-Hosting Code Status:** **100% Complete** — only **Track B (`H1–H5`)** remains for domain & hosting launch day.

### Remaining Progress Summary

| Track | Status | Completed | Remaining |
| :--- | :--- | :---: | :---: |
| **Track B — Domain & Hosting Launch Day** (Only when deploying live) | `[!] HOSTING_DAY` | 0 | 5 |

---

## Track B: Domain & Hosting Launch Day (`[!] HOSTING_DAY` — Do Only When Going Live)

> Nothing below is needed until you buy your domain & hosting server.
> **Buying Checklist (Namecheap `.com` + Google Cloud Run + PostgreSQL options):** See **`SECURITY_AND_DEVELOPMENT_GUIDE.md` — Section 8**.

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
