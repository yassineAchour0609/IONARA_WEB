'use client';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowUpRight, ArrowRight, Search, Gamepad2, CreditCard, Coins, Layers3, MessageCircle, Instagram, ShieldCheck, PackagePlus, CheckCircle2, Gift, Zap, Wallet, Headset, PackageCheck, Sparkles } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import { ProductCard } from './ProductCard';
import { trackPointer, resetPointer } from './Motion';
import type { MessageKey } from '@/i18n';
import type { Order } from '@/types';
import { matchesSearch } from '@/lib/search';
import { paymentLogo } from '@/lib/paymentLogos';

const categories: MessageKey[] = ['all', 'steam', 'preorder', 'nouveautes', 'passes', 'currencies', 'giftcards', 'favorites'];
const paymentKeys: MessageKey[] = ['payCard', 'payTrc20', 'payD17', 'payFlouci', 'payWafacash', 'payIzi', 'payVirement', 'payOoredoo', 'payCrypto'];
const paymentLogos: Partial<Record<MessageKey, string>> = { payCard: 'visa', payTrc20: 'crypto', payD17: 'd17', payFlouci: 'flouci', payWafacash: 'wafacash', payIzi: 'izi', payVirement: 'virement', payCrypto: 'crypto', payRedotpay: 'redotpay' };
const platformLogos = [['steam', 'Steam'], ['playstation', 'PlayStation'], ['xbox', 'Xbox'], ['riot', 'Riot Games'], ['rockstar', 'Rockstar'], ['roblox', 'Roblox'], ['ea', 'EA Sports'], ['epic', 'Epic Games'], ['google-play', 'Google Play']] as const;

function PaymentStrip() {
  const s = useShop();
  return <section className="container payment-strip" data-reveal aria-label={s.t('paymentMethodsTitle')}>
    <div className="payment-strip-head"><ShieldCheck size={18} className="accent" /><span>{s.t('paymentMethodsTitle')}</span></div>
    <div className="payment-badges">{paymentKeys.filter(k => k !== 'payCard' || s.onlinePayment.enabled).map(k => <span key={k} className="payment-badge">{paymentLogos[k] && <img src={paymentLogo(paymentLogos[k]!)} alt="" width="20" height="20" />}{s.t(k)}</span>)}</div>
  </section>;
}

function BundleBuilder() {
  const s = useShop();
  const [tier, setTier] = useState<3 | 5>(3);
  const [selected, setSelected] = useState<string[]>(['pack-1000-games', 'eafc-26', 'nba-2k26']);
  const eligible = s.catalog.filter(p => p.category === 'steam' || p.category === 'nouveautes');
  const rate = tier === 5 ? 0.25 : 0.15;
  const rawTotal = selected.reduce((sum, slug) => {
    const prod = eligible.find(p => p.slug === slug);
    return sum + (prod?.prices[s.currency] || 0);
  }, 0);
  const discountedTotal = Number((rawTotal * (1 - rate)).toFixed(s.currency === 'TND' ? 3 : 2));

  function toggleGame(slug: string) {
    setSelected(old => {
      if (old.includes(slug)) return old.filter(item => item !== slug);
      if (old.length >= tier) return [...old.slice(1), slug];
      return [...old, slug];
    });
  }

  return <section className="container section">
    <div className="bundle-builder" id="packs" data-reveal>
      <div className="section-heading">
        <div>
          <p className="eyebrow accent"><PackagePlus size={14} /> IONARA PACKS</p>
          <h2>{s.t('bundleBuilderTitle')}</h2>
          <p className="muted">{s.t('bundleBuilderDesc')}</p>
        </div>
        <div className="button-row">
          <button type="button" className={tier === 3 ? 'button primary' : 'button secondary'} onClick={() => { setTier(3); setSelected(old => old.slice(0, 3)); }}>{s.t('bundleTier3')}</button>
          <button type="button" className={tier === 5 ? 'button primary' : 'button secondary'} onClick={() => setTier(5)}>{s.t('bundleTier5')}</button>
        </div>
      </div>
      <div className="bundle-grid">
        {eligible.map(p => {
          const picked = selected.includes(p.slug);
          return <button type="button" key={p.slug} className={picked ? 'plan-chip active bundle-item' : 'plan-chip bundle-item'} aria-pressed={picked} onClick={() => toggleGame(p.slug)}>
            <div className="bundle-item-row">
              <img src={p.image} alt="" width="44" height="44" />
              <div>
                <span>{s.title(p)}</span>
                <strong>{s.formatPrice(p.prices[s.currency])}</strong>
              </div>
            </div>
          </button>;
        })}
      </div>
      <div className="bundle-footer">
        <div>
          <span className="muted">{selected.length} / {tier} — </span>
          {selected.length === tier ? <>
            <span className="strike-price">{s.formatPrice(rawTotal)}</span>{' '}
            <strong className="accent">{s.formatPrice(discountedTotal)}</strong>
          </> : <span className="muted">{s.t('bundleSelectMore')}</span>}
        </div>
        <button type="button" className="button primary" disabled={selected.length < tier} onClick={() => s.addBundle(selected, tier)}>
          <PackagePlus size={18} />{s.t('bundleAdd')} ({selected.length}/{tier})
        </button>
      </div>
    </div>
  </section>;
}

