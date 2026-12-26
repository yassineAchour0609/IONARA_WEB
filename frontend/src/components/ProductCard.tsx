'use client';
import Link from 'next/link';
import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Plus, Heart, Star, ChevronRight, Gamepad2 } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import type { Product } from '@/types';
import type { MessageKey } from '@/i18n';
import { coverSrc } from '@/lib/covers';
import { useTint } from '@/lib/useTint';
import { oldPrice, platformIcon, priceLabel } from './CatalogMegaMenu';
import { formatCount } from './GameLibrary';
import { Countdown, OldPrice } from './Price';

// One badge at most per card, by priority.
function badgeFor(p: Product): { key: MessageKey; tone: string } | null {
  if (!p.inStock) return { key: 'outOfStock', tone: 'neutral' };
  if (p.category === 'preorder') return { key: 'preorderBadge', tone: 'info' };
  if (p.featured) return { key: 'popularBadge', tone: 'brand' };
  return null;
}

export function ProductCard({ product, eager = false }: { product: Product; eager?: boolean }) {
  const s = useShop();
  const live = s.catalog.find(p => p.slug === product.slug) || product;
  const cover = useRef<HTMLImageElement>(null);
  const tint = useTint(live.image, cover);
  const fav = s.favorites.includes(live.slug);
  const title = s.title(live);
  const href = '/produit/' + live.slug;
  const sale = live.inStock ? live.sale : undefined;
  const badge = sale ? null : badgeFor(live);
  const icon = platformIcon(live.platform);
  // Products sold in several options (amounts, durations, regions) are chosen on their page.
  const hasOptions = Boolean(live.plans?.length) || (live.regions?.length || 0) > 1;
  // The light under the pointer follows it across the card (CSS variables, no re-render).
  const glow = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
    e.currentTarget.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
  };
  return <article className="product-card" onPointerMove={glow} style={{ '--tint': tint } as CSSProperties}>
    <div className="product-media">
      <Link href={href} className="product-image" tabIndex={-1} aria-hidden="true">
        <img ref={cover} src={coverSrc(live.image)} alt="" width="480" height="600" loading={eager ? 'eager' : 'lazy'} />
      </Link>
      {sale && <span className="product-badge sale"><bdi dir="ltr">−{sale.percent} %</bdi></span>}
      {badge && <span className={'product-badge ' + badge.tone}>{s.t(badge.key)}</span>}
      {!!live.libraryCount && <span className="product-games"><Gamepad2 size={13} aria-hidden="true" />{s.t('libraryGamesCount').replace('{n}', formatCount(live.libraryCount, s.locale))}</span>}
      <button type="button" className={fav ? 'fav-button active' : 'fav-button'} aria-label={s.t('favorites') + ': ' + title} aria-pressed={fav} onClick={() => s.toggleFavorite(live.slug)}>
        <Heart size={16} fill={fav ? 'currentColor' : 'none'} />
      </button>
    </div>
    <div className="product-info">
      <p className="product-platform">{icon && <img src={icon} alt="" width="14" height="14" />}<span>{live.platform}</span></p>
      <h3 className="product-title"><Link href={href}>{title}</Link></h3>
      {typeof live.rating === 'number' && !!live.reviewCount && <p className="product-rating"><Star size={13} fill="currentColor" aria-hidden="true" /><span>{live.rating.toFixed(1)}</span>{typeof live.soldCount === 'number' && <span className="product-sold">· {live.soldCount} {s.t('soldBadge')}</span>}</p>}
      {sale?.endsAt && <Countdown endsAt={sale.endsAt} compact />}
      <div className="product-bottom">
        <span className="price-stack"><OldPrice value={oldPrice(s, live)} /><span className="price">{priceLabel(s, live)}</span></span>
        {hasOptions
          ? <Link href={href} className="icon-button add-button" aria-label={s.t('chooseOption') + ': ' + title} title={s.t('chooseOption')}><ChevronRight size={19} className="flip-rtl" /></Link>
          : <button type="button" className="icon-button add-button" aria-label={s.t('add') + ': ' + title} title={s.t('add')} disabled={!live.inStock} onClick={() => s.add(live)}><Plus size={19} /></button>}
      </div>
    </div>
  </article>;
}
