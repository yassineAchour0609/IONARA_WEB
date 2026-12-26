'use client';
import Link from 'next/link';
import { ArrowRight, BadgePercent, Gamepad2, Layers3, Clock3, CreditCard, Coins, Gift, type LucideIcon } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import type { MessageKey } from '@/i18n';
import type { Product } from '@/types';
import type { CSSProperties, PointerEventHandler } from 'react';
import { coverSrc } from '@/lib/covers';

// Content of the "Catalogue" mega menu. Everything is derived from the live catalog
// (PostgreSQL products loaded by ShopContext), so categories, platforms, top-ups and the
// "popular right now" row follow what is managed from /admin, without hardcoded products.

const categoryOrder: { key: MessageKey; icon: LucideIcon }[] = [
  { key: 'nouveautes', icon: Gamepad2 },
  { key: 'steam', icon: Layers3 },
  { key: 'preorder', icon: Clock3 },
  { key: 'passes', icon: CreditCard },
  { key: 'currencies', icon: Coins },
  { key: 'giftcards', icon: Gift },
];
const topUpCategories = ['currencies', 'giftcards'];

// Platform icon from the free-text platform name ("Steam / EA", "Xbox / PC"...).
const platformIcons: [RegExp, string][] = [
  [/steam/i, 'steam'], [/playstation|psn|ps5|ps4/i, 'playstation'], [/xbox/i, 'xbox'], [/riot|valorant/i, 'riot'],
  [/rockstar/i, 'rockstar'], [/roblox/i, 'roblox'], [/\bea\b|ea app|origin/i, 'ea'], [/epic/i, 'epic'], [/google/i, 'google-play'],
];
export function platformIcon(platform: string) {
  const hit = platformIcons.find(([re]) => re.test(platform));
  return hit ? `/assets/platforms/${hit[1]}.svg` : null;
}

const sold = (p: Product) => p.soldCount ?? 0;

// Price in the selected currency, or "From <lowest amount>" for products sold by amount (gift cards).
export function priceLabel(s: ReturnType<typeof useShop>, p: Product) {
  const direct = p.prices[s.currency];
  if (direct !== null && direct !== undefined) return s.formatPrice(direct);
  const plans = (p.plans || []).map(pl => pl.prices[s.currency]).filter((v): v is number => typeof v === 'number');
  return plans.length ? s.t('megaFrom') + ' ' + s.formatPrice(Math.min(...plans)) : s.formatPrice(null);
}

// The crossed-out price that goes with priceLabel during a sale.
export function oldPrice(s: ReturnType<typeof useShop>, p: Product): number | null {
  if (typeof p.prices[s.currency] === 'number') return p.compareAtPrices?.[s.currency] ?? null;
  const plans = (p.plans || []).map(pl => pl.compareAtPrices?.[s.currency]).filter((v): v is number => typeof v === 'number');
  return plans.length ? Math.min(...plans) : null;
}

