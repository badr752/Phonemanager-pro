-- ============================================================================
-- PhoneManager Pro - Seed Default Roles, Permissions, Categories & Settings
-- ============================================================================

INSERT INTO public.roles (code, name, description) VALUES
  ('super_admin', 'Super Admin', 'Full system control across all stores, settings, and audit logs'),
  ('admin', 'Admin', 'Manage assigned stores, inventory, employees, and financial reports'),
  ('store_manager', 'Store Manager', 'Manage assigned store operations, employees, and approve transfers'),
  ('cashier', 'Cashier', 'Register POS sales, print invoices, search products, register customers'),
  ('accountant', 'Accountant', 'View financial records, manage expenses, payments, and reports')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.permissions (code, module, description) VALUES
  ('stores.manage', 'stores', 'Create, update, and delete stores'),
  ('employees.manage', 'employees', 'Create, assign, disable employees and reset passwords'),
  ('products.manage', 'products', 'Create, update, and delete products and identifiers'),
  ('inventory.manage', 'inventory', 'Perform stock-in, adjustments, damaged/lost, and IMEI registration'),
  ('transfers.request', 'transfers', 'Create store-to-store transfer requests'),
  ('transfers.approve', 'transfers', 'Approve or reject incoming store transfers'),
  ('pos.sell', 'pos', 'Register sales and print invoices'),
  ('pos.refund', 'pos', 'Process returns and refunds'),
  ('customers.manage', 'customers', 'Create and update customers'),
  ('suppliers.manage', 'suppliers', 'Create and update suppliers'),
  ('purchases.view', 'purchases', 'View supplier purchases'),
  ('purchases.manage', 'purchases', 'Create and manage supplier purchases'),
  ('warranties.manage', 'warranties', 'Manage warranty claims and repairs'),
  ('finance.view', 'finance', 'View financial reports and P&L'),
  ('finance.manage', 'finance', 'Record expenses and payments'),
  ('audit.view', 'audit', 'View security and operational audit logs')
ON CONFLICT (code) DO NOTHING;

-- Map permissions to roles
WITH role_perm_map(role_code, perm_code) AS (
  VALUES
    -- Admin
    ('admin', 'employees.manage'), ('admin', 'products.manage'), ('admin', 'inventory.manage'),
    ('admin', 'transfers.request'), ('admin', 'transfers.approve'), ('admin', 'pos.sell'),
    ('admin', 'pos.refund'), ('admin', 'customers.manage'), ('admin', 'suppliers.manage'),
    ('admin', 'purchases.view'), ('admin', 'purchases.manage'), ('admin', 'warranties.manage'),
    ('admin', 'finance.view'), ('admin', 'finance.manage'), ('admin', 'audit.view'),
    -- Store Manager
    ('store_manager', 'employees.manage'), ('store_manager', 'products.manage'), ('store_manager', 'inventory.manage'),
    ('store_manager', 'transfers.request'), ('store_manager', 'transfers.approve'), ('store_manager', 'pos.sell'),
    ('store_manager', 'pos.refund'), ('store_manager', 'customers.manage'), ('store_manager', 'purchases.view'),
    ('store_manager', 'purchases.manage'), ('store_manager', 'warranties.manage'), ('store_manager', 'finance.view'),
    -- Cashier
    ('cashier', 'pos.sell'), ('cashier', 'customers.manage'), ('cashier', 'warranties.manage'),
    -- Accountant
    ('accountant', 'finance.view'), ('accountant', 'finance.manage'), ('accountant', 'purchases.view')
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM role_perm_map m
JOIN public.roles r ON r.code = m.role_code
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT DO NOTHING;

-- 12 Product Categories
INSERT INTO public.categories (slug, name_en, name_fr, name_ar, is_serialized_default) VALUES
  ('smartphones', 'Smartphones', 'Smartphones', 'الهواتف الذكية', TRUE),
  ('tablets', 'Tablets', 'Tablettes', 'الأجهزة اللوحية', TRUE),
  ('smartwatches', 'Smartwatches', 'Montres connectées', 'الساعات الذكية', TRUE),
  ('headphones', 'Headphones', 'Écouteurs & Casques', 'سماعات الرأس والأذن', FALSE),
  ('chargers', 'Chargers', 'Chargeurs', 'الشواحن', FALSE),
  ('cables', 'Cables', 'Câbles', 'الكابلات', FALSE),
  ('phone-cases', 'Phone cases', 'Coques de protection', 'أغطية الهواتف', FALSE),
  ('screen-protectors', 'Screen protectors', 'Films de protection', 'واقيات الشاشة', FALSE),
  ('power-banks', 'Power banks', 'Batteries externes', 'بنوك الطاقة', FALSE),
  ('speakers', 'Speakers', 'Haut-parleurs', 'مكبرات الصوت', FALSE),
  ('computer-accessories', 'Computer accessories', 'Accessoires informatiques', 'ملحقات الحاسوب', FALSE),
  ('other-electronics', 'Other electronic products', 'Autres produits électroniques', 'منتجات إلكترونية أخرى', FALSE)
ON CONFLICT (slug) DO NOTHING;

-- Default Application Settings (Moroccan Dirham - MAD)
INSERT INTO public.application_settings (company_name, currency_code, tax_rate, invoice_prefix, invoice_footer)
SELECT 'PhoneManager Pro', 'MAD', 20.00, 'INV', 'Merci pour votre confiance — PhoneManager Pro'
WHERE NOT EXISTS (SELECT 1 FROM public.application_settings);
