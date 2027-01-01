'use client';
import Link from 'next/link';
import { usePageRouter } from './PageTransition';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Gift, Info, LockKeyhole, Mail, Minus, PackageSearch, Plus, ShieldCheck, ShoppingBag, Tag, Trash2, MessageCircle, Instagram, UserRound } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api, ApiError } from '@/lib/api';
import type { MessageKey } from '@/i18n';
import type { Order, Promo } from '@/types';
import { SavedOrder, playerFieldKeyFor, redirectToPayment } from './ShopDialogs';
import { ReceiptField, sendReceipt } from './OrderReceipt';
import { paymentLogo } from '@/lib/paymentLogos';
import { OOREDOO, ooredooTotal } from '@/lib/paymentFee';
import { coverSrc } from '@/lib/covers';
import { OldPrice } from './Price';

type PayOption = { id: string; label: MessageKey; logos: string[]; auto?: boolean; recommended?: boolean };
const MANUAL_METHODS: PayOption[] = [
  { id: 'd17', label: 'payD17', logos: ['d17'] },
  { id: 'flouci', label: 'payFlouci', logos: ['flouci'] },
  { id: 'wafacash', label: 'payWafacash', logos: ['wafacash'] },
  { id: 'isizitounapayment', label: 'payIzi', logos: ['izi'] },
  { id: 'virmentbancaire', label: 'payVirement', logos: ['virement'] },
  { id: OOREDOO, label: 'payOoredoo', logos: [] },
  { id: 'crypto', label: 'payCrypto', logos: ['crypto'] },
  // RedotPay is set aside for now: put this line back to offer it again (the backend accepts it again too, see routes/orders.js).
  // { id: 'redotpay', label: 'payRedotpay', logos: ['redotpay'] },
];

function Steps({ current }: { current: 1 | 2 | 3 }) {
  const s = useShop();
  const steps: [MessageKey, string | null][] = [['stepCart', '/panier'], ['stepPayment', '/paiement'], ['stepDelivery', null]];
  return <ol className="co-steps" aria-label={s.t('checkoutTitle')}>
    {steps.map(([key, href], i) => {
      const n = i + 1;
      const state = n < current ? 'done' : n === current ? 'current' : 'todo';
      const body = <><span className="co-step-dot">{state === 'done' ? <Check size={16} strokeWidth={3} /> : n}</span><span className="co-step-label">{s.t(key)}</span></>;
      return <li key={key} className={'co-step ' + state} aria-current={state === 'current' ? 'step' : undefined}>
        {state === 'done' && href ? <Link href={href}>{body}</Link> : <span>{body}</span>}
      </li>;
    })}
  </ol>;
}

function QuantityStepper({ lineKey, quantity, title }: { lineKey: string; quantity: number; title: string }) {
  const s = useShop();
  return <div className="co-qty">
    <button type="button" aria-label={s.t('quantity') + ' −: ' + title} onClick={() => s.updateQuantity(lineKey, quantity - 1)}><Minus size={14} /></button>
    <span aria-live="polite">{quantity}</span>
    <button type="button" disabled={quantity >= 10} aria-label={s.t('quantity') + ' +: ' + title} onClick={() => s.updateQuantity(lineKey, quantity + 1)}><Plus size={14} /></button>
  </div>;
}

function PromoBox({ startOpen }: { startOpen?: boolean }) {
  const s = useShop();
  const [open, setOpen] = useState(Boolean(startOpen || s.promo));
  const [value, setValue] = useState(s.promo?.code || '');
  const [busy, setBusy] = useState(false);
  const count = s.lines.reduce((n, l) => n + l.quantity, 0);
  async function apply(event: FormEvent) {
    event.preventDefault();
    const code = value.trim().toUpperCase();
    if (!code) { s.setPromo(null); return; }
    if (busy) return;
    setBusy(true);
    try {
      const { promo } = await api<{ promo: Promo }>('/promo-codes/check', { code });
      if (count < (promo.minQuantity || 0)) throw new ApiError('INVALID_PROMO');
      s.setPromo(promo);
      s.setToast(s.t('promoApplied'));
    } catch (err) { s.setPromo(null); s.setToast(s.errorText(err)); }
    finally { setBusy(false); }
  }
  return <div className={open ? 'co-promo open' : 'co-promo'}>
    <button type="button" className="co-promo-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Tag size={17} /><span>{s.appliedPromo ? s.t('promo') + ' · ' + s.appliedPromo.code : s.t('havePromo')}</span><ChevronDown size={16} className="co-chevron" />
    </button>
    {open && <div className="promo-form co-promo-form">
      <input aria-label={s.t('promo')} placeholder={s.t('promo')} value={value} maxLength={32} dir="ltr" onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') apply(e); }} />
      <button type="button" className="button secondary" disabled={busy} onClick={apply}>{s.t('apply')}</button>
    </div>}
  </div>;
}

