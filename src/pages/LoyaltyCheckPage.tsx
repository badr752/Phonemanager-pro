import React, { useState } from 'react';
import { Star, Search, Download, Wallet } from 'lucide-react';
import QRCode from 'qrcode';
import { supabase } from '../lib/supabase';
import { formatMAD } from '../utils/currency';
import { QRCodeDisplay } from '../components/common/QRCodeDisplay';

interface LoyaltyResult {
  found: boolean;
  full_name?: string;
  loyalty_points?: number;
  point_value_mad?: number;
  discount_value_mad?: number;
}

export const LoyaltyCheckPage: React.FC = () => {
  const [phone, setPhone] = useState('');
  const [result, setResult] = useState<LoyaltyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [walletMsg, setWalletMsg] = useState<string | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);

  const cleanDigits = phone.replace(/\D/g, '');
  const qrValue = `PMP-LOYALTY:${cleanDigits}`;

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    setLoading(true);
    setWalletMsg(null);
    const { data } = await supabase.rpc('get_customer_loyalty_public', { p_phone: phone.trim() });
    setResult((data as LoyaltyResult) || { found: false });
    setLoading(false);
  };

  const handleSaveCardImage = async () => {
    if (!result?.found) return;
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 720, 420);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(1, '#312e81');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 420);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('MyPhone واد أمليل', 40, 65);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '18px sans-serif';
    ctx.fillText('بطاقة الولاء الرقمية', 40, 98);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(result.full_name || '', 40, 175);

    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(`${result.loyalty_points || 0} ★ نقطة`, 40, 250);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`قيمة الخصم: ${formatMAD(Number(result.discount_value_mad || 0), 'ar')}`, 40, 305);

    const qrDataUrl = await QRCode.toDataURL(qrValue, { width: 180, margin: 1 });
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(495, 115, 190, 190);
      ctx.drawImage(img, 500, 120, 180, 180);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `MyPhone-Loyalty-${cleanDigits}.png`;
      a.click();
    };
    img.src = qrDataUrl;
  };

  const handleAddToGoogleWallet = async () => {
    if (!result?.found) return;
    setWalletLoading(true);
    setWalletMsg(null);
    const { data, error } = await supabase.functions.invoke('google-wallet-pass', {
      body: {
        full_name: result.full_name,
        phone: cleanDigits,
        loyalty_points: result.loyalty_points || 0,
      },
    });
    setWalletLoading(false);
    if (error || data?.error || !data?.saveUrl) {
      setWalletMsg('لإضافة البطاقة إلى Google Wallet، يرجى تفعيل مفاتيح Google Wallet في إعدادات الخادم، أو استخدم زر حفظ البطاقة كصورة.');
      return;
    }
    window.open(data.saveUrl, '_blank');
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4" dir="rtl">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 shadow-xl p-6 space-y-5 text-center">
        <img src="/logo.jpg" alt="MyPhone واد أمليل" className="w-20 h-20 mx-auto rounded-full object-cover shadow border-2 border-brand-500" />
        <div>
          <h1 className="text-xl font-bold">بطاقة الولاء — MyPhone واد أمليل</h1>
          <p className="text-xs text-slate-500 mt-1">أدخل رقم هاتفك لعرض بطاقتك الرقمية ونقاطك</p>
        </div>

        <form onSubmit={handleCheck} className="flex gap-2">
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="06XXXXXXXX"
            className="flex-1 px-3 py-2.5 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-center"
          />
          <button type="submit" className="px-4 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-medium flex items-center gap-1">
            <Search className="w-4 h-4" />
            <span>فحص</span>
          </button>
        </form>

        {loading && <div className="text-sm text-slate-500">جاري البحث...</div>}

        {result && !result.found && !loading && (
          <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-sm">
            لم يتم العثور على نقاط مسجلة لهذا الرقم بعد.
          </div>
        )}

        {result?.found && !loading && (
          <div className="space-y-4">
            <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-900 text-white text-start space-y-3 shadow-lg">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-300">بطاقة الولاء الرقمية</div>
                  <div className="font-bold text-lg">{result.full_name}</div>
                </div>
                <img src="/logo.jpg" alt="Logo" className="w-11 h-11 rounded-full object-cover border border-white/40" />
              </div>

              <div className="flex items-center justify-between pt-2">
                <div>
                  <div className="flex items-center gap-1.5 text-2xl font-extrabold text-amber-400">
                    <Star className="w-6 h-6 fill-amber-400" />
                    <span>{result.loyalty_points} نقطة</span>
                  </div>
                  <div className="text-xs text-emerald-300 mt-0.5">
                    الخصم المتاح: {formatMAD(Number(result.discount_value_mad || 0), 'ar')}
                  </div>
                </div>
                <div className="bg-white p-1.5 rounded-xl">
                  <QRCodeDisplay value={qrValue} size={76} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handleSaveCardImage}
                className="py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>حفظ البطاقة كصورة</span>
              </button>
              <button
                onClick={handleAddToGoogleWallet}
                disabled={walletLoading}
                className="py-2.5 px-3 rounded-xl bg-slate-900 dark:bg-white dark:text-slate-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Wallet className="w-4 h-4" />
                <span>{walletLoading ? '...' : 'Google Wallet'}</span>
              </button>
            </div>

            {walletMsg && <div className="p-2.5 rounded-xl bg-amber-50 text-amber-800 text-xs">{walletMsg}</div>}
          </div>
        )}
      </div>
    </div>
  );
};
