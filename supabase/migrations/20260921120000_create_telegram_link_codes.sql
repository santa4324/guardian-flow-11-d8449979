-- One-time Telegram link codes.
--
-- SECURITY: linking a Telegram chat previously trusted a raw user ID inside an
-- unauthenticated webhook. Anyone who learned a victim's user ID could point
-- the victim's drift/billing alerts at their own chat. Linking now requires a
-- random single-use code that only the signed-in account can mint and view,
-- and each code can be redeemed at most once within a short TTL.
create table if not exists public.telegram_link_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by_chat_id text
);

create index if not exists idx_telegram_link_codes_code
  on public.telegram_link_codes (code);

alter table public.telegram_link_codes enable row level security;

-- Codes are managed exclusively through server functions (service role).
-- No policies are created on purpose: RLS with zero policies denies all
-- client access, while the service-role key bypasses RLS for the webhook
-- and the create/verify server functions.
