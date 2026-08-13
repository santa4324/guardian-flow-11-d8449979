CREATE TABLE IF NOT EXISTS public.receipt_gallery_items (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  title text NOT NULL,
  caption text,
  image_path text NOT NULL,
  redacted boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  published boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.receipt_gallery_items TO anon;
GRANT SELECT ON public.receipt_gallery_items TO authenticated;
GRANT ALL ON public.receipt_gallery_items TO service_role;

ALTER TABLE public.receipt_gallery_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "published_gallery_readable_by_anon" ON public.receipt_gallery_items;
CREATE POLICY "published_gallery_readable_by_anon"
  ON public.receipt_gallery_items FOR SELECT TO anon USING (published);

DROP POLICY IF EXISTS "published_gallery_readable_by_authenticated" ON public.receipt_gallery_items;
CREATE POLICY "published_gallery_readable_by_authenticated"
  ON public.receipt_gallery_items FOR SELECT TO authenticated USING (published);

CREATE OR REPLACE FUNCTION public.touch_receipt_gallery_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS receipt_gallery_items_updated_at ON public.receipt_gallery_items;
CREATE TRIGGER receipt_gallery_items_updated_at
  BEFORE UPDATE ON public.receipt_gallery_items
  FOR EACH ROW EXECUTE FUNCTION public.touch_receipt_gallery_updated_at();