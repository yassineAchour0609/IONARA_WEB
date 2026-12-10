'use client';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { ArrowLeft, ChevronRight, Cpu, Headset, Heart, PlayCircle, ShieldCheck, ShoppingBag, Star, Zap, PackageCheck, Gamepad2, Check } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import type { MessageKey } from '@/i18n';
import type { ProductReview } from '@/types';
import { ProductCard } from './ProductCard';
import { trackPointer, resetPointer } from './Motion';
import { paymentLogo } from '@/lib/paymentLogos';

const PLAYER_FIELDS = ['riotId', 'microsoftEmail', 'consoleId', 'eaId', 'steamOffline', 'giftRecipient'];
const PAYMENT_LOGOS = ['visa', 'd17', 'flouci', 'wafacash', 'izi', 'virement', 'crypto'] as const;

function playerFieldKey(accountField?: string): MessageKey {
  return (PLAYER_FIELDS.includes(accountField || 'steamOffline') ? 'playerField_' + (accountField || 'steamOffline') : 'playerFieldLabel') as MessageKey;
}

export function ProductPage({ slug }: { slug: string }) {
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

  if (!live) return <section className="container section empty-state"><Gamepad2 size={44} /><h1>404</h1><p>{s.t('NOT_FOUND')}</p><Link className="button primary" href="/catalogue">{s.t('backToCatalog')}</Link></section>;

  const product = live;
  const activePlan = product.plans?.find(pl => pl.id === planId);
  const activePrice = (activePlan ? activePlan.prices : product.prices)[s.currency];
  const fieldLabel = s.t(playerFieldKey(product.accountField));
  const fav = s.favorites.includes(product.slug);
  const rating = product.rating ?? 4.9;
  const related = s.catalog.filter(p => p.slug !== product.slug && p.category === product.category).concat(s.catalog.filter(p => p.slug !== product.slug && p.category !== product.category && p.featured)).slice(0, 4);
  const showIncluded = product.keyGames.length > 0 && !product.plans?.length;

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
    <div className="pdp-ambient" aria-hidden="true" style={{ '--pdp-image': `url("${encodeURI(product.image)}")` } as CSSProperties} />
    <section className="container pdp">
      <nav className="breadcrumb anim-in" aria-label={s.t('breadcrumb')}>
        <Link href="/">{s.t('home')}</Link><ChevronRight size={14} className="flip-rtl" aria-hidden="true" />
        <Link href="/catalogue">{s.t('catalogue')}</Link><ChevronRight size={14} className="flip-rtl" aria-hidden="true" />
        <Link href={'/catalogue?category=' + product.category}>{s.t(product.category as MessageKey)}</Link><ChevronRight size={14} className="flip-rtl" aria-hidden="true" />
        <span aria-current="page">{s.title(product)}</span>
      </nav>

      <div className="pdp-grid">
        <div className="pdp-media anim-in" style={{ '--d': 1 } as CSSProperties}>
          <div className="pdp-frame" onPointerMove={trackPointer} onPointerLeave={resetPointer}>
            <div className="pdp-frame-inner">
              <img src={product.image} alt={s.title(product)} width="720" height="720" fetchPriority="high" />
              <span className="card-shine" aria-hidden="true" />
            </div>
            <span className="product-category">{s.t(product.category as MessageKey)}</span>
            <button type="button" className={fav ? 'fav-button active' : 'fav-button'} aria-label={s.t('favorites') + ': ' + s.title(product)} aria-pressed={fav} onClick={() => s.toggleFavorite(product.slug)}><Heart size={17} fill={fav ? 'currentColor' : 'none'} /></button>
          </div>
          <ul className="pdp-perks">
            <li><Zap size={18} /><div><strong>{s.t('trustFast')}</strong><span>{s.t('trustFastDesc')}</span></div></li>
            <li><ShieldCheck size={18} /><div><strong>{s.t('trustLocal')}</strong><span>{s.t('trustLocalDesc')}</span></div></li>
            <li><Headset size={18} /><div><strong>{s.t('trustSupport')}</strong><span>{s.t('trustSupportDesc')}</span></div></li>
          </ul>
        </div>

        <div className="pdp-info anim-in" style={{ '--d': 2 } as CSSProperties}>
          <p className="eyebrow accent">{product.platform}</p>
          <h1>{s.title(product)}</h1>
          <div className="product-social-row pdp-badges">
            <span className="rating-pill"><Star size={13} fill="currentColor" />{rating.toFixed(1)} ({product.reviewCount ?? reviews.length})</span>
            <span className="sold-pill">{product.soldCount ?? 50} {s.t('soldBadge')}</span>
            {product.inStock ? <span className="stock-pill"><span className="stock-dot" />{s.t('inStockBadge')}</span> : <span className="sold-pill">{s.t('outOfStock')}</span>}
          </div>
          <p className="pdp-lead">{s.description(product)}</p>

          <div className="buy-box">
            {product.plans && product.plans.length > 0 && <fieldset className="option-group">
              <legend>{s.t('selectPlan')}</legend>
              <div className="option-grid">
                {product.plans.map(pl => <button type="button" key={pl.id} className={pl.id === planId ? 'option-chip active' : 'option-chip'} aria-pressed={pl.id === planId} onClick={() => setPlanId(pl.id)}>
                  <span>{pl.label}</span><strong>{s.formatPrice(pl.prices[s.currency])}</strong>{pl.id === planId && <Check size={15} className="option-check" aria-hidden="true" />}
                </button>)}
              </div>
            </fieldset>}
            {product.regions && product.regions.length > 0 && <fieldset className="option-group">
              <legend>{s.t('selectRegion')}</legend>
              <div className="option-grid">
                {product.regions.map(r => <button type="button" key={r.id} className={r.id === region ? 'option-chip active' : 'option-chip'} aria-pressed={r.id === region} onClick={() => setRegion(r.id)}>
                  <span>{r.flag} {r.label}</span>{r.id === region && <Check size={15} className="option-check" aria-hidden="true" />}
                </button>)}
              </div>
            </fieldset>}
            <label className="pdp-field"><span>{fieldLabel}</span><input value={playerAccount} maxLength={160} onChange={e => setPlayerAccount(e.target.value)} placeholder={fieldLabel} /></label>

            <div className="pdp-price-row">
              <div><span className="muted">{s.t('priceLabel')}</span><strong key={planId + s.currency} className="pdp-price">{s.formatPrice(activePrice)}</strong></div>
              <div className="pdp-pay-logos" aria-label={s.t('acceptedPayments')}>{PAYMENT_LOGOS.filter(k => k !== 'visa' || s.onlinePayment.enabled).map(k => <img key={k} src={paymentLogo(k)} alt="" width="26" height="26" />)}</div>
            </div>
            <div className="pdp-actions">
              <button type="button" className="button primary shine button-lg" disabled={!product.inStock} onClick={() => addToCart(true)}><Zap size={18} />{s.t('buyNow')}</button>
              <button type="button" className={justAdded ? 'button secondary button-lg added' : 'button secondary button-lg'} disabled={!product.inStock} onClick={() => addToCart(false)}>{justAdded ? <Check size={18} /> : <ShoppingBag size={18} />}{justAdded ? s.t('added') : s.t('add')}</button>
            </div>
            <p className="buy-note"><PackageCheck size={15} />{s.t('buyBoxNote')}</p>
            {product.trailerUrl && <a className="text-link" href={product.trailerUrl} target="_blank" rel="noopener noreferrer"><PlayCircle size={18} />{s.t('watchTrailer')}</a>}
            {product.slug === 'pack-1000-games' && <button type="button" className="text-link" onClick={() => s.setModal('library')}><Gamepad2 size={18} />{s.t('library')}</button>}
          </div>
        </div>
      </div>
    </section>

    <section className="container pdp-details">
      <div className="pdp-details-main">
        {showIncluded && <article className="pdp-card" data-reveal>
          <h2>{s.t('included')}</h2>
          <ul className="included-list">{product.keyGames.map(g => <li key={g}><Check size={15} />{g}</li>)}</ul>
        </article>}
        {product.specs && <article className="pdp-card" data-reveal>
          <h2><Cpu size={20} className="accent" /> {s.t('specsTitle')}</h2>
          <div className="specs-grid">
            {(['min', 'rec'] as const).map(tier => <div key={tier} className="specs-card">
              <strong>{s.t(tier === 'min' ? 'specsMin' : 'specsRec')}</strong>
              <dl>{(['os', 'cpu', 'ram', 'gpu', 'storage'] as const).map(k => <div key={k}><dt>{k === 'storage' ? 'SSD' : k.toUpperCase()}</dt><dd>{product.specs![tier][k]}</dd></div>)}</dl>
            </div>)}
          </div>
        </article>}
        <article className="pdp-card" data-reveal>
          <h2>{s.t('reviewsTitle')} <span className="muted">({reviews.length})</span></h2>
          <div className="review-summary"><strong>{rating.toFixed(1)}</strong><span className="stars" aria-hidden="true">{'★'.repeat(Math.round(rating))}</span><span className="muted">{product.reviewCount ?? reviews.length}</span></div>
          {reviews.length > 0 && <div className="reviews-list">
            {reviews.slice(0, 6).map(rev => <div key={rev.id} className="review-card">
              <div className="review-head"><span className="review-avatar" aria-hidden="true">{rev.authorName.slice(0, 1).toUpperCase()}</span><strong>{rev.authorName}</strong>{rev.verifiedPurchase && <span className="stock-pill">✓ {s.t('verifiedBuyer')}</span>}<span className="rating-pill">{'★'.repeat(rev.rating)}</span></div>
              <p>{rev.comment}</p>
            </div>)}
          </div>}
          <form className="form-stack review-form" onSubmit={submitReview}>
            <h3>{s.t('writeReview')}</h3>
            <label>{s.t('yourRating')}
              <select value={ratingVal} onChange={e => setRatingVal(Number(e.target.value))}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{'★'.repeat(n)} ({n}/5)</option>)}</select>
            </label>
            <label>{s.t('yourComment')}
              <input value={commentVal} onChange={e => setCommentVal(e.target.value)} minLength={3} maxLength={500} placeholder={s.t('yourComment')} required />
            </label>
            <button className="button secondary" disabled={submittingReview}>{s.t('submitReview')}</button>
          </form>
        </article>
      </div>
    </section>

    {related.length > 0 && <section className="container section">
      <div className="section-heading" data-reveal><div><p className="eyebrow accent">IONARA SELECT</p><h2>{s.t('relatedTitle')}</h2></div><Link className="text-link" href="/catalogue">{s.t('seeAll')}<ChevronRight size={17} className="flip-rtl" /></Link></div>
      <div className="product-grid">{related.map((p, i) => <ProductCard key={p.slug} product={p} index={i} />)}</div>
    </section>}

    <div className={product.inStock ? 'mobile-buy-bar' : 'mobile-buy-bar hidden'}>
      <div><span className="muted">{s.title(product)}</span><strong className="pdp-price">{s.formatPrice(activePrice)}</strong></div>
      <button type="button" className="button primary" disabled={!product.inStock} onClick={() => addToCart(true)}><Zap size={17} />{s.t('buyNow')}</button>
    </div>

    <div className="container pdp-back"><Link className="text-link" href="/catalogue"><ArrowLeft size={17} className="flip-rtl" />{s.t('backToCatalog')}</Link></div>
  </>;
}
