'use client';
import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { usePageRouter } from '@/components/PageTransition';
import { dictionaries, intlLocale, type Locale, type MessageKey } from '@/i18n';
import { regionName } from '@/lib/regions';
import { api, ApiError } from '@/lib/api';
import type { CartItem, CurrencyCode, Product, Promo, User } from '@/types';

export type AuthView = 'login' | 'register' | 'forgot' | 'reset';
const itemKey = (i: { slug: string; planId?: string; region?: string }) => [i.slug, i.planId, i.region].filter(Boolean).join(':');

function useStore(initialLocale: Locale, initialCatalog: Product[]) {
  const router = useRouter();
  const pages = usePageRouter();
  const [locale, setLocaleState] = useState(initialLocale);
  const [chosenCurrency, setCurrencyState] = useState<CurrencyCode>('TND');
  const [catalog, setCatalog] = useState<Product[]>(initialCatalog);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [modal, setModal] = useState<'auth' | 'library' | 'account' | 'legal' | 'track' | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  // Product whose game list the library window shows.
  const [librarySlug, setLibrarySlug] = useState('');
  const openLibrary = useCallback((slug: string) => { setLibrarySlug(slug); setModal('library'); }, []);
  const [toast, setToast] = useState('');
  const [promo, setPromo] = useState<Promo | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [authView, setAuthView] = useState<AuthView>('login');
  const [resetToken, setResetToken] = useState('');
  const [authError, setAuthError] = useState('');
  const [config, setConfig] = useState({ googleClientId: '', discordEnabled: false, turnstileSiteKey: '', passwordReset: false, contactEmail: 'IonaraShop@outlook.fr', whatsapp: '21627031500', instagram: 'https://www.instagram.com/ionara_shop/' });
  const [onlinePayment, setOnlinePayment] = useState<{ enabled: boolean; provider: string | null; currencies: CurrencyCode[]; crypto: boolean; trc20: { enabled: boolean; address: string | null } }>({ enabled: false, provider: null, currencies: ['TND'], crypto: false, trc20: { enabled: false, address: null } });
  const t = (key: MessageKey): string => dictionaries[locale][key];
  const errorText = (error: unknown) => t(error instanceof ApiError && error.code in dictionaries.fr ? error.code as MessageKey : 'SERVICE_UNAVAILABLE');
  // The API says which currencies are offered (TND only for now): a currency saved earlier is ignored until it is back.
  const currency: CurrencyCode = onlinePayment.currencies.includes(chosenCurrency) ? chosenCurrency : 'TND';
  const formatPrice = (value: number | null, code = currency) => value === null ? t('unpriced') : value === 0 ? t('freePrice') : new Intl.NumberFormat(intlLocale[locale], { style: 'currency', currency: code }).format(value);
  const title = (p: Product) => p.slug === 'pack-1000-games' ? t('packTitle') : p.slug === 'xbox-game-pass-ultimate-1year' ? t('passYear') : p.slug === 'xbox-game-pass-ultimate-6months' ? t('passHalf') : p.slug === 'ionara-gift-card' ? t('giftCardTitle') : p.title.replace(/(\d) (?=\d{3}(?!\d))/g, '$1\u00a0');
  const description = (p: Product) => p.description || t(({ steam: 'steamDesc', preorder: 'preorderDesc', passes: 'passesDesc', currencies: 'currenciesDesc', giftcards: 'giftcardsDesc' } as Record<string, MessageKey>)[p.category] || 'gameDesc');
  const refreshCatalog = useCallback(() => {
    api<{ data: Product[] }>('/products').then(res => {
      if (Array.isArray(res.data)) setCatalog(res.data);
    }).catch(() => {});
  }, []);
  const refreshUser = useCallback(() => {
    api<{ user: User }>('/auth/me').then(data => setUser(data.user)).catch(() => setUser(null));
  }, []);
  const firstCatalog = useRef(initialCatalog);
  useEffect(() => {
    // When the API was unreachable during the server render the catalog is empty: keep the saved cart as is.
    const known = firstCatalog.current;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('ionara_cart_v2') || '[]');
      if (Array.isArray(saved)) {
        const seen = new Set<string>();
        setCart(saved.filter((item): item is CartItem => {
          if (!item || typeof item !== 'object') return false;
          const prod = known.find(p => p.slug === item.slug);
          const checkProduct = known.length > 0;
          const planOk = !checkProduct || !item.planId || Boolean(prod?.plans?.some(pl => pl.id === item.planId && (!pl.region || pl.region === item.region)));
          const regionOk = !checkProduct || (item.region === undefined ? !prod?.regions?.length : Boolean(prod?.regions?.some(r => r.id === item.region)));
          const key = itemKey(item);
          const valid = typeof item.slug === 'string' && (!checkProduct || Boolean(prod)) && planOk && regionOk && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 10 && !seen.has(key);
          if (valid) seen.add(key);
          return valid;
        }).slice(0, 50));
      }
      const savedFavs: unknown = JSON.parse(localStorage.getItem('ionara_favorites_v1') || '[]');
      if (Array.isArray(savedFavs)) setFavorites(savedFavs.filter((s): s is string => typeof s === 'string' && (!known.length || known.some(p => p.slug === s))));
      const savedCurrency = localStorage.getItem('ionara_currency_v2');
      if (['TND','EUR','USD'].includes(savedCurrency || '')) setCurrencyState(savedCurrency as CurrencyCode);
      for (const key of ['ionara_token', 'ionara_user']) localStorage.removeItem(key);
    } catch { /* Storage may be blocked; the shop still works in memory. */ }
    setReady(true);
    refreshUser();
    refreshCatalog();
    api<typeof config>('/config').then(c => setConfig(old => ({ ...old, ...c }))).catch(() => {});
    api<typeof onlinePayment>('/payments/config').then(c => setOnlinePayment({ ...c, currencies: c.currencies || ['TND'], crypto: Boolean(c.crypto), trc20: c.trc20 || { enabled: false, address: null } })).catch(() => {});
  }, [refreshCatalog, refreshUser]);
  useEffect(() => {
    // Links that land on the shop: password reset e-mail (?reset=…) and the Discord sign-in return (?auth=… / ?auth_error=…).
    const params = new URLSearchParams(window.location.search);
    const reset = params.get('reset'), auth = params.get('auth'), authFailure = params.get('auth_error');
    if (!reset && !auth && !authFailure) return;
    for (const key of ['reset', 'auth', 'auth_error']) params.delete(key);
    window.history.replaceState(null, '', window.location.pathname + (params.size ? '?' + params : '') + window.location.hash);
    // Applied after the first render so the dialog opens over the hydrated page.
    queueMicrotask(() => {
      if (reset && /^[0-9a-f]{64}$/.test(reset)) { setResetToken(reset); setAuthView('reset'); setAuthError(''); setModal('auth'); }
      else if (auth === 'discord') { refreshUser(); setToast(t('discordWelcome')); }
      else if (authFailure) { setAuthView('login'); setAuthError(authFailure in dictionaries.fr ? authFailure : 'DISCORD_AUTH_FAILED'); setModal('auth'); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // Return from the payment gateway: ?payment=success|failed&order=ION-...
    const params = new URLSearchParams(window.location.search);
    const result = params.get('payment'), orderNumber = params.get('order');
    if (!result || !orderNumber) return;
    params.delete('payment'); params.delete('order');
    window.history.replaceState(null, '', window.location.pathname + (params.size ? '?' + params : '') + window.location.hash);
    api<{ order: { paymentStatus: string } }>('/orders/' + encodeURIComponent(orderNumber) + '/pay/verify', {})
      .then(data => {
        const paid = data.order.paymentStatus === 'paid';
        setToast(t(paid ? 'paymentConfirmed' : 'paymentNotCompleted'));
        // A confirmed card payment goes straight to the order page, where the accounts show up.
        if (paid) pages.push('/mes-commandes/' + encodeURIComponent(orderNumber));
      })
      .catch(error => setToast(errorText(error)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem('ionara_cart_v2', JSON.stringify(cart));
      localStorage.setItem('ionara_favorites_v1', JSON.stringify(favorites));
      localStorage.setItem('ionara_currency_v2', chosenCurrency);
    } catch { /* Private browsing may disable storage. */ }
  }, [cart, favorites, chosenCurrency, ready]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  // Flash sales: the catalog is read again when the next one ends, so the normal price comes back without a reload.
  useEffect(() => {
    const ends = catalog.map(p => p.sale?.endsAt ? new Date(p.sale.endsAt).getTime() : NaN).filter(Number.isFinite);
    if (!ends.length) return;
    const left = Math.min(...ends) - Date.now();
    // A sale still listed after its end means this device's clock is ahead: ask again a little later.
    const timer = setTimeout(refreshCatalog, left > 0 ? Math.min(left + 500, 6 * 3600e3) : 15e3);
    return () => clearTimeout(timer);
  }, [catalog, refreshCatalog]);
  function setLocale(value: Locale) {
    setLocaleState(value);
    document.cookie = 'ionara_locale=' + value + ';path=/;max-age=31536000;samesite=lax';
    document.documentElement.lang = value;
    document.documentElement.dir = value === 'ar' ? 'rtl' : 'ltr';
    router.refresh();
  }
  const close = useCallback(() => { setModal(null); setProduct(null); setAuthError(''); }, []);
  const openAuth = useCallback((view: AuthView = 'login') => { setAuthView(view); setAuthError(''); setModal('auth'); }, []);
  const openCart = useCallback(() => { setModal(null); setProduct(null); pages.push('/panier'); }, [pages]);
  const add = (p: Product, planId?: string, playerAccount?: string, region?: string) => {
    const regionId = p.regions?.length ? (p.regions.some(r => r.id === region) ? region : p.defaultRegion || p.regions[0].id) : undefined;
    const targetKey = itemKey({ slug: p.slug, planId, region: regionId });
    const cleanAccount = playerAccount?.trim() || undefined;
    setCart(old => {
      const existing = old.find(i => itemKey(i) === targetKey);
      return existing
        ? old.map(i => itemKey(i) === targetKey ? { ...i, quantity: Math.min(10, i.quantity + 1), ...(cleanAccount ? { playerAccount: cleanAccount } : {}) } : i)
        : [...old, { slug: p.slug, ...(planId ? { planId } : {}), ...(regionId ? { region: regionId } : {}), ...(cleanAccount ? { playerAccount: cleanAccount } : {}), quantity: 1 }];
    });
    setToast(t('added'));
  };
  const addBundle = (slugs: string[], tier: 3 | 5) => {
    setCart(old => {
      const next = [...old];
      for (const slug of slugs) {
        const idx = next.findIndex(i => itemKey(i) === slug);
        if (idx >= 0) next[idx] = { ...next[idx], quantity: Math.min(10, next[idx].quantity + 1) };
        else next.push({ slug, quantity: 1 });
      }
      return next;
    });
    setPromo(tier === 5 ? { code: 'BUNDLE5', percent: 25, minQuantity: 5 } : { code: 'BUNDLE3', percent: 15, minQuantity: 3 });
    setToast(t('promoApplied'));
    openCart();
  };
  const toggleFavorite = (slug: string) => {
    setFavorites(old => {
      const exists = old.includes(slug);
      setToast(t(exists ? 'favoriteRemoved' : 'favoriteAdded'));
      return exists ? old.filter(s => s !== slug) : [...old, slug];
    });
  };
  const updateQuantity = (keyOrSlug: string, quantity: number) => setCart(old => quantity < 1 ? old.filter(i => itemKey(i) !== keyOrSlug && i.slug !== keyOrSlug) : old.map(i => (itemKey(i) === keyOrSlug || i.slug === keyOrSlug) ? { ...i, quantity: Math.min(10, quantity) } : i));
  // Lines whose product was removed or hidden from the admin panel are dropped from the cart.
  const lines = cart.filter(item => catalog.some(p => p.slug === item.slug)).map(item => {
    const product = catalog.find(p => p.slug === item.slug)!;
    const plan = item.planId ? product.plans?.find(pl => pl.id === item.planId) : undefined;
    const unitPrice = (plan || product).prices[currency];
    const oldUnitPrice = (plan || product).compareAtPrices?.[currency] ?? null;
    const region = item.region ? product.regions?.find(r => r.id === item.region) : undefined;
    const details = [plan?.label, region && regionName(region, locale)].filter(Boolean).join(' · ');
    const displayTitle = details ? `${title(product)} (${details})` : title(product);
    return { ...item, key: itemKey(item), product, plan, unitPrice, oldUnitPrice, displayTitle };
  });
  const missingPrice = lines.some(line => line.unitPrice === null);
  const precision = currency === 'TND' ? 1000 : 100;
  const subtotalUnits = lines.reduce((sum, line) => sum + Math.round((line.unitPrice || 0) * precision) * line.quantity, 0);
  const totalQty = lines.reduce((sum, line) => sum + line.quantity, 0);
  // A bundle code only counts while the cart holds enough items.
  const appliedPromo = promo && totalQty >= (promo.minQuantity || 0) ? promo : null;
  const discountUnits = Math.round(subtotalUnits * (appliedPromo?.percent || 0) / 100);
  const subtotal = subtotalUnits / precision, discount = discountUnits / precision, total = (subtotalUnits - discountUnits) / precision;
  async function logout() {
    try { await api('/auth/logout', {}); setUser(null); close(); } catch (error) { setToast(errorText(error)); }
  }
  return { librarySlug, openLibrary, locale, setLocale, currency, setCurrency: setCurrencyState, t, formatPrice, title, description, errorText, catalog, refreshCatalog, refreshUser, cart, lines, add, addBundle, updateQuantity, clearCart: () => { setCart([]); setPromo(null); }, favorites, toggleFavorite, user, setUser, modal, setModal, openAuth, authView, setAuthView, resetToken, authError, setAuthError, openCart, product, setProduct, close, toast, setToast, promo, setPromo, appliedPromo, subtotal, discount, total, missingPrice, logout, config, onlinePayment, ready };
}
type Shop = ReturnType<typeof useStore>;
const Context = createContext<Shop | null>(null);
export function ShopProvider({ children, locale, initialCatalog }: { children: ReactNode; locale: Locale; initialCatalog: Product[] }) {
  const shop = useStore(locale, initialCatalog);
  return <Context.Provider value={shop}>{children}</Context.Provider>;
}
export function useShop() { const shop = useContext(Context); if (!shop) throw new Error('ShopProvider is missing'); return shop; }
