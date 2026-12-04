import React, { useEffect, useState, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { Product, Supplier } from '../types/database';
import { formatMAD } from '../utils/currency';

export const PurchasesPage: React.FC = () => {
  const { can, stores, profile } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [purchases, setPurchases] = useState<Array<Record<string, unknown>>>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [storeId, setStoreId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState(1);
  const [unitCost, setUnitCost] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);

  const loadData = useCallback(async () => {
    let q = supabase.from('purchases').select('*, supplier:suppliers(name), store:stores(name)').order('purchased_at', { ascending: false });
    if (activeStoreId !== 'ALL') q = q.eq('store_id', activeStoreId);

    const [{ data: pur }, { data: sup }, { data: prods }] = await Promise.all([
      q,
      supabase.from('suppliers').select('*').eq('is_active', true).order('name'),
      supabase.from('products').select('*').eq('is_active', true).order('name'),
    ]);
    setPurchases((pur as Array<Record<string, unknown>>) || []);
    setSuppliers((sup as Supplier[]) || []);
    setProducts((prods as Product[]) || []);
  }, [activeStoreId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setStoreId(activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id || '');
  }, [activeStoreId, stores]);

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = qty * unitCost;
    const purchaseNumber = `PUR-${Date.now().toString(36).toUpperCase()}`;
    const paymentStatus = paidAmount >= total ? 'paid' : paidAmount > 0 ? 'partial' : 'pending';

    const { data: created, error } = await supabase
      .from('purchases')
      .insert({
        purchase_number: purchaseNumber,
        store_id: storeId,
        supplier_id: supplierId,
        total_amount: total,
        paid_amount: paidAmount,
        payment_status: paymentStatus,
        created_by: profile?.id,
      })
      .select()
      .single();

    if (!error && created) {
      await supabase.from('purchase_items').insert({
        purchase_id: created.id,
        product_id: productId,
        quantity: qty,
        unit_cost: unitCost,
        line_total: total,
      });

      await supabase.rpc('adjust_inventory_atomic', {
        p_store_id: storeId,
        p_product_id: productId,
        p_quantity_change: qty,
        p_movement_type: 'purchase',
        p_reason: `Supplier Purchase ${purchaseNumber}`,
      });

      const unpaid = Math.max(0, total - paidAmount);
      if (unpaid > 0) {
        const sup = suppliers.find((s) => s.id === supplierId);
        await supabase
          .from('suppliers')
          .update({ outstanding_balance: (sup?.outstanding_balance || 0) + unpaid })
          .eq('id', supplierId);
      }

      setModalOpen(false);
      loadData();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('purchases')}</h1>
        {can('purchases.manage') && (
          <button onClick={() => setModalOpen(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">
            <Plus className="w-4 h-4" />
            <span>New Purchase</span>
          </button>
        )}
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">Purchase #</th>
              <th className="p-3 text-start">Store</th>
              <th className="p-3 text-start">Supplier</th>
              <th className="p-3 text-end">Total</th>
              <th className="p-3 text-end">Paid</th>
              <th className="p-3 text-start">{t('status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {purchases.map((p) => (
              <tr key={String(p.id)}>
                <td className="p-3 font-mono font-semibold">{String(p.purchase_number)}</td>
                <td className="p-3">{(p.store as { name?: string })?.name}</td>
                <td className="p-3">{(p.supplier as { name?: string })?.name}</td>
                <td className="p-3 text-end font-semibold">{formatMAD(Number(p.total_amount), lang)}</td>
                <td className="p-3 text-end">{formatMAD(Number(p.paid_amount), lang)}</td>
                <td className="p-3 uppercase text-xs font-semibold">{String(p.payment_status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleCreatePurchase} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">Record Supplier Purchase</h3>
            <select required value={storeId} onChange={(e) => setStoreId(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="">Select Supplier...</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select
              required
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                const pr = products.find((p) => p.id === e.target.value);
                if (pr) setUnitCost(pr.purchase_price);
              }}
              className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">Select Product...</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-slate-500">Quantity</label>
                <input type="number" min={1} required value={qty} onChange={(e) => setQty(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-500">Unit Cost (MAD)</label>
                <input type="number" step="0.01" required value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-500">Paid Amount (MAD)</label>
              <input type="number" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
