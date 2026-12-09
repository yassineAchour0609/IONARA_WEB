'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Search, Copy, MessageCircle, Instagram, Gift, Coins, Receipt, KeyRound, ShieldAlert, CreditCard } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api, ApiError } from '@/lib/api';
import type { MessageKey } from '@/i18n';
import type { Order, User } from '@/types';
import Dialog from './Dialog';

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

export function playerFieldKeyFor(accountField?: string): MessageKey {
  const key = 'playerField_' + (accountField || 'steamOffline');
  if (['playerField_riotId', 'playerField_microsoftEmail', 'playerField_consoleId', 'playerField_eaId', 'playerField_steamOffline', 'playerField_giftRecipient'].includes(key)) {
    return key as MessageKey;
  }
  return 'playerFieldLabel';
}

type GoogleId = { accounts: { id: { initialize(options: { client_id: string; callback: (response: { credential?: string }) => void; ux_mode?: string }): void; renderButton(element: HTMLElement, options: Record<string, unknown>): void } } };
let googleScript: Promise<void> | null = null;
function loadGoogleScript() {
  googleScript ||= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { googleScript = null; reject(new Error('GOOGLE_SCRIPT')); };
    document.head.appendChild(script);
  });
  return googleScript;
}

// Real Google Sign-In: Google returns a signed ID token that the API verifies before opening a session.
function GoogleSignIn({ disabled, onCredential }: { disabled: boolean; onCredential: (credential: string) => void }) {
  const s = useShop();
  const holder = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  useEffect(() => { callback.current = onCredential; }, [onCredential]);
  const [failed, setFailed] = useState(false);
  const clientId = s.config.googleClientId;
  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    loadGoogleScript().then(() => {
      const google = (window as unknown as { google?: GoogleId }).google;
      if (cancelled || !google || !holder.current) return;
      google.accounts.id.initialize({ client_id: clientId, ux_mode: 'popup', callback: response => { if (response.credential) callback.current(response.credential); } });
      holder.current.replaceChildren();
      google.accounts.id.renderButton(holder.current, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: s.locale, width: Math.min(holder.current.clientWidth || 320, 400) });
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [clientId, s.locale]);
  if (!clientId) return null;
  return <div className="google-signin" aria-busy={disabled}>
    <div className="auth-divider"><span>{s.t('orContinueWith')}</span></div>
    {failed ? <p role="alert" className="error">{s.t('GOOGLE_AUTH_FAILED')}</p> : <div ref={holder} className="google-button" style={disabled ? { pointerEvents: 'none', opacity: .5 } : undefined} />}
  </div>;
}

function Auth() {
  const s = useShop();
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api<{ user: User }>(register ? '/auth/register' : '/auth/login', data);
      s.setUser(result.user); s.close();
    } catch (err) { setError(s.errorText(err)); } finally { setBusy(false); }
  }
  async function google(credential: string) {
    setError(''); setBusy(true);
    try {
      const result = await api<{ user: User }>('/auth/google', { credential });
      s.setUser(result.user); s.close();
    } catch (err) { setError(s.errorText(err instanceof ApiError ? err : new ApiError('GOOGLE_AUTH_FAILED'))); } finally { setBusy(false); }
  }
  return <Dialog title={s.t(register ? 'register' : 'login')} onClose={() => { if (!busy) s.close(); }}><form className="form-stack" onSubmit={submit}>
    {register && <label>{s.t('username')}<input name="username" required minLength={3} maxLength={60} autoComplete="username" /></label>}
    <label>{s.t('email')}<input name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr" /></label>
    <div><label>{s.t('password')}<input name="password" type="password" required minLength={8} maxLength={72} aria-describedby="password-hint" autoComplete={register ? 'new-password' : 'current-password'} /></label><small id="password-hint">{s.t('passwordHint')}</small></div>
    {register && <label>{s.t('referredByLabel')}<input name="referredBy" maxLength={24} placeholder="ION-…" dir="ltr" /></label>}
    {error && <p role="alert" className="error">{error}</p>}
    <button disabled={busy} className="button primary" type="submit">{s.t(busy ? 'working' : register ? 'register' : 'login')}</button>
    <button type="button" disabled={busy} className="text-link" onClick={() => { setRegister(!register); setError(''); }}>{s.t(register ? 'login' : 'register')}</button>
    <GoogleSignIn disabled={busy} onCredential={google} />
  </form></Dialog>;
}

