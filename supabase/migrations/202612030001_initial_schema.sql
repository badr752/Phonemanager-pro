-- ============================================================================
-- PhoneManager Pro - Initial PostgreSQL Schema
-- Multi-Store Smartphone & Accessories Management System
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 1. ROLES & PERMISSIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL CHECK (code IN ('super_admin', 'admin', 'store_manager', 'cashier', 'accountant')),
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  module TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- ----------------------------------------------------------------------------
-- 2. STORES & PROFILES & EMPLOYEES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Fes',
  phone TEXT,
  email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  role_code TEXT NOT NULL DEFAULT 'cashier' REFERENCES public.roles(code),
  preferred_language TEXT NOT NULL DEFAULT 'fr' CHECK (preferred_language IN ('en', 'fr', 'ar')),
  preferred_theme TEXT NOT NULL DEFAULT 'light' CHECK (preferred_theme IN ('light', 'dark')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL REFERENCES public.roles(code),
  is_primary_store BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  hired_at DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, store_id)
);

-- ----------------------------------------------------------------------------
-- 3. SUPPLIERS & CUSTOMERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT NOT NULL,
  email TEXT,
  address TEXT,
  tax_id TEXT,
  outstanding_balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  address TEXT,
  national_id TEXT,
  outstanding_balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  total_spent NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. CATEGORIES, PRODUCTS, IDENTIFIERS & IMEI RECORDS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name_en TEXT NOT NULL,
  name_fr TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  is_serialized_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  internal_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  category_id UUID NOT NULL REFERENCES public.categories(id),
  description TEXT,
  image_urls TEXT[] NOT NULL DEFAULT '{}',
  barcode TEXT,
  qr_code TEXT UNIQUE NOT NULL,
  purchase_price NUMERIC(14, 2) NOT NULL CHECK (purchase_price >= 0),
  selling_price NUMERIC(14, 2) NOT NULL CHECK (selling_price >= 0),
  wholesale_price NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (wholesale_price >= 0),
  min_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (min_stock_threshold >= 0),
  warranty_duration_months INTEGER NOT NULL DEFAULT 12 CHECK (warranty_duration_months >= 0),
  is_serialized BOOLEAN NOT NULL DEFAULT FALSE,
  default_supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  external_source TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Supports multiple retail barcodes (EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, QR)
