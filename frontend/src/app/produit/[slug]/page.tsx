import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { dictionaries, validLocale } from '@/i18n';
import { fetchProduct } from '@/lib/server-api';
import { ProductPage } from '@/components/ProductPage';

// Products come from the database (admin panel), so the page is rendered on each request.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await fetchProduct(slug);
  if (!product) return {};
  const locale = validLocale((await cookies()).get('ionara_locale')?.value);
  return { title: product.title + ' | IONARA', description: product.description || dictionaries[locale].heroText, openGraph: { images: [product.image] } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // null: the API says the product does not exist. undefined: the API is unreachable, so the client retries.
  if ((await fetchProduct(slug)) === null) notFound();
  return <ProductPage key={slug} slug={slug} />;
}
