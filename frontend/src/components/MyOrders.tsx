'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, ClipboardList, Clock, Coins, Copy, CopyCheck, CreditCard, Eye, EyeOff, Gift, KeyRound, LifeBuoy, Mail, MessageCircle, PackageOpen, Paperclip, Search, Send, ShieldCheck, ShoppingBag, Wallet, XCircle } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import { intlLocale, type MessageKey } from '@/i18n';
import type { DeliveredAccount, Order, Product } from '@/types';
import { payLabelKey, redirectToPayment, phaseOf, StatusPill, type Phase } from './ShopDialogs';
import { ReceiptLink, ReceiptUpload } from './OrderReceipt';
import { SendRequest, needsSending } from './OrderSend';
import { regionName } from '@/lib/regions';
import { coverSrc } from '@/lib/covers';
import { platformIcon } from './CatalogMegaMenu';
import { GuideSteps } from './Guides';
import { variantLabel } from '@/lib/variants';
import { GUIDES, guideFor, type GuideId } from '@/lib/guides';
import { WarrantyBadge } from './Warranty';

const REFRESH_MS = 15000;
const orderHref = (orderNumber: string) => '/mes-commandes/' + encodeURIComponent(orderNumber);
const slugOf = (productId: string) => String(productId || '').split(':')[0];
const shortRef = (orderNumber: string) => orderNumber.replace(/^ION-/, '').slice(0, 8).toUpperCase();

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

