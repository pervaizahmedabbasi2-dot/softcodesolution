-- ===========================================================================
-- SCHOOL LIVE CLASSES & REMOTE SCHOOL POSTGRESQL SCHEMA (WITH RLS)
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

CREATE INDEX IF NOT EXISTS idx_pg_school_live_rooms_tenant_date ON local_school_live_rooms(tenant_id, scheduled_date, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_live_rooms_branch_wing ON local_school_live_rooms(tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_live_part_room ON local_school_live_participants(tenant_id, room_id, role);
CREATE INDEX IF NOT EXISTS idx_pg_school_live_rec_tenant ON local_school_live_recordings(tenant_id, approval_status, created_at);
CREATE INDEX IF NOT EXISTS idx_pg_school_live_chat_room ON local_school_live_chat_logs(tenant_id, room_id, created_at);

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

CREATE TABLE IF NOT EXISTS local_school_hardware_devices (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(64) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(64) DEFAULT 'WNG-LHR-SR',
    device_name VARCHAR(255) NOT NULL,
    device_type VARCHAR(64) NOT NULL,
    connection_mode VARCHAR(64) DEFAULT 'webhook_push',
    host_or_endpoint TEXT DEFAULT '',
    gate_name VARCHAR(128) DEFAULT 'Main Gate 01',
    device_secret_hash VARCHAR(128) NOT NULL,
    status VARCHAR(32) DEFAULT 'ACTIVE',
    last_heartbeat_at VARCHAR(64) DEFAULT '',
    last_punch_at VARCHAR(64) DEFAULT '',
    punch_count INTEGER DEFAULT 0,
    is_synced INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_school_hw_devices_tenant ON local_school_hardware_devices(tenant_id, branch_id, status);

ALTER TABLE local_school_hardware_devices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_hw_devices ON local_school_hardware_devices;
CREATE POLICY isolate_tenant_hw_devices ON local_school_hardware_devices
    USING (tenant_id = current_setting('app.current_tenant_id', true));
