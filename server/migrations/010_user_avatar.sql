-- Each person can add a profile photo, stored as a small cropped data URL.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;
-- The uploaded photo before cropping, so it can be cropped again later.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_source TEXT;
