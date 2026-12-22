-- How many audience labels a campaign was made with. If one is deleted before the campaign starts,
-- the audience would silently widen, so the launch compares this with the labels still there.
ALTER TABLE campaigns ADD COLUMN audience_labels INT;
UPDATE campaigns c SET audience_labels = (SELECT count(*) FROM campaign_audience_labels al WHERE al.campaign_id = c.id);

-- Campaigns resumed after a suspension before they had ever started were stuck on "sending". Resume now starts them.
UPDATE campaigns SET status = 'paused' WHERE status = 'sending' AND started_at IS NULL;

-- The moment a customer wrote STOP. Cleared when they write START.
ALTER TABLE leads ADD COLUMN opted_out_at TIMESTAMPTZ;
UPDATE leads l SET opted_out_at = s.at
  FROM (SELECT lead_id, max(created_at) AS at FROM messages
         WHERE direction = 'in' AND body ~* '^\s*(stop|stop all|stopall|unsubscribe|opt ?out|stop messag(es|ing)( me)?)\s*[.!]*\s*$' GROUP BY lead_id) s
 WHERE s.lead_id = l.id
   AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.direction = 'in' AND m.created_at > s.at
                    AND m.body ~* '^\s*(start|unstop|subscribe)\s*[.!]*\s*$');

-- Campaign messages take turns between workspaces, so each queued one says whose it is.
ALTER TABLE jobs ADD COLUMN tenant_id UUID;
UPDATE jobs j SET tenant_id = c.tenant_id
  FROM campaign_recipients cr JOIN campaigns c ON c.id = cr.campaign_id
 WHERE j.kind = 'send_campaign_message' AND j.done_at IS NULL AND j.failed_at IS NULL AND cr.id::text = j.payload->>'recipientId';
CREATE INDEX jobs_turns_idx ON jobs (tenant_id, run_at) WHERE done_at IS NULL AND failed_at IS NULL;
