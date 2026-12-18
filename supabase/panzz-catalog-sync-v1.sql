-- PANZZ catalog synchronization v1
-- Run once in Supabase SQL Editor after the existing DUKUN CHEAT migrations.
-- Supplier identifiers and cost data are stored separately from the public catalog.
ALTER TABLE public.store_products
  ADD COLUMN IF NOT EXISTS is_recommended BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.store_product_supplier_data (
  store_product_id UUID PRIMARY KEY REFERENCES public.store_products(id) ON DELETE CASCADE,
  supplier_code TEXT NOT NULL DEFAULT 'PANZZ',
  supplier_product_id TEXT,
  supplier_variant_id TEXT,
  supplier_price BIGINT CHECK (supplier_price IS NULL OR supplier_price >= 0),
  supplier_stock TEXT,
  supplier_status TEXT,
  synced_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP INDEX IF EXISTS public.store_product_supplier_variant_unique;
CREATE UNIQUE INDEX store_product_supplier_variant_unique
  ON public.store_product_supplier_data(supplier_code, supplier_product_id, supplier_variant_id)
  WHERE supplier_variant_id IS NOT NULL;
ALTER TABLE public.store_product_supplier_data ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_product_supplier_data FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_product_supplier_data TO authenticated;
DROP POLICY IF EXISTS "DUKUN admins manage supplier product data" ON public.store_product_supplier_data;
CREATE POLICY "DUKUN admins manage supplier product data"
  ON public.store_product_supplier_data FOR ALL TO authenticated
  USING (public.is_novastria_admin())
  WITH CHECK (public.is_novastria_admin());
-- Move any legacy supplier_price column out of the public catalog before removing it.
DO $legacy$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='store_products' AND column_name='supplier_price'
  ) THEN
    EXECUTE $migrate$
      INSERT INTO public.store_product_supplier_data(store_product_id,supplier_code,supplier_price,updated_at)
      SELECT id,'PANZZ',supplier_price,now()
      FROM public.store_products
      WHERE supplier_price IS NOT NULL
      ON CONFLICT (store_product_id) DO UPDATE
        SET supplier_price=EXCLUDED.supplier_price,updated_at=now()
    $migrate$;
    ALTER TABLE public.store_products DROP COLUMN supplier_price;
  END IF;
END $legacy$;

NOTIFY pgrst, 'reload schema';
