-- Page Hero initial schema.
-- Every customer-owned table carries tenant_id; all queries filter by the
-- tenant resolved from the server-side session, never from client input.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ───────────── Plans & tenants ─────────────
CREATE TABLE plans (
  id SERIAL PRIMARY KEY,
  key TEXT NOT NULL UNIQUE CHECK (key IN ('starter','basic','premium','business','custom')),
  name TEXT NOT NULL,
  price_usd NUMERIC(10,2),
  monthly_message_quota INT,
  employee_seat_limit INT,
  support_tier TEXT NOT NULL DEFAULT 'standard',
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  features JSONB NOT NULL DEFAULT '[]',
  sort INT NOT NULL DEFAULT 0
);

CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted')),
  plan_id INT REFERENCES plans(id),
  message_quota INT NOT NULL DEFAULT 0,
  bonus_message_quota INT NOT NULL DEFAULT 0,
  messages_used INT NOT NULL DEFAULT 0,
  cycle_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  employee_limit INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id INT NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL CHECK (status IN ('trial','active','pending','expired')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  renews_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON subscriptions(tenant_id, created_at DESC);

-- ───────────── Identity ─────────────
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  role TEXT NOT NULL CHECK (role IN ('customer_admin','employee')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','invited','suspended','deleted')),
  email_verified_at TIMESTAMPTZ,
  failed_logins INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON users(tenant_id);

CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip TEXT, user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX ON sessions(user_id);

-- One-time tokens: invites, password resets, email verification, email change.
CREATE TABLE auth_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('invite','reset','verify_email','change_email')),
  token_hash TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL DEFAULT '{}',
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE employee_permissions (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, permission_key)
);

CREATE TABLE employee_limits (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  max_campaigns_per_day INT,
  max_messages_per_campaign INT,
  max_messages_per_day INT,
  max_scheduled_campaigns INT
);

CREATE TABLE security_settings (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  mask_customer_names BOOLEAN NOT NULL DEFAULT FALSE,
  customer_photo_mode TEXT NOT NULL DEFAULT 'show' CHECK (customer_photo_mode IN ('show','blur','hide')),
  hide_customer_profiles BOOLEAN NOT NULL DEFAULT FALSE,
  hide_phone BOOLEAN NOT NULL DEFAULT TRUE,
  hide_email BOOLEAN NOT NULL DEFAULT TRUE,
  hide_psid BOOLEAN NOT NULL DEFAULT FALSE,
  mask_page_names BOOLEAN NOT NULL DEFAULT FALSE,
  hide_page_photos BOOLEAN NOT NULL DEFAULT FALSE,
  hide_page_links BOOLEAN NOT NULL DEFAULT FALSE,
  employee_lead_scope TEXT NOT NULL DEFAULT 'assigned_pages'
    CHECK (employee_lead_scope IN ('all','assigned_pages','assigned_leads')),
  require_campaign_approval BOOLEAN NOT NULL DEFAULT FALSE,
  restrict_lead_export BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ───────────── Facebook Pages ─────────────
CREATE TABLE pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  connected_by_user_id UUID REFERENCES users(id),
  fb_page_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT,
  picture_url TEXT,
  link TEXT,
  access_token_encrypted TEXT NOT NULL,
  token_created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, fb_page_id)
);
CREATE INDEX ON pages(fb_page_id);

CREATE TABLE employee_pages (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, page_id)
);

-- ───────────── Leads / conversations ─────────────
-- A lead is one Messenger contact on one Page; its message history is the conversation.
CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  psid TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  profile_pic_url TEXT,
  phone TEXT,
  email TEXT,
  notes TEXT NOT NULL DEFAULT '',
  last_message_at TIMESTAMPTZ,
  last_inbound_at TIMESTAMPTZ,
  last_message_preview TEXT,
  unread_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (page_id, psid)
);
CREATE INDEX ON leads(tenant_id, last_message_at DESC);

CREATE TABLE employee_leads (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, lead_id)
);

CREATE TABLE messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('in','out')),
  kind TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text','template','attachment','postback')),
  body TEXT NOT NULL DEFAULT '',
  mid TEXT,
  tag TEXT,
  status TEXT NOT NULL DEFAULT 'sent',
  sent_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON messages(lead_id, created_at);
CREATE UNIQUE INDEX ON messages(page_id, mid) WHERE mid IS NOT NULL;

CREATE TABLE labels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#6366f1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE lead_labels (
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  label_id UUID NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (lead_id, label_id)
);