function ItemThumb({ product, title }: { product?: Product; title: string }) {
  return product?.image
    ? <img src={coverSrc(product.image)} alt="" width="56" height="70" loading="lazy" />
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
type SortKey = 'newest' | 'oldest' | 'totalDesc' | 'totalAsc';
const PHASES: Phase[] = ['unpaid', 'preparing', 'delivered', 'cancelled'];
const phaseLabel = (phase: Phase): MessageKey => phase === 'unpaid' ? 'orderAwaitingPayTitle' : phase === 'preparing' ? 'status_processing' : ('status_' + phase) as MessageKey;
const dayStart = (value: string) => value ? new Date(value + 'T00:00:00').getTime() : -Infinity;
const dayEnd = (value: string) => value ? new Date(value + 'T23:59:59.999').getTime() : Infinity;
const timeOf = (order: Order) => order.createdAt ? new Date(order.createdAt).getTime() : 0;

function OrderStatusChip({ order }: { order: Order }) {
  const s = useShop();
  const phase = phaseOf(order);
  return <span className={'oh-status ' + phase}><span className="oh-dot" aria-hidden="true" />{s.t(needsSending(order) ? 'orderUnsentStatus' : phaseLabel(phase))}</span>;
}

function OrderItemLine({ item, product }: { item: Order['items'][number]; product?: Product }) {
  const s = useShop();
  const [, , regionId] = String(item.productId || '').split(':');
  const region = product?.regions?.find(r => r.id === regionId);
  const icon = product ? platformIcon(product.platform) : null;
  const meta = [product?.platform, region ? regionName(region, s.locale) : regionId ? regionId.toUpperCase() : (product?.regions?.length ? '' : 'GLOBAL'), product ? s.t(product.category as MessageKey) : ''].filter(Boolean);
  return <div className="oh-item">
    <span className="oh-cover">{product?.image ? <img src={coverSrc(product.image)} alt="" width="142" height="188" loading="lazy" /> : <span className="order-thumb-fallback" aria-hidden="true">{item.title.slice(0, 1)}</span>}</span>
    <span className="oh-item-text">
      <strong className="oh-title" dir="auto">{item.title}</strong>
      {meta.length > 0 && <span className="oh-meta">{icon && <img src={icon} alt="" width="16" height="16" />}{meta.map((m, i) => <span key={i}>{m}</span>)}</span>}
    </span>
  </div>;
}

export function MyOrdersPage() {
  const s = useShop();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<'all' | Phase>('all');
  const [sort, setSort] = useState<SortKey>('newest');
  const loggedIn = Boolean(s.user);
  useEffect(() => {
    if (!loggedIn) return;
    api<{ orders: Order[] }>('/orders').then(d => setOrders(d.orders || [])).catch(err => setError(s.errorText(err)));
  }, [loggedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => {
    if (!orders) return [];
    const q = query.trim().toLocaleLowerCase();
    const min = dayStart(from), max = dayEnd(to);
    const list = orders.filter(order => {
      if (status !== 'all' && phaseOf(order) !== status) return false;
      const time = timeOf(order);
      if ((from || to) && (time < min || time > max)) return false;
      if (q && !order.items.some(i => i.title.toLocaleLowerCase().includes(q)) && !order.orderNumber.toLocaleLowerCase().includes(q)) return false;
      return true;
    });
    const by: Record<SortKey, (a: Order, b: Order) => number> = {
      newest: (a, b) => timeOf(b) - timeOf(a),
      oldest: (a, b) => timeOf(a) - timeOf(b),
      totalDesc: (a, b) => b.total - a.total,
      totalAsc: (a, b) => a.total - b.total,
    };
    return list.sort(by[sort]);
  }, [orders, query, from, to, status, sort]);

  if (s.ready && !s.user) return <LoginNeeded />;
  const productFor = (productId: string) => s.catalog.find(p => p.slug === slugOf(productId));
  const dateFmt = new Intl.DateTimeFormat(intlLocale[s.locale], { day: 'numeric', month: 'short', year: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat(intlLocale[s.locale], { hour: '2-digit', minute: '2-digit' });
  const filtered = Boolean(query || from || to || status !== 'all');
  const resetFilters = () => { setQuery(''); setFrom(''); setTo(''); setStatus('all'); };

  return <div className="container orders-page">
    <div className="page-heading orders-heading">
      <h1>{s.t('orderHistoryTitle')}</h1>
      <p>{s.t('myOrdersIntro')}</p>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {orders && orders.length > 0 && <form className="oh-filters" role="search" aria-label={s.t('orderFiltersLabel')} onSubmit={e => e.preventDefault()}>
      <label className="oh-search">
        <Search size={18} aria-hidden="true" />
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={s.t('orderSearchItem')} aria-label={s.t('orderSearchItem')} />
      </label>
      <label className="oh-field"><span>{s.t('orderDateFrom')}</span><input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
      <label className="oh-field"><span>{s.t('orderDateTo')}</span><input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
      <label className="oh-field"><span>{s.t('orderStatusFilter')}</span>
        <select value={status} onChange={e => setStatus(e.target.value as 'all' | Phase)}>
          <option value="all">{s.t('orderStatusAll')}</option>
          {PHASES.map(p => <option key={p} value={p}>{s.t(phaseLabel(p))}</option>)}
        </select>
      </label>
      <label className="oh-field"><span>{s.t('sort')}</span>
        <select value={sort} onChange={e => setSort(e.target.value as SortKey)}>
          <option value="newest">{s.t('orderSortNewest')}</option>
          <option value="oldest">{s.t('orderSortOldest')}</option>
          <option value="totalDesc">{s.t('orderSortTotalDesc')}</option>
          <option value="totalAsc">{s.t('orderSortTotalAsc')}</option>
        </select>
      </label>
    </form>}
    {!orders && !error && <div className="orders-list">{[0, 1, 2].map(i => <div key={i} className="co-loading order-row-skeleton" aria-busy="true" />)}</div>}
    {orders && !orders.length && <div className="co-card orders-message">
      <PackageOpen size={36} className="accent" />
      <p>{s.t('myOrdersEmpty')}</p>
      <Link className="button primary" href="/catalogue"><ShoppingBag size={17} />{s.t('explore')}</Link>
    </div>}
    {orders && orders.length > 0 && !visible.length && <div className="co-card orders-message">
      <Search size={32} className="accent" />
      <p>{s.t('orderNoMatch')}</p>
      {filtered && <button type="button" className="button secondary" onClick={resetFilters}>{s.t('reset')}</button>}
    </div>}
    {visible.length > 0 && <ul className="orders-list oh-list">
      {visible.map(order => {
        const accounts = order.deliveredAccounts?.length || 0;
        const quantity = order.items.reduce((n, i) => n + i.quantity, 0);
        const shown = order.items.slice(0, 2);
        const more = order.items.length - shown.length;
        const date = order.createdAt ? new Date(order.createdAt) : null;
        return <li key={order.orderNumber} className={'oh-card ' + phaseOf(order)}>
          <header className="oh-head">
            <p>
              {date && <span className="oh-date"><strong>{dateFmt.format(date)}</strong> {timeFmt.format(date)}</span>}
              <span className="oh-sep" aria-hidden="true">•</span>
              <span><strong>{s.t('orderNumberLabel')}</strong> <span dir="ltr" className="oh-number">{order.orderNumber}</span></span>
            </p>
            <OrderStatusChip order={order} />
          </header>
          <div className="oh-body">
            <div className="oh-items">
              {shown.map((item, i) => <OrderItemLine key={i} item={item} product={productFor(item.productId)} />)}
              {more > 0 && <p className="oh-more">{s.t('orderMoreItems').replace('{n}', String(more))}</p>}
              <p className="oh-seller">{s.t('orderSoldBy')}: <span>IONARA</span></p>
              {accounts > 0 && <span className="oh-badge"><KeyRound size={15} aria-hidden="true" />{s.t('accountsReadyBadge')} · {accounts}</span>}
            </div>
            <div className="oh-side">
              <p className="oh-qty">{s.t('orderItemQty')}: <strong>{quantity}</strong></p>
              <div className="oh-buy">
                <p className="oh-total">{s.t('total')}: <strong dir="ltr">{s.formatPrice(order.total, order.currency)}</strong></p>
                <Link className="button primary oh-cta" href={orderHref(order.orderNumber)}>{s.t('details')}<span className="oh-sr"> — {order.orderNumber}</span></Link>
              </div>
            </div>
          </div>
        </li>;
      })}
    </ul>}
  </div>;
}

/* ---------------- Detail: /mes-commandes/[order] ---------------- */
function CopyButton({ value, label, className = 'icon-button' }: { value: string; label: string; className?: string }) {
  const copy = useCopy();
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = window.setTimeout(() => setDone(false), 1600); return () => window.clearTimeout(t); }, [done]);
  return <button type="button" className={className + (done ? ' is-copied' : '')} onClick={() => { copy(value); setDone(true); }} aria-label={label} title={label}>
    {done ? <Check size={16} /> : <Copy size={16} />}
  </button>;
}

function SecretField({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const s = useShop();
  const [shown, setShown] = useState(!secret);
  return <div className="cred-field">
    <small>{label}</small>
    <div className="cred-value">
      <code dir="ltr" className={shown ? '' : 'masked'}>{shown ? value : '•'.repeat(Math.min(14, Math.max(8, value.length)))}</code>
      {secret && <button type="button" className="icon-button" onClick={() => setShown(!shown)} aria-label={s.t(shown ? 'hideSecret' : 'showSecret') + ' ' + label} title={s.t(shown ? 'hideSecret' : 'showSecret')}>{shown ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
      <CopyButton value={value} label={s.t('copyValue') + ' ' + label} />
    </div>
  </div>;
}

function AccountCard({ account, index, product }: { account: DeliveredAccount; index: number; product?: Product }) {
  const s = useShop();
  const copy = useCopy();
  const title = product ? s.title(product) : account.productSlug;
  const icon = product ? platformIcon(product.platform) : null;
  const variant = variantLabel(product, account.planId, account.region, s.locale);
  // A code alone, as opposed to an account with its password.
  const isCode = !account.secret && !account.email && Boolean(product?.codeDelivery || product?.category === 'giftcards');
  const all = [account.login, account.secret, account.email, account.emailPassword].filter(Boolean).join('\n');
  return <article className="cred-card">
    <header className="cred-head">
      <ItemThumb product={product} title={title} />
      <div>
        <span className="cred-index">{s.t(isCode ? 'codeLabel' : 'accountNumber')} {index + 1}</span>
        <strong><bdi>{title}</bdi>{variant && <> · <bdi>{variant}</bdi></>}</strong>
        {product?.platform && <small>{icon && <img src={icon} alt="" width="14" height="14" />}{product.platform}</small>}
      </div>
      <button type="button" className="button secondary cred-copy-all" onClick={() => copy(all)}><CopyCheck size={16} />{s.t('copyAll')}</button>
    </header>
    <div className="cred-fields">
      <SecretField label={s.t(isCode ? 'codeLabel' : 'accountLogin')} value={account.login} />
      {account.secret && <SecretField label={s.t('accountSecret')} value={account.secret} secret />}
      {account.email && <SecretField label={s.t('accountEmail')} value={account.email} />}
      {account.emailPassword && <SecretField label={s.t('accountEmailPassword')} value={account.emailPassword} secret />}
    </div>
    {account.warranty && <WarrantyBadge warranty={account.warranty} withDate />}
    {account.notes && <p className="cred-notes"><strong>{s.t('accountNotes')}</strong><span dir="auto">{account.notes}</span></p>}
  </article>;
}

const stepLabel = (text: string) => text.replace(/^\s*\d+\.\s*/, '');

function OrderProgress({ order, phase }: { order: Order; phase: Phase }) {
  const s = useShop();
  const isPaid = order.paymentStatus === 'paid' || order.status === 'processing' || order.status === 'delivered';
  const isProcessing = order.status === 'processing' || order.status === 'delivered';
  const isDelivered = order.status === 'delivered';
  const steps: { key: MessageKey; done: boolean; icon: typeof Clock }[] = [
    { key: 'stepOrderPlaced', done: !needsSending(order), icon: ClipboardList },
    { key: 'stepPaymentVerified', done: isPaid, icon: Wallet },
    { key: 'stepProcessing', done: isProcessing, icon: PackageOpen },
    { key: 'stepDelivered', done: isDelivered, icon: KeyRound },
  ];
  const current = phase === 'cancelled' ? -1 : steps.findIndex(step => !step.done);
  return <ol className={'op-steps' + (phase === 'cancelled' ? ' cancelled' : '')} aria-label={s.t('trackOrderTitle')}>
    {steps.map((step, i) => {
      const Icon = step.icon;
      const state = step.done ? 'done' : i === current ? 'current' : 'todo';
      return <li key={step.key} className={'op-step ' + state} aria-current={state === 'current' ? 'step' : undefined}>
        <span className="op-dot">{step.done ? <Check size={16} strokeWidth={3} /> : <Icon size={16} />}</span>
        <span className="op-label">{stepLabel(s.t(step.key))}</span>
      </li>;
    })}
  </ol>;
}

function PaymentActions({ order, onUpdate }: { order: Order; onUpdate: (order: Order) => void }) {
  const s = useShop();
  const [busy, setBusy] = useState(false);
  const canPayOnline = s.onlinePayment.enabled && order.currency === 'TND' && !order.cryptoPayment;
  async function payOnline() {
    setBusy(true);
    try { await redirectToPayment(order.orderNumber); }
    catch (err) { s.setToast(s.errorText(err)); setBusy(false); }
  }
  if (order.cryptoPayment) return <Link className="button primary" href={'/paiement/usdt/' + encodeURIComponent(order.orderNumber)}><Coins size={17} />{s.t('usdtOpenPage')}</Link>;
  return <div className="form-stack">
    {canPayOnline && <button type="button" className="button primary" onClick={payOnline} disabled={busy}><CreditCard size={17} />{s.t(busy ? 'redirectingToPayment' : 'payNow')}</button>}
    {order.paymentMethod !== 'online' && <ReceiptUpload order={order} onUpdate={onUpdate} />}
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
  const unsent = needsSending(order);
  const banner = unsent ? { icon: Send, title: 'orderUnsentTitle', text: 'orderUnsentText' } : {
    delivered: { icon: CheckCircle2, title: 'orderDeliveredTitle', text: accounts.length ? 'orderDeliveredReady' : 'orderDeliveredNoAccounts' },
    preparing: { icon: Clock, title: 'orderPreparingTitle', text: 'orderPreparingText' },
    unpaid: { icon: CreditCard, title: 'orderAwaitingPayTitle', text: 'orderAwaitingPayText' },
    cancelled: { icon: XCircle, title: 'status_cancelled', text: 'orderCancelledText' },
  }[phase];
  const BannerIcon = banner.icon;
  // A Robux top-up starts with the customer sending a username, so its guide shows before delivery too.
  const guides = [...new Set(order.items.map(item => guideFor(productFor(item.productId))))]
    .filter((id): id is GuideId => id !== null && phase !== 'cancelled' && (phase === 'delivered' || accounts.length > 0 || id === 'roblox-robux'));
  const itemCount = order.items.reduce((n, item) => n + item.quantity, 0);
  const subtotal = order.subtotal ?? order.items.reduce((n, item) => n + item.price * item.quantity, 0);

  return <div className="container orders-page order-detail">
    <Link href="/mes-commandes" className="text-link orders-back"><ArrowLeft size={16} className="flip-rtl" />{s.t('allMyOrders')}</Link>

    <section className={'od-hero ' + phase}>
      <div className="od-hero-top">
        <div className="od-hero-title">
          <div className="od-ref-line">
            <h1>{s.t('reference')} <span dir="ltr">#{shortRef(order.orderNumber)}</span></h1>
            <StatusPill order={order} />
          </div>
          <p className="od-meta">
            <span>{s.t('orderPlacedOn')} {formatDate(order.createdAt)}</span>
            <span className="od-fullref"><code dir="ltr">{order.orderNumber}</code><CopyButton value={order.orderNumber} label={s.t('copyReference')} /></span>
          </p>
        </div>
        <div className="od-hero-total">
          <small>{s.t('total')}</small>
          <strong dir="ltr">{s.formatPrice(order.total, order.currency)}</strong>
        </div>
      </div>
      <div className="od-status" role="status" aria-live="polite">
        <span className="od-status-icon">{phase === 'preparing' ? <span className="usdt-pulse" /> : <BannerIcon size={22} />}</span>
        <div>
          <strong>{s.t(banner.title as MessageKey)}</strong>
          <p>{s.t(banner.text as MessageKey)}</p>
        </div>
        {waiting && <span className="od-live"><span className="od-live-dot" aria-hidden="true" />{s.t('orderUpdatedLive')}</span>}
      </div>
      <OrderProgress order={order} phase={phase} />
    </section>

    <div className="order-grid">
      <section className="order-main">
        {unsent && <div className="co-card"><SendRequest order={order} onUpdate={setOrder} /></div>}
        {phase === 'unpaid' && <div className="co-card"><PaymentActions order={order} onUpdate={setOrder} /></div>}

        {accounts.length > 0 && <div className="co-card cred-section">
          <div className="cred-section-head">
            <span className="cred-section-icon"><KeyRound size={20} /></span>
            <div>
              <h2>{s.t('deliveredAccountsTitle')} <span className="cred-count">{accounts.length}</span></h2>
              <p><ShieldCheck size={15} />{s.t('deliveredAccountsHint')}</p>
            </div>
          </div>
          <div className="cred-list">
            {accounts.map((account, i) => <AccountCard key={i} account={account} index={i} product={productFor(account.productSlug)} />)}
          </div>
          {!guides.length && <div className="cred-howto">
            <strong>{s.t('accountsHowTitle')}</strong>
            <ol className="cred-steps">
              <li><span>1</span>{s.t('accountsHow1')}</li>
              <li><span>2</span>{s.t('accountsHow2')}</li>
              <li><span>3</span>{s.t('accountsHow3')}</li>
            </ol>
          </div>}
        </div>}

        {accounts.length === 0 && phase !== 'unpaid' && <div className={'co-card cred-pending ' + phase}>
          <div className="cred-section-head">
            <span className="cred-section-icon"><KeyRound size={20} /></span>
            <div>
              <h2>{s.t('deliveredAccountsTitle')}</h2>
              <p>{s.t(phase === 'preparing' ? 'accountsPendingText' : banner.text as MessageKey)}</p>
            </div>
          </div>
          {phase === 'preparing' && <div className="cred-skeleton" aria-hidden="true">
            {order.items.slice(0, 3).map((item, i) => <div key={i} className="cred-skeleton-row">
              <ItemThumb product={productFor(item.productId)} title={item.title} />
              <div><strong><bdi>{item.title}</bdi></strong><span /><span /></div>
              <Clock size={18} />
            </div>)}
          </div>}
        </div>}

        {guides.length > 0 && <div className="co-card order-guides">
          <h2>{s.t('guidesTitle')}</h2>
          {guides.map((id, i) => <details key={id} open={i === 0}><summary>{GUIDES[id][s.locale].title}</summary><GuideSteps id={id} /></details>)}
        </div>}
      </section>

      <aside className="order-side">
        <div className="co-card od-summary">
          <h2>{s.t('orderItemsTitle')} <span className="cred-count">{itemCount}</span></h2>
          <ul className="order-items">
            {order.items.map((item, i) => <li key={i}>
              <ItemThumb product={productFor(item.productId)} title={item.title} />
              <span><strong><bdi>{item.title}</bdi></strong><small>× {item.quantity}</small></span>
              <span dir="ltr">{s.formatPrice(item.price * item.quantity, order.currency)}</span>
            </li>)}
          </ul>
          <div className="totals">
            <div><span>{s.t('subtotal')}</span><span dir="ltr">{s.formatPrice(subtotal, order.currency)}</span></div>
            {order.discount ? <div className="od-discount"><span>{s.t('discount')}</span><span dir="ltr">−{s.formatPrice(order.discount, order.currency)}</span></div> : null}
            {order.paymentFee ? <div><span>{s.t('ooredooFee')}</span><span dir="ltr">+{s.formatPrice(order.paymentFee, order.currency)}</span></div> : null}
            <div className="total"><span>{s.t('total')}</span><strong dir="ltr">{s.formatPrice(order.total, order.currency)}</strong></div>
          </div>
        </div>
        <div className="co-card">
          <h2>{s.t('orderDetailsTitle')}</h2>
          <dl className="order-facts">
            <div><dt><Wallet size={15} />{s.t('paymentMethod')}</dt><dd>{payLabel} <span className={'od-pay ' + (order.paymentStatus === 'paid' ? 'paid' : 'unpaid')}>{s.t(order.paymentStatus === 'paid' ? 'paidBadge' : 'unpaidBadge')}</span></dd></div>
            {order.receipt && <div><dt><Paperclip size={15} />{s.t('receiptLabel')}</dt><dd><ReceiptLink order={order} /></dd></div>}
            {order.playerAccount && <div><dt><KeyRound size={15} />{s.t('playerFieldLabel')}</dt><dd dir="ltr">{order.playerAccount}</dd></div>}
            {order.customer?.email && <div><dt><Mail size={15} />{s.t('email')}</dt><dd dir="ltr">{order.customer.email}</dd></div>}
          </dl>
          {order.isGift && <div className="gift-voucher">
            <div className="gift-voucher-head"><Gift size={18} className="accent" /><strong>{s.t('giftVoucherBadge')}</strong></div>
            {order.giftRecipientName && <p><strong>{s.t('giftRecipientLabel')}:</strong> {order.giftRecipientName}</p>}
            {order.giftMessage && <p>« {order.giftMessage} »</p>}
          </div>}
        </div>
        <div className="co-card od-help">
          <span className="od-help-icon"><LifeBuoy size={22} /></span>
          <div>
            <strong>{s.t('supportTitle')}</strong>
            <p>{s.t('accountProblem')}</p>
          </div>
          <a className="button primary od-wa" href={waHref} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} />WhatsApp</a>
        </div>
      </aside>
    </div>
  </div>;
}
