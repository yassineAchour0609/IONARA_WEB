import type { Metadata } from 'next';
import { ProfilePage } from '@/components/Profile';
export const metadata: Metadata = { title: 'Mon profil | IONARA', robots: { index: false } };
export default function Page() { return <ProfilePage />; }
