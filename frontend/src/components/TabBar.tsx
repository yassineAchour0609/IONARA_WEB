'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { House, LayoutGrid, Package, ShoppingCart, UserRound } from 'lucide-react';
import { useShop } from '@/context/ShopContext';

/**
 * Phone navigation within thumb reach. A page with its own purchase bar (product, cart, payment)
 * shows that bar instead: see .mobile-buy-bar in mobile.css.
 */
export default function TabBar() {
  const s = useShop();
  const path = usePathname();
  if (path.startsWith('/admin') || path.startsWith('/paiement')) return null;
  const count = s.cart.reduce((n, item) => n + item.quantity, 0);
  const tabs = [
    { href: '/', label: s.t('home'), Icon: House, active: path === '/' },
    { href: '/catalogue', label: s.t('catalogue'), Icon: LayoutGrid, active: path === '/catalogue' || path.startsWith('/produit') },
    { href: '/panier', label: s.t('cart'), Icon: ShoppingCart, active: path === '/panier', count },
    { href: '/mes-commandes', label: s.t('tabOrders'), Icon: Package, active: path.startsWith('/mes-commandes') },
  ];
  return <nav className="tab-bar" aria-label={s.t('tabBarLabel')}>
    {tabs.map(({ href, label, Icon, active, count: n }) => <Link key={href} href={href} aria-current={active ? 'page' : undefined}>
      <span className="tab-icon"><Icon size={22} aria-hidden="true" />{!!n && <span key={n} className="cart-count">{n}</span>}</span>
      <span className="tab-label">{label}</span>
    </Link>)}
    <button type="button" aria-current={path === '/profil' ? 'page' : undefined} onClick={() => s.user ? s.setModal('account') : s.openAuth()}>
      <span className="tab-icon"><UserRound size={22} aria-hidden="true" /></span>
      <span className="tab-label">{s.t('tabAccount')}</span>
    </button>
  </nav>;
}
