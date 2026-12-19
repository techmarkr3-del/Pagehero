-- "Hide Page names" replaces the name with a short code ("Page 3F2A"); "Mask Page names" now shows part of it, like customer names.
-- Workspaces that already masked Page names keep the stronger behaviour they had.
ALTER TABLE security_settings ADD COLUMN IF NOT EXISTS hide_page_names BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE security_settings SET hide_page_names = TRUE, mask_page_names = FALSE WHERE mask_page_names;
