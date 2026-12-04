import { LanguageCode } from '../types/database';

export function formatMAD(amount: number, lang: LanguageCode = 'fr'): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const locale = lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-MA' : 'fr-MA';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'MAD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}
