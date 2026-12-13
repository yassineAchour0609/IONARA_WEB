'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Search, Copy, MessageCircle, Instagram, Gift, Coins, Receipt, KeyRound, CreditCard, Clock, XCircle, ShieldCheck, Sparkles, Heart, LayoutDashboard, ChevronRight, LogOut } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import { intlLocale, type MessageKey } from '@/i18n';
import type { Order } from '@/types';
import Dialog from './Dialog';
import AuthDialog from './AuthDialog';

const PAY_LABEL_KEYS: Record<string, MessageKey> = {
  d17: 'payD17',
  flouci: 'payFlouci',
  wafacash: 'payWafacash',
  isizitounapayment: 'payIzi',
  izi: 'payIzi',
  virmentbancaire: 'payVirement',
  virement: 'payVirement',
  'solde ooredoo': 'payOoredoo',
  solde_ooredoo: 'payOoredoo',
  ooredoo: 'payOoredoo',
  crypto: 'payCrypto',
  redotpay: 'payRedotpay',
  manual: 'payManual',
  online: 'payCard',
  usdt_trc20: 'payTrc20',
};

// Starts a hosted payment session for the order and sends the browser to the gateway page.
export async function redirectToPayment(orderNumber: string) {
  const { payUrl } = await api<{ payUrl: string }>('/orders/' + encodeURIComponent(orderNumber) + '/pay', {});
  window.location.assign(payUrl);
}

export const payLabelKey = (method?: string): MessageKey => (method && PAY_LABEL_KEYS[method]) || 'payD17';

export function playerFieldKeyFor(accountField?: string): MessageKey {
  const key = 'playerField_' + (accountField || 'steamOffline');
  if (['playerField_riotId', 'playerField_microsoftEmail', 'playerField_consoleId', 'playerField_eaId', 'playerField_steamOffline', 'playerField_giftRecipient'].includes(key)) {
    return key as MessageKey;
  }
  return 'playerFieldLabel';
}

export function DeliveryTrackerSteps({ order }: { order: Order }) {
  const s = useShop();
  const isPaid = order.paymentStatus === 'paid' || order.status === 'processing' || order.status === 'delivered';
  const isProcessing = order.status === 'processing' || order.status === 'delivered';
  const isDelivered = order.status === 'delivered';
  const steps: [MessageKey, boolean][] = [
    ['stepOrderPlaced', true],
    ['stepPaymentVerified', isPaid],
    ['stepProcessing', isProcessing],
    ['stepDelivered', isDelivered],
  ];
  return <div className="tracker-steps" aria-label={s.t('trackOrderTitle')}>
    {steps.map(([key, done]) => (
      <div key={key} className={done ? 'tracker-step active' : 'tracker-step'}>
        <span className="tracker-dot" />
        <span>{s.t(key)}</span>
      </div>
    ))}
  </div>;
}

