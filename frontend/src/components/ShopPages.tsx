'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type TouchEvent as ReactTouchEvent } from 'react';
import { ArrowRight, Search, Gamepad2, CreditCard, MessageCircle, Instagram, Mail, PackagePlus, Check, Zap, Wallet, Headset, PackageCheck, Pause, Play, Heart, Library, Gift, Layers3, Coins, ChevronLeft, ChevronRight, Sparkles, Percent } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { ProductCard } from './ProductCard';
import { PageHero } from './PageHero';
import { oldPrice, platformIcon, priceLabel, useMegaMenuData } from './CatalogMegaMenu';
import type { MessageKey } from '@/i18n';
import type { Product } from '@/types';
import { matchesSearch } from '@/lib/search';
import { coverSrc } from '@/lib/covers';
import { useTint } from '@/lib/useTint';
import { formatCount } from './GameLibrary';
import { Countdown, OldPrice } from './Price';

const categories: MessageKey[] = ['all', 'onSale', 'steam', 'preorder', 'nouveautes', 'passes', 'currencies', 'giftcards', 'favorites'];
const topUpCategories = ['giftcards', 'currencies'];
const sold = (p: Product) => p.soldCount ?? 0;

function useReducedMotion() {
  return useSyncExternalStore(
    notify => { const query = window.matchMedia('(prefers-reduced-motion: reduce)'); query.addEventListener('change', notify); return () => query.removeEventListener('change', notify); },
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );
}

function SectionHeading({ title, href, id, children }: { title: string; href?: string; id?: string; children?: ReactNode }) {
  const s = useShop();
  return <div className="section-heading">
    <h2 id={id}>{title}</h2>
    <div className="section-tools">
      {children}
      {href && <Link className="text-link" href={href}>{s.t('seeAll')}<ArrowRight size={16} className="flip-rtl" aria-hidden="true" /></Link>}
    </div>
  </div>;
}

// A horizontal row of product cards that scrolls by whole cards (scroll snap), with previous/next buttons.
function Shelf({ title, href, products, children }: { title: string; href: string; products: Product[]; children?: ReactNode }) {
  const s = useShop();
  const rail = useRef<HTMLDivElement>(null);
  if (!products.length) return null;
  const move = (dir: 1 | -1) => {
    const el = rail.current; if (!el) return;
    const rtl = getComputedStyle(el).direction === 'rtl' ? -1 : 1;
    el.scrollBy({ left: dir * rtl * el.clientWidth * 0.85, behavior: 'smooth' });
  };
  return <section className="container section shelf">
    <SectionHeading title={title} href={href}>
      {children}
      <span className="rail-buttons">
        <button type="button" className="icon-button rail-button" aria-label={s.t('railPrev')} onClick={() => move(-1)}><ChevronLeft size={18} className="flip-rtl" /></button>
        <button type="button" className="icon-button rail-button" aria-label={s.t('railNext')} onClick={() => move(1)}><ChevronRight size={18} className="flip-rtl" /></button>
      </span>
    </SectionHeading>
    <div className="product-rail" ref={rail} style={{ '--count': products.length } as CSSProperties}>{products.map(p => <ProductCard key={p.slug} product={p} />)}</div>
  </section>;
}

// Endless band of the platforms the shop sells for. The list is doubled so the loop has no seam;
// the copy is hidden from assistive technology.
const PLATFORMS = [['steam', 'Steam'], ['playstation', 'PlayStation'], ['xbox', 'Xbox'], ['epic', 'Epic Games'], ['rockstar', 'Rockstar'], ['ea', 'EA'], ['riot', 'Riot Games'], ['roblox', 'Roblox'], ['google-play', 'Google Play']] as const;
function PlatformMarquee() {
  const s = useShop();
  const row = (hidden: boolean) => <ul className="marquee-row" aria-hidden={hidden || undefined}>
    {PLATFORMS.map(([icon, name]) => <li key={icon}><img src={`/assets/platforms/${icon}.svg`} alt="" width="22" height="22" /><span>{name}</span></li>)}
  </ul>;
  return <section className="platform-marquee" aria-label={s.t('platformsAvailable')}>
    <p className="marquee-label">{s.t('platformsAvailable')}</p>
    <div className="marquee-track">{row(false)}{row(true)}</div>
  </section>;
}

