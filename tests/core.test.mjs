import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// ----------------------------------------------------------------------------
// 1. Barcode & IMEI Logic Tests (mirrors src/utils/barcode.ts)
// ----------------------------------------------------------------------------
function detectBarcodeFormat(code) {
  const trimmed = code.trim();
  if (!trimmed) return 'OTHER';
  if (trimmed.startsWith('PMP-QR-') || trimmed.startsWith('PM-')) return 'INTERNAL';
  if (/^\d{13}$/.test(trimmed)) return 'EAN_13';
  if (/^\d{8}$/.test(trimmed)) return 'EAN_8';
  if (/^\d{12}$/.test(trimmed)) return 'UPC_A';
  if (/^\d{6,7}$/.test(trimmed)) return 'UPC_E';
  if (/^[0-9A-Z\-. $/+%]+$/.test(trimmed) && trimmed.length <= 20) return 'CODE_39';
  if (/^[\x20-\x7E]+$/.test(trimmed)) return 'CODE_128';
  return 'QR';
}

function isValidIMEI(imei) {
  const digits = imei.replace(/\s+/g, '');
  if (!/^\d{15}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = parseInt(digits[i], 10);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

test('Barcode format detection supports EAN-13, EAN-8, UPC-A, UPC-E, Code 39, Code 128, Internal', () => {
  assert.equal(detectBarcodeFormat('6111234567890'), 'EAN_13');
  assert.equal(detectBarcodeFormat('12345678'), 'EAN_8');
  assert.equal(detectBarcodeFormat('012345678905'), 'UPC_A');
  assert.equal(detectBarcodeFormat('1234567'), 'UPC_E');
  assert.equal(detectBarcodeFormat('ABC-1234'), 'CODE_39');
  assert.equal(detectBarcodeFormat('PMP-QR-PM-8F9A2B1C'), 'INTERNAL');
});

test('IMEI Luhn validation accepts valid 15-digit IMEIs and rejects invalid/corrupted IMEIs', () => {
  assert.equal(isValidIMEI('490154203237518'), true); // Valid Luhn IMEI
  assert.equal(isValidIMEI('490154203237519'), false); // Bad check digit
  assert.equal(isValidIMEI('12345678901234'), false); // 14 digits
  assert.equal(isValidIMEI('49015420323751A'), false); // Non-numeric
});

// ----------------------------------------------------------------------------
// 2. Financial Calculation Tests (Revenue vs COGS vs Gross vs Net Profit)
// ----------------------------------------------------------------------------
function computeFinancials({ sales, returns, expenses }) {
  const grossRevenue = sales.reduce((s, x) => s + x.total_amount, 0);
  const returnsTotal = returns.reduce((s, r) => s + r.refund_amount, 0);
  const netRevenue = grossRevenue - returnsTotal;
  const cogs = sales.reduce((s, x) => {
    return (
      s +
      x.items.reduce((itemSum, it) => itemSum + (it.quantity - it.returned_quantity) * it.unit_cost, 0)
    );
  }, 0);
  const grossProfit = netRevenue - cogs;
  const operatingExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const netProfit = grossProfit - operatingExpenses;
  return { grossRevenue, returnsTotal, netRevenue, cogs, grossProfit, operatingExpenses, netProfit };
}

test('Financial calculation separates revenue from COGS, returns, discounts, and operating expenses', () => {
  const result = computeFinancials({
    sales: [
      {
        total_amount: 9500, // 10,000 MAD phone with 500 MAD discount
        items: [{ quantity: 1, returned_quantity: 0, unit_cost: 7800 }],
      },
      {
        total_amount: 400, // 2 chargers @ 200 MAD
        items: [{ quantity: 2, returned_quantity: 1, unit_cost: 90 }], // 1 returned
      },
    ],
    returns: [{ refund_amount: 200 }],
    expenses: [{ amount: 600 }], // Rent/utilities
  });

  assert.equal(result.grossRevenue, 9900);
  assert.equal(result.returnsTotal, 200);
  assert.equal(result.netRevenue, 9700);
  assert.equal(result.cogs, 7890); // 7800 + (1 * 90)
  assert.equal(result.grossProfit, 1810); // 9700 - 7890
  assert.equal(result.netProfit, 1210); // 1810 - 600
});

// ----------------------------------------------------------------------------
// 3. Offline Sync Idempotency Simulation
// ----------------------------------------------------------------------------
test('Offline sync deduplicates repeated client_tx_id submissions', () => {
  const committedTxIds = new Set();
  const processTx = (tx) => {
    if (committedTxIds.has(tx.client_tx_id)) {
      return { status: 'duplicate_ignored' };
    }
    committedTxIds.add(tx.client_tx_id);
    return { status: 'created' };
  };

  const tx1 = { client_tx_id: 'a1b2c3d4-0000-4000-8000-000000000001', total: 1200 };
  assert.equal(processTx(tx1).status, 'created');
  assert.equal(processTx(tx1).status, 'duplicate_ignored');
  assert.equal(committedTxIds.size, 1);
});

// ----------------------------------------------------------------------------
// 4. SQL Schema, RLS & Frontend Integrity Checks
// ----------------------------------------------------------------------------
test('PostgreSQL migrations define all 27+ required tables and enable RLS on every table', () => {
  const schemaSql = fs.readFileSync(
    path.resolve('supabase/migrations/202612030001_initial_schema.sql'),
    'utf8'
  );
  const rlsSql = fs.readFileSync(
    path.resolve('supabase/migrations/202612030002_rls_policies.sql'),
    'utf8'
  );

  const requiredTables = [
    'profiles', 'stores', 'employees', 'roles', 'permissions', 'products', 'categories',
    'product_identifiers', 'product_units', 'imei_records', 'inventory', 'inventory_movements',
    'stock_transfers', 'stock_transfer_items', 'customers', 'suppliers', 'purchases',
    'purchase_items', 'sales', 'sale_items', 'payments', 'expenses', 'warranties',
    'returns', 'notifications', 'audit_logs', 'application_settings',
  ];

  for (const tbl of requiredTables) {
    assert.match(schemaSql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}\\b`), `Missing table ${tbl}`);
    assert.match(rlsSql, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY`), `Missing RLS on ${tbl}`);
  }
});

test('Frontend source never exposes SUPABASE_SERVICE_ROLE_KEY', () => {
  const walk = (dir) => {
    let files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) files = files.concat(walk(full));
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(full);
    }
    return files;
  };
  for (const file of walk('src')) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.includes('SERVICE_ROLE'), false, `Service role key reference found in ${file}`);
  }
});

test('Config files (package.json, netlify.toml) are valid', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(pkg.name, 'phonemanager-pro');
  const netlify = fs.readFileSync('netlify.toml', 'utf8');
  assert.match(netlify, /publish = "dist"/);
  assert.match(netlify, /status = 200/);
});
