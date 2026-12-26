'use client';
import { useSyncExternalStore } from 'react';
import { Timer } from 'lucide-react';
import { useShop } from '@/context/ShopContext';

// One clock shared by every countdown on the page. During the server render the time is unknown (0).
let now = 0;
let interval: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  interval ||= setInterval(() => { now = Date.now(); listeners.forEach(notify => notify()); }, 1000);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { clearInterval(interval); interval = undefined; now = 0; }
  };
}
const useNow = () => useSyncExternalStore(subscribe, () => now ||= Date.now(), () => 0);

const two = (n: number) => String(n).padStart(2, '0');

// Time left before a flash sale ends. ShopContext reloads the catalog at the end, which brings the normal price back.
export function Countdown({ endsAt, compact = false }: { endsAt: string; compact?: boolean }) {
  const s = useShop();
  const time = useNow();
  const left = Math.max(0, Math.floor((new Date(endsAt).getTime() - time) / 1000));
  const days = Math.floor(left / 86400);
  const clock = [Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60].map(two).join(':');
  return <span className={compact ? 'countdown compact' : 'countdown'} role="timer" aria-label={s.t('saleEndsIn')}>
    <Timer size={compact ? 13 : 16} aria-hidden="true" />
    {!compact && <span>{s.t('saleEndsIn')}</span>}
    <strong>{time ? <>{days > 0 && <span>{days} {s.t('dayShort')} </span>}<bdi dir="ltr">{clock}</bdi></> : '--:--:--'}</strong>
  </span>;
}

// Normal price crossed out next to a sale price; nothing when there is no sale.
export function OldPrice({ value }: { value: number | null | undefined }) {
  const s = useShop();
  if (typeof value !== 'number' || value <= 0) return null;
  return <del className="strike-price"><span className="sr-only">{s.t('originalPrice')}: </span>{s.formatPrice(value)}</del>;
}
