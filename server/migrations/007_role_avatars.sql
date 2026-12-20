-- Each saved role has an avatar: an icon and a color, so roles are easy to tell apart.
ALTER TABLE access_templates ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT 'bookmark';
ALTER TABLE access_templates ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT 'stone';
