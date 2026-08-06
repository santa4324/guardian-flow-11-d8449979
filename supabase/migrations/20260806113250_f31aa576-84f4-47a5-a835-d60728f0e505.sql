DROP INDEX IF EXISTS public.subscriptions_paypal_sub_id_idx;
ALTER TABLE public.subscriptions DROP COLUMN IF EXISTS paypal_subscription_id;