function Totals({ ooredoo }: { ooredoo?: ReturnType<typeof ooredooTotal> | null }) {
  const s = useShop();
  const count = s.lines.reduce((n, l) => n + l.quantity, 0);
  return <div className="totals co-totals">
    <div><span>{s.t('subtotal')} <small>({s.t('itemsCount').replace('{count}', String(count))})</small></span><span>{s.formatPrice(s.missingPrice ? null : s.subtotal)}</span></div>
    {s.discount > 0 && <div className="co-discount"><span>{s.t('discount')} · {s.appliedPromo?.code} (−{s.appliedPromo?.percent} %)</span><span>−{s.formatPrice(s.missingPrice ? null : s.discount)}</span></div>}
    {ooredoo && !s.missingPrice && ooredoo.fee > 0 && <div><span>{s.t('ooredooFee')} <small>(+{ooredoo.percent} %)</small></span><span>+{s.formatPrice(ooredoo.fee)}</span></div>}
    <div className="total"><strong>{s.t('total')}</strong><strong className="co-total-value">{s.formatPrice(s.missingPrice ? null : ooredoo ? ooredoo.total : s.total)}</strong></div>
  </div>;
}

function TrustList() {
  const s = useShop();
  return <ul className="co-trust">
    <li><ShieldCheck size={16} />{s.t('trustVerified')}</li>
    <li><PackageSearch size={16} />{s.t('trustTracking')}</li>
    <li><MessageCircle size={16} />{s.t('trustChannels')}</li>
  </ul>;
}

function EmptyCart() {
  const s = useShop();
  return <div className="co-empty">
    <span className="co-empty-icon"><ShoppingBag size={34} /></span>
    <h2>{s.t('emptyCart')}</h2>
    <p>{s.t('emptyCartHint')}</p>
    <Link className="button primary" href="/catalogue">{s.t('catalogue')}<ArrowRight size={17} className="co-flip" /></Link>
  </div>;
}

function CheckoutFrame({ step, children }: { step: 1 | 2 | 3; children: ReactNode }) {
  return <div className="container co-page"><Steps current={step} />{children}</div>;
}

