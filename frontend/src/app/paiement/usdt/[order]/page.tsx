import type { Metadata } from 'next';
import { UsdtPaymentPage } from '@/components/UsdtPayment';

export const metadata: Metadata = { title: 'Paiement USDT | IONARA', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ order: string }> }) {
  const { order } = await params;
  return <UsdtPaymentPage orderNumber={decodeURIComponent(order)} />;
}
