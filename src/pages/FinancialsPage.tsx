import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Wallet } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from 'recharts';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { FinancialSummary } from '../types/database';
import { formatMAD } from '../utils/currency';

const COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444'];

export const FinancialsPage: React.FC = () => {
  const { can, stores, profile } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [expenses, setExpenses] = useState<Array<Record<string, unknown>>>([]);
  const [expModal, setExpModal] = useState(false);
  const [expForm, setExpForm] = useState({ store_id: '', category: 'rent', description: '', amount: 0, expense_date: new Date().toISOString().slice(0, 10) });

  const loadFinance = useCallback(async () => {
    const storeParam = activeStoreId === 'ALL' ? null : activeStoreId;
    const start = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const end = new Date().toISOString();

    const [{ data: fin }, { data: exp }] = await Promise.all([
      supabase.rpc('get_financial_summary', { p_store_id: storeParam, p_start_date: start, p_end_date: end }),
      storeParam
        ? supabase.from('expenses').select('*, store:stores(name)').eq('store_id', storeParam).order('expense_date', { ascending: false })
        : supabase.from('expenses').select('*, store:stores(name)').order('expense_date', { ascending: false }),
    ]);

    setSummary((fin as FinancialSummary) || null);
    setExpenses((exp as Array<Record<string, unknown>>) || []);
  }, [activeStoreId]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  useEffect(() => {
    setExpForm((f) => ({ ...f, store_id: activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id || '' }));
  }, [activeStoreId, stores]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    await supabase.from('expenses').insert({
      ...expForm,
      store_id: expForm.store_id || null,
      recorded_by: profile?.id,
    });
    setExpModal(false);
    loadFinance();
  };

  const chartData = summary
    ? [
        { name: t('cogs'), value: Number(summary.cogs) },
        { name: t('operatingExpenses'), value: Number(summary.operating_expenses) },
        { name: t('netProfit'), value: Math.max(0, Number(summary.net_profit)) },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('financials')}</h1>
        {can('finance.manage') && (
          <button onClick={() => setExpModal(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">
            <Plus className="w-4 h-4" />
            <span>{lang === "ar" ? "تسجيل مصروف" : "Record Expense"}</span>
          </button>
        )}
      </div>

      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800">
            <div className="text-xs text-slate-500">{lang === "ar" ? "صافي المداخيل (بعد المرتجعات)" : "Net Revenue"}</div>
            <div className="text-xl font-bold mt-1">{formatMAD(summary.net_revenue, lang)}</div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800">
            <div className="text-xs text-slate-500">{t('cogs')}</div>
            <div className="text-xl font-bold mt-1 text-amber-600">{formatMAD(summary.cogs, lang)}</div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800">
            <div className="text-xs text-slate-500">{t('grossProfit')}</div>
            <div className="text-xl font-bold mt-1 text-indigo-600">{formatMAD(summary.gross_profit, lang)}</div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800">
            <div className="text-xs text-slate-500">{t('netProfit')}</div>
            <div className={`text-xl font-bold mt-1 ${summary.net_profit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {formatMAD(summary.net_profit, lang)}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800">
          <h2 className="font-bold mb-4 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-brand-600" /> {lang === "ar" ? "توزيع المداخيل والأرباح" : "Revenue Breakdown"}
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={chartData} dataKey="value" nameKey="name" outerRadius={85} label>
                  {chartData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
          <h2 className="font-bold mb-3">{t('operatingExpenses')}</h2>
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-slate-500 border-b dark:border-slate-800">
              <tr>
                <th className="p-2 text-start">Date</th>
                <th className="p-2 text-start">Category</th>
                <th className="p-2 text-start">Description</th>
                <th className="p-2 text-end">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-slate-800">
              {expenses.map((ex) => (
                <tr key={String(ex.id)}>
                  <td className="p-2 text-xs">{String(ex.expense_date)}</td>
                  <td className="p-2 text-xs uppercase">{String(ex.category)}</td>
                  <td className="p-2">{String(ex.description)}</td>
                  <td className="p-2 text-end font-semibold text-red-600">{formatMAD(Number(ex.amount), lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {expModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleAddExpense} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">Record Operating Expense</h3>
            <select value={expForm.store_id} onChange={(e) => setExpForm({ ...expForm, store_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="">Global / HQ</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="rent">Rent</option>
              <option value="utilities">Utilities</option>
              <option value="salaries">Salaries</option>
              <option value="marketing">Marketing</option>
              <option value="maintenance">Maintenance</option>
              <option value="logistics">Logistics</option>
              <option value="taxes">Taxes</option>
              <option value="other">Other</option>
            </select>
            <input required placeholder="Description *" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input type="number" step="0.01" required placeholder="Amount (MAD)" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input type="date" required value={expForm.expense_date} onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setExpModal(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
