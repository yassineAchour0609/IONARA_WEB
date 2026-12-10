'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, ChevronRight, Clock, Coins, Copy, CreditCard, Eye, EyeOff, Gift, KeyRound, MessageCircle, PackageOpen, ShoppingBag, XCircle } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import { intlLocale, type MessageKey } from '@/i18n';
import type { DeliveredAccount, Order, Product } from '@/types';
import { DeliveryTrackerSteps, payLabelKey, redirectToPayment } from './ShopDialogs';

const REFRESH_MS = 15000;
const orderHref = (orderNumber: string) => '/mes-commandes/' + encodeURIComponent(orderNumber);
const slugOf = (productId: string) => String(productId || '').split(':')[0];
const shortRef = (orderNumber: string) => orderNumber.replace(/^ION-/, '').slice(0, 8).toUpperCase();

type Phase = 'delivered' | 'preparing' | 'unpaid' | 'cancelled';
function phaseOf(order: Order): Phase {
  if (order.status === 'cancelled') return 'cancelled';
  if (order.status === 'delivered') return 'delivered';
  if (order.paymentStatus === 'paid') return 'preparing';
  return 'unpaid';
}

function useCopy() {
  const s = useShop();
  return (value: string) => {
    navigator.clipboard?.writeText(value).then(() => s.setToast(s.t('copied')), () => {});
  };
}

