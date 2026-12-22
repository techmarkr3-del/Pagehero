-- Which customer detail fills each placeholder, in order: 'first_name', 'last_name', 'name', or null for one typed at send time.
ALTER TABLE templates ADD COLUMN variable_tags JSONB NOT NULL DEFAULT '[]';
