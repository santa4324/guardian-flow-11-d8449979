CREATE POLICY "Contact messages are not readable via API"
ON public.contact_messages
FOR SELECT
USING (false);