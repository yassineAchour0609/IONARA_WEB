'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { KeyboardEventHandler, PointerEventHandler, RefObject } from 'react';
import { ChevronDown, LayoutGrid } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import type { MessageKey } from '@/i18n';
import { useMegaMenuData } from './CatalogMegaMenu';

// Shorter names for the bar, where every letter counts.
const shortNames: Partial<Record<MessageKey, MessageKey>> = { steam: 'navAccounts', currencies: 'navCredits' };
/** Categories the bar has room for. Above that, preorders are left to the catalogue menu. */
const ROOM = 5;

function useNavigation() {
  const s = useShop();
  const path = usePathname();
  const wanted = useSearchParams().get('category');
  const { categories } = useMegaMenuData();
  const onCatalog = path === '/catalogue';
  const listed = categories.length > ROOM ? categories.filter(c => c.key !== 'preorder') : categories;
  // The category of the catalogue, or of the product being read.
  const current = onCatalog ? wanted : path.startsWith('/produit/') ? s.catalog.find(p => path === '/produit/' + p.slug)?.category : null;
  const cells = [
    ...listed.map(({ key }) => ({ href: '/catalogue?category=' + key, label: s.t(shortNames[key] ?? key), current: key === current, deal: false })),
    { href: '/#packs', label: s.t('navDeals'), current: false, deal: true },
  ];
  const middle = Math.ceil(cells.length / 2);
  return { onCatalog, elsewhere: onCatalog && !cells.some(c => c.current), start: cells.slice(0, middle), end: cells.slice(middle) };
}

/** Half of the categories: they sit on each side of the logo. */
export function NavCells({ side }: { side: 'start' | 'end' }) {
  const { onCatalog, [side]: cells } = useNavigation();
  return <ul className="nav-cells">
    {cells.map(({ href, label, current, deal }) => <li key={href}>
      <Link href={href} className={'nav-cell' + (deal ? ' deal' : '')} aria-current={current ? (onCatalog ? 'page' : 'true') : undefined}><span>{label}</span></Link>
    </li>)}
  </ul>;
}

type MenuProps = {
  open: boolean;
  setOpen: (value: boolean) => void;
  trigger: RefObject<HTMLSpanElement | null>;
  onEnter: PointerEventHandler;
  onLeave: PointerEventHandler;
  onKey: KeyboardEventHandler;
};

/** The whole catalogue: a link to its page, and the button that opens its menu. */
export function NavCatalog({ open, setOpen, trigger, onEnter, onLeave, onKey }: MenuProps) {
  const s = useShop();
  const { elsewhere } = useNavigation();
  return <span className="nav-mega-item" data-open={open ? '' : undefined} ref={trigger} onPointerEnter={onEnter} onPointerLeave={onLeave} onKeyDown={onKey}>
    <Link href="/catalogue" aria-label={s.t('catalogue')} title={s.t('catalogue')} aria-current={elsewhere ? 'page' : undefined}><LayoutGrid size={20} aria-hidden="true" /></Link>
    <button type="button" className="nav-mega-toggle" aria-expanded={open} aria-controls="catalog-mega" aria-label={s.t('megaToggle')} onClick={() => setOpen(!open)}><ChevronDown size={15} /></button>
  </span>;
}

/** The notch that holds the logo, hanging under the bar. It slides behind the bar once the page scrolls.
    Its line starts and ends flat, on 12 units each side, so it joins the line of the bar without a step. */
export function NavNotch() {
  return <svg className="nav-notch" viewBox="0 0 352 38" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="nav-notch-line" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#6d6cff" /><stop offset="0.5" stopColor="#c07bff" /><stop offset="1" stopColor="#ff5ec4" /></linearGradient>
      <linearGradient id="nav-notch-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#11101f" /><stop offset="1" stopColor="#17142e" /></linearGradient>
    </defs>
    <path d="M12 0H340V1L304 36H48L12 1Z" fill="url(#nav-notch-fill)" />
    <path d="M0 1H12L48 36H304L340 1H352" fill="none" stroke="url(#nav-notch-line)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
  </svg>;
}
