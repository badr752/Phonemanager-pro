-- Public Customer Storefront Catalog RPC (never exposes purchase_price or exact stock) & Credit Due Date
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS payment_due_date DATE;

CREATE OR REPLACE FUNCTION public.get_public_catalog()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  FROM (
    SELECT
      p.id,
      p.name,
      p.brand,
      p.model,
      p.selling_price,
      c.name_ar AS category_ar,
      c.name_fr AS category_fr,
      COALESCE(SUM(inv.quantity), 0) > 0 AS in_stock
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    LEFT JOIN public.inventory inv ON inv.product_id = p.id
    WHERE p.is_active = TRUE
    GROUP BY p.id, p.name, p.brand, p.model, p.selling_price, c.name_ar, c.name_fr
    HAVING COALESCE(SUM(inv.quantity), 0) > 0
    ORDER BY p.brand, p.name
  ) t;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_catalog() TO anon, authenticated;