/* ---------- Home: featured products ---------- */
// Advances when the progress line under the active thumbnail finishes its CSS animation, so hovering,
// focusing or pausing the carousel simply pauses that animation. No auto-advance with reduced motion.
function Spotlight({ products }: { products: Product[] }) {
  const s = useShop();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduce = useReducedMotion();
  const count = products.length;
  const product = products[index % count];
  const auto = count > 1 && !reduce;
  const cover = useRef<HTMLImageElement>(null);
  const tint = useTint(product.image, cover);
  const title = s.title(product);
  const href = '/produit/' + product.slug;
  const fav = s.favorites.includes(product.slug);
  const icon = platformIcon(product.platform);
  const behind = count > 1 ? [products[(index + 1) % count], products[(index + 2) % count]].filter(p => p.slug !== product.slug) : [];
  // Phones: a horizontal swipe changes the product; a vertical one keeps scrolling the page.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipeStart = (e: ReactTouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const swipeEnd = (e: ReactTouchEvent) => {
    const from = touch.current; touch.current = null;
    if (!from || count < 2) return;
    const dx = e.changedTouches[0].clientX - from.x, dy = e.changedTouches[0].clientY - from.y;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const forward = (dx < 0) !== (s.locale === 'ar');
    setIndex((index + (forward ? 1 : count - 1)) % count);
  };
  return <section onTouchStart={swipeStart} onTouchEnd={swipeEnd} className={'spotlight' + (paused ? ' is-paused' : '')} aria-roledescription="carousel" aria-label={s.t('heroSlides')} style={{ '--tint': tint } as CSSProperties}>
    <div className="spotlight-backdrop" aria-hidden="true"><img key={product.slug} src={coverSrc(product.image)} alt="" width="480" height="600" /></div>
    <div className="spotlight-slide" key={product.slug} aria-live={auto && !paused ? 'off' : 'polite'}>
      <div className="spotlight-copy">
        <p className="spotlight-flag"><Sparkles size={14} aria-hidden="true" />{s.t('featuredNow')}</p>
        <p className="spotlight-meta">{icon && <img src={icon} alt="" width="16" height="16" />}<span>{product.platform}</span><span aria-hidden="true">·</span><span>{s.t(product.category as MessageKey)}</span></p>
        <h2 className="spotlight-title"><Link href={href}>{title}</Link></h2>
        <p className="spotlight-desc">{s.description(product)}</p>
        <div className="spotlight-prices"><p className="spotlight-price">{priceLabel(s, product)}</p><OldPrice value={oldPrice(s, product)} />{product.sale?.endsAt && <Countdown endsAt={product.sale.endsAt} />}</div>
        <div className="button-row">
          <Link href={href} className="button primary button-lg">{s.t('details')}</Link>
          <button type="button" className={'button secondary button-lg fav-toggle' + (fav ? ' active' : '')} aria-pressed={fav} onClick={() => s.toggleFavorite(product.slug)}><Heart size={18} fill={fav ? 'currentColor' : 'none'} aria-hidden="true" /><span className="fav-label">{s.t('favorites')}</span></button>
        </div>
      </div>
      <div className="spotlight-stage" aria-hidden="true">
        {behind.map((p, i) => <img key={p.slug} className={'spotlight-ghost ghost-' + (i + 1)} src={coverSrc(p.image)} alt="" width="480" height="600" />)}
        <Link href={href} className="spotlight-cover" tabIndex={-1}>
          <img ref={cover} src={coverSrc(product.image)} alt="" width="480" height="600" fetchPriority="high" />
        </Link>
      </div>
    </div>
    {count > 1 && <div className="spotlight-nav">
      <div className="spotlight-thumbs">
        {products.map((p, i) => <button key={p.slug} type="button" className={'spotlight-thumb' + (i === index ? ' active' : '')} aria-label={s.title(p)} aria-current={i === index ? 'true' : undefined} onClick={() => setIndex(i)}>
          <img src={coverSrc(p.image)} alt="" width="48" height="60" />
          {i === index && auto && <span className="spotlight-progress" onAnimationEnd={() => setIndex((index + 1) % count)} />}
        </button>)}
      </div>
      {auto && <button type="button" className="icon-button spotlight-pause" aria-label={s.t(paused ? 'playSlides' : 'pauseSlides')} onClick={() => setPaused(!paused)}>{paused ? <Play size={16} /> : <Pause size={16} />}</button>}
    </div>}
  </section>;
}