export function CartPage() {
  const s = useShop();
  const router = usePageRouter();
  const count = s.lines.reduce((n, l) => n + l.quantity, 0);
  if (!s.ready) return <CheckoutFrame step={1}><div className="co-loading" aria-busy="true" /></CheckoutFrame>;
  if (!s.lines.length) return <CheckoutFrame step={1}><EmptyCart /></CheckoutFrame>;
  return <CheckoutFrame step={1}>
    <div className="co-grid">
      <section className="co-main" aria-labelledby="cart-title">
        <div className="co-head">
          <h1 id="cart-title">{s.t('cartPageTitle')}</h1>
          <span className="co-count">{s.t('itemsCount').replace('{count}', String(count))}</span>
        </div>
        <ul className="co-lines">
          {s.lines.map(line => <li className="co-line" key={line.key}>
            <Link href={'/produit/' + line.slug} className="co-line-media"><img src={coverSrc(line.product.image)} alt="" width="104" height="130" /></Link>
            <div className="co-line-body">
              <div className="co-line-top">
                <div>
                  <span className="co-tag">{line.product.platform}</span>
                  <h3><Link href={'/produit/' + line.slug}>{line.displayTitle}</Link></h3>
                  {line.playerAccount && <p className="co-line-meta"><UserRound size={13} />{line.playerAccount}</p>}
                </div>
                <button type="button" className="co-remove" aria-label={s.t('remove') + ': ' + line.displayTitle} onClick={() => s.updateQuantity(line.key, 0)}><Trash2 size={17} /></button>
              </div>
              <div className="co-line-bottom">
                <QuantityStepper lineKey={line.key} quantity={line.quantity} title={line.displayTitle} />
                <div className="co-line-price">
                  <OldPrice value={line.oldUnitPrice && Math.round(line.oldUnitPrice * line.quantity * 1000) / 1000} />
                  <strong>{s.formatPrice(line.unitPrice === null ? null : Math.round(line.unitPrice * line.quantity * 1000) / 1000)}</strong>
                  {line.quantity > 1 && <small>{s.formatPrice(line.unitPrice)} {s.t('unitPriceEach')}</small>}
                </div>
              </div>
            </div>
          </li>)}
        </ul>
        <Link href="/catalogue" className="text-link co-back"><ArrowLeft size={16} className="co-flip" />{s.t('continue')}</Link>
      </section>
      <aside className="co-side" aria-label={s.t('orderSummary')}>
        <div className="co-card">
          <h2>{s.t('orderSummary')}</h2>
          <PromoBox />
          <Totals />
          {s.missingPrice && <p className="notice">{s.t('PRICE_UNAVAILABLE')}</p>}
          <button type="button" className="button primary full-width co-cta" disabled={s.missingPrice} onClick={() => s.user ? router.push('/paiement') : s.openAuth()}>
            {s.user ? <><LockKeyhole size={17} />{s.t('goToPayment')}</> : s.t('login')}
          </button>
          {!s.user && <p className="muted co-small">{s.t('signInRequired')}</p>}
          <PaymentLogos />
        </div>
        <TrustList />
      </aside>
    </div>
    <div className="mobile-buy-bar">
      <div><span className="mobile-buy-title">{s.t('total')}</span><span className="mobile-buy-price"><strong className="pdp-price">{s.formatPrice(s.total)}</strong></span></div>
      <button type="button" className="button primary" disabled={s.missingPrice} onClick={() => s.user ? router.push('/paiement') : s.openAuth()}>{s.user ? s.t('goToPayment') : s.t('login')}</button>
    </div>
  </CheckoutFrame>;
}

function PaymentLogos() {
  const s = useShop();
  const logos = ['visa', 'mastercard', 'usdt', 'd17', 'flouci', 'wafacash', 'izi'].filter(l => l === 'usdt' ? s.onlinePayment.crypto : s.onlinePayment.enabled || (l !== 'visa' && l !== 'mastercard'));
  return <div className="co-logos" aria-hidden="true">
    {logos.map(l => <img key={l} src={paymentLogo(l)} alt="" width="38" height="24" />)}
  </div>;
}

function SummaryLine({ line }: { line: ReturnType<typeof useShop>['lines'][number] }) {
  const s = useShop();
  return <li className="co-sum-line">
    <img src={coverSrc(line.product.image)} alt="" width="58" height="72" />
    <div className="co-sum-body">
      <div className="co-sum-title"><h3>{line.displayTitle}</h3><span className="co-tag">{line.product.platform}</span></div>
      <div className="co-sum-row">
        <div className="co-sum-controls">
          <button type="button" className="co-remove small" aria-label={s.t('remove') + ': ' + line.displayTitle} onClick={() => s.updateQuantity(line.key, 0)}><Trash2 size={15} /></button>
          <QuantityStepper lineKey={line.key} quantity={line.quantity} title={line.displayTitle} />
        </div>
        <span className="co-sum-price"><OldPrice value={line.oldUnitPrice && Math.round(line.oldUnitPrice * line.quantity * 1000) / 1000} /><strong>{s.formatPrice(line.unitPrice === null ? null : Math.round(line.unitPrice * line.quantity * 1000) / 1000)}</strong></span>
      </div>
    </div>
  </li>;
}

