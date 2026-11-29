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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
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
    storage_provider VARCHAR(64) DEFAULT 'local_vault',
    approval_status VARCHAR(32) DEFAULT 'pending',
    approved_by VARCHAR(255) DEFAULT '',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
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
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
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