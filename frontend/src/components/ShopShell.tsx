'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingBag, Menu, X, Globe2, MessageCircle, Instagram, ChevronDown, Package } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useShop } from '@/context/ShopContext';
import type { Locale, MessageKey } from '@/i18n';
import type { CurrencyCode } from '@/types';
import ShopDialogs from './ShopDialogs';
import { RevealObserver, ScrollState } from './Motion';
import NavGlass from './NavGlass';
import CatalogMegaMenu from './CatalogMegaMenu';
import HeaderSearch from './HeaderSearch';
const links: [string, MessageKey][] = [['/', 'home'], ['/catalogue', 'catalogue'], ['/services', 'services'], ['/a-propos', 'about'], ['/contact', 'contact']];
export default function ShopShell({ children }: { children: ReactNode }) {
  const s = useShop();
  const [open, setOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const path = usePathname();
  const waBase = s.config.whatsapp ? 'https://wa.me/' + s.config.whatsapp : 'https://wa.me/21627031500';
  const cartCount = s.cart.reduce((a, b) => a + b.quantity, 0);
  const { open: megaOpen, setOpen: setMegaOpen, trigger: megaTrigger, panel: megaPanel, enter: megaEnter, leave: megaLeave, triggerKey: megaTriggerKey, panelKey: megaPanelKey } = useMegaMenu(path);
  const [mobileCatalog, setMobileCatalog] = useState(false);
  // Close the menus when the route changes (also covers back/forward navigation).
  const [menuPath, setMenuPath] = useState(path);
  if (menuPath !== path) { setMenuPath(path); setOpen(false); setMobileCatalog(false); }
  return <>
    <RevealObserver /><ScrollState />
    <div className="scroll-progress" aria-hidden="true" />
    <a className="skip-link" href="#main">{s.t('skip')}</a>
    <div className="top-bar"><span><span className="status-dot" />IONARA / {s.t('tunisia')} · D17 · Flouci · Wafacash · izi Zitouna · Virement · Solde Ooredoo</span><span>FR · EN · العربية</span></div>
    <header className="site-header">
      <div className="header-row">
        <Link href="/" className="brand brand-mark" aria-label="IONARA"><img className="brand-icon" src="/assets/logo/ionara-icon.png" alt="" width="40" height="40" /><img className="brand-wordmark" src="/assets/logo/ionara-mark.svg" alt="IONARA" width="111" height="46" /></Link>
        <NavGlass label={s.t('menu')} routeKey={path + '|' + s.locale + '|' + (s.user?.role || '')}>
          {links.map(([href, key]) => href === '/catalogue'
            ? <span key={href} className="nav-mega-item" data-nav-item="" data-open={megaOpen ? '' : undefined} ref={megaTrigger} onPointerEnter={megaEnter} onPointerLeave={megaLeave} onKeyDown={megaTriggerKey}>
                <Link href={href} aria-current={path === href ? 'page' : undefined}>{s.t(key)}</Link>
                <button type="button" className="nav-mega-toggle" aria-expanded={megaOpen} aria-controls="catalog-mega" aria-label={s.t('megaToggle')} onClick={() => setMegaOpen(!megaOpen)}><ChevronDown size={15} /></button>
              </span>
            : <Link href={href} key={href} aria-current={path === href ? 'page' : undefined}>{s.t(key)}</Link>)}
          <button type="button" className="nav-track-btn" onClick={() => s.setModal('track')}>{s.t('trackOrderNav')}</button>
          {s.user?.role === 'admin' && <Link href="/admin" aria-current={path === '/admin' ? 'page' : undefined}>{s.t('adminNav')}</Link>}
        </NavGlass>
        <div className="header-controls">
          <HeaderSearch />
          <label className="select-label"><Globe2 size={16} /><span className="sr-only">{s.t('language')}</span><select aria-label={s.t('language')} value={s.locale} onChange={e => s.setLocale(e.target.value as Locale)}><option value="fr">FR</option><option value="en">EN</option><option value="ar">العربية</option></select></label>
          <label><span className="sr-only">{s.t('currency')}</span><select aria-label={s.t('currency')} value={s.currency} onChange={e => s.setCurrency(e.target.value as CurrencyCode)}><option>TND</option><option>EUR</option><option>USD</option></select></label>
          <button className="account-button" onClick={() => s.user ? s.setModal('account') : s.openAuth()}>{s.user ? s.t('account') : s.t('login')}</button>
          {s.user && <Link href="/mes-commandes" className="icon-button orders-button" aria-label={s.t('myOrdersNav')} title={s.t('myOrdersNav')} aria-current={path.startsWith('/mes-commandes') ? 'page' : undefined}><Package size={19} /></Link>}
          <Link href="/panier" className="cart-button icon-button" aria-label={s.t('cart')} aria-current={path === '/panier' ? 'page' : undefined}><ShoppingBag size={20} /><span key={cartCount} className="cart-count" aria-live="polite">{cartCount}</span></Link>
          <button className="mobile-menu icon-button" aria-label={s.t('menu')} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
        </div>
      </div>
      <div className="mega-shell" ref={megaPanel} data-open={megaOpen ? '' : undefined} inert={!megaOpen} onKeyDown={megaPanelKey}>
        <CatalogMegaMenu id="catalog-mega" onNavigate={() => setMegaOpen(false)} onPointerEnter={megaEnter} onPointerLeave={megaLeave} />
      </div>
      {open && <nav className="mobile-nav" aria-label={s.t('menu')}>
        {links.map(([href, key]) => href === '/catalogue'
          ? <div key={href} className="mobile-mega">
              <div className="mobile-mega-row">
                <Link href={href} onClick={() => setOpen(false)}>{s.t(key)}</Link>
                <button type="button" className="icon-button mobile-mega-toggle" aria-expanded={mobileCatalog} aria-controls="catalog-mega-mobile" aria-label={s.t('megaToggle')} onClick={() => setMobileCatalog(!mobileCatalog)}><ChevronDown size={17} /></button>
              </div>
              {mobileCatalog && <CatalogMegaMenu id="catalog-mega-mobile" variant="mobile" onNavigate={() => { setOpen(false); setMobileCatalog(false); }} />}
            </div>
          : <Link href={href} key={href} onClick={() => setOpen(false)}>{s.t(key)}</Link>)}
        {s.user && <Link href="/mes-commandes" onClick={() => setOpen(false)}>{s.t('myOrdersNav')}</Link>}
        <button type="button" className="text-link" onClick={() => { setOpen(false); s.setModal('track'); }}>{s.t('trackOrderNav')}</button>
      </nav>}
    </header>
    <main id="main">{children}</main>
    <footer className="site-footer">
      <div><Link href="/" className="brand brand-mark" aria-label="IONARA"><img src="/assets/logo/ionara-mark.svg" alt="IONARA" width="145" height="60" /></Link><p>{s.t('footerText')}</p></div>
      <nav aria-label={s.t('menu')}>
        {links.slice(1).map(([href, key]) => <Link key={href} href={href}>{s.t(key)}</Link>)}
        <button type="button" className="text-link" onClick={() => s.setModal('track')}>{s.t('trackOrderNav')}</button>
        <Link href="/conditions">{s.t('legalLink')}</Link>
        <Link href="/admin">{s.t('adminNav')}</Link>
      </nav>
      <small>© {new Date().getFullYear()} IONARA. {s.t('rights')}<br />{s.t('trademarkDisclaimer')}</small>
    </footer>
    <aside className="live-support-widget" aria-label={s.t('liveSupport')}>
      {supportOpen && <div className="support-popover">
        <div className="support-head">
          <div>
            <strong>IONARA {s.t('liveSupport')}</strong>
            <span className="support-status"><span className="stock-dot" />{s.t('supportOnline')}</span>
          </div>
          <button type="button" className="icon-button" aria-label={s.t('close')} onClick={() => setSupportOpen(false)}><X size={15} /></button>
        </div>
        <div className="support-topics">
          {(['supportTopicStock', 'supportTopic2fa', 'supportTopicReceipt'] as const).map(topicKey => (
            <a key={topicKey} className="plan-chip" href={waBase + '?text=' + encodeURIComponent('IONARA Support: ' + s.t(topicKey))} target="_blank" rel="noopener noreferrer">
              <span>{s.t(topicKey)}</span>
            </a>
          ))}
        </div>
        <div className="button-row">
          <a className="button primary" href={waBase} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} />WhatsApp</a>
          <a className="button secondary" href={s.config.instagram || 'https://www.instagram.com/ionara_shop/'} target="_blank" rel="noopener noreferrer"><Instagram size={16} />Instagram</a>
        </div>
      </div>}
      <button type="button" className="support-fab" aria-expanded={supportOpen} onClick={() => setSupportOpen(!supportOpen)}>
        <span className="stock-dot" />
        <MessageCircle size={18} />
        <span>{s.t('liveSupport')}</span>
      </button>
    </aside>
    <ShopDialogs />
    {s.toast && <div key={s.toast} className="toast" role="status">{s.toast}</div>}
  </>;
}

