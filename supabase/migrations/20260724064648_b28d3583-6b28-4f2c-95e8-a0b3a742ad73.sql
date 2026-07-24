CREATE TABLE public.ai_fix_usage (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, period_start)
);

GRANT SELECT ON public.ai_fix_usage TO authenticated;
GRANT ALL ON public.ai_fix_usage TO service_role;

ALTER TABLE public.ai_fix_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own_ai_fix_usage_select" ON public.ai_fix_usage
  FOR SELECT TO authenticated USING (auth.uid() = user_id);