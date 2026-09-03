-- Add scan schedule support: null = off, 'daily', 'weekly'
ALTER TABLE public.provider_oauth_connections
  ADD COLUMN IF NOT EXISTS scan_schedule text DEFAULT NULL;

-- Add Telegram chat ID to profiles for per-user drift alerts
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS telegram_chat_id text DEFAULT NULL;