const bundleEligible = (p: Product) => (p.category === 'steam' || p.category === 'nouveautes') && p.active !== false && !p.plans?.length;

function PromoTiles() {
  const s = useShop();
  // The product with the biggest game list (shared account, pack) gets the library tile.
  const pack = [...s.catalog].filter(p => p.active !== false && (p.libraryCount || 0) > 0).sort((a, b) => (b.libraryCount || 0) - (a.libraryCount || 0))[0];
  // Three covers of games that can go in a custom bundle, fanned out on the deals tile.
  const eligible = s.catalog.filter(bundleEligible);
  const dealCovers = eligible.filter(p => p.slug !== pack?.slug).slice(0, 3);
  if (!pack && eligible.length < 3) return null;
  return <div className={'promo-tiles' + (pack && eligible.length >= 3 ? '' : ' solo')}>
    {pack && <article className="promo-tile">
      <div className="promo-copy">
        <p className="promo-kicker"><Library size={15} aria-hidden="true" />{pack.platform} · {s.t('libraryGamesCount').replace('{n}', formatCount(pack.libraryCount || 0, s.locale))}</p>
        <h2><Link href={'/produit/' + pack.slug}>{s.title(pack)}</Link></h2>
        <p>{s.t('libraryTileText')}</p>
      </div>
      <img className="promo-art" src={coverSrc(pack.image)} alt="" width="84" height="105" />
      <button type="button" className="button secondary small promo-action" onClick={() => s.openLibrary(pack.slug)}>{s.t('library')}</button>
    </article>}
    {eligible.length >= 3 && <article className="promo-tile promo-deals">
      <div className="promo-copy">
        <p className="promo-kicker"><Percent size={15} aria-hidden="true" />{s.t('megaDealsBadge')}</p>
        <h2>{s.t('megaDealsTitle')}</h2>
        <p>{s.t('dealsTileText')}</p>
      </div>
      <div className="deal-art" aria-hidden="true">
        {dealCovers.map((p, i) => <img key={p.slug} className={'deal-cover deal-cover-' + (i + 1)} src={coverSrc(p.image)} alt="" width="64" height="80" />)}
        <span className="deal-badge"><small>{s.t('dealsUpTo')}</small><bdi dir="ltr">−25 %</bdi></span>
      </div>
      <a className="button primary small promo-action" href="#packs"><PackagePlus size={16} aria-hidden="true" />{s.t('dealsTileCta')}</a>
    </article>}
  </div>;
}

function TrustStrip() {
  const s = useShop();
  const items = [['trustFast', 'trustFastDesc', Zap], ['trustLocal', 'trustLocalDesc', Wallet], ['trustSupport', 'trustSupportDesc', Headset], ['trustTrack', 'trustTrackDesc', PackageCheck]] as const;
  return <section className="container trust-strip" aria-label={s.t('whyIonara')}>
    <ul>{items.map(([title, desc, Icon]) => <li key={title}><span className="trust-icon"><Icon size={20} aria-hidden="true" /></span><div><strong>{s.t(title)}</strong><p>{s.t(desc)}</p></div></li>)}</ul>
  </section>;
}