CREATE TABLE canned_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ───────────── Templates ─────────────
CREATE TABLE templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  page_id UUID REFERENCES pages(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en_US',
  category TEXT NOT NULL DEFAULT 'UTILITY' CHECK (category = 'UTILITY'),
  source TEXT NOT NULL CHECK (source IN ('general_library','page_owned','imported','draft')),
  library_template_name TEXT,
  meta_template_id TEXT,
  meta_status TEXT NOT NULL DEFAULT 'draft' CHECK (meta_status IN ('draft','pending','approved','rejected')),
  rejection_reason TEXT,
  header_text TEXT,
  body_text TEXT NOT NULL,
  example_values JSONB NOT NULL DEFAULT '[]',
  buttons JSONB NOT NULL DEFAULT '[]',
  variables_count INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON templates(tenant_id);
CREATE INDEX ON templates(meta_template_id);

-- ───────────── Campaigns ─────────────
CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  name TEXT NOT NULL,
  template_id UUID NOT NULL REFERENCES templates(id),
  variable_values JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','pending_approval','scheduled','sending','paused','completed','failed','cancelled')),
  scheduled_at TIMESTAMPTZ,
  total_recipients INT NOT NULL DEFAULT 0,
  sent_count INT NOT NULL DEFAULT 0,
  failed_count INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON campaigns(tenant_id, created_at DESC);

CREATE TABLE campaign_pages (
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  PRIMARY KEY (campaign_id, page_id)
);

CREATE TABLE campaign_audience_labels (
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  label_id UUID NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('include','exclude')),
  PRIMARY KEY (campaign_id, label_id)
);

CREATE TABLE campaign_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','cancelled')),
  error TEXT,
  message_id TEXT,
  attempts INT NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ,
  UNIQUE (campaign_id, lead_id)
);
CREATE INDEX ON campaign_recipients(campaign_id, status);

-- ───────────── Durable job queue (Postgres, FOR UPDATE SKIP LOCKED) ─────────────
CREATE TABLE jobs (
  id BIGSERIAL PRIMARY KEY,
  kind TEXT NOT NULL,
  payload JSONB NOT NULL,
  run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 3,
  locked_at TIMESTAMPTZ,
  done_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX jobs_ready_idx ON jobs(run_at) WHERE done_at IS NULL AND failed_at IS NULL;

-- ───────────── Logs ─────────────
CREATE TABLE message_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  page_id UUID REFERENCES pages(id) ON DELETE SET NULL,
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  template_id UUID REFERENCES templates(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  sent_by_user_id UUID REFERENCES users(id),
  kind TEXT NOT NULL DEFAULT 'template',
  status TEXT NOT NULL,
  message_id TEXT,
  error TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON message_logs(tenant_id, sent_at DESC);

CREATE TABLE webhook_events (
  id BIGSERIAL PRIMARY KEY,
  event_key TEXT NOT NULL UNIQUE,
  object TEXT,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  error TEXT
);

-- ───────────── Referrals ─────────────
CREATE TABLE referral_bonus_table (
  plan_key TEXT PRIMARY KEY,
  bonus_messages INT NOT NULL
);

CREATE TABLE referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  bonus_balance INT NOT NULL DEFAULT 0
);

CREATE TABLE referral_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id UUID NOT NULL REFERENCES referrals(id) ON DELETE CASCADE,
  referred_tenant_id UUID NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  converted_plan TEXT,
  bonus_awarded INT NOT NULL DEFAULT 0,
  converted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ───────────── Billing ─────────────
CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  plan_id INT NOT NULL REFERENCES plans(id),
  amount_usd NUMERIC(10,2) NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('bank_transfer','crypto')),
  provider TEXT NOT NULL DEFAULT 'manual',
  receipt_key TEXT NOT NULL,
  receipt_mime TEXT NOT NULL,
  crypto_tx_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  review_note TEXT,
  reviewed_by_admin_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);
CREATE INDEX ON payments(status, created_at);

-- ───────────── Notifications ─────────────
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON notifications(tenant_id, created_at DESC);

-- ───────────── Super Admin (separate identity domain) ─────────────
CREATE TABLE admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin','super_admin')),
  totp_secret TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  failed_logins INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE admin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  mfa_passed BOOLEAN NOT NULL DEFAULT FALSE,
  ip TEXT, user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE platform_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

-- ───────────── Audit (append-only) ─────────────
CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  tenant_id UUID,
  actor_user_id UUID,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}',
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_logs(tenant_id, created_at DESC);

CREATE OR REPLACE FUNCTION audit_logs_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
