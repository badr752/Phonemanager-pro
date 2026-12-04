import React, { useEffect, useState, useCallback } from 'react';
import { Calculator, CheckCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { formatMAD, roundMoney } from '../utils/currency';

interface ClosureRow {
  id: string;
  store_id: string;
  closure_date: string;
  opening_balance: number;
  cash_sales_total: number;
  cash_payments_in: number;
  expenses_total: number;
  expected_cash: number;
  actual_cash: number;
  variance: number;
  notes?: string;
  store?: { name: string };
}

export const CashRegisterPage: React.FC = () => {
  const { stores, profile } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [storeId, setStoreId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [openingBalance, setOpeningBalance] = useState(0);
  const [actualCash, setActualCash] = useState(0);
  const [notes, setNotes] = useState('');
  const [cashSales, setCashSales] = useState(0);
  const [cashPaymentsIn, setCashPaymentsIn] = useState(0);
  const [expensesTotal, setExpensesTotal] = useState(0);
  const [closures, setClosures] = useState<ClosureRow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setStoreId(activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id || '');
  }, [activeStoreId, stores]);

  const loadRegisterData = useCallback(async () => {
    if (!storeId) return;
    const dayStart = `${date}T00:00:00Z`;
    const dayEnd = `${date}T23:59:59Z`;

    const [{ data: sales }, { data: pays }, { data: exps }, { data: hist }] = await Promise.all([
      supabase
        .from('sales')
        .select('paid_amount')
        .eq('store_id', storeId)
        .eq('payment_method', 'cash')
        .gte('sold_at', dayStart)
        .lte('sold_at', dayEnd),
      supabase
        .from('payments')
        .select('amount')
        .eq('store_id', storeId)
        .eq('payment_direction', 'customer_in')
        .eq('payment_method', 'cash')
        .is('sale_id', null)
        .gte('paid_at', dayStart)
        .lte('paid_at', dayEnd),
      supabase
        .from('expenses')
        .select('amount')
        .eq('store_id', storeId)
        .eq('expense_date', date),
      supabase
        .from('cash_register_closures')
        .select('*, store:stores(name)')
        .eq('store_id', storeId)
        .order('closure_date', { ascending: false })
        .limit(30),
    ]);

    setCashSales(roundMoney(((sales || []) as Array<{ paid_amount: number }>).reduce((s, r) => s + Number(r.paid_amount), 0)));
    setCashPaymentsIn(roundMoney(((pays || []) as Array<{ amount: number }>).reduce((s, r) => s + Number(r.amount), 0)));
    setExpensesTotal(roundMoney(((exps || []) as Array<{ amount: number }>).reduce((s, r) => s + Number(r.amount), 0)));
    setClosures((hist as ClosureRow[]) || []);
  }, [storeId, date]);

  useEffect(() => {
    loadRegisterData();
  }, [loadRegisterData]);

  const expectedCash = roundMoney(openingBalance + cashSales + cashPaymentsIn - expensesTotal);
  const variance = roundMoney(actualCash - expectedCash);

  const handleCloseDay = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const { error } = await supabase.from('cash_register_closures').upsert(
      {
        store_id: storeId,
        closure_date: date,
        opening_balance: openingBalance,
        cash_sales_total: cashSales,
        cash_payments_in: cashPaymentsIn,
        expenses_total: expensesTotal,
        expected_cash: expectedCash,
        actual_cash: actualCash,
        variance,
        notes,
        closed_by: profile?.id,
      },
      { onConflict: 'store_id,closure_date' }
    );

    if (error) {
      setMsg(error.message);
    } else {
      await supabase.rpc('log_audit_event', {
        p_operation_type: 'CASH_REGISTER_CLOSED',
        p_table_name: 'cash_register_closures',
        p_store_id: storeId,
        p_new_values: { date, expected_cash: expectedCash, actual_cash: actualCash, variance },
      });
      setMsg(`Cash register closed for ${date}.`);
      loadRegisterData();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Calculator className="w-6 h-6 text-brand-600" />
          <span>{t('cashRegister')}</span>
        </h1>
        <div className="flex gap-2">
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
        </div>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-sm">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleCloseDay} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 space-y-4">
          <h2 className="font-bold text-lg">{lang === "ar" ? "جرد الصندوق اليومي" : "Daily Cash Reconciliation"}</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
              <div className="text-xs text-slate-500">{lang === "ar" ? "مبيعات الكاش" : "Cash Sales"}</div>
              <div className="font-bold mt-0.5">{formatMAD(cashSales, lang)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
              <div className="text-xs text-slate-500">{lang === "ar" ? "تحصيل الديون (كاش)" : "Debt Payments"}</div>
              <div className="font-bold mt-0.5">{formatMAD(cashPaymentsIn, lang)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
              <div className="text-xs text-slate-500">Expenses</div>
              <div className="font-bold text-red-600 mt-0.5">-{formatMAD(expensesTotal, lang)}</div>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40">
              <div className="text-xs text-indigo-600">{lang === "ar" ? "الرصيد المتوقع" : "Expected Cash"}</div>
              <div className="font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">{formatMAD(expectedCash, lang)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-500">Opening Balance (MAD)</label>
              <input type="number" step="0.01" min={0} value={openingBalance} onChange={(e) => setOpeningBalance(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-500">{lang === "ar" ? "المبلغ الفعلي في الصندوق (د.م.) *" : "Actual Cash *"}</label>
              <input type="number" step="0.01" min={0} required value={actualCash} onChange={(e) => setActualCash(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
          </div>

          <div className="p-3 rounded-xl border dark:border-slate-800 flex items-center justify-between">
            <span className="text-sm font-medium">{lang === "ar" ? "الفارق (فائض / عجز)" : "Variance"}</span>
            <span className={`font-bold text-lg ${variance === 0 ? 'text-emerald-600' : variance > 0 ? 'text-blue-600' : 'text-red-600'}`}>
              {variance > 0 ? `+${formatMAD(variance, lang)}` : formatMAD(variance, lang)}
            </span>
          </div>

          <input placeholder="Notes (Optional)" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />

          <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{lang === "ar" ? "إغلاق الصندوق اليومي" : "Close Cash Register"}</span>
          </button>
        </form>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
          <h2 className="font-bold text-lg mb-3">{lang === "ar" ? "سجل إغلاق الصندوق" : "Closure History"}</h2>
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-slate-500 border-b dark:border-slate-800">
              <tr>
                <th className="p-2 text-start">Date</th>
                <th className="p-2 text-end">Expected</th>
                <th className="p-2 text-end">Actual</th>
                <th className="p-2 text-end">Variance</th>
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-slate-800">
              {closures.map((c) => (
                <tr key={c.id}>
                  <td className="p-2 text-xs">{c.closure_date}</td>
                  <td className="p-2 text-end">{formatMAD(c.expected_cash, lang)}</td>
                  <td className="p-2 text-end font-semibold">{formatMAD(c.actual_cash, lang)}</td>
                  <td className={`p-2 text-end font-bold ${c.variance < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {formatMAD(c.variance, lang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
