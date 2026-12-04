# PhoneManager Pro

**Multi-Store Smartphone & Accessories Management System** (React + TypeScript + Tailwind CSS + Supabase PostgreSQL + PWA + Netlify)

---

## 1. Environment Variables

Create a `.env` file in the project root (based on `.env.example`):

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

> **Security Note:** Never put `SUPABASE_SERVICE_ROLE_KEY` in frontend `.env` files. Set `SUPABASE_SERVICE_ROLE_KEY` exclusively as a Supabase Edge Function secret.

---

## 2. Supabase Database & Edge Function Setup

1. Create a new Supabase project at [https://supabase.com](https://supabase.com).
2. Run the 4 SQL migration files in `supabase/migrations/` in exact order via the Supabase SQL Editor or Supabase CLI (`supabase db push`):
   - `202612030001_initial_schema.sql` — 27+ tables, primary/foreign keys, unique constraints, indexes
   - `202612030002_rls_policies.sql` — Row Level Security (RLS) for multi-store isolation & RBAC
   - `202612030003_functions_and_rpcs.sql` — Atomic POS sale (with offline `client_tx_id` idempotency), transfer approval, inventory adjustments, returns, and COGS/net profit calculation
   - `202612030004_seed_defaults.sql` — Roles, permissions, 12 product categories, and MAD currency defaults
3. Deploy the Edge Function for Super Admin employee creation & password resets:
   ```bash
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   supabase functions deploy admin-reset-password
   ```

---

## 3. Creating the First Super Admin Account

1. In Supabase Dashboard → **Authentication → Users**, click **Add User** and create your Super Admin user (e.g., `admin@phonemanager.ma`).
2. Copy the created user's UUID and run this SQL in the Supabase SQL Editor:
   ```sql
   INSERT INTO public.stores (code, name, address, city)
   VALUES ('HQ-01', 'Main Store', '123 Avenue Mohammed V', 'Fes')
   ON CONFLICT (code) DO NOTHING;

   INSERT INTO public.profiles (id, full_name, email, role_code, is_active)
   VALUES ('YOUR_AUTH_USER_UUID', 'Super Admin', 'admin@phonemanager.ma', 'super_admin', TRUE);
   ```

---

## 4. Local Development & Testing

```bash
npm install
npm test        # Runs automated unit & schema/security tests
npm run dev     # Starts local Vite dev server
npm run build   # Typechecks and builds production bundle + PWA
```

---

## 5. Netlify Deployment

1. Push the repository to GitHub/GitLab or run `netlify deploy --prod`.
2. In Netlify Site Settings → **Environment Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. `netlify.toml` automatically configures `npm run build`, `dist` publish directory, SPA routing (`/* -> /index.html`), and `Permissions-Policy: camera=(self)` for mobile barcode/QR scanning.

---

## 6. User Manual (Quick Reference)

- **Smart QR & Barcode Scanning**: Use **Products → Scan QR / Barcode** to scan any EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, or QR code. Existing products open directly for Stock-In; new codes open the Product Registration form (no product details are ever fabricated).
- **IMEI Smartphone Tracking**: In **Inventory & IMEI → Register IMEI**, enter IMEI 1 (15-digit Luhn-verified), optional IMEI 2, serial number, color, storage, and cost. Duplicate IMEIs are blocked at both UI and database levels.
- **POS & Offline PWA Mode**: Add items by camera/USB scanner or search. When offline, sales are queued in IndexedDB and automatically synchronize via `client_tx_id` idempotency when connectivity returns.
- **Store-to-Store Transfers**: Source store submits a transfer request; destination Store Manager or Admin approves or rejects it. Stock and IMEI ownership move atomically only upon approval.
- **Financials & Reports**: Gross Profit = Net Revenue − COGS (computed from recorded acquisition cost); Net Profit = Gross Profit − Operating Expenses. Export any report to PDF, Excel (`.xlsx`), or CSV.
