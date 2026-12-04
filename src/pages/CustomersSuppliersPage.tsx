import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Users, Building, MessageCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { Customer, Supplier } from '../types/database';
import { formatMAD } from '../utils/currency';

export const CustomersSuppliersPage: React.FC = () => {
  const { stores, profile } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [tab, setTab] = useState<'customers' | 'suppliers'>('customers');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [payModal, setPayModal] = useState<{ type: 'customer' | 'supplier'; id: string; name: string; balance: number } | null>(null);
  const [payAmount, setPayAmount] = useState(0);

  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '', payment_due_date: '' });

  const loadData = useCallback(async () => {
    const [{ data: cust }, { data: sup }] = await Promise.all([
      supabase.from('customers').select('*').order('full_name'),
      supabase.from('suppliers').select('*').eq('is_active', true).order('name'),
    ]);
    setCustomers((cust as Customer[]) || []);
    setSuppliers((sup as Supplier[]) || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tab === 'customers') {
      await supabase.from('customers').insert({
        store_id: activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id || null,
        full_name: form.name,
        phone: form.phone,
        email: form.email || null,
        address: form.address || null,
        payment_due_date: form.payment_due_date || null,
      });
    } else {
      await supabase.from('suppliers').insert({
        name: form.name,
        phone: form.phone,
        email: form.email || null,
        address: form.address || null,
        payment_due_date: form.payment_due_date || null,
      });
    }
    setModalOpen(false);
    setForm({ name: '', phone: '', email: '', address: '', payment_due_date: '' });
    loadData();
  };

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal || payAmount <= 0) return;
    const storeId = activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id;
    await supabase.from('payments').insert({
      store_id: storeId,
      payment_direction: payModal.type === 'customer' ? 'customer_in' : 'supplier_out',
      customer_id: payModal.type === 'customer' ? payModal.id : null,
      supplier_id: payModal.type === 'supplier' ? payModal.id : null,
      amount: payAmount,
      payment_method: 'cash',
      recorded_by: profile?.id,
    });

    if (payModal.type === 'customer') {
      await supabase
        .from('customers')
        .update({ outstanding_balance: Math.max(0, payModal.balance - payAmount) })
        .eq('id', payModal.id);
    } else {
      await supabase
        .from('suppliers')
        .update({ outstanding_balance: Math.max(0, payModal.balance - payAmount) })
        .eq('id', payModal.id);
    }

    setPayModal(null);
    setPayAmount(0);
    loadData();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('customersSuppliers')}</h1>
        <button onClick={() => setModalOpen(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">
          <Plus className="w-4 h-4" />
          <span>{tab === 'customers' ? 'Add Customer' : 'Add Supplier'}</span>
        </button>
      </div>

      <div className="flex gap-2 border-b dark:border-slate-800">
        <button
          onClick={() => setTab('customers')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 ${
            tab === 'customers' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'
          }`}
        >
          <Users className="w-4 h-4" /> Customers ({customers.length})
        </button>
        <button
          onClick={() => setTab('suppliers')}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 ${
            tab === 'suppliers' ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'
          }`}
        >
          <Building className="w-4 h-4" /> Suppliers ({suppliers.length})
        </button>
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">Name</th>
              <th className="p-3 text-start">Phone</th>
              <th className="p-3 text-end">{lang === "ar" ? "نقاط الولاء" : "Points"}</th>
              <th className="p-3 text-end">{lang === "ar" ? "الرصيد المستحق" : "Outstanding Balance"}</th>
              <th className="p-3 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {tab === 'customers'
              ? customers.map((c) => (
                  <tr key={c.id}>
                    <td className="p-3 font-medium">{c.full_name}</td>
                    <td className="p-3 font-mono text-xs"><div>{c.phone}</div>{c.payment_due_date && <div className="text-[11px] text-amber-600">{lang === "ar" ? "موعد الدفع:" : "Due:"} {c.payment_due_date}</div>}</td>
                    <td className="p-3 text-end font-semibold text-amber-600">{c.loyalty_points || 0} ⭐</td>
                    <td className="p-3 text-end font-semibold text-red-600">{formatMAD(c.outstanding_balance, lang)}</td>
                    <td className="p-3 text-end">
                      {c.outstanding_balance > 0 && (
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => {
                              const msg = `مرحباً ${c.full_name}، تذكير لطيف بأن لديك مبلغاً متبقياً قدره ${formatMAD(c.outstanding_balance, lang)}. شكراً لتعاملكم معنا.`;
                              window.open(`https://wa.me/${c.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`, '_blank');
                            }}
                            className="px-2.5 py-1 rounded-lg border border-emerald-600 text-emerald-600 text-xs inline-flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                          </button>
                          <button
                            onClick={() => {
                              setPayModal({ type: 'customer', id: c.id, name: c.full_name, balance: c.outstanding_balance });
                              setPayAmount(c.outstanding_balance);
                            }}
                            className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs"
                          >
                            {lang === "ar" ? "تسجيل دفعة" : "Record Payment"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              : suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="p-3 font-medium">{s.name}</td>
                    <td className="p-3 font-mono text-xs">{s.phone}</td>
                    <td className="p-3 text-end text-slate-400">-</td>
                    <td className="p-3 text-end font-semibold text-amber-600">{formatMAD(s.outstanding_balance, lang)}</td>
                    <td className="p-3 text-end">
                      {s.outstanding_balance > 0 && (
                        <button
                          onClick={() => {
                            setPayModal({ type: 'supplier', id: s.id, name: s.name, balance: s.outstanding_balance });
                            setPayAmount(s.outstanding_balance);
                          }}
                          className="px-3 py-1 rounded-lg bg-brand-600 text-white text-xs"
                        >
                          {lang === "ar" ? "دفع للمورد" : "Pay Supplier"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleSave} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">{tab === 'customers' ? 'New Customer' : 'New Supplier'}</h3>
            <input required placeholder="Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input required placeholder="Phone *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            {tab === "customers" && <div><label className="text-xs text-slate-500">{lang === "ar" ? "تاريخ استحقاق الدين (اختياري)" : "Payment Due Date"}</label><input type="date" value={form.payment_due_date} onChange={(e) => setForm({ ...form, payment_due_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" /></div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}

      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handlePayment} className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold">Payment: {payModal.name}</h3>
            <input type="number" step="0.01" required max={payModal.balance} value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
