import type { Metadata } from 'next';
import { MyOrdersPage } from '@/components/MyOrders';
export const metadata: Metadata = { title: 'Mes commandes | IONARA', robots: { index: false } };
export default function Page() { return <MyOrdersPage />; }
