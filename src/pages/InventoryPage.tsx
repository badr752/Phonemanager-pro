import React, { useEffect, useState, useCallback } from 'react';
import { QrCode, Plus, AlertTriangle, Smartphone, History, Wrench } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { IMEIRecord, InventoryRow, Product } from '../types/database';
import { formatMAD } from '../utils/currency';
import { isValidIMEI } from '../utils/barcode';
import { BarcodeScannerModal } from '../components/scanner/BarcodeScannerModal';

export const InventoryPage: React.FC = () => {
  const { can, stores } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [tab, setTab] = useState<'stock' | 'imei' | 'movements'>('stock');
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [imeiList, setImeiList] = useState<IMEIRecord[]>([]);
  const [movements, setMovements] = useState<Array<Record<string, unknown>>>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [imeiScanTarget, setImeiScanTarget] = useState<'imei_1' | 'imei_2' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Adjustment modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    store_id: '',
    product_id: '',
    quantity_change: 1,
    movement_type: 'stock_in',
    reason: '',
  });

  // IMEI Registration modal
  const [imeiOpen, setImeiOpen] = useState(false);
  const [imeiForm, setImeiForm] = useState({
    product_id: '',
    store_id: '',
    imei_1: '',
    imei_2: '',
    serial_number: '',
    color: '',
    storage_capacity: '128GB',
    purchase_cost: 0,
    selling_price: 0,
    condition_grade: 'new' as 'new' | 'used' | 'refurbished',
    battery_health: 100,
  });

  const loadData = useCallback(async () => {
    let invQ = supabase.from('inventory').select('*, product:products(*), store:stores(*)').order('updated_at', { ascending: false });
    let imeiQ = supabase.from('imei_records').select('*').order('created_at', { ascending: false }).limit(200);
    let movQ = supabase.from('inventory_movements').select('*, product:products(name, internal_code), store:stores(name)').order('created_at', { ascending: false }).limit(100);

    if (activeStoreId !== 'ALL') {
      invQ = invQ.eq('store_id', activeStoreId);
      imeiQ = imeiQ.eq('store_id', activeStoreId);
      movQ = movQ.eq('store_id', activeStoreId);
    }

    const [{ data: inv }, { data: im }, { data: mov }, { data: prods }] = await Promise.all([
      invQ,
      imeiQ,
      movQ,
      supabase.from('products').select('*').eq('is_active', true).order('name'),
    ]);

    setInventory((inv as InventoryRow[]) || []);
    setImeiList((im as IMEIRecord[]) || []);
    setMovements((mov as Array<Record<string, unknown>>) || []);
    setProducts((prods as Product[]) || []);
  }, [activeStoreId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const defaultStore = activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id || '';
    setAdjForm((f) => ({ ...f, store_id: defaultStore }));
    setImeiForm((f) => ({ ...f, store_id: defaultStore }));
  }, [activeStoreId, stores]);

  const totalValuation = inventory.reduce((sum, row) => {
    const cost = row.product?.purchase_price || 0;
    return sum + row.quantity * cost;
  }, 0);

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const delta = ['damaged', 'lost', 'stock_out'].includes(adjForm.movement_type)
      ? -Math.abs(adjForm.quantity_change)
      : adjForm.quantity_change;

    const { error } = await supabase.rpc('adjust_inventory_atomic', {
      p_store_id: adjForm.store_id,
      p_product_id: adjForm.product_id,
      p_quantity_change: delta,
      p_movement_type: adjForm.movement_type,
      p_reason: adjForm.reason || adjForm.movement_type,
    });
    if (error) setStatusMsg(error.message);
    else {
      setStatusMsg('Inventory updated and movement recorded.');
      setAdjOpen(false);
      loadData();
    }
  };

  const handleRegisterIMEI = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    if (!isValidIMEI(imeiForm.imei_1)) {
      setStatusMsg('Invalid IMEI 1: Must be a valid 15-digit Luhn-verified IMEI.');
      return;
    }
    if (imeiForm.imei_2 && !isValidIMEI(imeiForm.imei_2)) {
      setStatusMsg('Invalid IMEI 2: Must be a valid 15-digit Luhn-verified IMEI.');
      return;
    }

    // Duplicate IMEI check
    const { data: existing } = await supabase
      .from('imei_records')
      .select('id, imei_1')
      .or(`imei_1.eq.${imeiForm.imei_1},imei_2.eq.${imeiForm.imei_1}`)
      .maybeSingle();

    if (existing) {
      setStatusMsg(`Duplicate IMEI blocked: ${imeiForm.imei_1} is already registered.`);
      return;
    }

    const prod = products.find((p) => p.id === imeiForm.product_id);
    if (!prod) return;

    const { data: unit, error: unitErr } = await supabase
      .from('product_units')
      .insert({
        product_id: prod.id,
        store_id: imeiForm.store_id,
        color: imeiForm.color,
        storage_capacity: imeiForm.storage_capacity,
        purchase_cost: imeiForm.purchase_cost || prod.purchase_price,
        selling_price: imeiForm.selling_price || prod.selling_price,
        condition_grade: imeiForm.condition_grade,
        battery_health: imeiForm.battery_health,
      })
      .select()
      .single();

    if (unitErr || !unit) {
      setStatusMsg(unitErr?.message || 'Failed to create device unit.');
      return;
    }

    const { error: imeiErr } = await supabase.from('imei_records').insert({
      product_unit_id: unit.id,
      product_id: prod.id,
      store_id: imeiForm.store_id,
      imei_1: imeiForm.imei_1.trim(),
      imei_2: imeiForm.imei_2.trim() || null,
      serial_number: imeiForm.serial_number.trim() || null,
      brand: prod.brand,
      model: prod.model || prod.name,
      color: imeiForm.color,
      storage_capacity: imeiForm.storage_capacity,
      purchase_cost: imeiForm.purchase_cost || prod.purchase_price,
      selling_price: imeiForm.selling_price || prod.selling_price,
      condition_grade: imeiForm.condition_grade,
      battery_health: imeiForm.battery_health,
    });

    if (imeiErr) {
      setStatusMsg(imeiErr.message);
      return;
    }

    await supabase.rpc('adjust_inventory_atomic', {
      p_store_id: imeiForm.store_id,
      p_product_id: prod.id,
      p_quantity_change: 1,
      p_movement_type: 'stock_in',
      p_reason: `IMEI ${imeiForm.imei_1} registered`,
    });

    setStatusMsg(`IMEI ${imeiForm.imei_1} registered and added to stock.`);
    setImeiOpen(false);
    loadData();
  };

  const handleAuditScan = (code: string) => {
    const matchInv = inventory.find((r) => r.product?.barcode === code || r.product?.qr_code === code || r.product?.internal_code === code);
    const matchImei = imeiList.find((im) => im.imei_1 === code || im.imei_2 === code);
    if (matchImei) {
      setStatusMsg(`Audit Match (IMEI): ${matchImei.brand} ${matchImei.model} — Status: ${matchImei.status}`);
    } else if (matchInv) {
      setStatusMsg(`Audit Match: ${matchInv.product?.name} — System Qty: ${matchInv.quantity} (${matchInv.store?.name})`);
    } else {
      setStatusMsg(`Audit Scan "${code}": Not found in current store inventory.`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('inventory')}</h1>
          <p className="text-sm text-slate-500">
            {lang === "ar" ? "قيمة المخزون (التكلفة):" : "Valuation (Cost):"} <span className="font-semibold text-slate-900 dark:text-white">{formatMAD(totalValuation, lang)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setScannerOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium"
          >
            <QrCode className="w-4 h-4" />
            <span>{lang === "ar" ? "جرد بالكاميرا" : "Audit Scan"}</span>
          </button>
          {can('inventory.manage') && (
            <>
              <button
                onClick={() => setImeiOpen(true)}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium"
              >
                <Smartphone className="w-4 h-4" />
                <span>{lang === "ar" ? "تسجيل هاتف (IMEI)" : "Register IMEI"}</span>
              </button>
              <button
                onClick={() => setAdjOpen(true)}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium"
              >
                <Wrench className="w-4 h-4" />
                <span>{lang === "ar" ? "تعديل المخزون" : "Stock Adjustment"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-sm">
          {statusMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        {[
          { id: 'stock', label: lang === 'ar' ? 'مخزون المتجر' : 'Store Stock', icon: Plus },
          { id: 'imei', label: lang === 'ar' ? `سجل الهواتف (${imeiList.length})` : `IMEI Registry (${imeiList.length})`, icon: Smartphone },
          { id: 'movements', label: lang === 'ar' ? 'سجل الحركات' : 'Movement History', icon: History },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as typeof tab)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === item.id ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <item.icon className="w-4 h-4" />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {tab === 'stock' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3 text-start">Store</th>
                <th className="p-3 text-start">Product</th>
                <th className="p-3 text-end">Qty</th>
                <th className="p-3 text-end">Min Threshold</th>
                <th className="p-3 text-end">Valuation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {inventory.map((row) => {
                const isLow = row.quantity <= (row.product?.min_stock_threshold ?? 5);
                return (
                  <tr key={row.id}>
                    <td className="p-3 font-medium">{row.store?.name}</td>
                    <td className="p-3">
                      <div className="font-semibold">{row.product?.name}</div>
                      <div className="text-xs text-slate-500 font-mono">{row.product?.internal_code}</div>
                    </td>
                    <td className="p-3 text-end">
                      <span className={`inline-flex items-center gap-1 font-bold ${isLow ? 'text-red-600' : 'text-emerald-600'}`}>
                        {isLow && <AlertTriangle className="w-3.5 h-3.5" />}
                        {row.quantity}
                      </span>
                    </td>
                    <td className="p-3 text-end text-slate-500">{row.product?.min_stock_threshold}</td>
                    <td className="p-3 text-end font-medium">{formatMAD(row.quantity * (row.product?.purchase_price || 0), lang)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'imei' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3 text-start">IMEI 1 / IMEI 2</th>
                <th className="p-3 text-start">Device</th>
                <th className="p-3 text-start">Specs</th>
                <th className="p-3 text-end">Cost / Price</th>
                <th className="p-3 text-start">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {imeiList.map((im) => (
                <tr key={im.id}>
                  <td className="p-3 font-mono text-xs">
                    <div className="font-semibold">{im.imei_1}</div>
                    {im.imei_2 && <div className="text-slate-500">{im.imei_2}</div>}
                  </td>
                  <td className="p-3 font-medium">{im.brand} {im.model}</td>
                  <td className="p-3 text-xs text-slate-500">{im.color} • {im.storage_capacity} • {im.condition_grade || "new"}{im.battery_health != null ? ` (${im.battery_health}%)` : ""}</td>
                  <td className="p-3 text-end text-xs">
                    <div>{formatMAD(im.purchase_cost, lang)}</div>
                    <div className="font-semibold text-brand-600">{formatMAD(im.selling_price, lang)}</div>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 uppercase">
                      {im.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'movements' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3 text-start">Date</th>
                <th className="p-3 text-start">Store</th>
                <th className="p-3 text-start">Product</th>
                <th className="p-3 text-start">Type</th>
                <th className="p-3 text-end">Change</th>
                <th className="p-3 text-start">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {movements.map((m) => (
                <tr key={String(m.id)}>
                  <td className="p-3 text-xs text-slate-500">{new Date(String(m.created_at)).toLocaleString()}</td>
                  <td className="p-3 text-xs">{(m.store as { name?: string })?.name}</td>
                  <td className="p-3 font-medium">{(m.product as { name?: string })?.name}</td>
                  <td className="p-3 text-xs uppercase">{String(m.movement_type)}</td>
                  <td className={`p-3 text-end font-bold ${Number(m.quantity_change) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {Number(m.quantity_change) >= 0 ? `+${m.quantity_change}` : String(m.quantity_change)}
                  </td>
                  <td className="p-3 text-xs text-slate-500">{String(m.reason || '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleAdjustStock} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">{lang === "ar" ? "تعديل المخزون المصرّح" : "Stock Adjustment"}</h3>
            <select required value={adjForm.store_id} onChange={(e) => setAdjForm({ ...adjForm, store_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select required value={adjForm.product_id} onChange={(e) => setAdjForm({ ...adjForm, product_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="">{lang === "ar" ? "اختر المنتج..." : "Select Product..."}</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.internal_code})</option>)}
            </select>
            <select value={adjForm.movement_type} onChange={(e) => setAdjForm({ ...adjForm, movement_type: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="stock_in">Stock In (+)</option>
              <option value="adjustment">Correction (+/-)</option>
              <option value="damaged">Damaged (-)</option>
              <option value="lost">Lost (-)</option>
            </select>
            <input type="number" required value={adjForm.quantity_change} onChange={(e) => setAdjForm({ ...adjForm, quantity_change: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input required placeholder={lang === "ar" ? "سبب التعديل *" : "Audit Reason *"} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdjOpen(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}

      {/* IMEI Registration Modal */}
      {imeiOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <form onSubmit={handleRegisterIMEI} className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">{lang === "ar" ? "تسجيل هاتف برقم تسلسلي" : "Register Smartphone (IMEI)"}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select required value={imeiForm.store_id} onChange={(e) => setImeiForm({ ...imeiForm, store_id: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select required value={imeiForm.product_id} onChange={(e) => setImeiForm({ ...imeiForm, product_id: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="">{lang === "ar" ? "اختر موديل الهاتف..." : "Select Smartphone Model..."}</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <div className="flex gap-1"><input required placeholder={lang === "ar" ? "الرقم التسلسلي IMEI 1 (15 رقماً) *" : "IMEI 1 (15 digits) *"} value={imeiForm.imei_1} onChange={(e) => setImeiForm({ ...imeiForm, imei_1: e.target.value })} className="flex-1 px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" /><button type="button" onClick={() => setImeiScanTarget("imei_1")} className="px-2.5 rounded-xl bg-emerald-600 text-white" title="Scan IMEI 1"><QrCode className="w-4 h-4" /></button></div>
              <div className="flex gap-1"><input placeholder={lang === "ar" ? "الرقم التسلسلي IMEI 2 (اختياري)" : "IMEI 2 (Optional)"} value={imeiForm.imei_2} onChange={(e) => setImeiForm({ ...imeiForm, imei_2: e.target.value })} className="flex-1 px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" /><button type="button" onClick={() => setImeiScanTarget("imei_2")} className="px-2.5 rounded-xl bg-emerald-600 text-white" title="Scan IMEI 2"><QrCode className="w-4 h-4" /></button></div>
              <input placeholder={lang === "ar" ? "الرقم التسلسلي للجهاز" : "Serial Number"} value={imeiForm.serial_number} onChange={(e) => setImeiForm({ ...imeiForm, serial_number: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" />
              <input placeholder={lang === "ar" ? "اللون (مثال: أسود)" : "Color"} value={imeiForm.color} onChange={(e) => setImeiForm({ ...imeiForm, color: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input placeholder={lang === "ar" ? "السعة (مثال: 256GB)" : "Storage"} value={imeiForm.storage_capacity} onChange={(e) => setImeiForm({ ...imeiForm, storage_capacity: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input type="number" step="0.01" placeholder={lang === "ar" ? "سعر الشراء (د.م.)" : "Purchase Cost (MAD)"} value={imeiForm.purchase_cost} onChange={(e) => setImeiForm({ ...imeiForm, purchase_cost: Number(e.target.value) })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <select value={imeiForm.condition_grade} onChange={(e) => setImeiForm({ ...imeiForm, condition_grade: e.target.value as 'new' | 'used' | 'refurbished' })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                <option value="new">{lang === "ar" ? "جديد" : "New"}</option>
                <option value="used">{lang === "ar" ? "مستعمل" : "Used"}</option>
                <option value="refurbished">{lang === "ar" ? "مجدد" : "Refurbished"}</option>
              </select>
              <input type="number" min={0} max={100} placeholder={lang === "ar" ? "نسبة البطارية %" : "Battery Health %"} value={imeiForm.battery_health} onChange={(e) => setImeiForm({ ...imeiForm, battery_health: Number(e.target.value) })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setImeiOpen(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}

      <BarcodeScannerModal isOpen={scannerOpen} onClose={() => setScannerOpen(false)} onScan={handleAuditScan} title="Inventory Audit Scan" />
      <BarcodeScannerModal isOpen={Boolean(imeiScanTarget)} onClose={() => setImeiScanTarget(null)} onScan={(code) => { if (imeiScanTarget) setImeiForm((f) => ({ ...f, [imeiScanTarget]: code.replace(/\D/g, "").slice(0, 15) })); setImeiScanTarget(null); }} title="Scan Device IMEI" />
    </div>
  );
};
