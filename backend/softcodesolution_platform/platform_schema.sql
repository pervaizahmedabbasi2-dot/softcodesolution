-- ===========================================================================
-- SOFTCODE SOLUTION MASTER PLATFORM, COMPANY OPERATIONS & SECURITY SCHEMA
-- ===========================================================================

-- 1. Master Registered Clients / Tenants Registry
CREATE TABLE IF NOT EXISTS local_tenants (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  tenant_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  country_code TEXT NOT NULL,
  phone TEXT NOT NULL,
  company_name TEXT NOT NULL,
  business_reg_no TEXT,
  business_type TEXT NOT NULL,
  business_size TEXT NOT NULL,
  country TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  postal_code TEXT,
  address TEXT NOT NULL,
  custom_domain TEXT,
  hear_about_us TEXT,
  password_hash TEXT NOT NULL,
  enable_passkey INTEGER DEFAULT 0,
  biometric_hash TEXT,
  terms_accepted INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  status TEXT DEFAULT 'PENDING',
  sync_error_log TEXT,
  version INTEGER DEFAULT 1,
  email_blind_idx TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_local_pending_sync ON local_tenants(is_synced) WHERE is_synced = 0;
CREATE INDEX IF NOT EXISTS idx_local_tenant_id ON local_tenants(tenant_id);
CREATE INDEX IF NOT EXISTS idx_local_email ON local_tenants(email);

-- 2. Intruder Security Vault & 5-Attempt Lockout Evidence Logs
CREATE TABLE IF NOT EXISTS local_intruder_logs (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_blind_idx TEXT,
  ip_address TEXT,
  user_agent TEXT,
  browser TEXT,
  os TEXT,
  device_type TEXT,
  city TEXT,
  country TEXT,
  attempts_count INTEGER DEFAULT 1,
  tenant_id TEXT,
  company_name TEXT,
  owner_name TEXT,
  business_type TEXT,
  owner_phone TEXT,
  camera_snapshot_base64 TEXT,
  status TEXT DEFAULT 'LOCKED',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3. Master Auth Users Table
CREATE TABLE IF NOT EXISTS auth_users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  email_blind_idx TEXT,
  password_hash TEXT NOT NULL,
  role TEXT DEFAULT 'client_admin',
  full_name TEXT DEFAULT '',
  school_role TEXT DEFAULT '',
  linked_entity_id TEXT DEFAULT '',
  linked_student_ids_json TEXT DEFAULT '[]',
  assigned_classes_json TEXT DEFAULT '[]',
  branch_id TEXT DEFAULT '',
  wing_id TEXT DEFAULT '',
  wing_scope_locked INTEGER DEFAULT 0,
  portal_user_id TEXT DEFAULT '',
  status TEXT DEFAULT 'active',
  failed_login_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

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

CREATE TABLE IF NOT EXISTS auth_passkeys (
  id TEXT PRIMARY KEY,
  credential_id TEXT UNIQUE NOT NULL,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  email_blind_idx TEXT,
  public_key_spki TEXT,
  device_label TEXT,
  role TEXT DEFAULT 'client_admin',
  portal_type TEXT DEFAULT 'platform',
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME
);
CREATE INDEX IF NOT EXISTS idx_auth_passkeys_cred ON auth_passkeys(credential_id);
CREATE INDEX IF NOT EXISTS idx_auth_passkeys_email ON auth_passkeys(email_blind_idx);
CREATE INDEX IF NOT EXISTS idx_auth_passkeys_user ON auth_passkeys(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_passkeys_sync ON auth_passkeys(is_synced) WHERE is_synced = 0;

-- 3B. Per-Tenant Envelope & VIP Zero-Knowledge Encryption Key Registry
CREATE TABLE IF NOT EXISTS tenant_crypto_keys (
  tenant_id TEXT PRIMARY KEY,
  wrapped_dek TEXT,
  wrapped_dek_vip TEXT,
  vip_salt TEXT,
  argon2_params TEXT,
  encryption_mode TEXT DEFAULT 'SERVER_MANAGED_ENVELOPE',
  key_version INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3C. Universal Multi-Tenant Encrypted Records Store (SuperAdmin + All 33 Businesses)
CREATE TABLE IF NOT EXISTS encrypted_domain_records (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  domain_key TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  encrypted_payload TEXT NOT NULL,
  payload_hmac TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 4. Platform RBAC Roles Registry
CREATE TABLE IF NOT EXISTS platform_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'ACTIVE',
  users_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_rbac_permissions (
  module TEXT PRIMARY KEY,
  can_read INTEGER DEFAULT 1,
  can_write INTEGER DEFAULT 0,
  can_delete INTEGER DEFAULT 0,
  can_export INTEGER DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_rbac_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role_id TEXT DEFAULT 'client_admin',
  status TEXT DEFAULT 'ACTIVE',
  assigned_at TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_audit_logs (
  id TEXT PRIMARY KEY,
  event_time TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_platform_audit_time ON platform_audit_logs(event_time DESC);

-- 5. Enterprise License Keys Vault
CREATE TABLE IF NOT EXISTS platform_licenses (
  id TEXT PRIMARY KEY,
  license_key TEXT UNIQUE NOT NULL,
  client_name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  tier TEXT DEFAULT 'ENTERPRISE_UNLIMITED',
  max_devices INTEGER DEFAULT 25,
  active_devices INTEGER DEFAULT 0,
  status TEXT DEFAULT 'ACTIVE',
  issue_date TEXT,
  expiry_date TEXT,
  hardware_fingerprint TEXT,
  pq_signature TEXT,
  pq_algorithm TEXT DEFAULT 'ML-DSA-87',
  pq_fingerprint TEXT,
  ed25519_signature TEXT,
  slh_dsa_signature TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 6. SoftCodeSolution Internal Team Members
CREATE TABLE IF NOT EXISTS platform_team_members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL,
  department TEXT DEFAULT 'General',
  status TEXT DEFAULT 'ACTIVE',
  mfa INTEGER DEFAULT 0,
  last_active TEXT,
  permissions_json TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 7. Microservices Catalog & Orchestration Registry
CREATE TABLE IF NOT EXISTS platform_services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  status TEXT DEFAULT 'HEALTHY',
  latency_ms INTEGER DEFAULT 20,
  uptime TEXT DEFAULT '99.99%',
  version TEXT DEFAULT 'v1.0.0',
  rate_limit TEXT,
  description TEXT
);

-- 8. Company Billing Invoices (Transactional Ledger)
CREATE TABLE IF NOT EXISTS platform_invoices (
  id TEXT PRIMARY KEY,
  invoice_no TEXT UNIQUE NOT NULL,
  tenant_id TEXT,
  transaction_id TEXT,
  client_name TEXT NOT NULL,
  customer_email TEXT,
  amount TEXT NOT NULL,
  currency TEXT DEFAULT 'PKR',
  subtotal REAL DEFAULT 0,
  discount_amount REAL DEFAULT 0,
  coupon_code TEXT,
  tax_name TEXT,
  tax_rate REAL DEFAULT 0,
  tax_amount REAL DEFAULT 0,
  total_numeric REAL DEFAULT 0,
  status TEXT DEFAULT 'PENDING',
  plan_name TEXT,
  billing_cycle TEXT DEFAULT 'monthly',
  payment_method TEXT,
  issued_date TEXT,
  due_date TEXT,
  paid_at TEXT,
  line_items_json TEXT,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_inv_tenant ON platform_invoices(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_inv_status ON platform_invoices(status);

-- 9. Payment Gateways & Checkout Transactions
CREATE TABLE IF NOT EXISTS platform_payment_gateways (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gateway_type TEXT NOT NULL,
  currency TEXT NOT NULL,
  enabled INTEGER DEFAULT 1,
  test_mode INTEGER DEFAULT 1,
  config_json TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_transactions (
  id TEXT PRIMARY KEY,
  invoice_number TEXT UNIQUE NOT NULL,
  tenant_id TEXT,
  business_type TEXT,
  customer_name TEXT NOT NULL,
  customer_email TEXT,
  customer_phone TEXT,
  software_title TEXT NOT NULL,
  billing_cycle TEXT DEFAULT 'monthly',
  currency TEXT DEFAULT 'PKR',
  amount TEXT NOT NULL,
  amount_numeric REAL DEFAULT 0,
  gateway_id TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  status TEXT DEFAULT 'PENDING_PAYMENT',
  slip_reference TEXT,
  rejection_reason TEXT,
  gateway_session_id TEXT,
  gateway_payment_intent TEXT,
  paid_at TEXT,
  metadata_json TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_tx_invoice ON platform_transactions(invoice_number);
CREATE INDEX IF NOT EXISTS idx_platform_tx_session ON platform_transactions(gateway_session_id);
CREATE INDEX IF NOT EXISTS idx_platform_tx_tenant ON platform_transactions(tenant_id);

CREATE TABLE IF NOT EXISTS platform_webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  txn_id TEXT,
  status TEXT NOT NULL,
  payload_hash TEXT,
  processed_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 9B. Platform Tenant Wallets, Coupons & Regional Tax Rules
CREATE TABLE IF NOT EXISTS platform_wallets (
  tenant_id TEXT PRIMARY KEY,
  balance REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'PKR',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_wallet_transactions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  txn_type TEXT NOT NULL,
  amount REAL NOT NULL,
  balance_after REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'PKR',
  reference TEXT,
  created_by TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_wallet_tx_tenant ON platform_wallet_transactions(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_coupons (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL DEFAULT 'percentage',
  value REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'PKR',
  max_uses INTEGER DEFAULT 0,
  current_uses INTEGER DEFAULT 0,
  min_amount REAL DEFAULT 0,
  applicable_plans TEXT,
  valid_from TEXT,
  valid_until TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_by TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_coupon_redemptions (
  id TEXT PRIMARY KEY,
  coupon_id TEXT NOT NULL,
  coupon_code TEXT NOT NULL,
  tenant_id TEXT,
  invoice_number TEXT,
  discount_amount REAL NOT NULL DEFAULT 0,
  redeemed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(coupon_code, tenant_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_platform_coupon_red_tenant ON platform_coupon_redemptions(coupon_code, tenant_id);

CREATE TABLE IF NOT EXISTS platform_tax_rules (
  id TEXT PRIMARY KEY,
  country TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'All',
  tax_name TEXT NOT NULL,
  tax_rate REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(country, state, tax_name)
);

-- 10. Multi-Channel Notification Dispatch Logs (WhatsApp / SMS / Email)
CREATE TABLE IF NOT EXISTS platform_notification_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT,
  batch_id TEXT,
  channel TEXT NOT NULL,
  target TEXT NOT NULL,
  recipient TEXT NOT NULL,
  recipient_name TEXT,
  subject TEXT,
  message TEXT NOT NULL,
  status TEXT DEFAULT 'PENDING',
  provider TEXT,
  provider_message_id TEXT,
  error_message TEXT,
  category TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_notif_tenant ON platform_notification_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_notif_msg ON platform_notification_logs(provider_message_id);

-- 11. Tenant Module Entitlements & SaaS Subscriptions
CREATE TABLE IF NOT EXISTS platform_tenant_modules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module_id TEXT NOT NULL,
  enabled INTEGER DEFAULT 1,
  custom_price_monthly REAL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS platform_subscriptions (
  tenant_id TEXT PRIMARY KEY,
  plan_id TEXT DEFAULT 'enterprise',
  status TEXT DEFAULT 'active',
  billing_cycle TEXT DEFAULT 'yearly',
  amount REAL DEFAULT 2990,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 12. Enterprise Support Tickets, Client Complaints & Live Chat Threads
CREATE TABLE IF NOT EXISTS platform_support_tickets (
  id TEXT PRIMARY KEY,
  ticket_no TEXT UNIQUE NOT NULL,
  tenant_id TEXT DEFAULT 'public-visitor',
  company_name TEXT,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  requester_phone TEXT,
  subject_category TEXT NOT NULL,
  subject_title TEXT NOT NULL,
  source_channel TEXT DEFAULT 'WEB_FORM',
  priority TEXT DEFAULT 'NORMAL',
  status TEXT DEFAULT 'OPEN',
  assigned_team_id TEXT,
  assigned_team_name TEXT,
  assigned_team_role TEXT,
  last_replied_by_type TEXT DEFAULT 'CUSTOMER',
  last_replied_by_name TEXT,
  last_reply_at TEXT,
  unread_by_admin INTEGER DEFAULT 1,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON platform_support_tickets(status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_email ON platform_support_tickets(requester_email);

CREATE TABLE IF NOT EXISTS platform_support_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  sender_type TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_email TEXT,
  sender_role TEXT,
  team_member_id TEXT,
  message_body TEXT NOT NULL,
  delivery_channel TEXT DEFAULT 'EMAIL_AND_PORTAL',
  email_delivery_status TEXT DEFAULT 'NONE',
  email_message_id TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON platform_support_messages(ticket_id);

-- 13. Support Auto-Bot Rules & SLA Configuration
CREATE TABLE IF NOT EXISTS platform_support_bot_config (
  id TEXT PRIMARY KEY,
  bot_enabled INTEGER DEFAULT 1,
  auto_ack_email INTEGER DEFAULT 1,
  auto_reply_chat INTEGER DEFAULT 1,
  bot_name TEXT DEFAULT 'SoftCode Care Bot',
  bot_signature TEXT,
  sla_minutes INTEGER DEFAULT 30,
  rules_json TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 14. Promotional & Direct Email Dispatch Campaigns
CREATE TABLE IF NOT EXISTS platform_email_campaigns (
  id TEXT PRIMARY KEY,
  campaign_type TEXT NOT NULL,
  audience_segment TEXT NOT NULL,
  template_key TEXT,
  subject TEXT NOT NULL,
  body_html TEXT NOT NULL,
  body_text TEXT NOT NULL,
  sender_type TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_email TEXT,
  recipients_count INTEGER DEFAULT 1,
  recipients_json TEXT,
  delivery_mode TEXT DEFAULT 'OUTBOX_SIMULATED',
  status TEXT DEFAULT 'SENT',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 15. Persistent SMTP Mailer Settings (Password encrypted via CryptoVault)
CREATE TABLE IF NOT EXISTS platform_smtp_settings (
  id TEXT PRIMARY KEY,
  smtp_host TEXT,
  smtp_port INTEGER DEFAULT 587,
  smtp_user TEXT,
  smtp_pass_enc TEXT,
  smtp_secure INTEGER DEFAULT 0,
  from_email TEXT,
  from_name TEXT,
  support_email TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 16. Multi-Business Pakistan Payment Gateways (Coaching, Gym, Clinic, Real Estate, etc.)
CREATE TABLE IF NOT EXISTS local_business_payment_gateways (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  business_key TEXT NOT NULL,
  provider_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL,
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
  fee_type TEXT DEFAULT 'none',
  fee_value REAL DEFAULT 0,
  verification_mode TEXT DEFAULT 'slip_review',
  instructions TEXT,
  is_enabled INTEGER DEFAULT 1,
  is_default INTEGER DEFAULT 0,
  sort_order INTEGER DEFAULT 10,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(tenant_id, business_key, provider_key)
);

CREATE INDEX IF NOT EXISTS idx_biz_gw_tenant_biz ON local_business_payment_gateways(tenant_id, business_key);

CREATE TABLE IF NOT EXISTS local_business_gateway_settings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  business_key TEXT NOT NULL,
  settings_json TEXT NOT NULL,
  is_synced INTEGER DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(tenant_id, business_key)
);

CREATE TABLE IF NOT EXISTS local_business_payment_transactions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 'tenant-root-platform',
  business_key TEXT NOT NULL,
  txn_ref TEXT NOT NULL,
  invoice_no TEXT NOT NULL,
  gateway_id TEXT NOT NULL,
  gateway_name TEXT NOT NULL,
  provider_key TEXT NOT NULL,
  payer_name TEXT NOT NULL,
  payer_ref TEXT,
  payer_phone TEXT,
  base_amount REAL NOT NULL,
  gateway_fee REAL DEFAULT 0,
  total_amount REAL NOT NULL,
  currency TEXT DEFAULT 'PKR',
  status TEXT DEFAULT 'PENDING_VERIFICATION',
  proof_reference TEXT,
  proof_notes TEXT,
  proof_screenshot TEXT,
  verified_by TEXT,
  verified_at TEXT,
  is_synced INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(tenant_id, business_key, txn_ref)
);

CREATE INDEX IF NOT EXISTS idx_biz_txn_tenant_biz ON local_business_payment_transactions(tenant_id, business_key, created_at);
CREATE INDEX IF NOT EXISTS idx_biz_txn_invoice ON local_business_payment_transactions(tenant_id, business_key, invoice_no);

-- =============================================================================
-- STEP 6.1: SUPERADMIN LIVE OPS (WEBHOOKS, OTA RELEASES, RESTORE VERIFICATION)
-- =============================================================================
CREATE TABLE IF NOT EXISTS platform_webhooks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'POST',
  topics_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  secret_key TEXT NOT NULL,
  total_deliveries INTEGER NOT NULL DEFAULT 0,
  successful_deliveries INTEGER NOT NULL DEFAULT 0,
  last_status_code INTEGER,
  last_delivered_at TEXT,
  created_by TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_platform_webhooks_status ON platform_webhooks(status, created_at);

CREATE TABLE IF NOT EXISTS platform_webhook_deliveries (
  id TEXT PRIMARY KEY,
  endpoint_id TEXT NOT NULL,
  endpoint_name TEXT NOT NULL,
  topic TEXT NOT NULL,
  target_url TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  request_payload TEXT,
  response_body TEXT,
  signature_header TEXT,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  error_message TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_platform_wh_deliv_ep ON platform_webhook_deliveries(endpoint_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_releases (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL DEFAULT 'stable',
  release_date TEXT NOT NULL,
  sha256 TEXT,
  size_mb REAL NOT NULL DEFAULT 0,
  rollout_percentage INTEGER NOT NULL DEFAULT 0,
  changelog_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'STAGED',
  deployed_by TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_platform_releases_channel ON platform_releases(channel, status, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_backup_verifications (
  id TEXT PRIMARY KEY,
  backup_id TEXT,
  status TEXT NOT NULL,
  integrity_check TEXT NOT NULL,
  table_count INTEGER NOT NULL DEFAULT 0,
  row_sample_count INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  verified_by TEXT,
  verified_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_platform_backup_verif_time ON platform_backup_verifications(verified_at DESC);

-- =============================================================================
-- STEP S1: SCHOOL-ONLY LAUNCH MODE (NON-DESTRUCTIVE BUSINESS CATALOG FLAGS)
-- =============================================================================
CREATE TABLE IF NOT EXISTS platform_business_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  module_category TEXT NOT NULL,
  pricing_weight REAL NOT NULL DEFAULT 1.0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  launch_status TEXT NOT NULL DEFAULT 'coming_soon' CHECK (launch_status IN ('live', 'coming_soon', 'hidden')),
  is_public_visible INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_platform_biz_types_launch ON platform_business_types(launch_status, is_public_visible, sort_order);