function HowItWorks() {
  const s = useShop();
  return <section className="container section">
    <div className="section-heading"><div><p className="eyebrow accent">IONARA / {s.t('tunisia')}</p><h2>{s.t('howItWorks')}</h2></div></div>
    <div className="service-grid steps" data-reveal="stagger">
      {([['step1Title', 'step1Desc', Gamepad2], ['step2Title', 'step2Desc', CreditCard], ['step3Title', 'step3Desc', MessageCircle]] as const).map(([titleKey, descKey, Icon]) => (
        <article className="service-card step-card" key={titleKey}><span className="step-icon"><Icon /></span><h3>{s.t(titleKey)}</h3><p>{s.t(descKey)}</p></article>
      ))}
    </div>
  </section>;
}

function PlatformMarquee() {
  const s = useShop();
  const row = platformLogos.map(([file, name]) => <span className="marquee-item" key={file}><img src={`/assets/platforms/${file}.svg`} alt="" width="26" height="26" />{name}</span>);
  return <section className="marquee" aria-label={s.t('platformsTitle')}>
    <p className="sr-only">{platformLogos.map(([, name]) => name).join(', ')}</p>
    <div className="marquee-track" aria-hidden="true"><div className="marquee-row">{row}</div><div className="marquee-row">{row}</div></div>
  </section>;
}

function TrustBar() {
  const s = useShop();
  const items = [['trustFast', 'trustFastDesc', Zap], ['trustLocal', 'trustLocalDesc', Wallet], ['trustSupport', 'trustSupportDesc', Headset], ['trustTrack', 'trustTrackDesc', PackageCheck]] as const;
  return <section className="container trust-bar" data-reveal="stagger">
    {items.map(([title, desc, Icon], i) => <div className="trust-item" key={title} style={{ '--i': i } as CSSProperties}><span className="trust-icon"><Icon size={20} /></span><div><strong>{s.t(title)}</strong><p>{s.t(desc)}</p></div></div>)}
  </section>;
}

function CategoryBento() {
  const s = useShop();
  const cats = [['steam', Layers3, '/assets/games/1000-games-pack.png'], ['nouveautes', Gamepad2, '/assets/games/gta-6.png'], ['passes', CreditCard, '/assets/games/xbox-game-pass-1year.png'], ['currencies', Coins, '/assets/games/valorant-points.png'], ['giftcards', Gift, '/assets/games/steam-gift-card.svg']] as const;
  return <section className="container section">
    <div className="section-heading" data-reveal><div><p className="eyebrow accent">IONARA / {s.t('categories')}</p><h2>{s.t('shopByCategory')}</h2></div></div>
    <div className="bento" data-reveal="stagger">{cats.map(([key, Icon, img], i) => <Link key={key} href={'/catalogue?category=' + key} className={'bento-card bento-' + key} style={{ '--i': i } as CSSProperties} onPointerMove={trackPointer} onPointerLeave={resetPointer}>
      <img src={img} alt="" loading="lazy" width="400" height="400" />
      <span className="bento-icon"><Icon size={22} /></span>
      <span className="bento-label">{s.t(key)}</span>
      {key !== 'nouveautes' && <span className="bento-desc">{s.t((key + 'Desc') as MessageKey)}</span>}
      <ArrowUpRight className="bento-arrow" size={20} />
    </Link>)}</div>
  </section>;
}

function FinalCta() {
  const s = useShop();
  const wa = s.config.whatsapp ? 'https://wa.me/' + s.config.whatsapp : 'https://wa.me/21627031500';
  return <section className="container section">
    <div className="cta-band" data-reveal>
      <div className="cta-glow" aria-hidden="true" />
      <div className="cta-copy"><p className="eyebrow accent"><Sparkles size={14} /> IONARA / {s.t('tunisia')}</p><h2>{s.t('ctaTitle')}</h2><p>{s.t('ctaText')}</p></div>
      <div className="button-row"><Link href="/catalogue" className="button primary">{s.t('explore')}<ArrowUpRight size={19} /></Link><a className="button secondary" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />{s.t('ctaWhatsapp')}</a></div>
    </div>
  </section>;
}

