'use client';
import { LibraryBrowser, formatCount, useLibrary } from './GameLibrary';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, MessageCircle, Instagram, Gift, Coins, Receipt, KeyRound, CreditCard, Clock, XCircle, ShieldCheck, Sparkles, Heart, LayoutDashboard, ChevronRight, LogOut, UserRound } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import type { MessageKey } from '@/i18n';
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

// Label of the account detail a product needs for delivery, or null when it needs none.
// Older products may still hold 'steamOffline' (Discord handle), which is no longer asked.
export function playerFieldKeyFor(accountField?: string): MessageKey | null {
  return accountField && ['riotId', 'microsoftEmail', 'consoleId', 'eaId', 'giftRecipient'].includes(accountField) ? ('playerField_' + accountField) as MessageKey : null;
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
        {acc.email && <span><small>{s.t('accountEmail')}</small><code>{acc.email}</code></span>}
        {acc.emailPassword && <span><small>{s.t('accountEmailPassword')}</small><code>{acc.emailPassword}</code></span>}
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
  const product = s.catalog.find(p => p.slug === s.librarySlug);
  const { games, error } = useLibrary(s.librarySlug);
  const count = product?.libraryCount || games.length;
  return <Dialog title={product ? s.title(product) : s.t('library')} onClose={s.close}>
    <p className="muted">{s.t('libraryText').replace('{n}', formatCount(count, s.locale))}</p>
    {error ? <p role="alert" className="error">{s.t('SERVICE_UNAVAILABLE')}</p> : <LibraryBrowser games={games} />}
  </Dialog>;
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
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    s.refreshUser();
    api<{ orders: Order[] }>('/orders').then(d => setOrders(d.orders || [])).catch(() => {});
  }, [s.refreshUser]);
  const name = s.user?.username || '';
  const isAdmin = s.user?.role === 'admin';
  const delivered = orders.filter(o => o.status === 'delivered').length;
  const keys = orders.reduce((sum, o) => sum + (o.deliveredAccounts?.length || 0), 0);
  const stats = [['accountOrdersStat', orders.length, Receipt], ['accountDeliveredStat', delivered, CheckCircle2], ['accountKeysStat', keys, KeyRound]] as const;
  return <Dialog title={s.t('account')} className="account-dialog" onClose={s.close}>
    <div className="acct-profile">
      <span className="acct-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase() || '?'}</span>
      <div className="acct-id">
        <p className="acct-hello">{s.t('accountHello').replace('{name}', name)}</p>
        <p className="acct-email" dir="ltr">{s.user?.email}</p>
      </div>
      <span className={'acct-role' + (isAdmin ? ' admin' : '')}>{isAdmin ? <ShieldCheck size={13} aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}{s.t(isAdmin ? 'accountRoleAdmin' : 'accountRoleMember')}</span>
    </div>

    <ul className="acct-stats">{stats.map(([label, value, Icon]) => <li key={label}><Icon size={16} aria-hidden="true" /><strong>{value}</strong><span>{s.t(label)}</span></li>)}</ul>

    <nav className="acct-shortcuts" aria-label={s.t('accountShortcuts')}>
      <Link href="/mes-commandes" className="acct-shortcut primary" onClick={s.close}><Receipt size={18} aria-hidden="true" /><span>{s.t('myOrdersTitle')}</span><ChevronRight size={16} className="flip-rtl" aria-hidden="true" /></Link>
      <Link href="/profil" className="acct-shortcut" onClick={s.close}><UserRound size={18} aria-hidden="true" /><span>{s.t('profileTitle')}</span><ChevronRight size={16} className="flip-rtl" aria-hidden="true" /></Link>
      <Link href="/catalogue?category=favorites" className="acct-shortcut" onClick={s.close}><Heart size={18} aria-hidden="true" /><span>{s.t('favorites')}</span><ChevronRight size={16} className="flip-rtl" aria-hidden="true" /></Link>
      {isAdmin && <Link href="/admin" className="acct-shortcut" onClick={s.close}><LayoutDashboard size={18} aria-hidden="true" /><span>{s.t('adminNav')}</span><ChevronRight size={16} className="flip-rtl" aria-hidden="true" /></Link>}
    </nav>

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
