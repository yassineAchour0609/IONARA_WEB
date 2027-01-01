'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingCart, Menu, X, Globe2, MessageCircle, Instagram, ChevronDown, Package, PackageSearch, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useShop } from '@/context/ShopContext';
import type { Locale, MessageKey } from '@/i18n';
import type { CurrencyCode } from '@/types';
import ShopDialogs from './ShopDialogs';
import { ScrollState } from './Motion';
import CatalogMegaMenu, { useMegaMenuData } from './CatalogMegaMenu';
import HeaderSearch from './HeaderSearch';
import { NavCatalog, NavCells, NavNotch } from './NavBar';
import TabBar from './TabBar';
import { isLastTap } from './PageTransition';
import { paymentLogo } from '@/lib/paymentLogos';

const infoLinks: [string, MessageKey][] = [['/services', 'services'], ['/a-propos', 'about'], ['/contact', 'contact']];
const FOOTER_PAYMENTS = ['visa', 'mastercard', 'd17', 'flouci', 'wafacash', 'izi', 'virement', 'ooredoo', 'usdt'] as const;

function LocaleControls() {
  const s = useShop();
  return <div className="locale-controls">
    <label className="select-label"><Globe2 size={15} aria-hidden="true" /><span className="sr-only">{s.t('language')}</span>
      <select className="locale-list" aria-label={s.t('language')} value={s.locale} onChange={e => s.setLocale(e.target.value as Locale)}><option value="fr">Français</option><option value="en">English</option><option value="ar">العربية</option></select>
    </label>
    {s.onlinePayment.currencies.length > 1 && <label className="select-label"><span className="sr-only">{s.t('currency')}</span>
      <select aria-label={s.t('currency')} value={s.currency} onChange={e => s.setCurrency(e.target.value as CurrencyCode)}>{s.onlinePayment.currencies.map(c => <option key={c}>{c}</option>)}</select>
    </label>}
  </div>;
}

/** Language (and currency, when there is a choice) in the header of wide screens: an icon over the list (styles/select.css). */
function CompactLocale() {
  const s = useShop();
  return <>
    <label className="nav-locale" title={s.t('language')}><Globe2 size={20} aria-hidden="true" />
      <select className="locale-list" aria-label={s.t('language')} value={s.locale} onChange={e => s.setLocale(e.target.value as Locale)}><option value="fr">Français</option><option value="en">English</option><option value="ar">العربية</option></select>
    </label>
    {s.onlinePayment.currencies.length > 1 && <label className="nav-locale" title={s.t('currency')}><b aria-hidden="true">{s.currency}</b>
      <select aria-label={s.t('currency')} value={s.currency} onChange={e => s.setCurrency(e.target.value as CurrencyCode)}>{s.onlinePayment.currencies.map(c => <option key={c}>{c}</option>)}</select>
    </label>}
  </>;
}

