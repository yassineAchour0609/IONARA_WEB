'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, type KeyboardEventHandler, type PointerEventHandler, type RefObject } from 'react';
import { BadgePercent, ChevronDown, LayoutGrid } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { useMegaMenuData } from './CatalogMegaMenu';

type Props = {
  menuOpen: boolean;
  setMenuOpen: (value: boolean) => void;
  menuTrigger: RefObject<HTMLSpanElement | null>;
  onMenuEnter: PointerEventHandler;
  onMenuLeave: PointerEventHandler;
  onMenuKey: KeyboardEventHandler;
};

/**
 * Main navigation of wide screens. A light runs under the categories: it follows the pointer and the
 * keyboard, then comes back to the category being visited (also the category of an open product).
 */
export default function NavBar({ menuOpen, setMenuOpen, menuTrigger, onMenuEnter, onMenuLeave, onMenuKey }: Props) {
  const s = useShop();
  const path = usePathname();
  const wanted = useSearchParams().get('category');
  const { categories } = useMegaMenuData();
  const onCatalog = path === '/catalogue';
  const current = onCatalog ? wanted : path.startsWith('/produit/') ? s.catalog.find(p => path === '/produit/' + p.slug)?.category : null;
  const listed = categories.some(c => c.key === current);

  const list = useRef<HTMLUListElement>(null);
  const light = useRef<HTMLLIElement>(null);
  const shine = useCallback((link: Element | null | undefined) => {
    const box = list.current, el = light.current;
    if (!box || !el) return;
    if (!link) { delete el.dataset.on; return; }
    const area = box.getBoundingClientRect(), target = link.getBoundingClientRect();
    el.style.setProperty('--left', target.left - area.left + 'px');
    el.style.setProperty('--right', area.right - target.right + 'px');
    // Appears in place, and only slides once it is visible.
    if (!('on' in el.dataset)) { void el.offsetWidth; el.dataset.on = ''; }
  }, []);
  const rest = useCallback(() => {
    const box = list.current;
    shine(box?.querySelector('a:focus-visible') ?? box?.querySelector('a[aria-current]'));
  }, [shine]);

  useEffect(() => {
    rest();
    const box = list.current;
    if (!box) return;
    // The links change width with the language, the font and the size of the window.
    const observer = new ResizeObserver(rest);
    observer.observe(box);
    return () => observer.disconnect();
  }, [rest, current, categories.length, s.locale]);

  return <nav className="nav-bar" aria-label={s.t('mainNav')}>
    <div className="container nav-row">
      <span className="nav-mega-item" data-open={menuOpen ? '' : undefined} ref={menuTrigger} onPointerEnter={onMenuEnter} onPointerLeave={onMenuLeave} onKeyDown={onMenuKey}>
        <Link href="/catalogue" aria-current={onCatalog && !listed ? 'page' : undefined}><LayoutGrid size={17} aria-hidden="true" />{s.t('catalogue')}</Link>
        <button type="button" className="nav-mega-toggle" aria-expanded={menuOpen} aria-controls="catalog-mega" aria-label={s.t('megaToggle')} onClick={() => setMenuOpen(!menuOpen)}><ChevronDown size={16} /></button>
      </span>
      <ul className="nav-categories" ref={list}
        onPointerOver={e => { if (e.pointerType === 'mouse') shine((e.target as Element).closest('a')); }}
        onPointerLeave={rest} onFocus={e => shine(e.target as Element)} onBlur={rest}>
        <li className="nav-light" ref={light} aria-hidden="true" />
        {categories.map(({ key, icon: Icon, hue }) => <li key={key} style={hue}>
          <Link href={'/catalogue?category=' + key} aria-current={current === key ? (onCatalog ? 'page' : 'true') : undefined}><Icon size={17} aria-hidden="true" />{s.t(key)}</Link>
        </li>)}
      </ul>
      <Link href="/#packs" className="nav-deal"><BadgePercent size={17} aria-hidden="true" />{s.t('megaDealsTitle')}</Link>
    </div>
  </nav>;
}
