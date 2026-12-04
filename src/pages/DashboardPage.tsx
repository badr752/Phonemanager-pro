import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Store as StoreIcon, Package, Wallet, TrendingUp, Users, AlertTriangle,
  ArrowLeftRight, ShoppingCart, Wrench, Smartphone, ShoppingBag, Calendar, QrCode,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { FinancialSummary, InventoryRow, Sale, StockTransfer } from '../types/database';
import { formatMAD } from '../utils/currency';

export const DashboardPage: React.FC = () => {
  const { stores } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId, activeStore } = useStore();

  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));

  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [dailyRevenue, setDailyRevenue] = useState(0);
  const [totalProducts, setTotalProducts] = useState(0);
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [pendingOrders, setPendingOrders] = useState(0);
  const [activeRepairs, setActiveRepairs] = useState(0);
  const [stockValue, setStockValue] = useState(0);
  const [lowStock, setLowStock] = useState<InventoryRow[]>([]);
  const [latestSales, setLatestSales] = useState<Sale[]>([]);
  const [latestTransfers, setLatestTransfers] = useState<StockTransfer[]>([]);
  const [storeChart, setStoreChart] = useState<Array<{ name: string; revenue: number }>>([]);

  const loadDashboard = useCallback(async () => {
    const storeParam = activeStoreId === 'ALL' ? null : activeStoreId;
    const todayStart = new Date().toISOString().slice(0, 10) + 'T00:00:00Z';

    const [
      { data: fin },
      { count: prodCount },
      { count: custCount },
      { data: invData },
      { data: salesData },
      { data: trData },
      { data: todaySales },
      { data: todayReturns },
      { count: ordersCount },
      { count: repairsCount },
    ] = await Promise.all([
      supabase.rpc('get_financial_summary', {
        p_store_id: storeParam,
        p_start_date: `${dateFrom}T00:00:00Z`,
        p_end_date: `${dateTo}T23:59:59Z`,
      }),
      supabase.from('products').select('*', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('customers').select('*', { count: 'exact', head: true }),
      storeParam
        ? supabase.from('inventory').select('*, product:products(*)').eq('store_id', storeParam)
        : supabase.from('inventory').select('*, product:products(*)'),
      storeParam
        ? supabase.from('sales').select('*, store:stores(name)').eq('store_id', storeParam).order('sold_at', { ascending: false }).limit(6)
        : supabase.from('sales').select('*, store:stores(name)').order('sold_at', { ascending: false }).limit(6),
      supabase
        .from('stock_transfers')
        .select('*, source_store:stores!source_store_id(name), destination_store:stores!destination_store_id(name)')
        .order('requested_at', { ascending: false })
        .limit(5),
      storeParam
        ? supabase.from('sales').select('total_amount, store_id').eq('store_id', storeParam).gte('sold_at', todayStart)
        : supabase.from('sales').select('total_amount, store_id').gte('sold_at', todayStart),
      storeParam
        ? supabase.from('returns').select('refund_amount').eq('store_id', storeParam).gte('created_at', todayStart)
        : supabase.from('returns').select('refund_amount').gte('created_at', todayStart),
      supabase.from('online_orders').select('*', { count: 'exact', head: true }).eq('status', 'new'),
      storeParam
        ? supabase.from('repairs').select('*', { count: 'exact', head: true }).eq('store_id', storeParam).in('status', ['received', 'diagnosing', 'in_repair'])
        : supabase.from('repairs').select('*', { count: 'exact', head: true }).in('status', ['received', 'diagnosing', 'in_repair']),
    ]);

    setSummary((fin as FinancialSummary) || null);
    setTotalProducts(prodCount || 0);
    setTotalCustomers(custCount || 0);
    setPendingOrders(ordersCount || 0);
    setActiveRepairs(repairsCount || 0);

    const invList = (invData as InventoryRow[]) || [];
    setStockValue(invList.reduce((sum, r) => sum + r.quantity * (r.product?.purchase_price || 0), 0));
    setLowStock(invList.filter((r) => r.quantity <= (r.product?.min_stock_threshold ?? 5)).slice(0, 6));
    setLatestSales((salesData as Sale[]) || []);
    setLatestTransfers((trData as StockTransfer[]) || []);

    const todayList = (todaySales as Array<{ total_amount: number; store_id: string }>) || [];
    const todayGross = todayList.reduce((s, r) => s + Number(r.total_amount), 0);
    const todayRef = ((todayReturns as Array<{ refund_amount: number }>) || []).reduce((s, r) => s + Number(r.refund_amount), 0);
    setDailyRevenue(Math.max(0, todayGross - todayRef));

    const byStore = new Map<string, number>();
    ((salesData as Sale[]) || []).forEach((s) => {
      const label = s.store?.name || 'Store';
      byStore.set(label, (byStore.get(label) || 0) + Number(s.total_amount));
    });
    setStoreChart(Array.from(byStore.entries()).map(([name, revenue]) => ({ name, revenue })));
  }, [activeStoreId, dateFrom, dateTo]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = [
    { label: t('dailyRevenue'), value: formatMAD(dailyRevenue, lang), icon: TrendingUp, bg: 'bg-violet-50 dark:bg-violet-950/40', color: 'text-violet-600' },
    { label: t('monthlyRevenue'), value: formatMAD(summary?.net_revenue || 0, lang), icon: Wallet, bg: 'bg-cyan-50 dark:bg-cyan-950/40', color: 'text-cyan-600' },
    { label: t('netProfit'), value: formatMAD(summary?.net_profit || 0, lang), icon: TrendingUp, bg: 'bg-emerald-50 dark:bg-emerald-950/40', color: 'text-emerald-600' },
    { label: t('stockValue'), value: formatMAD(stockValue, lang), icon: Package, bg: 'bg-blue-50 dark:bg-blue-950/40', color: 'text-blue-600' },
    { label: lang === 'ar' ? 'طلبات المتجر الجديدة' : 'New Orders', value: String(pendingOrders), icon: ShoppingBag, bg: 'bg-amber-50 dark:bg-amber-950/40', color: 'text-amber-600' },
    { label: lang === 'ar' ? 'هواتف قيد الصيانة' : 'Active Repairs', value: String(activeRepairs), icon: Wrench, bg: 'bg-orange-50 dark:bg-orange-950/40', color: 'text-orange-600' },
    { label: t('totalCustomers'), value: String(totalCustomers), icon: Users, bg: 'bg-indigo-50 dark:bg-indigo-950/40', color: 'text-indigo-600' },
    { label: t('outstandingDebts'), value: formatMAD(summary?.customer_debts || 0, lang), icon: AlertTriangle, bg: 'bg-red-50 dark:bg-red-950/40', color: 'text-red-600' },
  ];

  return (
    <div className="space-y-6">
      {/* Modern Gradient Hero Header + Quick Actions */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-brand-900 text-white p-5 md:p-6 shadow-lg space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img src="/logo.jpg" alt="MyPhone" className="w-12 h-12 rounded-2xl object-cover border-2 border-brand-400 shadow" />
            <div>
              <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                <StoreIcon className="w-3.5 h-3.5" />
                <span>{activeStore ? activeStore.name : `${stores.length} ${lang === 'ar' ? 'متاجر مفعلة' : 'Active Stores'}`} • {totalProducts} {lang === 'ar' ? 'منتج' : 'products'}</span>
              </div>
              <h1 className="text-xl md:text-2xl font-extrabold mt-0.5">{t('dashboard')}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs bg-white/10 backdrop-blur px-3 py-2 rounded-xl border border-white/10">
            <Calendar className="w-3.5 h-3.5 text-slate-300" />
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="bg-transparent text-white outline-none" />
            <span className="text-slate-400">←</span>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="bg-transparent text-white outline-none" />
          </div>
        </div>

        {/* Quick 1-tap Mobile/Desktop Shortcuts */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <Link to="/pos?quickscan=1" className="p-3 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 flex items-center gap-2.5 text-xs font-bold transition">
            <QrCode className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{lang === 'ar' ? 'فحص الثمن والبيع بالباركود' : 'Scan Price & Sell'}</span>
          </Link>
          <Link to="/pos" className="p-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center gap-2.5 text-xs font-bold transition">
            <ShoppingCart className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{lang === 'ar' ? 'نقطة البيع (POS)' : t('pos')}</span>
          </Link>
          <Link to="/orders" className="p-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center gap-2.5 text-xs font-bold transition">
            <ShoppingBag className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{lang === 'ar' ? `الطلبات (${pendingOrders})` : `Orders (${pendingOrders})`}</span>
          </Link>
          <Link to="/repairs" className="p-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center gap-2.5 text-xs font-bold transition">
            <Wrench className="w-4 h-4 text-sky-300 shrink-0" />
            <span>{lang === 'ar' ? `الصيانة (${activeRepairs})` : `Repairs (${activeRepairs})`}</span>
          </Link>
          <Link to="/used-buybacks" className="p-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center gap-2.5 text-xs font-bold transition">
            <Smartphone className="w-4 h-4 text-violet-300 shrink-0" />
            <span>{lang === 'ar' ? 'شراء وفحص مستعمل' : t('usedBuybacks')}</span>
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 md:gap-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 truncate">{kpi.label}</div>
              <div className="text-base md:text-lg font-extrabold mt-1 truncate">{kpi.value}</div>
            </div>
            <div className={`w-10 h-10 rounded-xl ${kpi.bg} flex items-center justify-center shrink-0`}>
              <kpi.icon className={`w-5 h-5 ${kpi.color}`} />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Store Performance Chart */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h2 className="font-bold mb-4">{t('storeComparison')}</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={storeChart}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="revenue" fill="#4f46e5" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h2 className="font-bold mb-4 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            <span>{t('lowStockAlerts')}</span>
          </h2>
          <div className="space-y-2.5">
            {lowStock.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">{lang === 'ar' ? 'المخزون في حالة جيدة حالياً.' : 'Stock levels are healthy.'}</div>
            ) : (
              lowStock.map((item) => (
                <div key={item.id} className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/50 text-sm">
                  <span className="font-medium truncate">{item.product?.name}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 text-xs font-bold shrink-0">
                    {lang === 'ar' ? `متبقي ${item.quantity}` : `${item.quantity} left`}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Latest Sales & Transfers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h2 className="font-bold mb-3">{t('latestSales')}</h2>
          <div className="space-y-2">
            {latestSales.map((s) => (
              <div key={s.id} className="flex items-center justify-between text-sm p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40">
                <div>
                  <div className="font-mono font-bold">{s.invoice_number}</div>
                  <div className="text-xs text-slate-500">{s.store?.name} • {new Date(s.sold_at).toLocaleDateString()}</div>
                </div>
                <div className="font-extrabold text-brand-600">{formatMAD(s.total_amount, lang)}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h2 className="font-bold mb-3">{t('latestTransfers')}</h2>
          <div className="space-y-2">
            {latestTransfers.map((tr) => (
              <div key={tr.id} className="flex items-center justify-between text-sm p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40">
                <div>
                  <div className="font-mono font-bold">{tr.transfer_number}</div>
                  <div className="text-xs text-slate-500">
                    {tr.source_store?.name} <ArrowLeftRight className="w-3 h-3 inline mx-1" /> {tr.destination_store?.name}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase bg-slate-200 dark:bg-slate-700">{tr.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
