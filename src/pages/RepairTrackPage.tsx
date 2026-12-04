import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Wrench, Search, CheckCircle2, Clock, PackageCheck, Smartphone, MapPin, ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../contexts/I18nContext';
import { formatMAD } from '../utils/currency';

interface PublicRepairInfo {
  found: boolean;
  ticket_number?: string;
  device_brand?: string;
  device_model?: string;
  status?: string;
  price_charged?: number;
  paid_amount?: number;
  updated_at?: string;
  store_name?: string;
  store_city?: string;
}

const STEPS = [
  { key: 'received', label: 'تم الاستلام', desc: 'تم تسجيل الجهاز في الورشة' },
  { key: 'diagnosing', label: 'قيد الفحص', desc: 'جاري فحص العطل وتحديد القطع' },
  { key: 'in_repair', label: 'قيد الإصلاح', desc: 'الفني يعمل على إصلاح الجهاز' },
  { key: 'ready', label: 'جاهز للاستلام', desc: 'تم الإصلاح ويمكنك استلام جهازك' },
  { key: 'delivered', label: 'تم التسليم', desc: 'تم تسليم الجهاز للزبون' },
];

export const RepairTrackPage: React.FC = () => {
  const { ticketNumber } = useParams();
  const { lang } = useI18n();
  const [query, setQuery] = useState(ticketNumber || '');
  const [info, setInfo] = useState<PublicRepairInfo | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchStatus = async (code: string) => {
    if (!code.trim()) return;
    setLoading(true);
    const { data } = await supabase.rpc('get_public_repair_status', { p_ticket_number: code.trim() });
    setInfo((data as PublicRepairInfo) || { found: false });
    setLoading(false);
  };

  useEffect(() => {
    if (ticketNumber) fetchStatus(ticketNumber);
  }, [ticketNumber]);

  const activeIdx = info?.status ? STEPS.findIndex((s) => s.key === info.status) : -1;
  const progressPct = activeIdx >= 0 ? Math.round(((activeIdx + 1) / STEPS.length) * 100) : 0;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-white p-4 md:p-8 flex items-center justify-center" dir="rtl">
      <div className="w-full max-w-xl space-y-5">
        <div className="flex items-center justify-between">
          <Link to="/shop" className="text-xs text-slate-300 hover:text-white flex items-center gap-1">
            <ArrowRight className="w-4 h-4" />
            <span>العودة للمتجر</span>
          </Link>
        </div>

        <div className="rounded-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border dark:border-slate-800 shadow-2xl p-6 md:p-8 space-y-6">
          <div className="text-center space-y-2">
            <img src="/logo.jpg" alt="MyPhone واد أمليل" className="w-16 h-16 mx-auto rounded-2xl object-cover border-2 border-brand-500 shadow" />
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 bg-brand-50 dark:bg-brand-950/50 px-3 py-1 rounded-full">
              <Wrench className="w-3.5 h-3.5" />
              <span>تتبع حالة الصيانة</span>
            </div>
            <h1 className="text-xl font-extrabold">أين وصل إصلاح هاتفك؟</h1>
            <p className="text-xs text-slate-500">أدخل رقم الوصل الموجود في فاتورة الصيانة</p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchStatus(query);
            }}
            className="flex gap-2"
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="مثال: REP-XXXX"
              className="flex-1 px-4 py-3 rounded-xl border dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono uppercase focus:ring-2 focus:ring-brand-500 outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Search className="w-4 h-4" />
              <span>{loading ? '...' : 'تتبع'}</span>
            </button>
          </form>

          {info && !info.found && (
            <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm text-center font-medium">
              لم يتم العثور على وصل صيانة بهذا الرقم. يرجى التأكد من الرقم وإعادة المحاولة.
            </div>
          )}

          {info?.found && (
            <div className="space-y-5 pt-2 border-t dark:border-slate-800">
              {/* Device Summary Card */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-100 dark:bg-brand-950 text-brand-600 flex items-center justify-center">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-sm">{info.device_brand} {info.device_model}</div>
                    <div className="text-xs font-mono text-slate-500">رقم الوصل: {info.ticket_number}</div>
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-[11px] text-slate-500">التكلفة</div>
                  <div className="font-extrabold text-brand-600 text-sm">{formatMAD(info.price_charged || 0, lang)}</div>
                </div>
              </div>

              {/* Animated Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-500">نسبة التقدم</span>
                  <span className="text-brand-600">{progressPct}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-brand-500 to-emerald-500 transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Visual Timeline */}
              <div className="space-y-3">
                {STEPS.map((st, idx) => {
                  const done = activeIdx >= idx;
                  const isCurrent = activeIdx === idx;
                  return (
                    <div
                      key={st.key}
                      className={`p-3 rounded-2xl border flex items-center gap-3 transition ${
                        isCurrent
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700 shadow-sm'
                          : done
                          ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                          : 'opacity-50 border-dashed border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          done ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                        }`}
                      >
                        {idx === STEPS.length - 1 ? <PackageCheck className="w-4 h-4" /> : done ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                      </div>
                      <div className="flex-1">
                        <div className="text-sm font-bold">{st.label}</div>
                        <div className="text-[11px] text-slate-500">{st.desc}</div>
                      </div>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">الحالة الحالية</span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t dark:border-slate-800">
                <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {info.store_name} ({info.store_city})</span>
                <span>الباقي: <strong>{formatMAD((info.price_charged || 0) - (info.paid_amount || 0), lang)}</strong></span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
