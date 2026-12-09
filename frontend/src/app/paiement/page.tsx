import type { Metadata } from 'next';
import { CheckoutPage } from '@/components/CheckoutPages';
export const metadata: Metadata = { title: 'Paiement | IONARA', robots: { index: false } };
export default function Page() { return <CheckoutPage />; }
