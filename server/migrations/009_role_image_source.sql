-- The uploaded role picture before cropping, so it can be cropped again later.
ALTER TABLE access_templates ADD COLUMN IF NOT EXISTS image_source TEXT;
