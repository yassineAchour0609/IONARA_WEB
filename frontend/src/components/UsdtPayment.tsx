'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Copy, Clock, ShieldAlert, RefreshCw, Wallet, ChevronDown } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import type { MessageKey } from '@/i18n';
import type { Order } from '@/types';

const POLL_MS = 8000;

const orderPath = (orderNumber: string) => '/orders/' + encodeURIComponent(orderNumber) + '/crypto';

function useCopy() {
  const s = useShop();
  return (value: string) => {
    try { navigator.clipboard?.writeText(value); } catch {}
    s.setToast(s.t('copied'));
  };
}

// Fallback when automatic detection cannot match the payment (for example a wrong amount): paste the TxID.
export function TxIdFallback({ order, onUpdate }: { order: Order; onUpdate: (order: Order) => void }) {
  const s = useShop();
  const [txHash, setTxHash] = useState(order.cryptoPayment?.txHash || '');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<MessageKey | null>(order.cryptoPayment?.status === 'amount_mismatch' ? 'trc20AmountLow' : null);
  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!txHash.trim()) return;
    setChecking(true); setResult(null);
    try {
      const res = await api<{ order: Order; verified: boolean }>(orderPath(order.orderNumber), { txHash: txHash.trim() });
      onUpdate(res.order);
      setResult(res.verified ? 'trc20Paid' : res.order.cryptoPayment?.status === 'amount_mismatch' ? 'trc20AmountLow' : 'trc20NotFound');
    } catch (err) { s.setToast(s.errorText(err)); }
    finally { setChecking(false); }
  }
  return <details className="usdt-fallback">
    <summary><span>{s.t('usdtFallback')}</span><ChevronDown size={16} /></summary>
    <form className="form-stack" onSubmit={verify}>
      <label>{s.t('trc20TxLabel')}<input dir="ltr" value={txHash} maxLength={70} placeholder="4f1c…a9" onChange={e => setTxHash(e.target.value)} /></label>
      <small>{s.t('trc20TxHint')}</small>
      <button className="button secondary" disabled={checking || !txHash.trim()}>{s.t(checking ? 'trc20Checking' : 'trc20Verify')}</button>
    </form>
    {result && <p role="status" className={result === 'trc20Paid' ? 'notice' : 'error'}>{s.t(result)}</p>}
  </details>;
}

function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}