function useFormatDate() {
  const s = useShop();
  return (value?: string) => value ? new Intl.DateTimeFormat(intlLocale[s.locale], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '';
}

function StatusPill({ order }: { order: Order }) {
  const s = useShop();
  const phase = phaseOf(order);
  const label: MessageKey = phase === 'unpaid' ? 'orderAwaitingPayTitle' : ('status_' + order.status) as MessageKey;
  const Icon = { delivered: CheckCircle2, preparing: Clock, unpaid: CreditCard, cancelled: XCircle }[phase];
  return <span className={'order-pill ' + phase}><Icon size={13} />{s.t(label)}</span>;
}

function ItemThumb({ product, title }: { product?: Product; title: string }) {
  return product?.image
    ? <img src={product.image} alt="" width="56" height="70" loading="lazy" />
    : <span className="order-thumb-fallback" aria-hidden="true">{title.slice(0, 1)}</span>;
}

function LoginNeeded() {
  const s = useShop();
  return <div className="container orders-page"><div className="co-card orders-message">
    <KeyRound size={34} className="accent" />
    <p>{s.t('myOrdersLogin')}</p>
    <button type="button" className="button primary" onClick={() => s.openAuth()}>{s.t('login')}</button>
  </div></div>;
}

/* ---------------- List: /mes-commandes ---------------- */
export function MyOrdersPage() {
  const s = useShop();
  const formatDate = useFormatDate();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState('');
  const loggedIn = Boolean(s.user);
  useEffect(() => {
    if (!loggedIn) return;
    api<{ orders: Order[] }>('/orders').then(d => setOrders(d.orders || [])).catch(err => setError(s.errorText(err)));
  }, [loggedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  if (s.ready && !s.user) return <LoginNeeded />;
  const productFor = (productId: string) => s.catalog.find(p => p.slug === slugOf(productId));
  return <div className="container orders-page">
    <div className="page-heading orders-heading">
      <span className="eyebrow accent">IONARA</span>
      <h1>{s.t('myOrdersTitle')}</h1>
      <p>{s.t('myOrdersIntro')}</p>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {!orders && !error && <div className="orders-list">{[0, 1, 2].map(i => <div key={i} className="co-loading order-row-skeleton" aria-busy="true" />)}</div>}
    {orders && !orders.length && <div className="co-card orders-message">
      <PackageOpen size={36} className="accent" />
      <p>{s.t('myOrdersEmpty')}</p>
      <Link className="button primary" href="/catalogue"><ShoppingBag size={17} />{s.t('explore')}</Link>
    </div>}
    {orders && orders.length > 0 && <ul className="orders-list">
      {orders.map(order => {
        const accounts = order.deliveredAccounts?.length || 0;
        const first = order.items[0];
        const more = order.items.length - 1;
        return <li key={order.orderNumber}>
          <Link className="order-row" href={orderHref(order.orderNumber)}>
            <span className="order-row-media">{order.items.slice(0, 3).map((item, i) => <ItemThumb key={i} product={productFor(item.productId)} title={item.title} />)}</span>
            <span className="order-row-main">
              <strong>{first?.title}{first && first.quantity > 1 ? ' × ' + first.quantity : ''}{more > 0 ? ` +${more}` : ''}</strong>
              <small><span dir="ltr">#{shortRef(order.orderNumber)}</span> · {formatDate(order.createdAt)}</small>
              <span className="order-row-tags">
                <StatusPill order={order} />
                {accounts > 0 && <span className="order-pill keys"><KeyRound size={13} />{s.t('accountsReadyBadge')} · {accounts}</span>}
              </span>
            </span>
            <span className="order-row-end">
              <strong>{s.formatPrice(order.total, order.currency)}</strong>
              <ChevronRight size={18} className="order-row-chevron" />
            </span>
          </Link>
        </li>;
      })}
    </ul>}
  </div>;
}

/* ---------------- Detail: /mes-commandes/[order] ---------------- */
function SecretField({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const s = useShop();
  const copy = useCopy();
  const [shown, setShown] = useState(!secret);
  return <div className="cred-field">
    <small>{label}</small>
    <div className="cred-value">
      <code dir="ltr">{shown ? value : '•'.repeat(Math.min(14, Math.max(8, value.length)))}</code>
      {secret && <button type="button" className="icon-button" onClick={() => setShown(!shown)} aria-label={s.t(shown ? 'hideSecret' : 'showSecret') + ' ' + label} title={s.t(shown ? 'hideSecret' : 'showSecret')}>{shown ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
      <button type="button" className="icon-button" onClick={() => copy(value)} aria-label={s.t('copyValue') + ' ' + label} title={s.t('copyValue')}><Copy size={16} /></button>
    </div>
  </div>;
}

function AccountCard({ account, index, product }: { account: DeliveredAccount; index: number; product?: Product }) {
  const s = useShop();
  return <article className="cred-card">
    <header className="cred-head">
      <ItemThumb product={product} title={product ? s.title(product) : account.productSlug} />
      <div>
        <span className="eyebrow accent">{s.t('accountNumber')} {index + 1}</span>
        <strong>{product ? s.title(product) : account.productSlug}</strong>
        {product?.platform && <small>{product.platform}</small>}
      </div>
    </header>
    <SecretField label={s.t('accountLogin')} value={account.login} />
    {account.secret && <SecretField label={s.t('accountSecret')} value={account.secret} secret />}
    {account.notes && <p className="cred-notes"><strong>{s.t('accountNotes')}</strong>{account.notes}</p>}
  </article>;
}

function PaymentActions({ order, onUpdate }: { order: Order; onUpdate: (order: Order) => void }) {
  const s = useShop();
  const [proof, setProof] = useState(order.paymentProof || '');
  const [busy, setBusy] = useState(false);
  const canPayOnline = s.onlinePayment.enabled && order.currency === 'TND' && !order.cryptoPayment;
  async function payOnline() {
    setBusy(true);
    try { await redirectToPayment(order.orderNumber); }
    catch (err) { s.setToast(s.errorText(err)); setBusy(false); }
  }
  async function saveProof(e: FormEvent) {
    e.preventDefault();
    if (!proof.trim()) return;
    setBusy(true);
    try {
      const res = await api<{ order: Order }>('/orders/' + encodeURIComponent(order.orderNumber) + '/proof', { paymentProof: proof.trim() }, 'PATCH');
      onUpdate(res.order);
      s.setToast(s.t('paymentProofSaved'));
    } catch (err) { s.setToast(s.errorText(err)); }
    finally { setBusy(false); }
  }
  if (order.cryptoPayment) return <Link className="button primary" href={'/paiement/usdt/' + encodeURIComponent(order.orderNumber)}><Coins size={17} />{s.t('usdtOpenPage')}</Link>;
  return <div className="form-stack">
    {canPayOnline && <button type="button" className="button primary" onClick={payOnline} disabled={busy}><CreditCard size={17} />{s.t(busy ? 'redirectingToPayment' : 'payNow')}</button>}
    {order.paymentMethod !== 'online' && <form className="promo-form" onSubmit={saveProof}>
      <input aria-label={s.t('paymentProofLabel')} placeholder={s.t('paymentProofHint')} value={proof} maxLength={200} onChange={e => setProof(e.target.value)} />
      <button className="button secondary" disabled={busy || !proof.trim()}>{s.t('saveProof')}</button>
    </form>}
  </div>;
}

export function OrderDetailPage({ orderNumber }: { orderNumber: string }) {
  const s = useShop();
  const formatDate = useFormatDate();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const loggedIn = Boolean(s.user);
  const knownAccounts = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ order: Order }>('/orders/' + encodeURIComponent(orderNumber));
      const count = res.order.deliveredAccounts?.length || 0;
      if (knownAccounts.current !== null && count > knownAccounts.current) s.setToast(s.t('accountsDeliveredToast'));
      knownAccounts.current = count;
      setOrder(res.order); setError(null);
    } catch (err) {
      setError(s.errorText(err) === s.t('NOT_FOUND') ? 'NOT_FOUND' : 'SERVICE_UNAVAILABLE');
    }
  }, [orderNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const phase = order ? phaseOf(order) : null;
  const waiting = phase === null || phase === 'preparing' || phase === 'unpaid';
  useEffect(() => {
    if (!loggedIn || !waiting) return;
    // Keeps checking while the order is not delivered, so the accounts appear without a reload.
    let timer: number | undefined;
    const tick = async () => {
      if (document.visibilityState === 'visible') await load();
      timer = window.setTimeout(tick, REFRESH_MS);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [loggedIn, waiting, load]);

  if (s.ready && !s.user) return <LoginNeeded />;
  if (error) return <div className="container orders-page"><div className="co-card orders-message">
    <p className="error">{s.t(error)}</p>
    <Link className="button secondary" href="/mes-commandes">{s.t('allMyOrders')}</Link>
  </div></div>;
  if (!order || !phase) return <div className="container orders-page"><div className="co-loading" aria-busy="true" /></div>;

  const productFor = (slugOrId: string) => s.catalog.find(p => p.slug === slugOf(slugOrId));
  const accounts = order.deliveredAccounts || [];
  const payLabel = s.t(payLabelKey(order.paymentMethod));
  const waHref = (s.config.whatsapp ? 'https://wa.me/' + s.config.whatsapp : 'https://wa.me/') + '?text=' + encodeURIComponent('IONARA — ' + s.t('reference') + ': ' + order.orderNumber);
  const banner = {
    delivered: { icon: CheckCircle2, title: 'orderDeliveredTitle', text: accounts.length ? 'deliveredAccountsHint' : 'orderDeliveredNoAccounts' },
    preparing: { icon: Clock, title: 'orderPreparingTitle', text: 'orderPreparingText' },
    unpaid: { icon: CreditCard, title: 'orderAwaitingPayTitle', text: 'orderAwaitingPayText' },
    cancelled: { icon: XCircle, title: 'status_cancelled', text: 'orderCancelledText' },
  }[phase] as { icon: typeof Clock; title: MessageKey; text: MessageKey };
  const BannerIcon = banner.icon;

  return <div className="container orders-page">
    <Link href="/mes-commandes" className="text-link orders-back"><ArrowLeft size={16} className="flip-rtl" />{s.t('allMyOrders')}</Link>
    <div className="order-head">
      <div>
        <h1>{s.t('reference')} <span dir="ltr">#{shortRef(order.orderNumber)}</span></h1>
        <p className="muted">{s.t('orderPlacedOn')} {formatDate(order.createdAt)} · <span dir="ltr" className="order-reference">{order.orderNumber}</span></p>
      </div>
      <StatusPill order={order} />
    </div>

    <div className="order-grid">
      <section className="order-main">
        <div className={'order-banner ' + phase} role="status" aria-live="polite">
          <span className="order-banner-icon">{phase === 'preparing' ? <span className="usdt-pulse" /> : <BannerIcon size={22} />}</span>
          <div><strong>{s.t(banner.title)}</strong><p>{s.t(banner.text)}</p></div>
        </div>
        <DeliveryTrackerSteps order={order} />

        {phase === 'unpaid' && <div className="co-card"><PaymentActions order={order} onUpdate={setOrder} /></div>}

        {accounts.length > 0 && <div className="co-card cred-section">
          <h2><KeyRound size={20} className="accent" /> {s.t('deliveredAccountsTitle')}</h2>
          <div className="cred-grid">
            {accounts.map((account, i) => <AccountCard key={i} account={account} index={i} product={productFor(account.productSlug)} />)}
          </div>
          <div className="cred-howto">
            <strong>{s.t('accountsHowTitle')}</strong>
            <ol className="cred-steps">
              <li>{s.t('accountsHow1')}</li>
              <li>{s.t('accountsHow2')}</li>
              <li>{s.t('accountsHow3')}</li>
            </ol>
          </div>
        </div>}

        <div className="co-card order-help">
          <p>{s.t('accountProblem')}</p>
          <a className="button secondary" href={waHref} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} />WhatsApp</a>
        </div>
      </section>

      <aside className="order-side">
        <div className="co-card">
          <h2>{s.t('orderItemsTitle')}</h2>
          <ul className="order-items">
            {order.items.map((item, i) => <li key={i}>
              <ItemThumb product={productFor(item.productId)} title={item.title} />
              <span><strong>{item.title}</strong><small>× {item.quantity}</small></span>
              <span dir="ltr">{s.formatPrice(item.price * item.quantity, order.currency)}</span>
            </li>)}
          </ul>
          <div className="totals">
            {order.discount ? <div><span>{s.t('discount')}</span><span dir="ltr">−{s.formatPrice(order.discount, order.currency)}</span></div> : null}
            <div className="total"><span>{s.t('total')}</span><strong dir="ltr">{s.formatPrice(order.total, order.currency)}</strong></div>
          </div>
        </div>
        <div className="co-card">
          <h2>{s.t('orderDetailsTitle')}</h2>
          <dl className="order-facts">
            <div><dt>{s.t('paymentMethod')}</dt><dd>{payLabel} · <span className={order.paymentStatus === 'paid' ? 'accent' : ''}>{s.t(order.paymentStatus === 'paid' ? 'paidBadge' : 'unpaidBadge')}</span></dd></div>
            {order.playerAccount && <div><dt>{s.t('playerFieldLabel')}</dt><dd dir="ltr">{order.playerAccount}</dd></div>}
            {order.customer?.email && <div><dt>{s.t('email')}</dt><dd dir="ltr">{order.customer.email}</dd></div>}
            {!!order.pointsAwarded && <div><dt>{s.t('loyaltyTitle')}</dt><dd>+{order.pointsAwarded} IONARA Coins</dd></div>}
          </dl>
          {order.isGift && <div className="gift-voucher">
            <div className="gift-voucher-head"><Gift size={18} className="accent" /><strong>{s.t('giftVoucherBadge')}</strong></div>
            {order.giftRecipientName && <p><strong>{s.t('giftRecipientLabel')}:</strong> {order.giftRecipientName}</p>}
            {order.giftMessage && <p>« {order.giftMessage} »</p>}
          </div>}
        </div>
      </aside>
    </div>
  </div>;
}
