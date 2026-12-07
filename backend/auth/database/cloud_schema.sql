CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    idempotency_key VARCHAR(255) UNIQUE NOT NULL,
    tenant_id VARCHAR(255) UNIQUE NOT NULL, -- UNIQUE kiya taake duplicates na banen
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    country_code VARCHAR(10) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    company_name VARCHAR(255) NOT NULL,
    business_reg_no VARCHAR(100),
    business_type VARCHAR(100) NOT NULL,
    business_size VARCHAR(50) NOT NULL,
    country VARCHAR(100) NOT NULL,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    postal_code VARCHAR(50),
    address TEXT NOT NULL,
    custom_domain VARCHAR(255),
    hear_about_us VARCHAR(100),
    password_hash VARCHAR(255) NOT NULL,
    
    -- SECURITY & BIOMETRICS
    enable_passkey BOOLEAN DEFAULT FALSE,
    biometric_hash TEXT,
    
    -- METADATA, SYNC & CRDT
    terms_accepted BOOLEAN DEFAULT TRUE,
    version INTEGER DEFAULT 1, -- ADDED: SQLite ke sath CRDT sync ke liye zaroori hai
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Enterprise Scaling Performance Indexes
CREATE INDEX IF NOT EXISTS idx_cloud_tenant_id ON tenants(tenant_id);
CREATE INDEX IF NOT EXISTS idx_cloud_email ON tenants(email);
CREATE INDEX IF NOT EXISTS idx_cloud_idempotency ON tenants(idempotency_key);

-- ZERO-TRUST SECURITY: Enable RLS (Master Prompt Rule)
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_data ON tenants;

CREATE POLICY isolate_tenant_data ON tenants 
    USING (tenant_id = current_setting('app.current_tenant_id', true));

-- PASSKEYS (WEBAUTHN CREDENTIALS) - CLOUD POSTGRESQL SCHEMA
CREATE TABLE IF NOT EXISTS auth_passkeys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    credential_id TEXT UNIQUE NOT NULL,
    tenant_id VARCHAR(255) NOT NULL,
    user_id VARCHAR(255) NOT NULL,
    email VARCHAR(512) NOT NULL,
    email_blind_idx VARCHAR(255),
    public_key_spki TEXT,
    device_label VARCHAR(255),
    role VARCHAR(64) DEFAULT 'client_admin',
    portal_type VARCHAR(64) DEFAULT 'platform',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_used_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_cloud_passkeys_cred ON auth_passkeys(credential_id);
CREATE INDEX IF NOT EXISTS idx_cloud_passkeys_email ON auth_passkeys(email_blind_idx);
CREATE INDEX IF NOT EXISTS idx_cloud_passkeys_user ON auth_passkeys(user_id);
CREATE INDEX IF NOT EXISTS idx_cloud_passkeys_tenant ON auth_passkeys(tenant_id);

ALTER TABLE auth_passkeys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_passkeys ON auth_passkeys;

CREATE POLICY isolate_tenant_passkeys ON auth_passkeys
    USING (tenant_id = current_setting('app.current_tenant_id', true));

-- ===========================================================================
-- SCHOOL LIVE CLASSES, REMOTE SCHOOL & VIRTUAL ATTENDANCE (CLOUD POSTGRESQL)
-- ===========================================================================

