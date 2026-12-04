import React, { useEffect, useState } from 'react';
import { Settings, Store as StoreIcon, KeyRound, Plus, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../contexts/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { Store } from '../types/database';

export const SettingsPage: React.FC = () => {
  const { t } = useI18n();
  const { isSuperAdmin, refreshAuth } = useAuth();
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [form, setForm] = useState({
    company_name: 'PhoneManager Pro',
    currency_code: 'MAD',
    tax_rate: 20,
    invoice_prefix: 'INV',
    invoice_footer: '',
    warranty_expiry_alert_days: 30,
  });
  const [saved, setSaved] = useState(false);

  const [storesList, setStoresList] = useState<Store[]>([]);
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [storeForm, setStoreForm] = useState({
    name: '',
    code: '',
    city: '',
    phone: '',
    address: '',
    username: '',
    password: '',
  });
  const [storeMsg, setStoreMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingStore, setSavingStore] = useState(false);

  const loadStores = async () => {
    const { data } = await supabase.from('stores').select('*').order('created_at', { ascending: true });
    setStoresList((data as Store[]) || []);
  };

  useEffect(() => {
    supabase
      .from('application_settings')
      .select('*')
      .limit(1)
      .single()
      .then(({ data }) => {
        if (data) {
          setSettingsId(data.id);
          setForm({
            company_name: data.company_name,
            currency_code: data.currency_code,
            tax_rate: data.tax_rate,
            invoice_prefix: data.invoice_prefix,
            invoice_footer: data.invoice_footer || '',
            warranty_expiry_alert_days: data.warranty_expiry_alert_days,
          });
        }
      });
    if (isSuperAdmin) loadStores();
  }, [isSuperAdmin]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsId) return;
    await supabase.from('application_settings').update({ ...form, updated_at: new Date().toISOString() }).eq('id', settingsId);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleStoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStoreMsg(null);
    setSavingStore(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-reset-password', {
        body: {
          action: 'set_store_account',
          store_id: editingStoreId || undefined,
          name: storeForm.name,
          code: storeForm.code,
          city: storeForm.city,
          phone: storeForm.phone,
          address: storeForm.address,
          username: storeForm.username,
          password: storeForm.password,
        },
      });
      if (error || data?.error) {
        setStoreMsg({ ok: false, text: data?.error || error?.message || 'حدث خطأ أثناء حفظ حساب المتجر' });
      } else {
        setStoreMsg({
          ok: true,
          text: `تم حفظ حساب المتجر بنجاح! اسم الدخول: ${data.username}`,
        });
        setEditingStoreId(null);
        setStoreForm({ name: '', code: '', city: '', phone: '', address: '', username: '', password: '' });
        await loadStores();
        await refreshAuth();
      }
    } finally {
      setSavingStore(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <Settings className="w-6 h-6 text-brand-600" />
        <span>{t('settings')}</span>
      </h1>

      <form onSubmit={handleSave} className="p-6 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">اسم الشركة / المتجر</label>
          <input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">العملة</label>
            <input disabled value={form.currency_code} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-sm font-semibold" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">نسبة الضريبة (%)</label>
            <input type="number" step="0.01" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">تذييل الفاتورة</label>
          <input value={form.invoice_footer} onChange={(e) => setForm({ ...form, invoice_footer: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold">
          {t('save')}
        </button>
        {saved && <span className="ms-3 text-sm text-emerald-600 font-medium">تم حفظ الإعدادات.</span>}
      </form>

      {isSuperAdmin && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                <StoreIcon className="w-5 h-5 text-brand-600" />
                <span>المتاجر وحسابات الدخول الخاصة بكل محل</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                كل متجر يدخل باسم المستخدم وكلمة السر الخاصة به ويرى فقط مخزونه ومبيعاته وزبناءه.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {storesList.map((st) => (
              <div key={st.id} className="p-3 rounded-xl border dark:border-slate-800 flex items-center justify-between flex-wrap gap-2 bg-slate-50 dark:bg-slate-800/40">
                <div>
                  <div className="font-semibold text-sm">{st.name} <span className="text-xs text-slate-500">({st.code})</span></div>
                  <div className="text-xs text-slate-500">
                    {st.city} {st.login_username ? `• اسم الدخول: ${st.login_username}` : '• بدون حساب دخول خاص بعد'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingStoreId(st.id);
                    setStoreForm({
                      name: st.name,
                      code: st.code,
                      city: st.city,
                      phone: st.phone || '',
                      address: st.address || '',
                      username: st.login_username || st.code.toLowerCase(),
                      password: '',
                    });
                    setStoreMsg(null);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-brand-600 text-brand-600 text-xs font-semibold flex items-center gap-1.5 hover:bg-brand-50 dark:hover:bg-brand-950/30"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{st.login_username ? 'تغيير كلمة السر / الدخول' : 'تعيين حساب دخول'}</span>
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleStoreSubmit} className="p-4 rounded-xl border dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-800/20">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-brand-600" />
                <span>{editingStoreId ? `تعيين حساب الدخول لـ: ${storeForm.name}` : 'إضافة متجر جديد مع حساب دخول خاص'}</span>
              </h3>
              {editingStoreId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingStoreId(null);
                    setStoreForm({ name: '', code: '', city: '', phone: '', address: '', username: '', password: '' });
                  }}
                  className="text-xs text-slate-500 underline"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            {!editingStoreId && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="اسم المتجر (مثلاً: MyPhone تازة)"
                  value={storeForm.name}
                  onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })}
                  className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <input
                  required
                  placeholder="رمز المتجر (مثلاً: TAZA-01)"
                  value={storeForm.code}
                  onChange={(e) => setStoreForm({ ...storeForm, code: e.target.value })}
                  className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <input
                  placeholder="المدينة (مثلاً: تازة)"
                  value={storeForm.city}
                  onChange={(e) => setStoreForm({ ...storeForm, city: e.target.value })}
                  className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">اسم تسجيل الدخول (حروف وأرقام إنجليزية)</label>
                <input
                  required
                  minLength={3}
                  dir="ltr"
                  placeholder="taza01"
                  value={storeForm.username}
                  onChange={(e) => setStoreForm({ ...storeForm, username: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">كلمة السر الخاصة بالمتجر (6 أحرف على الأقل)</label>
                <input
                  required
                  type="password"
                  minLength={6}
                  dir="ltr"
                  placeholder="••••••"
                  value={storeForm.password}
                  onChange={(e) => setStoreForm({ ...storeForm, password: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            {storeMsg && (
              <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${storeMsg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                {storeMsg.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{storeMsg.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingStore}
              className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {savingStore ? 'جاري الحفظ...' : editingStoreId ? 'حفظ حساب الدخول' : 'إنشاء المتجر وحساب الدخول'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
