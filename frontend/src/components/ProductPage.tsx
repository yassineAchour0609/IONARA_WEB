'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { ChevronRight, Cpu, Headset, Heart, PlayCircle, BookOpen, ShieldCheck, ShoppingCart, Star, Zap, PackageCheck, Gamepad2, Check, Library } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import type { MessageKey } from '@/i18n';
import type { GameDescription, ProductReview } from '@/types';
import { ProductCard } from './ProductCard';
import { playerFieldKeyFor } from './ShopDialogs';
import { platformIcon } from './CatalogMegaMenu';
import { paymentLogo } from '@/lib/paymentLogos';
import { coverSrc } from '@/lib/covers';
import { useTint } from '@/lib/useTint';
import { RegionFlag } from './RegionFlag';
import { plansFor, regionName } from '@/lib/regions';
import { guideFor } from '@/lib/guides';
import { LibraryShowcase, formatCount } from './GameLibrary';
import { Countdown, OldPrice } from './Price';
import { GameDescriptionCard } from './GameDescriptionCard';
import { NotFoundView } from './NotFoundView';

const PAYMENT_LOGOS = ['visa', 'd17', 'flouci', 'wafacash', 'izi', 'virement', 'ooredoo', 'crypto'] as const;

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return <span className="stars" aria-hidden="true">{[1, 2, 3, 4, 5].map(i => <Star key={i} size={size} fill={i <= Math.round(value) ? 'currentColor' : 'none'} />)}</span>;
}

function StarPicker({ value, onChange, labelledBy }: { value: number; onChange: (v: number) => void; labelledBy: string }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return <div className="star-picker" role="radiogroup" aria-labelledby={labelledBy} onMouseLeave={() => setHover(0)}>
    {[1, 2, 3, 4, 5].map(i => <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={i + ' / 5'}
      className={i <= shown ? 'on' : ''} onClick={() => onChange(i)} onMouseEnter={() => setHover(i)}>
      <Star size={30} strokeWidth={2} fill={i <= shown ? 'currentColor' : 'none'} />
    </button>)}
  </div>;
}