CREATE TABLE IF NOT EXISTS local_school_live_rooms (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    room_code VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    room_type VARCHAR(64) NOT NULL DEFAULT 'scheduled_class',
    host_user_id VARCHAR(128) DEFAULT '',
    host_name VARCHAR(255) NOT NULL,
    host_role VARCHAR(64) DEFAULT 'owner',
    substitute_teacher_id VARCHAR(128) DEFAULT '',
    substitute_teacher_name VARCHAR(255) DEFAULT '',
    target_role VARCHAR(64) DEFAULT 'student',
    target_grade VARCHAR(128) DEFAULT '',
    target_section VARCHAR(64) DEFAULT '',
    subject VARCHAR(160) DEFAULT '',
    timetable_id VARCHAR(128) DEFAULT '',
    scheduled_date VARCHAR(32) NOT NULL,
    start_time VARCHAR(32) DEFAULT '08:00',
    end_time VARCHAR(32) DEFAULT '08:45',
    status VARCHAR(32) DEFAULT 'scheduled',
    is_locked INTEGER DEFAULT 0,
    allow_student_mic INTEGER DEFAULT 0,
    allow_student_cam INTEGER DEFAULT 1,
    allow_chat INTEGER DEFAULT 1,
    record_enabled INTEGER DEFAULT 0,
    started_at TEXT DEFAULT '',
    ended_at TEXT DEFAULT '',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_live_participants (
    id VARCHAR(128) PRIMARY KEY,
    room_id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    user_id VARCHAR(128) NOT NULL,
    user_name VARCHAR(255) NOT NULL,
    role VARCHAR(64) DEFAULT 'student',
    grade VARCHAR(128) DEFAULT '',
    is_stealth_observer INTEGER DEFAULT 0,
    joined_at TEXT NOT NULL,
    left_at TEXT DEFAULT '',
    duration_seconds INTEGER DEFAULT 0,
    hand_raised INTEGER DEFAULT 0,
    is_muted_by_host INTEGER DEFAULT 0,
    attendance_marked INTEGER DEFAULT 0,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_live_recordings (
    id VARCHAR(128) PRIMARY KEY,
    room_id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    title VARCHAR(255) NOT NULL,
    grade VARCHAR(128) DEFAULT '',
    subject VARCHAR(160) DEFAULT '',
    teacher_name VARCHAR(255) DEFAULT '',
    duration_seconds INTEGER DEFAULT 0,
    file_url TEXT DEFAULT '',
    file_path TEXT DEFAULT '',
    mime_type TEXT DEFAULT '',
    file_size_bytes BIGINT DEFAULT 0,
    storage_provider VARCHAR(64) DEFAULT 'local_vault',
    approval_status VARCHAR(32) DEFAULT 'pending',
    approved_by VARCHAR(255) DEFAULT '',
    expires_at TEXT DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_live_chat_logs (
    id VARCHAR(128) PRIMARY KEY,
    room_id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    sender_id VARCHAR(128) NOT NULL,
    sender_name VARCHAR(255) NOT NULL,
    sender_role VARCHAR(64) DEFAULT 'student',
    message TEXT NOT NULL,
    is_pinned INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_live_policies (
    tenant_id VARCHAR(128) PRIMARY KEY,
    campus_operating_mode VARCHAR(32) DEFAULT 'hybrid',
    auto_mark_attendance_min_pct INTEGER DEFAULT 60,
    require_face_check_on_join INTEGER DEFAULT 0,
    allow_owner_stealth_observe INTEGER DEFAULT 1,
    allow_principal_stealth_observe INTEGER DEFAULT 0,
    default_allow_student_cam INTEGER DEFAULT 1,
    default_allow_student_chat INTEGER DEFAULT 1,
    fee_defaulter_live_policy VARCHAR(64) DEFAULT 'banner_warn',
    teacher_late_alert_minutes INTEGER DEFAULT 5,
    role_access_json TEXT NOT NULL,
    operator_overrides_json TEXT NOT NULL,
    updated_by VARCHAR(255) DEFAULT 'School Owner',
    is_synced INTEGER DEFAULT 1,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_attendance (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    student_id VARCHAR(128) NOT NULL,
    roll_no VARCHAR(128) NOT NULL,
    student_name TEXT NOT NULL,
    grade VARCHAR(128) NOT NULL,
    member_category VARCHAR(64) DEFAULT 'student',
    status VARCHAR(64) NOT NULL,
    date VARCHAR(32) NOT NULL,
    check_in_time VARCHAR(32),
    scheduled_start_time VARCHAR(32) DEFAULT '08:00',
    late_minutes INTEGER DEFAULT 0,
    late_by_label VARCHAR(64),
    punch_type VARCHAR(16) DEFAULT 'IN',
    gate_name VARCHAR(128) DEFAULT 'Online Live Classroom',
    verification_mode VARCHAR(64) DEFAULT 'live_room_auto',
    confidence_score DOUBLE PRECISION DEFAULT 100,
    verified_by VARCHAR(255) DEFAULT 'Live Classroom',
    marked_by_role VARCHAR(64) DEFAULT 'teacher',
    remarks TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_audit_logs (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    timestamp VARCHAR(64) NOT NULL,
    operator_name VARCHAR(255) NOT NULL,
    operator_role VARCHAR(128) NOT NULL,
    action_type VARCHAR(255) NOT NULL,
    category VARCHAR(128) NOT NULL,
    entity_id VARCHAR(128) NOT NULL,
    entity_description TEXT,
    details TEXT,
    severity VARCHAR(64) DEFAULT 'Normal Audit',
    verified_by VARCHAR(255),
    ip_address VARCHAR(64),
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_school_live_rooms_tenant_date ON local_school_live_rooms(tenant_id, scheduled_date, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_live_rooms_branch_wing ON local_school_live_rooms(tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_live_part_room ON local_school_live_participants(tenant_id, room_id, role);
CREATE INDEX IF NOT EXISTS idx_pg_school_live_rec_tenant ON local_school_live_recordings(tenant_id, approval_status, created_at);
CREATE INDEX IF NOT EXISTS idx_pg_school_live_chat_room ON local_school_live_chat_logs(tenant_id, room_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pg_school_attendance_tenant_date ON local_school_attendance(tenant_id, date, student_id);

ALTER TABLE local_school_live_rooms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_live_rooms ON local_school_live_rooms;
CREATE POLICY isolate_tenant_live_rooms ON local_school_live_rooms
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_live_participants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_live_participants ON local_school_live_participants;
CREATE POLICY isolate_tenant_live_participants ON local_school_live_participants
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_live_recordings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_live_recordings ON local_school_live_recordings;
CREATE POLICY isolate_tenant_live_recordings ON local_school_live_recordings
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_live_chat_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_live_chat_logs ON local_school_live_chat_logs;
CREATE POLICY isolate_tenant_live_chat_logs ON local_school_live_chat_logs
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_live_policies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_live_policies ON local_school_live_policies;
CREATE POLICY isolate_tenant_live_policies ON local_school_live_policies
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_attendance ON local_school_attendance;
CREATE POLICY isolate_tenant_school_attendance ON local_school_attendance
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_audit ON local_school_audit_logs;
CREATE POLICY isolate_tenant_school_audit ON local_school_audit_logs
    USING (tenant_id = current_setting('app.current_tenant_id', true));

-- ===========================================================================
-- ZERO-TRUST AUTH, SESSIONS & RBAC (CLOUD POSTGRESQL PARITY WITH GO & NODE)
-- ===========================================================================

CREATE TABLE IF NOT EXISTS auth_users (
    id TEXT PRIMARY KEY,
    tenant_id TEXT,
    email TEXT NOT NULL UNIQUE,
    email_blind_idx TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('super_admin', 'client_admin', 'client_user', 'support', 'owner', 'principal', 'teacher', 'accountant', 'student', 'parent')),
    full_name TEXT DEFAULT '',
    school_role TEXT DEFAULT '',
    linked_entity_id TEXT DEFAULT '',
    linked_student_ids_json TEXT DEFAULT '[]',
    assigned_classes_json TEXT DEFAULT '[]',
    branch_id TEXT DEFAULT '',
    wing_id TEXT DEFAULT '',
    wing_scope_locked BOOLEAN NOT NULL DEFAULT FALSE,
    portal_user_id TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended', 'deleted', 'locked')),
    failed_login_count INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    last_login_at TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_auth_users_role ON auth_users(role);
CREATE INDEX IF NOT EXISTS idx_pg_auth_users_tenant_id ON auth_users(tenant_id);
CREATE INDEX IF NOT EXISTS idx_pg_auth_users_status ON auth_users(status);

CREATE TABLE IF NOT EXISTS local_school_parent_student_links (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
    parent_user_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    relation TEXT DEFAULT 'Parent/Guardian',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_id, parent_user_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_pg_school_ps_links_parent ON local_school_parent_student_links(tenant_id, parent_user_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_ps_links_student ON local_school_parent_student_links(tenant_id, student_id);
ALTER TABLE local_school_parent_student_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_ps_links ON local_school_parent_student_links;
CREATE POLICY isolate_tenant_school_ps_links ON local_school_parent_student_links
    USING (tenant_id = current_setting('app.current_tenant_id', true));

CREATE TABLE IF NOT EXISTS auth_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    session_hash TEXT NOT NULL UNIQUE,
    ip_address TEXT,
    user_agent TEXT,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_auth_sessions_user_id ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_pg_auth_sessions_expires_at ON auth_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_pg_auth_sessions_revoked_at ON auth_sessions(revoked_at);

CREATE TABLE IF NOT EXISTS auth_audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    tenant_id TEXT,
    email TEXT,
    action TEXT NOT NULL,
    details TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_auth_audit_logs_user_id ON auth_audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_pg_auth_audit_logs_tenant_id ON auth_audit_logs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_pg_auth_audit_logs_created_at ON auth_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS auth_password_reset_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    tenant_id TEXT,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rbac_roles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    scope TEXT NOT NULL DEFAULT 'tenant',
    inherits_from TEXT REFERENCES rbac_roles(id) ON DELETE SET NULL,
    created_by TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rbac_role_permissions (
    role_id TEXT NOT NULL REFERENCES rbac_roles(id) ON DELETE CASCADE,
    module_code TEXT NOT NULL,
    action_key TEXT NOT NULL CHECK (action_key IN ('view', 'create', 'edit', 'delete', 'approve', 'export', 'manage')),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    PRIMARY KEY (role_id, module_code, action_key)
);

CREATE TABLE IF NOT EXISTS rbac_user_roles (
    user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    role_id TEXT NOT NULL REFERENCES rbac_roles(id) ON DELETE CASCADE,
    scope TEXT NOT NULL DEFAULT 'tenant',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS rbac_audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_user_id TEXT REFERENCES auth_users(id) ON DELETE SET NULL,
    role_id TEXT REFERENCES rbac_roles(id) ON DELETE SET NULL,
    tenant_id TEXT,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_rbac_roles_status ON rbac_roles(status, is_system, name);
CREATE INDEX IF NOT EXISTS idx_pg_rbac_permissions_role ON rbac_role_permissions(role_id, module_code);
CREATE INDEX IF NOT EXISTS idx_pg_rbac_user_roles_user ON rbac_user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_pg_rbac_audit_created ON rbac_audit_logs(created_at DESC);

-- Node/Platform RBAC Mirror Tables
CREATE TABLE IF NOT EXISTS platform_rbac_permissions (
    module TEXT PRIMARY KEY,
    can_read INTEGER DEFAULT 1,
    can_write INTEGER DEFAULT 0,
    can_delete INTEGER DEFAULT 0,
    can_export INTEGER DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_rbac_users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role_id TEXT DEFAULT 'client_admin',
    status TEXT DEFAULT 'ACTIVE',
    assigned_at TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_audit_logs (
    id TEXT PRIMARY KEY,
    event_time TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL,
    tenant_id TEXT DEFAULT 'tenant-root-platform',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ===========================================================================
-- SCHOOL ERP CORE & MULTI-TENANT RLS TABLES (CLOUD POSTGRESQL)
-- ===========================================================================

CREATE TABLE IF NOT EXISTS local_school_workspaces (
    tenant_id VARCHAR(128) PRIMARY KEY,
    school_name TEXT DEFAULT '',
    payload_json TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_students (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    roll_no VARCHAR(128) NOT NULL,
    full_name TEXT NOT NULL,
    grade VARCHAR(128) NOT NULL,
    section VARCHAR(64) DEFAULT 'A',
    gender VARCHAR(32) DEFAULT 'Male',
    dob TEXT,
    student_bform TEXT,
    passport_no TEXT,
    nationality VARCHAR(128) DEFAULT 'Pakistani',
    blood_group VARCHAR(16) DEFAULT 'B+',
    guardian_name TEXT,
    guardian_relation VARCHAR(64) DEFAULT 'Father',
    guardian_cnic TEXT,
    guardian_occupation TEXT,
    guardian_email TEXT,
    phone TEXT,
    emergency_contact TEXT,
    address TEXT,
    previous_school TEXT,
    medical_conditions TEXT,
    fee_amount DOUBLE PRECISION DEFAULT 18000,
    due_bakaya DOUBLE PRECISION DEFAULT 0,
    fee_status VARCHAR(64) DEFAULT 'PENDING',
    attendance_rate VARCHAR(32) DEFAULT '96%',
    admission_date TEXT,
    status VARCHAR(64) DEFAULT 'ACTIVE',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_fees (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    challan_no VARCHAR(128) NOT NULL,
    student_id VARCHAR(128),
    student_name TEXT NOT NULL,
    roll_no VARCHAR(128) NOT NULL,
    grade VARCHAR(128) NOT NULL,
    month VARCHAR(64) NOT NULL,
    tuition DOUBLE PRECISION DEFAULT 0,
    lab_fee DOUBLE PRECISION DEFAULT 0,
    discount DOUBLE PRECISION DEFAULT 0,
    total DOUBLE PRECISION NOT NULL,
    status VARCHAR(64) DEFAULT 'PENDING',
    payment_mode VARCHAR(64),
    resource_reference TEXT,
    collected_by TEXT,
    collector_role VARCHAR(64) DEFAULT 'owner',
    due_date TEXT,
    paid_date TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_payment_gateways (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'ALL',
    wing_id VARCHAR(128) DEFAULT 'ALL',
    provider_key VARCHAR(128) NOT NULL,
    display_name TEXT NOT NULL,
    category VARCHAR(64) DEFAULT 'mobile_wallet',
    account_title TEXT,
    account_number TEXT,
    iban TEXT,
    raast_id TEXT,
    bank_name TEXT,
    branch_code TEXT,
    till_id TEXT,
    biller_code TEXT,
    merchant_id TEXT,
    merchant_secret_enc TEXT,
    integrity_salt_enc TEXT,
    webhook_url TEXT,
    fee_type VARCHAR(64) DEFAULT 'none',
    fee_value DOUBLE PRECISION DEFAULT 0,
    verification_mode VARCHAR(64) DEFAULT 'slip_review',
    instructions TEXT,
    allowed_portals_json TEXT DEFAULT '["owner","principal","accountant","student","parent"]',
    custom_fields_json TEXT DEFAULT '[]',
    is_enabled INTEGER DEFAULT 1,
    is_default INTEGER DEFAULT 0,
    sort_order INTEGER DEFAULT 10,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_gateway_settings (
    tenant_id VARCHAR(128) PRIMARY KEY,
    settings_json TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_payment_transactions (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    txn_ref VARCHAR(128) NOT NULL,
    challan_no VARCHAR(128),
    gateway_id VARCHAR(128) NOT NULL,
    gateway_name TEXT NOT NULL,
    provider_key VARCHAR(128) NOT NULL,
    student_id VARCHAR(128),
    student_name TEXT NOT NULL,
    roll_no VARCHAR(128),
    grade VARCHAR(128),
    guardian_name TEXT,
    payer_phone TEXT,
    payer_account_title TEXT,
    month VARCHAR(64),
    base_amount DOUBLE PRECISION NOT NULL,
    gateway_fee DOUBLE PRECISION DEFAULT 0,
    total_amount DOUBLE PRECISION NOT NULL,
    currency VARCHAR(16) DEFAULT 'PKR',
    status VARCHAR(64) DEFAULT 'PENDING_VERIFICATION',
    verification_mode VARCHAR(64) DEFAULT 'slip_review',
    proof_reference TEXT,
    proof_notes TEXT,
    proof_screenshot TEXT DEFAULT '',
    submitted_by_name TEXT,
    submitted_by_role VARCHAR(64) DEFAULT 'parent',
    verified_by TEXT,
    verified_at TEXT,
    rejection_reason TEXT,
    linked_fee_id VARCHAR(128),
    custom_fields_json TEXT DEFAULT '{}',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_school_students_tenant ON local_school_students(tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_fees_tenant ON local_school_fees(tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_pgw_tenant ON local_school_payment_gateways(tenant_id, provider_key);
CREATE INDEX IF NOT EXISTS idx_pg_school_ptx_tenant ON local_school_payment_transactions(tenant_id, status, created_at DESC);

ALTER TABLE local_school_workspaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_workspaces ON local_school_workspaces;
CREATE POLICY isolate_tenant_school_workspaces ON local_school_workspaces
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_students ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_students ON local_school_students;
CREATE POLICY isolate_tenant_school_students ON local_school_students
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_fees ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_fees ON local_school_fees;
CREATE POLICY isolate_tenant_school_fees ON local_school_fees
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_payment_gateways ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_pgw ON local_school_payment_gateways;
CREATE POLICY isolate_tenant_school_pgw ON local_school_payment_gateways
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_gateway_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_gw_settings ON local_school_gateway_settings;
CREATE POLICY isolate_tenant_school_gw_settings ON local_school_gateway_settings
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_payment_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_ptx ON local_school_payment_transactions;
CREATE POLICY isolate_tenant_school_ptx ON local_school_payment_transactions
    USING (tenant_id = current_setting('app.current_tenant_id', true));

-- ---------------------------------------------------------------------------
-- 10. SoftCodeSolution Platform Billing, Gateways, Checkout & Webhook Ledger
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_invoices (
    id VARCHAR(128) PRIMARY KEY,
    invoice_no VARCHAR(128) UNIQUE NOT NULL,
    tenant_id VARCHAR(128),
    transaction_id VARCHAR(128),
    client_name TEXT NOT NULL,
    customer_email TEXT,
    amount TEXT NOT NULL,
    currency VARCHAR(16) DEFAULT 'PKR',
    subtotal DOUBLE PRECISION DEFAULT 0,
    discount_amount DOUBLE PRECISION DEFAULT 0,
    coupon_code VARCHAR(64),
    tax_name VARCHAR(128),
    tax_rate DOUBLE PRECISION DEFAULT 0,
    tax_amount DOUBLE PRECISION DEFAULT 0,
    total_numeric DOUBLE PRECISION DEFAULT 0,
    status VARCHAR(64) DEFAULT 'PENDING',
    plan_name TEXT,
    billing_cycle VARCHAR(32) DEFAULT 'monthly',
    payment_method TEXT,
    issued_date TEXT,
    due_date TEXT,
    paid_at TEXT,
    line_items_json TEXT,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_inv_tenant ON platform_invoices(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_platform_inv_status ON platform_invoices(status);

CREATE TABLE IF NOT EXISTS platform_payment_gateways (
    id VARCHAR(64) PRIMARY KEY,
    name TEXT NOT NULL,
    gateway_type VARCHAR(64) NOT NULL,
    currency VARCHAR(64) NOT NULL,
    enabled INTEGER DEFAULT 1,
    test_mode INTEGER DEFAULT 1,
    config_json TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_transactions (
    id VARCHAR(128) PRIMARY KEY,
    invoice_number VARCHAR(128) UNIQUE NOT NULL,
    tenant_id VARCHAR(128),
    business_type VARCHAR(128),
    customer_name TEXT NOT NULL,
    customer_email TEXT,
    customer_phone TEXT,
    software_title TEXT NOT NULL,
    billing_cycle VARCHAR(32) DEFAULT 'monthly',
    currency VARCHAR(16) DEFAULT 'PKR',
    amount TEXT NOT NULL,
    amount_numeric DOUBLE PRECISION DEFAULT 0,
    gateway_id VARCHAR(64) NOT NULL,
    payment_method TEXT NOT NULL,
    status VARCHAR(64) DEFAULT 'PENDING_PAYMENT',
    slip_reference TEXT,
    rejection_reason TEXT,
    gateway_session_id TEXT,
    gateway_payment_intent TEXT,
    paid_at TEXT,
    metadata_json TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_tx_invoice ON platform_transactions(invoice_number);
CREATE INDEX IF NOT EXISTS idx_pg_platform_tx_session ON platform_transactions(gateway_session_id);
CREATE INDEX IF NOT EXISTS idx_pg_platform_tx_tenant ON platform_transactions(tenant_id);

CREATE TABLE IF NOT EXISTS platform_subscriptions (
    tenant_id VARCHAR(128) PRIMARY KEY,
    plan_id VARCHAR(128) DEFAULT 'enterprise',
    status VARCHAR(64) DEFAULT 'pending_payment',
    billing_cycle VARCHAR(32) DEFAULT 'yearly',
    amount DOUBLE PRECISION DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_webhook_events (
    event_id VARCHAR(255) PRIMARY KEY,
    provider VARCHAR(64) NOT NULL,
    txn_id VARCHAR(128),
    status VARCHAR(64) NOT NULL,
    payload_hash TEXT,
    processed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_wallets (
    tenant_id VARCHAR(128) PRIMARY KEY,
    balance DOUBLE PRECISION NOT NULL DEFAULT 0,
    currency VARCHAR(16) NOT NULL DEFAULT 'PKR',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_wallet_transactions (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL,
    txn_type VARCHAR(32) NOT NULL,
    amount DOUBLE PRECISION NOT NULL,
    balance_after DOUBLE PRECISION NOT NULL,
    currency VARCHAR(16) NOT NULL DEFAULT 'PKR',
    reference TEXT,
    created_by VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_wallet_tx_tenant ON platform_wallet_transactions(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_coupons (
    id VARCHAR(128) PRIMARY KEY,
    code VARCHAR(64) UNIQUE NOT NULL,
    type VARCHAR(32) NOT NULL DEFAULT 'percentage',
    value DOUBLE PRECISION NOT NULL DEFAULT 0,
    currency VARCHAR(16) NOT NULL DEFAULT 'PKR',
    max_uses INTEGER DEFAULT 0,
    current_uses INTEGER DEFAULT 0,
    min_amount DOUBLE PRECISION DEFAULT 0,
    applicable_plans TEXT,
    valid_from TEXT,
    valid_until TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    created_by VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_coupon_redemptions (
    id VARCHAR(128) PRIMARY KEY,
    coupon_id VARCHAR(128) NOT NULL,
    coupon_code VARCHAR(64) NOT NULL,
    tenant_id VARCHAR(128),
    invoice_number VARCHAR(128),
    discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
    redeemed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (coupon_code, tenant_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_coupon_red_tenant ON platform_coupon_redemptions(coupon_code, tenant_id);

CREATE TABLE IF NOT EXISTS platform_tax_rules (
    id VARCHAR(128) PRIMARY KEY,
    country VARCHAR(128) NOT NULL,
    state VARCHAR(128) NOT NULL DEFAULT 'All',
    tax_name VARCHAR(128) NOT NULL,
    tax_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (country, state, tax_name)
);

CREATE TABLE IF NOT EXISTS platform_notification_logs (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128),
    batch_id VARCHAR(128),
    channel VARCHAR(32) NOT NULL,
    target VARCHAR(64) NOT NULL,
    recipient TEXT NOT NULL,
    recipient_name TEXT,
    subject TEXT,
    message TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    provider VARCHAR(64),
    provider_message_id VARCHAR(255),
    error_message TEXT,
    category VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_notif_tenant ON platform_notification_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_platform_notif_msg ON platform_notification_logs(provider_message_id);

-- =============================================================================
-- STEP 6.1: SUPERADMIN LIVE OPS (WEBHOOKS, OTA RELEASES, RESTORE VERIFICATION)
-- =============================================================================
CREATE TABLE IF NOT EXISTS platform_webhooks (
    id VARCHAR(128) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    url TEXT NOT NULL,
    method VARCHAR(16) NOT NULL DEFAULT 'POST',
    topics_json TEXT NOT NULL DEFAULT '[]',
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    secret_key TEXT NOT NULL,
    total_deliveries INTEGER NOT NULL DEFAULT 0,
    successful_deliveries INTEGER NOT NULL DEFAULT 0,
    last_status_code INTEGER,
    last_delivered_at TIMESTAMP WITH TIME ZONE,
    created_by VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_webhooks_status ON platform_webhooks(status, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_webhook_deliveries (
    id VARCHAR(128) PRIMARY KEY,
    endpoint_id VARCHAR(128) NOT NULL,
    endpoint_name VARCHAR(255) NOT NULL,
    topic VARCHAR(128) NOT NULL,
    target_url TEXT NOT NULL,
    status_code INTEGER NOT NULL DEFAULT 0,
    ok BOOLEAN NOT NULL DEFAULT FALSE,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    request_payload TEXT,
    response_body TEXT,
    signature_header VARCHAR(128),
    attempt_number INTEGER NOT NULL DEFAULT 1,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_wh_deliv_ep ON platform_webhook_deliveries(endpoint_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_releases (
    id VARCHAR(128) PRIMARY KEY,
    version VARCHAR(64) NOT NULL UNIQUE,
    channel VARCHAR(32) NOT NULL DEFAULT 'stable',
    release_date VARCHAR(64) NOT NULL,
    sha256 VARCHAR(128),
    size_mb DOUBLE PRECISION NOT NULL DEFAULT 0,
    rollout_percentage INTEGER NOT NULL DEFAULT 0,
    changelog_json TEXT NOT NULL DEFAULT '[]',
    status VARCHAR(32) NOT NULL DEFAULT 'STAGED',
    deployed_by VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_releases_channel ON platform_releases(channel, status, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_backup_verifications (
    id VARCHAR(128) PRIMARY KEY,
    backup_id VARCHAR(128),
    status VARCHAR(32) NOT NULL,
    integrity_check TEXT NOT NULL,
    table_count INTEGER NOT NULL DEFAULT 0,
    row_sample_count INTEGER NOT NULL DEFAULT 0,
    sha256 VARCHAR(128),
    size_bytes BIGINT NOT NULL DEFAULT 0,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    verified_by VARCHAR(128),
    verified_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_backup_verif_time ON platform_backup_verifications(verified_at DESC);

-- =============================================================================
-- STEP S1: SCHOOL-ONLY LAUNCH MODE (NON-DESTRUCTIVE BUSINESS CATALOG FLAGS)
-- =============================================================================
CREATE TABLE IF NOT EXISTS platform_business_types (
    id VARCHAR(128) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    module_category VARCHAR(128) NOT NULL,
    pricing_weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    launch_status VARCHAR(32) NOT NULL DEFAULT 'coming_soon' CHECK (launch_status IN ('live', 'coming_soon', 'hidden')),
    is_public_visible BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by VARCHAR(128),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_platform_biz_types_launch ON platform_business_types(launch_status, is_public_visible, sort_order);