// Open/close logic of the desktop Catalogue mega menu: opens on mouse hover (with a short
// intent delay), on click of the chevron, or with ArrowDown; closes on Escape (focus returns to
// the toggle), outside click, focus leaving, route change, or when the pointer leaves both the
// trigger and the panel (with a grace delay so the gap between them can be crossed).
function useMegaMenu(path: string) {
  const [open, setOpenState] = useState(false);
  const trigger = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const setOpen = (value: boolean) => { window.clearTimeout(timer.current); setOpenState(value); };
  const later = (value: boolean, ms: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpenState(value), ms); };
  const enter = (e: ReactPointerEvent) => { if (e.pointerType === 'mouse') later(true, open ? 0 : 110); };
  const leave = (e: ReactPointerEvent) => { if (e.pointerType === 'mouse') later(false, 220); };
  const links = () => Array.from(panel.current?.querySelectorAll<HTMLElement>('a[href]') || []);
  const toggle = () => trigger.current?.querySelector<HTMLElement>('.nav-mega-toggle');
  const focusFirst = () => requestAnimationFrame(() => links()[0]?.focus());
  const triggerKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); focusFirst(); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false); toggle()?.focus(); }
  };
  const panelKey = (e: ReactKeyboardEvent) => {
    const all = links(), i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); toggle()?.focus(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); all[e.key === 'Home' ? 0 : all.length - 1]?.focus(); }
  };
  const [openPath, setOpenPath] = useState(path);
  if (openPath !== path) { setOpenPath(path); setOpenState(false); }
  useEffect(() => {
    if (!open) return;
    const inside = (n: EventTarget | null) => n instanceof Node && (trigger.current?.contains(n) || panel.current?.contains(n));
    const down = (e: PointerEvent) => { if (!inside(e.target)) setOpen(false); };
    const focus = (e: FocusEvent) => { if (!inside(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('focusin', focus);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('focusin', focus); };
  }, [open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { open, setOpen, trigger, panel, enter, leave, triggerKey, panelKey };
}
