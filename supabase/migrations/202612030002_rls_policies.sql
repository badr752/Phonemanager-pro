-- ============================================================================
-- PhoneManager Pro - Row Level Security (RLS) Policies
-- Enforces Multi-Store Isolation & Role-Based Access Control on the Backend
-- ============================================================================

-- Helper functions (SECURITY DEFINER to avoid RLS recursion)
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role_code FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT role_code = 'super_admin' AND is_active FROM public.profiles WHERE id = auth.uid()), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.get_user_store_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT store_id FROM public.employees WHERE user_id = auth.uid() AND is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.user_has_store_access(target_store_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin() OR EXISTS (
    SELECT 1 FROM public.employees
    WHERE user_id = auth.uid()
      AND store_id = target_store_id
      AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(perm_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin() OR EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.roles r ON r.code = p.role_code
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE p.id = auth.uid()
      AND p.is_active = TRUE
      AND perm.code = perm_code
  );
$$;

-- Enable RLS on ALL tables
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_identifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imei_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warranties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_settings ENABLE ROW LEVEL SECURITY;

-- ROLES / PERMISSIONS / CATEGORIES / SETTINGS (Read by authenticated, write by Super Admin)
CREATE POLICY "read_roles" ON public.roles FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "manage_roles" ON public.roles FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY "read_permissions" ON public.permissions FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "manage_permissions" ON public.permissions FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY "read_role_permissions" ON public.role_permissions FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "manage_role_permissions" ON public.role_permissions FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY "read_categories" ON public.categories FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "manage_categories" ON public.categories FOR ALL TO authenticated USING (public.has_permission('products.manage')) WITH CHECK (public.has_permission('products.manage'));

CREATE POLICY "read_settings" ON public.application_settings FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "manage_settings" ON public.application_settings FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- STORES
CREATE POLICY "read_assigned_stores" ON public.stores
  FOR SELECT TO authenticated
  USING (public.is_super_admin() OR id IN (SELECT public.get_user_store_ids()));

CREATE POLICY "super_admin_manage_stores" ON public.stores
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- PROFILES
CREATE POLICY "read_profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_super_admin()
    OR id IN (SELECT e2.user_id FROM public.employees e2 WHERE e2.store_id IN (SELECT public.get_user_store_ids()))
  );

CREATE POLICY "update_own_or_admin_profiles" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_super_admin())
  WITH CHECK (id = auth.uid() OR public.is_super_admin());

CREATE POLICY "insert_profiles_super_admin" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_super_admin() OR id = auth.uid());

-- EMPLOYEES
CREATE POLICY "read_employees" ON public.employees
  FOR SELECT TO authenticated
  USING (public.is_super_admin() OR public.user_has_store_access(store_id));

CREATE POLICY "manage_employees" ON public.employees
  FOR ALL TO authenticated
  USING (
    public.is_super_admin()
    OR (public.has_permission('employees.manage') AND public.user_has_store_access(store_id))
  )
  WITH CHECK (
    public.is_super_admin()
    OR (public.has_permission('employees.manage') AND public.user_has_store_access(store_id))
  );

-- SUPPLIERS
CREATE POLICY "read_suppliers" ON public.suppliers FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "manage_suppliers" ON public.suppliers
  FOR ALL TO authenticated
  USING (public.has_permission('suppliers.manage'))
  WITH CHECK (public.has_permission('suppliers.manage'));

-- CUSTOMERS
CREATE POLICY "read_customers" ON public.customers
  FOR SELECT TO authenticated
  USING (store_id IS NULL OR public.user_has_store_access(store_id));

CREATE POLICY "insert_customers" ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_permission('customers.manage')
    AND (store_id IS NULL OR public.user_has_store_access(store_id))
  );

CREATE POLICY "update_customers" ON public.customers
  FOR UPDATE TO authenticated
  USING (public.has_permission('customers.manage') AND (store_id IS NULL OR public.user_has_store_access(store_id)))
  WITH CHECK (public.has_permission('customers.manage') AND (store_id IS NULL OR public.user_has_store_access(store_id)));

-- PRODUCTS & IDENTIFIERS (Shared catalog across stores, controlled write)
CREATE POLICY "read_products" ON public.products FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "manage_products" ON public.products
  FOR ALL TO authenticated
  USING (public.has_permission('products.manage'))
  WITH CHECK (public.has_permission('products.manage'));

CREATE POLICY "read_identifiers" ON public.product_identifiers FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "manage_identifiers" ON public.product_identifiers
  FOR ALL TO authenticated
  USING (public.has_permission('products.manage'))
  WITH CHECK (public.has_permission('products.manage'));

-- PRODUCT UNITS & IMEI RECORDS (Store-isolated)
CREATE POLICY "read_units" ON public.product_units
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "manage_units" ON public.product_units
  FOR ALL TO authenticated
  USING (public.has_permission('inventory.manage') AND public.user_has_store_access(store_id))
  WITH CHECK (public.has_permission('inventory.manage') AND public.user_has_store_access(store_id));

CREATE POLICY "read_imei" ON public.imei_records
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "manage_imei" ON public.imei_records
  FOR ALL TO authenticated
  USING (public.has_permission('inventory.manage') AND public.user_has_store_access(store_id))
  WITH CHECK (public.has_permission('inventory.manage') AND public.user_has_store_access(store_id));

