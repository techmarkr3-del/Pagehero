-- Each person can ask to be told when a customer waits this long without a reply. NULL is off.
ALTER TABLE users ADD COLUMN IF NOT EXISTS reply_alert_minutes INT CHECK (reply_alert_minutes BETWEEN 1 AND 1440);
-- When they switched it on, so chats that were already waiting don't all alert at once.
ALTER TABLE users ADD COLUMN IF NOT EXISTS reply_alert_since TIMESTAMPTZ;
-- The last alert each person got for each chat, so one wait alerts them once.
CREATE TABLE IF NOT EXISTS reply_alerts (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  alerted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lead_id)
);
