-- Built-in roles (Inbox agent, Campaigner, No access) can be removed from a workspace's role list, and brought back.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS hidden_roles TEXT[] NOT NULL DEFAULT '{}';
