import React, { useEffect, useState, useCallback } from 'react';
import { Plus, QrCode, Search, Printer, Download, Upload, Trash2, Edit, PackagePlus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';
import { Category, Product, Supplier } from '../types/database';
import { formatMAD } from '../utils/currency';
import { detectBarcodeFormat, generateInternalProductCode } from '../utils/barcode';
import { lookupExternalBarcode } from '../utils/barcodeLookup';
import { generateAndUploadProductImage } from '../utils/autoProductImage';
import { exportToCSV, exportToExcel, parseSpreadsheetFile } from '../utils/export';
import { printProductLabel } from '../utils/labelPrint';
import { BarcodeScannerModal } from '../components/scanner/BarcodeScannerModal';
import { QRCodeDisplay } from '../components/common/QRCodeDisplay';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export const ProductsPage: React.FC = () => {
  const { can, stores } = useAuth();
  const { lang, t } = useI18n();
  const { activeStoreId } = useStore();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  // Stock-in state
  const [stockQty, setStockQty] = useState(1);
  const [stockStoreId, setStockStoreId] = useState('');

  // Form state
  const [form, setForm] = useState({
    name: '',
    brand: '',
    model: '',
    category_id: '',
    description: '',
    barcode: '',
    purchase_price: 0,
    selling_price: 0,
    wholesale_price: 0,
    min_stock_threshold: 5,
    warranty_duration_months: 12,
    is_serialized: false,
    default_supplier_id: '',
    external_source: '',
    image_url: '',
  });

  const loadData = useCallback(async () => {
    const [{ data: prods }, { data: cats }, { data: sups }] = await Promise.all([
      supabase.from('products').select('*, category:categories(*), supplier:suppliers(*)').eq('is_active', true).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').order('name_en'),
      supabase.from('suppliers').select('*').eq('is_active', true).order('name'),
    ]);
    setProducts((prods as Product[]) || []);
    setCategories((cats as Category[]) || []);
    setSuppliers((sups as Supplier[]) || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeStoreId !== 'ALL') setStockStoreId(activeStoreId);
    else if (stores[0]) setStockStoreId(stores[0].id);
  }, [activeStoreId, stores]);

  const handleScanLookup = async (code: string) => {
    setScanMessage(null);
    // Search product_identifiers and products table
    const { data: matchByIdent } = await supabase
      .from('product_identifiers')
      .select('product_id')
      .eq('identifier_value', code)
      .maybeSingle();

    let found: Product | undefined;
    if (matchByIdent) {
      found = products.find((p) => p.id === matchByIdent.product_id);
    } else {
      found = products.find((p) => p.barcode === code || p.qr_code === code || p.internal_code === code);
    }

    if (found) {
      setScanMessage(`Found existing product: ${found.name} (${found.internal_code}). Ready to add stock.`);
      setStockModalProduct(found);
      setStockQty(1);
    } else {
      const ext = await lookupExternalBarcode(code);
      if (ext.found) {
        setScanMessage(`External match (${ext.source}): "${ext.name}". Verify details and enter prices manually.`);
      } else {
        setScanMessage(t('noInventedProductNote'));
      }
      setEditingProduct(null);
      setForm({
        name: ext.name || '',
        brand: ext.brand || '',
        model: ext.model || '',
        category_id: categories[0]?.id || '',
        description: ext.description || '',
        barcode: code,
        purchase_price: 0,
        selling_price: 0,
        wholesale_price: 0,
        min_stock_threshold: 5,
        warranty_duration_months: 12,
        is_serialized: false,
        default_supplier_id: '',
        external_source: ext.source || '',
        image_url: ext.image_url || '',
      });
      setFormOpen(true);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanMessage(null);

    // Duplicate barcode check
    if (form.barcode.trim()) {
      const { data: dup } = await supabase
        .from('product_identifiers')
        .select('product_id')
        .eq('identifier_value', form.barcode.trim())
        .maybeSingle();

      if (dup && dup.product_id !== editingProduct?.id) {
        setScanMessage(`Duplicate identifier detected: "${form.barcode.trim()}" is already registered to another product.`);
        return;
      }
    }

    if (editingProduct) {
      const { image_url, ...restForm } = form;
      const { error } = await supabase
        .from('products')
        .update({
          ...restForm,
          image_urls: image_url.trim() ? [image_url.trim()] : [],
          default_supplier_id: form.default_supplier_id || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', editingProduct.id);

      if (error) {
        setScanMessage(error.message);
        return;
      }
      await supabase.rpc('log_audit_event', {
        p_operation_type: 'PRODUCT_UPDATED',
        p_table_name: 'products',
        p_record_id: editingProduct.id,
        p_new_values: form,
      });
    } else {
      const internalCode = generateInternalProductCode();
      const qrCode = `PMP-QR-${internalCode}`;
      const { image_url, ...restForm } = form;
      const { data: inserted, error } = await supabase
        .from('products')
        .insert({
          ...restForm,
          image_urls: image_url.trim() ? [image_url.trim()] : [],
          internal_code: internalCode,
          qr_code: qrCode,
          default_supplier_id: form.default_supplier_id || null,
        })
        .select()
        .single();

      if (error) {
        setScanMessage(error.message);
        return;
      }

      if (inserted && form.barcode.trim()) {
        await supabase.from('product_identifiers').insert({
          product_id: inserted.id,
          identifier_value: form.barcode.trim(),
          identifier_type: detectBarcodeFormat(form.barcode.trim()),
          is_primary: true,
        });
      }

      await supabase.rpc('log_audit_event', {
        p_operation_type: 'PRODUCT_CREATED',
        p_table_name: 'products',
        p_record_id: inserted?.id,
        p_new_values: { name: form.name, internal_code: internalCode, barcode: form.barcode },
      });
    }

    setFormOpen(false);
    setEditingProduct(null);
    await loadData();
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from('product-images').upload(path, file, { upsert: true });
    if (error) {
      setScanMessage(`Image upload failed: ${error.message}`);
      return;
    }
    const { data: pub } = supabase.storage.from('product-images').getPublicUrl(path);
    setForm((f) => ({ ...f, image_url: pub.publicUrl }));
  };

  const [aiLoading, setAiLoading] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);

  const handleBatchGenerateImages = async () => {
    const missing = products.filter((p) => !p.image_urls || p.image_urls.length === 0);
    if (!missing.length) {
      setScanMessage(lang === 'ar' ? 'جميع المنتجات لديها صور بالفعل!' : 'All products already have images.');
      return;
    }
    setBatchLoading(true);
    let updated = 0;
    for (const p of missing) {
      const url = await generateAndUploadProductImage({
        name: p.name,
        brand: p.brand,
        model: p.model,
        barcode: p.barcode,
        categorySlug: p.category?.slug,
      });
      if (url) {
        await supabase.from('products').update({ image_urls: [url] }).eq('id', p.id);
        updated++;
      }
    }
    setBatchLoading(false);
    setScanMessage(
      lang === 'ar' ? `تم توليد ورفع صور لـ ${updated} منتجاً تلقائياً!` : `Generated images for ${updated} products.`
    );
    loadData();
  };

  const handleAIGenerate = async () => {
    if (!form.name.trim()) {
      setScanMessage(lang === 'ar' ? 'أدخل اسم المنتج أولاً لتوليد الصورة والوصف.' : 'Enter product name first.');
      return;
    }
    setAiLoading(true);
    setScanMessage(null);
    const { data, error } = await supabase.functions.invoke('generate-product-ai', {
      body: { name: form.name, brand: form.brand, model: form.model },
    });
    setAiLoading(false);
    if (error || data?.error) {
      setScanMessage(
        lang === 'ar'
          ? 'لتفعيل التوليد بالذكاء الاصطناعي، انشر دالة generate-product-ai وأضف GEMINI_API_KEY أو OPENAI_API_KEY في Supabase Secrets.'
          : error?.message || data?.error
      );
      return;
    }
    setForm((f) => ({
      ...f,
      description: data.description || f.description,
      image_url: data.image_url || f.image_url,
    }));
  };

  const handleAutoDescription = () => {
    const cat = categories.find((c) => c.id === form.category_id);
    const catName = cat ? (lang === 'ar' ? cat.name_ar : cat.name_fr) : '';
    const desc =
      lang === 'ar'
        ? `${form.name || 'منتج'} من ${form.brand || ''} ${form.model || ''} — فئة ${catName}. جودة عالية متوفرة لدى MyPhone واد أمليل مع ضمان المحل.`
        : `${form.name || 'Produit'} ${form.brand || ''} ${form.model || ''} — ${catName}. Disponible chez MyPhone Oued Amlile.`;
    setForm((f) => ({ ...f, description: desc.trim() }));
  };

  const handleQuickAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModalProduct || !stockStoreId) return;
    const { error } = await supabase.rpc('adjust_inventory_atomic', {
      p_store_id: stockStoreId,
      p_product_id: stockModalProduct.id,
      p_quantity_change: stockQty,
      p_movement_type: 'stock_in',
      p_reason: 'Quick scan stock-in',
    });
    if (error) {
      setScanMessage(error.message);
    } else {
      setScanMessage(`Added +${stockQty} units to ${stockModalProduct.name}.`);
      setStockModalProduct(null);
    }
  };

  const handleDeleteProduct = async () => {
    if (!deleteTarget) return;
    setScanMessage(null);
    await supabase.from('product_identifiers').delete().eq('product_id', deleteTarget.id);
    const { error } = await supabase.from('products').delete().eq('id', deleteTarget.id);
    if (error) {
      // Product has sales/movement history: safely archive instead of breaking invoices
      await supabase.from('products').update({ is_active: false, barcode: null }).eq('id', deleteTarget.id);
      setScanMessage(`Product "${deleteTarget.name}" archived (it has past sales/stock history).`);
    } else {
      setScanMessage(`Product "${deleteTarget.name}" permanently deleted.`);
    }
    await supabase.rpc('log_audit_event', {
      p_operation_type: 'PRODUCT_DELETED',
      p_table_name: 'products',
      p_record_id: deleteTarget.id,
      p_previous_values: { name: deleteTarget.name, internal_code: deleteTarget.internal_code },
    });
    setDeleteTarget(null);
    loadData();
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const rows = await parseSpreadsheetFile(file);
    let imported = 0;
    for (const row of rows) {
      const name = String(row.name || row.Name || '').trim();
      if (!name) continue;
      const catInput = String(row.category || row.Category || 'smartphones').trim().toLowerCase();
      const matchedCat =
        categories.find(
          (c) =>
            c.slug.toLowerCase() === catInput ||
            c.name_en.toLowerCase() === catInput ||
            c.name_fr.toLowerCase() === catInput ||
            c.name_ar === catInput
        ) || categories.find((c) => c.slug === 'smartphones') || categories[0];
      const internalCode = generateInternalProductCode();
      const { error } = await supabase.from('products').insert({
        name,
        brand: String(row.brand || row.Brand || 'Generic'),
        model: String(row.model || row.Model || ''),
        category_id: matchedCat?.id,
        is_serialized: matchedCat ? matchedCat.is_serialized_default : false,
        barcode: row.barcode ? String(row.barcode) : null,
        internal_code: internalCode,
        qr_code: `PMP-QR-${internalCode}`,
        purchase_price: Number(row.purchase_price || 0),
        selling_price: Number(row.selling_price || 0),
        wholesale_price: Number(row.wholesale_price || 0),
        min_stock_threshold: Number(row.min_stock_threshold || 5),
      });
      if (!error) imported++;
    }
    setScanMessage(`Imported ${imported} products from ${file.name}.`);
    loadData();
  };

  const filtered = products.filter((p) => {
    const matchesCat = selectedCategory === 'ALL' || p.category_id === selectedCategory;
    const q = search.toLowerCase();
    const matchesQuery =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.internal_code.toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const getCategoryName = (c?: Category) => {
    if (!c) return '-';
    return lang === 'ar' ? c.name_ar : lang === 'fr' ? c.name_fr : c.name_en;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('products')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setScannerOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
          >
            <QrCode className="w-4 h-4" />
            <span>{t('scanCode')}</span>
          </button>

          {can('products.manage') && (
            <button
              onClick={() => {
                setEditingProduct(null);
                setForm({
                  name: '',
                  brand: '',
                  model: '',
                  category_id: categories[0]?.id || '',
                  description: '',
                  barcode: '',
                  purchase_price: 0,
                  selling_price: 0,
                  wholesale_price: 0,
                  min_stock_threshold: 5,
                  warranty_duration_months: 12,
                  is_serialized: false,
                  default_supplier_id: '',
                  external_source: '',
                  image_url: '',
                });
                setFormOpen(true);
              }}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium"
            >
              <Plus className="w-4 h-4" />
              <span>{t('addProduct')}</span>
            </button>
          )}

          <button
            onClick={() =>
              exportToCSV(
                'products-catalog',
                filtered.map((p) => ({
                  InternalCode: p.internal_code,
                  Name: p.name,
                  Brand: p.brand,
                  Model: p.model,
                  Barcode: p.barcode || '',
                  PurchasePriceMAD: p.purchase_price,
                  SellingPriceMAD: p.selling_price,
                  WholesalePriceMAD: p.wholesale_price,
                }))
              )
            }
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-4 h-4" />
            <span>{t("exportCSV")}</span>
          </button>

          <button
            onClick={() =>
              exportToExcel(
                'products-catalog',
                'Products',
                filtered.map((p) => ({
                  InternalCode: p.internal_code,
                  Name: p.name,
                  Brand: p.brand,
                  Model: p.model,
                  Barcode: p.barcode || '',
                  PurchasePriceMAD: p.purchase_price,
                  SellingPriceMAD: p.selling_price,
                }))
              )
            }
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-4 h-4" />
            <span>{t("exportExcel")}</span>
          </button>

          {can('products.manage') && (
            <button
              onClick={handleBatchGenerateImages}
              disabled={batchLoading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-medium disabled:opacity-50"
            >
              <span>{batchLoading ? '...' : (lang === 'ar' ? '🖼️ توليد صور للكل' : 'Auto Images All')}</span>
            </button>
          )}

          {can('products.manage') && (
            <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{t('importFile')}</span>
              <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleImport} />
            </label>
          )}
        </div>
      </div>

      {scanMessage && (
        <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-sm text-brand-800 dark:text-brand-200">
          {scanMessage}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 absolute start-3 top-3 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="ALL">{t("allCategories")}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {getCategoryName(c)}
            </option>
          ))}
        </select>
      </div>

      {/* Products Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm text-start">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">{lang === "ar" ? "الرمز" : "QR"}</th>
              <th className="p-3 text-start">{lang === "ar" ? "الرمز / الباركود" : "Code / Barcode"}</th>
              <th className="p-3 text-start">{lang === "ar" ? "المنتج" : "Product"}</th>
              <th className="p-3 text-start">{lang === "ar" ? "الفئة" : "Category"}</th>
              <th className="p-3 text-end">{t('purchasePrice')}</th>
              <th className="p-3 text-end">{t('sellingPrice')}</th>
              <th className="p-3 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="p-3">
                  <QRCodeDisplay value={p.qr_code} size={44} />
                </td>
                <td className="p-3 font-mono text-xs">
                  <div className="font-semibold">{p.internal_code}</div>
                  {p.barcode && <div className="text-slate-500">{p.barcode}</div>}
                </td>
                <td className="p-3">
                  <div className="font-semibold">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.brand} {p.model} {p.is_serialized ? '• IMEI Tracked' : ''}
                  </div>
                </td>
                <td className="p-3 text-xs">{getCategoryName(p.category)}</td>
                <td className="p-3 text-end">{formatMAD(p.purchase_price, lang)}</td>
                <td className="p-3 text-end font-semibold text-brand-600 dark:text-brand-400">
                  {formatMAD(p.selling_price, lang)}
                </td>
                <td className="p-3">
                  <div className="flex justify-end gap-1.5">
                    <button
                      onClick={() =>
                        printProductLabel({
                          name: p.name,
                          internalCode: p.internal_code,
                          barcode: p.barcode,
                          qrCode: p.qr_code,
                          sellingPrice: p.selling_price,
                        })
                      }
                      title={t('printLabel')}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                    {can('inventory.manage') && (
                      <button
                        onClick={() => setStockModalProduct(p)}
                        title={t('addStock')}
                        className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-600 dark:hover:bg-emerald-950/40"
                      >
                        <PackagePlus className="w-4 h-4" />
                      </button>
                    )}
                    {can('products.manage') && (
                      <>
                        <button
                          onClick={() => {
                            setEditingProduct(p);
                            setForm({
                              name: p.name,
                              brand: p.brand,
                              model: p.model,
                              category_id: p.category_id,
                              description: p.description || '',
                              barcode: p.barcode || '',
                              purchase_price: p.purchase_price,
                              selling_price: p.selling_price,
                              wholesale_price: p.wholesale_price,
                              min_stock_threshold: p.min_stock_threshold,
                              warranty_duration_months: p.warranty_duration_months,
                              is_serialized: p.is_serialized,
                              default_supplier_id: p.default_supplier_id || '',
                              external_source: p.external_source || '',
                              image_url: (p.image_urls && p.image_urls[0]) || '',
                            });
                            setFormOpen(true);
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(p)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Product Registration / Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <h2 className="text-lg font-bold">{editingProduct ? (lang === 'ar' ? 'تعديل المنتج' : 'Edit Product') : t('addProduct')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder={lang === "ar" ? "اسم المنتج *" : "Product Name *"}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                required
                placeholder={lang === "ar" ? "الماركة *" : "Brand *"}
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                placeholder={lang === "ar" ? "الموديل" : "Model"}
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <select
                required
                value={form.category_id}
                onChange={(e) => {
                  const cat = categories.find((c) => c.id === e.target.value);
                  setForm({
                    ...form,
                    category_id: e.target.value,
                    is_serialized: cat ? cat.is_serialized_default : form.is_serialized,
                  });
                }}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getCategoryName(c)}
                  </option>
                ))}
              </select>
              <input
                placeholder={lang === "ar" ? "رقم الباركود" : "Barcode"}
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
              <select
                value={form.default_supplier_id}
                onChange={(e) => setForm({ ...form, default_supplier_id: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="">{lang === "ar" ? "المورد الافتراضي (اختياري)" : "Default Supplier"}</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div>
                <label className="text-xs text-slate-500">{t('purchasePrice')} {lang === "ar" ? "(د.م.)" : "(MAD)"}</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={form.purchase_price}
                  onChange={(e) => setForm({ ...form, purchase_price: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">{t('sellingPrice')} {lang === "ar" ? "(د.م.)" : "(MAD)"}</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={form.selling_price}
                  onChange={(e) => setForm({ ...form, selling_price: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">{t('wholesalePrice')} {lang === "ar" ? "(د.م.)" : "(MAD)"}</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.wholesale_price}
                  onChange={(e) => setForm({ ...form, wholesale_price: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">{lang === "ar" ? "الحد الأدنى للمخزون / مدة الضمان (بالأشهر)" : "Min Stock Threshold / Warranty (Months)"}</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={form.min_stock_threshold}
                    onChange={(e) => setForm({ ...form, min_stock_threshold: Number(e.target.value) })}
                    className="w-1/2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                  <input
                    type="number"
                    value={form.warranty_duration_months}
                    onChange={(e) => setForm({ ...form, warranty_duration_months: Number(e.target.value) })}
                    className="w-1/2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex gap-2">
                <input placeholder={lang === "ar" ? "رابط صورة المنتج (أو ارفع صورة من هاتفك)" : "Product Image URL"} value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                <label className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border dark:border-slate-700 text-xs font-semibold cursor-pointer flex items-center">
                  {lang === "ar" ? "📷 رفع صورة" : "Upload Photo"}
                  <input type="file" accept="image/*" className="hidden" onChange={handleUploadImage} />
                </label>
              </div>
              <div className="flex gap-2">
                <textarea rows={2} placeholder={lang === "ar" ? "وصف المنتج" : "Description"} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
                <button type="button" onClick={handleAIGenerate} disabled={aiLoading} className="px-3 py-2 rounded-xl bg-purple-600 text-white text-xs font-semibold disabled:opacity-50">{aiLoading ? "..." : (lang === "ar" ? "🤖 صورة + وصف AI" : "AI Image + Desc")}</button>
                <button type="button" onClick={handleAutoDescription} className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold">
                  {lang === "ar" ? "✨ وصف تلقائي" : "Auto Describe"}
                </button>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.is_serialized}
                onChange={(e) => setForm({ ...form, is_serialized: e.target.checked })}
              />
              <span>{lang === "ar" ? "تتبع كل هاتف برقم تسلسلي (IMEI)" : "Track by IMEI / Serial"}</span>
            </label>

            <div className="flex items-center justify-between gap-2 pt-2">
              {editingProduct ? (
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setDeleteTarget(editingProduct);
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t('delete')}</span>
                </button>
              ) : <div />}
              <div className="flex gap-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm">
                  {t('cancel')}
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">
                  {t('save')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Quick Stock-In Modal */}
      {stockModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleQuickAddStock} className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="font-bold">{t('addStock')}: {stockModalProduct.name}</h3>
            <select
              value={stockStoreId}
              onChange={(e) => setStockStoreId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={stockQty}
              onChange={(e) => setStockQty(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStockModalProduct(null)} className="px-4 py-2 rounded-xl border text-sm">
                {t('cancel')}
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium">
                {t('save')}
              </button>
            </div>
          </form>
        </div>
      )}

      <BarcodeScannerModal isOpen={scannerOpen} onClose={() => setScannerOpen(false)} onScan={handleScanLookup} />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={lang === "ar" ? "حذف المنتج" : "Delete Product"}
        message={lang === "ar" ? `هل أنت متأكد من حذف "${deleteTarget?.name}"؟` : `Are you sure you want to delete "${deleteTarget?.name}"?`}
        onConfirm={handleDeleteProduct}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
