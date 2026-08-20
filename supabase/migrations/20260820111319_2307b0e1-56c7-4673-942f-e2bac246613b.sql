CREATE TABLE public.anon_rate_limits (
  scope text NOT NULL,
  key text NOT NULL,
  window_start timestamptz NOT NULL DEFAULT now(),
  count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);

GRANT ALL ON public.anon_rate_limits TO service_role;

ALTER TABLE public.anon_rate_limits ENABLE ROW LEVEL SECURITY;