export function SavedOrder({ order: initialOrder, guestPhone, onDone }: { order: Order; guestPhone?: string; onDone?: () => void }) {
  const s = useShop();
  const [order, setOrder] = useState(initialOrder);
  const [proof, setProof] = useState(initialOrder.paymentProof || '');
  const [savingProof, setSavingProof] = useState(false);
  const payLabel = s.t(payLabelKey(order.paymentMethod));
  const message = [
    'IONARA TUNISIA — ' + s.t('reference') + ': ' + order.orderNumber,
    ...order.items.map(i => '• ' + i.title + ' × ' + i.quantity),
    s.t('paymentMethod') + ': ' + payLabel,
    ...(order.playerAccount ? [s.t('playerFieldLabel') + ': ' + order.playerAccount] : []),
    ...(order.paymentProof ? [s.t('paymentProofLabel') + ': ' + order.paymentProof] : []),
    ...(order.isGift && order.giftRecipientName ? ['🎁 ' + s.t('giftRecipientLabel') + ': ' + order.giftRecipientName] : []),
    ...(order.notes ? [s.t('orderNotes') + ': ' + order.notes] : []),
    s.t('total') + ': ' + s.formatPrice(order.total, order.currency),
  ].join('\n');
  function copySummary() {
    try { navigator.clipboard?.writeText(message); } catch {}
    s.setToast(s.t('orderCopied'));
  }
  async function savePaymentProof(e: FormEvent) {
    e.preventDefault();
    if (!proof.trim()) return;
    setSavingProof(true);
    try {
      const updated = guestPhone
        ? await api<{ order: Order }>('/orders/track/proof', { orderNumber: order.orderNumber, phone: guestPhone, paymentProof: proof.trim() })
        : await api<{ order: Order }>('/orders/' + encodeURIComponent(order.orderNumber) + '/proof', { paymentProof: proof.trim() }, 'PATCH');
      setOrder(updated.order);
      s.setToast(s.t('paymentProofSaved'));
    } catch (err) {
      s.setToast(s.errorText(err));
    } finally {
      setSavingProof(false);
    }
  }
  const [paying, setPaying] = useState(false);
  const canPayOnline = !guestPhone && s.onlinePayment.enabled && order.paymentStatus !== 'paid' && order.status !== 'cancelled' && order.currency === 'TND';
  async function payOnline() {
    setPaying(true);
    try { await redirectToPayment(order.orderNumber); }
    catch (err) { s.setToast(s.errorText(err)); setPaying(false); }
  }
  const waHref = (s.config.whatsapp ? 'https://wa.me/' + s.config.whatsapp : 'https://wa.me/') + '?text=' + encodeURIComponent(message);
  return <div className="saved-order">
    <CheckCircle2 size={40} className="accent" />
    <p>{s.t('orderSaved')}</p>
    <p><strong>{s.t('reference')}</strong><br /><span className="order-reference" dir="ltr">{order.orderNumber}</span></p>
    <DeliveryTrackerSteps order={order} />
    <ul>{order.items.map(i => <li key={i.productId}>{i.title} × {i.quantity}</li>)}</ul>
    <p className="muted">{s.t('paymentMethod')}: <strong>{payLabel}</strong></p>
    {order.playerAccount && <p className="muted">{s.t('playerFieldLabel')}: <strong>{order.playerAccount}</strong></p>}
    {order.isGift && <div className="gift-voucher">
      <div className="gift-voucher-head"><Gift size={18} className="accent" /><strong>{s.t('giftVoucherBadge')}</strong></div>
      {order.giftRecipientName && <p><strong>{s.t('giftRecipientLabel')}:</strong> {order.giftRecipientName}</p>}
      {order.giftMessage && <p>« {order.giftMessage} »</p>}
    </div>}
    <p className="notice">{order.paymentStatus === 'paid' ? s.t(('status_' + order.status) as MessageKey) : s.t('pending')}</p>
    <strong>{s.formatPrice(order.total, order.currency)}</strong>
    {!!order.deliveredAccounts?.length && <div className="delivered-accounts">
      <strong><KeyRound size={16} className="accent" /> {s.t('deliveredAccountsTitle')}</strong>
      {order.deliveredAccounts.map((acc, i) => <div className="delivered-account" key={i} dir="ltr">
        <span><small>{s.t('accountLogin')}</small><code>{acc.login}</code></span>
        {acc.secret && <span><small>{s.t('accountSecret')}</small><code>{acc.secret}</code></span>}
        {acc.notes && <p className="muted">{acc.notes}</p>}
      </div>)}
      <p className="muted">{s.t('deliveredAccountsHint')}</p>
    </div>}
    {!!order.hiddenAccounts && <p className="notice"><KeyRound size={16} className="accent" /> {s.t('accountsHiddenTrack')}</p>}
    {!guestPhone && <Link className="button primary" href={'/mes-commandes/' + encodeURIComponent(order.orderNumber)} onClick={() => s.close()}><Receipt size={17} />{s.t(order.deliveredAccounts?.length ? 'viewMyAccounts' : 'viewOrder')}</Link>}
    {order.cryptoPayment && !guestPhone && (order.paymentStatus === 'paid'
      ? <p className="notice crypto-paid"><CheckCircle2 size={16} className="accent" /> {s.t('trc20Paid')}</p>
      : <Link className="button primary" href={'/paiement/usdt/' + encodeURIComponent(order.orderNumber)} onClick={() => s.close()}><Coins size={17} />{s.t('usdtOpenPage')}</Link>)}
    {canPayOnline && <button type="button" className="button primary" onClick={payOnline} disabled={paying}><CreditCard size={17} />{s.t(paying ? 'redirectingToPayment' : 'payNow')}</button>}
    {order.paymentMethod !== 'online' && !(order.cryptoPayment && !guestPhone) && <form className="promo-form" onSubmit={savePaymentProof}>
      <input aria-label={s.t('paymentProofLabel')} placeholder={s.t('paymentProofHint')} value={proof} maxLength={200} onChange={e => setProof(e.target.value)} />
      <button className="button secondary" disabled={savingProof}>{s.t('saveProof')}</button>
    </form>}
    <div className="button-row">
      <a className="button primary" href={waHref} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />{s.t('whatsapp')}</a>
      <a className="button secondary" href={s.config.instagram || 'https://www.instagram.com/ionara_shop/'} target="_blank" rel="noopener noreferrer" onClick={copySummary}><Instagram size={18} />{s.t('instagram')}</a>
      <button type="button" className="button secondary" onClick={copySummary}><Copy size={17} />{s.t('copyOrder')}</button>
    </div>
    <button className="button secondary" onClick={onDone || s.close}>{s.t('continue')}</button>
  </div>;
}

