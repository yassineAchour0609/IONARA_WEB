import type { Locale } from '@/i18n';
import type { Product, ProductRegion } from '@/types';

// Regions offered as one-click choices in the admin panel. The label saved with the product is the French one;
// the shop shows it in the visitor's language as long as the admin has not rewritten it.
export const REGION_PRESETS: { id: string; flag: string; names: Record<Locale, string> }[] = [
  { id: 'us', flag: '🇺🇸', names: { fr: 'États-Unis', en: 'United States', ar: 'الولايات المتحدة' } },
  { id: 'fr', flag: '🇫🇷', names: { fr: 'France', en: 'France', ar: 'فرنسا' } },
  { id: 'eu', flag: '🇪🇺', names: { fr: 'Europe', en: 'Europe', ar: 'أوروبا' } },
  { id: 'global', flag: '🌍', names: { fr: 'Global', en: 'Global', ar: 'عالمي' } },
  { id: 'de', flag: '🇩🇪', names: { fr: 'Allemagne', en: 'Germany', ar: 'ألمانيا' } },
  { id: 'it', flag: '🇮🇹', names: { fr: 'Italie', en: 'Italy', ar: 'إيطاليا' } },
  { id: 'es', flag: '🇪🇸', names: { fr: 'Espagne', en: 'Spain', ar: 'إسبانيا' } },
  { id: 'be', flag: '🇧🇪', names: { fr: 'Belgique', en: 'Belgium', ar: 'بلجيكا' } },
  { id: 'uk', flag: '🇬🇧', names: { fr: 'Royaume-Uni', en: 'United Kingdom', ar: 'المملكة المتحدة' } },
  { id: 'tr', flag: '🇹🇷', names: { fr: 'Turquie', en: 'Turkey', ar: 'تركيا' } },
  { id: 'ae', flag: '🇦🇪', names: { fr: 'Émirats arabes unis', en: 'United Arab Emirates', ar: 'الإمارات' } },
  { id: 'sa', flag: '🇸🇦', names: { fr: 'Arabie saoudite', en: 'Saudi Arabia', ar: 'السعودية' } },
  { id: 'ca', flag: '🇨🇦', names: { fr: 'Canada', en: 'Canada', ar: 'كندا' } },
];

export function regionName(region: ProductRegion, locale: Locale): string {
  const preset = REGION_PRESETS.find(p => p.id === region.id);
  return preset && preset.names.fr === region.label ? preset.names[locale] : region.label;
}

// Amounts sold for a region: its own ones and those that are not tied to any region.
export const plansFor = (product: Product, region: string) => (product.plans || []).filter(pl => !pl.region || pl.region === region);

const FLAG_FILES = new Set(['us', 'fr', 'eu', 'gb', 'de', 'it', 'es', 'be', 'tr', 'ae', 'sa', 'ca']);
// Windows browsers show flag emojis as two letters, so known flags are drawn from /assets/flags.
export function flagSrc(flag?: string): string | null {
  const letters = [...(flag || '')].map(c => c.codePointAt(0)! - 0x1f1e6);
  if (letters.length !== 2 || letters.some(n => n < 0 || n > 25)) return null;
  const code = letters.map(n => String.fromCharCode(97 + n)).join('');
  return FLAG_FILES.has(code) ? `/assets/flags/${code}.svg` : null;
}
