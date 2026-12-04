import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export const QRCodeDisplay: React.FC<{ value: string; size?: number }> = ({ value, size = 80 }) => {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    if (!value) return;
    QRCode.toDataURL(value, { width: size * 2, margin: 1 })
      .then(setSrc)
      .catch(() => setSrc(''));
  }, [value, size]);

  if (!src) return <div style={{ width: size, height: size }} className="bg-slate-200 dark:bg-slate-800 rounded" />;
  return <img src={src} alt={value} width={size} height={size} className="rounded border border-slate-200 dark:border-slate-700" />;
};
