-- Enforce the same profile input contract at the database boundary. Existing
-- rows were checked before this migration is applied.
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_username_format_check
  CHECK (username IS NULL OR username ~ '^[A-Za-z0-9_.-]{3,32}$');

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_full_name_length_check
  CHECK (full_name IS NULL OR char_length(full_name) <= 80);

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_report_brand_name_length_check
  CHECK (report_brand_name IS NULL OR char_length(report_brand_name) <= 80);

-- BYOK material is accessed exclusively through authenticated server
-- functions, which use the service-role client. Removing client grants stops
-- a browser session from selecting encrypted ciphertext or replacing/deleting
-- key records through the Data API.
REVOKE ALL PRIVILEGES ON TABLE public.api_keys FROM anon, authenticated;
