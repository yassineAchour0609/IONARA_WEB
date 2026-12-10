import type { Metadata } from 'next';
import { OrderDetailPage } from '@/components/MyOrders';

export const metadata: Metadata = { title: 'Ma commande | IONARA', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ order: string }> }) {
  const { order } = await params;
  return <OrderDetailPage orderNumber={decodeURIComponent(order)} />;
}
