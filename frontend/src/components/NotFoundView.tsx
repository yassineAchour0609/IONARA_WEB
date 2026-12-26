'use client';
import Link from 'next/link';
import { useShop } from '@/context/ShopContext';
import { PageHero } from './PageHero';
import { ProductCard } from './ProductCard';
import { useMegaMenuData } from './CatalogMegaMenu';

/** Unknown address or product: says so, then offers a way on with popular products. */
export function NotFoundView() {
  const s = useShop();
  const { popular } = useMegaMenuData();
  return <section className="container section">
    <PageHero title="404" text={s.t('NOT_FOUND')} products={popular}>
      <div className="button-row">
        <Link className="button primary" href="/catalogue">{s.t('backToCatalog')}</Link>
        <Link className="button secondary" href="/">{s.t('home')}</Link>
      </div>
    </PageHero>
    {popular.length > 0 && <div className="product-grid related-grid">{popular.map(p => <ProductCard key={p.slug} product={p} />)}</div>}
  </section>;
}