// Each category shows covers of its own products, so the tile says what is inside at a glance.
function CategoryTiles() {
  const s = useShop();
  const { categories: cats } = useMegaMenuData();
  if (!cats.length) return null;
  return <section className="container section">
    <SectionHeading title={s.t('shopByCategory')} href="/catalogue" />
    <ul className="category-tiles">{cats.map(({ key, icon: Icon, count }) => <li key={key}>
      <Link href={'/catalogue?category=' + key} className="category-tile" data-cat={key}>
        <span className="category-icon"><Icon size={22} aria-hidden="true" /></span>
        <span className="category-text"><strong>{s.t(key)}</strong><small>{count} {s.t(count === 1 ? 'productLabel' : 'productsLabel')}</small></span>
        <span className="category-covers" aria-hidden="true">{s.catalog.filter(p => p.active !== false && p.category === key).slice(0, 3).map(p => <img key={p.slug} src={coverSrc(p.image)} alt="" width="96" height="120" loading="lazy" />)}</span>
        <ArrowRight size={16} className="category-arrow flip-rtl" aria-hidden="true" />
      </Link>
    </li>)}</ul>
  </section>;
}

function BundleBuilder() {
  const s = useShop();
  const [tier, setTier] = useState<3 | 5>(3);
  const [selected, setSelected] = useState<string[]>([]);
  const eligible = s.catalog.filter(bundleEligible);
  const rate = tier === 5 ? 0.25 : 0.15;
  const rawTotal = selected.reduce((sum, slug) => sum + (eligible.find(p => p.slug === slug)?.prices[s.currency] || 0), 0);
  const discountedTotal = Number((rawTotal * (1 - rate)).toFixed(s.currency === 'TND' ? 3 : 2));
  const complete = selected.length === tier;

  function toggleGame(slug: string) {
    setSelected(old => {
      if (old.includes(slug)) return old.filter(item => item !== slug);
      if (old.length >= tier) return [...old.slice(1), slug];
      return [...old, slug];
    });
  }

  if (eligible.length < 3) return null;
  return <section className="container section" id="packs" aria-labelledby="packs-title">
    <div className="bundle-builder">
      <div className="bundle-head">
        <div>
          <h2 id="packs-title">{s.t('bundleBuilderTitle')}</h2>
          <p>{s.t('bundleBuilderDesc')}</p>
        </div>
        <div className="segmented" role="group" aria-label={s.t('bundleBuilderTitle')}>
          <button type="button" aria-pressed={tier === 3} className={tier === 3 ? 'active' : ''} onClick={() => { setTier(3); setSelected(old => old.slice(0, 3)); }}>{s.t('bundleTier3')}</button>
          <button type="button" aria-pressed={tier === 5} className={tier === 5 ? 'active' : ''} onClick={() => setTier(5)}>{s.t('bundleTier5')}</button>
        </div>
      </div>
      <ul className="bundle-grid">
        {eligible.map(p => {
          const picked = selected.includes(p.slug);
          return <li key={p.slug}><button type="button" className={picked ? 'bundle-item active' : 'bundle-item'} aria-pressed={picked} onClick={() => toggleGame(p.slug)}>
            <img src={coverSrc(p.image)} alt="" width="40" height="50" loading="lazy" />
            <span className="bundle-item-text"><span dir="auto">{s.title(p)}</span><strong>{s.formatPrice(p.prices[s.currency])}</strong></span>
            <span className="bundle-check" aria-hidden="true">{picked && <Check size={14} />}</span>
          </button></li>;
        })}
      </ul>
      <div className="bundle-footer">
        <ul className="bundle-slots" aria-hidden="true">{Array.from({ length: tier }, (_, i) => {
          const picked = eligible.find(p => p.slug === selected[i]);
          return <li key={picked?.slug || i} className={picked ? 'filled' : undefined}>{picked ? <img src={coverSrc(picked.image)} alt="" width="96" height="120" /> : i + 1}</li>;
        })}</ul>
        <p className="bundle-summary">
          <span className="bundle-count">{selected.length} / {tier}</span>
          {complete
            ? <><span className="strike-price">{s.formatPrice(rawTotal)}</span><strong>{s.formatPrice(discountedTotal)}</strong><span className="bundle-save">−{Math.round(rate * 100)} %</span></>
            : <span className="muted">{s.t('bundleSelectMore')}</span>}
        </p>
        <button type="button" className="button primary" disabled={!complete} onClick={() => s.addBundle(selected, tier)}>
          <PackagePlus size={18} aria-hidden="true" />{s.t('bundleAdd')} ({selected.length}/{tier})
        </button>
      </div>
    </div>
  </section>;
}

