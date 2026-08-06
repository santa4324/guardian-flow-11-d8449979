-- 1) Waitlist table
CREATE TABLE IF NOT EXISTS public.waitlist (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  email text NOT NULL,
  source text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_email_lower_idx
  ON public.waitlist ((lower(email)));

GRANT INSERT ON public.waitlist TO anon, authenticated;
GRANT ALL ON public.waitlist TO service_role;

ALTER TABLE public.waitlist ENABLE ROW LEVEL SECURITY;

CREATE POLICY "waitlist_insert_validated"
  ON public.waitlist FOR INSERT TO anon, authenticated
  WITH CHECK (
    length(email) > 3
    AND length(email) < 320
    AND email LIKE '%_@_%.__%'
    AND (source IS NULL OR length(source) < 64)
  );

CREATE POLICY "waitlist_not_readable"
  ON public.waitlist FOR SELECT USING (false);

-- 2) Hard signup cap enforced in the database, on every signup path
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  user_cap CONSTANT integer := 100;
  current_users integer;
BEGIN
  SELECT count(*) INTO current_users FROM public.profiles;

  IF current_users >= user_cap THEN
    RAISE EXCEPTION 'signup_cap_reached'
      USING ERRCODE = 'check_violation',
            HINT = 'The beta is full. Join the waitlist at https://stackshield.org/signup';
  END IF;

  INSERT INTO public.profiles (id, email) VALUES (NEW.id, NEW.email)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.subscriptions (user_id, plan, status) VALUES (NEW.id, 'free', 'active')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$function$;