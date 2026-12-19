-- Messenger attachments (photos, stickers, videos, files) as [{type, url}], so the Inbox can show them.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;
