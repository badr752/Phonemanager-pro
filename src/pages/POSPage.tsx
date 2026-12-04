import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QrCode, Search, Trash2, Printer, ShoppingBag, UserPlus, WifiOff, RotateCcw, MessageCircle, CheckCircle2, X, Tag } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { useOffline } from '../contexts/OfflineContext';
import { Customer, IMEIRecord, InventoryRow, Product } from '../types/database';
import { formatMAD, roundMoney } from '../utils/currency';
import { BarcodeScannerModal } from '../components/scanner/BarcodeScannerModal';

interface CartItem {
  product: Product;
  imei_record?: IMEIRecord;
  quantity: number;
  unit_price: number;
  discount_amount: number;
}

export const POSPage: React.FC = () => {
  const { stores } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();
  const { isOnline, queueOfflineSale } = useOffline();

  const effectiveStoreId = activeStoreId !== 'ALL' ? activeStoreId : stores[0]?.id || '';

  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [imeiUnits, setImeiUnits] = useState<IMEIRecord[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discount, setDiscount] = useState(0);
  const [redeemedPoints, setRedeemedPoints] = useState(0);
  const [tradeInEnabled, setTradeInEnabled] = useState(false);
  const [tradeInModel, setTradeInModel] = useState('');
  const [tradeInValue, setTradeInValue] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'bank_transfer' | 'mobile_pay' | 'credit'>('cash');
  const [paidAmount, setPaidAmount] = useState<number | ''>('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [quickScanMode, setQuickScanMode] = useState(false);
  const [scannedCheck, setScannedCheck] = useState<{
    product: Product;
    imei?: IMEIRecord;
    stockQty: number;
    unitPrice: number;
  } | null>(null);
  const [quickSelling, setQuickSelling] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lastInvoice, setLastInvoice] = useState<{ invoice_number: string; total: number; items: CartItem[]; paid: number; customerPhone?: string } | null>(null);
  const [imeiPickerProduct, setImeiPickerProduct] = useState<Product | null>(null);

  // Quick customer modal
  const [custModal, setCustModal] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');

  const loadPOSData = useCallback(async () => {
    if (!effectiveStoreId) return;
    const [{ data: inv }, { data: im }, { data: cust }] = await Promise.all([
      supabase.from('inventory').select('*, product:products(*)').eq('store_id', effectiveStoreId).gt('quantity', 0),
      supabase.from('imei_records').select('*').eq('store_id', effectiveStoreId).eq('status', 'in_stock'),
      supabase.from('customers').select('*').order('full_name'),
    ]);
    setInventory((inv as InventoryRow[]) || []);
    setImeiUnits((im as IMEIRecord[]) || []);
    setCustomers((cust as Customer[]) || []);
  }, [effectiveStoreId]);

  useEffect(() => {
    loadPOSData();
  }, [loadPOSData]);

  useEffect(() => {
    if (searchParams.get('quickscan') === '1') {
      setQuickScanMode(true);
      setScannerOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const subtotal = roundMoney(
    cart.reduce((s, item) => s + Math.max(0, item.quantity * item.unit_price - item.discount_amount), 0)
  );
  const effectiveDiscount = roundMoney(discount + (tradeInEnabled ? tradeInValue : 0));
  const total = roundMoney(Math.max(0, subtotal - effectiveDiscount));

  const addToCart = (product: Product, imei?: IMEIRecord) => {
    if (product.is_serialized && !imei) {
      setImeiPickerProduct(product);
      return;
    }
    if (imei && cart.some((c) => c.imei_record?.id === imei.id)) {
      setStatusMsg(`IMEI ${imei.imei_1} is already in the cart.`);
      return;
    }
    setCart((prev) => {
      if (!imei) {
        const idx = prev.findIndex((c) => c.product.id === product.id && !c.imei_record);
        if (idx >= 0) {
          return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c));
        }
      }
      return [
        ...prev,
        {
          product,
          imei_record: imei,
          quantity: 1,
          unit_price: imei ? imei.selling_price : product.selling_price,
          discount_amount: 0,
        },
      ];
    });
  };

  const handleScan = async (code: string) => {
    if (code.startsWith('PMP-LOYALTY:')) {
      const digits = code.replace('PMP-LOYALTY:', '').replace(/\D/g, '');
      const cust = customers.find((c) => c.phone.replace(/\D/g, '').endsWith(digits.slice(-9)));
      if (cust) {
        setSelectedCustomerId(cust.id);
        setStatusMsg(lang === 'ar' ? `تم تحديد الزبون: ${cust.full_name} (${cust.loyalty_points || 0} نقطة)` : `Customer selected: ${cust.full_name}`);
      } else {
        setStatusMsg(lang === 'ar' ? 'لم يتم العثور على الزبون.' : 'Customer not found.');
      }
      return;
    }

    const imeiMatch = imeiUnits.find((u) => u.imei_1 === code || u.imei_2 === code);
    if (imeiMatch) {
      const invRow = inventory.find((r) => r.product_id === imeiMatch.product_id);
      if (invRow?.product) {
        if (quickScanMode) {
          setScannedCheck({ product: invRow.product, imei: imeiMatch, stockQty: invRow.quantity, unitPrice: imeiMatch.selling_price });
        } else {
          addToCart(invRow.product, imeiMatch);
        }
        return;
      }
    }

    const invMatch = inventory.find(
      (r) => r.product?.barcode === code || r.product?.qr_code === code || r.product?.internal_code === code
    );
    if (invMatch?.product) {
      if (quickScanMode) {
        setScannedCheck({ product: invMatch.product, stockQty: invMatch.quantity, unitPrice: invMatch.product.selling_price });
      } else {
        addToCart(invMatch.product);
      }
      return;
    }

    if (quickScanMode) {
      const { data: prodMatch } = await supabase
        .from('products')
        .select('*')
        .or(`barcode.eq.${code},qr_code.eq.${code},internal_code.eq.${code}`)
        .limit(1)
        .maybeSingle();
      if (prodMatch) {
        const p = prodMatch as Product;
        setScannedCheck({ product: p, stockQty: 0, unitPrice: p.selling_price });
        return;
      }
    }

    setStatusMsg(lang === 'ar' ? `الرمز "${code}" غير موجود في مخزون هذا المحل.` : `Scanned code "${code}" not found in this store's available stock.`);
  };

  const handleConfirmQuickSale = async () => {
    if (!scannedCheck || !effectiveStoreId || scannedCheck.stockQty <= 0) return;
    setQuickSelling(true);
    setStatusMsg(null);
    const clientTxId = crypto.randomUUID();
    const { data, error } = await supabase.rpc('register_sale_atomic', {
      p_store_id: effectiveStoreId,
      p_customer_id: selectedCustomerId || null,
      p_discount_amount: 0,
      p_tax_amount: 0,
      p_paid_amount: scannedCheck.unitPrice,
      p_payment_method: 'cash',
      p_items: [{
        product_id: scannedCheck.product.id,
        imei_record_id: scannedCheck.imei?.id || null,
        quantity: 1,
        unit_price: scannedCheck.unitPrice,
        discount_amount: 0,
      }],
      p_client_tx_id: clientTxId,
      p_is_offline_sync: false,
    });
    setQuickSelling(false);
    if (error) {
      setStatusMsg(error.message);
      return;
    }
    const invNum = (data as { invoice_number: string }).invoice_number;
    setLastInvoice({
      invoice_number: invNum,
      total: scannedCheck.unitPrice,
      items: [{ product: scannedCheck.product, imei_record: scannedCheck.imei, quantity: 1, unit_price: scannedCheck.unitPrice, discount_amount: 0 }],
      paid: scannedCheck.unitPrice,
    });
    setStatusMsg(lang === 'ar' ? `تم تأكيد البيع بنجاح! رقم الفاتورة: ${invNum}` : `Sale completed: ${invNum}`);
    setScannedCheck(null);
    loadPOSData();
  };

  const handleCompleteSale = async () => {
    if (!cart.length || !effectiveStoreId) return;
    setStatusMsg(null);
    const actualPaid = paidAmount === '' ? total : Number(paidAmount);
    const clientTxId = crypto.randomUUID();

    if (!isOnline) {
      await queueOfflineSale({
        client_tx_id: clientTxId,
        store_id: effectiveStoreId,
        customer_id: selectedCustomerId || null,
        discount_amount: effectiveDiscount,
        tax_amount: 0,
        paid_amount: actualPaid,
        payment_method: paymentMethod,
        items: cart.map((c) => ({
          product_id: c.product.id,
          product_name: c.product.name,
          imei_record_id: c.imei_record?.id || null,
          imei_1: c.imei_record?.imei_1,
          quantity: c.quantity,
          unit_price: c.unit_price,
          discount_amount: c.discount_amount,
        })),
      });
      setStatusMsg('Offline mode: Sale queued locally and will synchronize automatically when online.');
      setCart([]);
      setDiscount(0);
      setPaidAmount('');
      return;
    }

    const { data, error } = await supabase.rpc('register_sale_atomic', {
      p_store_id: effectiveStoreId,
      p_customer_id: selectedCustomerId || null,
      p_discount_amount: effectiveDiscount,
      p_tax_amount: 0,
      p_paid_amount: actualPaid,
      p_payment_method: paymentMethod,
      p_items: cart.map((c) => ({
        product_id: c.product.id,
        imei_record_id: c.imei_record?.id || null,
        quantity: c.quantity,
        unit_price: c.unit_price,
        discount_amount: c.discount_amount,
      })),
      p_client_tx_id: clientTxId,
      p_is_offline_sync: false,
    });

    if (error) {
      setStatusMsg(error.message);
      return;
    }

    const cust = customers.find((c) => c.id === selectedCustomerId);
    if (selectedCustomerId) {
      const earned = Math.floor(total / 100);
      await supabase.rpc('update_customer_loyalty_points', {
        p_customer_id: selectedCustomerId,
        p_earned: earned,
        p_redeemed: redeemedPoints,
        p_sale_id: (data as { sale_id: string }).sale_id,
      });
    }
    setRedeemedPoints(0);
    setLastInvoice({
      invoice_number: (data as { invoice_number: string }).invoice_number,
      total,
      items: [...cart],
      paid: actualPaid,
      customerPhone: cust?.phone,
    });
    setCart([]);
    setDiscount(0);
    setTradeInEnabled(false);
    setTradeInModel('');
    setTradeInValue(0);
    setPaidAmount('');
    setStatusMsg(`Sale completed: ${(data as { invoice_number: string }).invoice_number}`);
    loadPOSData();
  };

  const handleQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data, error } = await supabase
      .from('customers')
      .insert({ store_id: effectiveStoreId, full_name: custName, phone: custPhone })
      .select()
      .single();
    if (!error && data) {
      setCustomers((prev) => [...prev, data as Customer]);
      setSelectedCustomerId((data as Customer).id);
      setCustModal(false);
      setCustName('');
      setCustPhone('');
    }
  };

  const filteredInventory = inventory.filter((r) => {
    const q = search.toLowerCase();
    const p = r.product;
    if (!p) return false;
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.internal_code.toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Product Catalog & Scanner */}
      <div className="lg:col-span-7 space-y-4 no-print">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute start-3 top-3 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full ps-9 pe-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </div>
          <button
            onClick={() => { setQuickScanMode(true); setScannerOpen(true); }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold shrink-0"
          >
            <Tag className="w-4 h-4" />
            <span>{lang === 'ar' ? 'فحص الثمن / بيع' : 'Price Check'}</span>
          </button>
          <button
            onClick={() => { setQuickScanMode(false); setScannerOpen(true); }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-medium shrink-0"
          >
            <QrCode className="w-4 h-4" />
            <span>{t('scanCode')}</span>
          </button>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-sm">
            {statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[68vh] overflow-y-auto pe-1">
          {filteredInventory.map((row) => {
            const p = row.product!;
            return (
              <button
                key={row.id}
                onClick={() => addToCart(p)}
                className="text-start p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-brand-500 transition-colors flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-500">{p.internal_code}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium">
                      {lang === "ar" ? "الكمية" : "Qty"}: {row.quantity}
                    </span>
                  </div>
                  <div className="font-semibold text-sm mt-1">{p.name}</div>
                  <div className="text-xs text-slate-500">{p.brand} {p.model}</div>
                </div>
                <div className="font-bold text-brand-600 dark:text-brand-400">
                  {formatMAD(p.selling_price, lang)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Cart & Checkout */}
      <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between space-y-4 no-print">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-brand-600" />
              <span>{t('cart')}</span>
            </h2>
            {cart.length > 0 && (
              <button onClick={() => setCart([])} className="text-xs text-red-600 flex items-center gap-1">
                <RotateCcw className="w-3.5 h-3.5" /> {lang === "ar" ? "إفراغ" : "Clear"}
              </button>
            )}
          </div>

          {/* Customer Selector */}
          <div className="flex gap-2">
            <select
              value={selectedCustomerId}
              onChange={(e) => { setSelectedCustomerId(e.target.value); setRedeemedPoints(0); }}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">{t("walkInCustomer")}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.phone})
                </option>
              ))}
            </select>
            <button
              onClick={() => setCustModal(true)}
              className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="New Customer"
            >
              <UserPlus className="w-4 h-4" />
            </button>
          </div>

          {selectedCustomerId && (() => {
            const c = customers.find((x) => x.id === selectedCustomerId);
            const pts = c?.loyalty_points || 0;
            return (
              <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between text-xs">
                <span>{lang === 'ar' ? `نقاط الولاء المتاحة: ${pts} ⭐` : `Loyalty Points: ${pts} ⭐`}</span>
                {pts > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const usePts = pts;
                      setRedeemedPoints(usePts);
                      setDiscount((d) => d + usePts * 5);
                    }}
                    className="px-2 py-1 rounded-lg bg-amber-600 text-white font-semibold"
                  >
                    {lang === 'ar' ? `استبدال (-${pts * 5} د.م.)` : `Redeem (-${pts * 5} MAD)`}
                  </button>
                )}
              </div>
            );
          })()}

          {/* Cart Items */}
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {cart.map((item, idx) => (
              <div key={idx} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{item.product.name}</div>
                  {item.imei_record && (
                    <div className="text-[11px] font-mono text-slate-500">IMEI: {item.imei_record.imei_1}</div>
                  )}
                  <div className="text-xs text-brand-600">{formatMAD(item.unit_price, lang)}</div>
                </div>
                {!item.imei_record && (
                  <input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) =>
                      setCart((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, quantity: Math.max(1, Number(e.target.value)) } : c))
                      )
                    }
                    className="w-16 px-2 py-1 rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-900 text-center"
                  />
                )}
                <button
                  onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Totals & Payment */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
          <div className="flex justify-between text-sm">
            <span>{t('subtotal')}</span>
            <span>{formatMAD(subtotal, lang)}</span>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-indigo-600 cursor-pointer">
              <input type="checkbox" checked={tradeInEnabled} onChange={(e) => setTradeInEnabled(e.target.checked)} />
              <span>{lang === 'ar' ? 'استبدال بهاتف قديم (Trade-In)' : 'Trade-In Old Phone'}</span>
            </label>
            {tradeInEnabled && (
              <div className="grid grid-cols-2 gap-2">
                <input placeholder={lang === 'ar' ? 'موديل الهاتف القديم' : 'Old Phone Model'} value={tradeInModel} onChange={(e) => setTradeInModel(e.target.value)} className="px-2.5 py-1.5 rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" />
                <input type="number" min={0} placeholder={lang === 'ar' ? 'قيمته (د.م.)' : 'Value'} value={tradeInValue} onChange={(e) => setTradeInValue(Number(e.target.value))} className="px-2.5 py-1.5 rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" />
              </div>
            )}
          </div>
          <div className="flex items-center justify-between text-sm gap-4">
            <span>{t('discount')} ({lang === 'ar' ? 'د.م.' : 'MAD'})</span>
            <input
              type="number"
              min={0}
              value={discount}
              onChange={(e) => setDiscount(Number(e.target.value))}
              className="w-28 px-2.5 py-1 rounded-lg border dark:border-slate-700 bg-white dark:bg-slate-800 text-end"
            />
          </div>
          <div className="flex justify-between text-lg font-bold">
            <span>{t('total')}</span>
            <span className="text-brand-600">{formatMAD(total, lang)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
              className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="cash">{t('cash')}</option>
              <option value="card">{t('card')}</option>
              <option value="bank_transfer">{t('bankTransfer')}</option>
              <option value="mobile_pay">{t('mobilePay')}</option>
              <option value="credit">{t('credit')}</option>
            </select>
            <input
              type="number"
              step="0.01"
              placeholder={`${t("paidAmount")} (${total})`}
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value === '' ? '' : Number(e.target.value))}
              className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <button
            onClick={handleCompleteSale}
            disabled={!cart.length}
            className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {!isOnline && <WifiOff className="w-4 h-4" />}
            <span>{isOnline ? t('completeSale') : t('queueOfflineSale')}</span>
          </button>

          {lastInvoice && (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => window.print()}
                className="py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>{t('printInvoice')}</span>
              </button>
              <button
                onClick={() => {
                  const lines = lastInvoice.items.map((it) => `• ${it.product.name}${it.imei_record ? ` (IMEI: ${it.imei_record.imei_1})` : ''} x${it.quantity}: ${formatMAD(it.unit_price * it.quantity, lang)}`).join('\n');
                  const msg = `*MyPhone واد أمليل*\nفاتورة: ${lastInvoice.invoice_number}\n${lines}\nالإجمالي: ${formatMAD(lastInvoice.total, lang)}\nالمدفوع: ${formatMAD(lastInvoice.paid, lang)}\nتحقق من نقاط ولائك: ${window.location.origin}/loyalty`;
                  const phone = (lastInvoice.customerPhone || '').replace(/\D/g, '');
                  const url = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                  window.open(url, '_blank');
                }}
                className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{lang === "ar" ? "واتساب" : "WhatsApp"}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Printable Invoice */}
      {lastInvoice && (
        <div className="hidden print-only p-8 bg-white text-black">
          <div className="flex items-center gap-3 mb-2">
            <img src="/logo.jpg" alt="Logo" className="w-14 h-14 rounded-full object-cover" />
            <div>
              <h1 className="text-lg font-bold">MyPhone واد أمليل</h1>
              <p className="text-[11px] text-slate-600">Réparation • Vendre • Acheter</p>
            </div>
          </div>
          <p className="text-sm font-mono">{lastInvoice.invoice_number}</p>
          <p className="text-xs mb-4">{new Date().toLocaleString()}</p>
          <table className="w-full text-sm border-collapse border border-slate-300 mb-4">
            <thead>
              <tr className="bg-slate-100">
                <th className="border p-2 text-start">Item</th>
                <th className="border p-2 text-end">Qty</th>
                <th className="border p-2 text-end">Price</th>
              </tr>
            </thead>
            <tbody>
              {lastInvoice.items.map((it, i) => (
                <tr key={i}>
                  <td className="border p-2">
                    {it.product.name} {it.imei_record ? `(IMEI: ${it.imei_record.imei_1})` : ''}
                  </td>
                  <td className="border p-2 text-end">{it.quantity}</td>
                  <td className="border p-2 text-end">{formatMAD(it.unit_price * it.quantity, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-end font-bold">Total: {formatMAD(lastInvoice.total, lang)}</div>
          <div className="text-end text-sm">Paid: {formatMAD(lastInvoice.paid, lang)}</div>
        </div>
      )}

      {/* IMEI Picker Modal */}
      {imeiPickerProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold">Select IMEI for {imeiPickerProduct.name}</h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {imeiUnits
                .filter((u) => u.product_id === imeiPickerProduct.id)
                .map((u) => (
                  <button
                    key={u.id}
                    onClick={() => {
                      addToCart(imeiPickerProduct, u);
                      setImeiPickerProduct(null);
                    }}
                    className="w-full text-start p-3 rounded-xl border dark:border-slate-700 hover:border-brand-500 text-sm"
                  >
                    <div className="font-mono font-semibold">{u.imei_1}</div>
                    <div className="text-xs text-slate-500">
                      {u.color} • {u.storage_capacity} • {u.condition_grade || 'new'}{u.battery_health != null ? ` (${u.battery_health}%)` : ''} • {formatMAD(u.selling_price, lang)}
                    </div>
                  </button>
                ))}
            </div>
            <button onClick={() => setImeiPickerProduct(null)} className="w-full py-2 rounded-xl border text-sm">
              {t('cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Quick Customer Modal */}
      {custModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleQuickCustomer} className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold">{lang === "ar" ? "تسجيل زبون جديد" : "Register Customer"}</h3>
            <input required placeholder={lang === "ar" ? "الاسم الكامل *" : "Full Name *"} value={custName} onChange={(e) => setCustName(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input required placeholder={lang === "ar" ? "رقم الهاتف *" : "Phone Number *"} value={custPhone} onChange={(e) => setCustPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCustModal(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Price Check & Sale Confirmation Modal */}
      {scannedCheck && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm no-print">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border dark:border-slate-800 shadow-2xl p-6 space-y-5 text-center">
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-bold">
                {lang === 'ar' ? 'نتيجة فحص الباركود' : 'Barcode Price Check'}
              </span>
              <button type="button" onClick={() => setScannedCheck(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            {scannedCheck.product.image_urls?.[0] && (
              <img src={scannedCheck.product.image_urls[0]} alt={scannedCheck.product.name} className="w-28 h-28 mx-auto rounded-2xl object-contain bg-slate-50 dark:bg-slate-800 p-2 border dark:border-slate-700" />
            )}

            <div>
              <div className="text-xs font-semibold text-brand-600">{scannedCheck.product.brand} {scannedCheck.product.model}</div>
              <h3 className="text-lg font-extrabold mt-0.5">{scannedCheck.product.name}</h3>
              {scannedCheck.imei && (
                <div className="text-xs font-mono text-slate-500 mt-1">IMEI: {scannedCheck.imei.imei_1}</div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border dark:border-slate-700 space-y-1">
              <div className="text-xs text-slate-500">{lang === 'ar' ? 'ثمن البيع' : 'Selling Price'}</div>
              <div className="text-3xl font-black text-brand-600">{formatMAD(scannedCheck.unitPrice, lang)}</div>
              <div className={`text-xs font-bold pt-1 ${scannedCheck.stockQty > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                {scannedCheck.stockQty > 0
                  ? (lang === 'ar' ? `متوفر في المخزون: ${scannedCheck.stockQty}` : `In Stock: ${scannedCheck.stockQty}`)
                  : (lang === 'ar' ? 'غير متوفر حالياً في مخزون هذا المحل' : 'Out of stock in this store')}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {lang === 'ar' ? 'هل تم بيع هذا المنتج للزبون؟' : 'Was this item sold to the customer?'}
              </p>
              <button
                type="button"
                disabled={quickSelling || scannedCheck.stockQty <= 0}
                onClick={handleConfirmQuickSale}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{quickSelling ? '...' : (lang === 'ar' ? 'نعم — تأكيد البيع الآن (كاش)' : 'Yes — Confirm Sale Now')}</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={scannedCheck.stockQty <= 0}
                  onClick={() => {
                    addToCart(scannedCheck.product, scannedCheck.imei);
                    setScannedCheck(null);
                  }}
                  className="py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {lang === 'ar' ? 'أضف للسلة' : 'Add to Cart'}
                </button>
                <button
                  type="button"
                  onClick={() => setScannedCheck(null)}
                  className="py-2.5 rounded-xl border dark:border-slate-700 text-xs font-semibold"
                >
                  {lang === 'ar' ? 'لا — فحص فقط' : 'No — Check Only'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal isOpen={scannerOpen} onClose={() => setScannerOpen(false)} onScan={handleScan} title="Scan Product or IMEI" />
    </div>
  );
};
