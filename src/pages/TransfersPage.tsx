import React, { useEffect, useState, useCallback } from 'react';
import { ArrowLeftRight, Check, X, QrCode, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { Product, StockTransfer, Store } from '../types/database';
import { BarcodeScannerModal } from '../components/scanner/BarcodeScannerModal';

export const TransfersPage: React.FC = () => {
  const { can, stores, profile } = useAuth();
  const { lang, t } = useI18n();
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [allStores, setAllStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [sourceStoreId, setSourceStoreId] = useState('');
  const [destStoreId, setDestStoreId] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<Array<{ product_id: string; name: string; quantity: number }>>([]);

  const loadData = useCallback(async () => {
    const [{ data: tr }, { data: st }, { data: pr }] = await Promise.all([
      supabase
        .from('stock_transfers')
        .select('*, source_store:stores!source_store_id(*), destination_store:stores!destination_store_id(*)')
        .order('requested_at', { ascending: false }),
      supabase.from('stores').select('*').eq('is_active', true).order('name'),
      supabase.from('products').select('*').eq('is_active', true).order('name'),
    ]);
    setTransfers((tr as StockTransfer[]) || []);
    setAllStores((st as Store[]) || []);
    setProducts((pr as Product[]) || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (stores[0]) setSourceStoreId(stores[0].id);
  }, [stores]);

  const handleScanAdd = (code: string) => {
    const found = products.find((p) => p.barcode === code || p.qr_code === code || p.internal_code === code);
    if (!found) {
      setMsg(`Product "${code}" not found.`);
      return;
    }
    setItems((prev) => {
      const existing = prev.find((i) => i.product_id === found.id);
      if (existing) return prev.map((i) => (i.product_id === found.id ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { product_id: found.id, name: found.name, quantity: 1 }];
    });
  };

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceStoreId || !destStoreId || sourceStoreId === destStoreId || !items.length) {
      setMsg('Select distinct source and destination stores and at least one product.');
      return;
    }

    const transferNumber = `TRF-${Date.now().toString(36).toUpperCase()}`;
    const { data: created, error } = await supabase
      .from('stock_transfers')
      .insert({
        transfer_number: transferNumber,
        source_store_id: sourceStoreId,
        destination_store_id: destStoreId,
        notes,
        requested_by: profile?.id,
      })
      .select()
      .single();

    if (error || !created) {
      setMsg(error?.message || 'Transfer creation failed.');
      return;
    }

    await supabase.from('stock_transfer_items').insert(
      items.map((i) => ({
        transfer_id: created.id,
        product_id: i.product_id,
        quantity: i.quantity,
      }))
    );

    setModalOpen(false);
    setItems([]);
    setNotes('');
    setMsg(`Transfer ${transferNumber} submitted for destination manager approval.`);
    loadData();
  };

  const handleApprove = async (id: string) => {
    const { error } = await supabase.rpc('approve_stock_transfer', { p_transfer_id: id });
    if (error) setMsg(error.message);
    else {
      setMsg('Transfer approved and inventory updated across both stores.');
      loadData();
    }
  };

  const handleReject = async (id: string) => {
    const { error } = await supabase
      .from('stock_transfers')
      .update({ status: 'rejected', reviewed_by: profile?.id, reviewed_at: new Date().toISOString() })
      .eq('id', id);
    if (error) setMsg(error.message);
    else loadData();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('transfers')}</h1>
        {can('transfers.request') && (
          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === "ar" ? "طلب تحويل جديد" : "New Transfer Request"}</span>
          </button>
        )}
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-sm">
          {msg}
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">Transfer #</th>
              <th className="p-3 text-start">Route</th>
              <th className="p-3 text-start">Date</th>
              <th className="p-3 text-start">{t('status')}</th>
              <th className="p-3 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {transfers.map((tr) => (
              <tr key={tr.id}>
                <td className="p-3 font-mono font-semibold">{tr.transfer_number}</td>
                <td className="p-3">
                  <span className="font-medium">{tr.source_store?.name}</span>
                  <ArrowLeftRight className="w-3.5 h-3.5 inline mx-2 text-slate-400" />
                  <span className="font-medium">{tr.destination_store?.name}</span>
                </td>
                <td className="p-3 text-xs text-slate-500">{new Date(tr.requested_at).toLocaleString()}</td>
                <td className="p-3">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold uppercase ${
                      tr.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-700'
                        : tr.status === 'rejected'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {tr.status}
                  </span>
                </td>
                <td className="p-3 text-end">
                  {tr.status === 'pending' && can('transfers.approve') && (
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => handleApprove(tr.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                      >
                        <Check className="w-3.5 h-3.5" /> {t('approve')}
                      </button>
                      <button
                        onClick={() => handleReject(tr.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-medium"
                      >
                        <X className="w-3.5 h-3.5" /> {t('reject')}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleSubmitTransfer} className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="font-bold text-lg">Create Store-to-Store Transfer</h3>
            <div className="grid grid-cols-2 gap-3">
              <select required value={sourceStoreId} onChange={(e) => setSourceStoreId(e.target.value)} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="">Source Store...</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select required value={destStoreId} onChange={(e) => setDestStoreId(e.target.value)} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="">Destination Store...</option>
                {allStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>

            <div className="flex gap-2">
              <select
                onChange={(e) => {
                  if (!e.target.value) return;
                  const prod = products.find((p) => p.id === e.target.value);
                  if (prod) setItems((prev) => [...prev, { product_id: prod.id, name: prod.name, quantity: 1 }]);
                  e.target.value = '';
                }}
                className="flex-1 px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="">Add Product...</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <button type="button" onClick={() => setScannerOpen(true)} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm flex items-center gap-1">
                <QrCode className="w-4 h-4" /> Scan
              </button>
            </div>

            <div className="space-y-2 max-h-40 overflow-y-auto">
              {items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800 text-sm">
                  <span className="truncate flex-1">{item.name}</span>
                  <input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) =>
                      setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: Number(e.target.value) } : it)))
                    }
                    className="w-20 px-2 py-1 rounded border dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
              ))}
            </div>

            <input placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">Submit Transfer</button>
            </div>
          </form>
        </div>
      )}

      <BarcodeScannerModal isOpen={scannerOpen} onClose={() => setScannerOpen(false)} onScan={handleScanAdd} title="Scan Product for Transfer" />
    </div>
  );
};
