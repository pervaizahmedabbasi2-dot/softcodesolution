# SoftCodeSolution — Security & Future Development Guide

> **Note:** Before creating this file, there were **no `.md` files** in this repository. This guide is the master checklist for future feature development, security maintenance, and live production deployment.

---

## 1. Jo Security Already Lag Chuki Hai (One-Time Setup — Dobara Nahi Likhni)

Yeh tamaam layers core mein lag chuki hain aur har existing + future page par khud apply hoti hain:

| Layer | Algorithm / Defense | Where It Lives |
|---|---|---|
| **Password & VIP KDF** | `Argon2id v=19` (`256 MB`, auto-upgrade from 64/128 MB) | `backend/auth_security/auth.routes.js`, `crypto_vault.js`, `superadmin.routes.js`, `auth.go`, `web_register_api.go` |
| **Post-Quantum Key Lock** | `ML-KEM-1024` (NIST FIPS 203 Level-5) + `HKDF-SHA3-512` | `backend/auth_security/crypto_vault.js`, `backend/desktop_wails/web_vault_helper.go` |
| **Double Data Encryption** | Cascading `AES-256-GCM` + `ChaCha20-Poly1305` (`enc:v2:`, legacy `enc:v1:` supported) | `backend/auth_security/crypto_vault.js`, `backend/desktop_wails/web_vault_helper.go` |
| **Backup & Record Integrity** | Dual `SHA3-512` + `BLAKE2b-512` + `HMAC-SHA3-512` | `scripts/verify-backup-restore.mjs`, `backend/backup/backup_service.go` |
| **Session Tokens** | `HMAC-SHA3-512` (`scs_v2.`, backward-compatible `scs_v1.`) | `backend/auth_security/auth.routes.js` |
| **Hardware Biometrics** | WebAuthn Passkeys (`ES256` SPKI verification) | `backend/auth_security/auth.routes.js`, `passkey-manager.component.ts` |
| **DDoS & RAM OOM Shield** | `Argon2ConcurrencyGuard`, `BoundedMap`, `AuthSurgeShield`, Slowloris timeouts | `backend/auth_security/surge_shield.js`, `server.js`, `web_api_gateway_security.go` |
| **Edge WAF Templates** | Cloudflare Anycast DDoS rules + NGINX Origin Shield | `deploy/cloudflare-edge-ddos-rules.json`, `deploy/nginx-origin-shield.conf` |

---

## 2. Future Development Mein Kya Karna Hoga (Jab Naya Feature ya Module Banayein)

### A. Naya Business Module (e.g. 34th+ Module) Add Karte Waqt
1. **Crypto Middleware Lagayein (`server.js`):**
   Naya router mount karte waqt `vaultFor('naya_domain_name')` lagayein:
   ```js
   app.use('/api/new-module', vaultFor('new_module_key'), createNewModuleRouter(sqliteDb, db));
   ```
2. **Sensitive Columns Encrypt Karein (Database Layer):**
   Agar naye table mein PII ya sensitive fields (`email`, `phone`, `cnic`, `address`, `salary`, `account_no`) save ho rahe hain:
   - Save se pehle: `vault.encryptField(tenantId, value)`
   - Read ke baad: `vault.decryptField(tenantId, row.value)`
   - Searchable email/phone column ke liye: `vault.blindIndex(value, 'email')` (kabhi plaintext sensitive data par search query na lagayein).
3. **Authentication & Tenant Isolation Lagayein:**
   Har private endpoint par session token check karein aur hamesha `tenant_id` session se verify karein taa ke ek company/tenant doosre tenant ka data read ya edit na kar sake.
4. **Input Validation & Parameterized SQL:**
   SQLite aur PostgreSQL dono mein sirf parameterized queries (`?` in SQLite, `$1, $2` in Postgres) use karein — kabhi string concatenation se SQL na banayein.

### B. Go + PostgreSQL + Offline SQLite Sync Rules
1. **Schema Parity:** Jab bhi SQLite (`backend/<module>/*_schema.sql`) mein naya table ya column add karein, uska matching PostgreSQL schema (`*_postgres_schema.sql` / Go migrations) bhi update karein.
2. **Same Crypto Standard:** Go backend (`web_vault_helper.go`, `web_register_api.go`) Node.js vault ke sath `enc:v2:` aur `ML-KEM-1024` seed format par aligned hai — naye Go handlers mein bhi wahi helpers use karein.
3. **Offline-First Sync (`is_synced`):** Har offline write par `is_synced = 0` mark karein taa ke internet aane par background worker cloud (PostgreSQL / Firestore) par sync kar sake.

### C. Angular Frontend Rules
1. Naye API endpoints ke liye `frontend/src/app/services/` mein service method banayein (hardcoded URLs ya API keys frontend mein kabhi na rakhein).
2. Auth headers (`Authorization: Bearer <scs_v2...>`) attach karein; token prefix checks mein `scs_v2.` allow rakhein.
3. Heavy forms ya login/register jaisi public submits par anti-bot `botDefense` challenge zaroor bhejein.

---

## 3. Live Production Deployment Checklist (Server Live Karte Waqt — One-Time)

Live VPS / Cloud server par deploy karte waqt yeh steps complete karein:

1. **`.env` Secrets Set Karein (`.env.example` dekh kar):**
   - Strong random 64+ char secrets generate karke set karein:
     - `SCS_SESSION_SECRET`
     - `SCS_VAULT_MASTER_KEY`
     - `SCS_BLIND_INDEX_KEY`
     - `SCS_BOT_SECRET`
     - `SCS_METRICS_TOKEN`
   - Production strict mode on karein:
     - `SCS_REQUIRE_BOT_DEFENSE=true`
     - `ARGON2_MEMORY_KB=262144`
     - `ARGON2_VIP_MEMORY_KB=262144`
     - `ARGON2_MAX_CONCURRENT=4` (4 GB+ RAM server ke liye; 16 GB+ par 8–12 rakh sakte hain)
2. **Cloudflare Anycast Edge + Firewall Lagayein:**
   - Domain ko Cloudflare ke peeche proxy karein aur `deploy/cloudflare-edge-ddos-rules.json` rules apply karein (yeh billions-level flood ko edge par hi rok dega).
   - Server firewall (UFW / Cloud Security Group) par port 80/443 sirf Cloudflare IPs ke liye allow karein taa ke koi attacker direct origin IP hit na kar sake.
3. **NGINX Origin Shield & Multi-Worker Scale:**
   - `deploy/nginx-origin-shield.conf` deploy karein aur traffic badhne par upstream pool mein mazeed Go/Node instances + PostgreSQL read-replicas add karte jayein.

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
- **Secret Key Rotation:** Saalana ya kisi staff/admin change par `SCS_SESSION_SECRET` / API keys rotate karein.