export function ProductPage({ slug, details }: { slug: string; details?: GameDescription }) {
  const s = useShop();
  const live = s.catalog.find(p => p.slug === slug);
  const [planId, setPlanId] = useState(() => live?.defaultPlan && live.plans?.some(pl => pl.id === live.defaultPlan) ? live.defaultPlan : live?.plans?.[0]?.id || '');
  const [region, setRegion] = useState(() => live?.defaultRegion || live?.regions?.[0]?.id || '');
  const [playerAccount, setPlayerAccount] = useState('');
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [ratingVal, setRatingVal] = useState(5);
  const [commentVal, setCommentVal] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [view, setView] = useState(0);
  const ambient = useRef<HTMLImageElement>(null);
  const tint = useTint(live?.image || '', ambient);

  useEffect(() => {
    api<{ reviews: ProductReview[] }>('/products/' + encodeURIComponent(slug) + '/reviews')
      .then(d => setReviews(d.reviews || []))
      .catch(() => {});
  }, [slug]);

  useEffect(() => {
    if (!justAdded) return;
    const timer = setTimeout(() => setJustAdded(false), 1800);
    return () => clearTimeout(timer);
  }, [justAdded]);

  if (!live) return <NotFoundView />;

  const product = live;
  const title = s.title(product);
  const plans = plansFor(product, region);
  const activePlan = plans.find(pl => pl.id === planId) || plans[0];
  // A region can be listed before its amounts are known: the customer asks for them instead of ordering.
  const askPrice = Boolean(product.plans?.length) && !plans.length;
  const canBuy = product.inStock && !askPrice;
  const activePrice = (activePlan || product).prices[s.currency];
  const activeOldPrice = (activePlan || product).compareAtPrices?.[s.currency];
  const sale = canBuy ? product.sale : undefined;
  const fieldKey = playerFieldKeyFor(product.accountField);
  const fav = s.favorites.includes(product.slug);
  const rating = product.rating;
  const reviewCount = product.reviewCount ?? reviews.length;
  const icon = platformIcon(product.platform);
  // Same category first, then the featured products, then the others: the row is always full.
  const closeness = (p: typeof product) => p.category === product.category ? 2 : p.featured ? 1 : 0;
  const related = s.catalog.filter(p => p.slug !== product.slug && p.active !== false).sort((a, b) => closeness(b) - closeness(a)).slice(0, 6);
  const libraryCount = product.libraryCount || 0;
  const guide = guideFor(product);
  const showIncluded = !libraryCount && product.keyGames.length > 0 && !product.plans?.length;
  // The store cover first, then the original visual when it differs (the Instagram poster).
  const images = [...new Set([coverSrc(product.image), product.image])];
  const shown = images[Math.min(view, images.length - 1)];

  function addToCart(openCart: boolean) {
    s.add(product, activePlan?.id, playerAccount, region);
    setJustAdded(true);
    if (openCart) s.openCart();
  }

  async function submitReview(e: FormEvent) {
    e.preventDefault();
    if (!s.user) { s.openAuth(); return; }
    if (commentVal.trim().length < 3) return;
    setSubmittingReview(true);
    try {
      const res = await api<{ review: ProductReview }>('/products/' + encodeURIComponent(product.slug) + '/reviews', { rating: ratingVal, comment: commentVal.trim() });
      setReviews(old => [res.review, ...old]);
      setCommentVal('');
      s.refreshCatalog();
      s.setToast(s.t('reviewAdded'));
    } catch (err) {
      s.setToast(s.errorText(err));
    } finally {
      setSubmittingReview(false);
    }
  }

  return <>
    <div className="pdp-stage" style={{ '--tint': tint } as CSSProperties}>
    <div className="pdp-ambient" aria-hidden="true"><img ref={ambient} src={coverSrc(product.image)} alt="" width="480" height="600" /></div>
    <section className="container pdp">
      <nav className="breadcrumb" aria-label={s.t('breadcrumb')}>
        <ol>
          <li><Link href="/">{s.t('home')}</Link><ChevronRight size={14} className="flip-rtl" aria-hidden="true" /></li>
          <li><Link href="/catalogue">{s.t('catalogue')}</Link><ChevronRight size={14} className="flip-rtl" aria-hidden="true" /></li>
          <li><Link href={'/catalogue?category=' + product.category}>{s.t(product.category as MessageKey)}</Link><ChevronRight size={14} className="flip-rtl" aria-hidden="true" /></li>
          <li><span aria-current="page">{title}</span></li>
        </ol>
      </nav>

      <div className="pdp-grid">
        <div className="pdp-gallery">
          <div className="pdp-image">
            <img src={shown} alt={title} width="600" height="750" fetchPriority="high" />
            <button type="button" className={fav ? 'fav-button active' : 'fav-button'} aria-label={s.t('favorites') + ': ' + title} aria-pressed={fav} onClick={() => s.toggleFavorite(product.slug)}><Heart size={17} fill={fav ? 'currentColor' : 'none'} /></button>
          </div>
          {images.length > 1 && <div className="pdp-thumbs">
            {images.map((src, i) => <button key={src} type="button" className={src === shown ? 'active' : ''} aria-pressed={src === shown} aria-label={s.t('viewImage') + ' ' + (i + 1)} onClick={() => setView(i)}><img src={src} alt="" width="64" height="80" /></button>)}
          </div>}
        </div>

        <div className="pdp-info">
          <p className="pdp-platform">{icon && <img src={icon} alt="" width="16" height="16" />}<span>{product.platform}</span><span aria-hidden="true">·</span><Link href={'/catalogue?category=' + product.category}>{s.t(product.category as MessageKey)}</Link></p>
          <h1>{title}</h1>
          <div className="pdp-badges">
            {libraryCount > 0 && <a href="#library" className="games-pill"><Gamepad2 size={15} aria-hidden="true" />{s.t('libraryGamesCount').replace('{n}', formatCount(libraryCount, s.locale))}</a>}
            {typeof rating === 'number' && reviewCount > 0 && <a href="#reviews" className="pdp-rating"><Stars value={rating} /><strong>{rating.toFixed(1)}</strong><span>({reviewCount})</span></a>}
            {typeof product.soldCount === 'number' && <span className="pdp-sold">{product.soldCount} {s.t('soldBadge')}</span>}
            {product.inStock ? <span className="stock-pill"><span className="status-dot" aria-hidden="true" />{s.t('inStockBadge')}</span> : <span className="stock-pill out">{s.t('outOfStock')}</span>}
          </div>
          <p className="pdp-lead">{s.description(product)}</p>

          <div className="buy-box">
            {sale?.endsAt && <p className="sale-banner"><strong><Zap size={16} aria-hidden="true" />{s.t('flashSale')}</strong><Countdown endsAt={sale.endsAt} /></p>}
            {product.regions && product.regions.length > 0 && <fieldset className="option-group">
              <legend>{s.t('selectRegion')}</legend>
              <div className="option-grid">
                {product.regions.map(r => <button type="button" key={r.id} className={r.id === region ? 'option-chip active' : 'option-chip'} aria-pressed={r.id === region} onClick={() => setRegion(r.id)}>
                  <span className="region-name"><RegionFlag flag={r.flag} />{regionName(r, s.locale)}</span>
                </button>)}
              </div>
              <p className="region-hint">{s.t('regionHint')}</p>
            </fieldset>}
            {plans.length > 0 && <fieldset className="option-group">
              <legend>{s.t('selectPlan')}</legend>
              <div className="option-grid">
                {plans.map(pl => <button type="button" key={pl.id} className={pl.id === activePlan?.id ? 'option-chip active' : 'option-chip'} aria-pressed={pl.id === activePlan?.id} onClick={() => setPlanId(pl.id)}>
                  <span>{pl.label}</span><strong>{s.formatPrice(pl.prices[s.currency])} <OldPrice value={pl.compareAtPrices?.[s.currency]} /></strong>
                </button>)}
              </div>
            </fieldset>}
            {askPrice && <p className="notice">{s.t('regionOnRequest')}{s.config.whatsapp && <> <a className="text-link" href={'https://wa.me/' + s.config.whatsapp} target="_blank" rel="noopener noreferrer">{s.t('contactWhatsapp')}</a></>}</p>}
            {fieldKey && <label className="pdp-field"><span>{s.t(fieldKey)}</span><input value={playerAccount} maxLength={160} onChange={e => setPlayerAccount(e.target.value)} placeholder={s.t(fieldKey)} /></label>}

            <div className="pdp-price-row">
              <span className="muted">{s.t('priceLabel')}</span>
              <span className="pdp-prices">
                {sale && <span className="sale-pill" dir="ltr">−{sale.percent} %</span>}
                <OldPrice value={activeOldPrice} />
                <strong key={activePlan?.id + s.currency} className="pdp-price">{s.formatPrice(activePrice)}</strong>
              </span>
            </div>
            <div className="pdp-actions">
              <button type="button" className="button primary button-lg" disabled={!canBuy} onClick={() => addToCart(true)}>{s.t('buyNow')}</button>
              <button type="button" className={justAdded ? 'button secondary button-lg added' : 'button secondary button-lg'} disabled={!canBuy} onClick={() => addToCart(false)}>{justAdded ? <Check size={18} aria-hidden="true" /> : <ShoppingCart size={18} aria-hidden="true" />}{justAdded ? s.t('addedShort') : s.t('add')}</button>
            </div>
            <p className="buy-note"><PackageCheck size={16} aria-hidden="true" />{s.t('buyBoxNote')}</p>
            <div className="pdp-pay">
              <span>{s.t('acceptedPayments')}</span>
              <ul className="pay-logos">{PAYMENT_LOGOS.filter(k => k === 'crypto' ? s.onlinePayment.crypto : k !== 'visa' || s.onlinePayment.enabled).map(k => <li key={k}><img src={paymentLogo(k)} alt={k} width="34" height="22" /></li>)}</ul>
            </div>
          </div>

          {(product.trailerUrl || libraryCount > 0 || guide) && <div className="pdp-links">
            {product.trailerUrl && <a className="text-link" href={product.trailerUrl} target="_blank" rel="noopener noreferrer"><PlayCircle size={18} aria-hidden="true" />{s.t('watchTrailer')}</a>}
            {libraryCount > 0 && <a className="text-link" href="#library"><Library size={18} aria-hidden="true" />{s.t('library')}</a>}
            {guide && <Link className="text-link" href={'/guides#' + guide}><BookOpen size={18} aria-hidden="true" />{s.t('guideLink')}</Link>}
          </div>}

          <ul className="pdp-perks">
            <li><Zap size={18} aria-hidden="true" /><div><strong>{s.t('trustFast')}</strong><span>{s.t('trustFastDesc')}</span></div></li>
            <li><ShieldCheck size={18} aria-hidden="true" /><div><strong>{s.t('trustLocal')}</strong><span>{s.t('trustLocalDesc')}</span></div></li>
            <li><Headset size={18} aria-hidden="true" /><div><strong>{s.t('trustSupport')}</strong><span>{s.t('trustSupportDesc')}</span></div></li>
          </ul>
        </div>
      </div>
    </section>
    </div>

    <section className="container pdp-details">
      {details && <GameDescriptionCard title={title} platform={product.platform} details={details} />}
      {libraryCount > 0 && <LibraryShowcase product={product} />}
      {showIncluded && <article className="pdp-card">
        <h2>{s.t('included')}</h2>
        <ul className="included-list">{product.keyGames.map(g => <li key={g}><Check size={15} aria-hidden="true" />{g}</li>)}</ul>
      </article>}
      {product.specs && <article className="pdp-card">
        <h2><Cpu size={20} aria-hidden="true" />{s.t('specsTitle')}</h2>
        <div className="specs-grid">
          {(['min', 'rec'] as const).map(tier => <div key={tier} className="specs-card">
            <h3>{s.t(tier === 'min' ? 'specsMin' : 'specsRec')}</h3>
            <dl>{(['os', 'cpu', 'ram', 'gpu', 'storage'] as const).map(k => <div key={k}><dt>{k === 'storage' ? 'SSD' : k.toUpperCase()}</dt><dd>{product.specs![tier][k]}</dd></div>)}</dl>
          </div>)}
        </div>
      </article>}
      <article className="pdp-card" id="reviews">
        <h2>{s.t('reviewsTitle')}</h2>
        <div className="reviews-layout">
          <div className="review-summary">
            {typeof rating === 'number' && reviewCount > 0
              ? <><strong>{rating.toFixed(1)}</strong><Stars value={rating} size={16} /><span className="muted">{reviewCount} {s.t('reviewsCount')}</span></>
              : <p className="muted">{s.t('noReviewsYet')}</p>}
          </div>
          <div className="reviews-main">
            {reviews.length > 0 && <ul className="reviews-list">
              {reviews.slice(0, 6).map(rev => <li key={rev.id} className="review-card">
                <div className="review-head">
                  <span className="review-avatar" aria-hidden="true">{rev.authorName.slice(0, 1).toUpperCase()}</span>
                  <strong>{rev.authorName}</strong>
                  {rev.verifiedPurchase && <span className="verified"><Check size={13} aria-hidden="true" />{s.t('verifiedBuyer')}</span>}
                  <span className="review-stars" aria-label={rev.rating + '/5'}><Stars value={rev.rating} size={13} /></span>
                </div>
                <p>{rev.comment}</p>
              </li>)}
            </ul>}
            <form className="review-form" onSubmit={submitReview}>
              <h3>{s.t('writeReview')}</h3>
              <div className="review-fields">
                <div className="review-rating-field">
                  <span id="review-rating-label">{s.t('yourRating')}</span>
                  <StarPicker value={ratingVal} onChange={setRatingVal} labelledBy="review-rating-label" />
                </div>
                <label className="grow">{s.t('yourComment')}
                  <input value={commentVal} onChange={e => setCommentVal(e.target.value)} minLength={3} maxLength={500} placeholder={s.t('yourComment')} required />
                </label>
              </div>
              <button className="button secondary" disabled={submittingReview}>{s.t('submitReview')}</button>
            </form>
          </div>
        </div>
      </article>
    </section>

    {related.length > 0 && <section className="container section shelf">
      <div className="section-heading"><h2>{s.t('relatedTitle')}</h2><Link className="text-link" href={'/catalogue?category=' + product.category}>{s.t('seeAll')}<ChevronRight size={16} className="flip-rtl" aria-hidden="true" /></Link></div>
      <div className="product-grid related-grid">{related.map(p => <ProductCard key={p.slug} product={p} />)}</div>
    </section>}

    {canBuy && <div className="mobile-buy-bar">
      <div><span className="mobile-buy-title">{title}</span><span className="mobile-buy-price"><strong className="pdp-price">{s.formatPrice(activePrice)}</strong><OldPrice value={activeOldPrice} /></span></div>
      <button type="button" className="button primary" onClick={() => addToCart(true)}>{s.t('buyNow')}</button>
    </div>}
  </>;
}