function HowItWorks() {
  const s = useShop();
  return <section className="container section">
    <SectionHeading title={s.t('howItWorks')} />
    <ol className="steps">
      {([['step1Title', 'step1Desc', Gamepad2], ['step2Title', 'step2Desc', CreditCard], ['step3Title', 'step3Desc', MessageCircle]] as const).map(([titleKey, descKey, Icon]) => (
        <li className="step-card" key={titleKey}><span className="step-icon"><Icon size={20} aria-hidden="true" /></span><h3>{s.t(titleKey)}</h3><p>{s.t(descKey)}</p></li>
      ))}
    </ol>
  </section>;
}

function FAQ() {
  const s = useShop();
  const wa = s.config.whatsapp ? 'https://wa.me/' + s.config.whatsapp : 'https://wa.me/21627031500';
  return <section className="container section faq" id="faq" aria-labelledby="faq-title">
    <div className="faq-intro">
      <h2 id="faq-title">{s.t('faq')}</h2>
      <p>{s.t('faqIntro')}</p>
      <a className="button secondary" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true" />{s.t('ctaWhatsapp')}</a>
    </div>
    <div className="faq-list">
      {(['Pay', 'Delivery', 'Region', 'SteamOffline', 'Confirmation', 'Support'] as const).map(key => <details key={key}>
        <summary>{s.t(('faq' + key) as MessageKey)}</summary>
        <p>{s.t(('faq' + key + 'Answer') as MessageKey)}</p>
      </details>)}
    </div>
  </section>;
}

export function HomePage() {
  const s = useShop();
  const visible = s.catalog.filter(p => p.active !== false);
  const games = visible.filter(p => !topUpCategories.includes(p.category));
  const featured = games.filter(p => p.featured && p.inStock);
  const spotlight = (featured.length ? featured : games).slice(0, 5);
  const fresh = visible.filter(p => p.category === 'nouveautes' || p.category === 'preorder').sort((a, b) => Number(b.category === 'preorder') - Number(a.category === 'preorder')).slice(0, 12);
  // Same number of sales (often none yet): the releases that open the shelf above go last, so the two rows differ.
  const lead = new Set(fresh.slice(0, 7).map(p => p.slug));
  const bestSellers = [...games].sort((a, b) => sold(b) - sold(a) || Number(lead.has(a.slug)) - Number(lead.has(b.slug))).slice(0, 12);
  const topUps = visible.filter(p => topUpCategories.includes(p.category)).sort((a, b) => sold(b) - sold(a)).slice(0, 12);
  // Products on sale, the ones ending first in front. It is called "flash sales" when they all have an end
  // date, with one countdown in the title when that date is the same for all (each card has its own otherwise).
  const onSale = visible.filter(p => p.sale && p.inStock).sort((a, b) => (a.sale!.endsAt || '9').localeCompare(b.sale!.endsAt || '9')).slice(0, 12);
  const allTimed = onSale.every(p => p.sale!.endsAt);
  const sharedEnd = onSale.every(p => p.sale!.endsAt === onSale[0].sale!.endsAt) ? onSale[0]?.sale?.endsAt : undefined;
  return <>
    <h1 className="sr-only">{s.t('heroTitle')} {s.t('heroHighlight')}</h1>
    {visible.length > 0 && <section className={'container home-hero' + (spotlight.length ? '' : ' no-spotlight')}>
      {spotlight.length > 0 && <Spotlight products={spotlight} />}
      <PromoTiles />
    </section>}
    <PlatformMarquee />
    <TrustStrip />
    <Shelf title={s.t(allTimed ? 'flashSales' : 'onSale')} href="/catalogue?category=onSale" products={onSale}>{sharedEnd && <Countdown endsAt={sharedEnd} />}</Shelf>
    <Shelf title={s.t('bestSellers')} href="/catalogue" products={bestSellers} />
    <CategoryTiles />
    <Shelf title={s.t('newAndPreorders')} href="/catalogue?category=nouveautes" products={fresh} />
    <BundleBuilder />
    <Shelf title={s.t('giftCardsAndCredits')} href="/catalogue?category=giftcards" products={topUps} />
    <HowItWorks />
    <FAQ />
  </>;
}

