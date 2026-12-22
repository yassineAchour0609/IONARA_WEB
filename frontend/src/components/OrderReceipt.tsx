'use client';
import { useEffect, useId, useState } from 'react';
import { FileText, Paperclip, ReceiptText, X } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api, ApiError } from '@/lib/api';
import type { Order } from '@/types';

const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2000;

const readAsDataUrl = (file: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new ApiError('INVALID_RECEIPT'));
  reader.readAsDataURL(file);
});

// Phone photos are often larger than the limit: big pictures are reduced to a size where the receipt stays readable.
async function prepare(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.size <= 1024 * 1024) {
    if (!file.size || file.size > MAX_BYTES) throw new ApiError('INVALID_RECEIPT');
    return readAsDataUrl(file);
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new ApiError('INVALID_RECEIPT'));
      i.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.88);
  } finally { URL.revokeObjectURL(url); }
}

// Attaches the receipt to an order. With guestPhone, goes through the phone-based tracking (no account needed).
export async function sendReceipt(order: Order, file: File, guestPhone?: string): Promise<Order> {
  const body = { dataUrl: await prepare(file), name: file.name };
  const result = guestPhone
    ? await api<{ order: Order }>('/orders/track/receipt', { ...body, orderNumber: order.orderNumber, phone: guestPhone }, 'POST', 60000)
    : await api<{ order: Order }>('/orders/' + encodeURIComponent(order.orderNumber) + '/receipt', body, 'PUT', 60000);
  return result.order;
}

// The date changes with each new file, so a replaced receipt is never shown from the browser's memory.
const receiptUrl = (order: Order) => '/api/orders/' + encodeURIComponent(order.orderNumber) + '/receipt?v=' + encodeURIComponent(order.receipt?.uploadedAt || '');

// File picker of the checkout: the file is only sent once the order exists.
export function ReceiptField({ file, onChange }: { file: File | null; onChange: (file: File | null) => void }) {
  const s = useShop();
  const id = useId();
  const [preview, setPreview] = useState('');
  function pick(next: File | null) {
    if (next && (!ACCEPT.split(',').includes(next.type) || (next.type === 'application/pdf' && next.size > MAX_BYTES))) {
      s.setToast(s.t('INVALID_RECEIPT'));
      return;
    }
    setPreview(next?.type.startsWith('image/') ? URL.createObjectURL(next) : '');
    onChange(next);
  }
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return <div className="receipt-field">
    <strong id={id + 'label'}>{s.t('receiptLabel')}</strong>
    <div className={file ? 'receipt-drop filled' : 'receipt-drop'}>
      {file && (preview ? <img src={preview} alt="" width="52" height="52" /> : <FileText size={26} aria-hidden="true" />)}
      {file && <span className="receipt-name"><bdi>{file.name}</bdi></span>}
      <label className="button secondary receipt-pick">
        <Paperclip size={16} aria-hidden="true" />{s.t(file ? 'receiptChange' : 'receiptAdd')}
        <input type="file" className="sr-only" accept={ACCEPT} aria-describedby={id + 'hint'} onChange={e => { const next = e.target.files?.[0]; e.target.value = ''; if (next) pick(next); }} />
      </label>
      {file && <button type="button" className="icon-button" aria-label={s.t('remove') + ': ' + file.name} onClick={() => pick(null)}><X size={17} /></button>}
    </div>
    <small id={id + 'hint'}>{s.t('receiptHint')}</small>
  </div>;
}

// Link that opens the attached receipt in a new tab.
export function ReceiptLink({ order }: { order: Order }) {
  const s = useShop();
  if (!order.receipt) return null;
  return <a className="text-link receipt-link" href={receiptUrl(order)} target="_blank" rel="noopener noreferrer"><ReceiptText size={15} aria-hidden="true" />{s.t('receiptOpen')}</a>;
}

// Adds or replaces the receipt of an order that is still waiting for its payment.
export function ReceiptUpload({ order, guestPhone, onUpdate }: { order: Order; guestPhone?: string; onUpdate: (order: Order) => void }) {
  const s = useShop();
  const [busy, setBusy] = useState(false);
  const open = order.paymentStatus !== 'paid' && order.status !== 'cancelled';
  async function send(file?: File) {
    if (!file) return;
    setBusy(true);
    try { onUpdate(await sendReceipt(order, file, guestPhone)); s.setToast(s.t('receiptSaved')); }
    catch (err) { s.setToast(s.errorText(err)); }
    finally { setBusy(false); }
  }
  if (!open) return null;
  return <div className="receipt-field">
    <strong>{s.t(order.receipt ? 'receiptAttached' : 'receiptLabel')}</strong>
    <div className={order.receipt ? 'receipt-drop filled' : 'receipt-drop'}>
      {order.receipt && !guestPhone && <ReceiptLink order={order} />}
      <label className="button secondary receipt-pick" aria-disabled={busy}>
        <Paperclip size={16} aria-hidden="true" />{s.t(busy ? 'working' : order.receipt ? 'receiptChange' : 'receiptAdd')}
        <input type="file" className="sr-only" accept={ACCEPT} disabled={busy} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; send(file); }} />
      </label>
    </div>
    <small>{s.t('receiptFormats')}</small>
  </div>;
}

// Receipt on an order card of the admin panel: a preview that opens full size, or a clear "none" when it is missing.
export function AdminReceipt({ order }: { order: Order }) {
  const s = useShop();
  if (!order.receipt) return order.paymentStatus === 'paid' || order.paymentMethod === 'online' || order.cryptoPayment ? null
    : <p className="admin-receipt none"><Paperclip size={15} aria-hidden="true" />{s.t('admNoReceipt')}</p>;
  return <a className="admin-receipt" href={receiptUrl(order)} target="_blank" rel="noopener noreferrer">
    {order.receipt.mime.startsWith('image/') ? <img src={receiptUrl(order)} alt="" width="64" height="64" loading="lazy" /> : <FileText size={30} aria-hidden="true" />}
    <span><strong>{s.t('receiptOpen')}</strong>{order.receipt.name && <small><bdi>{order.receipt.name}</bdi></small>}</span>
  </a>;
}
