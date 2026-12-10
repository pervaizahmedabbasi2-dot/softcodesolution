# SoftCodeSolution — Security & Future Development Guide

> **Note:** Before creating this file, there were **no `.md` files** in this repository. This guide is the master checklist for future feature development, security maintenance, and live production deployment.

---

## 1. Jo Security Already Lag Chuki Hai (One-Time Core Setup — Baar Baar Change Nahi Hogi)

Yeh tamaam layers **core level** par lag chuki hain. Naya code likhte waqt inhein dobara banane ya change karne ki zaroorat nahi hoti — sirf jab naya API route ya sensitive DB table banayein to neeche Section 2 ke 3 simple steps follow karein:

| Layer | Primary + Independent Backup Family | Where It Lives |
|---|---|---|
| **Password & VIP KDF** | `Argon2id v=19` (`256 MB`) + `scrypt` Hybrid VIP KDF (`$scrypt$` / `bcrypt` fallback) | `backend/auth_security/auth.routes.js`, `crypto_vault.js`, `superadmin.routes.js`, `auth.go`, `web_register_api.go` |
| **Post-Quantum Key Lock (KEM)** | `ML-KEM-1024` (NIST FIPS 203) + `X25519` (Classical ECDH) + `HKDF-SHA3-512` | `backend/auth_security/crypto_vault.js`, `backend/desktop_wails/web_vault_helper.go` |
| **Double Data Encryption** | Cascading `AES-256-GCM` + `ChaCha20-Poly1305` (`enc:v2:`, legacy `enc:v1:` supported) | `backend/auth_security/crypto_vault.js`, `backend/desktop_wails/web_vault_helper.go` |
| **Digital Signatures (Licenses / QR / Backups)** | Triple-Family: `ML-DSA-87` (FIPS 204 Lattice) + `SLH-DSA-SHA2-128f` (FIPS 205 Hash) + `Ed25519` | `crypto_vault.js`, `licenses.routes.js`, `qr-scanner.routes.js`, `license.component.ts` |
| **Backup & Record Integrity** | Dual `SHA3-512` + `BLAKE2b-512` + Triple Signature Seal (unsigned envelopes rejected) | `scripts/verify-backup-restore.mjs`, `crypto_vault.js`, `backend/backup/backup_service.go` |
| **Session Tokens** | `scs_v3` Dual-MAC (`HMAC-SHA3-512` + `HMAC-BLAKE2b-512`), backward-compatible `scs_v2`/`scs_v1` | `backend/auth_security/auth.routes.js` |
| **Transport & Cache Hardening** | `HSTS` header, `Cache-Control: no-store` on `/api/auth` & `/api/license`, `SCS_FORCE_HTTPS=true` | `server.js` |
| **Hardware Biometrics** | WebAuthn Passkeys (`ES256` SPKI verification) | `backend/auth_security/auth.routes.js`, `passkey-manager.component.ts` |
| **DDoS & RAM OOM Shield** | `Argon2ConcurrencyGuard`, `BoundedMap`, `AuthSurgeShield`, Slowloris timeouts | `backend/auth_security/surge_shield.js`, `server.js`, `web_api_gateway_security.go` |
| **Edge WAF Templates** | Cloudflare Anycast DDoS rules + NGINX Origin Shield | `deploy/cloudflare-edge-ddos-rules.json`, `deploy/nginx-origin-shield.conf` |

---

## 2. Future Development Mein Kya Karna Hoga (Jab Naya Feature ya Module Banayein)

> **Important:** Core crypto, HTTPS headers, rate limiting, DDoS shield, session `scs_v3`, aur password hashing **khud hi har request par apply hote hain** — naye features par unhein dobara nahi likhna. Sirf yeh cheezein yaad rakhein:

### A. Naya Business Module (e.g. 34th+ Module) Add Karte Waqt
1. **Crypto Middleware Lagayein (`server.js`):**
   Naya router mount karte waqt bas `vaultFor('naya_domain_name')` lagayein (isse automatically `ML-KEM-1024 + X25519` aur `AES-256-GCM + ChaCha20-Poly1305` lag jayega):
   ```js
   app.use('/api/new-module', vaultFor('new_module_key'), createNewModuleRouter(sqliteDb, db));
   ```
