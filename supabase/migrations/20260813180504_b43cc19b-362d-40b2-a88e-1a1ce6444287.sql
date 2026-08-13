-- Storage objects: RLS is already enabled; add admin-only policies for the
-- private receipt-gallery bucket. Server-side gallery reads/writes use the
-- service role, which bypasses RLS.
DROP POLICY IF EXISTS "admins_select_receipt_gallery" ON storage.objects;
DROP POLICY IF EXISTS "admins_insert_receipt_gallery" ON storage.objects;
DROP POLICY IF EXISTS "admins_update_receipt_gallery" ON storage.objects;
DROP POLICY IF EXISTS "admins_delete_receipt_gallery" ON storage.objects;

CREATE POLICY "admins_select_receipt_gallery"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'receipt-gallery' AND public.has_role(auth.uid(), 'admin'));

CREATE POLICY "admins_insert_receipt_gallery"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'receipt-gallery' AND public.has_role(auth.uid(), 'admin'));

CREATE POLICY "admins_update_receipt_gallery"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'receipt-gallery' AND public.has_role(auth.uid(), 'admin'))
WITH CHECK (bucket_id = 'receipt-gallery' AND public.has_role(auth.uid(), 'admin'));

CREATE POLICY "admins_delete_receipt_gallery"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'receipt-gallery' AND public.has_role(auth.uid(), 'admin'));