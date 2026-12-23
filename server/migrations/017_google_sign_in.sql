-- The Google account a person signs in with. Google's "sub" id never changes, unlike the email address.
ALTER TABLE users ADD COLUMN google_sub TEXT UNIQUE;