2. **Sensitive Columns Encrypt Karein (Sirf Agar Naya PII Table Banayein):**
   Agar naye table mein PII ya sensitive fields (`email`, `phone`, `cnic`, `address`, `salary`, `account_no`) save ho rahe hain:
   - Save se pehle: `vault.encryptField(tenantId, value)`
   - Read ke baad: `vault.decryptField(tenantId, row.value)`
   - Searchable email/phone column ke liye: `vault.blindIndex(value, 'email')` (kabhi plaintext sensitive data par search query na lagayein).
3. **Agar Naya Official Certificate / Printable Receipt / License Banayein:**
   Tamper-proofing ke liye `vault.signPq(canonicalPayload, 'context-name')` aur `vault.verifyPq(...)` call kar lein — isse teeno signatures (`ML-DSA-87 + SLH-DSA-SHA2-128f + Ed25519`) khud attach ho jayengi.
4. **Authentication, Tenant Isolation & Parameterized SQL:**
   - Private endpoints par session check (`verifySessionRequest`) aur `tenant_id` isolation verify karein.
   - SQLite aur PostgreSQL mein sirf parameterized queries (`?` / `$1, $2`) use karein — string concatenation se SQL kabhi na banayein.

### B. Go + PostgreSQL + Offline SQLite Sync Rules
1. **Schema Parity:** Jab bhi SQLite (`backend/<module>/*_schema.sql`) mein naya table ya column add karein, uska matching PostgreSQL schema (`*_postgres_schema.sql` / Go migrations) bhi update karein.
2. **Same Crypto Standard:** Go backend (`web_vault_helper.go`, `web_register_api.go`) Node.js vault ke sath `enc:v2:` aur `ML-KEM-1024` seed format par aligned hai — naye Go handlers mein bhi wahi helpers use karein.
3. **Offline-First Sync (`is_synced`):** Har offline write par `is_synced = 0` mark karein taa ke internet aane par background worker cloud (PostgreSQL / Firestore) par sync kar sake.

### C. Angular Frontend Rules
1. Naye API endpoints ke liye `frontend/src/app/services/` mein service method banayein (hardcoded API keys ya secrets frontend mein kabhi na rakhein).
2. Auth headers (`Authorization: Bearer <scs_v3...>`) attach karein; token prefix checks mein `scs_v3.` (aur compatibility ke liye `scs_v2.`) allow rakhein.
3. Public login/register/submit forms par anti-bot `botDefense` challenge bhejein.

---

## 3. Live Production Deployment Checklist (Kahaan Aur Kaise Set Karna Hai — One-Time)

Live server / Cloud par deploy karte waqt yeh **one-time** setup karein. Isay code mein ya GitHub mein kabhi mat dalein:

### Step 1: Random Secrets Generate Karein (Local Terminal Par)
Har secret ke liye alag strong random 64-character hex string banayein:
```bash
node -e "const c=require('crypto'); ['SCS_VAULT_MASTER_KEY','SCS_BLIND_INDEX_KEY','SCS_SESSION_SECRET','SCS_QR_SIGNING_SECRET','SCS_BOT_SECRET','SCS_METRICS_TOKEN'].forEach(k=>console.log(k+'='+c.randomBytes(32).toString('hex')))"
```
> **CRITICAL — Offline Backup Zaroor Rakhein:** Upar generate kiye gaye `SCS_VAULT_MASTER_KEY` aur `SCS_BLIND_INDEX_KEY` ko database se alag kisi **encrypted password manager (1Password/Bitwarden) ya offline USB/safe** mein save karein. Agar live server crash ho jaye aur master key kho jaye to encrypted database data recover nahi ho sakega.

### Step 2: Hosting Platform Par Secrets & Strict Flags Set Karein
- **Agar Google Cloud Run / App Hosting par deploy karein:**
  Cloud Console → **Secret Manager** mein secrets create karein, phir Cloud Run Service → **Variables & Secrets** mein mount karein (kabhi image ke andar `.env` mat bake karein).
