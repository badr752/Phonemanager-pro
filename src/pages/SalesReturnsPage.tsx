import React, { useEffect, useState, useCallback } from 'react';
import { RotateCcw, Search, Receipt } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { formatMAD } from '../utils/currency';

interface SaleItemRow {
  id: string;
  product_id: string;
  imei_record_id?: string | null;
  quantity: number;
  returned_quantity: number;
  unit_price: number;
  line_total: number;
  product?: { name: string; internal_code: string };
  imei?: { imei_1: string };
}

interface SaleWithItems {
  id: string;
  invoice_number: string;
  store_id: string;
  total_amount: number;
  paid_amount: number;
  payment_method: string;
  status: string;
  sold_at: string;
  store?: { name: string };
  customer?: { full_name: string; phone: string } | null;
  items?: SaleItemRow[];
}

export const SalesReturnsPage: React.FC = () => {
  const { can } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [sales, setSales] = useState<SaleWithItems[]>([]);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  // Return modal
  const [returnTarget, setReturnTarget] = useState<{ sale: SaleWithItems; item: SaleItemRow } | null>(null);
  const [qty, setQty] = useState(1);
  const [condition, setCondition] = useState<'resellable' | 'damaged'>('resellable');
  const [returnType, setReturnType] = useState<'refund' | 'exchange'>('refund');
  const [refundAmount, setRefundAmount] = useState(0);
  const [reason, setReason] = useState('');

  const loadSales = useCallback(async () => {
    let q = supabase
      .from('sales')
      .select(
        '*, store:stores(name), customer:customers(full_name, phone), items:sale_items(*, product:products(name, internal_code), imei:imei_records!imei_record_id(imei_1))'
      )
      .order('sold_at', { ascending: false })
      .limit(100);

    if (activeStoreId !== 'ALL') q = q.eq('store_id', activeStoreId);
    const { data } = await q;
    setSales((data as unknown as SaleWithItems[]) || []);
  }, [activeStoreId]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setMsg(null);

    const { data, error } = await supabase.rpc('process_return_atomic', {
      p_sale_item_id: returnTarget.item.id,
      p_quantity: qty,
      p_return_type: returnType,
      p_restock_condition: condition,
      p_refund_amount: refundAmount,
      p_reason: reason || 'Customer return',
    });

    if (error) {
      setMsg(error.message);
    } else {
      setMsg(
        `Return processed (${(data as { return_number: string }).return_number}). Stock and financials updated automatically.`
      );
      setReturnTarget(null);
      loadSales();
    }
  };

  const filtered = sales.filter((s) => {
    const q = search.toLowerCase();
    return (
      !q ||
      s.invoice_number.toLowerCase().includes(q) ||
      (s.customer?.full_name || '').toLowerCase().includes(q) ||
      (s.customer?.phone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Receipt className="w-6 h-6 text-brand-600" />
          <span>{t('salesReturns')}</span>
        </h1>
        <div className="relative w-72">
          <Search className="w-4 h-4 absolute start-3 top-3 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === "ar" ? "ابحث برقم الفاتورة أو اسم الزبون..." : "Search invoice # or customer..."}
            className="w-full ps-9 pe-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-sm">
          {msg}
        </div>
      )}

      <div className="space-y-3">
        {filtered.map((s) => (
          <div key={s.id} className="p-4 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b dark:border-slate-800 pb-2">
              <div>
                <span className="font-mono font-bold text-sm">{s.invoice_number}</span>
                <span className="ms-2 text-xs text-slate-500">
                  {s.store?.name} • {new Date(s.sold_at).toLocaleString()}
                </span>
                {s.customer && (
                  <div className="text-xs text-slate-500">
                    {s.customer.full_name} ({s.customer.phone})
                  </div>
                )}
              </div>
              <div className="text-end">
                <div className="font-bold text-brand-600">{formatMAD(s.total_amount, lang)}</div>
                <span className="text-[11px] uppercase px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">
                  {s.status}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              {(s.items || []).map((it) => {
                const returnable = it.quantity - it.returned_quantity;
                return (
                  <div key={it.id} className="flex flex-wrap items-center justify-between gap-2 text-sm bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl">
                    <div>
                      <div className="font-medium">
                        {it.product?.name} × {it.quantity}
                        {it.returned_quantity > 0 && (
                          <span className="ms-2 text-xs text-red-600 font-semibold">
                            (Returned: {it.returned_quantity})
                          </span>
                        )}
                      </div>
                      {it.imei?.imei_1 && <div className="text-xs font-mono text-slate-500">IMEI: {it.imei.imei_1}</div>}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold">{formatMAD(it.line_total, lang)}</span>
                      {returnable > 0 && can('pos.refund') && (
                        <button
                          onClick={() => {
                            setReturnTarget({ sale: s, item: it });
                            setQty(1);
                            setRefundAmount(it.unit_price);
                            setCondition('resellable');
                            setReturnType('refund');
                            setReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> {lang === "ar" ? "إرجاع / إلغاء" : "Return / Cancel"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleReturnSubmit} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">{lang === "ar" ? "إرجاع / إلغاء" : "Return / Cancel"} Item</h3>
            <p className="text-xs text-slate-500">
              {returnTarget.sale.invoice_number} — {returnTarget.item.product?.name}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-slate-500">{lang === "ar" ? "الكمية المرجعة" : "Qty to Return"}</label>
                <input
                  type="number"
                  min={1}
                  max={returnTarget.item.quantity - returnTarget.item.returned_quantity}
                  value={qty}
                  onChange={(e) => {
                    const q = Number(e.target.value);
                    setQty(q);
                    setRefundAmount(q * returnTarget.item.unit_price);
                  }}
                  className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">{lang === "ar" ? "المبلغ المسترجع (د.م.)" : "Refund Amount (MAD)"}</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={returnType} onChange={(e) => setReturnType(e.target.value as 'refund' | 'exchange')} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="refund">{lang === "ar" ? "استرجاع المبلغ" : "Refund"}</option>
                <option value="exchange">{lang === "ar" ? "استبدال" : "Exchange"}</option>
              </select>
              <select value={condition} onChange={(e) => setCondition(e.target.value as 'resellable' | 'damaged')} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="resellable">{lang === "ar" ? "إرجاع للمخزون" : "Resellable"}</option>
                <option value="damaged">{lang === "ar" ? "تالف" : "Damaged"}</option>
              </select>
            </div>
            <input required placeholder={lang === "ar" ? "سبب الإرجاع *" : "Reason *"} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReturnTarget(null)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-medium">{lang === "ar" ? "تأكيد الإرجاع" : "Confirm Return"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
