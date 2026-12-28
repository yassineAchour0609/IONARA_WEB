import type { Locale } from '@/i18n';
import type { Product } from '@/types';
import { regionName } from './regions';

// Amounts and regions a stock code can be for, as "amount:region". Empty when the product leaves no choice:
// its codes then need no amount. Same rule as variantOf in backend/models/Account.js.
export function stockVariants(product: Product | undefined, locale: Locale): { value: string; label: string }[] {
  const plans = (product?.plans?.length || 0) > 1 ? product!.plans! : null;
  const regions = (product?.regions?.length || 0) > 1 ? product!.regions! : null;
  if (!plans && !regions) return [];
  return (plans || [null]).flatMap(plan => {
    const sold = regions ? regions.filter(r => !plan?.region || plan.region === r.id) : [null];
    return sold.map(region => ({
      value: `${plan?.id || ''}:${region?.id || ''}`,
      label: [plan?.label, region && regionName(region, locale)].filter(Boolean).join(' · '),
    }));
  });
}

// Amount and region of a code, in words ('' when it has none).
export function variantLabel(product: Product | undefined, planId = '', region = '', locale: Locale): string {
  const plan = product?.plans?.find(pl => pl.id === planId);
  const known = product?.regions?.find(r => r.id === region);
  return [plan?.label || planId, known ? regionName(known, locale) : region].filter(Boolean).join(' · ');
}