export function HomePage() {
  const s = useShop();
  return <>
    <section className="hero container">
      <div className="hero-copy">
        <p className="hero-kicker anim-in" style={{ '--d': 0 } as CSSProperties}><span className="status-dot" />{s.t('heroKicker')}</p>
        <h1 className="anim-in" style={{ '--d': 1 } as CSSProperties}>{s.t('heroTitle')} <span className="gradient-text">{s.t('heroHighlight')}</span></h1>
        <p className="hero-description anim-in" style={{ '--d': 2 } as CSSProperties}>{s.t('heroText')}</p>
        <div className="button-row anim-in" style={{ '--d': 3 } as CSSProperties}><Link href="/catalogue" className="button primary button-lg">{s.t('explore')}<ArrowUpRight size={19} /></Link><button className="button secondary button-lg" onClick={() => s.setModal('library')}>{s.t('library')}</button></div>
        <ul className="hero-proof anim-in" style={{ '--d': 4 } as CSSProperties}>
          <li><Zap size={15} />{s.t('trustFast')}</li><li><ShieldCheck size={15} />{s.t('trustLocal')}</li><li><Headset size={15} />{s.t('trustSupport')}</li>
        </ul>
      </div>
      <div className="hero-art" onPointerMove={trackPointer} onPointerLeave={resetPointer}>
        <div className="hero-stage">
          <span className="hero-platform" aria-hidden="true" />
          <div className="deck-card deck-left" aria-hidden="true"><img src="/assets/games/black-myth-wukong.png" alt="" width="420" height="420" /></div>
          <div className="deck-card deck-right"><img src="/assets/games/gta-6.png" alt="Grand Theft Auto VI" width="420" height="420" fetchPriority="high" /></div>
          <div className="deck-card deck-front"><img src="/assets/games/1000-games-pack.png" alt={s.t('packTitle')} width="420" height="420" fetchPriority="high" /></div>
          <div className="hero-art-label float-chip"><Gamepad2 /><span>IONARA COLLECTION<strong>{s.t('tunisia')} / 01</strong></span></div>
          <div className="hero-pay-chip float-chip">{(['d17', 'flouci', 'wafacash', 'izi'] as const).map(k => <img key={k} src={paymentLogo(k)} alt="" width="26" height="26" />)}<span>{s.t('trustLocal')}</span></div>
        </div>
      </div>
    </section>
    <PlatformMarquee />
    <TrustBar />
    <CategoryBento />
    <section className="container section"><div className="section-heading" data-reveal><div><p className="eyebrow accent">IONARA SELECT</p><h2>{s.t('selection')}</h2></div><Link className="text-link" href="/catalogue">{s.t('seeAll')}<ArrowRight size={17} className="flip-rtl" /></Link></div><div className="product-grid">{s.catalog.filter(p => p.featured).slice(0, 4).map((p, i) => <ProductCard key={p.slug} product={p} index={i} />)}</div></section>
    <PaymentStrip />
    <BundleBuilder />
    <HowItWorks />
    <FinalCta />
    <FAQ />
  </>;
}

