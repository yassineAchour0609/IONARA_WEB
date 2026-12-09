import type { Metadata } from 'next';
import { CartPage } from '@/components/CheckoutPages';
export const metadata: Metadata = { title: 'Panier | IONARA', robots: { index: false } };
export default function Page() { return <CartPage />; }
