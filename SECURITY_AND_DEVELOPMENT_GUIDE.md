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