/* ---------- Catalogue ---------- */
export function CatalogPage({ initialPlatform = 'all', initialSearch = '' }: { initialPlatform?: string; initialSearch?: string }) {
  const s = useShop();
  // The address holds the category, so the tabs here and the navigation bar always agree.
  const wanted = useSearchParams().get('category');
  const category = categories.includes(wanted as MessageKey) ? wanted! : 'all';
  const setCategory = (key: string) => {
    const params = new URLSearchParams(window.location.search);
    if (key === 'all') params.delete('category'); else params.set('category', key);
    window.history.replaceState(null, '', '/catalogue' + (params.size ? '?' + params : ''));
  };
  const [search, setSearch] = useState(initialSearch);
  const [platform, setPlatform] = useState(initialPlatform);
  const [sort, setSort] = useState('featured');
  const products = s.catalog.filter(p => (category === 'all' || (category === 'favorites' ? s.favorites.includes(p.slug) : category === 'onSale' ? Boolean(p.sale && p.inStock) : p.category === category)) && (platform === 'all' || p.platform === platform) && matchesSearch([s.title(p), p.title, p.platform, p.category, ...(p.keyGames || []), s.description(p)].join(' '), search)).sort((a, b) => {
    if (sort === 'featured') return Number(b.featured) - Number(a.featured);
    const left = a.prices[s.currency], right = b.prices[s.currency];
    if (left === null) return right === null ? 0 : 1;
    if (right === null) return -1;
    return sort === 'priceAsc' ? left - right : right - left;
  });
  return <section className="container section catalog-page">
    <PageHero title={s.t('catalogue')} text={s.t('catalogText')} products={products.length >= 3 ? products : s.catalog.filter(p => p.active !== false)} />
    {s.currency === 'TND' && s.catalog.some(p => p.prices.TND === null && !p.plans?.some(pl => typeof pl.prices.TND === 'number')) && <p className="notice">{s.t('priceNotice')}</p>}
    <div className="category-tabs" role="group" aria-label={s.t('categories')}>{categories.filter(key => key !== 'onSale' || category === key || s.catalog.some(p => p.sale && p.inStock)).map(key => <button type="button" key={key} className={category === key ? 'active' : ''} aria-pressed={category === key} onClick={() => setCategory(key)}>{s.t(key)}{key === 'favorites' && s.favorites.length > 0 ? ` (${s.favorites.length})` : ''}</button>)}</div>
    <div className="filters">
      <label className="search-field"><Search size={18} aria-hidden="true" /><input aria-label={s.t('search')} placeholder={s.t('search')} value={search} onChange={e => setSearch(e.target.value)} /></label>
      <label className="select-field"><span>{s.t('platform')}</span><select aria-label={s.t('platform')} value={platform} onChange={e => setPlatform(e.target.value)}><option value="all">{s.t('allPlatforms')}</option>{[...new Set(s.catalog.map(p => p.platform))].map(p => <option key={p}>{p}</option>)}</select></label>
      <label className="select-field"><span>{s.t('sort')}</span><select aria-label={s.t('sort')} value={sort} onChange={e => setSort(e.target.value)}>{(['featured', 'priceAsc', 'priceDesc'] as const).map(k => <option key={k} value={k}>{s.t(k)}</option>)}</select></label>
    </div>
    <p className="result-count" aria-live="polite">{products.length} {s.t(products.length === 1 ? 'productLabel' : 'productsLabel')}</p>
    {products.length
      ? <div className="product-grid">{products.map((p, i) => <ProductCard key={p.slug} product={p} eager={i < 5} />)}</div>
      : <div className="empty-state"><Gamepad2 size={40} aria-hidden="true" /><h2>{s.t('noResults')}</h2><button type="button" className="button secondary" onClick={() => { setSearch(''); setCategory('all'); setPlatform('all'); }}>{s.t('reset')}</button></div>}
  </section>;
}

