-- Store every scan run so we can track history and detect drift.
CREATE TABLE public.scan_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('supabase','github','vercel')),
  project_ref text NOT NULL,
  findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  severity_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- RLS: users can only read/write their own scan results
ALTER TABLE public.scan_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own_scan_results_select" ON public.scan_results
FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "own_scan_results_insert" ON public.scan_results
FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- Index for fetching recent scans per user/provider/project
CREATE INDEX idx_scan_results_user_provider_project
  ON public.scan_results (user_id, provider, project_ref, scanned_at DESC);

-- Index for drift detection: find the most recent scan for a connection
CREATE INDEX idx_scan_results_latest
  ON public.scan_results (user_id, provider, project_ref, scanned_at DESC);

GRANT ALL ON public.scan_results TO service_role;
GRANT SELECT, INSERT ON public.scan_results TO authenticated;
