-- Add project_ref column to persist the user's selected project/repo.
-- This stores: Supabase project ID, GitHub repo full_name, or Vercel project ID.
ALTER TABLE public.provider_oauth_connections
  ADD COLUMN IF NOT EXISTS project_ref text;

-- Index for quick lookups by user + provider + project_ref.
CREATE INDEX IF NOT EXISTS idx_provider_oauth_connections_project_ref
  ON public.provider_oauth_connections (user_id, provider, project_ref);
