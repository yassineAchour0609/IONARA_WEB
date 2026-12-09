import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { PRODUCTS } from '@/data/products';
import { dictionaries, validLocale } from '@/i18n';
import { ProductPage } from '@/components/ProductPage';

export function generateStaticParams() {
  return PRODUCTS.map(p => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = PRODUCTS.find(p => p.slug === slug);
  if (!product) return {};
  const locale = validLocale((await cookies()).get('ionara_locale')?.value);
  return { title: product.title + ' | IONARA', description: dictionaries[locale].heroText, openGraph: { images: [product.image] } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!PRODUCTS.some(p => p.slug === slug)) notFound();
  return <ProductPage key={slug} slug={slug} />;
}
