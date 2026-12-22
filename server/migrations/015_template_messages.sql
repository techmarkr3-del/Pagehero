-- The name the team typed. `name` stays the lowercase one Meta wants.
ALTER TABLE templates ADD COLUMN title TEXT;
-- A template can hold two to four messages (A, B, …) to compare. Each is its own template on Meta; the group ties them together.
ALTER TABLE templates ADD COLUMN variant_group UUID;
ALTER TABLE templates ADD COLUMN variant TEXT;
-- Set on the messages left out once someone picks a winner.
ALTER TABLE templates ADD COLUMN variant_off BOOLEAN NOT NULL DEFAULT false;
-- Made for every Page, so a Page connected later gets it too.
ALTER TABLE templates ADD COLUMN all_pages BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX ON templates(variant_group) WHERE variant_group IS NOT NULL;

-- Which message a recipient was given. Empty when the campaign's template has only one.
ALTER TABLE campaign_recipients ADD COLUMN template_id UUID REFERENCES templates(id) ON DELETE SET NULL;
ALTER TABLE campaign_recipients ADD COLUMN variant TEXT;
