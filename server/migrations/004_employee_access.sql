-- Everything an employee can see now lives on the employee, next to their permissions.
-- Before, a workspace-wide "Security & privacy" screen and each employee's permissions both had to allow a field.
CREATE TABLE IF NOT EXISTS employee_access (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL DEFAULT 'mask' CHECK (customer_name IN ('show','mask')),
  customer_photo TEXT NOT NULL DEFAULT 'hide' CHECK (customer_photo IN ('show','blur','hide')),
  show_phone BOOLEAN NOT NULL DEFAULT FALSE,
  show_email BOOLEAN NOT NULL DEFAULT FALSE,
  show_psid BOOLEAN NOT NULL DEFAULT FALSE,
  page_name TEXT NOT NULL DEFAULT 'hide' CHECK (page_name IN ('show','mask','hide')),
  show_page_photo BOOLEAN NOT NULL DEFAULT FALSE,
  show_page_link BOOLEAN NOT NULL DEFAULT FALSE,
  lead_scope TEXT NOT NULL DEFAULT 'assigned_pages' CHECK (lead_scope IN ('all','assigned_pages','assigned_leads')),
  campaign_approval BOOLEAN NOT NULL DEFAULT FALSE
);

-- Carry over what each employee could actually see: their permission AND the workspace rule.
INSERT INTO employee_access (user_id, customer_name, customer_photo, show_phone, show_email, show_psid,
                             page_name, show_page_photo, show_page_link, lead_scope, campaign_approval)
SELECT u.id,
  CASE WHEN 'view_full_name' = ANY(k) AND NOT s.mask_customer_names AND NOT s.hide_customer_profiles THEN 'show' ELSE 'mask' END,
  CASE WHEN s.hide_customer_profiles OR NOT ('view_profile_picture' = ANY(k)) THEN 'hide' ELSE s.customer_photo_mode END,
  'view_phone' = ANY(k) AND NOT s.hide_phone AND NOT s.hide_customer_profiles,
  'view_email' = ANY(k) AND NOT s.hide_email AND NOT s.hide_customer_profiles,
  'view_psid' = ANY(k) AND NOT s.hide_psid,
  CASE WHEN NOT ('view_page_identity' = ANY(k)) OR s.hide_page_names THEN 'hide' WHEN s.mask_page_names THEN 'mask' ELSE 'show' END,
  'view_page_identity' = ANY(k) AND NOT s.hide_page_photos,
  'view_page_identity' = ANY(k) AND NOT s.hide_page_links,
  s.employee_lead_scope,
  s.require_campaign_approval
FROM users u
JOIN security_settings s ON s.tenant_id = u.tenant_id
CROSS JOIN LATERAL (SELECT COALESCE(array_agg(permission_key), '{}') AS k FROM employee_permissions WHERE user_id = u.id AND enabled) ep
WHERE u.role = 'employee' AND u.status <> 'deleted'
ON CONFLICT (user_id) DO NOTHING;

-- "Block lead exports by employees" was a workspace switch; now it is simply the employee's export permission.
DELETE FROM employee_permissions ep USING users u, security_settings s
 WHERE ep.user_id = u.id AND s.tenant_id = u.tenant_id AND s.restrict_lead_export AND ep.permission_key = 'export_leads';

-- These permissions are replaced by the columns above.
DELETE FROM employee_permissions
 WHERE permission_key IN ('view_full_name','view_profile_picture','view_phone','view_email','view_psid','view_page_identity');

-- Saved access setups the owner can pick when inviting or editing an employee.
CREATE TABLE IF NOT EXISTS access_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  access JSONB NOT NULL DEFAULT '{}'::jsonb,
  limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS access_templates_name ON access_templates (tenant_id, lower(name));
