import React, { useEffect, useState, useCallback } from 'react';
import { ShoppingBag, CheckCircle2, XCircle, MessageCircle, Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { formatMAD } from '../utils/currency';

interface OrderItem {
  product_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface OnlineOrder {
  id: string;
  order_number: string;
  store_id?: string;
  customer_name: string;
  customer_phone: string;
  customer_city: string;
  customer_address?: string;
  items: OrderItem[];
  total_amount: number;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  notes?: string;
  created_at: string;
}

export const OnlineOrdersPage: React.FC = () => {
  const { profile, stores } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();
  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    let q = supabase.from('online_orders').select('*').order('created_at', { ascending: false });
    if (activeStoreId !== 'ALL') q = q.eq('store_id', activeStoreId);
    const { data } = await q;
    setOrders((data as OnlineOrder[]) || []);
  }, [activeStoreId]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const updateStatus = async (order: OnlineOrder, status: OnlineOrder['status']) => {
    setMsg(null);
    if (status === 'completed') {
      const storeId = order.store_id || (activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id);
      if (!storeId) return;
      const { error } = await supabase.rpc('register_sale_atomic', {
        p_store_id: storeId,
        p_customer_id: null,
        p_discount_amount: 0,
        p_tax_amount: 0,
        p_paid_amount: order.total_amount,
        p_payment_method: 'cash',
        p_items: order.items.map((it) => ({
          product_id: it.product_id,
          imei_record_id: null,
          quantity: it.quantity,
          unit_price: it.unit_price,
          discount_amount: 0,
        })),
        p_client_tx_id: crypto.randomUUID(),
        p_is_offline_sync: false,
        p_notes: `Online Order ${order.order_number} (${order.customer_name})`,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
    }

    await supabase
      .from('online_orders')
      .update({ status, confirmed_by: profile?.id, updated_at: new Date().toISOString() })
      .eq('id', order.id);

    setMsg(
      status === 'completed'
        ? `تم تأكيد الطلب ${order.order_number} وتحويله إلى بيع رسمي مع خصم المخزون.`
        : `تم تحديث حالة الطلب ${order.order_number}.`
    );
    loadOrders();
  };

  const notifyCustomer = (o: OnlineOrder) => {
    const text = `مرحباً ${o.customer_name}، تم تأكيد طلبك رقم ${o.order_number} من متجر MyPhone واد أمليل. المجموع: ${formatMAD(o.total_amount, 'ar')}. سنتواصل معك للتوصيل.`;
    window.open(`https://wa.me/${o.customer_phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ShoppingBag className="w-6 h-6 text-brand-600" />
          <span>{t('onlineOrders')}</span>
        </h1>
        <a
          href="/shop"
          target="_blank"
          rel="noreferrer"
          className="px-3.5 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold"
        >
          {lang === 'ar' ? 'فتح رابط المتجر المستقل' : 'Open Public Shop'}
        </a>
      </div>

      {msg && <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-sm">{msg}</div>}

      <div className="space-y-3">
        {orders.map((o) => (
          <div key={o.id} className="p-4 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b dark:border-slate-800 pb-2">
              <div>
                <span className="font-mono font-bold text-sm">{o.order_number}</span>
                <span className="ms-2 text-xs text-slate-500">{new Date(o.created_at).toLocaleString()}</span>
                <div className="text-sm font-semibold mt-0.5">
                  {o.customer_name} • <span className="font-mono text-xs">{o.customer_phone}</span>
                </div>
                <div className="text-xs text-slate-500">{o.customer_city} {o.customer_address ? `— ${o.customer_address}` : ''}</div>
              </div>
              <div className="text-end">
                <div className="text-lg font-bold text-brand-600">{formatMAD(o.total_amount, lang)}</div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800">
                  {({ pending: 'جديد', confirmed: 'مؤكد', completed: 'مكتمل (تم البيع)', cancelled: 'ملغى' }[o.status])}
                </span>
              </div>
            </div>

            <div className="space-y-1 text-sm">
              {o.items.map((it, idx) => (
                <div key={idx} className="flex justify-between bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 rounded-lg">
                  <span>{it.name} × {it.quantity}</span>
                  <span className="font-semibold">{formatMAD(it.line_total, lang)}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                onClick={() => notifyCustomer(o)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-600 text-emerald-600 text-xs font-semibold"
              >
                <MessageCircle className="w-3.5 h-3.5" /> واتساب
              </button>
              {o.status === 'pending' && (
                <button
                  onClick={() => updateStatus(o, 'confirmed')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                >
                  <Check className="w-3.5 h-3.5" /> تأكيد الطلب
                </button>
              )}
              {(o.status === 'pending' || o.status === 'confirmed') && (
                <>
                  <button
                    onClick={() => updateStatus(o, 'completed')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> تأكيد وإتمام البيع
                  </button>
                  <button
                    onClick={() => updateStatus(o, 'cancelled')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold"
                  >
                    <XCircle className="w-3.5 h-3.5" /> إلغاء
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
        {!orders.length && (
          <div className="p-8 text-center text-sm text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border dark:border-slate-800">
            لا توجد طلبات إلكترونية بعد. شارك رابط المتجر المستقل (`/shop`) مع زبنائك!
          </div>
        )}
      </div>
    </div>
  );
};
