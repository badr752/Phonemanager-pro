-- Independent Public Storefront (/shop & /catalog) + Online Orders Management
CREATE TABLE IF NOT EXISTS public.online_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_city TEXT NOT NULL DEFAULT 'Oued Amlil',
  customer_address TEXT,
  items JSONB NOT NULL,
  total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
  notes TEXT,
  confirmed_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.online_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "staff_read_online_orders" ON public.online_orders
  FOR SELECT TO authenticated
  USING (store_id IS NULL OR public.user_has_store_access(store_id));

CREATE POLICY "staff_manage_online_orders" ON public.online_orders
  FOR UPDATE TO authenticated
  USING (store_id IS NULL OR public.user_has_store_access(store_id))
  WITH CHECK (store_id IS NULL OR public.user_has_store_access(store_id));

-- Update public catalog RPC to include product images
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
      p.image_urls,
      c.name_ar AS category_ar,
      c.name_fr AS category_fr,
      COALESCE(SUM(inv.quantity), 0) > 0 AS in_stock
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    LEFT JOIN public.inventory inv ON inv.product_id = p.id
    WHERE p.is_active = TRUE
    GROUP BY p.id, p.name, p.brand, p.model, p.selling_price, p.image_urls, c.name_ar, c.name_fr
    HAVING COALESCE(SUM(inv.quantity), 0) > 0
    ORDER BY p.brand, p.name
  ) t;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_catalog() TO anon, authenticated;

-- Secure public order submission RPC (validates prices server-side from public.products)
CREATE OR REPLACE FUNCTION public.submit_public_order(
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_customer_city TEXT,
  p_customer_address TEXT,
  p_items JSONB,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_store_id UUID;
  v_order_number TEXT;
  v_item JSONB;
  v_prod RECORD;
  v_qty INTEGER;
  v_total NUMERIC(14, 2) := 0;
  v_clean_items JSONB := '[]'::jsonb;
BEGIN
  IF TRIM(COALESCE(p_customer_name, '')) = '' OR TRIM(COALESCE(p_customer_phone, '')) = '' THEN
    RAISE EXCEPTION 'Customer name and phone are required.';
  END IF;

  SELECT id INTO v_store_id FROM public.stores WHERE is_active = TRUE ORDER BY created_at LIMIT 1;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := GREATEST(1, (v_item->>'quantity')::INTEGER);
    SELECT id, name, selling_price INTO v_prod
    FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND is_active = TRUE;

    IF FOUND THEN
      v_total := v_total + (v_qty * v_prod.selling_price);
      v_clean_items := v_clean_items || jsonb_build_object(
        'product_id', v_prod.id,
        'name', v_prod.name,
        'quantity', v_qty,
        'unit_price', v_prod.selling_price,
        'line_total', v_qty * v_prod.selling_price
      );
    END IF;
  END LOOP;

  IF jsonb_array_length(v_clean_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one valid product.';
  END IF;

  v_order_number := 'ORD-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 5));

  INSERT INTO public.online_orders (
    order_number, store_id, customer_name, customer_phone, customer_city, customer_address,
    items, total_amount, status, notes
  ) VALUES (
    v_order_number, v_store_id, TRIM(p_customer_name), TRIM(p_customer_phone),
    COALESCE(NULLIF(TRIM(p_customer_city), ''), 'Oued Amlil'), p_customer_address,
    v_clean_items, v_total, 'pending', p_notes
  );

  RETURN jsonb_build_object(
    'order_number', v_order_number,
    'total_amount', v_total
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_public_order(TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) TO anon, authenticated;
