import React, { useEffect, useState, useCallback } from 'react';
import { Smartphone, Plus, QrCode, Search, ExternalLink, Sparkles, Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { formatMAD } from '../utils/currency';
import { isValidIMEI } from '../utils/barcode';
import { BarcodeScannerModal } from '../components/scanner/BarcodeScannerModal';

interface UsedBuyback {
  id: string;
  buyback_number: string;
  seller_name: string;
  seller_phone: string;
  seller_cin: string;
  device_brand: string;
  device_model: string;
  imei_1: string;
  color?: string;
  storage_capacity?: string;
  battery_health?: number;
  purchase_price: number;
  created_at: string;
}

interface MarketPriceResult {
  device: string;
  new_price_mad?: number | null;
  used_min_mad: number;
  used_max_mad: number;
  recommended_buy_min_mad: number;
  recommended_buy_max_mad: number;
  summary_ar: string;
  sources?: Array<{ title: string; url: string }>;
  avito_search_url?: string;
  jumia_search_url?: string;
}

export const UsedBuybacksPage: React.FC = () => {
  const { stores, profile } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [buybacks, setBuybacks] = useState<UsedBuyback[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Market price check state
  const [checkForm, setCheckForm] = useState({
    brand: '',
    model: '',
    storage_capacity: '128GB',
    battery_health: 88,
    condition: 'جيد',
  });
  const [checkingPrice, setCheckingPrice] = useState(false);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [priceResult, setPriceResult] = useState<MarketPriceResult | null>(null);

  const [form, setForm] = useState({
    store_id: '',
    seller_name: '',
    seller_phone: '',
    seller_cin: '',
    device_brand: '',
    device_model: '',
    imei_1: '',
    color: '',
    storage_capacity: '128GB',
    battery_health: 88,
    purchase_price: 0,
    notes: '',
  });

  const loadData = useCallback(async () => {
    let q = supabase.from('used_phone_purchases').select('*').order('created_at', { ascending: false });
    if (activeStoreId !== 'ALL') q = q.eq('store_id', activeStoreId);
    const { data } = await q;
    setBuybacks((data as UsedBuyback[]) || []);
  }, [activeStoreId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setForm((f) => ({ ...f, store_id: activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id || '' }));
  }, [activeStoreId, stores]);

  const runMarketPriceCheck = async (params: {
    brand: string;
    model: string;
    storage_capacity: string;
    battery_health: number;
    condition: string;
  }) => {
    if (!params.brand.trim() || !params.model.trim()) {
      setPriceError('يرجى إدخال الماركة والموديل أولاً.');
      return;
    }
    setCheckingPrice(true);
    setPriceError(null);
    try {
      const { data, error } = await supabase.functions.invoke('generate-product-ai', {
        body: {
          action: 'market_price_check',
          brand: params.brand.trim(),
          model: params.model.trim(),
          storage_capacity: params.storage_capacity.trim(),
          battery_health: params.battery_health,
          condition: params.condition,
        },
      });
      if (error || data?.error) {
        setPriceError(data?.error || error?.message || 'تعذر فحص السعر حالياً.');
      } else {
        setPriceResult(data as MarketPriceResult);
      }
    } catch (e) {
      setPriceError((e as Error).message);
    } finally {
      setCheckingPrice(false);
    }
  };

  const handleCheckSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runMarketPriceCheck(checkForm);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!isValidIMEI(form.imei_1)) {
      setErr(lang === 'ar' ? 'الرقم التسلسلي IMEI يجب أن يكون 15 رقماً صحيحاً.' : 'IMEI must be a valid 15-digit Luhn-verified number.');
      return;
    }

    const buybackNumber = `OCC-${Date.now().toString(36).toUpperCase()}`;
    const { error } = await supabase.from('used_phone_purchases').insert({
      ...form,
      buyback_number: buybackNumber,
      recorded_by: profile?.id,
    });

    if (error) {
      setErr(error.message);
      return;
    }

    setModalOpen(false);
    loadData();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Smartphone className="w-6 h-6 text-brand-600" />
          <span>{t('usedBuybacks')}</span>
        </h1>
        <button onClick={() => setModalOpen(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">
          <Plus className="w-4 h-4" />
          <span>{lang === 'ar' ? 'تسجيل شراء مستعمل (بطاقة وطنية)' : 'Register Used Buyback'}</span>
        </button>
      </div>

      {/* Live Internet Market Price Comparison Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              <span>فحص ومقارنة سعر الجهاز في السوق المغربي (بحث مباشر بالإنترنت)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              تحقق من سعر الجديد والمستعمل في السوق قبل شراء أي هاتف قديم من الزبون.
            </p>
          </div>
        </div>

        <form onSubmit={handleCheckSubmit} className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
          <input
            required
            placeholder="الماركة (مثال: Apple)"
            value={checkForm.brand}
            onChange={(e) => setCheckForm({ ...checkForm, brand: e.target.value })}
            className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            required
            placeholder="الموديل (مثال: iPhone 13)"
            value={checkForm.model}
            onChange={(e) => setCheckForm({ ...checkForm, model: e.target.value })}
            className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <select
            value={checkForm.storage_capacity}
            onChange={(e) => setCheckForm({ ...checkForm, storage_capacity: e.target.value })}
            className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="64GB">64GB</option>
            <option value="128GB">128GB</option>
            <option value="256GB">256GB</option>
            <option value="512GB">512GB</option>
            <option value="1TB">1TB</option>
          </select>
          <input
            type="number"
            min={0}
            max={100}
            placeholder="البطارية %"
            value={checkForm.battery_health}
            onChange={(e) => setCheckForm({ ...checkForm, battery_health: Number(e.target.value) })}
            className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <select
            value={checkForm.condition}
            onChange={(e) => setCheckForm({ ...checkForm, condition: e.target.value })}
            className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="ممتاز (كالجديد)">حالة ممتازة</option>
            <option value="جيد">حالة جيدة</option>
            <option value="متوسط (خدوش)">حالة متوسطة</option>
          </select>
          <button
            type="submit"
            disabled={checkingPrice}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-brand-600 text-white text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Search className="w-4 h-4" />
            <span>{checkingPrice ? 'جاري البحث...' : 'فحص السعر'}</span>
          </button>
        </form>

        {priceError && (
          <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs">{priceError}</div>
        )}

        {priceResult && (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border dark:border-slate-700 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border dark:border-slate-800">
                <div className="text-xs text-slate-500">سعر الجديد في المغرب (تقريبي)</div>
                <div className="text-lg font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                  {priceResult.new_price_mad ? formatMAD(priceResult.new_price_mad, lang) : 'غير متوفر جديداً'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border dark:border-slate-800">
                <div className="text-xs text-slate-500">سعر البيع مستعملاً في السوق</div>
                <div className="text-lg font-bold text-brand-600 mt-0.5">
                  {formatMAD(priceResult.used_min_mad, lang)} - {formatMAD(priceResult.used_max_mad, lang)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                <div className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">السعر المقترح للشراء (لمول المحل)</div>
                <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {formatMAD(priceResult.recommended_buy_min_mad, lang)} - {formatMAD(priceResult.recommended_buy_max_mad, lang)}
                </div>
              </div>
            </div>

            {priceResult.summary_ar && (
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{priceResult.summary_ar}</p>
            )}

            <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
              <div className="flex items-center flex-wrap gap-2">
                {priceResult.avito_search_url && (
                  <a href={priceResult.avito_search_url} target="_blank" rel="noreferrer" className="text-xs px-2.5 py-1 rounded-lg border bg-white dark:bg-slate-900 flex items-center gap-1 hover:text-brand-600">
                    <span>عروض Avito.ma</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {priceResult.jumia_search_url && (
                  <a href={priceResult.jumia_search_url} target="_blank" rel="noreferrer" className="text-xs px-2.5 py-1 rounded-lg border bg-white dark:bg-slate-900 flex items-center gap-1 hover:text-brand-600">
                    <span>عروض Jumia.ma</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {(priceResult.sources || []).map((src, i) => (
                  <a key={i} href={src.url} target="_blank" rel="noreferrer" className="text-xs px-2.5 py-1 rounded-lg border bg-white dark:bg-slate-900 flex items-center gap-1 hover:text-brand-600 max-w-[200px] truncate">
                    <span className="truncate">{src.title || 'مصدر السعر'}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setForm((f) => ({
                    ...f,
                    device_brand: checkForm.brand,
                    device_model: checkForm.model,
                    storage_capacity: checkForm.storage_capacity,
                    battery_health: checkForm.battery_health,
                    purchase_price: Math.round((priceResult.recommended_buy_min_mad + priceResult.recommended_buy_max_mad) / 2),
                  }));
                  setModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>اعتماد السعر وتسجيل الشراء</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">{lang === 'ar' ? 'المرجع' : 'Ref #'}</th>
              <th className="p-3 text-start">{lang === 'ar' ? 'البائع والبطاقة الوطنية' : 'Seller & CIN'}</th>
              <th className="p-3 text-start">{lang === 'ar' ? 'الجهاز و IMEI' : 'Device & IMEI'}</th>
              <th className="p-3 text-start">{lang === 'ar' ? 'البطارية' : 'Battery'}</th>
              <th className="p-3 text-end">{lang === 'ar' ? 'ثمن الشراء' : 'Buy Price'}</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {buybacks.map((b) => (
              <tr key={b.id}>
                <td className="p-3 font-mono font-semibold">{b.buyback_number}</td>
                <td className="p-3">
                  <div className="font-medium">{b.seller_name}</div>
                  <div className="text-xs font-mono text-slate-500">CIN: {b.seller_cin} • {b.seller_phone}</div>
                </td>
                <td className="p-3">
                  <div className="font-medium">{b.device_brand} {b.device_model}</div>
                  <div className="text-xs font-mono text-slate-500">{b.imei_1}</div>
                </td>
                <td className="p-3 text-xs">{b.battery_health != null ? `${b.battery_health}%` : '-'}</td>
                <td className="p-3 text-end font-semibold text-brand-600">{formatMAD(b.purchase_price, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <form onSubmit={handleSubmit} className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">{lang === 'ar' ? 'شراء هاتف مستعمل (مع البطاقة الوطنية)' : 'Used Phone Buyback'}</h3>
            {err && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select required value={form.store_id} onChange={(e) => setForm({ ...form, store_id: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input required placeholder={lang === 'ar' ? 'الاسم الكامل للبائع *' : 'Seller Full Name *'} value={form.seller_name} onChange={(e) => setForm({ ...form, seller_name: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input required placeholder={lang === 'ar' ? 'رقم البطاقة الوطنية CIN *' : 'Seller CIN *'} value={form.seller_cin} onChange={(e) => setForm({ ...form, seller_cin: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" />
              <input required placeholder={lang === 'ar' ? 'هاتف البائع *' : 'Seller Phone *'} value={form.seller_phone} onChange={(e) => setForm({ ...form, seller_phone: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input required placeholder={lang === 'ar' ? 'الماركة *' : 'Brand *'} value={form.device_brand} onChange={(e) => setForm({ ...form, device_brand: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <input required placeholder={lang === 'ar' ? 'الموديل *' : 'Model *'} value={form.device_model} onChange={(e) => setForm({ ...form, device_model: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <div className="flex gap-1">
                <input required placeholder={lang === 'ar' ? 'الرقم التسلسلي IMEI 1 *' : 'IMEI 1 *'} value={form.imei_1} onChange={(e) => setForm({ ...form, imei_1: e.target.value })} className="flex-1 px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono" />
                <button type="button" onClick={() => setScannerOpen(true)} className="px-2.5 rounded-xl bg-emerald-600 text-white"><QrCode className="w-4 h-4" /></button>
              </div>
              <input type="number" min={0} max={100} placeholder={lang === 'ar' ? 'نسبة البطارية %' : 'Battery %'} value={form.battery_health} onChange={(e) => setForm({ ...form, battery_health: Number(e.target.value) })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
              <div className="flex gap-1">
                <input type="number" step="0.01" required placeholder={lang === 'ar' ? 'ثمن الشراء (د.م.) *' : 'Purchase Price (MAD) *'} value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: Number(e.target.value) })} className="flex-1 px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                <button
                  type="button"
                  title="فحص سعر السوق"
                  onClick={() => {
                    setCheckForm({
                      brand: form.device_brand,
                      model: form.device_model,
                      storage_capacity: form.storage_capacity || '128GB',
                      battery_health: form.battery_health || 85,
                      condition: 'جيد',
                    });
                    runMarketPriceCheck({
                      brand: form.device_brand,
                      model: form.device_model,
                      storage_capacity: form.storage_capacity || '128GB',
                      battery_health: form.battery_health || 85,
                      condition: 'جيد',
                    });
                    setModalOpen(false);
                  }}
                  className="px-2.5 rounded-xl bg-amber-500 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
              </div>
              <input placeholder={lang === 'ar' ? 'السعة (مثال: 128GB)' : 'Storage'} value={form.storage_capacity} onChange={(e) => setForm({ ...form, storage_capacity: e.target.value })} className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}

      <BarcodeScannerModal isOpen={scannerOpen} onClose={() => setScannerOpen(false)} onScan={(code) => setForm((f) => ({ ...f, imei_1: code.replace(/\D/g, '').slice(0, 15) }))} title="Scan IMEI" />
    </div>
  );
};