export function useMegaMenuData() {
  const s = useShop();
  const visible = s.catalog.filter(p => p.active !== false);
  const categories = categoryOrder.map(({ key, icon }) => {
    const items = visible.filter(p => p.category === key);
    const platforms = [...new Set(items.map(p => p.platform).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return { key, icon, count: items.length, platforms };
  }).filter(c => c.count > 0)
    // From the blue to the pink of the logo, one step for each category.
    .map((c, i, all) => ({ ...c, hue: { '--hue': `color-mix(in oklch, #8c9bff, #ff86cf ${Math.round(i / Math.max(all.length - 1, 1) * 100)}%)` } as CSSProperties }));
  const topUps = visible.filter(p => topUpCategories.includes(p.category)).sort((a, b) => Number(b.featured) - Number(a.featured) || sold(b) - sold(a)).slice(0, 4);
  const popular = visible.filter(p => !topUpCategories.includes(p.category)).sort((a, b) => Number(b.inStock) - Number(a.inStock) || Number(b.featured) - Number(a.featured) || sold(b) - sold(a)).slice(0, 6);
  return { categories, topUps, popular };
}

export default function CatalogMegaMenu({ id, onNavigate, variant = 'panel', onPointerEnter, onPointerLeave }: { id?: string; onNavigate: () => void; variant?: 'panel' | 'mobile'; onPointerEnter?: PointerEventHandler; onPointerLeave?: PointerEventHandler }) {
  const s = useShop();
  const { categories, topUps, popular } = useMegaMenuData();
  const price = (p: Product) => priceLabel(s, p);
  const half = Math.ceil(categories.length / 2);
  const columns = variant === 'mobile' ? [categories] : [categories.slice(0, half), categories.slice(half)];

  return <div id={id} className={'mega-menu mega-' + variant} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
    <Link href="/#packs" className="mega-deal" onClick={onNavigate}>
      <BadgePercent size={18} aria-hidden="true" />
      <span className="mega-deal-text"><strong>{s.t('megaDealsTitle')}</strong><small>{s.t('megaDealsText')}</small></span>
      <span className="mega-deal-badge">{s.t('megaDealsBadge')}</span>
    </Link>

    <div className="mega-body">
      <div className="mega-categories">
        <div className="mega-section-head"><p className="mega-label">{s.t('categories')}</p><Link href="/catalogue" className="mega-view-all" onClick={onNavigate}>{s.t('megaAllCatalogue')}<ArrowRight size={14} className="flip-rtl" /></Link></div>
        <div className="mega-columns">
          {columns.map((col, ci) => <div className="mega-column" key={ci}>
            {col.map(({ key, icon: Icon, count, platforms, hue }) => <div className="mega-group" key={key} style={hue}>
              <Link href={'/catalogue?category=' + key} className="mega-group-title" onClick={onNavigate}>
                <Icon size={17} aria-hidden="true" /><span>{s.t(key)}</span><span className="mega-count">{count}</span>
              </Link>
              {platforms.length > 0 && <ul>
                {platforms.map(pf => {
                  const icon = platformIcon(pf);
                  return <li key={pf}><Link href={'/catalogue?category=' + key + '&platform=' + encodeURIComponent(pf)} onClick={onNavigate}>
                    {icon ? <img src={icon} alt="" width="16" height="16" /> : <span className="mega-dot" aria-hidden="true" />}
                    <span>{pf}</span>
                  </Link></li>;
                })}
              </ul>}
            </div>)}
          </div>)}
        </div>
      </div>

      {topUps.length > 0 && <aside className="mega-topups" aria-label={s.t('megaPopularTopups')}>
        <p className="mega-label"><Coins size={13} />{s.t('megaPopularTopups')}</p>
        <div className="mega-chips">
          {topUps.map(p => <Link key={p.slug} href={'/produit/' + p.slug} className="mega-chip" onClick={onNavigate}>
            <img src={coverSrc(p.image)} alt="" width="32" height="40" loading="lazy" />
            <span><strong>{s.title(p)}</strong><small>{price(p)}</small></span>
          </Link>)}
        </div>
      </aside>}
    </div>

    {popular.length > 0 && <div className="mega-popular">
      <div className="mega-section-head"><p className="mega-label">{s.t('megaPopularNow')}</p><Link href="/catalogue" className="mega-view-all" onClick={onNavigate}>{s.t('seeAll')}<ArrowRight size={14} className="flip-rtl" /></Link></div>
      <ul className="mega-cards">
        {popular.map(p => <li key={p.slug}><Link href={'/produit/' + p.slug} className="mega-card" onClick={onNavigate}>
          <span className="mega-card-media"><img src={coverSrc(p.image)} alt="" width="120" height="150" loading="lazy" /></span>
          <strong>{s.title(p)}</strong>
          <small>{price(p)}</small>
        </Link></li>)}
      </ul>
    </div>}
  </div>;
}