export default function ShopShell({ children }: { children: ReactNode }) {
  const s = useShop();
  const [open, setOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const path = usePathname();
  const waBase = s.config.whatsapp ? 'https://wa.me/' + s.config.whatsapp : 'https://wa.me/21627031500';
  const instagram = s.config.instagram || 'https://www.instagram.com/ionara_shop/';
  const cartCount = s.cart.reduce((a, b) => a + b.quantity, 0);
  const cartAmount = cartCount > 0 && !s.missingPrice ? s.formatPrice(s.total) : '';
  const { categories } = useMegaMenuData();
  const { open: megaOpen, setOpen: setMegaOpen, trigger: megaTrigger, panel: megaPanel, enter: megaEnter, leave: megaLeave, triggerKey: megaTriggerKey, panelKey: megaPanelKey } = useMegaMenu(path);
  const [mobileCatalog, setMobileCatalog] = useState(false);
  // Close the menus when the route changes (also covers back/forward navigation).
  const [menuPath, setMenuPath] = useState(path);
  if (menuPath !== path) { setMenuPath(path); setOpen(false); setMobileCatalog(false); setSupportOpen(false); }
  const isAdmin = s.user?.role === 'admin';
  const closeMobile = () => setOpen(false);

  return <>
    <ScrollState />
    <a className="skip-link" href="#main">{s.t('skip')}</a>
    <header className="site-header">
      <NavNotch />
      <nav className="container header-row" aria-label={s.t('mainNav')}>
        <div className="nav-side nav-start">
          <button type="button" className="mobile-menu icon-button" aria-label={s.t('menu')} aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)}>{open ? <X size={22} /> : <Menu size={22} />}</button>
          <HeaderSearch />
          <NavCatalog open={megaOpen} setOpen={setMegaOpen} trigger={megaTrigger} onEnter={megaEnter} onLeave={megaLeave} onKey={megaTriggerKey} />
          <NavCells side="start" />
        </div>
        <Link href="/" className="brand" aria-label="IONARA"><img src="/assets/logo/ionara-mark.svg" alt="IONARA" width="111" height="46" /></Link>
        <div className="nav-side nav-end">
          <NavCells side="end" />
          <div className="header-actions">
            <CompactLocale />
            {s.user
              ? <Link href="/mes-commandes" className="icon-button orders-button" aria-label={s.t('myOrdersNav')} title={s.t('myOrdersNav')} aria-current={path.startsWith('/mes-commandes') ? 'page' : undefined}><Package size={21} aria-hidden="true" /></Link>
              : <button type="button" className="icon-button orders-button" aria-label={s.t('trackOrderNav')} title={s.t('trackOrderNav')} onClick={() => s.setModal('track')}><PackageSearch size={21} aria-hidden="true" /></button>}
            <button type="button" className="icon-button account-button" aria-label={s.t(s.user ? 'account' : 'login')} title={s.t(s.user ? 'account' : 'login')} onClick={() => s.user ? s.setModal('account') : s.openAuth()}><UserRound size={21} aria-hidden="true" /></button>
            <Link href="/panier" className="cart-button icon-button" aria-label={cartCount > 0 ? s.t('cart') + ' (' + cartCount + ')' + (cartAmount && ', ' + cartAmount) : s.t('cart')} title={s.t('cart')} aria-current={path === '/panier' ? 'page' : undefined}><ShoppingCart size={20} aria-hidden="true" />{cartCount > 0 && <span key={cartCount} className="cart-count" aria-hidden="true">{cartCount}</span>}<strong className="cart-amount">{cartAmount || s.t('cart')}</strong></Link>
          </div>
        </div>
      </nav>

      <div className="mega-shell" ref={megaPanel} data-open={megaOpen ? '' : undefined} inert={!megaOpen} onKeyDown={megaPanelKey}>
        <CatalogMegaMenu id="catalog-mega" onNavigate={() => setMegaOpen(false)} onPointerEnter={megaEnter} onPointerLeave={megaLeave} />
      </div>

      {open && <nav id="mobile-nav" className="mobile-nav" aria-label={s.t('menu')}>
        <div className="container mobile-nav-inner">
          <Link href="/" onClick={closeMobile} aria-current={path === '/' ? 'page' : undefined}>{s.t('home')}</Link>
          <div className="mobile-mega">
            <div className="mobile-mega-row">
              <Link href="/catalogue" onClick={closeMobile} aria-current={path === '/catalogue' ? 'page' : undefined}>{s.t('catalogue')}</Link>
              <button type="button" className="icon-button mobile-mega-toggle" aria-expanded={mobileCatalog} aria-controls="catalog-mega-mobile" aria-label={s.t('megaToggle')} onClick={() => setMobileCatalog(!mobileCatalog)}><ChevronDown size={18} /></button>
            </div>
            {mobileCatalog && <CatalogMegaMenu id="catalog-mega-mobile" variant="mobile" onNavigate={() => { setOpen(false); setMobileCatalog(false); }} />}
          </div>
          <Link href="/#packs" onClick={closeMobile}>{s.t('megaDealsTitle')}</Link>
          <button type="button" onClick={() => { setOpen(false); if (s.user) s.setModal('account'); else s.openAuth(); }}>{s.user ? s.t('account') : s.t('login')}</button>
          {s.user && <Link href="/mes-commandes" onClick={closeMobile}>{s.t('myOrdersNav')}</Link>}
          <button type="button" onClick={() => { setOpen(false); s.setModal('track'); }}>{s.t('trackOrderNav')}</button>
          {infoLinks.map(([href, key]) => <Link key={href} href={href} onClick={closeMobile}>{s.t(key)}</Link>)}
          {isAdmin && <Link href="/admin" onClick={closeMobile}>{s.t('adminNav')}</Link>}
          <LocaleControls />
        </div>
      </nav>}
    </header>

    <main id="main">{children}</main>

    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Link href="/" className="brand" aria-label="IONARA"><img src="/assets/logo/ionara-mark.svg" alt="IONARA" width="111" height="46" /></Link>
          <p>{s.t('footerText')}</p>
          <div className="footer-social">
            <a className="icon-button" href={waBase} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><MessageCircle size={18} /></a>
            <a className="icon-button" href={instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><Instagram size={18} /></a>
          </div>
        </div>
        <nav className="footer-col" aria-labelledby="footer-shop">
          <h2 id="footer-shop">{s.t('footerShop')}</h2>
          <ul>
            <li><Link href="/catalogue">{s.t('all')}</Link></li>
            {categories.map(({ key }) => <li key={key}><Link href={'/catalogue?category=' + key}>{s.t(key)}</Link></li>)}
            <li><Link href="/#packs">{s.t('megaDealsTitle')}</Link></li>
          </ul>
        </nav>
        <nav className="footer-col" aria-labelledby="footer-help">
          <h2 id="footer-help">{s.t('footerHelp')}</h2>
          <ul>
            <li><button type="button" className="link-button" onClick={() => s.setModal('track')}>{s.t('trackOrderNav')}</button></li>
            <li><Link href="/mes-commandes">{s.t('myOrdersNav')}</Link></li>
            <li><Link href="/guides">{s.t('guidesTitle')}</Link></li>
            <li><Link href="/#faq">{s.t('faq')}</Link></li>
            <li><Link href="/contact">{s.t('contact')}</Link></li>
          </ul>
        </nav>
        <nav className="footer-col" aria-labelledby="footer-company">
          <h2 id="footer-company">IONARA</h2>
          <ul>
            <li><Link href="/a-propos">{s.t('about')}</Link></li>
            <li><Link href="/services">{s.t('services')}</Link></li>
            <li><Link href="/conditions">{s.t('legalLink')}</Link></li>
            <li><Link href="/admin">{s.t('adminNav')}</Link></li>
          </ul>
        </nav>
      </div>
      <div className="container footer-pay">
        <span>{s.t('acceptedPayments')}</span>
        <ul className="pay-logos">{FOOTER_PAYMENTS.filter(k => k === 'usdt' ? s.onlinePayment.crypto : (k !== 'visa' && k !== 'mastercard') || s.onlinePayment.enabled).map(k => <li key={k}><img src={paymentLogo(k)} alt={k} width="40" height="26" loading="lazy" /></li>)}</ul>
      </div>
      <div className="container footer-bottom">
        <small>© {new Date().getFullYear()} IONARA. {s.t('rights')}</small>
        <small>{s.t('trademarkDisclaimer')}</small>
      </div>
      <div className="footer-wordmark" aria-hidden="true">IONARA</div>
    </footer>

    <aside className="support" aria-label={s.t('liveSupport')}>
      {supportOpen && <div className="support-popover" id="support-popover">
        <div className="support-head">
          <div>
            <strong>{s.t('supportTitle')}</strong>
            <span className="support-status"><span className="status-dot" aria-hidden="true" />{s.t('supportOnline')}</span>
          </div>
          <button type="button" className="icon-button" aria-label={s.t('close')} onClick={() => setSupportOpen(false)}><X size={16} /></button>
        </div>
        <ul className="support-topics">
          {(['supportTopicStock', 'supportTopic2fa', 'supportTopicReceipt'] as const).map(topicKey => <li key={topicKey}>
            <a href={waBase + '?text=' + encodeURIComponent('IONARA Support: ' + s.t(topicKey))} target="_blank" rel="noopener noreferrer">{s.t(topicKey)}</a>
          </li>)}
        </ul>
        <div className="button-row">
          <a className="button primary" href={waBase} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} />WhatsApp</a>
          <a className="button secondary" href={instagram} target="_blank" rel="noopener noreferrer"><Instagram size={16} />Instagram</a>
        </div>
      </div>}
      <button type="button" className="support-fab" aria-expanded={supportOpen} aria-controls="support-popover" aria-label={s.t('liveSupport')} onClick={() => setSupportOpen(!supportOpen)}>{supportOpen ? <X size={22} /> : <MessageCircle size={22} />}</button>
    </aside>
    <TabBar />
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
  const enter = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    // The page transition lifted off a pointer that has not moved since its click: not an intent to open the menu.
    if (!open && isLastTap(e.clientX, e.clientY)) return;
    later(true, open ? 0 : 110);
  };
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
