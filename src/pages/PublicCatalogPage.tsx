import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, MessageCircle, ShoppingBag, ShoppingCart, Plus, Minus, X,
  CheckCircle2, Smartphone, Truck, Wrench, Award, Sparkles, ArrowUpDown,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatMAD } from '../utils/currency';

interface CatalogItem {
  id: string;
  name: string;
  brand: string;
  model: string;
  selling_price: number;
  image_urls?: string[];
  category_ar: string;
  category_fr: string;
  in_stock: boolean;
}

interface ShopCartItem {
  item: CatalogItem;
  quantity: number;
}

export const PublicCatalogPage: React.FC = () => {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc'>('default');
  const [loading, setLoading] = useState(true);

  const [cart, setCart] = useState<ShopCartItem[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custCity, setCustCity] = useState('واد أمليل');
  const [custAddress, setCustAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [orderDone, setOrderDone] = useState<{ order_number: string; total_amount: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    supabase.rpc('get_public_catalog').then(({ data }) => {
      setItems((data as CatalogItem[]) || []);
      setLoading(false);
    });
  }, []);

  const categories = Array.from(new Set(items.map((i) => i.category_ar))).filter(Boolean);
  const brands = Array.from(new Set(items.map((i) => i.brand))).filter(Boolean).slice(0, 8);

  const filtered = items
    .filter((it) => {
      const matchCat = category === 'ALL' || it.category_ar === category;
      const matchBrand = brandFilter === 'ALL' || it.brand === brandFilter;
      const q = search.toLowerCase();
      const matchQ =
        !q ||
        it.name.toLowerCase().includes(q) ||
        it.brand.toLowerCase().includes(q) ||
        it.model.toLowerCase().includes(q);
      return matchCat && matchBrand && matchQ;
    })
    .sort((a, b) => {
      if (sortBy === 'price_asc') return a.selling_price - b.selling_price;
      if (sortBy === 'price_desc') return b.selling_price - a.selling_price;
      return 0;
    });

  const addToCart = (it: CatalogItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.item.id === it.id);
      if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c));
      return [...prev, { item: it, quantity: 1 }];
    });
  };

  const cartTotal = cart.reduce((s, c) => s + c.item.selling_price * c.quantity, 0);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSubmitting(true);
    const { data, error } = await supabase.rpc('submit_public_order', {
      p_customer_name: custName,
      p_customer_phone: custPhone,
      p_customer_city: custCity,
      p_customer_address: custAddress,
      p_items: cart.map((c) => ({ product_id: c.item.id, quantity: c.quantity })),
      p_notes: notes || null,
    });
    setSubmitting(false);

    if (error) {
      setErr(error.message);
    } else {
      setOrderDone(data as { order_number: string; total_amount: number });
      setCart([]);
      setCheckoutOpen(false);
    }
  };

  const orderOnWhatsApp = (it: CatalogItem) => {
    const msg = `السلام عليكم MyPhone واد أمليل، أود طلب المنتج:\n${it.name} (${it.brand} ${it.model})\nالسعر: ${formatMAD(it.selling_price, 'ar')}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-28" dir="rtl">
      {/* Luxury Hero Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-brand-900 text-white px-4 py-7 md:py-10 shadow-lg">
        <div className="max-w-6xl mx-auto space-y-5">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4 text-center sm:text-start">
              <img
                src="/logo.jpg"
                alt="MyPhone واد أمليل"
                className="w-16 h-16 md:w-20 md:h-20 rounded-2xl object-cover border-2 border-brand-400 shadow-xl"
              />
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-white/10 text-amber-300 px-2.5 py-0.5 rounded-full mb-1">
                  <Sparkles className="w-3 h-3" />
                  <span>المتجر الرسمي — واد أمليل</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">MY PHONE واد أمليل</h1>
                <p className="text-xs md:text-sm text-slate-300 mt-0.5">هواتف ذكية جديدة ومستعملة مضمونة • إكسسوارات أصلية • صيانة احترافية</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                to="/track"
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 backdrop-blur transition"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-300" />
                <span>تتبع الصيانة</span>
              </Link>
              <Link
                to="/loyalty"
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 backdrop-blur transition"
              >
                <Award className="w-3.5 h-3.5 text-emerald-300" />
                <span>بطاقة الولاء</span>
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10 text-xs text-slate-300">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5"><Truck className="w-4 h-4 text-emerald-400" /> توصيل سريع لواد أمليل وجميع المدن</span>
              <span className="flex items-center gap-1.5"><ShoppingBag className="w-4 h-4 text-brand-400" /> {filtered.length} منتج متوفر الآن</span>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 mt-6 space-y-5">
        {orderDone && (
          <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2 shadow-sm">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h2 className="font-bold text-lg">تم إرسال طلبك بنجاح!</h2>
            <p className="text-sm">
              رقم الطلب: <span className="font-mono font-bold">{orderDone.order_number}</span> — الإجمالي:{' '}
              <span className="font-bold">{formatMAD(orderDone.total_amount, 'ar')}</span>
            </p>
            <p className="text-xs text-slate-500">سيتواصل معك فريق المتجر لتأكيد الطلب والتوصيل.</p>
          </div>
        )}

        {/* Search + Sort Bar */}
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border dark:border-slate-800 shadow-sm space-y-3">
          <div className="flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute start-3.5 top-3 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث عن iPhone، Samsung، شاحن، غطاء..."
                className="w-full ps-10 pe-3 py-2.5 rounded-xl border dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:ring-2 focus:ring-brand-500 outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <ArrowUpDown className="w-4 h-4 text-slate-400 hidden sm:block" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'default' | 'price_asc' | 'price_desc')}
                className="px-3 py-2.5 rounded-xl border dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
              >
                <option value="default">الترتيب الافتراضي</option>
                <option value="price_asc">السعر: من الأقل للأعلى</option>
                <option value="price_desc">السعر: من الأعلى للأقل</option>
              </select>
            </div>
          </div>

          {/* Category Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setCategory('ALL')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                category === 'ALL'
                  ? 'bg-slate-900 dark:bg-brand-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              جميع الفئات
            </button>
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                  category === c
                    ? 'bg-slate-900 dark:bg-brand-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {/* Brand Quick Filters */}
          {brands.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t dark:border-slate-800">
              <span className="text-[11px] text-slate-400 ms-1">الماركة:</span>
              <button
                onClick={() => setBrandFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                  brandFilter === 'ALL' ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300' : 'text-slate-500'
                }`}
              >
                الكل
              </button>
              {brands.map((b) => (
                <button
                  key={b}
                  onClick={() => setBrandFilter(b)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                    brandFilter === b ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300' : 'text-slate-500'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="text-center py-16 text-sm text-slate-500">جاري تحميل المنتجات...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-2xl border dark:border-slate-800 text-sm text-slate-500">
            لا توجد منتجات مطابقة لبحثك حالياً.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((it) => {
              const isUsed = /مستعمل|occasion|used/i.test(`${it.name} ${it.category_ar}`);
              return (
                <div
                  key={it.id}
                  className="group rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-xl transition-all duration-200"
                >
                  <div className="relative h-52 bg-gradient-to-b from-slate-100 to-white dark:from-slate-800 dark:to-slate-900 flex items-center justify-center overflow-hidden p-3">
                    {it.image_urls && it.image_urls[0] ? (
                      <img
                        src={it.image_urls[0]}
                        alt={it.name}
                        className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Smartphone className="w-14 h-14 text-slate-400" />
                    )}
                    <span
                      className={`absolute top-3 start-3 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm ${
                        isUsed
                          ? 'bg-amber-500 text-white'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {isUsed ? 'مستعمل مضمون' : 'جديد / متوفر'}
                    </span>
                    <span className="absolute top-3 end-3 px-2 py-0.5 rounded-lg bg-black/60 text-white text-[10px] font-medium backdrop-blur">
                      {it.category_ar}
                    </span>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold text-brand-600 uppercase tracking-wide">{it.brand}</div>
                      <h3 className="font-bold text-base leading-snug mt-0.5">{it.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{it.model}</p>
                    </div>

                    <div className="space-y-2.5 pt-3 border-t dark:border-slate-800">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl font-black text-slate-900 dark:text-white">{formatMAD(it.selling_price, 'ar')}</span>
                        <span className="text-[11px] text-emerald-600 font-semibold">جاهز للتوصيل</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => addToCart(it)}
                          className="py-2.5 rounded-xl bg-slate-900 dark:bg-brand-600 hover:bg-slate-800 dark:hover:bg-brand-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" /> أضف للسلة
                        </button>
                        <button
                          onClick={() => orderOnWhatsApp(it)}
                          className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> واتساب
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Cart Bar */}
      {cartCount > 0 && (
        <div className="fixed bottom-4 inset-x-4 max-w-xl mx-auto z-40">
          <button
            onClick={() => setCheckoutOpen(true)}
            className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:opacity-95 text-white shadow-2xl flex items-center justify-between font-bold text-sm"
          >
            <span className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5" />
              <span>سلة الطلب ({cartCount})</span>
            </span>
            <span>{formatMAD(cartTotal, 'ar')} — إتمام الطلب</span>
          </button>
        </div>
      )}

      {/* Checkout Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto backdrop-blur-sm">
          <form onSubmit={handleSubmitOrder} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">تأكيد الطلب والتوصيل</h3>
              <button type="button" onClick={() => setCheckoutOpen(false)}><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-2 max-h-40 overflow-y-auto">
              {cart.map((c) => (
                <div key={c.item.id} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl">
                  <span className="font-medium truncate flex-1">{c.item.name}</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => setCart((p) => p.map((x) => x.item.id === c.item.id ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x))} className="p-1 border rounded"><Minus className="w-3 h-3" /></button>
                    <span className="font-bold w-5 text-center">{c.quantity}</span>
                    <button type="button" onClick={() => setCart((p) => p.map((x) => x.item.id === c.item.id ? { ...x, quantity: x.quantity + 1 } : x))} className="p-1 border rounded"><Plus className="w-3 h-3" /></button>
                  </div>
                </div>
              ))}
            </div>

            {err && <div className="p-2 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}

            <input required placeholder="الاسم الكامل *" value={custName} onChange={(e) => setCustName(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input required type="tel" placeholder="رقم الهاتف (واتساب) *" value={custPhone} onChange={(e) => setCustPhone(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input required placeholder="المدينة *" value={custCity} onChange={(e) => setCustCity(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input placeholder="العنوان (اختياري)" value={custAddress} onChange={(e) => setCustAddress(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input placeholder="ملاحظة (اختياري)" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />

            <div className="flex justify-between font-bold text-base pt-2 border-t dark:border-slate-800">
              <span>المجموع:</span>
              <span className="text-brand-600">{formatMAD(cartTotal, 'ar')}</span>
            </div>

            <button type="submit" disabled={submitting} className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm">
              {submitting ? '...' : 'إرسال الطلب الآن'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
