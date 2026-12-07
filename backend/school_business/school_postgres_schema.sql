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



