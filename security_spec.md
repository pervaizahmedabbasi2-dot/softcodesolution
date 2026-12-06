# SoftCodeSolution Firestore Security Specification (Step 1.5)

## 1. Architecture & Data Invariants
1. **Server-Side Admin Authority:** All business, authentication, billing, platform RBAC, and School ERP Firestore synchronization runs exclusively through the authenticated Express backend (`server.js` + `backend/**`) using `firebase-admin/firestore` (Application Default Credentials + `roles/datastore.user`), after Express verifies the signed `scs_v3` session (`requireAuthSession` / `requireSuperAdmin`) and tenant scope (`req.user.tenant_id`).
2. **Zero Client-Side Sensitive Access:** Browser/Capacitor clients do NOT authenticate directly with Firebase Auth for tenant records; therefore, `firestore.rules` denies all direct client reads (`get`, `list`) and writes (`create`, `update`, `delete`) across all 36 operational collections (`clients`, `passkeys`, `licenses`, `roles`, `team_members`, `encrypted_domain_records`, `school_*`, `support_*`, `retail_orders`, `pharmacy_sales`, `business_payment_transactions`, `whatsapp_reminders`, `invoices`, `services_catalog`).
3. **Connectivity Health Probe Exception:** Only `/test/connection` permits `allow get: if true;` (no `list`, no writes) for the startup `getDocFromServer(doc(db, 'test', 'connection'))` connectivity check in `FirebaseDbService`.
4. **Master Default-Deny Catch-All:** `match /{document=**} { allow read, write: if false; }` sits at the top of `firestore.rules` so no unlisted path can ever be read or mutated.
5. **Explicit Exhaustive Coverage:** Every collection declared in `firebase-blueprint.json` has an explicit `match` block and path-ID validation helper (`isValidId`) so no collection falls back ambiguously or accidentally permits access.

## 2. The "Dirty Dozen" Attack Payloads (Must All Return `PERMISSION_DENIED`)
1. **Unauthenticated Client List Scrape (`clients`):** `getDocs(collection(db, 'clients'))` from browser -> **DENIED**.
2. **Unauthenticated Passkey Harvest (`passkeys`):** `getDocs(collection(db, 'passkeys'))` from browser -> **DENIED**.
3. **Unauthenticated Student PII Read (`school_students`):** `getDoc(doc(db, 'school_students', 'stu-1'))` -> **DENIED**.
4. **Cross-Tenant School Fee Spoof (`school_fees`):** `setDoc(doc(db, 'school_fees', 'fee-999'), { tenant_id: 'other-tenant', status: 'PAID' })` -> **DENIED**.
5. **Shadow Field Injection (`clients`):** `updateDoc(doc(db, 'clients', 'c-1'), { status: 'approved', isSuperAdmin: true })` -> **DENIED**.
6. **Direct Workspace Overwrite (`school_workspaces`):** `setDoc(doc(db, 'school_workspaces', 'tenant-root-platform'), { livePolicy: { allowOwnerStealthObserve: false } })` -> **DENIED**.
7. **License Forgery (`licenses`):** `setDoc(doc(db, 'licenses', 'lic-fake'), { status: 'ACTIVE', plan: 'ENTERPRISE' })` -> **DENIED**.
8. **RBAC Role Escalation (`roles`):** `setDoc(doc(db, 'roles', 'super_admin'), { status: 'ACTIVE' })` -> **DENIED**.
9. **Payment Slip Status Tampering (`school_payment_transactions`):** `updateDoc(doc(db, 'school_payment_transactions', 'tx-1'), { status: 'VERIFIED' })` -> **DENIED**.
10. **ID Poisoning (>128 chars / path traversal):** `setDoc(doc(db, 'school_live_rooms', 'a'.repeat(300)), { title: 'x' })` -> **DENIED**.
11. **Biometric Descriptor Exfiltration (`school_face_profiles` / `school_fingerprint_profiles`):** `getDocs(collection(db, 'school_face_profiles'))` -> **DENIED**.
12. **Health Probe Mutation (`test/connection`):** `setDoc(doc(db, 'test', 'connection'), { ok: true })` or `getDocs(collection(db, 'test'))` -> **DENIED**.