export function CheckoutPage() {
  const s = useShop();
  const router = usePageRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [isGift, setIsGift] = useState(false);
  const [channel, setChannel] = useState<'whatsapp' | 'instagram'>('whatsapp');
  const cardAvailable = s.onlinePayment.enabled;
  const trc20Available = s.onlinePayment.crypto && s.onlinePayment.trc20.enabled && s.onlinePayment.currencies.includes('USD');
  const [chosenMethod, setPayMethod] = useState('');
  const fallback = cardAvailable && s.currency === 'TND' ? 'online' : trc20Available && s.currency === 'USD' ? 'usdt_trc20' : 'd17';
  // If the customer changes the currency in the header afterwards, fall back to a method that works in it.
  const payMethod = !chosenMethod || (chosenMethod === 'online' && (!cardAvailable || s.currency !== 'TND')) || (chosenMethod === 'usdt_trc20' && (!trc20Available || s.currency !== 'USD')) || (chosenMethod === OOREDOO && s.currency !== 'TND') ? fallback : chosenMethod;
  const payingOnline = payMethod === 'online';
  const payingTrc20 = payMethod === 'usdt_trc20';
  const ooredoo = payMethod === OOREDOO ? ooredooTotal(s.total) : null;
  const totalToPay = ooredoo ? ooredoo.total : s.total;
  // Card payments and Ooredoo credit are charged in TND and USDT is pegged to the dollar, so picking one switches the currency.
  function choosePayment(method: string) {
    setPayMethod(method);
    if ((method === 'online' || method === OOREDOO) && s.currency !== 'TND') s.setCurrency('TND');
    if (method === 'usdt_trc20' && s.currency !== 'USD') s.setCurrency('USD');
  }
  // Only products that need an account detail for delivery ask for one.
  const accountLines = s.lines.filter(l => playerFieldKeyFor(l.product?.accountField));
  const defaultPlayerAccount = accountLines.map(l => l.playerAccount).filter(Boolean).join(' | ');
  const playerFieldKey = playerFieldKeyFor(accountLines[0]?.product?.accountField);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!s.user || s.missingPrice || !s.cart.length) return;
    setBusy(true); setError('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const body = {
      customer: { name: data.name, phone: data.phone },
      items: s.cart.map(i => ({ slug: i.slug, ...(i.planId ? { planId: i.planId } : {}), ...(i.region ? { region: i.region } : {}), quantity: i.quantity })),
      currency: s.currency,
      promoCode: s.appliedPromo?.code || '',
      expectedTotal: totalToPay,
      paymentMethod: payMethod,
      confirmationChannel: channel,
      playerAccount: String(data.playerAccount || '').trim(),
      isGift,
      giftRecipientName: isGift ? String(data.giftRecipientName || '').trim() : '',
      giftMessage: isGift ? String(data.giftMessage || '').trim() : '',
      notes: String(data.notes || '').trim(),
      locale: s.locale,
    };
    const fingerprint = JSON.stringify({ user: s.user.id, ...body });
    let requestId = crypto.randomUUID();
    try {
      const previous = JSON.parse(sessionStorage.getItem('ionara_order_attempt') || 'null');
      if (previous?.fingerprint === fingerprint && typeof previous.requestId === 'string') requestId = previous.requestId;
      sessionStorage.setItem('ionara_order_attempt', JSON.stringify({ fingerprint, requestId }));
    } catch { /* Requests still have an id when storage is unavailable. */ }
    try {
      const result = await api<{ order: Order }>('/orders', { ...body, requestId });
      s.clearCart();
      try { sessionStorage.removeItem('ionara_order_attempt'); } catch {}
      if (result.order.paymentMethod === 'online' && result.order.paymentStatus !== 'paid') {
        try { await redirectToPayment(result.order.orderNumber); return; }
        catch (err) { s.setToast(s.errorText(err)); }
      }
      if (result.order.paymentMethod === 'usdt_trc20' && result.order.cryptoPayment && result.order.paymentStatus !== 'paid') {
        router.push('/paiement/usdt/' + encodeURIComponent(result.order.orderNumber));
        return;
      }
      // Free orders are confirmed at once: go straight to the order page where the accounts are.
      if (result.order.paymentStatus === 'paid') { router.push('/mes-commandes/' + encodeURIComponent(result.order.orderNumber)); return; }
      // The order is saved at this point: if the receipt does not go through, it can be sent again from the next screen.
      let saved = result.order;
      if (receipt && !payingOnline && !payingTrc20) {
        try { saved = await sendReceipt(saved, receipt); }
        catch (err) { s.setToast(s.t('receiptNotSent') + ' ' + s.errorText(err)); }
      }
      setOrder(saved);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      // The code stopped working, or a sale ended, since the cart was shown: the summary goes back to the real total.
      if (['INVALID_PROMO', 'PROMO_EXPIRED', 'PROMO_USED_UP'].includes(code)) s.setPromo(null);
      if (code === 'PRICE_CHANGED') s.refreshCatalog();
      setError(s.errorText(err));
    } finally { setBusy(false); }
  }

  if (order) return <CheckoutFrame step={3}>
    <div className="co-done co-card"><SavedOrder order={order} heading onDone={() => router.push('/catalogue')} /></div>
  </CheckoutFrame>;
  if (!s.ready) return <CheckoutFrame step={2}><div className="co-loading" aria-busy="true" /></CheckoutFrame>;
  if (!s.lines.length) return <CheckoutFrame step={2}><EmptyCart /></CheckoutFrame>;

  const methods: PayOption[] = [
    ...(cardAvailable ? [{ id: 'online', label: 'payCard' as MessageKey, logos: ['visa', 'mastercard'], auto: true, recommended: true }] : []),
    ...(trc20Available ? [{ id: 'usdt_trc20', label: 'payTrc20' as MessageKey, logos: ['usdt'], auto: true, recommended: !cardAvailable }] : []),
    ...MANUAL_METHODS.filter(m => m.id !== 'crypto' || s.onlinePayment.crypto),
  ];

  function methodDetails(id: string) {
    if (id === 'online') return <><p>{s.t('payCardInfo')}</p><small>{s.t('payInTnd')}</small></>;
    if (id === 'usdt_trc20') return <><p>{s.t('payTrc20Info')}</p><small>{s.t('payInUsd')}</small><p className="co-warn"><Info size={15} />{s.t('cryptoScamWarning')}</p></>;
    return <>{id === OOREDOO && ooredoo && ooredoo.fee > 0 && !s.missingPrice && <p className="co-warn"><Info size={15} /><span>{s.t('ooredooFeeInfo').replace('{percent}', String(ooredoo.percent))} <strong>{s.formatPrice(ooredoo.total)}</strong></span></p>}
      <p>{s.t('manualInfo')}</p>
      <ReceiptField file={receipt} onChange={setReceipt} /></>;
  }

  return <CheckoutFrame step={2}>
    <form className="co-grid" onSubmit={submit}>
      <section className="co-main">
        <h1 className="sr-only">{s.t('checkoutTitle')}</h1>
        {s.user
          ? <div className="co-bar"><span className="co-bar-label"><Mail size={16} />{s.t('deliveredTo')}</span><strong dir="ltr">{s.user.email}</strong><button type="button" className="text-link" onClick={() => s.setModal('account')}>{s.t('account')}</button></div>
          : <div className="co-bar co-bar-login"><span><LockKeyhole size={16} />{s.t('loginToPay')}</span><button type="button" className="button primary" onClick={() => s.openAuth()}>{s.t('login')}</button></div>}

        <div className="co-block">
          <h2>{s.t('yourDetails')}</h2>
          <div className="co-fields">
            <label className="co-field">{s.t('name')}<input name="name" required minLength={2} maxLength={100} autoComplete="name" defaultValue={s.user?.username} key={s.user?.id || 'guest'} /></label>
            <div className="co-field"><label className="co-field">{s.t('phone')}<input name="phone" type="tel" autoComplete="tel" placeholder="+216 XX XXX XXX" required maxLength={24} dir="ltr" aria-describedby="co-phone-hint" /></label><small id="co-phone-hint">{s.t('phoneHint')}</small></div>
            {playerFieldKey && <label className="co-field co-span">{s.t(playerFieldKey)}<input name="playerAccount" maxLength={160} defaultValue={defaultPlayerAccount} placeholder={s.t(playerFieldKey)} /></label>}
          </div>
        </div>

        <div className="co-block">
          <h2 id="pay-title">{s.t('choosePayment')}</h2>
          <div className="co-methods" role="radiogroup" aria-labelledby="pay-title">
            {methods.map((m, i) => {
              const active = payMethod === m.id;
              const firstManual = !m.auto && i > 0 && methods[i - 1].auto;
              return <div key={m.id} className={(active ? 'co-method active' : 'co-method') + (firstManual ? ' co-first-manual' : '')}>
                <label className="co-method-head">
                  <input type="radio" name="paymentMethod" value={m.id} checked={active} onChange={() => choosePayment(m.id)} />
                  <span className="co-radio" aria-hidden="true" />
                  <span className="co-method-logos">
                    {m.logos.length ? m.logos.map(l => <img key={l} src={paymentLogo(l)} alt="" width="44" height="28" />) : <span className="co-logo-text">Ooredoo</span>}
                    {m.id === 'online' && <span className="co-andmore">{s.t('andMore')}</span>}
                  </span>
                  <span className="co-method-name">{s.t(m.label)}</span>
                  <span className="co-method-tags">
                    {m.recommended && <span className="co-badge rec">{s.t('recommended')}</span>}
                    <span className={m.auto ? 'co-badge auto' : 'co-badge'}>{s.t(m.auto ? 'methodAuto' : 'methodManual')}</span>
                  </span>
                </label>
                {active && <div className="co-method-body">{methodDetails(m.id)}</div>}
              </div>;
            })}
          </div>
        </div>

        <div className="co-block">
          <h2>{s.t('orderOptions')}</h2>
          <div className="co-field">{s.t('confirmationChannel')}
            <div className="co-segment" role="radiogroup" aria-label={s.t('confirmationChannel')}>
              <button type="button" role="radio" aria-checked={channel === 'whatsapp'} className={channel === 'whatsapp' ? 'active' : ''} onClick={() => setChannel('whatsapp')}><MessageCircle size={16} />{s.t('channelWhatsapp')}</button>
              <button type="button" role="radio" aria-checked={channel === 'instagram'} className={channel === 'instagram' ? 'active' : ''} onClick={() => setChannel('instagram')}><Instagram size={16} />{s.t('channelInstagram')}</button>
            </div>
          </div>
          <label className={isGift ? 'co-switch on' : 'co-switch'}>
            <input type="checkbox" checked={isGift} onChange={e => setIsGift(e.target.checked)} />
            <span className="co-switch-track" aria-hidden="true" /><Gift size={16} />{s.t('buyAsGift')}
          </label>
          {isGift && <div className="co-fields">
            <label className="co-field">{s.t('giftRecipientLabel')}<input name="giftRecipientName" maxLength={100} /></label>
            <label className="co-field">{s.t('giftMessageLabel')}<input name="giftMessage" maxLength={240} /></label>
          </div>}
          <label className="co-field">{s.t('orderNotes')}<input name="notes" maxLength={300} placeholder={s.t('orderNotesHint')} /></label>
        </div>
      </section>

      <aside className="co-side" aria-label={s.t('orderSummary')}>
        <div className="co-card">
          <h2>{s.t('orderSummary')}</h2>
          <ul className="co-sum-lines">{s.lines.map(line => <SummaryLine key={line.key} line={line} />)}</ul>
          <Totals ooredoo={ooredoo} />
          {s.missingPrice && <p className="notice">{s.t('PRICE_UNAVAILABLE')}</p>}
          <PromoBox />
          <label className="terms-check co-terms"><input type="checkbox" name="acceptTerms" required /><span>{s.t('acceptTerms')} <Link href="/conditions" target="_blank" className="accent">{s.t('legalLink')}</Link></span></label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="button primary full-width co-cta" disabled={busy || !s.user || s.missingPrice || !s.cart.length}>
            <LockKeyhole size={17} />{s.t(busy ? (payingOnline ? 'redirectingToPayment' : 'working') : (payingOnline ? 'payNow' : 'submitOrder'))}
            {!busy && <span className="co-cta-total">· {s.formatPrice(s.missingPrice ? null : totalToPay)}</span>}
          </button>
          <p className="co-secure"><ShieldCheck size={14} />{s.t('secureCheckout')}{payingTrc20 ? ' · TRON TRC20' : payingOnline ? ' · Konnect' : ''}</p>
        </div>
        <Link href="/panier" className="text-link co-back"><ArrowLeft size={16} className="co-flip" />{s.t('backToCart')}</Link>
      </aside>
    </form>
  </CheckoutFrame>;
}
