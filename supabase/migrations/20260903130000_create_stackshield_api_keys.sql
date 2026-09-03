-- Per-user API keys for MCP server authentication.
-- Keys are hashed (SHA-256) before storage — the raw key is shown once on creation.
CREATE TABLE public.stackshield_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key_hash text NOT NULL UNIQUE,
  key_prefix text NOT NULL,           -- First 8 chars for display (e.g. "ss_abc123")
  name text NOT NULL DEFAULT 'default',
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz              -- null = never expires
);

-- RLS: users can only manage their own keys
ALTER TABLE public.stackshield_api_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own_api_keys_select" ON public.stackshield_api_keys
FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "own_api_keys_insert" ON public.stackshield_api_keys
FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "own_api_keys_delete" ON public.stackshield_api_keys
FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "own_api_keys_update" ON public.stackshield_api_keys
FOR UPDATE TO authenticated USING (auth.uid() = user_id);

GRANT ALL ON public.stackshield_api_keys TO service_role;
GRANT SELECT, INSERT, DELETE, UPDATE ON public.stackshield_api_keys TO authenticated;

-- Index for looking up keys by hash (used by MCP server auth)
CREATE INDEX idx_stackshield_api_keys_hash ON public.stackshield_api_keys (key_hash);
