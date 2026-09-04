-- Per-project auto-merge toggle: when true, fixes tagged "low-risk"
-- (opened as GitHub PRs by StackShield) merge automatically without a
-- manual click. "needs-review" fixes always require a manual click.
ALTER TABLE public.provider_oauth_connections
  ADD COLUMN IF NOT EXISTS auto_merge_low_risk boolean NOT NULL DEFAULT false;