function Library() {
  const s = useShop();
  const [games, setGames] = useState<{ id: number; title: string }[]>([]);
  const [search, setSearch] = useState(''), [limit, setLimit] = useState(60), [error, setError] = useState(false);
  useEffect(() => { const controller = new AbortController(); fetch('/assets/games_list.json', { signal: controller.signal }).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setGames).catch(() => { if (!controller.signal.aborted) setError(true); }); return () => controller.abort(); }, []);
  const filtered = games.filter(g => g.title.toLowerCase().includes(search.toLowerCase()));
  return <Dialog title={s.t('library')} onClose={s.close}><p className="muted">{s.t('libraryText')}</p><label className="search-field"><Search size={18} /><input aria-label={s.t('search')} placeholder={s.t('search')} value={search} onChange={e => { setSearch(e.target.value); setLimit(60); }} /></label>{error ? <p role="alert" className="error">{s.t('SERVICE_UNAVAILABLE')}</p> : <><p className="muted">{filtered.length}</p><ul className="games-list">{filtered.slice(0, limit).map(g => <li key={g.id}>{g.title}</li>)}</ul>{!filtered.length && <p>{s.t(games.length ? 'noResults' : 'working')}</p>}{filtered.length > limit && <button className="button secondary" onClick={() => setLimit(limit + 60)}>{s.t('showMore')}</button>}</>}</Dialog>;
}

export type Phase = 'delivered' | 'preparing' | 'unpaid' | 'cancelled';
export function phaseOf(order: Order): Phase {
  if (order.status === 'cancelled') return 'cancelled';
  if (order.status === 'delivered') return 'delivered';
  if (order.paymentStatus === 'paid') return 'preparing';
  return 'unpaid';
}

export function StatusPill({ order }: { order: Order }) {
  const s = useShop();
  const phase = phaseOf(order);
  const label: MessageKey = phase === 'unpaid' ? 'orderAwaitingPayTitle' : ('status_' + order.status) as MessageKey;
  const Icon = { delivered: CheckCircle2, preparing: Clock, unpaid: CreditCard, cancelled: XCircle }[phase];
  return <span className={'order-pill ' + phase}><Icon size={13} />{s.t(label)}</span>;
}