function DeliveryTrackerSteps({ order }: { order: Order }) {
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

// USDT on TRON: shows where and how much to send, then checks the transaction hash on the blockchain.
function CryptoPayment({ order, onUpdate }: { order: Order; onUpdate: (order: Order) => void }) {
  const s = useShop();
  const [txHash, setTxHash] = useState(order.cryptoPayment?.txHash || '');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<MessageKey | null>(order.cryptoPayment?.status === 'amount_mismatch' ? 'trc20AmountLow' : null);
  const crypto = order.cryptoPayment;
  if (!crypto) return null;
  const amount = crypto.amount.toFixed(2);
  function copy(value: string) {
    try { navigator.clipboard?.writeText(value); } catch {}
    s.setToast(s.t('copied'));
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!txHash.trim()) return;
    setChecking(true); setResult(null);
    try {
      const res = await api<{ order: Order; verified: boolean }>('/orders/' + encodeURIComponent(order.orderNumber) + '/crypto', { txHash: txHash.trim() });
      onUpdate(res.order);
      setResult(res.verified ? 'trc20Paid' : res.order.cryptoPayment?.status === 'amount_mismatch' ? 'trc20AmountLow' : 'trc20NotFound');
    } catch (err) { s.setToast(s.errorText(err)); }
    finally { setChecking(false); }
  }
  if (order.paymentStatus === 'paid') return <p className="notice crypto-paid"><CheckCircle2 size={16} className="accent" /> {s.t('trc20Paid')}</p>;
  return <div className="crypto-pay">
    <strong><Coins size={16} className="accent" /> {s.t('trc20Title')}</strong>
    <div className="crypto-row"><small>{s.t('trc20Network')}</small><span className="crypto-network">TRON · TRC20 · USDT</span></div>
    <div className="crypto-row"><small>{s.t('trc20Amount')}</small><button type="button" className="crypto-copy" onClick={() => copy(amount)} dir="ltr"><code>{amount} USDT</code><Copy size={14} /></button></div>
    <div className="crypto-row"><small>{s.t('trc20Address')}</small><button type="button" className="crypto-copy" onClick={() => copy(crypto.address)} dir="ltr"><code>{crypto.address}</code><Copy size={14} /></button></div>
    <p className="crypto-warning"><ShieldAlert size={15} />{s.t('trc20Warning')}</p>
    <form className="form-stack" onSubmit={verify}>
      <label>{s.t('trc20TxLabel')}<input dir="ltr" value={txHash} maxLength={70} placeholder="e.g. 4f1c…a9" onChange={e => setTxHash(e.target.value)} /></label>
      <small>{s.t('trc20TxHint')}</small>
      <button className="button primary" disabled={checking || !txHash.trim()}>{s.t(checking ? 'trc20Checking' : 'trc20Verify')}</button>
    </form>
    {result && <p role="status" className={result === 'trc20Paid' ? 'notice' : 'error'}>{s.t(result)}</p>}
  </div>;
}

export function SavedOrder({ order: initialOrder, guestPhone, onDone }: { order: Order; guestPhone?: string; onDone?: () => void }) {
  const s = useShop();
  const [order, setOrder] = useState(initialOrder);
  const [proof, setProof] = useState(initialOrder.paymentProof || '');
  const [savingProof, setSavingProof] = useState(false);
  const payLabel = order.paymentMethod && PAY_LABEL_KEYS[order.paymentMethod] ? s.t(PAY_LABEL_KEYS[order.paymentMethod]) : s.t('payD17');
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
    {order.cryptoPayment && !guestPhone && <CryptoPayment order={order} onUpdate={setOrder} />}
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
  return <Dialog title={s.t('account')} onClose={s.close}>
    <p>{s.user?.username} · {s.user?.email}</p>
    <div className="loyalty-card">
      <div className="loyalty-head">
        <div>
          <span className="eyebrow accent"><Coins size={14} /> {s.t('loyaltyTitle')}</span>
          <h3>{s.user?.loyaltyPoints ?? 25} IONARA Coins</h3>
        </div>
        {s.user?.referralCode && <button type="button" className="button secondary" onClick={copyRefCode}><Copy size={15} />{s.user.referralCode}</button>}
      </div>
      <p className="muted">{s.t('loyaltyHint')}</p>
    </div>
    {s.user?.role === 'admin' && <Link href="/admin" className="button primary full-width" onClick={s.close}>{s.t('adminNav')}</Link>}
    <form className="form-stack" onSubmit={find}><label>{s.t('orderNumber')}<input name="reference" required dir="ltr" placeholder="ION-…" /></label><button className="button secondary" disabled={busy}>{s.t(busy ? 'working' : 'track')}</button></form>
    {error && <p className="error" role="alert">{error}</p>}
    {order && <SavedOrder order={order} />}
    {recent.length > 0 && !order && <div className="plan-selector"><h3>{s.t('myOrders')}</h3><div className="form-stack">{recent.slice(0, 5).map(o => <button type="button" key={o.orderNumber} className="plan-chip" onClick={() => setOrder(o)}><span dir="ltr">{o.orderNumber}</span><strong>{s.formatPrice(o.total, o.currency)} · {s.t(('status_' + o.status) as MessageKey)}{o.paymentProof ? ' · ✓ Reçu' : ''}</strong></button>)}</div></div>}
    <button className="text-link" onClick={s.logout}>{s.t('logout')}</button>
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
  if (s.modal === 'auth') return <Auth />;
  if (s.modal === 'library') return <Library />;
  if (s.modal === 'account') return <Account />;
  if (s.modal === 'track') return <TrackOrder />;
  if (s.modal === 'legal') return <Legal />;
  return null;
}
