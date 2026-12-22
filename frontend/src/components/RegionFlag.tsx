import { Globe } from 'lucide-react';
import { flagSrc } from '@/lib/regions';

export function RegionFlag({ flag }: { flag?: string }) {
  const src = flagSrc(flag);
  if (src) return <img className="region-flag" src={src} alt="" width="20" height="15" />;
  if (!flag || flag === '🌍') return <Globe className="region-flag" size={16} aria-hidden="true" />;
  return <span className="region-flag" aria-hidden="true">{flag}</span>;
}
