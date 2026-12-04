import React, { useEffect, useState, useCallback } from 'react';
import { Wrench, Plus, MessageCircle, QrCode } from 'lucide-react';
import { QRCodeDisplay } from '../components/common/QRCodeDisplay';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { formatMAD } from '../utils/currency';

interface RepairTicket {
  id: string;
  ticket_number: string;
  store_id: string;
  customer_name: string;
  customer_phone: string;
  device_brand: string;
  device_model: string;
  imei?: string;
  issue_description: string;
  parts_cost: number;
  price_charged: number;
  paid_amount: number;
  status: 'received' | 'diagnosing' | 'in_repair' | 'ready' | 'delivered' | 'cancelled';
  created_at: string;
}

export const RepairsPage: React.FC = () => {
  const { stores, profile } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [tickets, setTickets] = useState<RepairTicket[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [qrTicket, setQrTicket] = useState<RepairTicket | null>(null);
  const [form, setForm] = useState({
    store_id: '',
    customer_name: '',
    customer_phone: '',
    device_brand: '',
    device_model: '',
    imei: '',
    issue_description: '',
    parts_cost: 0,
    price_charged: 0,
    paid_amount: 0,
  });

  const loadTickets = useCallback(async () => {
    let q = supabase.from('repair_tickets').select('*').order('created_at', { ascending: false });
    if (activeStoreId !== 'ALL') q = q.eq('store_id', activeStoreId);
    const { data } = await q;
    setTickets((data as RepairTicket[]) || []);
  }, [activeStoreId]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    setForm((f) => ({ ...f, store_id: activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id || '' }));
  }, [activeStoreId, stores]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const ticketNumber = `REP-${Date.now().toString(36).toUpperCase()}`;
    await supabase.from('repair_tickets').insert({
      ...form,
      ticket_number: ticketNumber,
      created_by: profile?.id,
    });
    setModalOpen(false);
    setForm((f) => ({
      ...f,
      customer_name: '',
      customer_phone: '',
      device_brand: '',
      device_model: '',
      imei: '',
      issue_description: '',
      parts_cost: 0,
      price_charged: 0,
      paid_amount: 0,
    }));
    loadTickets();
  };

  const updateStatus = async (id: string, status: RepairTicket['status']) => {
    await supabase.from('repair_tickets').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    loadTickets();
  };

  const notifyWhatsApp = (tk: RepairTicket) => {
    const remaining = Math.max(0, tk.price_charged - tk.paid_amount);
    const trackUrl = `${window.location.origin}/track/${tk.ticket_number}`;
    const msg = `مرحباً ${tk.customer_name}، هاتفك (${tk.device_brand} ${tk.device_model}) رقم التذكرة ${tk.ticket_number}.\nالمبلغ الإجمالي: ${formatMAD(tk.price_charged, lang)}\nالمتبقي: ${formatMAD(remaining, lang)}\nتتبع حالة الإصلاح مباشرة: ${trackUrl}`;
    const phone = tk.customer_phone.replace(/\D/g, '');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Wrench className="w-6 h-6 text-brand-600" />
          <span>{t('repairs')}</span>
        </h1>
        <button onClick={() => setModalOpen(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">
          <Plus className="w-4 h-4" />
          <span>{lang === "ar" ? "تذكرة إصلاح جديدة" : "New Repair Ticket"}</span>
        </button>
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">{lang === "ar" ? "رقم التذكرة" : "Ticket #"}</th>
              <th className="p-3 text-start">{lang === "ar" ? "الزبون" : "Customer"}</th>
              <th className="p-3 text-start">{lang === "ar" ? "الجهاز والعطل" : "Device & Issue"}</th>
              <th className="p-3 text-end">{lang === "ar" ? "السعر / المدفوع" : "Price / Paid"}</th>
              <th className="p-3 text-start">{t('status')}</th>
              <th className="p-3 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {tickets.map((tk) => (
              <tr key={tk.id}>
                <td className="p-3 font-mono font-semibold">{tk.ticket_number}</td>
                <td className="p-3">
                  <div className="font-medium">{tk.customer_name}</div>
                  <div className="text-xs text-slate-500 font-mono">{tk.customer_phone}</div>
                </td>
                <td className="p-3">
                  <div className="font-medium">{tk.device_brand} {tk.device_model}</div>
                  <div className="text-xs text-slate-500">{tk.issue_description}</div>
                </td>
                <td className="p-3 text-end">
                  <div className="font-semibold text-brand-600">{formatMAD(tk.price_charged, lang)}</div>
                  <div className="text-xs text-slate-500">Paid: {formatMAD(tk.paid_amount, lang)}</div>
                </td>
                <td className="p-3">
                  <select
                    value={tk.status}
                    onChange={(e) => updateStatus(tk.id, e.target.value as RepairTicket['status'])}
                    className="px-2 py-1 rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="received">{lang === "ar" ? "تم الاستلام" : "Received"}</option>
                    <option value="diagnosing">{lang === "ar" ? "قيد الفحص" : "Diagnosing"}</option>
                    <option value="in_repair">{lang === "ar" ? "قيد الإصلاح" : "In Repair"}</option>
                    <option value="ready">{lang === "ar" ? "جاهز للاستلام" : "Ready"}</option>
                    <option value="delivered">{lang === "ar" ? "تم التسليم" : "Delivered"}</option>
                    <option value="cancelled">{lang === "ar" ? "ملغى" : "Cancelled"}</option>
                  </select>
                </td>
                <td className="p-3 text-end">
                  <div className="flex justify-end gap-1.5">
                    <button
                      onClick={() => setQrTicket(tk)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border dark:border-slate-700 text-xs font-medium"
                      title="Tracking QR"
                    >
                      <QrCode className="w-3.5 h-3.5" /> QR
                    </button>
                    <button
                      onClick={() => notifyWhatsApp(tk)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <form onSubmit={handleCreate} className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">{lang === "ar" ? "تذكرة إصلاح جديدة" : "New Repair Ticket"}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select required value={form.store_id} onChange={(e) => setForm({ ...form, store_id: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input required placeholder={lang === "ar" ? "اسم الزبون *" : "Customer Name *"} value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input required placeholder={lang === "ar" ? "رقم الهاتف (مثال: 2126...) *" : "Phone *"} value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input required placeholder={lang === "ar" ? "الماركة (مثال: iPhone / Samsung) *" : "Brand *"} value={form.device_brand} onChange={(e) => setForm({ ...form, device_brand: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input required placeholder={lang === "ar" ? "الموديل (مثال: 13 Pro) *" : "Model *"} value={form.device_model} onChange={(e) => setForm({ ...form, device_model: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input placeholder={lang === "ar" ? "الرقم التسلسلي IMEI (اختياري)" : "IMEI (Optional)"} value={form.imei} onChange={(e) => setForm({ ...form, imei: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" />
              <input type="number" step="0.01" placeholder={lang === "ar" ? "تكلفة قطع الغيار (د.م.)" : "Parts Cost (MAD)"} value={form.parts_cost} onChange={(e) => setForm({ ...form, parts_cost: Number(e.target.value) })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input type="number" step="0.01" required placeholder={lang === "ar" ? "سعر الإصلاح للزبون (د.م.) *" : "Price Charged (MAD) *"} value={form.price_charged} onChange={(e) => setForm({ ...form, price_charged: Number(e.target.value) })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <textarea required rows={2} placeholder={lang === "ar" ? "وصف العطل *" : "Issue Description *"} value={form.issue_description} onChange={(e) => setForm({ ...form, issue_description: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}
      {qrTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xs rounded-2xl bg-white dark:bg-slate-900 p-6 text-center space-y-3">
            <h3 className="font-bold">{lang === "ar" ? "رمز تتبع الإصلاح للزبون" : "Repair Tracking QR"}</h3>
            <p className="text-xs font-mono text-slate-500">{qrTicket.ticket_number}</p>
            <div className="flex justify-center">
              <QRCodeDisplay value={`${window.location.origin}/track/${qrTicket.ticket_number}`} size={160} />
            </div>
            <p className="text-[11px] text-slate-500 break-all">{`${window.location.origin}/track/${qrTicket.ticket_number}`}</p>
            <button onClick={() => setQrTicket(null)} className="w-full py-2 rounded-xl border text-sm">{lang === "ar" ? "إغلاق" : "Close"}</button>
          </div>
        </div>
      )}
    </div>
  );
};
