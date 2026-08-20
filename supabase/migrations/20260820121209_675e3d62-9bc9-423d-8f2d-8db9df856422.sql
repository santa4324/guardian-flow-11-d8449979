CREATE TABLE public.provider_oauth_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('supabase','github','vercel')),
  access_token_enc text NOT NULL,
  refresh_token_enc text,
  expires_at timestamptz,
  scope text,
  account_label text,
  external_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);

GRANT ALL ON public.provider_oauth_connections TO service_role;
ALTER TABLE public.provider_oauth_connections ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.oauth_states (
  state text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('supabase','github','vercel')),
  code_verifier text,
  redirect_path text,
  used_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.oauth_states TO service_role;
ALTER TABLE public.oauth_states ENABLE ROW LEVEL SECURITY;

CREATE INDEX oauth_states_expires_at_idx ON public.oauth_states (expires_at);

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_provider_oauth_connections_updated_at
BEFORE UPDATE ON public.provider_oauth_connections
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.purge_expired_oauth_states()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.oauth_states WHERE expires_at < now();
$$;

REVOKE ALL ON FUNCTION public.purge_expired_oauth_states() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_expired_oauth_states() TO service_role;