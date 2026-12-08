-- ===========================================================================
-- SCHOOL & COLLEGE BUSINESS DOMAIN SCHEMA (MULTI-TENANT + ENCRYPTED PII)
-- ===========================================================================

-- Multi-Campus Branches & Academic Wings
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

-- Students Directory
CREATE TABLE IF NOT EXISTS local_school_students (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  roll_no TEXT NOT NULL,
  full_name TEXT NOT NULL,
  grade TEXT NOT NULL,
  section TEXT DEFAULT 'A',
  gender TEXT DEFAULT 'Male',
  dob TEXT,
  student_bform TEXT,
  passport_no TEXT,
  nationality TEXT DEFAULT 'Pakistani',
  blood_group TEXT DEFAULT 'B+',
  guardian_name TEXT,
  guardian_relation TEXT DEFAULT 'Father',
  guardian_cnic TEXT,
  guardian_occupation TEXT,
  guardian_email TEXT,
  phone TEXT,
  emergency_contact TEXT,
  address TEXT,
  previous_school TEXT,
  medical_conditions TEXT,
  fee_amount REAL DEFAULT 18000,
  due_bakaya REAL DEFAULT 0,
  fee_status TEXT DEFAULT 'PENDING',
  attendance_rate TEXT DEFAULT '96%',
  admission_date TEXT,
  status TEXT DEFAULT 'ACTIVE',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Fee Collection & Invoices
CREATE TABLE IF NOT EXISTS local_school_fees (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  challan_no TEXT NOT NULL,
  student_id TEXT,
  student_name TEXT NOT NULL,
  roll_no TEXT NOT NULL,
  grade TEXT NOT NULL,
  month TEXT NOT NULL,
  tuition REAL DEFAULT 0,
  lab_fee REAL DEFAULT 0,
  discount REAL DEFAULT 0,
  total REAL NOT NULL,
  status TEXT DEFAULT 'PENDING',
  payment_mode TEXT,
  resource_reference TEXT,
  collected_by TEXT,
  collector_role TEXT DEFAULT 'owner',
  due_date TEXT,
  paid_date TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Biometric & Camera Face Verification Attendance Ledger
CREATE TABLE IF NOT EXISTS local_school_attendance (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  student_id TEXT NOT NULL,
  roll_no TEXT NOT NULL,
  student_name TEXT NOT NULL,
  grade TEXT NOT NULL,
  member_category TEXT DEFAULT 'student',
  status TEXT NOT NULL,
  date TEXT NOT NULL,
  check_in_time TEXT,
  scheduled_start_time TEXT DEFAULT '08:00',
  late_minutes INTEGER DEFAULT 0,
  late_by_label TEXT,
  punch_type TEXT DEFAULT 'IN',
  gate_name TEXT DEFAULT 'Main Turnstile 01',
  verification_mode TEXT DEFAULT 'face_camera',
  confidence_score REAL DEFAULT 0,
  verified_by TEXT DEFAULT 'Camera Face Verification',
  marked_by_role TEXT DEFAULT 'owner',
  remarks TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Non-Teaching Campus Staff Directory
CREATE TABLE IF NOT EXISTS local_school_staff (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  emp_code TEXT NOT NULL,
  name TEXT NOT NULL,
  father_name TEXT,
  cnic TEXT,
  passport_no TEXT,
  nationality TEXT DEFAULT 'Pakistani',
  gender TEXT DEFAULT 'Male',
  dob TEXT,
  blood_group TEXT DEFAULT 'B+',
  role_title TEXT NOT NULL,
  department TEXT DEFAULT 'Administration',
  phone TEXT,
  emergency_contact TEXT,
  address TEXT,
  shift TEXT DEFAULT 'Morning (07:30 AM - 03:00 PM)',
  status TEXT DEFAULT 'ACTIVE',
  attendance_status TEXT DEFAULT 'Absent',
  face_enrolled INTEGER DEFAULT 0,
  lite_enabled INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Principal & Campus Executive Leadership Directory
CREATE TABLE IF NOT EXISTS local_school_principals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  emp_code TEXT NOT NULL,
  name TEXT NOT NULL,
  father_name TEXT,
  cnic TEXT,
  passport_no TEXT,
  nationality TEXT DEFAULT 'Pakistani',
  gender TEXT DEFAULT 'Male',
  dob TEXT,
  blood_group TEXT DEFAULT 'O+',
  role_title TEXT NOT NULL,
  department TEXT DEFAULT 'Executive Directorate',
  phone TEXT,
  emergency_contact TEXT,
  email TEXT,
  address TEXT,
  shift TEXT DEFAULT 'Full Day (07:30 AM - 04:00 PM)',
  status TEXT DEFAULT 'ACTIVE',
  attendance_status TEXT DEFAULT 'Absent',
  face_enrolled INTEGER DEFAULT 0,
  fingerprint_enrolled INTEGER DEFAULT 0,
  lite_enabled INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Camera Face Biometric Profiles (Students, Teachers, Staff, Principal)
CREATE TABLE IF NOT EXISTS local_school_face_profiles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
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

-- Biometric Fingerprint Profiles (Students, Teachers, Staff, Principal)
CREATE TABLE IF NOT EXISTS local_school_fingerprint_profiles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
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

-- Dedicated Attendance Hardware Devices (ZKTeco, Hikvision, eSSL, USB Optical, RFID, Turnstile)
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

-- School Owner Attendance Setup, Lite Controls & Access Matrix
CREATE TABLE IF NOT EXISTS local_school_attendance_policy (
  tenant_id TEXT PRIMARY KEY,
  policy_json TEXT NOT NULL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Faculty Directory & Payroll
CREATE TABLE IF NOT EXISTS local_school_teachers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  emp_code TEXT NOT NULL,
  name TEXT NOT NULL,
  father_name TEXT,
  designation TEXT NOT NULL,
  department TEXT NOT NULL,
  subject TEXT,
  qualification TEXT,
  classes TEXT,
  incharge_class TEXT,
  gender TEXT DEFAULT 'Male',
  dob TEXT,
  blood_group TEXT DEFAULT 'B+',
  cnic TEXT,
  passport_no TEXT,
  nationality TEXT DEFAULT 'Pakistani',
  phone TEXT NOT NULL,
  emergency_contact TEXT,
  email TEXT,
  address TEXT,
  salary TEXT NOT NULL,
  basic_salary REAL DEFAULT 0,
  salary_status TEXT DEFAULT 'Pending',
  last_salary_month TEXT,
  status TEXT DEFAULT 'ACTIVE',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Exams & Scorecards
CREATE TABLE IF NOT EXISTS local_school_exams (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  exam_code TEXT NOT NULL,
  title TEXT NOT NULL,
  grade TEXT NOT NULL,
  subject TEXT NOT NULL,
  total_marks REAL NOT NULL,
  passing_marks REAL NOT NULL,
  exam_date TEXT NOT NULL,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_results (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  exam_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  roll_no TEXT NOT NULL,
  student_name TEXT NOT NULL,
  grade TEXT NOT NULL,
  subject TEXT NOT NULL,
  marks_obtained REAL NOT NULL,
  total_marks REAL NOT NULL,
  percentage REAL NOT NULL,
  grade_letter TEXT NOT NULL,
  remarks TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Admission Applications Registry
CREATE TABLE IF NOT EXISTS local_school_admissions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  applicant TEXT NOT NULL,
  applied_for TEXT NOT NULL,
  section TEXT DEFAULT 'A',
  roll_no TEXT,
  father_name TEXT NOT NULL,
  relation TEXT DEFAULT 'Father',
  father_cnic TEXT,
  student_bform TEXT,
  dob TEXT,
  gender TEXT DEFAULT 'Male',
  blood_group TEXT DEFAULT 'B+',
  phone TEXT NOT NULL,
  email TEXT,
  father_occupation TEXT,
  address TEXT,
  previous_school TEXT,
  emergency_contact TEXT,
  medical_notes TEXT,
  admission_fee REAL DEFAULT 25000,
  tuition_fee REAL DEFAULT 18000,
  discount REAL DEFAULT 0,
  initial_payment_status TEXT DEFAULT 'Paid',
  score TEXT,
  status TEXT DEFAULT 'Pending',
  source TEXT DEFAULT 'School Office Direct',
  decision_remarks TEXT,
  date TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Daily Homework & Digital Diary
CREATE TABLE IF NOT EXISTS local_school_homework (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  grade TEXT NOT NULL,
  section TEXT DEFAULT 'All Sections',
  chapter_topic TEXT,
  assigned_date TEXT,
  due_date TEXT,
  due_time TEXT DEFAULT '11:59 PM',
  submission_mode TEXT DEFAULT 'Online Upload + Written',
  priority TEXT DEFAULT 'Normal',
  estimated_minutes INTEGER DEFAULT 30,
  external_link TEXT,
  description TEXT NOT NULL,
  teacher_name TEXT,
  teacher_id TEXT,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_data TEXT,
  resource_kind TEXT DEFAULT 'Homework',
  max_marks REAL DEFAULT 10,
  status TEXT DEFAULT 'Active',
  submissions_count INTEGER DEFAULT 0,
  total_count INTEGER DEFAULT 30,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Student Two-Way Homework Submissions & Teacher Checking
CREATE TABLE IF NOT EXISTS local_school_homework_submissions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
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

-- Teacher Uploaded Study Notes, Worksheets & Class Resources
CREATE TABLE IF NOT EXISTS local_school_study_materials (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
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

-- Direct Teacher-Parent Two-Way Communication Thread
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

-- Parent Student Leave Applications
CREATE TABLE IF NOT EXISTS local_school_leaves (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  child_id TEXT NOT NULL,
  child_name TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT DEFAULT 'Pending Review',
  submitted_date TEXT,
  leave_type TEXT DEFAULT 'Student Leave',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Fee Concession & Scholarship Approvals
CREATE TABLE IF NOT EXISTS local_school_concessions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  student_id TEXT,
  student_name TEXT NOT NULL,
  roll_no TEXT,
  grade TEXT NOT NULL,
  guardian_name TEXT,
  guardian_occupation TEXT,
  guardian_income TEXT,
  regular_fee REAL DEFAULT 0,
  revised_fee REAL DEFAULT 0,
  requested_discount TEXT,
  category TEXT,
  reason TEXT,
  status TEXT DEFAULT 'Pending Review',
  approved_by TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Parent Grievances & Complaints
CREATE TABLE IF NOT EXISTS local_school_complaints (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  parent_name TEXT NOT NULL,
  student_name TEXT NOT NULL,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  priority TEXT DEFAULT 'Routine',
  assigned_incharge TEXT,
  investigation_notes TEXT,
  status TEXT DEFAULT 'In Progress',
  date TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Faculty Lesson Plans
CREATE TABLE IF NOT EXISTS local_school_lesson_plans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  teacher_id TEXT,
  teacher_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  grade TEXT NOT NULL,
  topic TEXT NOT NULL,
  objective TEXT,
  date TEXT,
  status TEXT DEFAULT 'Planned',
  moderator_notes TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Substitute Period Arrangements
CREATE TABLE IF NOT EXISTS local_school_substitutions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  absent_teacher TEXT NOT NULL,
  substitute_teacher TEXT NOT NULL,
  grade TEXT NOT NULL,
  subject TEXT NOT NULL,
  period TEXT NOT NULL,
  date TEXT,
  notes TEXT,
  status TEXT DEFAULT 'Confirmed Cover',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Institutional Audit Trail
CREATE TABLE IF NOT EXISTS local_school_audit_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  timestamp TEXT NOT NULL,
  operator_name TEXT NOT NULL,
  operator_role TEXT NOT NULL,
  action_type TEXT NOT NULL,
  category TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  entity_description TEXT,
  details TEXT,
  severity TEXT DEFAULT 'Normal Audit',
  verified_by TEXT,
  ip_address TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Fee Reconciliation Ledger
CREATE TABLE IF NOT EXISTS local_school_reconciliation (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
  date TEXT NOT NULL,
  counter_cash REAL DEFAULT 0,
  bank_meezan REAL DEFAULT 0,
  bank_hbl REAL DEFAULT 0,
  online_digital REAL DEFAULT 0,
  total_billed REAL DEFAULT 0,
  actual_collected REAL DEFAULT 0,
  variance_amount REAL DEFAULT 0,
  status TEXT DEFAULT 'Balanced & Cleared',
  cashier_name TEXT,
  verified_by_auditor TEXT,
  submitted_by_role TEXT DEFAULT 'accountant',
  principal_collected REAL DEFAULT 0,
  accountant_collected REAL DEFAULT 0,
  online_collected REAL DEFAULT 0,
  opening_vault_cash REAL DEFAULT 0,
  petty_expenses REAL DEFAULT 0,
  closing_vault_cash REAL DEFAULT 0,
  bank_deposit_slip_no TEXT,
  owner_approval_status TEXT DEFAULT 'Pending Owner Review',
  owner_remarks TEXT,
  approved_by TEXT,
  approved_at TEXT,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Per-Tenant School Workspace Snapshot
CREATE TABLE IF NOT EXISTS local_school_workspaces (
  tenant_id TEXT PRIMARY KEY,
  school_name TEXT,
  payload_json TEXT NOT NULL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Accountant Counter Itemized Petty Cash Vouchers
CREATE TABLE IF NOT EXISTS local_school_petty_vouchers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-LHR-01',
  wing_id TEXT DEFAULT 'WNG-LHR-SR',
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

-- Owner-Configured Dynamic Table Schemas & Form Fields (Mirrored across portals)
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

-- Dynamic Custom Table Rows & Form Submission Entries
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

-- Dynamic Custom Cell Values (Including Portal Form Custom Inputs)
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

-- School Payment Gateways Registry (Owner-Controlled Pakistan Native & Custom Channels)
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

-- School Payment Gateway Global Settings (Strictly Owner-Controlled)
CREATE TABLE IF NOT EXISTS local_school_gateway_settings (
  tenant_id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL,
  is_synced INTEGER DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- School Payment Gateway Transactions & Verification Ledger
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
  proof_screenshot TEXT DEFAULT '',
  submitted_by_name TEXT,
  submitted_by_role TEXT DEFAULT 'parent',
  verified_by TEXT,
  verified_at TEXT,
  rejection_reason TEXT,
  linked_fee_id TEXT,
  provider_session_id TEXT DEFAULT '',
  checkout_url TEXT DEFAULT '',
  checkout_mode TEXT DEFAULT 'manual_slip',
  custom_fields_json TEXT DEFAULT '{}',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- School Payment Gateway Webhook Replay Idempotency Registry (Step 3.2)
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

-- Multi-Branch & Wing Query Indexes
CREATE INDEX IF NOT EXISTS idx_school_wings_tenant_branch ON local_school_wings (tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_school_students_branch_wing ON local_school_students (tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_school_fees_branch_wing ON local_school_fees (tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_school_attendance_branch_wing ON local_school_attendance (tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_school_teachers_branch_wing ON local_school_teachers (tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_school_admissions_branch_wing ON local_school_admissions (tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_school_reconciliation_branch ON local_school_reconciliation (tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_school_petty_branch ON local_school_petty_vouchers (tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_school_pg_gateways_tenant ON local_school_payment_gateways (tenant_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_school_pg_txns_tenant_status ON local_school_payment_transactions (tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_school_pg_txns_student ON local_school_payment_transactions (tenant_id, student_id);
CREATE INDEX IF NOT EXISTS idx_school_pg_txns_session ON local_school_payment_transactions (tenant_id, provider_session_id);
CREATE INDEX IF NOT EXISTS idx_school_pg_webhooks_tenant ON local_school_webhook_events (tenant_id, provider_key, processed_at);

-- QR Print Verification Ledger (Anti-Fake / Anti-Tamper Cryptographic Print Registry)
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

-- QR Scan Verification Audit Logs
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

-- Owner-Controlled QR Scanner Access Policy
CREATE TABLE IF NOT EXISTS local_school_qr_scanner_access (
  tenant_id TEXT PRIMARY KEY,
  policy_json TEXT NOT NULL,
  updated_by TEXT DEFAULT 'School Owner',
  is_synced INTEGER DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_school_print_verif_tenant_pid ON local_school_print_verifications (tenant_id, print_id);
CREATE INDEX IF NOT EXISTS idx_school_print_verif_tenant_type ON local_school_print_verifications (tenant_id, doc_type, created_at);
CREATE INDEX IF NOT EXISTS idx_school_qr_scans_tenant ON local_school_qr_scan_logs (tenant_id, created_at);

-- ===========================================================================
-- LIVE CLASSES, EXECUTIVE MEETINGS & REMOTE SCHOOL GOVERNANCE
-- ===========================================================================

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
  file_path TEXT DEFAULT '',
  mime_type TEXT DEFAULT '',
  file_size_bytes INTEGER DEFAULT 0,
  storage_provider TEXT DEFAULT 'local_vault',
  approval_status TEXT DEFAULT 'pending',
  approved_by TEXT DEFAULT '',
  expires_at TEXT DEFAULT '',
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
  recording_vault_json TEXT DEFAULT '{}',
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

CREATE INDEX IF NOT EXISTS idx_school_live_rooms_tenant_date ON local_school_live_rooms (tenant_id, scheduled_date, status);
CREATE INDEX IF NOT EXISTS idx_school_live_rooms_branch_wing ON local_school_live_rooms (tenant_id, branch_id, wing_id);
CREATE INDEX IF NOT EXISTS idx_school_live_part_room ON local_school_live_participants (tenant_id, room_id, role);
CREATE INDEX IF NOT EXISTS idx_school_live_rec_tenant ON local_school_live_recordings (tenant_id, approval_status, created_at);
CREATE INDEX IF NOT EXISTS idx_school_live_chat_room ON local_school_live_chat_logs (tenant_id, room_id, created_at);
CREATE INDEX IF NOT EXISTS idx_school_live_wb_tenant_exp ON local_school_live_whiteboards (tenant_id, expires_at);

CREATE TABLE IF NOT EXISTS local_school_academic_doc_policy (
  tenant_id TEXT PRIMARY KEY,
  policy_json TEXT NOT NULL,
  updated_by TEXT DEFAULT 'School Owner',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_academic_doc_issuances (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT DEFAULT 'BR-MAIN',
  wing_id TEXT DEFAULT 'WNG-MAIN',
  student_id TEXT NOT NULL,
  roll_no TEXT DEFAULT '',
  student_name TEXT NOT NULL,
  grade TEXT DEFAULT '',
  doc_type TEXT NOT NULL CHECK(doc_type IN ('result_card', 'marksheet')),
  serial_no TEXT NOT NULL,
  exam_title TEXT DEFAULT '',
  session_label TEXT DEFAULT '',
  total_marks REAL DEFAULT 0,
  obtained_marks REAL DEFAULT 0,
  percentage REAL DEFAULT 0,
  overall_grade TEXT DEFAULT '',
  gpa TEXT DEFAULT '',
  result_status TEXT DEFAULT 'PASS',
  promotion_status TEXT DEFAULT '',
  attendance_percent TEXT DEFAULT '',
  class_rank TEXT DEFAULT '',
  issued_by_role TEXT DEFAULT 'owner',
  issued_by_name TEXT DEFAULT 'School Owner',
  released_to_family INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_school_acad_doc_tenant_type ON local_school_academic_doc_issuances (tenant_id, doc_type, created_at);
CREATE INDEX IF NOT EXISTS idx_school_acad_doc_tenant_student ON local_school_academic_doc_issuances (tenant_id, student_id, doc_type);

-- Step 3.3: Normalized School Workspace Tables (migrated out of local_school_workspaces.payload_json)
CREATE TABLE IF NOT EXISTS local_school_timetables (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  period TEXT DEFAULT '',
  time_slot TEXT DEFAULT '',
  day_of_week TEXT DEFAULT 'Monday',
  subject TEXT NOT NULL DEFAULT '',
  teacher_id TEXT DEFAULT '',
  teacher_name TEXT DEFAULT '',
  room TEXT DEFAULT '',
  grade TEXT DEFAULT '',
  section TEXT DEFAULT '',
  topic TEXT DEFAULT '',
  delivery_mode TEXT DEFAULT 'auto',
  last_held_date TEXT DEFAULT '',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_transport_routes (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  route_name TEXT NOT NULL DEFAULT '',
  vehicle_no TEXT DEFAULT '',
  driver_name TEXT DEFAULT '',
  driver_phone TEXT DEFAULT '',
  monthly_fee REAL DEFAULT 0,
  capacity INTEGER DEFAULT 0,
  enrolled_students INTEGER DEFAULT 0,
  status TEXT DEFAULT 'Active',
  notes TEXT DEFAULT '',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_library_books (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  isbn TEXT DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  author TEXT DEFAULT '',
  category TEXT DEFAULT 'General',
  genre TEXT DEFAULT '',
  subject TEXT DEFAULT '',
  academic_grade_level TEXT DEFAULT '',
  tags_json TEXT DEFAULT '[]',
  total_copies INTEGER DEFAULT 1,
  available_copies INTEGER DEFAULT 1,
  rack_no TEXT DEFAULT '',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_library_circulation (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  issue_no TEXT DEFAULT '',
  book_id TEXT NOT NULL DEFAULT '',
  book_title TEXT DEFAULT '',
  isbn TEXT DEFAULT '',
  borrower_type TEXT DEFAULT 'Student',
  borrower_name TEXT NOT NULL DEFAULT '',
  borrower_id TEXT DEFAULT '',
  grade_or_dept TEXT DEFAULT '',
  issue_date TEXT DEFAULT '',
  due_date TEXT DEFAULT '',
  return_date TEXT DEFAULT '',
  status TEXT DEFAULT 'Issued',
  overdue_days INTEGER DEFAULT 0,
  fine_amount REAL DEFAULT 0,
  condition_notes TEXT DEFAULT '',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_hostel_rooms (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  room_no TEXT NOT NULL DEFAULT '',
  floor TEXT DEFAULT '',
  capacity INTEGER DEFAULT 0,
  occupied INTEGER DEFAULT 0,
  warden TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  mess_fee REAL DEFAULT 0,
  status TEXT DEFAULT 'Available',
  resident_students_json TEXT DEFAULT '[]',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_payroll (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  staff_id TEXT DEFAULT '',
  staff_name TEXT NOT NULL DEFAULT '',
  role_title TEXT DEFAULT '',
  month TEXT NOT NULL DEFAULT '',
  base_salary REAL DEFAULT 0,
  allowances REAL DEFAULT 0,
  deductions REAL DEFAULT 0,
  net_payable REAL DEFAULT 0,
  status TEXT DEFAULT 'Processing',
  payment_method TEXT DEFAULT 'Bank Transfer',
  disbursed_date TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_alumni (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  name TEXT NOT NULL DEFAULT '',
  roll_no TEXT DEFAULT '',
  batch_year TEXT DEFAULT '',
  matric_class TEXT DEFAULT '',
  slc_number TEXT DEFAULT '',
  institute TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  achievements TEXT DEFAULT '',
  gpa TEXT DEFAULT '',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_school_timetables_scope ON local_school_timetables (tenant_id, branch_id, wing_id, grade, day_of_week);
CREATE INDEX IF NOT EXISTS idx_school_transport_scope ON local_school_transport_routes (tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_school_lib_books_scope ON local_school_library_books (tenant_id, branch_id, wing_id, category);
CREATE INDEX IF NOT EXISTS idx_school_lib_books_isbn ON local_school_library_books (tenant_id, isbn);
CREATE INDEX IF NOT EXISTS idx_school_lib_circ_scope ON local_school_library_circulation (tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_school_lib_circ_borrower ON local_school_library_circulation (tenant_id, borrower_id);
CREATE INDEX IF NOT EXISTS idx_school_lib_circ_book ON local_school_library_circulation (tenant_id, book_id);
CREATE INDEX IF NOT EXISTS idx_school_hostel_scope ON local_school_hostel_rooms (tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_school_payroll_scope ON local_school_payroll (tenant_id, branch_id, wing_id, month, status);
CREATE INDEX IF NOT EXISTS idx_school_payroll_staff ON local_school_payroll (tenant_id, staff_id);
CREATE INDEX IF NOT EXISTS idx_school_alumni_scope ON local_school_alumni (tenant_id, branch_id, wing_id, batch_year);
CREATE INDEX IF NOT EXISTS idx_school_alumni_slc ON local_school_alumni (tenant_id, slc_number);

-- Step 3.4: Academic Year Rollover & Automated Fee-Defaulter Reminders
CREATE TABLE IF NOT EXISTS local_school_promotion_batches (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  from_session TEXT NOT NULL DEFAULT '',
  to_session TEXT NOT NULL DEFAULT '',
  from_grade TEXT DEFAULT '',
  to_grade TEXT DEFAULT '',
  to_section TEXT DEFAULT '',
  action TEXT NOT NULL DEFAULT 'promote',
  carry_forward_dues INTEGER DEFAULT 1,
  students_count INTEGER DEFAULT 0,
  total_carried_due REAL DEFAULT 0,
  graduated_count INTEGER DEFAULT 0,
  executed_by TEXT DEFAULT 'School Owner',
  executed_by_role TEXT DEFAULT 'owner',
  notes TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_promotion_logs (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  batch_id TEXT NOT NULL,
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  student_id TEXT NOT NULL,
  roll_no TEXT DEFAULT '',
  student_name TEXT DEFAULT '',
  from_grade TEXT DEFAULT '',
  from_section TEXT DEFAULT '',
  to_grade TEXT DEFAULT '',
  to_section TEXT DEFAULT '',
  action TEXT NOT NULL DEFAULT 'promote',
  previous_due_bakaya REAL DEFAULT 0,
  unpaid_fees_added REAL DEFAULT 0,
  carried_due_bakaya REAL DEFAULT 0,
  previous_fee_amount REAL DEFAULT 0,
  new_fee_amount REAL DEFAULT 0,
  alumni_id TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_fee_reminder_schedules (
  tenant_id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL DEFAULT 'ALL',
  wing_id TEXT NOT NULL DEFAULT 'ALL',
  enabled INTEGER DEFAULT 0,
  channel TEXT NOT NULL DEFAULT 'WHATSAPP',
  day_of_month INTEGER DEFAULT 10,
  min_due_amount REAL DEFAULT 1,
  cooldown_days INTEGER DEFAULT 7,
  message_template TEXT DEFAULT '',
  last_run_at TEXT DEFAULT '',
  last_run_summary_json TEXT DEFAULT '{}',
  updated_by TEXT DEFAULT 'School Owner',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_school_fee_reminder_logs (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  batch_id TEXT NOT NULL,
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  student_id TEXT NOT NULL,
  roll_no TEXT DEFAULT '',
  student_name TEXT DEFAULT '',
  grade TEXT DEFAULT '',
  recipient TEXT DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'WHATSAPP',
  due_amount REAL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'FAILED',
  provider TEXT DEFAULT '',
  provider_message_id TEXT DEFAULT '',
  error_code TEXT DEFAULT '',
  error_message TEXT DEFAULT '',
  triggered_by TEXT DEFAULT 'School Owner',
  triggered_by_role TEXT DEFAULT 'owner',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_school_promo_batches_tenant ON local_school_promotion_batches (tenant_id, branch_id, created_at);
CREATE INDEX IF NOT EXISTS idx_school_promo_logs_batch ON local_school_promotion_logs (tenant_id, batch_id);
CREATE INDEX IF NOT EXISTS idx_school_promo_logs_student ON local_school_promotion_logs (tenant_id, student_id);
CREATE INDEX IF NOT EXISTS idx_school_fee_rem_logs_tenant ON local_school_fee_reminder_logs (tenant_id, branch_id, created_at);
CREATE INDEX IF NOT EXISTS idx_school_fee_rem_logs_student ON local_school_fee_reminder_logs (tenant_id, student_id, status, created_at);

-- Step 3.5: Extended Normalized School Workspace Tables (10 Secondary Collections)
CREATE TABLE IF NOT EXISTS local_school_visitor_passes (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  visitor_name TEXT NOT NULL DEFAULT '',
  cnic_or_phone TEXT DEFAULT '',
  purpose TEXT DEFAULT '',
  person_to_meet TEXT DEFAULT '',
  gate_pass_no TEXT DEFAULT '',
  check_in_time TEXT DEFAULT '',
  check_out_time TEXT DEFAULT '',
  status TEXT DEFAULT 'In-School',
  vehicle_no TEXT DEFAULT '',
  badge_no TEXT DEFAULT '',
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_medical_records (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  student_id TEXT DEFAULT '',
  student_name TEXT NOT NULL DEFAULT '',
  roll_no TEXT DEFAULT '',
  grade TEXT DEFAULT '',
  blood_group TEXT DEFAULT 'B+',
  vaccination_status TEXT DEFAULT 'Up to Date',
  allergies TEXT DEFAULT 'None',
  chronic_conditions TEXT DEFAULT 'None',
  emergency_contact TEXT DEFAULT '',
  doctor_name TEXT DEFAULT '',
  last_checkup_date TEXT DEFAULT '',
  medical_alert INTEGER DEFAULT 0,
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_disciplinary_incidents (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  student_id TEXT DEFAULT '',
  student_name TEXT NOT NULL DEFAULT '',
  roll_no TEXT DEFAULT '',
  grade TEXT DEFAULT '',
  incident_date TEXT DEFAULT '',
  category TEXT DEFAULT 'Discipline',
  description TEXT DEFAULT '',
  severity TEXT DEFAULT 'Low',
  action_taken TEXT DEFAULT '',
  fine_amount REAL DEFAULT 0,
  parent_notified INTEGER DEFAULT 0,
  status TEXT DEFAULT 'Open',
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_assets (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  asset_code TEXT DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  category TEXT DEFAULT 'Other',
  location TEXT DEFAULT '',
  quantity INTEGER DEFAULT 1,
  unit_value REAL DEFAULT 0,
  condition_status TEXT DEFAULT 'Good',
  custodian TEXT DEFAULT '',
  last_serviced TEXT DEFAULT '',
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_stock_logs (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  ref_no TEXT DEFAULT '',
  asset_id TEXT DEFAULT '',
  asset_code TEXT DEFAULT '',
  asset_name TEXT NOT NULL DEFAULT '',
  category TEXT DEFAULT '',
  location TEXT DEFAULT '',
  direction TEXT DEFAULT 'IN',
  qty_change INTEGER DEFAULT 0,
  previous_qty INTEGER DEFAULT 0,
  new_qty INTEGER DEFAULT 0,
  unit_value REAL DEFAULT 0,
  total_value REAL DEFAULT 0,
  handled_by TEXT DEFAULT '',
  source TEXT DEFAULT 'manual',
  notes TEXT DEFAULT '',
  logged_at TEXT DEFAULT '',
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_expenses (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  title TEXT NOT NULL DEFAULT '',
  category TEXT DEFAULT 'Operations',
  amount REAL DEFAULT 0,
  vendor TEXT DEFAULT '',
  expense_date TEXT DEFAULT '',
  payment_mode TEXT DEFAULT 'Cash',
  receipt_no TEXT DEFAULT '',
  description TEXT DEFAULT '',
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_events (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  title TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  category TEXT DEFAULT 'Academic',
  event_date TEXT DEFAULT '',
  event_time TEXT DEFAULT '',
  venue TEXT DEFAULT '',
  chief_guest TEXT DEFAULT '',
  organizer_name TEXT DEFAULT '',
  status TEXT DEFAULT 'Planning',
  allocated_budget REAL DEFAULT 0,
  sponsor_collections REAL DEFAULT 0,
  ticket_collections REAL DEFAULT 0,
  total_expenses REAL DEFAULT 0,
  net_surplus_or_deficit REAL DEFAULT 0,
  coordinator_teacher TEXT DEFAULT '',
  assigned_teachers_json TEXT DEFAULT '[]',
  sub_tasks_json TEXT DEFAULT '[]',
  expense_items_json TEXT DEFAULT '[]',
  is_published_to_portals INTEGER DEFAULT 0,
  published_at TEXT DEFAULT '',
  attending_students_count INTEGER DEFAULT 0,
  attending_parents_count INTEGER DEFAULT 0,
  dress_code TEXT DEFAULT '',
  student_rsvpd INTEGER DEFAULT 0,
  parent_rsvpd INTEGER DEFAULT 0,
  read_receipts_json TEXT DEFAULT '[]',
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_campus_feed (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  author_name TEXT NOT NULL DEFAULT '',
  author_role TEXT DEFAULT 'Admin',
  author_designation TEXT DEFAULT '',
  author_department TEXT DEFAULT '',
  author_staff_id TEXT DEFAULT '',
  dispatch_ref_no TEXT DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  content TEXT DEFAULT '',
  category TEXT DEFAULT 'Announcement',
  purpose_category TEXT DEFAULT '',
  target_class TEXT DEFAULT 'All Classes',
  target_audience TEXT DEFAULT 'All Parents & Students',
  urgency TEXT DEFAULT 'Normal',
  posted_at TEXT DEFAULT '',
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
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_inspections (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  round_time TEXT DEFAULT '',
  wing TEXT DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  uniform_discipline TEXT DEFAULT 'Satisfactory',
  uniform_check TEXT DEFAULT 'Satisfactory',
  teacher_punctuality TEXT DEFAULT 'On Time',
  cleanliness_rating INTEGER DEFAULT 9,
  cleanliness_score INTEGER DEFAULT 9,
  remarks TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  action_required TEXT DEFAULT '',
  logged_by TEXT DEFAULT '',
  inspector_name TEXT DEFAULT '',
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS local_school_syllabus (
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  branch_id TEXT NOT NULL DEFAULT 'BR-LHR-01',
  wing_id TEXT NOT NULL DEFAULT 'WNG-LHR-SR',
  grade TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  teacher_name TEXT DEFAULT '',
  total_chapters INTEGER DEFAULT 1,
  completed_chapters INTEGER DEFAULT 0,
  percentage INTEGER DEFAULT 0,
  status TEXT DEFAULT 'On Track',
  last_reviewed TEXT DEFAULT '',
  exam_portion_covered INTEGER DEFAULT 0,
  target_exam TEXT DEFAULT '',
  version INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_school_visitors_scope ON local_school_visitor_passes (tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_school_medical_scope ON local_school_medical_records (tenant_id, branch_id, wing_id, student_id);
CREATE INDEX IF NOT EXISTS idx_school_disciplinary_scope ON local_school_disciplinary_incidents (tenant_id, branch_id, wing_id, student_id, status);
CREATE INDEX IF NOT EXISTS idx_school_assets_scope ON local_school_assets (tenant_id, branch_id, wing_id, category, asset_code);
CREATE INDEX IF NOT EXISTS idx_school_stock_logs_scope ON local_school_stock_logs (tenant_id, branch_id, wing_id, asset_id, direction);
CREATE INDEX IF NOT EXISTS idx_school_expenses_scope ON local_school_expenses (tenant_id, branch_id, wing_id, category, expense_date);
CREATE INDEX IF NOT EXISTS idx_school_events_scope ON local_school_events (tenant_id, branch_id, wing_id, status, is_published_to_portals);
CREATE INDEX IF NOT EXISTS idx_school_campus_feed_scope ON local_school_campus_feed (tenant_id, branch_id, wing_id, is_pinned, target_audience);
CREATE INDEX IF NOT EXISTS idx_school_inspections_scope ON local_school_inspections (tenant_id, branch_id, wing_id, round_time);
CREATE INDEX IF NOT EXISTS idx_school_syllabus_scope ON local_school_syllabus (tenant_id, branch_id, wing_id, grade, subject);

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

CREATE INDEX IF NOT EXISTS idx_school_master_invoices_scope ON local_school_master_invoices (tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_school_promissory_bonds_scope ON local_school_promissory_bonds (tenant_id, branch_id, wing_id, status);
CREATE INDEX IF NOT EXISTS idx_school_library_alert_logs_scope ON local_school_library_alert_logs (tenant_id, branch_id, wing_id, status);




