-- Messenger chat features: replies to a specific message, emoji reactions from both sides, and photos/files sent from the Inbox.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_mid TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS customer_reaction TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS page_reaction TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS page_reaction_by UUID REFERENCES users(id) ON DELETE SET NULL;
