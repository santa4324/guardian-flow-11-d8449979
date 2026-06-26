
-- Revoke execute on trigger function (it's only called by trigger, not from API)
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Tighten contact_messages: keep insert open but require non-empty fields
DROP POLICY IF EXISTS "contact_insert_any" ON public.contact_messages;
CREATE POLICY "contact_insert_validated" ON public.contact_messages
  FOR INSERT TO anon, authenticated
  WITH CHECK (length(name) > 0 AND length(email) > 0 AND length(message) > 0 AND length(message) < 5000);
