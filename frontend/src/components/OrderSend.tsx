'use client';
import { useState } from 'react';
import { Copy, Instagram, MessageCircle } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import type { Order } from '@/types';
import { payLabelKey } from './ShopDialogs';

// A manually paid order only counts as saved for the customer once they clicked to send it on WhatsApp or Instagram.
// Until then it exists with its receipt, and the admin sees it marked "not sent".
export const needsSending = (order: Order) => order.requestSent === false && order.paymentStatus !== 'paid' && order.status !== 'cancelled'
  && order.paymentMethod !== 'online' && !order.cryptoPayment;

export function SendRequest({ order, guestPhone, onUpdate }: { order: Order; guestPhone?: string; onUpdate: (order: Order) => void }) {
  const s = useShop();
  const [failed, setFailed] = useState(false);
  const pending = needsSending(order);
  const message = [
    'IONARA TUNISIA — ' + s.t('reference') + ': ' + order.orderNumber,
    ...order.items.map(i => '• ' + i.title + ' × ' + i.quantity),
    s.t('paymentMethod') + ': ' + s.t(payLabelKey(order.paymentMethod)),
    ...(order.playerAccount ? [s.t('playerFieldLabel') + ': ' + order.playerAccount] : []),
    ...(order.paymentProof ? [s.t('paymentProofLabel') + ': ' + order.paymentProof] : []),
    ...(order.receipt ? [s.t('receiptLabel') + ': ' + s.t('receiptAttached')] : []),
    ...(order.isGift && order.giftRecipientName ? ['🎁 ' + s.t('giftRecipientLabel') + ': ' + order.giftRecipientName] : []),
    ...(order.notes ? [s.t('orderNotes') + ': ' + order.notes] : []),
    s.t('total') + ': ' + s.formatPrice(order.total, order.currency),
  ].join('\n');
  function copySummary() {
    try { navigator.clipboard?.writeText(message); } catch {}
    s.setToast(s.t('orderCopied'));
  }
  // The link opens the app by itself; this only records the click.
  async function markSent() {
    if (!pending) return;
    setFailed(false);
    try {
      const res = guestPhone
        ? await api<{ order: Order }>('/orders/track/sent', { orderNumber: order.orderNumber, phone: guestPhone })
        : await api<{ order: Order }>('/orders/' + encodeURIComponent(order.orderNumber) + '/sent', {});
      onUpdate(res.order);
    } catch { setFailed(true); }
  }
  const instagramFirst = pending && order.confirmationChannel === 'instagram';
  const whatsapp = <a key="whatsapp" className={pending && !instagramFirst ? 'button primary' : 'button secondary'} href={'https://wa.me/' + (s.config.whatsapp || '') + '?text=' + encodeURIComponent(message)} target="_blank" rel="noopener noreferrer" onClick={markSent}><MessageCircle size={18} />{s.t(pending ? 'sendWhatsapp' : 'resendWhatsapp')}</a>;
  const instagram = <a key="instagram" className={instagramFirst ? 'button primary' : 'button secondary'} href={s.config.instagram || 'https://www.instagram.com/ionara_shop/'} target="_blank" rel="noopener noreferrer" onClick={() => { copySummary(); markSent(); }}><Instagram size={18} />{s.t(pending ? 'sendInstagram' : 'resendInstagram')}</a>;
  return <div className={pending ? 'send-request pending' : 'send-request'}>
    <div className="button-row">
      {instagramFirst ? [instagram, whatsapp] : [whatsapp, instagram]}
      {!pending && <button type="button" className="button secondary" onClick={copySummary}><Copy size={17} />{s.t('copyOrder')}</button>}
    </div>
    {pending && <small>{s.t('sendInstagramHint')}</small>}
    {failed && <p className="error" role="alert">{s.t('sendNotRecorded')}</p>}
  </div>;
}