export function CatalogPage({ initialCategory = 'all', initialPlatform = 'all', initialSearch = '' }: { initialCategory?: string; initialPlatform?: string; initialSearch?: string }) {
  const s = useShop();
  const [category, setCategory] = useState(categories.includes(initialCategory as MessageKey) ? initialCategory : 'all');
  const [search, setSearch] = useState(initialSearch);
  const [platform, setPlatform] = useState(initialPlatform);
  const [sort, setSort] = useState('featured');
  const products = s.catalog.filter(p => (category === 'all' || (category === 'favorites' ? s.favorites.includes(p.slug) : p.category === category)) && (platform === 'all' || p.platform === platform) && matchesSearch([s.title(p), p.title, p.platform, p.category, ...(p.keyGames || []), s.description(p)].join(' '), search)).sort((a, b) => {
    if (sort === 'featured') return Number(b.featured) - Number(a.featured);
    const left = a.prices[s.currency], right = b.prices[s.currency];
    if (left === null) return right === null ? 0 : 1;
    if (right === null) return -1;
    return sort === 'priceAsc' ? left - right : right - left;
  });
  return <section className="container section">
    <div className="page-heading anim-in"><p className="eyebrow accent">IONARA COLLECTION</p><h1>{s.t('catalogue')}</h1><p>{s.t('catalogText')}</p></div>
    {s.currency === 'TND' && s.catalog.some(p => p.prices.TND === null) && <p className="notice">{s.t('priceNotice')}</p>}
    <div className="filters"><label className="search-field"><Search size={19} /><input aria-label={s.t('search')} placeholder={s.t('search')} value={search} onChange={e => setSearch(e.target.value)} /></label><label><span className="sr-only">{s.t('platform')}</span><select aria-label={s.t('platform')} value={platform} onChange={e => setPlatform(e.target.value)}><option value="all">{s.t('allPlatforms')}</option>{[...new Set(s.catalog.map(p => p.platform))].map(p => <option key={p}>{p}</option>)}</select></label><label><span className="sr-only">{s.t('sort')}</span><select aria-label={s.t('sort')} value={sort} onChange={e => setSort(e.target.value)}>{(['featured', 'priceAsc', 'priceDesc'] as const).map(k => <option key={k} value={k}>{s.t(k)}</option>)}</select></label></div>
    <div className="category-tabs" aria-label={s.t('categories')}>{categories.map(key => <button key={key} className={category === key ? 'active' : ''} aria-pressed={category === key} onClick={() => setCategory(key)}>{s.t(key)}{key === 'favorites' && s.favorites.length > 0 ? ` (${s.favorites.length})` : ''}</button>)}</div>
    {products.length ? <div className="product-grid">{products.map((p, i) => <ProductCard key={p.slug} product={p} index={i % 8} />)}</div> : <div className="empty-state"><Gamepad2 size={44} /><h2>{s.t('noResults')}</h2><button className="button secondary" onClick={() => { setSearch(''); setCategory('all'); setPlatform('all'); }}>{s.t('reset')}</button></div>}
  </section>;
}

function FAQ() {
  const s = useShop();
  return <section className="container section faq" data-reveal><h2>{s.t('faq')}</h2>{(['Pay', 'Delivery', 'Region', 'SteamOffline', 'Confirmation', 'Support'] as const).map(key => <details key={key}><summary>{s.t(('faq' + key) as MessageKey)}</summary><p>{s.t(('faq' + key + 'Answer') as MessageKey)}</p></details>)}</section>;
}

export function InfoPage({ page }: { page: 'services' | 'about' | 'contact' }) {
  const s = useShop();
  return <><section className="container section info-page"><div className="page-heading anim-in"><p className="eyebrow accent">IONARA / {s.t('tunisia')}</p><h1>{s.t((page + 'Title') as MessageKey)}</h1><p>{s.t((page + 'Text') as MessageKey)}</p></div>
    {page === 'contact' ? <div className="contact-panel">
      <a className="button primary" href={s.config.whatsapp ? 'https://wa.me/' + s.config.whatsapp : 'https://wa.me/'} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />{s.t('whatsapp')}<ArrowUpRight size={18} /></a>
      <a className="button secondary" href={s.config.instagram || 'https://www.instagram.com/ionara_shop/'} target="_blank" rel="noopener noreferrer"><Instagram size={18} />{s.t('instagram')}<ArrowUpRight size={18} /></a>
      {s.config.contactEmail && <a className="button secondary" href={'mailto:' + s.config.contactEmail}>{s.config.contactEmail}</a>}
    </div> : <div className="service-grid" data-reveal="stagger">{(['steam', 'passes', 'currencies', 'giftcards'] as const).map(key => <article className="service-card" key={key}><Gamepad2 className="accent" /><h2>{s.t(key)}</h2><p>{s.t((key + 'Desc') as MessageKey)}</p><Link className="text-link" href={'/catalogue?category=' + key}>{s.t('explore')}<ArrowUpRight size={18} /></Link></article>)}</div>}
  </section><PaymentStrip /><FAQ /></>;
}

export function LegalPage() {
  const s = useShop();
  const sections = ['Cgv', 'Pay', 'Delivery', 'Warranty', 'Privacy', 'Rights', 'Sourcing'] as const;
  return <>
    <section className="container section info-page">
      <div className="page-heading">
        <p className="eyebrow accent">IONARA / {s.t('tunisia')}</p>
        <h1>{s.t('legalTitle')}</h1>
        <p>{s.t('legalIntro')}</p>
      </div>
      <div className="form-stack">
        {sections.map(k => <article className="service-card" key={k}><h2>{s.t(('legal' + k + 'Title') as MessageKey)}</h2><p>{s.t(('legal' + k + 'Text') as MessageKey)}</p></article>)}
      </div>
    </section>
    <PaymentStrip />
  </>;
}
