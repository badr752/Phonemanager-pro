-- Add device condition (new / used / refurbished) and battery health % to serialized units
ALTER TABLE public.product_units
  ADD COLUMN IF NOT EXISTS condition_grade TEXT NOT NULL DEFAULT 'new'
    CHECK (condition_grade IN ('new', 'used', 'refurbished')),
  ADD COLUMN IF NOT EXISTS battery_health INTEGER
    CHECK (battery_health IS NULL OR (battery_health >= 0 AND battery_health <= 100));

ALTER TABLE public.imei_records
  ADD COLUMN IF NOT EXISTS condition_grade TEXT NOT NULL DEFAULT 'new'
    CHECK (condition_grade IN ('new', 'used', 'refurbished')),
  ADD COLUMN IF NOT EXISTS battery_health INTEGER
    CHECK (battery_health IS NULL OR (battery_health >= 0 AND battery_health <= 100));
