-- The dashboard counts a workspace's messages by date.
CREATE INDEX IF NOT EXISTS messages_tenant_created ON messages (tenant_id, created_at DESC);
