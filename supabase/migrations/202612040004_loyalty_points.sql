-- Customer Loyalty Points System
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS loyalty_points INTEGER NOT NULL DEFAULT 0 CHECK (loyalty_points >= 0);

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS loyalty_points_earned INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS loyalty_points_redeemed INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.application_settings
  ADD COLUMN IF NOT EXISTS loyalty_points_per_100_mad INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS loyalty_point_value_mad NUMERIC(10, 2) NOT NULL DEFAULT 5.00;

CREATE OR REPLACE FUNCTION public.update_customer_loyalty_points(
  p_customer_id UUID,
  p_earned INTEGER DEFAULT 0,
  p_redeemed INTEGER DEFAULT 0,
  p_sale_id UUID DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current INTEGER;
  v_next INTEGER;
BEGIN
  IF NOT public.has_permission('pos.sell') THEN
    RAISE EXCEPTION 'Unauthorized to update loyalty points.';
  END IF;

  SELECT loyalty_points INTO v_current FROM public.customers WHERE id = p_customer_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  v_next := GREATEST(0, COALESCE(v_current, 0) - GREATEST(0, p_redeemed) + GREATEST(0, p_earned));
  UPDATE public.customers SET loyalty_points = v_next, updated_at = NOW() WHERE id = p_customer_id;

  IF p_sale_id IS NOT NULL THEN
    UPDATE public.sales
    SET loyalty_points_earned = GREATEST(0, p_earned),
        loyalty_points_redeemed = GREATEST(0, p_redeemed)
    WHERE id = p_sale_id;
  END IF;

  RETURN v_next;
END;
$$;