-- INVENTORY & MOVEMENTS (Store-isolated; movements are append-only)
CREATE POLICY "read_inventory" ON public.inventory
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "manage_inventory" ON public.inventory
  FOR ALL TO authenticated
  USING (public.has_permission('inventory.manage') AND public.user_has_store_access(store_id))
  WITH CHECK (public.has_permission('inventory.manage') AND public.user_has_store_access(store_id));

CREATE POLICY "read_movements" ON public.inventory_movements
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "insert_movements" ON public.inventory_movements
  FOR INSERT TO authenticated
  WITH CHECK (public.user_has_store_access(store_id) AND performed_by = auth.uid());

-- STOCK TRANSFERS (Visible to source or destination store)
CREATE POLICY "read_transfers" ON public.stock_transfers
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(source_store_id) OR public.user_has_store_access(destination_store_id));

CREATE POLICY "create_transfers" ON public.stock_transfers
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('transfers.request') AND public.user_has_store_access(source_store_id));

CREATE POLICY "update_transfers" ON public.stock_transfers
  FOR UPDATE TO authenticated
  USING (public.has_permission('transfers.approve') AND public.user_has_store_access(destination_store_id))
  WITH CHECK (public.has_permission('transfers.approve') AND public.user_has_store_access(destination_store_id));

CREATE POLICY "read_transfer_items" ON public.stock_transfer_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.stock_transfers st
    WHERE st.id = transfer_id
      AND (public.user_has_store_access(st.source_store_id) OR public.user_has_store_access(st.destination_store_id))
  ));

CREATE POLICY "insert_transfer_items" ON public.stock_transfer_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.stock_transfers st
    WHERE st.id = transfer_id AND public.user_has_store_access(st.source_store_id)
  ));

-- PURCHASES
CREATE POLICY "read_purchases" ON public.purchases
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id) AND public.has_permission('purchases.view'));

CREATE POLICY "manage_purchases" ON public.purchases
  FOR ALL TO authenticated
  USING (public.user_has_store_access(store_id) AND public.has_permission('purchases.manage'))
  WITH CHECK (public.user_has_store_access(store_id) AND public.has_permission('purchases.manage'));

CREATE POLICY "read_purchase_items" ON public.purchase_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.purchases p WHERE p.id = purchase_id AND public.user_has_store_access(p.store_id)));

CREATE POLICY "manage_purchase_items" ON public.purchase_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.purchases p WHERE p.id = purchase_id AND public.user_has_store_access(p.store_id) AND public.has_permission('purchases.manage')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.purchases p WHERE p.id = purchase_id AND public.user_has_store_access(p.store_id) AND public.has_permission('purchases.manage')));

-- SALES & SALE ITEMS & PAYMENTS & RETURNS
CREATE POLICY "read_sales" ON public.sales
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "insert_sales" ON public.sales
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('pos.sell') AND public.user_has_store_access(store_id));

CREATE POLICY "read_sale_items" ON public.sale_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sales s WHERE s.id = sale_id AND public.user_has_store_access(s.store_id)));

CREATE POLICY "insert_sale_items" ON public.sale_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.sales s WHERE s.id = sale_id AND public.user_has_store_access(s.store_id) AND public.has_permission('pos.sell')));

CREATE POLICY "read_payments" ON public.payments
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "insert_payments" ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (public.user_has_store_access(store_id) AND (public.has_permission('pos.sell') OR public.has_permission('finance.manage')));

CREATE POLICY "read_returns" ON public.returns
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "insert_returns" ON public.returns
  FOR INSERT TO authenticated
  WITH CHECK (public.user_has_store_access(store_id) AND public.has_permission('pos.refund'));

-- EXPENSES & WARRANTIES
CREATE POLICY "read_expenses" ON public.expenses
  FOR SELECT TO authenticated
  USING ((store_id IS NULL AND public.has_permission('finance.view')) OR (store_id IS NOT NULL AND public.user_has_store_access(store_id) AND public.has_permission('finance.view')));

CREATE POLICY "manage_expenses" ON public.expenses
  FOR ALL TO authenticated
  USING (public.has_permission('finance.manage') AND (store_id IS NULL OR public.user_has_store_access(store_id)))
  WITH CHECK (public.has_permission('finance.manage') AND (store_id IS NULL OR public.user_has_store_access(store_id)));

CREATE POLICY "read_warranties" ON public.warranties
  FOR SELECT TO authenticated
  USING (public.user_has_store_access(store_id));

CREATE POLICY "manage_warranties" ON public.warranties
  FOR ALL TO authenticated
  USING (public.user_has_store_access(store_id) AND public.has_permission('warranties.manage'))
  WITH CHECK (public.user_has_store_access(store_id) AND public.has_permission('warranties.manage'));

-- NOTIFICATIONS
CREATE POLICY "read_notifications" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (store_id IS NOT NULL AND public.user_has_store_access(store_id)) OR public.is_super_admin());

CREATE POLICY "update_notifications" ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR (store_id IS NOT NULL AND public.user_has_store_access(store_id)) OR public.is_super_admin());

-- AUDIT LOGS (Append-only; readable by Super Admin and Admin for assigned stores)
CREATE POLICY "read_audit_logs" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin()
    OR (public.get_user_role() = 'admin' AND (store_id IS NULL OR public.user_has_store_access(store_id)))
  );

CREATE POLICY "insert_audit_logs" ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
