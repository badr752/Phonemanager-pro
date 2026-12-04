export type RoleCode = 'super_admin' | 'admin' | 'store_manager' | 'cashier' | 'accountant';
export type LanguageCode = 'en' | 'fr' | 'ar';
export type ThemeMode = 'light' | 'dark';

export interface Store {
  id: string;
  code: string;
  name: string;
  address: string;
  city: string;
  phone?: string;
  email?: string;
  login_username?: string;
  is_active: boolean;
  created_at: string;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  username?: string;
  phone?: string;
  role_code: RoleCode;
  preferred_language: LanguageCode;
  preferred_theme: ThemeMode;
  is_active: boolean;
}

export interface Employee {
  id: string;
  user_id: string;
  store_id: string;
  role_code: RoleCode;
  is_primary_store: boolean;
  is_active: boolean;
  hired_at: string;
  profile?: Profile;
  store?: Store;
}

export interface Category {
  id: string;
  slug: string;
  name_en: string;
  name_fr: string;
  name_ar: string;
  is_serialized_default: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person?: string;
  phone: string;
  email?: string;
  address?: string;
  tax_id?: string;
  outstanding_balance: number;
  notes?: string;
  is_active: boolean;
}

export interface Customer {
  id: string;
  store_id?: string;
  full_name: string;
  phone: string;
  email?: string;
  address?: string;
  national_id?: string;
  outstanding_balance: number;
  total_spent: number;
  loyalty_points?: number;
  payment_due_date?: string | null;
  notes?: string;
  created_at: string;
}

export interface Product {
  id: string;
  internal_code: string;
  name: string;
  brand: string;
  model: string;
  category_id: string;
  description?: string;
  image_urls: string[];
  barcode?: string;
  qr_code: string;
  purchase_price: number;
  selling_price: number;
  wholesale_price: number;
  min_stock_threshold: number;
  warranty_duration_months: number;
  is_serialized: boolean;
  default_supplier_id?: string;
  external_source?: string;
  is_active: boolean;
  category?: Category;
  supplier?: Supplier;
}

export interface IMEIRecord {
  id: string;
  product_unit_id: string;
  product_id: string;
  store_id: string;
  imei_1: string;
  imei_2?: string;
  serial_number?: string;
  brand: string;
  model: string;
  color?: string;
  storage_capacity?: string;
  purchase_cost: number;
  selling_price: number;
  condition_grade?: 'new' | 'used' | 'refurbished';
  battery_health?: number | null;
  warranty_status: 'not_activated' | 'active' | 'expired' | 'claimed' | 'void';
  status: 'in_stock' | 'sold' | 'in_transfer' | 'damaged' | 'lost' | 'returned';
  created_at: string;
}

export interface InventoryRow {
  id: string;
  store_id: string;
  product_id: string;
  quantity: number;
  reserved_quantity: number;
  updated_at: string;
  product?: Product;
  store?: Store;
}

export interface StockTransfer {
  id: string;
  transfer_number: string;
  source_store_id: string;
  destination_store_id: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  notes?: string;
  requested_by: string;
  reviewed_by?: string;
  requested_at: string;
  reviewed_at?: string;
  source_store?: Store;
  destination_store?: Store;
}

export interface Sale {
  id: string;
  invoice_number: string;
  client_tx_id?: string;
  store_id: string;
  customer_id?: string;
  employee_id: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  payment_method: 'cash' | 'card' | 'bank_transfer' | 'mobile_pay' | 'credit' | 'mixed';
  payment_status: 'paid' | 'partial' | 'unpaid' | 'refunded' | 'partially_refunded';
  status: 'completed' | 'returned' | 'partially_returned' | 'void';
  is_offline_sync: boolean;
  sold_at: string;
  customer?: Customer;
  store?: Store;
}

export interface FinancialSummary {
  gross_revenue: number;
  discounts: number;
  returns_total: number;
  net_revenue: number;
  cogs: number;
  gross_profit: number;
  operating_expenses: number;
  net_profit: number;
  customer_debts: number;
  supplier_debts: number;
}

export interface OfflineSalePayload {
  client_tx_id: string;
  store_id: string;
  customer_id: string | null;
  discount_amount: number;
  tax_amount: number;
  paid_amount: number;
  payment_method: string;
  items: Array<{
    product_id: string;
    product_name: string;
    imei_record_id?: string | null;
    imei_1?: string;
    quantity: number;
    unit_price: number;
    discount_amount: number;
  }>;
  notes?: string;
  created_at: string;
  sync_status: 'pending' | 'syncing' | 'failed';
  error_message?: string;
}
