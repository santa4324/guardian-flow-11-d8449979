-- Watermark for scheduled scans: written ONLY by the scheduled-scan worker
-- after a successful run. The old dedupe counted rows in scan_results, but
-- manual/dashboard scans also write there — which silently suppressed the
-- next scheduled scan (and its Telegram alert). The watermark is per
-- connection, so it can't be polluted by other scan entry points.
ALTER TABLE public.provider_oauth_connections
  ADD COLUMN IF NOT EXISTS last_scheduled_scan_at timestamptz;