function Account() {
  const s = useShop();
  const [order, setOrder] = useState<Order | null>(null), [recent, setRecent] = useState<Order[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    s.refreshUser();
    api<{ orders: Order[] }>('/orders').then(d => setRecent(d.orders || [])).catch(() => {});
  }, [s.refreshUser]);
  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setOrder(null);
    const ref = new FormData(event.currentTarget).get('reference');
    try { const data = await api<{ order: Order }>('/orders/' + encodeURIComponent(String(ref).trim())); setOrder(data.order); }
    catch (err) { setError(s.errorText(err)); } finally { setBusy(false); }
  }
  function copyRefCode() {
    if (!s.user?.referralCode) return;
    try { navigator.clipboard?.writeText(s.user.referralCode); } catch {}
    s.setToast(s.t('referralCopied'));
  }
  const name = s.user?.username || '';
  const isAdmin = s.user?.role === 'admin';
  const delivered = recent.filter(o => o.status === 'delivered').length;
  const keys = recent.reduce((sum, o) => sum + (o.deliveredAccounts?.length || 0), 0);
  const formatDate = (value?: string) => value ? new Intl.DateTimeFormat(intlLocale[s.locale], { dateStyle: 'medium' }).format(new Date(value)) : '';
  const stats = [['accountOrdersStat', recent.length, Receipt], ['accountDeliveredStat', delivered, CheckCircle2], ['accountKeysStat', keys, KeyRound]] as const;
  return <Dialog title={s.t('account')} className="account-dialog" onClose={s.close}>
    <div className="acct-profile">
      <span className="acct-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase() || '?'}</span>
      <div className="acct-id">
        <p className="acct-hello">{s.t('accountHello').replace('{name}', name)}</p>
        <p className="acct-email" dir="ltr">{s.user?.email}</p>
      </div>
      <span className={'acct-role' + (isAdmin ? ' admin' : '')}>{isAdmin ? <ShieldCheck size={13} aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}{s.t(isAdmin ? 'accountRoleAdmin' : 'accountRoleMember')}</span>
    </div>

    <div className="acct-coins">
      <div className="acct-coins-top">
        <span className="acct-coins-icon" aria-hidden="true"><Coins size={22} /></span>
        <div>
          <p className="acct-coins-label">{s.t('loyaltyCoins')}</p>
          <p className="acct-coins-value"><strong>{s.user?.loyaltyPoints ?? 25}</strong> Coins</p>
        </div>
      </div>
      <p className="acct-coins-hint">{s.t('loyaltyHint')}</p>
      {s.user?.referralCode && <div className="acct-referral">
        <div><small>{s.t('referralCodeLabel')}</small><code dir="ltr">{s.user.referralCode}</code></div>
        <button type="button" className="button secondary small" onClick={copyRefCode}><Copy size={15} aria-hidden="true" />{s.t('copyValue')}</button>
      </div>}
    </div>

    <ul className="acct-stats">{stats.map(([label, value, Icon]) => <li key={label}><Icon size={16} aria-hidden="true" /><strong>{value}</strong><span>{s.t(label)}</span></li>)}</ul>

    <nav className="acct-shortcuts" aria-label={s.t('accountShortcuts')}>
      <Link href="/mes-commandes" className="acct-shortcut primary" onClick={s.close}><Receipt size={18} aria-hidden="true" /><span>{s.t('myOrdersTitle')}</span><ChevronRight size={16} className="flip-rtl" aria-hidden="true" /></Link>
      <Link href="/catalogue?category=favorites" className="acct-shortcut" onClick={s.close}><Heart size={18} aria-hidden="true" /><span>{s.t('favorites')}</span><ChevronRight size={16} className="flip-rtl" aria-hidden="true" /></Link>
      {isAdmin && <Link href="/admin" className="acct-shortcut" onClick={s.close}><LayoutDashboard size={18} aria-hidden="true" /><span>{s.t('adminNav')}</span><ChevronRight size={16} className="flip-rtl" aria-hidden="true" /></Link>}
    </nav>

    {recent.length > 0 && !order && <section className="acct-recent" aria-labelledby="acct-recent-title">
      <div className="acct-section-head"><h3 id="acct-recent-title">{s.t('accountRecent')}</h3><Link href="/mes-commandes" className="auth-link" onClick={s.close}>{s.t('seeAll')}</Link></div>
      <ul>{recent.slice(0, 4).map(o => <li key={o.orderNumber}><Link className="acct-order" href={'/mes-commandes/' + encodeURIComponent(o.orderNumber)} onClick={s.close}>
        <span className="acct-order-main"><span className="acct-order-ref" dir="ltr">{o.orderNumber}</span><small>{formatDate(o.createdAt)}{o.deliveredAccounts?.length ? <> · <KeyRound size={12} aria-hidden="true" /> {o.deliveredAccounts.length}</> : null}</small></span>
        <span className="acct-order-side"><strong>{s.formatPrice(o.total, o.currency)}</strong><StatusPill order={o} /></span>
      </Link></li>)}</ul>
    </section>}

    <section className="acct-track" aria-labelledby="acct-track-title">
      <h3 id="acct-track-title"><Search size={15} aria-hidden="true" />{s.t('track')}</h3>
      <form className="promo-form" onSubmit={find}><input name="reference" aria-label={s.t('orderNumber')} required dir="ltr" placeholder="ION-…" /><button className="button secondary" disabled={busy}>{s.t(busy ? 'working' : 'find')}</button></form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
    {order && <SavedOrder order={order} />}

    <button type="button" className="acct-logout" onClick={s.logout}><LogOut size={16} aria-hidden="true" />{s.t('logout')}</button>
  </Dialog>;
}