// Dedicated USDT payment page: QR code, address, exact amount and countdown. It polls the API, which
// watches the blockchain, and switches to the success screen by itself when the payment arrives.
export function UsdtPaymentPage({ orderNumber }: { orderNumber: string }) {
  const s = useShop();
  const copy = useCopy();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [qr, setQr] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [renewing, setRenewing] = useState(false);
  const loggedIn = Boolean(s.user);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ order: Order }>(orderPath(orderNumber));
      setOrder(res.order); setError(null);
    } catch (err) {
      setError(s.errorText(err) === s.t('NOT_FOUND') ? 'NOT_FOUND' : 'SERVICE_UNAVAILABLE');
    }
  }, [orderNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const paid = order?.paymentStatus === 'paid';
  useEffect(() => {
    if (!loggedIn || paid) return;
    let timer: number | undefined;
    const tick = async () => {
      if (document.visibilityState === 'visible') await refresh();
      timer = window.setTimeout(tick, POLL_MS);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [loggedIn, paid, refresh]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const address = order?.cryptoPayment?.address || '';
  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    QRCode.toDataURL(address, { margin: 1, width: 560, errorCorrectionLevel: 'H', color: { dark: '#0b0d18', light: '#ffffff' } })
      .then(url => { if (!cancelled) setQr(url); }).catch(() => {});
    return () => { cancelled = true; };
  }, [address]);

  async function renew() {
    setRenewing(true);
    try { setOrder((await api<{ order: Order }>(orderPath(orderNumber) + '/renew', {})).order); }
    catch (err) { s.setToast(s.errorText(err)); }
    finally { setRenewing(false); }
  }

  if (s.ready && !s.user) return <div className="container usdt-page"><div className="co-card usdt-message">
    <Wallet size={34} className="accent" /><p>{s.t('usdtLoginNeeded')}</p>
    <button type="button" className="button primary" onClick={() => s.openAuth()}>{s.t('login')}</button>
  </div></div>;
  if (error) return <div className="container usdt-page"><div className="co-card usdt-message"><p className="error">{s.t(error)}</p><Link className="button secondary" href="/catalogue">{s.t('continue')}</Link></div></div>;
  if (!order) return <div className="container usdt-page"><div className="co-loading" aria-busy="true" /></div>;
  const crypto = order.cryptoPayment;
  if (!crypto) return null;

  if (paid) return <div className="container usdt-page"><div className="co-card usdt-success" role="status">
    <span className="usdt-success-icon"><CheckCircle2 size={56} /></span>
    <h1>{s.t('usdtPaidTitle')}</h1>
    <p>{s.t('usdtPaidText')}</p>
    <p className="muted">{s.t('reference')}: <span dir="ltr">{order.orderNumber}</span></p>
    {crypto.txHash && <a className="text-link" dir="ltr" href={'https://tronscan.org/#/transaction/' + crypto.txHash} target="_blank" rel="noopener noreferrer">TxID {crypto.txHash.slice(0, 10)}…{crypto.txHash.slice(-6)}</a>}
    <div className="button-row">
      <Link className="button primary" href={'/mes-commandes/' + encodeURIComponent(order.orderNumber)}>{s.t(order.deliveredAccounts?.length ? 'viewMyAccounts' : 'viewOrder')}</Link>
      <Link className="button secondary" href="/catalogue">{s.t('continue')}</Link>
    </div>
  </div></div>;

  const amount = crypto.amount.toFixed(3);
  const left = new Date(crypto.expiresAt || 0).getTime() - now;
  const expired = left <= 0;
  const progress = Math.max(0, Math.min(1, left / (30 * 60 * 1000)));

  return <div className="container usdt-page">
    <div className="usdt-head">
      <img src="/assets/payments/usdt.svg" alt="" width="40" height="40" />
      <div><h1>{s.t('usdtPageTitle')}</h1><p className="muted">{s.t('reference')}: <span dir="ltr">{order.orderNumber}</span></p></div>
    </div>
    <div className="usdt-grid">
      <section className="co-card usdt-qr-card">
        <span className="usdt-network"><ShieldAlert size={14} />{s.t('usdtNetworkBadge')}</span>
        <div className={expired ? 'usdt-qr expired' : 'usdt-qr'}>
          {qr ? <img src={qr} alt={s.t('trc20Address') + ' ' + address} width="280" height="280" /> : <div className="usdt-qr-skeleton" />}
          <img className="usdt-qr-logo" src="/assets/payments/usdt.svg" alt="" width="54" height="54" />
        </div>
        <p className="muted">{s.t('usdtScan')}</p>
        <div className="crypto-row"><small>{s.t('trc20Address')}</small>
          <button type="button" className="crypto-copy" onClick={() => copy(address)} dir="ltr"><code>{address}</code><Copy size={15} /></button>
        </div>
      </section>
      <section className="co-card usdt-info">
        <small className="usdt-label">{s.t('usdtSendExactly')}</small>
        <button type="button" className="usdt-amount" onClick={() => copy(amount)} dir="ltr"><strong>{amount}</strong><span>USDT</span><Copy size={18} /></button>
        <p className="usdt-hint">{s.t('usdtExactHint')}</p>
        <div className="crypto-row usdt-address-mobile"><small>{s.t('trc20Address')} · TRC20</small>
          <button type="button" className="crypto-copy" onClick={() => copy(address)} dir="ltr"><code>{address}</code><Copy size={15} /></button>
        </div>
        <div className={expired ? 'usdt-timer expired' : 'usdt-timer'}>
          <div className="usdt-timer-row"><span><Clock size={16} />{s.t(expired ? 'usdtExpired' : 'usdtTimeLeft')}</span><strong dir="ltr">{formatClock(left)}</strong></div>
          <div className="usdt-timer-bar"><span style={{ transform: `scaleX(${progress})` }} /></div>
        </div>
        {expired
          ? <div className="usdt-status expired"><p>{s.t('usdtExpiredHint')}</p><button type="button" className="button secondary" onClick={renew} disabled={renewing}><RefreshCw size={16} />{s.t('usdtRenew')}</button></div>
          : <div className="usdt-status" aria-live="polite"><span className="usdt-pulse" /><div><strong>{s.t('usdtWaiting')}</strong><p>{s.t('usdtWaitingHint')}</p></div></div>}
        <ol className="usdt-steps">
          <li>{s.t('usdtStep1')}</li>
          <li>{s.t('usdtStep2')}</li>
          <li>{s.t('usdtStep3')}</li>
        </ol>
        <p className="crypto-warning"><ShieldAlert size={15} />{s.t('usdtFeeHint')}</p>
        <TxIdFallback order={order} onUpdate={setOrder} />
      </section>
    </div>
  </div>;
}
