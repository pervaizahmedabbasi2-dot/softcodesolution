import { ensureNormalizedWorkspaceTables, migrateAllLegacyWorkspaces } from './workspace-normalizer.js';
import { ensureRolloverReminderTables } from '../routes/rollover-reminders.routes.js';

export function ensureColumnMigrations(sqliteDb) {
  if (!sqliteDb) return;
  const safeAddCol = (table, col, def) => {
    try {
      const cols = sqliteDb.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
      if (!cols.includes(col)) {
        sqliteDb.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
      }
    } catch {
      // Table may not exist yet or SQLite locked; handled gracefully
    }
  };

  const studentCols = [
    ['tenant_id', "TEXT DEFAULT 'tenant-root-platform'"],
    ['gender', "TEXT DEFAULT 'Male'"],
    ['dob', 'TEXT'],
    ['student_bform', 'TEXT'],
    ['blood_group', "TEXT DEFAULT 'B+'"],
    ['guardian_relation', "TEXT DEFAULT 'Father'"],
    ['guardian_cnic', 'TEXT'],
    ['guardian_occupation', 'TEXT'],
    ['guardian_email', 'TEXT'],
    ['emergency_contact', 'TEXT'],
    ['address', 'TEXT'],
    ['previous_school', 'TEXT'],
    ['medical_conditions', 'TEXT'],
    ['fee_amount', 'REAL DEFAULT 18000'],
    ['due_bakaya', 'REAL DEFAULT 0'],
    ['attendance_rate', "TEXT DEFAULT '96%'"],
    ['passport_no', 'TEXT'],
    ['nationality', "TEXT DEFAULT 'Pakistani'"]
  ];
  for (const [c, d] of studentCols) safeAddCol('local_school_students', c, d);

  const feeCols = [
    ['tenant_id', "TEXT DEFAULT 'tenant-root-platform'"],
    ['student_id', 'TEXT'],
    ['payment_mode', 'TEXT'],
    ['resource_reference', 'TEXT'],
    ['collected_by', 'TEXT'],
    ['collector_role', "TEXT DEFAULT 'owner'"],
    ['paid_amount', 'REAL DEFAULT 0'],
    ['notes', 'TEXT']
  ];
  for (const [c, d] of feeCols) safeAddCol('local_school_fees', c, d);

  const reconciliationCols = [
    ['submitted_by_role', "TEXT DEFAULT 'accountant'"],
    ['principal_collected', 'REAL DEFAULT 0'],
    ['accountant_collected', 'REAL DEFAULT 0'],
    ['online_collected', 'REAL DEFAULT 0'],
    ['opening_vault_cash', 'REAL DEFAULT 0'],
    ['petty_expenses', 'REAL DEFAULT 0'],
    ['closing_vault_cash', 'REAL DEFAULT 0'],
    ['bank_deposit_slip_no', 'TEXT'],
    ['owner_approval_status', "TEXT DEFAULT 'Pending Owner Review'"],
    ['owner_remarks', 'TEXT'],
    ['approved_by', 'TEXT'],
    ['approved_at', 'TEXT']
  ];
  for (const [c, d] of reconciliationCols) safeAddCol('local_school_reconciliation', c, d);

  safeAddCol('local_school_attendance', 'tenant_id', "TEXT DEFAULT 'tenant-root-platform'");
  safeAddCol('local_school_attendance', 'check_in_time', 'TEXT');
  safeAddCol('local_school_attendance', 'scheduled_start_time', "TEXT DEFAULT '08:00'");
  safeAddCol('local_school_attendance', 'late_minutes', 'INTEGER DEFAULT 0');
  safeAddCol('local_school_attendance', 'late_by_label', 'TEXT');
  safeAddCol('local_school_attendance', 'punch_type', "TEXT DEFAULT 'IN'");
  safeAddCol('local_school_attendance', 'gate_name', "TEXT DEFAULT 'Main Turnstile 01'");
  safeAddCol('local_school_attendance', 'member_category', "TEXT DEFAULT 'student'");
  safeAddCol('local_school_attendance', 'confidence_score', 'REAL DEFAULT 0');
  safeAddCol('local_school_attendance', 'verified_by', "TEXT DEFAULT 'Camera Face Verification'");
  safeAddCol('local_school_attendance', 'marked_by_role', "TEXT DEFAULT 'owner'");
  safeAddCol('local_school_attendance', 'remarks', 'TEXT');
  safeAddCol('local_school_face_profiles', 'is_synced', 'INTEGER DEFAULT 0');
  safeAddCol('local_school_staff', 'fingerprint_enrolled', 'INTEGER DEFAULT 0');
  safeAddCol('local_school_principals', 'fingerprint_enrolled', 'INTEGER DEFAULT 0');
  safeAddCol('local_school_payment_transactions', 'proof_screenshot', "TEXT DEFAULT ''");
  safeAddCol('local_school_payment_transactions', 'provider_session_id', "TEXT DEFAULT ''");
  safeAddCol('local_school_payment_transactions', 'checkout_url', "TEXT DEFAULT ''");
  safeAddCol('local_school_payment_transactions', 'checkout_mode', "TEXT DEFAULT 'manual_slip'");
  safeAddCol('local_school_payment_gateways', 'region_scope', "TEXT DEFAULT 'PK'");
  safeAddCol('local_school_payment_gateways', 'currency', "TEXT DEFAULT 'PKR'");
  safeAddCol('local_school_payment_gateways', 'tax_rate', 'REAL DEFAULT 0');

  try {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS local_school_webhook_events (
        event_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        provider_key TEXT NOT NULL,
        txn_id TEXT DEFAULT '',
        txn_ref TEXT DEFAULT '',
        event_status TEXT DEFAULT '',
        amount REAL DEFAULT 0,
        processed_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_school_pg_txns_session ON local_school_payment_transactions (tenant_id, provider_session_id);
      CREATE INDEX IF NOT EXISTS idx_school_pg_webhooks_tenant ON local_school_webhook_events (tenant_id, provider_key, processed_at);
    `);
  } catch {}

  try {
    sqliteDb
      .prepare("UPDATE local_school_payment_gateways SET verification_mode = 'webhook_verified' WHERE LOWER(COALESCE(verification_mode, '')) = 'auto_instant'")
      .run();
  } catch {}

  try {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS local_school_compliance_profiles (
        tenant_id TEXT PRIMARY KEY,
        profile_json TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
  } catch {}

  const teacherCols = [
    ['tenant_id', "TEXT DEFAULT 'tenant-root-platform'"],
    ['father_name', 'TEXT'],
    ['subject', 'TEXT'],
    ['qualification', 'TEXT'],
    ['classes', 'TEXT'],
    ['incharge_class', 'TEXT'],
    ['gender', "TEXT DEFAULT 'Male'"],
    ['dob', 'TEXT'],
    ['blood_group', "TEXT DEFAULT 'B+'"],
    ['cnic', 'TEXT'],
    ['passport_no', 'TEXT'],
    ['nationality', "TEXT DEFAULT 'Pakistani'"],
    ['emergency_contact', 'TEXT'],
    ['address', 'TEXT'],
    ['basic_salary', 'REAL DEFAULT 0'],
    ['salary_status', "TEXT DEFAULT 'Pending'"],
    ['last_salary_month', 'TEXT']
  ];
  for (const [c, d] of teacherCols) safeAddCol('local_school_teachers', c, d);

  const staffExtraCols = [
    ['father_name', 'TEXT'],
    ['cnic', 'TEXT'],
    ['passport_no', 'TEXT'],
    ['nationality', "TEXT DEFAULT 'Pakistani'"],
    ['gender', "TEXT DEFAULT 'Male'"],
    ['dob', 'TEXT'],
    ['blood_group', "TEXT DEFAULT 'B+'"],
    ['emergency_contact', 'TEXT'],
    ['address', 'TEXT']
  ];
  for (const [c, d] of staffExtraCols) safeAddCol('local_school_staff', c, d);
  for (const [c, d] of staffExtraCols) safeAddCol('local_school_principals', c, d);

  safeAddCol('local_school_exams', 'tenant_id', "TEXT DEFAULT 'tenant-root-platform'");
  safeAddCol('local_school_results', 'tenant_id', "TEXT DEFAULT 'tenant-root-platform'");

  try {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS local_school_petty_vouchers (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        voucher_no TEXT NOT NULL,
        date TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        paid_to TEXT,
        recorded_by TEXT,
        collector_role TEXT DEFAULT 'accountant',
        closing_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_staff (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        emp_code TEXT NOT NULL,
        name TEXT NOT NULL,
        role_title TEXT NOT NULL,
        department TEXT DEFAULT 'Administration',
        phone TEXT,
        shift TEXT DEFAULT 'Morning (07:30 AM - 03:00 PM)',
        status TEXT DEFAULT 'ACTIVE',
        attendance_status TEXT DEFAULT 'Absent',
        face_enrolled INTEGER DEFAULT 0,
        lite_enabled INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_principals (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        emp_code TEXT NOT NULL,
        name TEXT NOT NULL,
        role_title TEXT NOT NULL,
        department TEXT DEFAULT 'Executive Directorate',
        phone TEXT,
        email TEXT,
        shift TEXT DEFAULT 'Full Day (07:30 AM - 04:00 PM)',
        status TEXT DEFAULT 'ACTIVE',
        attendance_status TEXT DEFAULT 'Absent',
        face_enrolled INTEGER DEFAULT 0,
        lite_enabled INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_face_profiles (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        member_id TEXT NOT NULL,
        member_category TEXT NOT NULL,
        member_name TEXT NOT NULL,
        member_code TEXT,
        grade_or_dept TEXT,
        face_descriptor_json TEXT NOT NULL,
        face_photo_data TEXT,
        face_hash TEXT NOT NULL,
        quality_score REAL DEFAULT 92,
        lite_enabled INTEGER DEFAULT 1,
        enrolled_by TEXT DEFAULT 'owner',
        enrolled_at TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_fingerprint_profiles (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        member_id TEXT NOT NULL,
        member_category TEXT NOT NULL,
        member_name TEXT NOT NULL,
        member_code TEXT,
        grade_or_dept TEXT,
        finger_label TEXT DEFAULT 'Right Index',
        scanner_type TEXT DEFAULT 'device_webauthn',
        credential_id TEXT,
        public_key_spki TEXT,
        device_user_pin TEXT DEFAULT '',
        rfid_uid TEXT DEFAULT '',
        hardware_device_id TEXT DEFAULT '',
        fingerprint_descriptor_json TEXT NOT NULL DEFAULT '[]',
        fingerprint_preview_data TEXT,
        fingerprint_hash TEXT NOT NULL,
        quality_score REAL DEFAULT 95,
        lite_enabled INTEGER DEFAULT 1,
        enrolled_by TEXT DEFAULT 'owner',
        enrolled_at TEXT NOT NULL,
        is_synced INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_hardware_devices (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT DEFAULT 'BR-LHR-01',
        wing_id TEXT DEFAULT 'WNG-LHR-SR',
        device_name TEXT NOT NULL,
        device_type TEXT NOT NULL,
        connection_mode TEXT DEFAULT 'webhook_push',
        host_or_endpoint TEXT DEFAULT '',
        gate_name TEXT DEFAULT 'Main Gate 01',
        device_secret_hash TEXT NOT NULL,
        status TEXT DEFAULT 'ACTIVE',
        last_heartbeat_at TEXT DEFAULT '',
        last_punch_at TEXT DEFAULT '',
        punch_count INTEGER DEFAULT 0,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_attendance_policy (
        tenant_id TEXT PRIMARY KEY,
        policy_json TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_table_schemas (
        tenant_id TEXT NOT NULL,
        table_id TEXT NOT NULL,
        custom_title TEXT,
        hidden_columns_json TEXT DEFAULT '[]',
        hidden_column_labels_json TEXT DEFAULT '[]',
        hidden_form_fields_json TEXT DEFAULT '[]',
        renamed_headers_json TEXT DEFAULT '{}',
        renamed_headers_by_label_json TEXT DEFAULT '{}',
        custom_columns_json TEXT DEFAULT '[]',
        updated_by TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, table_id)
      );
      CREATE TABLE IF NOT EXISTS local_school_table_rows (
        tenant_id TEXT NOT NULL,
        table_id TEXT NOT NULL,
        row_key TEXT NOT NULL,
        row_label TEXT,
        values_json TEXT NOT NULL DEFAULT '{}',
        submitted_by_name TEXT,
        submitted_by_role TEXT DEFAULT 'owner',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, table_id, row_key)
      );
      CREATE TABLE IF NOT EXISTS local_school_table_cells (
        tenant_id TEXT NOT NULL,
        table_id TEXT NOT NULL,
        row_key TEXT NOT NULL,
        col_id TEXT NOT NULL,
        cell_value TEXT DEFAULT '',
        submitted_by_name TEXT,
        submitted_by_role TEXT DEFAULT 'owner',
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tenant_id, table_id, row_key, col_id)
      );
      CREATE TABLE IF NOT EXISTS local_school_live_rooms (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT DEFAULT 'BR-LHR-01',
        wing_id TEXT DEFAULT 'WNG-LHR-SR',
        room_code TEXT NOT NULL,
        title TEXT NOT NULL,
        room_type TEXT DEFAULT 'scheduled_class',
        host_user_id TEXT DEFAULT '',
        host_name TEXT NOT NULL,
        host_role TEXT DEFAULT 'owner',
        substitute_teacher_id TEXT DEFAULT '',
        substitute_teacher_name TEXT DEFAULT '',
        target_role TEXT DEFAULT 'student',
        target_grade TEXT DEFAULT '',
        target_section TEXT DEFAULT '',
        subject TEXT DEFAULT '',
        timetable_id TEXT DEFAULT '',
        scheduled_date TEXT NOT NULL,
        start_time TEXT DEFAULT '08:00',
        end_time TEXT DEFAULT '08:45',
        status TEXT DEFAULT 'scheduled',
        is_locked INTEGER DEFAULT 0,
        allow_student_mic INTEGER DEFAULT 0,
        allow_student_cam INTEGER DEFAULT 1,
        allow_chat INTEGER DEFAULT 1,
        record_enabled INTEGER DEFAULT 0,
        started_at TEXT DEFAULT '',
        ended_at TEXT DEFAULT '',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_live_participants (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        role TEXT DEFAULT 'student',
        grade TEXT DEFAULT '',
        is_stealth_observer INTEGER DEFAULT 0,
        joined_at TEXT NOT NULL,
        left_at TEXT DEFAULT '',
        duration_seconds INTEGER DEFAULT 0,
        hand_raised INTEGER DEFAULT 0,
        is_muted_by_host INTEGER DEFAULT 0,
        attendance_marked INTEGER DEFAULT 0,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_live_recordings (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT DEFAULT 'BR-LHR-01',
        wing_id TEXT DEFAULT 'WNG-LHR-SR',
        title TEXT NOT NULL,
        grade TEXT DEFAULT '',
        subject TEXT DEFAULT '',
        teacher_name TEXT DEFAULT '',
        duration_seconds INTEGER DEFAULT 0,
        file_url TEXT DEFAULT '',
        storage_provider TEXT DEFAULT 'local_vault',
        approval_status TEXT DEFAULT 'pending',
        approved_by TEXT DEFAULT '',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_live_chat_logs (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_role TEXT DEFAULT 'student',
        message TEXT NOT NULL,
        is_pinned INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_live_policies (
        tenant_id TEXT PRIMARY KEY,
        campus_operating_mode TEXT DEFAULT 'hybrid',
        auto_mark_attendance_min_pct INTEGER DEFAULT 60,
        require_face_check_on_join INTEGER DEFAULT 0,
        allow_owner_stealth_observe INTEGER DEFAULT 1,
        allow_principal_stealth_observe INTEGER DEFAULT 0,
        default_allow_student_cam INTEGER DEFAULT 1,
        default_allow_student_chat INTEGER DEFAULT 1,
        fee_defaulter_live_policy TEXT DEFAULT 'banner_warn',
        teacher_late_alert_minutes INTEGER DEFAULT 5,
        role_access_json TEXT NOT NULL,
        operator_overrides_json TEXT NOT NULL,
        media_transport_json TEXT DEFAULT '{}',
        updated_by TEXT DEFAULT 'School Owner',
        is_synced INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    safeAddCol('local_school_live_recordings', 'file_path', "TEXT DEFAULT ''");
    safeAddCol('local_school_live_recordings', 'mime_type', "TEXT DEFAULT ''");
    safeAddCol('local_school_live_recordings', 'file_size_bytes', 'INTEGER DEFAULT 0');
    safeAddCol('local_school_live_recordings', 'expires_at', "TEXT DEFAULT ''");
    safeAddCol('local_school_live_policies', 'media_transport_json', "TEXT DEFAULT '{}'");
    safeAddCol('local_school_live_policies', 'recording_vault_json', "TEXT DEFAULT '{}'");
    try {
      sqliteDb.exec("ALTER TABLE local_school_table_schemas ADD COLUMN hidden_form_fields_json TEXT DEFAULT '[]'");
    } catch {}
    const hwCols = [
      ['teacher_id', 'TEXT'],
      ['attachment_name', 'TEXT'],
      ['attachment_type', 'TEXT'],
      ['attachment_data', 'TEXT'],
      ['resource_kind', "TEXT DEFAULT 'Homework'"],
      ['max_marks', 'REAL DEFAULT 10'],
      ['status', "TEXT DEFAULT 'Active'"],
      ['section', "TEXT DEFAULT 'All Sections'"],
      ['chapter_topic', 'TEXT'],
      ['due_time', "TEXT DEFAULT '11:59 PM'"],
      ['submission_mode', "TEXT DEFAULT 'Online Upload + Written'"],
      ['priority', "TEXT DEFAULT 'Normal'"],
      ['estimated_minutes', 'INTEGER DEFAULT 30'],
      ['external_link', 'TEXT']
    ];
    for (const [c, d] of hwCols) safeAddCol('local_school_homework', c, d);

    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS local_school_homework_submissions (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        homework_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        roll_no TEXT,
        student_name TEXT NOT NULL,
        grade TEXT,
        answer_text TEXT,
        attachment_name TEXT,
        attachment_type TEXT,
        attachment_data TEXT,
        external_link TEXT,
        status TEXT DEFAULT 'Submitted',
        marks_obtained REAL,
        max_marks REAL DEFAULT 10,
        teacher_remarks TEXT,
        reviewed_by TEXT,
        reviewed_at TEXT,
        submitted_at TEXT,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_study_materials (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        title TEXT NOT NULL,
        subject TEXT NOT NULL,
        grade TEXT NOT NULL,
        material_type TEXT DEFAULT 'Class Notes',
        description TEXT,
        attachment_name TEXT,
        attachment_type TEXT,
        attachment_data TEXT,
        external_url TEXT,
        file_size TEXT,
        uploaded_by TEXT,
        teacher_id TEXT,
        downloads_count INTEGER DEFAULT 0,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_branches (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        city TEXT,
        address TEXT,
        phone TEXT,
        principal_name TEXT,
        accountant_name TEXT,
        established_year TEXT,
        status TEXT DEFAULT 'ACTIVE',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_wings (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        wing_type TEXT DEFAULT 'General',
        grade_range TEXT,
        head_name TEXT,
        status TEXT DEFAULT 'ACTIVE',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_messages (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT DEFAULT 'BR-LHR-01',
        wing_id TEXT DEFAULT 'WNG-LHR-SR',
        sender TEXT NOT NULL,
        sender_role TEXT DEFAULT 'parent',
        recipient TEXT NOT NULL,
        child_id TEXT,
        student_name TEXT,
        subject TEXT NOT NULL,
        message TEXT NOT NULL,
        date TEXT,
        reply TEXT,
        reply_by TEXT,
        reply_date TEXT,
        status TEXT DEFAULT 'Open',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_payment_gateways (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT DEFAULT 'ALL',
        wing_id TEXT DEFAULT 'ALL',
        provider_key TEXT NOT NULL,
        display_name TEXT NOT NULL,
        category TEXT DEFAULT 'mobile_wallet',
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
        fee_type TEXT DEFAULT 'none',
        fee_value REAL DEFAULT 0,
        verification_mode TEXT DEFAULT 'slip_review',
        instructions TEXT,
        allowed_portals_json TEXT DEFAULT '["owner","principal","accountant","student","parent"]',
        custom_fields_json TEXT DEFAULT '[]',
        is_enabled INTEGER DEFAULT 1,
        is_default INTEGER DEFAULT 0,
        sort_order INTEGER DEFAULT 10,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_gateway_settings (
        tenant_id TEXT PRIMARY KEY,
        settings_json TEXT NOT NULL,
        is_synced INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_payment_transactions (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT DEFAULT 'BR-LHR-01',
        wing_id TEXT DEFAULT 'WNG-LHR-SR',
        txn_ref TEXT NOT NULL,
        challan_no TEXT,
        gateway_id TEXT NOT NULL,
        gateway_name TEXT NOT NULL,
        provider_key TEXT NOT NULL,
        student_id TEXT,
        student_name TEXT NOT NULL,
        roll_no TEXT,
        grade TEXT,
        guardian_name TEXT,
        payer_phone TEXT,
        payer_account_title TEXT,
        month TEXT,
        base_amount REAL NOT NULL,
        gateway_fee REAL DEFAULT 0,
        total_amount REAL NOT NULL,
        currency TEXT DEFAULT 'PKR',
        status TEXT DEFAULT 'PENDING_VERIFICATION',
        verification_mode TEXT DEFAULT 'slip_review',
        proof_reference TEXT,
        proof_notes TEXT,
        submitted_by_name TEXT,
        submitted_by_role TEXT DEFAULT 'parent',
        verified_by TEXT,
        verified_at TEXT,
        rejection_reason TEXT,
        linked_fee_id TEXT,
        custom_fields_json TEXT DEFAULT '{}',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_school_pg_gateways_tenant ON local_school_payment_gateways (tenant_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_school_pg_txns_tenant_status ON local_school_payment_transactions (tenant_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_school_pg_txns_student ON local_school_payment_transactions (tenant_id, student_id);
      CREATE TABLE IF NOT EXISTS local_school_print_verifications (
        id TEXT PRIMARY KEY,
        print_id TEXT NOT NULL UNIQUE,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT DEFAULT 'BR-LHR-01',
        wing_id TEXT DEFAULT 'WNG-LHR-SR',
        doc_type TEXT NOT NULL,
        doc_label TEXT NOT NULL,
        table_id TEXT DEFAULT '',
        table_title TEXT DEFAULT '',
        portal_tab TEXT DEFAULT '',
        sub_tab TEXT DEFAULT '',
        row_key TEXT DEFAULT '',
        row_label TEXT DEFAULT '',
        subject_name TEXT DEFAULT '',
        roll_or_code TEXT DEFAULT '',
        amount_pkr REAL DEFAULT 0,
        status_snapshot TEXT DEFAULT 'ACTIVE',
        generated_by TEXT DEFAULT 'School Owner',
        generated_by_role TEXT DEFAULT 'owner',
        payload_json TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        hmac_sig TEXT NOT NULL,
        pq_sig TEXT DEFAULT '',
        pq_alg TEXT DEFAULT 'ML-DSA-87',
        ed25519_sig TEXT DEFAULT '',
        slh_dsa_sig TEXT DEFAULT '',
        qr_token TEXT NOT NULL,
        status TEXT DEFAULT 'ACTIVE',
        revoke_reason TEXT DEFAULT '',
        revoked_by TEXT DEFAULT '',
        revoked_at TEXT DEFAULT '',
        scan_count INTEGER DEFAULT 0,
        first_scanned_at TEXT DEFAULT '',
        last_scanned_at TEXT DEFAULT '',
        last_scanned_by TEXT DEFAULT '',
        printed_at TEXT NOT NULL,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_qr_scan_logs (
        id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        branch_id TEXT DEFAULT 'BR-LHR-01',
        wing_id TEXT DEFAULT 'WNG-LHR-SR',
        print_id TEXT DEFAULT '',
        scanned_code TEXT NOT NULL,
        scan_source TEXT DEFAULT 'camera',
        verdict TEXT NOT NULL,
        is_real INTEGER DEFAULT 0,
        reason TEXT DEFAULT '',
        doc_type TEXT DEFAULT '',
        table_id TEXT DEFAULT '',
        table_title TEXT DEFAULT '',
        row_key TEXT DEFAULT '',
        subject_name TEXT DEFAULT '',
        generated_by TEXT DEFAULT '',
        generated_by_role TEXT DEFAULT '',
        scanned_by TEXT DEFAULT 'School Owner',
        scanned_by_role TEXT DEFAULT 'owner',
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_qr_scanner_access (
        tenant_id TEXT PRIMARY KEY,
        policy_json TEXT NOT NULL,
        updated_by TEXT DEFAULT 'School Owner',
        is_synced INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_school_live_whiteboards (
        room_id TEXT PRIMARY KEY,
        tenant_id TEXT DEFAULT 'tenant-root-platform',
        strokes_json TEXT NOT NULL DEFAULT '[]',
        items_count INTEGER DEFAULT 0,
        updated_by TEXT DEFAULT '',
        expires_at TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_school_print_verif_tenant_pid ON local_school_print_verifications (tenant_id, print_id);
      CREATE INDEX IF NOT EXISTS idx_school_print_verif_tenant_type ON local_school_print_verifications (tenant_id, doc_type, created_at);
      CREATE INDEX IF NOT EXISTS idx_school_qr_scans_tenant ON local_school_qr_scan_logs (tenant_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_school_live_wb_tenant_exp ON local_school_live_whiteboards (tenant_id, expires_at);
    `);
    safeAddCol('local_school_branches', 'established_year', 'TEXT');
    safeAddCol('local_school_print_verifications', "pq_sig TEXT DEFAULT ''");
    safeAddCol('local_school_print_verifications', "pq_alg TEXT DEFAULT 'ML-DSA-87'");
    safeAddCol('local_school_print_verifications', "ed25519_sig TEXT DEFAULT ''");
    safeAddCol('local_school_print_verifications', "slh_dsa_sig TEXT DEFAULT ''");
    const branchScopedTables = [
      'local_school_students',
      'local_school_fees',
      'local_school_attendance',
      'local_school_staff',
      'local_school_principals',
      'local_school_face_profiles',
      'local_school_fingerprint_profiles',
      'local_school_hardware_devices',
      'local_school_teachers',
      'local_school_exams',
      'local_school_results',
      'local_school_admissions',
      'local_school_homework',
      'local_school_homework_submissions',
      'local_school_study_materials',
      'local_school_messages',
      'local_school_leaves',
      'local_school_concessions',
      'local_school_complaints',
      'local_school_lesson_plans',
      'local_school_substitutions',
      'local_school_audit_logs',
      'local_school_reconciliation',
      'local_school_petty_vouchers'
    ];
    for (const tbl of branchScopedTables) {
      safeAddCol(tbl, 'branch_id', "TEXT DEFAULT 'BR-LHR-01'");
      safeAddCol(tbl, 'wing_id', "TEXT DEFAULT 'WNG-LHR-SR'");
    }
    safeAddCol('local_school_fingerprint_profiles', 'device_user_pin', "TEXT DEFAULT ''");
    safeAddCol('local_school_fingerprint_profiles', 'rfid_uid', "TEXT DEFAULT ''");
    safeAddCol('local_school_fingerprint_profiles', 'hardware_device_id', "TEXT DEFAULT ''");
    try {
      sqliteDb.exec(`
        CREATE INDEX IF NOT EXISTS idx_school_fp_pin_rfid ON local_school_fingerprint_profiles (tenant_id, device_user_pin, rfid_uid);
        CREATE INDEX IF NOT EXISTS idx_school_hw_devices_tenant ON local_school_hardware_devices (tenant_id, branch_id, status);
      `);
    } catch {}
    safeAddCol('local_school_lesson_plans', 'period', 'TEXT');
    safeAddCol('local_school_lesson_plans', 'teaching_aids', 'TEXT');
    safeAddCol('local_school_lesson_plans', 'homework_assigned', 'TEXT');

    const authPortalCols = [
      ['full_name', "TEXT DEFAULT ''"],
      ['school_role', "TEXT DEFAULT ''"],
      ['linked_entity_id', "TEXT DEFAULT ''"],
      ['linked_student_ids_json', "TEXT DEFAULT '[]'"],
      ['assigned_classes_json', "TEXT DEFAULT '[]'"],
      ['branch_id', "TEXT DEFAULT ''"],
      ['wing_id', "TEXT DEFAULT ''"],
      ['wing_scope_locked', 'INTEGER DEFAULT 0'],
      ['portal_user_id', "TEXT DEFAULT ''"]
    ];
    for (const [c, d] of authPortalCols) safeAddCol('auth_users', c, d);
    try {
      sqliteDb.exec(`
        CREATE TABLE IF NOT EXISTS local_school_parent_student_links (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
          parent_user_id TEXT NOT NULL,
          student_id TEXT NOT NULL,
          relation TEXT DEFAULT 'Parent/Guardian',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(tenant_id, parent_user_id, student_id)
        );
        CREATE INDEX IF NOT EXISTS idx_school_ps_links_parent ON local_school_parent_student_links(tenant_id, parent_user_id);
        CREATE INDEX IF NOT EXISTS idx_school_ps_links_student ON local_school_parent_student_links(tenant_id, student_id);
      `);
    } catch {}

    ensureNormalizedWorkspaceTables(sqliteDb);
    migrateAllLegacyWorkspaces(sqliteDb);
    ensureRolloverReminderTables(sqliteDb);

    // Step S4: Ensure version, is_synced, updated_at columns across all synced School ERP tables
    const syncAwareTables = [
      'local_school_branches',
      'local_school_wings',
      'local_school_students',
      'local_school_fees',
      'local_school_attendance',
      'local_school_staff',
      'local_school_principals',
      'local_school_teachers',
      'local_school_face_profiles',
      'local_school_fingerprint_profiles',
      'local_school_hardware_devices',
      'local_school_attendance_policy',
      'local_school_exams',
      'local_school_results',
      'local_school_admissions',
      'local_school_homework',
      'local_school_homework_submissions',
      'local_school_study_materials',
      'local_school_messages',
      'local_school_leaves',
      'local_school_concessions',
      'local_school_complaints',
      'local_school_lesson_plans',
      'local_school_substitutions',
      'local_school_audit_logs',
      'local_school_reconciliation',
      'local_school_petty_vouchers',
      'local_school_workspaces',
      'local_school_parent_student_links',
      'local_school_payment_gateways',
      'local_school_gateway_settings',
      'local_school_payment_transactions',
      'local_school_print_verifications',
      'local_school_qr_scan_logs',
      'local_school_qr_scanner_access',
      'local_school_live_rooms',
      'local_school_live_participants',
      'local_school_live_recordings',
      'local_school_live_chat_logs',
      'local_school_live_policies',
      'local_school_timetables',
      'local_school_transport_routes',
      'local_school_library_books',
      'local_school_library_circulation',
      'local_school_hostel_rooms',
      'local_school_payroll',
      'local_school_alumni',
      'local_school_promotion_batches',
      'local_school_promotion_logs',
      'local_school_fee_reminder_schedules',
      'local_school_fee_reminder_logs',
      'local_school_visitor_passes',
      'local_school_medical_records',
      'local_school_disciplinary_incidents',
      'local_school_assets',
      'local_school_stock_logs',
      'local_school_expenses',
      'local_school_events',
      'local_school_campus_feed',
      'local_school_inspections',
      'local_school_syllabus'
    ];
    for (const tbl of syncAwareTables) {
      safeAddCol(tbl, 'is_synced', 'INTEGER DEFAULT 0');
      safeAddCol(tbl, 'version', 'INTEGER DEFAULT 1');
      safeAddCol(tbl, 'updated_at', "TEXT DEFAULT ''");
    }

    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS local_hybrid_sync_state (
        table_name TEXT PRIMARY KEY,
        last_pulled_at TEXT DEFAULT '',
        last_pushed_at TEXT DEFAULT '',
        pushed_count INTEGER DEFAULT 0,
        pulled_count INTEGER DEFAULT 0,
        conflict_count INTEGER DEFAULT 0,
        retry_count INTEGER DEFAULT 0,
        next_retry_at TEXT DEFAULT '',
        last_status TEXT DEFAULT 'IDLE',
        last_error TEXT DEFAULT '',
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_hybrid_sync_conflicts (
        id TEXT PRIMARY KEY,
        table_name TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        record_key TEXT NOT NULL,
        local_version INTEGER DEFAULT 1,
        remote_version INTEGER DEFAULT 1,
        local_updated_at TEXT DEFAULT '',
        remote_updated_at TEXT DEFAULT '',
        resolution TEXT DEFAULT 'REMOTE_WINS',
        local_snapshot_json TEXT DEFAULT '{}',
        remote_snapshot_json TEXT DEFAULT '{}',
        resolved_by TEXT DEFAULT 'auto-crdt',
        resolved_at TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS local_hybrid_sync_failures (
        table_name TEXT NOT NULL,
        record_key TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        attempts INTEGER DEFAULT 1,
        next_retry_at TEXT NOT NULL,
        last_error TEXT DEFAULT '',
        dead_lettered INTEGER DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (table_name, record_key)
      );
      CREATE INDEX IF NOT EXISTS idx_hybrid_sync_conflicts_tenant ON local_hybrid_sync_conflicts (tenant_id, resolution, created_at);
      CREATE INDEX IF NOT EXISTS idx_hybrid_sync_failures_retry ON local_hybrid_sync_failures (dead_lettered, next_retry_at);

      CREATE TABLE IF NOT EXISTS local_school_master_invoices (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        invoice_no TEXT,
        title TEXT NOT NULL,
        type TEXT DEFAULT 'General',
        recipient_name TEXT,
        recipient_role TEXT DEFAULT 'Vendor',
        amount REAL DEFAULT 0,
        discount REAL DEFAULT 0,
        tax REAL DEFAULT 0,
        net_payable REAL DEFAULT 0,
        due_date TEXT,
        status TEXT DEFAULT 'UNPAID',
        payment_method TEXT DEFAULT '',
        transaction_ref TEXT DEFAULT '',
        line_items_json TEXT DEFAULT '[]',
        notes TEXT DEFAULT '',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS local_school_promissory_bonds (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        bond_no TEXT,
        student_id TEXT,
        roll_no TEXT,
        student_name TEXT,
        grade TEXT DEFAULT '',
        guardian_name TEXT,
        guardian_phone TEXT,
        cnic_no TEXT,
        total_remaining_bakaya REAL DEFAULT 0,
        down_payment REAL DEFAULT 0,
        waiver_amount REAL DEFAULT 0,
        installments_count INTEGER DEFAULT 1,
        installments_json TEXT DEFAULT '[]',
        status TEXT DEFAULT 'ACTIVE',
        notes TEXT DEFAULT '',
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS local_school_library_alert_logs (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
        branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
        wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
        circulation_id TEXT,
        borrower_id TEXT,
        borrower_name TEXT,
        book_title TEXT,
        fine_amount REAL DEFAULT 0,
        channel TEXT DEFAULT 'WHATSAPP',
        status TEXT DEFAULT 'DISPATCHED',
        sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        version INTEGER DEFAULT 1,
        is_synced INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
  } catch {}
}