function TrackOrder() {
  const s = useShop();
  const [order, setOrder] = useState<Order | null>(null);
  const [guestPhone, setGuestPhone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(''); setOrder(null);
    const fd = new FormData(e.currentTarget);
    const ref = String(fd.get('orderNumber') || '').trim();
    const phone = String(fd.get('phone') || '').trim();
    setGuestPhone(phone);
    try {
      const res = await api<{ order: Order }>('/orders/track?orderNumber=' + encodeURIComponent(ref) + '&phone=' + encodeURIComponent(phone));
      setOrder(res.order);
    } catch (err) {
      setError(s.errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return <Dialog title={s.t('trackOrderTitle')} onClose={s.close}>
    <p className="muted">{s.t('trackOrderDesc')}</p>
    <form className="form-stack" onSubmit={submit}>
      <label>{s.t('orderNumber')}<input name="orderNumber" required dir="ltr" placeholder="ION-…" /></label>
      <label>{s.t('phone')}<input name="phone" type="tel" required dir="ltr" placeholder="+216 XX XXX XXX" /></label>
      <button className="button primary" disabled={busy}>{s.t(busy ? 'working' : 'find')}</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {order && <SavedOrder order={order} guestPhone={guestPhone} />}
  </Dialog>;
}

function Legal() {
  const s = useShop();
  const sections = ['Cgv', 'Pay', 'Delivery', 'Warranty', 'Privacy', 'Rights', 'Sourcing'] as const;
  return <Dialog title={s.t('legalTitle')} onClose={s.close}>
    <div className="form-stack">
      <p className="muted">{s.t('legalIntro')}</p>
      {sections.map(k => <div className="notice" key={k}><strong>{s.t(('legal' + k + 'Title') as MessageKey)}</strong><p>{s.t(('legal' + k + 'Text') as MessageKey)}</p></div>)}
      <button type="button" className="button secondary" onClick={s.close}>{s.t('continue')}</button>
    </div>
  </Dialog>;
}

export default function ShopDialogs() {
  const s = useShop();
  if (s.modal === 'auth') return <AuthDialog />;
  if (s.modal === 'library') return <Library />;
  if (s.modal === 'account') return <Account />;
  if (s.modal === 'track') return <TrackOrder />;
  if (s.modal === 'legal') return <Legal />;
  return null;
}
