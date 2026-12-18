-- PANZZ catalog synchronization v1
-- Run once in Supabase SQL Editor after the existing DUKUN CHEAT migrations.
-- Supplier identifiers and cost data are stored separately from the public catalog.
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
CREATE UNIQUE INDEX IF NOT EXISTS store_product_supplier_variant_unique
  ON public.store_product_supplier_data(supplier_code, supplier_variant_id)
  WHERE supplier_variant_id IS NOT NULL;
ALTER TABLE public.store_product_supplier_data ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_product_supplier_data FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_product_supplier_data TO authenticated;
DROP POLICY IF EXISTS "DUKUN admins manage supplier product data" ON public.store_product_supplier_data;
CREATE POLICY "DUKUN admins manage supplier product data"
  ON public.store_product_supplier_data FOR ALL TO authenticated
  USING (public.is_novastria_admin())
  WITH CHECK (public.is_novastria_admin());
NOTIFY pgrst, 'reload schema';
