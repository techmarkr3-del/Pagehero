-- A role's avatar can be an uploaded picture, stored as a small resized data URL.
ALTER TABLE access_templates ADD COLUMN IF NOT EXISTS image TEXT;