-- and prevents duplicate identifiers across products.
CREATE TABLE IF NOT EXISTS public.product_identifiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  identifier_value TEXT NOT NULL,
  identifier_type TEXT NOT NULL CHECK (identifier_type IN ('QR', 'EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'CODE_128', 'CODE_39', 'INTERNAL', 'OTHER')),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (identifier_value)
);

-- Individual serialized device units (smartphones, tablets, etc.)
CREATE TABLE IF NOT EXISTS public.product_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  color TEXT,
  storage_capacity TEXT,
  purchase_cost NUMERIC(14, 2) NOT NULL CHECK (purchase_cost >= 0),
  selling_price NUMERIC(14, 2) NOT NULL CHECK (selling_price >= 0),
  status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'sold', 'in_transfer', 'damaged', 'lost', 'returned')),
  warranty_status TEXT NOT NULL DEFAULT 'not_activated' CHECK (warranty_status IN ('not_activated', 'active', 'expired', 'claimed', 'void')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.imei_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_unit_id UUID UNIQUE NOT NULL REFERENCES public.product_units(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  imei_1 TEXT UNIQUE NOT NULL,
  imei_2 TEXT UNIQUE,
  serial_number TEXT UNIQUE,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  color TEXT,
  storage_capacity TEXT,
  purchase_cost NUMERIC(14, 2) NOT NULL CHECK (purchase_cost >= 0),
  selling_price NUMERIC(14, 2) NOT NULL CHECK (selling_price >= 0),
  warranty_status TEXT NOT NULL DEFAULT 'not_activated' CHECK (warranty_status IN ('not_activated', 'active', 'expired', 'claimed', 'void')),
  status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'sold', 'in_transfer', 'damaged', 'lost', 'returned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT imei_1_not_equal_imei_2 CHECK (imei_2 IS NULL OR imei_1 <> imei_2)
);

-- ----------------------------------------------------------------------------
-- 5. INVENTORY & MOVEMENTS (PER STORE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  imei_record_id UUID REFERENCES public.imei_records(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('stock_in', 'stock_out', 'sale', 'return', 'transfer_out', 'transfer_in', 'adjustment', 'damaged', 'lost', 'purchase')),
  quantity_change INTEGER NOT NULL,
  previous_quantity INTEGER NOT NULL,
  new_quantity INTEGER NOT NULL,
  unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  reference_type TEXT,
  reference_id UUID,
  reason TEXT,
  performed_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. STORE-TO-STORE TRANSFERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_number TEXT UNIQUE NOT NULL,
  source_store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  destination_store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  notes TEXT,
  requested_by UUID NOT NULL REFERENCES public.profiles(id),
  reviewed_by UUID REFERENCES public.profiles(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  CONSTRAINT different_stores CHECK (source_store_id <> destination_store_id)
);

CREATE TABLE IF NOT EXISTS public.stock_transfer_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id UUID NOT NULL REFERENCES public.stock_transfers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  imei_record_id UUID REFERENCES public.imei_records(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. PURCHASES (SUPPLIER INVOICES)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_number TEXT UNIQUE NOT NULL,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('paid', 'partial', 'pending')),
  notes TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id UUID NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  imei_record_id UUID REFERENCES public.imei_records(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(14, 2) NOT NULL CHECK (unit_cost >= 0),
  line_total NUMERIC(14, 2) NOT NULL CHECK (line_total >= 0)
);

-- ----------------------------------------------------------------------------
-- 8. SALES, SALE ITEMS, PAYMENTS & RETURNS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT UNIQUE NOT NULL,
  client_tx_id UUID UNIQUE, -- Idempotency key for offline PWA synchronization
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  employee_id UUID NOT NULL REFERENCES public.profiles(id),
  subtotal NUMERIC(14, 2) NOT NULL CHECK (subtotal >= 0),
  discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  tax_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0),
  total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'card', 'bank_transfer', 'mobile_pay', 'credit', 'mixed')),
  payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'partial', 'unpaid', 'refunded', 'partially_refunded')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'returned', 'partially_returned', 'void')),
  is_offline_sync BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  sold_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  imei_record_id UUID REFERENCES public.imei_records(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(14, 2) NOT NULL CHECK (unit_cost >= 0),   -- Acquisition cost snapshot for true profit
  unit_price NUMERIC(14, 2) NOT NULL CHECK (unit_price >= 0), -- Selling price snapshot
  discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  line_total NUMERIC(14, 2) NOT NULL CHECK (line_total >= 0),
  returned_quantity INTEGER NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0)
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  payment_direction TEXT NOT NULL CHECK (payment_direction IN ('customer_in', 'supplier_out')),
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  sale_id UUID REFERENCES public.sales(id) ON DELETE SET NULL,
  purchase_id UUID REFERENCES public.purchases(id) ON DELETE SET NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'card', 'bank_transfer', 'mobile_pay', 'check')),
  reference_note TEXT,
  recorded_by UUID NOT NULL REFERENCES public.profiles(id),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_number TEXT UNIQUE NOT NULL,
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  sale_item_id UUID NOT NULL REFERENCES public.sale_items(id) ON DELETE RESTRICT,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  imei_record_id UUID REFERENCES public.imei_records(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  return_type TEXT NOT NULL CHECK (return_type IN ('refund', 'exchange')),
  restock_condition TEXT NOT NULL DEFAULT 'resellable' CHECK (restock_condition IN ('resellable', 'damaged')),
  refund_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (refund_amount >= 0),
  reason TEXT NOT NULL,
  processed_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 9. OPERATING EXPENSES & WARRANTIES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('rent', 'utilities', 'salaries', 'marketing', 'maintenance', 'logistics', 'taxes', 'other')),
  description TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recorded_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.warranties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warranty_number TEXT UNIQUE NOT NULL,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
  sale_id UUID REFERENCES public.sales(id) ON DELETE SET NULL,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  imei_record_id UUID REFERENCES public.imei_records(id) ON DELETE SET NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiration_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'claimed', 'replaced', 'void')),
  claim_notes TEXT,
  repair_status TEXT CHECK (repair_status IN ('none', 'pending_inspection', 'in_repair', 'repaired', 'replaced', 'rejected')),
  replacement_imei_id UUID REFERENCES public.imei_records(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 10. NOTIFICATIONS, AUDIT LOGS & APPLICATION SETTINGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('low_stock', 'transfer_pending', 'warranty_expiring', 'sync_conflict', 'system')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  reference_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  operation_type TEXT NOT NULL,
  table_name TEXT,
  record_id TEXT,
  previous_values JSONB,
  new_values JSONB,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.application_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL DEFAULT 'PhoneManager Pro',
  currency_code TEXT NOT NULL DEFAULT 'MAD',
  tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 20.00,
  invoice_prefix TEXT NOT NULL DEFAULT 'INV',
  invoice_footer TEXT DEFAULT 'Thank you for your business!',
  low_stock_alert_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  warranty_expiry_alert_days INTEGER NOT NULL DEFAULT 30,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 11. PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_employees_user_store ON public.employees(user_id, store_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(barcode);
CREATE INDEX IF NOT EXISTS idx_product_identifiers_value ON public.product_identifiers(identifier_value);
CREATE INDEX IF NOT EXISTS idx_imei_records_imei1 ON public.imei_records(imei_1);
CREATE INDEX IF NOT EXISTS idx_imei_records_store_status ON public.imei_records(store_id, status);
CREATE INDEX IF NOT EXISTS idx_inventory_store_product ON public.inventory(store_id, product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_store_created ON public.inventory_movements(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_store_sold_at ON public.sales(store_id, sold_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_employee ON public.sales(employee_id);
CREATE INDEX IF NOT EXISTS idx_sales_client_tx ON public.sales(client_tx_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_transfers_stores_status ON public.stock_transfers(source_store_id, destination_store_id, status);
CREATE INDEX IF NOT EXISTS idx_warranties_expiration ON public.warranties(expiration_date, status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON public.audit_logs(user_id, operation_type);
