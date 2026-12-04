import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, X, Keyboard } from 'lucide-react';
import { detectBarcodeFormat } from '../../utils/barcode';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string, format: string) => void;
  title?: string;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
];

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScan,
  title = 'مسح الرمز / الباركود',
}) => {
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = 'pmp-qr-reader';

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setCameraError(null);

    const startScanner = async () => {
      try {
        const html5Qr = new Html5Qrcode(regionId, {
          formatsToSupport: SUPPORTED_FORMATS,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          verbose: false,
        });
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: 'environment' },
          {
            fps: 25,
            qrbox: { width: 270, height: 150 },
            disableFlip: true,
            videoConstraints: {
              facingMode: 'environment',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          (decodedText, decodedResult) => {
            if (!active) return;
            active = false;
            const fmt = decodedResult?.result?.format?.formatName || detectBarcodeFormat(decodedText);
            onScan(decodedText.trim(), fmt);
            onClose();
          },
          () => {}
        );
      } catch (err) {
        if (active) {
          setCameraError(
            (err as Error)?.message || 'الكاميرا غير متاحة. يمكنك استخدام قارئ USB أو الإدخال اليدوي أسفله.'
          );
        }
      }
    };

    const timer = setTimeout(startScanner, 30);
    return () => {
      active = false;
      clearTimeout(timer);
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {}).finally(() => {
          scannerRef.current?.clear();
          scannerRef.current = null;
        });
      }
    };
  }, [isOpen, onClose, onScan]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    const code = manualCode.trim();
    onScan(code, detectBarcodeFormat(code));
    setManualCode('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
            <Camera className="w-5 h-5 text-brand-600" />
            <span>{title}</span>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div id={regionId} className="w-full min-h-[240px] rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center text-slate-400 text-sm" />

          {cameraError && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs border border-amber-200 dark:border-amber-800">
              {cameraError}
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Keyboard className="w-4 h-4" />
              قارئ الباركود أو الإدخال اليدوي
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="EAN-13, UPC, Code128, QR, أو IMEI..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-brand-500 outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium"
              >
                تأكيد
              </button>
            </div>
          </form>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            يدعم المسح السريع (QR, EAN-13, EAN-8, UPC, Code 128, Code 39, IMEI).
          </p>
        </div>
      </div>
    </div>
  );
};
