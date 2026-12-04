export type BarcodeFormat =
  | 'QR'
  | 'EAN_13'
  | 'EAN_8'
  | 'UPC_A'
  | 'UPC_E'
  | 'CODE_128'
  | 'CODE_39'
  | 'INTERNAL'
  | 'OTHER';

export function detectBarcodeFormat(code: string): BarcodeFormat {
  const trimmed = code.trim();
  if (!trimmed) return 'OTHER';
  if (trimmed.startsWith('PMP-QR-') || trimmed.startsWith('PM-')) return 'INTERNAL';
  if (/^\d{13}$/.test(trimmed)) return 'EAN_13';
  if (/^\d{8}$/.test(trimmed)) return 'EAN_8';
  if (/^\d{12}$/.test(trimmed)) return 'UPC_A';
  if (/^\d{6,7}$/.test(trimmed)) return 'UPC_E';
  if (/^[0-9A-Z\-. $/+%]+$/.test(trimmed) && trimmed.length <= 20) return 'CODE_39';
  if (/^[\x20-\x7E]+$/.test(trimmed)) return 'CODE_128';
  return 'QR';
}

export function isValidIMEI(imei: string): boolean {
  const digits = imei.replace(/\s+/g, '');
  if (!/^\d{15}$/.test(digits)) return false;
  // Luhn checksum verification for 15-digit IMEI
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = parseInt(digits[i], 10);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

export function generateInternalProductCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `PM-${suffix}`;
}