- **Agar VPS / Dedicated Linux Server (NGINX + PM2/Docker) par deploy karein:**
  Server par `/etc/softcodesolution/.env` (ya project root `.env` with `chmod 600`) banayein — yeh file `.gitignore` mein pehle se ignored hai.

Minimum zaroori production variables:
```env
NODE_ENV=production
SCS_FORCE_HTTPS=true
SCS_REQUIRE_STRICT_SECRETS=true
SCS_REQUIRE_BOT_DEFENSE=true
SCS_VAULT_MASTER_KEY=<64-hex-secret-1>
SCS_BLIND_INDEX_KEY=<64-hex-secret-2>
SCS_SESSION_SECRET=<64-hex-secret-3>
SCS_QR_SIGNING_SECRET=<64-hex-secret-4>
SCS_BOT_SECRET=<64-hex-secret-5>
SCS_METRICS_TOKEN=<64-hex-secret-6>
ARGON2_MEMORY_KB=262144
ARGON2_VIP_MEMORY_KB=262144
ARGON2_MAX_CONCURRENT=4
```
> **Note:** `SCS_REQUIRE_STRICT_SECRETS=true` lagane se server bina secrets ke start hi nahi hoga (galati se temporary random key ban kar data lock hone se bachata hai). `SCS_FORCE_HTTPS=true` lagane se plain HTTP requests block/redirect hoti hain aur HSTS active rehta hai.

### Step 3: HTTPS Certificate & Server Access Lockdown
1. **Cloudflare / Managed SSL (Aasan Tareeqa):**
   - Apna domain Cloudflare DNS par add karein aur SSL/TLS mode **Full (Strict)** set karein.
   - `deploy/cloudflare-edge-ddos-rules.json` rules apply karein.
