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

CREATE TABLE IF NOT EXISTS local_school_workspaces (
    tenant_id VARCHAR(128) PRIMARY KEY,
    school_name TEXT DEFAULT '',
    payload_json TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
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
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_gateway_settings (
    tenant_id VARCHAR(128) PRIMARY KEY,
    settings_json TEXT NOT NULL,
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
    provider_session_id VARCHAR(255) DEFAULT '',
    checkout_url TEXT DEFAULT '',
    checkout_mode VARCHAR(64) DEFAULT 'manual_slip',
    custom_fields_json TEXT DEFAULT '{}',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_webhook_events (
    event_id VARCHAR(255) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    provider_key VARCHAR(128) NOT NULL,
    txn_id VARCHAR(128) DEFAULT '',
    txn_ref VARCHAR(128) DEFAULT '',
    event_status VARCHAR(64) DEFAULT '',
    amount DOUBLE PRECISION DEFAULT 0,
    processed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_school_pg_txns_session ON local_school_payment_transactions(tenant_id, provider_session_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_pg_webhooks_tenant ON local_school_webhook_events(tenant_id, provider_key, processed_at);

ALTER TABLE local_school_workspaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_workspaces ON local_school_workspaces;
CREATE POLICY isolate_tenant_school_workspaces ON local_school_workspaces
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

ALTER TABLE local_school_webhook_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_webhook_events ON local_school_webhook_events;
CREATE POLICY isolate_tenant_school_webhook_events ON local_school_webhook_events
    USING (tenant_id = current_setting('app.current_tenant_id', true));

CREATE TABLE IF NOT EXISTS local_school_parent_student_links (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    parent_user_id VARCHAR(128) NOT NULL,
    student_id VARCHAR(128) NOT NULL,
    relation VARCHAR(64) DEFAULT 'Parent/Guardian',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_id, parent_user_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_pg_school_ps_links_parent_school ON local_school_parent_student_links(tenant_id, parent_user_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_ps_links_student_school ON local_school_parent_student_links(tenant_id, student_id);

ALTER TABLE local_school_parent_student_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_ps_links ON local_school_parent_student_links;
CREATE POLICY isolate_tenant_school_ps_links ON local_school_parent_student_links
    USING (tenant_id = current_setting('app.current_tenant_id', true));

-- Step 3.3: Normalized School Workspace Tables (PostgreSQL + RLS parity)
CREATE TABLE IF NOT EXISTS local_school_timetables (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    period VARCHAR(64) DEFAULT '',
    time_slot VARCHAR(64) DEFAULT '',
    day_of_week VARCHAR(32) DEFAULT 'Monday',
    subject VARCHAR(255) NOT NULL DEFAULT '',
    teacher_id VARCHAR(128) DEFAULT '',
    teacher_name VARCHAR(255) DEFAULT '',
    room VARCHAR(128) DEFAULT '',
    grade VARCHAR(128) DEFAULT '',
    section VARCHAR(64) DEFAULT '',
    topic TEXT DEFAULT '',
    delivery_mode VARCHAR(32) DEFAULT 'auto',
    last_held_date VARCHAR(64) DEFAULT '',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_transport_routes (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    route_name VARCHAR(255) NOT NULL DEFAULT '',
    vehicle_no VARCHAR(128) DEFAULT '',
    driver_name VARCHAR(255) DEFAULT '',
    driver_phone VARCHAR(64) DEFAULT '',
    monthly_fee DOUBLE PRECISION DEFAULT 0,
    capacity INTEGER DEFAULT 0,
    enrolled_students INTEGER DEFAULT 0,
    status VARCHAR(32) DEFAULT 'Active',
    notes TEXT DEFAULT '',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_library_books (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    isbn VARCHAR(64) DEFAULT '',
    title VARCHAR(255) NOT NULL DEFAULT '',
    author VARCHAR(255) DEFAULT '',
    category VARCHAR(128) DEFAULT 'General',
    genre VARCHAR(128) DEFAULT '',
    subject VARCHAR(128) DEFAULT '',
    academic_grade_level VARCHAR(128) DEFAULT '',
    tags_json TEXT DEFAULT '[]',
    total_copies INTEGER DEFAULT 1,
    available_copies INTEGER DEFAULT 1,
    rack_no VARCHAR(64) DEFAULT '',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_library_circulation (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    issue_no VARCHAR(128) DEFAULT '',
    book_id VARCHAR(128) NOT NULL DEFAULT '',
    book_title VARCHAR(255) DEFAULT '',
    isbn VARCHAR(64) DEFAULT '',
    borrower_type VARCHAR(32) DEFAULT 'Student',
    borrower_name VARCHAR(255) NOT NULL DEFAULT '',
    borrower_id VARCHAR(128) DEFAULT '',
    grade_or_dept VARCHAR(128) DEFAULT '',
    issue_date VARCHAR(64) DEFAULT '',
    due_date VARCHAR(64) DEFAULT '',
    return_date VARCHAR(64) DEFAULT '',
    status VARCHAR(32) DEFAULT 'Issued',
    overdue_days INTEGER DEFAULT 0,
    fine_amount DOUBLE PRECISION DEFAULT 0,
    condition_notes TEXT DEFAULT '',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_hostel_rooms (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    room_no VARCHAR(64) NOT NULL DEFAULT '',
    floor VARCHAR(64) DEFAULT '',
    capacity INTEGER DEFAULT 0,
    occupied INTEGER DEFAULT 0,
    warden VARCHAR(255) DEFAULT '',
    phone VARCHAR(64) DEFAULT '',
    mess_fee DOUBLE PRECISION DEFAULT 0,
    status VARCHAR(32) DEFAULT 'Available',
    resident_students_json TEXT DEFAULT '[]',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_payroll (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    staff_id VARCHAR(128) DEFAULT '',
    staff_name VARCHAR(255) NOT NULL DEFAULT '',
    role_title VARCHAR(128) DEFAULT '',
    month VARCHAR(64) NOT NULL DEFAULT '',
    base_salary DOUBLE PRECISION DEFAULT 0,
    allowances DOUBLE PRECISION DEFAULT 0,
    deductions DOUBLE PRECISION DEFAULT 0,
    net_payable DOUBLE PRECISION DEFAULT 0,
    status VARCHAR(32) DEFAULT 'Processing',
    payment_method VARCHAR(64) DEFAULT 'Bank Transfer',
    disbursed_date VARCHAR(64) DEFAULT '',
    notes TEXT DEFAULT '',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_alumni (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    name VARCHAR(255) NOT NULL DEFAULT '',
    roll_no VARCHAR(64) DEFAULT '',
    batch_year VARCHAR(32) DEFAULT '',
    matric_class VARCHAR(128) DEFAULT '',
    slc_number VARCHAR(128) DEFAULT '',
    institute VARCHAR(255) DEFAULT '',
    phone VARCHAR(64) DEFAULT '',
    email VARCHAR(255) DEFAULT '',
    achievements TEXT DEFAULT '',
    gpa VARCHAR(32) DEFAULT '',
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_pg_school_timetables_scope ON local_school_timetables(tenant_id, branch_id, wing_id, grade, day_of_week);
CREATE INDEX IF NOT EXISTS idx_pg_school_transport_scope ON local_school_transport_routes(tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_lib_books_scope ON local_school_library_books(tenant_id, branch_id, wing_id, category);
CREATE INDEX IF NOT EXISTS idx_pg_school_lib_circ_scope ON local_school_library_circulation(tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_lib_circ_borrower ON local_school_library_circulation(tenant_id, borrower_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_hostel_scope ON local_school_hostel_rooms(tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_payroll_scope ON local_school_payroll(tenant_id, branch_id, wing_id, month, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_payroll_staff ON local_school_payroll(tenant_id, staff_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_alumni_scope ON local_school_alumni(tenant_id, branch_id, wing_id, batch_year);

ALTER TABLE local_school_timetables ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_timetables ON local_school_timetables;
CREATE POLICY isolate_tenant_school_timetables ON local_school_timetables
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_transport_routes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_transport_routes ON local_school_transport_routes;
CREATE POLICY isolate_tenant_school_transport_routes ON local_school_transport_routes
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_library_books ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_library_books ON local_school_library_books;
CREATE POLICY isolate_tenant_school_library_books ON local_school_library_books
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_library_circulation ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_library_circulation ON local_school_library_circulation;
CREATE POLICY isolate_tenant_school_library_circulation ON local_school_library_circulation
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_hostel_rooms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_hostel_rooms ON local_school_hostel_rooms;
CREATE POLICY isolate_tenant_school_hostel_rooms ON local_school_hostel_rooms
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_payroll ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_payroll ON local_school_payroll;
CREATE POLICY isolate_tenant_school_payroll ON local_school_payroll
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_alumni ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_alumni ON local_school_alumni;
CREATE POLICY isolate_tenant_school_alumni ON local_school_alumni
    USING (tenant_id = current_setting('app.current_tenant_id', true));

-- Step 3.4: Academic Year Rollover & Automated Fee-Defaulter Reminders (PostgreSQL + RLS parity)
CREATE TABLE IF NOT EXISTS local_school_promotion_batches (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    from_session VARCHAR(64) NOT NULL DEFAULT '',
    to_session VARCHAR(64) NOT NULL DEFAULT '',
    from_grade VARCHAR(128) DEFAULT '',
    to_grade VARCHAR(128) DEFAULT '',
    to_section VARCHAR(64) DEFAULT '',
    action VARCHAR(32) NOT NULL DEFAULT 'promote',
    carry_forward_dues INTEGER DEFAULT 1,
    students_count INTEGER DEFAULT 0,
    total_carried_due DOUBLE PRECISION DEFAULT 0,
    graduated_count INTEGER DEFAULT 0,
    executed_by VARCHAR(255) DEFAULT 'School Owner',
    executed_by_role VARCHAR(64) DEFAULT 'owner',
    notes TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_promotion_logs (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    batch_id VARCHAR(128) NOT NULL,
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    student_id VARCHAR(128) NOT NULL,
    roll_no VARCHAR(64) DEFAULT '',
    student_name VARCHAR(255) DEFAULT '',
    from_grade VARCHAR(128) DEFAULT '',
    from_section VARCHAR(64) DEFAULT '',
    to_grade VARCHAR(128) DEFAULT '',
    to_section VARCHAR(64) DEFAULT '',
    action VARCHAR(32) NOT NULL DEFAULT 'promote',
    previous_due_bakaya DOUBLE PRECISION DEFAULT 0,
    unpaid_fees_added DOUBLE PRECISION DEFAULT 0,
    carried_due_bakaya DOUBLE PRECISION DEFAULT 0,
    previous_fee_amount DOUBLE PRECISION DEFAULT 0,
    new_fee_amount DOUBLE PRECISION DEFAULT 0,
    alumni_id VARCHAR(128) DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_fee_reminder_schedules (
    tenant_id VARCHAR(128) PRIMARY KEY,
    branch_id VARCHAR(128) NOT NULL DEFAULT 'ALL',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'ALL',
    enabled INTEGER DEFAULT 0,
    channel VARCHAR(32) NOT NULL DEFAULT 'WHATSAPP',
    day_of_month INTEGER DEFAULT 10,
    min_due_amount DOUBLE PRECISION DEFAULT 1,
    cooldown_days INTEGER DEFAULT 7,
    message_template TEXT DEFAULT '',
    last_run_at VARCHAR(64) DEFAULT '',
    last_run_summary_json TEXT DEFAULT '{}',
    updated_by VARCHAR(255) DEFAULT 'School Owner',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_fee_reminder_logs (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    batch_id VARCHAR(128) NOT NULL,
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    student_id VARCHAR(128) NOT NULL,
    roll_no VARCHAR(64) DEFAULT '',
    student_name VARCHAR(255) DEFAULT '',
    grade VARCHAR(128) DEFAULT '',
    recipient VARCHAR(255) DEFAULT '',
    channel VARCHAR(32) NOT NULL DEFAULT 'WHATSAPP',
    due_amount DOUBLE PRECISION DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'FAILED',
    provider VARCHAR(64) DEFAULT '',
    provider_message_id VARCHAR(255) DEFAULT '',
    error_code VARCHAR(64) DEFAULT '',
    error_message TEXT DEFAULT '',
    triggered_by VARCHAR(255) DEFAULT 'School Owner',
    triggered_by_role VARCHAR(64) DEFAULT 'owner',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_pg_school_promo_batches_tenant ON local_school_promotion_batches(tenant_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_school_promo_logs_batch ON local_school_promotion_logs(tenant_id, batch_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_fee_rem_logs_tenant ON local_school_fee_reminder_logs(tenant_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_school_fee_rem_logs_student ON local_school_fee_reminder_logs(tenant_id, student_id, status, created_at DESC);

ALTER TABLE local_school_promotion_batches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_promo_batches ON local_school_promotion_batches;
CREATE POLICY isolate_tenant_school_promo_batches ON local_school_promotion_batches
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_promotion_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_promo_logs ON local_school_promotion_logs;
CREATE POLICY isolate_tenant_school_promo_logs ON local_school_promotion_logs
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_fee_reminder_schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_fee_rem_sched ON local_school_fee_reminder_schedules;
CREATE POLICY isolate_tenant_school_fee_rem_sched ON local_school_fee_reminder_schedules
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_fee_reminder_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_fee_rem_logs ON local_school_fee_reminder_logs;
CREATE POLICY isolate_tenant_school_fee_rem_logs ON local_school_fee_reminder_logs
    USING (tenant_id = current_setting('app.current_tenant_id', true));

-- ===========================================================================
-- STEP S4: FULL SCHOOL ERP POSTGRESQL RLS PARITY & HYBRID SYNC TABLES
-- ===========================================================================

CREATE TABLE IF NOT EXISTS local_school_branches (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    code VARCHAR(64) NOT NULL,
    name TEXT NOT NULL,
    city TEXT,
    address TEXT,
    phone TEXT,
    principal_name TEXT,
    accountant_name TEXT,
    established_year VARCHAR(32),
    status VARCHAR(32) DEFAULT 'ACTIVE',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_wings (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL,
    code VARCHAR(64) NOT NULL,
    name TEXT NOT NULL,
    wing_type VARCHAR(64) DEFAULT 'General',
    grade_range TEXT,
    head_name TEXT,
    status VARCHAR(32) DEFAULT 'ACTIVE',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_staff (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    emp_code VARCHAR(128) NOT NULL,
    name TEXT NOT NULL,
    father_name TEXT,
    cnic TEXT,
    passport_no TEXT,
    nationality VARCHAR(128) DEFAULT 'Pakistani',
    gender VARCHAR(32) DEFAULT 'Male',
    dob TEXT,
    blood_group VARCHAR(16) DEFAULT 'B+',
    role_title TEXT NOT NULL,
    department TEXT DEFAULT 'Administration',
    phone TEXT,
    emergency_contact TEXT,
    address TEXT,
    shift TEXT DEFAULT 'Morning (07:30 AM - 03:00 PM)',
    status VARCHAR(32) DEFAULT 'ACTIVE',
    attendance_status VARCHAR(32) DEFAULT 'Absent',
    face_enrolled INTEGER DEFAULT 0,
    fingerprint_enrolled INTEGER DEFAULT 0,
    lite_enabled INTEGER DEFAULT 1,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_principals (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    emp_code VARCHAR(128) NOT NULL,
    name TEXT NOT NULL,
    father_name TEXT,
    cnic TEXT,
    passport_no TEXT,
    nationality VARCHAR(128) DEFAULT 'Pakistani',
    gender VARCHAR(32) DEFAULT 'Male',
    dob TEXT,
    blood_group VARCHAR(16) DEFAULT 'O+',
    role_title TEXT NOT NULL,
    department TEXT DEFAULT 'Executive Directorate',
    phone TEXT,
    emergency_contact TEXT,
    email TEXT,
    address TEXT,
    shift TEXT DEFAULT 'Full Day (07:30 AM - 04:00 PM)',
    status VARCHAR(32) DEFAULT 'ACTIVE',
    attendance_status VARCHAR(32) DEFAULT 'Absent',
    face_enrolled INTEGER DEFAULT 0,
    fingerprint_enrolled INTEGER DEFAULT 0,
    lite_enabled INTEGER DEFAULT 1,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_teachers (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    emp_code VARCHAR(128) NOT NULL,
    name TEXT NOT NULL,
    father_name TEXT,
    designation TEXT NOT NULL,
    department TEXT NOT NULL,
    subject TEXT,
    qualification TEXT,
    classes TEXT,
    incharge_class TEXT,
    gender VARCHAR(32) DEFAULT 'Male',
    dob TEXT,
    blood_group VARCHAR(16) DEFAULT 'B+',
    cnic TEXT,
    passport_no TEXT,
    nationality VARCHAR(128) DEFAULT 'Pakistani',
    phone TEXT NOT NULL,
    emergency_contact TEXT,
    email TEXT,
    address TEXT,
    salary TEXT NOT NULL,
    basic_salary DOUBLE PRECISION DEFAULT 0,
    salary_status VARCHAR(64) DEFAULT 'Pending',
    last_salary_month VARCHAR(64),
    status VARCHAR(32) DEFAULT 'ACTIVE',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_face_profiles (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    member_id VARCHAR(128) NOT NULL,
    member_category VARCHAR(64) NOT NULL,
    member_name TEXT NOT NULL,
    member_code VARCHAR(128),
    grade_or_dept TEXT,
    face_descriptor_json TEXT NOT NULL,
    face_photo_data TEXT,
    face_hash TEXT NOT NULL,
    quality_score DOUBLE PRECISION DEFAULT 92,
    lite_enabled INTEGER DEFAULT 1,
    enrolled_by VARCHAR(128) DEFAULT 'owner',
    enrolled_at TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_fingerprint_profiles (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    member_id VARCHAR(128) NOT NULL,
    member_category VARCHAR(64) NOT NULL,
    member_name TEXT NOT NULL,
    member_code VARCHAR(128),
    grade_or_dept TEXT,
    finger_label VARCHAR(64) DEFAULT 'Right Index',
    scanner_type VARCHAR(64) DEFAULT 'device_webauthn',
    credential_id TEXT,
    public_key_spki TEXT,
    device_user_pin TEXT DEFAULT '',
    rfid_uid TEXT DEFAULT '',
    hardware_device_id TEXT DEFAULT '',
    fingerprint_descriptor_json TEXT NOT NULL DEFAULT '[]',
    fingerprint_preview_data TEXT,
    fingerprint_hash TEXT NOT NULL,
    quality_score DOUBLE PRECISION DEFAULT 95,
    lite_enabled INTEGER DEFAULT 1,
    enrolled_by VARCHAR(128) DEFAULT 'owner',
    enrolled_at TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_attendance_policy (
    tenant_id VARCHAR(128) PRIMARY KEY,
    policy_json TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_exams (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    exam_code VARCHAR(128) NOT NULL,
    title TEXT NOT NULL,
    grade VARCHAR(128) NOT NULL,
    subject TEXT NOT NULL,
    total_marks DOUBLE PRECISION NOT NULL,
    passing_marks DOUBLE PRECISION NOT NULL,
    exam_date TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_results (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    exam_id VARCHAR(128) NOT NULL,
    student_id VARCHAR(128) NOT NULL,
    roll_no VARCHAR(128) NOT NULL,
    student_name TEXT NOT NULL,
    grade VARCHAR(128) NOT NULL,
    subject TEXT NOT NULL,
    marks_obtained DOUBLE PRECISION NOT NULL,
    total_marks DOUBLE PRECISION NOT NULL,
    percentage DOUBLE PRECISION NOT NULL,
    grade_letter VARCHAR(32) NOT NULL,
    remarks TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_admissions (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    applicant TEXT NOT NULL,
    applied_for TEXT NOT NULL,
    section VARCHAR(64) DEFAULT 'A',
    roll_no VARCHAR(128),
    father_name TEXT NOT NULL,
    relation VARCHAR(64) DEFAULT 'Father',
    father_cnic TEXT,
    student_bform TEXT,
    dob TEXT,
    gender VARCHAR(32) DEFAULT 'Male',
    blood_group VARCHAR(16) DEFAULT 'B+',
    phone TEXT NOT NULL,
    email TEXT,
    father_occupation TEXT,
    address TEXT,
    previous_school TEXT,
    emergency_contact TEXT,
    medical_notes TEXT,
    admission_fee DOUBLE PRECISION DEFAULT 25000,
    tuition_fee DOUBLE PRECISION DEFAULT 18000,
    discount DOUBLE PRECISION DEFAULT 0,
    initial_payment_status VARCHAR(64) DEFAULT 'Paid',
    score TEXT,
    status VARCHAR(64) DEFAULT 'Pending',
    source TEXT DEFAULT 'School Office Direct',
    decision_remarks TEXT,
    date TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_homework (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    grade VARCHAR(128) NOT NULL,
    section VARCHAR(128) DEFAULT 'All Sections',
    chapter_topic TEXT,
    assigned_date TEXT,
    due_date TEXT,
    due_time TEXT DEFAULT '11:59 PM',
    submission_mode TEXT DEFAULT 'Online Upload + Written',
    priority VARCHAR(32) DEFAULT 'Normal',
    estimated_minutes INTEGER DEFAULT 30,
    external_link TEXT,
    description TEXT NOT NULL,
    teacher_name TEXT,
    teacher_id VARCHAR(128),
    attachment_name TEXT,
    attachment_type TEXT,
    attachment_data TEXT,
    resource_kind VARCHAR(64) DEFAULT 'Homework',
    max_marks DOUBLE PRECISION DEFAULT 10,
    status VARCHAR(32) DEFAULT 'Active',
    submissions_count INTEGER DEFAULT 0,
    total_count INTEGER DEFAULT 30,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_homework_submissions (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    homework_id VARCHAR(128) NOT NULL,
    student_id VARCHAR(128) NOT NULL,
    roll_no VARCHAR(128),
    student_name TEXT NOT NULL,
    grade VARCHAR(128),
    answer_text TEXT,
    attachment_name TEXT,
    attachment_type TEXT,
    attachment_data TEXT,
    external_link TEXT,
    status VARCHAR(64) DEFAULT 'Submitted',
    marks_obtained DOUBLE PRECISION,
    max_marks DOUBLE PRECISION DEFAULT 10,
    teacher_remarks TEXT,
    reviewed_by TEXT,
    reviewed_at TEXT,
    submitted_at TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_study_materials (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    grade VARCHAR(128) NOT NULL,
    material_type VARCHAR(64) DEFAULT 'Class Notes',
    description TEXT,
    attachment_name TEXT,
    attachment_type TEXT,
    attachment_data TEXT,
    external_url TEXT,
    file_size TEXT,
    uploaded_by TEXT,
    teacher_id VARCHAR(128),
    downloads_count INTEGER DEFAULT 0,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_messages (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    sender TEXT NOT NULL,
    sender_role VARCHAR(64) DEFAULT 'parent',
    recipient TEXT NOT NULL,
    child_id VARCHAR(128),
    student_name TEXT,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    date TEXT,
    reply TEXT,
    reply_by TEXT,
    reply_date TEXT,
    status VARCHAR(32) DEFAULT 'Open',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_leaves (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    child_id VARCHAR(128) NOT NULL,
    child_name TEXT NOT NULL,
    from_date TEXT NOT NULL,
    to_date TEXT NOT NULL,
    reason TEXT NOT NULL,
    status VARCHAR(64) DEFAULT 'Pending Review',
    submitted_date TEXT,
    leave_type VARCHAR(64) DEFAULT 'Student Leave',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_concessions (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    student_id VARCHAR(128),
    student_name TEXT NOT NULL,
    roll_no VARCHAR(128),
    grade VARCHAR(128) NOT NULL,
    guardian_name TEXT,
    guardian_occupation TEXT,
    guardian_income TEXT,
    regular_fee DOUBLE PRECISION DEFAULT 0,
    revised_fee DOUBLE PRECISION DEFAULT 0,
    requested_discount TEXT,
    category TEXT,
    reason TEXT,
    status VARCHAR(64) DEFAULT 'Pending Review',
    approved_by TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_complaints (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    parent_name TEXT NOT NULL,
    student_name TEXT NOT NULL,
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    priority VARCHAR(32) DEFAULT 'Routine',
    assigned_incharge TEXT,
    investigation_notes TEXT,
    status VARCHAR(64) DEFAULT 'In Progress',
    date TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_lesson_plans (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    teacher_id VARCHAR(128),
    teacher_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    grade VARCHAR(128) NOT NULL,
    topic TEXT NOT NULL,
    objective TEXT,
    date TEXT,
    period TEXT,
    teaching_aids TEXT,
    homework_assigned TEXT,
    status VARCHAR(64) DEFAULT 'Planned',
    moderator_notes TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_substitutions (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    absent_teacher TEXT NOT NULL,
    substitute_teacher TEXT NOT NULL,
    grade VARCHAR(128) NOT NULL,
    subject TEXT NOT NULL,
    period VARCHAR(64) NOT NULL,
    date TEXT,
    notes TEXT,
    status VARCHAR(64) DEFAULT 'Confirmed Cover',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_reconciliation (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    date TEXT NOT NULL,
    counter_cash DOUBLE PRECISION DEFAULT 0,
    bank_meezan DOUBLE PRECISION DEFAULT 0,
    bank_hbl DOUBLE PRECISION DEFAULT 0,
    online_digital DOUBLE PRECISION DEFAULT 0,
    total_billed DOUBLE PRECISION DEFAULT 0,
    actual_collected DOUBLE PRECISION DEFAULT 0,
    variance_amount DOUBLE PRECISION DEFAULT 0,
    status VARCHAR(64) DEFAULT 'Balanced & Cleared',
    cashier_name TEXT,
    verified_by_auditor TEXT,
    submitted_by_role VARCHAR(64) DEFAULT 'accountant',
    principal_collected DOUBLE PRECISION DEFAULT 0,
    accountant_collected DOUBLE PRECISION DEFAULT 0,
    online_collected DOUBLE PRECISION DEFAULT 0,
    opening_vault_cash DOUBLE PRECISION DEFAULT 0,
    petty_expenses DOUBLE PRECISION DEFAULT 0,
    closing_vault_cash DOUBLE PRECISION DEFAULT 0,
    bank_deposit_slip_no TEXT,
    owner_approval_status VARCHAR(64) DEFAULT 'Pending Owner Review',
    owner_remarks TEXT,
    approved_by TEXT,
    approved_at TEXT,
    notes TEXT,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_petty_vouchers (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    voucher_no VARCHAR(128) NOT NULL,
    date TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    amount DOUBLE PRECISION NOT NULL,
    paid_to TEXT,
    recorded_by TEXT,
    collector_role VARCHAR(64) DEFAULT 'accountant',
    closing_id VARCHAR(128),
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_print_verifications (
    id VARCHAR(128) PRIMARY KEY,
    print_id VARCHAR(128) NOT NULL UNIQUE,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    doc_type VARCHAR(64) NOT NULL,
    doc_label TEXT NOT NULL,
    table_id VARCHAR(128) DEFAULT '',
    table_title TEXT DEFAULT '',
    portal_tab VARCHAR(64) DEFAULT '',
    sub_tab VARCHAR(64) DEFAULT '',
    row_key VARCHAR(128) DEFAULT '',
    row_label TEXT DEFAULT '',
    subject_name TEXT DEFAULT '',
    roll_or_code VARCHAR(128) DEFAULT '',
    amount_pkr DOUBLE PRECISION DEFAULT 0,
    status_snapshot VARCHAR(64) DEFAULT 'ACTIVE',
    generated_by TEXT DEFAULT 'School Owner',
    generated_by_role VARCHAR(64) DEFAULT 'owner',
    payload_json TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    hmac_sig TEXT NOT NULL,
    pq_sig TEXT DEFAULT '',
    pq_alg VARCHAR(64) DEFAULT 'ML-DSA-87',
    ed25519_sig TEXT DEFAULT '',
    slh_dsa_sig TEXT DEFAULT '',
    qr_token TEXT NOT NULL,
    status VARCHAR(32) DEFAULT 'ACTIVE',
    revoke_reason TEXT DEFAULT '',
    revoked_by TEXT DEFAULT '',
    revoked_at TEXT DEFAULT '',
    scan_count INTEGER DEFAULT 0,
    first_scanned_at TEXT DEFAULT '',
    last_scanned_at TEXT DEFAULT '',
    last_scanned_by TEXT DEFAULT '',
    printed_at TEXT NOT NULL,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_qr_scan_logs (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) DEFAULT 'WNG-LHR-SR',
    print_id VARCHAR(128) DEFAULT '',
    scanned_code TEXT NOT NULL,
    scan_source VARCHAR(32) DEFAULT 'camera',
    verdict VARCHAR(64) NOT NULL,
    is_real INTEGER DEFAULT 0,
    reason TEXT DEFAULT '',
    doc_type VARCHAR(64) DEFAULT '',
    table_id VARCHAR(128) DEFAULT '',
    table_title TEXT DEFAULT '',
    row_key VARCHAR(128) DEFAULT '',
    subject_name TEXT DEFAULT '',
    generated_by TEXT DEFAULT '',
    generated_by_role VARCHAR(64) DEFAULT '',
    scanned_by TEXT DEFAULT 'School Owner',
    scanned_by_role VARCHAR(64) DEFAULT 'owner',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_qr_scanner_access (
    tenant_id VARCHAR(128) PRIMARY KEY,
    policy_json TEXT NOT NULL,
    updated_by TEXT DEFAULT 'School Owner',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Enable RLS across all extended School ERP PostgreSQL tables
ALTER TABLE local_school_branches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_branches ON local_school_branches;
CREATE POLICY isolate_tenant_school_branches ON local_school_branches
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_wings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_wings ON local_school_wings;
CREATE POLICY isolate_tenant_school_wings ON local_school_wings
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_staff ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_staff ON local_school_staff;
CREATE POLICY isolate_tenant_school_staff ON local_school_staff
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_principals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_principals ON local_school_principals;
CREATE POLICY isolate_tenant_school_principals ON local_school_principals
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_teachers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_teachers ON local_school_teachers;
CREATE POLICY isolate_tenant_school_teachers ON local_school_teachers
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_face_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_face_profiles ON local_school_face_profiles;
CREATE POLICY isolate_tenant_school_face_profiles ON local_school_face_profiles
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_fingerprint_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_fp_profiles ON local_school_fingerprint_profiles;
CREATE POLICY isolate_tenant_school_fp_profiles ON local_school_fingerprint_profiles
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_attendance_policy ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_att_policy ON local_school_attendance_policy;
CREATE POLICY isolate_tenant_school_att_policy ON local_school_attendance_policy
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_exams ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_exams ON local_school_exams;
CREATE POLICY isolate_tenant_school_exams ON local_school_exams
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_results ON local_school_results;
CREATE POLICY isolate_tenant_school_results ON local_school_results
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_admissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_admissions ON local_school_admissions;
CREATE POLICY isolate_tenant_school_admissions ON local_school_admissions
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_homework ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_homework ON local_school_homework;
CREATE POLICY isolate_tenant_school_homework ON local_school_homework
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_homework_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_hw_subs ON local_school_homework_submissions;
CREATE POLICY isolate_tenant_school_hw_subs ON local_school_homework_submissions
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_study_materials ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_materials ON local_school_study_materials;
CREATE POLICY isolate_tenant_school_materials ON local_school_study_materials
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_messages ON local_school_messages;
CREATE POLICY isolate_tenant_school_messages ON local_school_messages
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_leaves ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_leaves ON local_school_leaves;
CREATE POLICY isolate_tenant_school_leaves ON local_school_leaves
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_concessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_concessions ON local_school_concessions;
CREATE POLICY isolate_tenant_school_concessions ON local_school_concessions
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_complaints ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_complaints ON local_school_complaints;
CREATE POLICY isolate_tenant_school_complaints ON local_school_complaints
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_lesson_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_lesson_plans ON local_school_lesson_plans;
CREATE POLICY isolate_tenant_school_lesson_plans ON local_school_lesson_plans
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_substitutions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_substitutions ON local_school_substitutions;
CREATE POLICY isolate_tenant_school_substitutions ON local_school_substitutions
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_reconciliation ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_reconciliation ON local_school_reconciliation;
CREATE POLICY isolate_tenant_school_reconciliation ON local_school_reconciliation
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_petty_vouchers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_petty_vouchers ON local_school_petty_vouchers;
CREATE POLICY isolate_tenant_school_petty_vouchers ON local_school_petty_vouchers
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_print_verifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_print_verifs ON local_school_print_verifications;
CREATE POLICY isolate_tenant_school_print_verifs ON local_school_print_verifications
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_qr_scan_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_qr_scans ON local_school_qr_scan_logs;
CREATE POLICY isolate_tenant_school_qr_scans ON local_school_qr_scan_logs
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_qr_scanner_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_qr_access ON local_school_qr_scanner_access;
CREATE POLICY isolate_tenant_school_qr_access ON local_school_qr_scanner_access
    USING (tenant_id = current_setting('app.current_tenant_id', true));

-- Step S4 Idempotent Version & Sync Metadata Migrations on Existing PostgreSQL Deployments
ALTER TABLE local_school_timetables ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_transport_routes ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_library_books ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_library_circulation ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_hostel_rooms ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_payroll ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_alumni ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_promotion_batches ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_promotion_batches ADD COLUMN IF NOT EXISTS is_synced INTEGER DEFAULT 1;
ALTER TABLE local_school_promotion_batches ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE local_school_promotion_logs ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_promotion_logs ADD COLUMN IF NOT EXISTS is_synced INTEGER DEFAULT 1;
ALTER TABLE local_school_promotion_logs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE local_school_fee_reminder_schedules ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_fee_reminder_schedules ADD COLUMN IF NOT EXISTS is_synced INTEGER DEFAULT 1;
ALTER TABLE local_school_fee_reminder_logs ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_fee_reminder_logs ADD COLUMN IF NOT EXISTS is_synced INTEGER DEFAULT 1;
ALTER TABLE local_school_fee_reminder_logs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE local_school_live_rooms ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_live_participants ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_live_participants ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE local_school_live_recordings ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_live_recordings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE local_school_live_policies ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_hardware_devices ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_payment_gateways ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_gateway_settings ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;
ALTER TABLE local_school_payment_transactions ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;

-- Step S4 Bi-Directional Sync Cursor & Conflict Audit Tables
CREATE TABLE IF NOT EXISTS local_hybrid_sync_state (
    table_name VARCHAR(128) PRIMARY KEY,
    last_pulled_at TEXT DEFAULT '',
    last_pushed_at TEXT DEFAULT '',
    pushed_count BIGINT DEFAULT 0,
    pulled_count BIGINT DEFAULT 0,
    conflict_count BIGINT DEFAULT 0,
    retry_count INTEGER DEFAULT 0,
    next_retry_at TEXT DEFAULT '',
    last_status VARCHAR(32) DEFAULT 'IDLE',
    last_error TEXT DEFAULT '',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_hybrid_sync_conflicts (
    id VARCHAR(128) PRIMARY KEY,
    table_name VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    record_key VARCHAR(255) NOT NULL,
    local_version INTEGER DEFAULT 1,
    remote_version INTEGER DEFAULT 1,
    local_updated_at TEXT DEFAULT '',
    remote_updated_at TEXT DEFAULT '',
    resolution VARCHAR(64) DEFAULT 'REMOTE_WINS',
    local_snapshot_json TEXT DEFAULT '{}',
    remote_snapshot_json TEXT DEFAULT '{}',
    resolved_by VARCHAR(128) DEFAULT 'auto-crdt',
    resolved_at TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pg_hybrid_sync_conflicts_tenant ON local_hybrid_sync_conflicts(tenant_id, resolution, created_at DESC);

-- Step 3.5: Extended Normalized School Workspace Tables (10 Secondary Collections, PostgreSQL + RLS parity)
CREATE TABLE IF NOT EXISTS local_school_visitor_passes (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    visitor_name VARCHAR(255) NOT NULL DEFAULT '',
    cnic_or_phone VARCHAR(128) DEFAULT '',
    purpose VARCHAR(255) DEFAULT '',
    person_to_meet VARCHAR(255) DEFAULT '',
    gate_pass_no VARCHAR(128) DEFAULT '',
    check_in_time VARCHAR(64) DEFAULT '',
    check_out_time VARCHAR(64) DEFAULT '',
    status VARCHAR(32) DEFAULT 'In-School',
    vehicle_no VARCHAR(64) DEFAULT '',
    badge_no VARCHAR(64) DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_medical_records (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    student_id VARCHAR(128) DEFAULT '',
    student_name VARCHAR(255) NOT NULL DEFAULT '',
    roll_no VARCHAR(64) DEFAULT '',
    grade VARCHAR(128) DEFAULT '',
    blood_group VARCHAR(16) DEFAULT 'B+',
    vaccination_status VARCHAR(64) DEFAULT 'Up to Date',
    allergies TEXT DEFAULT 'None',
    chronic_conditions TEXT DEFAULT 'None',
    emergency_contact VARCHAR(128) DEFAULT '',
    doctor_name VARCHAR(255) DEFAULT '',
    last_checkup_date VARCHAR(64) DEFAULT '',
    medical_alert INTEGER DEFAULT 0,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_disciplinary_incidents (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    student_id VARCHAR(128) DEFAULT '',
    student_name VARCHAR(255) NOT NULL DEFAULT '',
    roll_no VARCHAR(64) DEFAULT '',
    grade VARCHAR(128) DEFAULT '',
    incident_date VARCHAR(64) DEFAULT '',
    category VARCHAR(128) DEFAULT 'Discipline',
    description TEXT DEFAULT '',
    severity VARCHAR(32) DEFAULT 'Low',
    action_taken TEXT DEFAULT '',
    fine_amount DOUBLE PRECISION DEFAULT 0,
    parent_notified INTEGER DEFAULT 0,
    status VARCHAR(32) DEFAULT 'Open',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_assets (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    asset_code VARCHAR(128) DEFAULT '',
    name VARCHAR(255) NOT NULL DEFAULT '',
    category VARCHAR(128) DEFAULT 'Other',
    location VARCHAR(255) DEFAULT '',
    quantity INTEGER DEFAULT 1,
    unit_value DOUBLE PRECISION DEFAULT 0,
    condition_status VARCHAR(64) DEFAULT 'Good',
    custodian VARCHAR(255) DEFAULT '',
    last_serviced VARCHAR(64) DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_stock_logs (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    ref_no VARCHAR(128) DEFAULT '',
    asset_id VARCHAR(128) DEFAULT '',
    asset_code VARCHAR(128) DEFAULT '',
    asset_name VARCHAR(255) NOT NULL DEFAULT '',
    category VARCHAR(128) DEFAULT '',
    location VARCHAR(255) DEFAULT '',
    direction VARCHAR(16) DEFAULT 'IN',
    qty_change INTEGER DEFAULT 0,
    previous_qty INTEGER DEFAULT 0,
    new_qty INTEGER DEFAULT 0,
    unit_value DOUBLE PRECISION DEFAULT 0,
    total_value DOUBLE PRECISION DEFAULT 0,
    handled_by VARCHAR(255) DEFAULT '',
    source VARCHAR(32) DEFAULT 'manual',
    notes TEXT DEFAULT '',
    logged_at VARCHAR(64) DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_expenses (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    title VARCHAR(255) NOT NULL DEFAULT '',
    category VARCHAR(128) DEFAULT 'Operations',
    amount DOUBLE PRECISION DEFAULT 0,
    vendor VARCHAR(255) DEFAULT '',
    expense_date VARCHAR(64) DEFAULT '',
    payment_mode VARCHAR(64) DEFAULT 'Cash',
    receipt_no VARCHAR(128) DEFAULT '',
    description TEXT DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_events (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    title VARCHAR(255) NOT NULL DEFAULT '',
    description TEXT DEFAULT '',
    category VARCHAR(128) DEFAULT 'Academic',
    event_date VARCHAR(64) DEFAULT '',
    event_time VARCHAR(64) DEFAULT '',
    venue VARCHAR(255) DEFAULT '',
    chief_guest VARCHAR(255) DEFAULT '',
    organizer_name VARCHAR(255) DEFAULT '',
    status VARCHAR(64) DEFAULT 'Planning',
    allocated_budget DOUBLE PRECISION DEFAULT 0,
    sponsor_collections DOUBLE PRECISION DEFAULT 0,
    ticket_collections DOUBLE PRECISION DEFAULT 0,
    total_expenses DOUBLE PRECISION DEFAULT 0,
    net_surplus_or_deficit DOUBLE PRECISION DEFAULT 0,
    coordinator_teacher VARCHAR(255) DEFAULT '',
    assigned_teachers_json TEXT DEFAULT '[]',
    sub_tasks_json TEXT DEFAULT '[]',
    expense_items_json TEXT DEFAULT '[]',
    is_published_to_portals INTEGER DEFAULT 0,
    published_at VARCHAR(64) DEFAULT '',
    attending_students_count INTEGER DEFAULT 0,
    attending_parents_count INTEGER DEFAULT 0,
    dress_code VARCHAR(255) DEFAULT '',
    student_rsvpd INTEGER DEFAULT 0,
    parent_rsvpd INTEGER DEFAULT 0,
    read_receipts_json TEXT DEFAULT '[]',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_campus_feed (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    author_name VARCHAR(255) NOT NULL DEFAULT '',
    author_role VARCHAR(64) DEFAULT 'Admin',
    author_designation VARCHAR(128) DEFAULT '',
    author_department VARCHAR(128) DEFAULT '',
    author_staff_id VARCHAR(128) DEFAULT '',
    dispatch_ref_no VARCHAR(128) DEFAULT '',
    title VARCHAR(255) NOT NULL DEFAULT '',
    content TEXT DEFAULT '',
    category VARCHAR(128) DEFAULT 'Announcement',
    purpose_category VARCHAR(128) DEFAULT '',
    target_class VARCHAR(128) DEFAULT 'All Classes',
    target_audience VARCHAR(128) DEFAULT 'All Parents & Students',
    urgency VARCHAR(32) DEFAULT 'Normal',
    posted_at VARCHAR(64) DEFAULT '',
    total_expected_recipients INTEGER DEFAULT 0,
    read_receipts_json TEXT DEFAULT '[]',
    likes_count INTEGER DEFAULT 0,
    is_liked INTEGER DEFAULT 0,
    comments_count INTEGER DEFAULT 0,
    is_pinned INTEGER DEFAULT 0,
    attached_file_url TEXT DEFAULT '',
    acknowledged_by_student INTEGER DEFAULT 0,
    acknowledged_by_parent INTEGER DEFAULT 0,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_inspections (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    round_time VARCHAR(64) DEFAULT '',
    wing VARCHAR(128) DEFAULT '',
    location VARCHAR(255) NOT NULL DEFAULT '',
    uniform_discipline VARCHAR(64) DEFAULT 'Satisfactory',
    uniform_check VARCHAR(64) DEFAULT 'Satisfactory',
    teacher_punctuality VARCHAR(64) DEFAULT 'On Time',
    cleanliness_rating INTEGER DEFAULT 9,
    cleanliness_score INTEGER DEFAULT 9,
    remarks TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    action_required TEXT DEFAULT '',
    logged_by VARCHAR(255) DEFAULT '',
    inspector_name VARCHAR(255) DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_syllabus (
    id VARCHAR(128) NOT NULL,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    grade VARCHAR(128) NOT NULL DEFAULT '',
    subject VARCHAR(255) NOT NULL DEFAULT '',
    teacher_name VARCHAR(255) DEFAULT '',
    total_chapters INTEGER DEFAULT 1,
    completed_chapters INTEGER DEFAULT 0,
    percentage INTEGER DEFAULT 0,
    status VARCHAR(64) DEFAULT 'On Track',
    last_reviewed VARCHAR(64) DEFAULT '',
    exam_portion_covered INTEGER DEFAULT 0,
    target_exam VARCHAR(128) DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_pg_school_visitors_scope ON local_school_visitor_passes(tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_medical_scope ON local_school_medical_records(tenant_id, branch_id, wing_id, student_id);
CREATE INDEX IF NOT EXISTS idx_pg_school_disciplinary_scope ON local_school_disciplinary_incidents(tenant_id, branch_id, wing_id, student_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_school_assets_scope ON local_school_assets(tenant_id, branch_id, wing_id, category, asset_code);
CREATE INDEX IF NOT EXISTS idx_pg_school_stock_logs_scope ON local_school_stock_logs(tenant_id, branch_id, wing_id, asset_id, direction);
CREATE INDEX IF NOT EXISTS idx_pg_school_expenses_scope ON local_school_expenses(tenant_id, branch_id, wing_id, category, expense_date);
CREATE INDEX IF NOT EXISTS idx_pg_school_events_scope ON local_school_events(tenant_id, branch_id, wing_id, status, is_published_to_portals);
CREATE INDEX IF NOT EXISTS idx_pg_school_campus_feed_scope ON local_school_campus_feed(tenant_id, branch_id, wing_id, is_pinned, target_audience);
CREATE INDEX IF NOT EXISTS idx_pg_school_inspections_scope ON local_school_inspections(tenant_id, branch_id, wing_id, round_time);
CREATE INDEX IF NOT EXISTS idx_pg_school_syllabus_scope ON local_school_syllabus(tenant_id, branch_id, wing_id, grade, subject);

ALTER TABLE local_school_visitor_passes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_visitor_passes ON local_school_visitor_passes;
CREATE POLICY isolate_tenant_school_visitor_passes ON local_school_visitor_passes
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_medical_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_medical_records ON local_school_medical_records;
CREATE POLICY isolate_tenant_school_medical_records ON local_school_medical_records
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_disciplinary_incidents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_disciplinary_incidents ON local_school_disciplinary_incidents;
CREATE POLICY isolate_tenant_school_disciplinary_incidents ON local_school_disciplinary_incidents
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_assets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_assets ON local_school_assets;
CREATE POLICY isolate_tenant_school_assets ON local_school_assets
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_stock_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_stock_logs ON local_school_stock_logs;
CREATE POLICY isolate_tenant_school_stock_logs ON local_school_stock_logs
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_expenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_expenses ON local_school_expenses;
CREATE POLICY isolate_tenant_school_expenses ON local_school_expenses
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_events ON local_school_events;
CREATE POLICY isolate_tenant_school_events ON local_school_events
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_campus_feed ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_campus_feed ON local_school_campus_feed;
CREATE POLICY isolate_tenant_school_campus_feed ON local_school_campus_feed
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_inspections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_inspections ON local_school_inspections;
CREATE POLICY isolate_tenant_school_inspections ON local_school_inspections
    USING (tenant_id = current_setting('app.current_tenant_id', true));

ALTER TABLE local_school_syllabus ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_syllabus ON local_school_syllabus;
CREATE POLICY isolate_tenant_school_syllabus ON local_school_syllabus
    USING (tenant_id = current_setting('app.current_tenant_id', true));

CREATE TABLE IF NOT EXISTS local_school_master_invoices (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    invoice_no VARCHAR(128),
    title VARCHAR(255) NOT NULL,
    type VARCHAR(64) DEFAULT 'General',
    recipient_name TEXT,
    recipient_role VARCHAR(64) DEFAULT 'Vendor',
    amount DOUBLE PRECISION DEFAULT 0,
    discount DOUBLE PRECISION DEFAULT 0,
    tax DOUBLE PRECISION DEFAULT 0,
    net_payable DOUBLE PRECISION DEFAULT 0,
    due_date VARCHAR(64),
    status VARCHAR(64) DEFAULT 'UNPAID',
    payment_method VARCHAR(128) DEFAULT '',
    transaction_ref VARCHAR(128) DEFAULT '',
    line_items_json TEXT DEFAULT '[]',
    notes TEXT DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE local_school_master_invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_master_invoices ON local_school_master_invoices;
CREATE POLICY isolate_tenant_school_master_invoices ON local_school_master_invoices
    USING (tenant_id = current_setting('app.current_tenant_id', true));

CREATE TABLE IF NOT EXISTS local_school_promissory_bonds (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    bond_no VARCHAR(128),
    student_id VARCHAR(128),
    roll_no VARCHAR(64),
    student_name TEXT,
    grade VARCHAR(64) DEFAULT '',
    guardian_name TEXT,
    guardian_phone TEXT,
    cnic_no TEXT,
    total_remaining_bakaya DOUBLE PRECISION DEFAULT 0,
    down_payment DOUBLE PRECISION DEFAULT 0,
    waiver_amount DOUBLE PRECISION DEFAULT 0,
    installments_count INTEGER DEFAULT 1,
    installments_json TEXT DEFAULT '[]',
    status VARCHAR(64) DEFAULT 'ACTIVE',
    notes TEXT DEFAULT '',
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE local_school_promissory_bonds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_promissory_bonds ON local_school_promissory_bonds;
CREATE POLICY isolate_tenant_school_promissory_bonds ON local_school_promissory_bonds
    USING (tenant_id = current_setting('app.current_tenant_id', true));

CREATE TABLE IF NOT EXISTS local_school_library_alert_logs (
    id VARCHAR(128) PRIMARY KEY,
    tenant_id VARCHAR(128) NOT NULL DEFAULT 'tenant-root-platform',
    branch_id VARCHAR(128) NOT NULL DEFAULT 'BR-LHR-01',
    wing_id VARCHAR(128) NOT NULL DEFAULT 'WNG-LHR-SR',
    circulation_id VARCHAR(128),
    borrower_id VARCHAR(128),
    borrower_name VARCHAR(255),
    book_title VARCHAR(255),
    fine_amount DOUBLE PRECISION DEFAULT 0,
    channel VARCHAR(32) DEFAULT 'WHATSAPP',
    status VARCHAR(64) DEFAULT 'DISPATCHED',
    sent_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    version INTEGER DEFAULT 1,
    is_synced INTEGER DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE local_school_library_alert_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS isolate_tenant_school_library_alert_logs ON local_school_library_alert_logs;
CREATE POLICY isolate_tenant_school_library_alert_logs ON local_school_library_alert_logs
    USING (tenant_id = current_setting('app.current_tenant_id', true));





