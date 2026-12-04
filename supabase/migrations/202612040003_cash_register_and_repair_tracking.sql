-- Daily Cash Register Closures (Clôture de Caisse) & Public Repair Status Tracking RPC
CREATE TABLE IF NOT EXISTS public.cash_register_closures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  closure_date DATE NOT NULL DEFAULT CURRENT_DATE,
  opening_balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (opening_balance >= 0),
  cash_sales_total NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  cash_payments_in NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  expenses_total NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  expected_cash NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  actual_cash NUMERIC(14, 2) NOT NULL CHECK (actual_cash >= 0),
  variance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  closed_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, closure_date)
);

ALTER TABLE public.cash_register_closures ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read_cash_closures" ON public.cash_register_closures
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "manage_cash_closures" ON public.cash_register_closures
  FOR ALL TO authenticated
  USING (public.user_has_store_access(store_id))
  WITH CHECK (public.user_has_store_access(store_id));

-- Safe public repair tracking RPC (never exposes customer phone or parts cost)
CREATE OR REPLACE FUNCTION public.get_public_repair_status(p_ticket_number TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec RECORD;
BEGIN
  SELECT
    rt.ticket_number,
    rt.device_brand,
    rt.device_model,
    rt.status,
    rt.price_charged,
    rt.paid_amount,
    rt.updated_at,
    s.name AS store_name,
    s.city AS store_city
  INTO v_rec
  FROM public.repair_tickets rt
  JOIN public.stores s ON s.id = rt.store_id
  WHERE UPPER(rt.ticket_number) = UPPER(TRIM(p_ticket_number))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  RETURN jsonb_build_object(
    'found', TRUE,
    'ticket_number', v_rec.ticket_number,
    'device_brand', v_rec.device_brand,
    'device_model', v_rec.device_model,
    'status', v_rec.status,
    'price_charged', v_rec.price_charged,
    'paid_amount', v_rec.paid_amount,
    'updated_at', v_rec.updated_at,
    'store_name', v_rec.store_name,
    'store_city', v_rec.store_city
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_repair_status(TEXT) TO anon, authenticated;
