import React, { useState } from 'react';
import { FileDown } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { exportToCSV, exportToExcel, exportToPDF } from '../utils/export';

type ReportType = 'daily_sales' | 'weekly_sales' | 'monthly_sales' | 'annual_sales' | 'inventory' | 'profit' | 'employee_perf' | 'store_comparison';

export const ReportsPage: React.FC = () => {
  const { t } = useI18n();
  const { activeStoreId } = useStore();
  const [loading, setLoading] = useState<string | null>(null);

  const generateReport = async (type: ReportType, format: 'pdf' | 'excel' | 'csv') => {
    setLoading(`${type}-${format}`);
    try {
      let rows: Record<string, unknown>[] = [];
      let title = type.replace('_', ' ').toUpperCase();

      if (type.includes('sales')) {
        const now = new Date();
        const start = new Date(now);
        if (type === 'daily_sales') start.setHours(0, 0, 0, 0);
        if (type === 'weekly_sales') start.setDate(now.getDate() - 7);
        if (type === 'monthly_sales') start.setMonth(now.getMonth() - 1);
        if (type === 'annual_sales') start.setFullYear(now.getFullYear() - 1);

        let q = supabase.from('sales').select('invoice_number, sold_at, total_amount, paid_amount, payment_method, store:stores(name)').gte('sold_at', start.toISOString());
        if (activeStoreId !== 'ALL') q = q.eq('store_id', activeStoreId);
        const { data } = await q;
        rows = ((data || []) as Array<Record<string, unknown>>).map((s) => ({
          Invoice: s.invoice_number,
          Date: new Date(String(s.sold_at)).toLocaleString(),
          Store: (s.store as { name?: string })?.name || '',
          TotalMAD: s.total_amount,
          PaidMAD: s.paid_amount,
          Method: s.payment_method,
        }));
      } else if (type === 'inventory') {
        let q = supabase.from('inventory').select('quantity, store:stores(name), product:products(name, internal_code, purchase_price, selling_price)');
        if (activeStoreId !== 'ALL') q = q.eq('store_id', activeStoreId);
        const { data } = await q;
        rows = ((data || []) as Array<Record<string, unknown>>).map((r) => ({
          Store: (r.store as { name?: string })?.name || '',
          Code: (r.product as { internal_code?: string })?.internal_code || '',
          Product: (r.product as { name?: string })?.name || '',
          Quantity: r.quantity,
          CostMAD: (r.product as { purchase_price?: number })?.purchase_price || 0,
          PriceMAD: (r.product as { selling_price?: number })?.selling_price || 0,
        }));
      } else if (type === 'profit') {
        const { data } = await supabase.rpc('get_financial_summary', {
          p_store_id: activeStoreId === 'ALL' ? null : activeStoreId,
        });
        rows = data ? [data as Record<string, unknown>] : [];
      } else if (type === 'employee_perf') {
        const { data } = await supabase.from('sales').select('employee_id, total_amount, profile:profiles!employee_id(full_name)');
        const agg = new Map<string, { Employee: string; SalesCount: number; TotalMAD: number }>();
        ((data || []) as Array<Record<string, unknown>>).forEach((s) => {
          const id = String(s.employee_id);
          const name = (s.profile as { full_name?: string })?.full_name || id;
          const cur = agg.get(id) || { Employee: name, SalesCount: 0, TotalMAD: 0 };
          cur.SalesCount += 1;
          cur.TotalMAD += Number(s.total_amount);
          agg.set(id, cur);
        });
        rows = Array.from(agg.values());
      } else if (type === 'store_comparison') {
        const { data } = await supabase.from('sales').select('store_id, total_amount, store:stores(name)');
        const agg = new Map<string, { Store: string; Transactions: number; RevenueMAD: number }>();
        ((data || []) as Array<Record<string, unknown>>).forEach((s) => {
          const id = String(s.store_id);
          const name = (s.store as { name?: string })?.name || id;
          const cur = agg.get(id) || { Store: name, Transactions: 0, RevenueMAD: 0 };
          cur.Transactions += 1;
          cur.RevenueMAD += Number(s.total_amount);
          agg.set(id, cur);
        });
        rows = Array.from(agg.values());
      }

      if (!rows.length) rows = [{ Info: 'No records found for selected period/store' }];

      if (format === 'csv') exportToCSV(`pmp-${type}`, rows);
      if (format === 'excel') exportToExcel(`pmp-${type}`, title, rows);
      if (format === 'pdf') {
        const headers = Object.keys(rows[0]);
        const body = rows.map((r) => headers.map((h) => String(r[h] ?? '')));
        exportToPDF(`pmp-${type}`, `PhoneManager Pro — ${title}`, headers, body, `Generated ${new Date().toLocaleString()}`);
      }
    } finally {
      setLoading(null);
    }
  };

  const reportCards: Array<{ id: ReportType; title: string; desc: string }> = [
    { id: 'daily_sales', title: 'Daily Sales Report', desc: 'All sales transactions recorded today' },
    { id: 'weekly_sales', title: 'Weekly Sales Report', desc: 'Last 7 days sales summary' },
    { id: 'monthly_sales', title: 'Monthly Sales Report', desc: 'Last 30 days sales summary' },
    { id: 'annual_sales', title: 'Annual Sales Report', desc: '12-month sales performance' },
    { id: 'inventory', title: 'Inventory Valuation Report', desc: 'Current stock quantities & cost valuation' },
    { id: 'profit', title: 'Profit & Loss Report', desc: 'Revenue, COGS, expenses, and net profit' },
    { id: 'employee_perf', title: 'Employee Performance Report', desc: 'Sales count and revenue per employee' },
    { id: 'store_comparison', title: 'Store Comparison Report', desc: 'Side-by-side revenue comparison across stores' },
  ];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t('reports')}</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {reportCards.map((rc) => (
          <div key={rc.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
            <div>
              <h3 className="font-bold">{rc.title}</h3>
              <p className="text-xs text-slate-500 mt-1">{rc.desc}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(['pdf', 'excel', 'csv'] as const).map((fmt) => (
                <button
                  key={fmt}
                  disabled={loading === `${rc.id}-${fmt}`}
                  onClick={() => generateReport(rc.id, fmt)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold uppercase hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{fmt}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
