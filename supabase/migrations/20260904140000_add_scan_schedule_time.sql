-- Per-connection daily scan time (UTC "HH:MM"). Only used when scan_schedule = 'daily'.
-- Lets users pick what time their daily scheduled scan runs.
ALTER TABLE public.provider_oauth_connections ADD COLUMN IF NOT EXISTS scan_schedule_time text;