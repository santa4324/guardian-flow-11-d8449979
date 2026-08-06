CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  user_cap CONSTANT integer := 100;
  -- Fixed UTC cutoff: only profiles created at/after this instant count toward the cap.
  signup_cap_cutoff CONSTANT timestamptz := '2026-08-06T11:43:00Z';
  current_users integer;
BEGIN
  SELECT count(*) INTO current_users
  FROM public.profiles
  WHERE created_at >= signup_cap_cutoff;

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