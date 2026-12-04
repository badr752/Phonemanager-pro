-- Repairs (Atelier) & Used Smartphone Buybacks (Reprise + CIN)
CREATE TABLE IF NOT EXISTS public.repair_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT UNIQUE NOT NULL,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  device_brand TEXT NOT NULL,
  device_model TEXT NOT NULL,
  imei TEXT,
  issue_description TEXT NOT NULL,
  parts_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (parts_cost >= 0),
  price_charged NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (price_charged >= 0),
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'diagnosing', 'in_repair', 'ready', 'delivered', 'cancelled')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.used_phone_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyback_number TEXT UNIQUE NOT NULL,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  seller_name TEXT NOT NULL,
  seller_phone TEXT NOT NULL,
  seller_cin TEXT NOT NULL,
  cin_photo_url TEXT,
  device_brand TEXT NOT NULL,
  device_model TEXT NOT NULL,
  imei_1 TEXT NOT NULL,
  color TEXT,
  storage_capacity TEXT,
  battery_health INTEGER CHECK (battery_health IS NULL OR (battery_health >= 0 AND battery_health <= 100)),
  purchase_price NUMERIC(14, 2) NOT NULL CHECK (purchase_price >= 0),
  notes TEXT,
  recorded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.repair_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.used_phone_purchases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read_repairs" ON public.repair_tickets
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "manage_repairs" ON public.repair_tickets
  FOR ALL TO authenticated
  USING (public.user_has_store_access(store_id))
  WITH CHECK (public.user_has_store_access(store_id));

CREATE POLICY "read_used_buybacks" ON public.used_phone_purchases
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "manage_used_buybacks" ON public.used_phone_purchases
  FOR ALL TO authenticated
  USING (public.user_has_store_access(store_id))
  WITH CHECK (public.user_has_store_access(store_id));
