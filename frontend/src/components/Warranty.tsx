'use client';
import { useState } from 'react';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { intlLocale } from '@/i18n';
import type { Warranty } from '@/types';

const DAY_MS = 24 * 60 * 60 * 1000;

// Days left on an account's warranty, counted from its delivery. The last 24 hours read "last day".
export function useWarrantyText() {
  const s = useShop();
  const [now] = useState(() => Date.now());
  return (warranty: Warranty) => {
    const left = Math.ceil((new Date(warranty.endsAt).getTime() - now) / DAY_MS);
    const ended = left <= 0;
    const date = new Intl.DateTimeFormat(intlLocale[s.locale], { dateStyle: 'medium' }).format(new Date(warranty.endsAt));
    return {
      ended,
      // A delivery made a moment after the page was opened must not show one day too many.
      short: ended ? s.t('warrantyEnded') : left === 1 ? s.t('warrantyLastDay') : s.t('warrantyDaysLeft').replace('{n}', String(Math.min(left, warranty.days))),
      date: s.t(ended ? 'warrantyEndedOn' : 'warrantyUntil').replace('{date}', date),
    };
  };
}

export function WarrantyBadge({ warranty, withDate }: { warranty: Warranty; withDate?: boolean }) {
  const { ended, short, date } = useWarrantyText()(warranty);
  const Icon = ended ? ShieldOff : ShieldCheck;
  return <p className={'warranty-badge' + (ended ? ' ended' : '')}><Icon size={16} aria-hidden="true" /><strong>{short}</strong>{withDate && <span>{date}</span>}</p>;
}
