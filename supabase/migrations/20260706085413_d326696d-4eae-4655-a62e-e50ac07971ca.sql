ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS paypal_subscription_id text;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS provider text;
CREATE INDEX IF NOT EXISTS subscriptions_paypal_sub_id_idx ON public.subscriptions(paypal_subscription_id);