2. **VPS par Free SSL (Let's Encrypt Certbot + NGINX):**
   - `deploy/nginx-origin-shield.conf` install karein aur `certbot --nginx -d yourdomain.com` run karein (automatic HTTPS renewal).
3. **Server Firewall & SSH Access:**
   - Server par password-based SSH band karke sirf SSH Key login rakhein.
   - Firewall (`ufw` / Cloud Security Group) mein port `80`/`443` sirf Cloudflare/Load Balancer IPs ke liye khula rakhein, aur database ports (`5432` etc.) internet ke liye band rakhein.

---

## 4. Verification Commands (Har Bade Change Ke Baad Run Karein)

```bash
# Node.js unit + integration tests
npm test

# Post-Quantum backup & integrity verification
npm run verify:backup

# Frontend Angular production build + lint
npm run lint
npm run build

# Go backend compile & tests (Go environment par)
go test ./...
```

---

## 5. Routine Maintenance (Mahine / Saal Mein Ek Dafa)

- **Dependency Security Audits:** `npm audit` (Node) aur `go list -m -u all` / `govulncheck ./...` (Go) chalayein taa ke kisi library ka bug patch ho jaye.
- **Offsite Backup Drills:** Mahine mein kam az kam ek baar `npm run verify:backup` aur Go backup `Verify()` test run karke confirm karein ke disaster recovery clean hai.
- **Secret Key Rotation:** Saalana ya kisi staff/admin change par `SCS_SESSION_SECRET` / `SCS_METRICS_TOKEN` / API keys rotate karein (**`SCS_VAULT_MASTER_KEY` ko bina re-encryption migration ke mat badlein** warna purana encrypted data decrypt nahi hoga).

---

## 6. Live School-First Operations & Safe Multi-Business Expansion Playbook

Jab **SoftCodeSolution** live domain aur hosting par **School ERP** rent par chal raha ho, to baad mein **School mein naye features add karne** aur **baaki 34 businesses build karne** ke dauran kabhi bhi live schools ka data ya platform risk mein na aaye — us ke liye yeh **permanent engineering workflow** follow karein:

### A. 3-Environment Architecture (Kabhi Live Server Par Coding/Testing Nahi)

| Environment | Purpose | Database & Storage | Kis Ko Access Hoga |
|---|---|---|---|
| **1. Local Dev (PC/Sandbox)** | Naya code likhna, experiments, unit tests | Local SQLite / Local Test Postgres | Sirf Developer |
| **2. Staging (Preview Server)** | Live jaisa exact duplicate test environment | **Alag** Staging Postgres + Staging Bucket (kabhi Live DB link na karein!) | Developer + Internal Test School Account |
| **3. Production (Live SaaS)** | Renting Schools ka asli live system | Live Cloud SQL Postgres (RLS ON) + Automated Daily + Pre-Deploy Backups | Asli Renting Schools + SuperAdmin |

> **Golden Rule:** Staging ka `.env` aur database URL **hamesha Production se 100% alag** rakhein.

### B. Do-Tarfa Isolation (School ↔ Baaki 34 Businesses Kabhi Takrayein Nahi)

1. **Jab School Mein Naya Feature Banayein (Baaki 34 Businesses Ko Touch Kiye Bina):**
   - Sirf in folders mein kaam karein:
     - Frontend: `frontend/src/app/school_business/` (shared `auth_security/` ya doosre business folders ko unnecessary edit na karein).
     - Node Backend: `backend/school_business/` (sirf `/api/school/*` routes).
     - Go Backend: `backend/desktop_wails/web_school_*.go`.
     - Schema: `local_school_*` tables only (`ADD COLUMN IF NOT EXISTS` / new `local_school_*` table).
   - Is se baaki 34 businesses aur SuperAdmin billing bilkul untouched rehte hain.

2. **Jab Doosra Business Banayein (e.g. Pharmacy / Retail — School Ko 1% Touch Kiye Bina):**
   - Sirf us business ke apne isolated folder mein kaam karein: e.g. `backend/pharmacy_store/` aur `frontend/src/app/<business>/`, aur Go mein us ka alag `web_<business>_api.go`.
   - Naye business ke SQL tables us ke apne prefix (`pharmacy_*`, `retail_*`) se banayein — **kabhi kisi `local_school_*`, `tenant_crypto_keys`, ya `local_tenants` column ko rename/delete na karein**.
   - **SuperAdmin Business Catalog Toggle (`business_types`):** Jab tak naya business 100% ready na ho, uska `launch_status` `'coming_soon'` ya `'hidden'` rakhein. Live production mein deploy karne ke baad pehle **sirf apne 1 test tenant** par enable karein, phir sab customers ke liye `'live'` switch karein.

### C. Safe Live Deployment Workflow (Zero-Downtime + Rollback Ready)

1. **Git Branching:** `main` branch ko protect karein. Har naye kaam ke liye alag branch banayein (`git checkout -b feat/school-transport-gps` ya `feat/pharmacy-pos-v2`).
2. **Pre-Merge CI Gate (`.github/workflows/ci-cd.yml`):**
   - `npm run lint` + `npm test` (148+ checks) + `npm run test:frontend`
   - `npm run verify:backup` + `npm run verify:postgres`
   - `go test ./backend/desktop_wails/... ./backend/backup/...`
   - `npm run build`
3. **Database Migration Rule (Additive-Only):**
   - Live DB par kabhi `DROP TABLE`, `DROP COLUMN`, ya column rename/type-break na karein.
   - Sirf `CREATE TABLE IF NOT EXISTS ...` aur `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...` chalayein taa ke agar rollback karna pare to purana app version bina error chalta rahe.
4. **Pre-Deploy Backup + 1-Click Rollback:**
   - Production deploy se pehle automated DB snapshot + `verify:backup` seal check karein.
   - Cloud Run / Docker par previous revision hamesha warm/saved rehti hai — agar deploy ke baad kisi ek metric mein 5xx error spike aaye, 1 click mein pichhli stable revision par wapas rollback kar dein.
5. **Monitoring & Alerts:**
   - `/healthz`, `/readyz`, aur `SCS_METRICS_TOKEN` ke zariye Prometheus + Sentry/Alert Webhook (`SCS_ALERT_WEBHOOK_URL`) connected rakhein taa ke kisi school ko problem aane se pehle hi alert mil jaye.

---

## 7. Google AI Studio Free-ID Relay & GitHub Auto-Deploy Roadmap

Agar aap **Google AI Studio Build** par ek free Google ID se kaam kar rahe hon aur wahan daily/token limit lag jaye, to aap bilkul safely **doosri Google AI Studio free ID** par switch kar ke wahin se aage kaam jaari rakh sakte hain — aur jab kaam mukammal ho to GitHub khud aapke live hosting server par update bhej dega:

### Step 1: Ek Google AI Studio ID Par Kaam Aur GitHub `dev` Branch Par Push
1. **Live `main` Branch Ko Kabhi Direct Touch Na Karein:** GitHub par kam az kam 2 branches rakhein:
   - `main` → **Live Production Branch** (is par push hote hi live schools ko update jata hai).
   - `dev` (ya `feat/naya-kaam`) → **Working / AI Studio Branch** (yahan aap aur AI coding karte hain).
2. **Jab Free ID #1 Par Limit Lag Jaye (Ya Step Complete Ho Jaye):**
   - AI Studio ke **Save / Push to GitHub** button se maujooda working code apne GitHub repo ki **`dev` branch** par push kar dein (chahay download ZIP kar ke upload karein ya AI Studio GitHub sync se push karein).
   - **Data Security Check:** `.gitignore` ki wajah se aapki `.env`, `.vault_master.key`, aur `.sqlite` DB files GitHub par **kabhi upload nahi hotin** — sirf safe source code jata hai.

### Step 2: Doosri Free Google ID Par Wahin Se Resume Karna
1. Doosri Google ID se Google AI Studio Build kholein.
2. **Import from GitHub** select karein aur apna repo (`pervaizahmedabbasi2-dot/softcodesolution`) ki **`dev` branch** import kar lein.
3. Nayi chat mein AI ko bas yeh prompt dein:
   > *"Read `SOFTCODESOLUTION_HANDOVER_ROADMAP.md` and `SECURITY_AND_DEVELOPMENT_GUIDE.md` first, check current code, and continue the next task without breaking School ERP."*
4. AI bilkul wahin se aage kaam karega jahan ID #1 ne chhora tha — koi file zaya nahi hogi.

### Step 3: GitHub Se Khud-ba-Khud Live Server Par Update Kaise Jayega?
Jab `dev` branch par naya feature mukammal aur tested ho jaye:
1. GitHub par `dev` → `main` ke liye ek **Pull Request (PR)** banayein.
2. **Automatic Safety Checks (`.github/workflows/ci-cd.yml`):** PR bante hi GitHub Actions khud yeh 4 gates chalata hai:
   - `backend-lint-test-backup` (`npm run lint`, `npm test`, `npm run verify:backup`)
   - `frontend-tests-and-build` (`npm run test:frontend`, `npm run build`)
   - `go-backend-verify` (`go build ...`, `go test ...`)
   - `concurrency-load-gate` (`npm run test:load`)
3. **Merge To `main` → Auto Live Update:**
   - Jab 4on checks **Green** ho jayein aur aap **Merge Pull Request** dabayein, to `deploy-production` job khud trigger ho kar naya build aapke **Google Cloud Run** (`gcloud run deploy softcodesolution-enterprise`, GitHub Secrets `GCP_PROJECT_ID` & `GCP_SA_KEY` ke zariye) ya **VPS/Docker** par live kar degi — zero downtime ke sath!

### Step 4: Live Auto-Update Ke Waqt Schools Ka Data & Settings Safe Kyun Rehti Hain?
- **Database Alag Hai:** Asli schools ka data GitHub mein nahi, balke aapke live **Managed PostgreSQL (Cloud SQL)** server par rehta hai — code deploy hone par DB data delete ya overwrite nahi hota.
- **Secrets Server Par Rehti Hain:** `SCS_VAULT_MASTER_KEY`, `DATABASE_URL`, Payment/SMTP keys Cloud Run **Secret Manager** (ya VPS `.env`) mein hoti hain; naya code unhi keys se boot hota hai.
- **Auto Additive Schema Sync:** Naya server version start hote waqt sirf missing tables/columns (`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`) add karta hai, purana data bilkul safe rehta hai.
- **Instant Rollback:** Agar kisi naye update ke baad kisi feature mein issue lage, to Cloud Run revision ya GitHub *"Revert PR"* se 1 minute mein pichhla stable version dubara live ho jata hai.

---

## 8. Domain, Hosting & Database Kharidne Ka Final Khulasa (Buying Checklist)

Jab aap **SoftCodeSolution / School ERP** ko live karne ke liye domain aur hosting lene lagen, to is **exact checklist** ko follow karein taake faltu kharch na ho aur sab kuch asani se connect ho jaye:

### 1. Domain Name — Namecheap Se Sirf `.com` Lein
- **Kya kharidna hai:** Sirf `.com` domain (**~$6.50 – $12.28** pehla saal promo/standard, renewal **~$19.98/saal**). *(Google Domains ab Squarespace par ~$20–$22/saal hai, aur Google Cloud Domains ~$12/saal par GCP billing + Cloud DNS ke sath milta hai; Namecheap pehle saal aur aasan dashboard ke liye best hai).*
- **Free kya milta hai:** Lifetime Free WHOIS Privacy, Free BasicDNS & DNSSEC, Free Email Forwarding (100 aliases tak), 2FA & Registrar Lock.
- **Kya NAHI kharidna (Checkout par uncheck rakhein):**
  - ❌ **Namecheap Shared Hosting ($2–$4/mo) NA lein** — us par Node + Go + PostgreSQL + WebSockets + Argon2 ERP nahi chalti.
  - ❌ **Namecheap Paid SSL NA lein** — Google Cloud Run / Cloudflare / Let's Encrypt par HTTPS/SSL **100% Free** aur auto-renew milta hai.
  - ❌ **Namecheap Private Email** zaroori nahi agar shuru mein free Email Forwarding (Gmail par) kaafi hai.

### 2. App Hosting — Google Cloud Run (Recommended)
- **Fayda:** Shuruati traffic par **Free Tier** (2 million requests/month free) + naye GCP account par **$300 trial credits** (90 days). Free automatic SSL, auto-scaling, aur zero Linux server maintenance.
- **GitHub Auto-Deploy:** Repo ki `.github/workflows/ci-cd.yml` pehle se Cloud Run (`deploy-production`) ke liye tayar hai — sirf GitHub Secrets (`GCP_PROJECT_ID`, `GCP_SA_KEY`) dalne honge.
- **Domain Connect:** Namecheap DNS dashboard mein Google Cloud Run ke diye gaye `A`/`AAAA`/`CNAME` records add karte hi aapki `.com` domain live ho jati hai (domain aur hosting ek hi company se hona zaroori nahi).

### 3. PostgreSQL Database — Zaroori Hissa (Cloud Run Data Save Nahi Rakhta)
Google Cloud Run stateless hota hai (container restart hone par andar ki local files reset ho jati hain). Isliye live schools ka data save karne ke liye ek **External / Managed PostgreSQL** (`DATABASE_URL`) jorna lazmi hai:
- **Option A — Sasta / Free Start (Neon ya Supabase PostgreSQL):**
  - Shuru mein **$0 (Free Tier)** milta hai, PostgreSQL + RLS 100% support karta hai, aur Cloud Run mein sirf `DATABASE_URL` lagane se chal jata hai. Jab schools & data barhen tab paid plan par upgrade kar lein.
- **Option B — All-in-One Google Enterprise (Google Cloud SQL for PostgreSQL):**
  - Sabse fast aur private GCP network par, lekin smallest instance bhi taqreeban **$7 – $15/mahina** se shuru hota hai (paid/trial credits se).
  - **Zaroori:** Database create karne ke baad `backend/auth/database/cloud_schema.sql` aur `backend/school_business/school_postgres_schema.sql` run karein (aur backup schedule ON rakhein).

### 4. Alternative: Agar Kabhi All-in-One VPS Lena Ho
- Agar kabhi Cloud Run + alag DB ke bajaye ek hi server par sab rakhna ho, to Namecheap Shared Hosting nahi balke **VPS** (minimum **2–4 GB RAM**, jaise Namecheap Pulsar VPS ya Hetzner/DigitalOcean, ~$6–$12/mo) le kar usi par **Docker/Go/Node + PostgreSQL + Caddy/Certbot Free SSL** chalayein.