/* ---------- Services, about, contact, legal ---------- */
export function InfoPage({ page }: { page: 'services' | 'about' | 'contact' }) {
  const s = useShop();
  const wa = s.config.whatsapp ? 'https://wa.me/' + s.config.whatsapp : 'https://wa.me/';
  const instagram = s.config.instagram || 'https://www.instagram.com/ionara_shop/';
  const services = [['steam', Layers3], ['passes', CreditCard], ['currencies', Coins], ['giftcards', Gift]] as const;
  return <>
    <section className="container section info-page">
      <PageHero title={s.t((page + 'Title') as MessageKey)} text={s.t((page + 'Text') as MessageKey)} products={s.catalog.filter(p => p.active !== false)} />
      {page === 'contact'
        ? <ul className="contact-grid">
          <li className="contact-card"><span className="contact-icon"><MessageCircle size={22} aria-hidden="true" /></span><h2>WhatsApp</h2><p>{s.t('trustSupportDesc')}</p><a className="button primary" href={wa} target="_blank" rel="noopener noreferrer">{s.t('contactWhatsapp')}</a></li>
          <li className="contact-card"><span className="contact-icon"><Instagram size={22} aria-hidden="true" /></span><h2>Instagram</h2><p>@ionara_shop</p><a className="button secondary" href={instagram} target="_blank" rel="noopener noreferrer">{s.t('contactInstagram')}</a></li>
          {s.config.contactEmail && <li className="contact-card"><span className="contact-icon"><Mail size={22} aria-hidden="true" /></span><h2>E-mail</h2><p dir="ltr">{s.config.contactEmail}</p><a className="button secondary" href={'mailto:' + s.config.contactEmail}>{s.t('writeEmail')}</a></li>}
        </ul>
        : <ul className="service-grid">{services.map(([key, Icon]) => <li className="service-card" key={key}>
          <span className="contact-icon"><Icon size={22} aria-hidden="true" /></span>
          <h2>{s.t(key)}</h2>
          <p>{s.t((key + 'Desc') as MessageKey)}</p>
          <Link className="text-link" href={'/catalogue?category=' + key}>{s.t('seeAll')}<ArrowRight size={16} className="flip-rtl" aria-hidden="true" /></Link>
        </li>)}</ul>}
    </section>
    <TrustStrip />
    <FAQ />
  </>;
}

export function LegalPage() {
  const s = useShop();
  const sections = ['Cgv', 'Pay', 'Delivery', 'Warranty', 'Privacy', 'Rights', 'Sourcing'] as const;
  return <section className="container section legal-page">
    <div className="page-heading">
      <h1>{s.t('legalTitle')}</h1>
      <p>{s.t('legalIntro')}</p>
    </div>
    <div className="legal-layout">
      <nav className="legal-toc" aria-label={s.t('legalTitle')}>
        <ul>{sections.map(k => <li key={k}><a href={'#legal-' + k.toLowerCase()}>{s.t(('legal' + k + 'Title') as MessageKey)}</a></li>)}</ul>
      </nav>
      <div className="legal-body">
        {sections.map(k => <article className="legal-section" id={'legal-' + k.toLowerCase()} key={k}><h2>{s.t(('legal' + k + 'Title') as MessageKey)}</h2><p>{s.t(('legal' + k + 'Text') as MessageKey)}</p></article>)}
      </div>
    </div>
  </section>;
}
