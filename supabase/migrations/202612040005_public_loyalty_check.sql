-- Safe Public Loyalty Points Lookup RPC (matches by phone, exposes only name & points)
CREATE OR REPLACE FUNCTION public.get_customer_loyalty_public(p_phone TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_digits TEXT;
  v_rec RECORD;
  v_point_val NUMERIC(10, 2) := 5.00;
BEGIN
  v_digits := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  IF length(v_digits) < 6 THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  SELECT COALESCE(loyalty_point_value_mad, 5.00) INTO v_point_val
  FROM public.application_settings LIMIT 1;

  SELECT full_name, loyalty_points
  INTO v_rec
  FROM public.customers
  WHERE regexp_replace(phone, '\D', '', 'g') = v_digits
     OR RIGHT(regexp_replace(phone, '\D', '', 'g'), 9) = RIGHT(v_digits, 9)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  RETURN jsonb_build_object(
    'found', TRUE,
    'full_name', v_rec.full_name,
    'loyalty_points', COALESCE(v_rec.loyalty_points, 0),
    'point_value_mad', v_point_val,
    'discount_value_mad', COALESCE(v_rec.loyalty_points, 0) * v_point_val
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_customer_loyalty_public(TEXT) TO anon, authenticated;
