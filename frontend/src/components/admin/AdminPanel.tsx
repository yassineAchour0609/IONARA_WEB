'use client';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, Check, CheckCircle2, FileUp, Info, Lock, RotateCcw, Truck, Sparkles, Gift, MessageCircle, Plus, Pencil, Trash2, Upload, Eye, EyeOff, Search, KeyRound, Users, Package, Settings, Receipt, ShieldCheck, Tag, X } from 'lucide-react';
import { RegionFlag } from '../RegionFlag';
import { REGION_PRESETS } from '@/lib/regions';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import type { MessageKey } from '@/i18n';
import type { AccountStock, AdminUser, CurrencyCode, Order, Product, StockAccount } from '@/types';
import { AdminReceipt } from '../OrderReceipt';
import { needsSending } from '../OrderSend';
import { useWarrantyText, WarrantyBadge } from '../Warranty';
import { coverSrc } from '@/lib/covers';
import { fromLocalInput, toLocalInput } from '@/lib/dates';
import { salePreview } from '@/lib/sale';
import { stockVariants, variantLabel } from '@/lib/variants';
import { PromoCodesTab } from './PromoCodesTab';

type Tab = 'orders' | 'products' | 'promos' | 'accounts' | 'users' | 'settings' | 'security';
const TABS: [Tab, MessageKey, typeof Receipt][] = [['orders', 'admTabOrders', Receipt], ['products', 'admTabProducts', Package], ['promos', 'admTabPromos', Tag], ['accounts', 'admTabAccounts', KeyRound], ['users', 'admTabUsers', Users], ['settings', 'admTabSettings', Settings], ['security', 'admTabSecurity', ShieldCheck]];
const CATEGORIES = ['steam', 'preorder', 'nouveautes', 'passes', 'currencies', 'giftcards'] as const;
const ACCOUNT_FIELDS: [string, MessageKey][] = [['', 'admFieldNone'], ['consoleId', 'playerField_consoleId'], ['eaId', 'playerField_eaId'], ['microsoftEmail', 'playerField_microsoftEmail'], ['riotId', 'playerField_riotId'], ['giftRecipient', 'playerField_giftRecipient']];

export function AdminPage() {
  const s = useShop();
  const [tab, setTab] = useState<Tab>('orders');
  // Product picked from the Products tab ("Stock comptes" column): opens the stock tab on that product.
  const [accountsFor, setAccountsFor] = useState('');
  // Amount and region missing for an order ("amount:region"), preselected in the stock tab.
  const [variantFor, setVariantFor] = useState('');
  // Re-reads the session on arrival, so a role granted since sign-in (ADMIN_EMAILS, Clients tab) applies at once.
  const { refreshUser } = s;
  useEffect(() => { refreshUser(); }, [refreshUser]);
  return <section className="container section admin-page">
    <div className="page-heading">
      <h1>{s.t('adminTitle')}</h1>
      <p>{s.t('adminDesc')}</p>
    </div>
    {!s.user ? <div className="empty-state">
      <p>{s.t('admSignIn')}</p>
      <button className="button primary" onClick={() => s.openAuth()}>{s.t('login')}</button>
    </div> : s.user.role !== 'admin' ? <div className="empty-state">
      <ShieldCheck size={40} className="accent" />
      <h2>{s.t('admForbiddenTitle')}</h2>
      <p className="muted">{s.t('admForbiddenText')}</p>
    </div> : <>
      <div className="category-tabs admin-tabs" role="tablist">
        {TABS.map(([key, label, Icon]) => <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => { setAccountsFor(''); setVariantFor(''); setTab(key); }}><Icon size={15} />{s.t(label)}</button>)}
      </div>
      {tab === 'orders' && <OrdersTab onAddAccounts={(slug, variant) => { setAccountsFor(slug); setVariantFor(variant); setTab('accounts'); }} />}
      {tab === 'products' && <ProductsTab onManageAccounts={slug => { setAccountsFor(slug); setTab('accounts'); }} />}
      {tab === 'promos' && <PromoCodesTab />}
      {tab === 'accounts' && <AccountsTab key={accountsFor + variantFor} initialProduct={accountsFor} initialVariant={variantFor} />}
      {tab === 'users' && <UsersTab />}
      {tab === 'settings' && <SettingsTab />}
      {tab === 'security' && <SecurityTab />}
    </>}
  </section>;
}

/* ---------------- Orders ---------------- */
type OrderPatch = { status?: string; paymentStatus?: string };

// Received → Paid → Delivered: one next step at a time. "Delivered" stays locked until the order is paid and
// the stock covers it (the server refuses it too), and the line above the buttons says what to do next.
function OrderWorkflow({ order, busy, onUpdate, onAddAccounts, children }: { order: Order; busy: boolean; onUpdate: (patch: OrderPatch) => void; onAddAccounts: (slug: string, variant: string) => void; children: ReactNode }) {
  const s = useShop();
  const paid = order.paymentStatus === 'paid';
  const delivered = order.status === 'delivered';
  const cancelled = order.status === 'cancelled';
  const pending = order.pendingDelivery || [];
  const short = pending.filter(l => !l.manual && l.available < l.needed);
  const manual = pending.filter(l => l.manual);
  const open = !delivered && !cancelled;
  const stockNote = s.t('admHintNoStock').replace('{items}', () => short.map(l => s.t('admStockCount').replace('{available}', String(l.available)).replace('{needed}', String(l.needed)).replace('{title}', () => l.title)).join(', '));
  const manualNote = s.t('admHintManual').replace('{items}', () => manual.map(l => l.title).join(', '));
  const hint = cancelled ? s.t('admHintCancelled') : delivered ? '' : !paid ? s.t('admHintUnpaid') : short.length ? '' : manual.length ? manualNote : s.t(pending.length ? 'admHintReady' : 'admHintHandedOver');
  const hintId = 'order-hint-' + order.orderNumber;
  const steps: [MessageKey, boolean][] = [['admStepReceived', true], ['admStepPaid', paid], ['admStepDelivered', delivered]];
  const canDeliver = paid && !short.length;
  return <>
    {!cancelled && <ol className="order-flow" aria-label={s.t('admOrderProgress')}>
      {steps.map(([label, done], i) => <li key={label} className={done ? 'done' : ''} aria-current={!done && steps[i - 1][1] ? 'step' : undefined}><span className="admin-step-dot">{done ? <Check size={13} /> : i + 1}</span>{s.t(label)}</li>)}
    </ol>}
    <div id={hintId} className="admin-order-hints">
      {hint && <p className="admin-order-hint"><Info size={16} /><span>{hint}</span></p>}
      {open && !!short.length && <p className="admin-order-hint warn"><AlertTriangle size={16} /><span>{stockNote}</span></p>}
    </div>
    <div className="button-row">
      {open && !paid && <button type="button" className="button primary" disabled={busy} onClick={() => onUpdate({ paymentStatus: 'paid', status: 'processing' })}><CheckCircle2 size={16} />{s.t('adminMarkPaid')}</button>}
      {open && <button type="button" className={canDeliver ? 'button primary' : 'button secondary'} disabled={busy || !canDeliver} aria-describedby={hintId} onClick={() => onUpdate({ status: 'delivered' })}>{canDeliver ? <Truck size={16} /> : <Lock size={16} />}{s.t('adminMarkDelivered')}</button>}
      {open && !!short.length && <button type="button" className={paid ? 'button primary' : 'button secondary'} disabled={busy} onClick={() => onAddAccounts(short[0].slug, short[0].planId || short[0].region ? `${short[0].planId || ''}:${short[0].region || ''}` : '')}><Plus size={16} />{s.t('admAddAccounts')}</button>}
      {cancelled && <button type="button" className="button primary" disabled={busy} onClick={() => onUpdate({ status: paid ? 'processing' : 'pending_confirmation' })}><RotateCcw size={16} />{s.t('admReopen')}</button>}
      {!cancelled && <button type="button" className="button secondary" disabled={busy} onClick={() => onUpdate({ status: 'cancelled' })}>{s.t('adminMarkCancelled')}</button>}
      {children}
    </div>
  </>;
}

function OrdersTab({ onAddAccounts }: { onAddAccounts: (slug: string, variant: string) => void }) {
  const s = useShop();
  const warrantyText = useWarrantyText();
  const [orders, setOrders] = useState<Order[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [busyId, setBusyId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  const load = useCallback(() => api<{ orders: Order[] }>('/orders?scope=all').then(d => setOrders(d.orders || [])).catch(err => s.setToast(s.errorText(err))), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  async function updateOrder(orderNumber: string, patch: OrderPatch) {
    setBusyId(orderNumber);
    try {
      await api('/orders/' + encodeURIComponent(orderNumber), patch, 'PATCH');
      s.refreshCatalog();
      s.setToast(s.t('admSaved'));
    } catch (err) { s.setToast(s.errorText(err)); }
    // Reloads every order: accounts handed over here are no longer available for the others.
    await load();
    setBusyId('');
  }

  async function removeOrder(orderNumber: string) {
    if (confirmDelete !== orderNumber) { setConfirmDelete(orderNumber); return; }
    setBusyId(orderNumber);
    try {
      await api('/orders/' + encodeURIComponent(orderNumber), undefined, 'DELETE');
      setOrders(old => old.filter(o => o.orderNumber !== orderNumber));
      setConfirmDelete('');
      s.refreshCatalog();
      s.setToast(s.t('admDeleted'));
    } catch (err) { s.setToast(s.errorText(err)); }
    finally { setBusyId(''); }
  }

  const visible = orders.filter(o => statusFilter === 'all' || (statusFilter === 'unsent' ? needsSending(o) : o.status === statusFilter));
  const pending = orders.filter(o => o.status === 'pending_confirmation').length;
  const confirmed = orders.filter(o => o.paymentStatus === 'paid' || o.status === 'delivered').length;
  const revenue = orders.filter(o => (o.paymentStatus === 'paid' || o.status === 'delivered') && o.currency === 'TND').reduce((sum, o) => sum + (o.total || 0), 0);
  return <>
    <div className="admin-kpis">
      <div className="service-card"><span>{s.t('adminTotalOrders')}</span><h2>{orders.length}</h2></div>
      <div className="service-card"><span>{s.t('adminPending')}</span><h2>{pending}</h2></div>
      <div className="service-card"><span>{s.t('adminDelivered')}</span><h2>{confirmed}</h2></div>
      <div className="service-card"><span>{s.t('adminRevenue')}</span><h2>{s.formatPrice(revenue, 'TND')}</h2></div>
    </div>
    <div className="category-tabs">
      {(['all', 'unsent', 'pending_confirmation', 'processing', 'delivered', 'cancelled'] as const).map(st => <button key={st} className={statusFilter === st ? 'active' : ''} onClick={() => setStatusFilter(st)}>{st === 'all' ? s.t('all') : st === 'unsent' ? s.t('admUnsentTab') + ' (' + orders.filter(needsSending).length + ')' : s.t(('status_' + st) as MessageKey)}</button>)}
    </div>
    <div className="form-stack">
      {visible.map(ord => {
        const clientWa = ord.customer?.phone ? 'https://wa.me/' + ord.customer.phone.replace(/^\+/, '') + '?text=' + encodeURIComponent(`Bonjour ${ord.customer.name}, concernant votre commande IONARA ${ord.orderNumber} :`) : '';
        const busy = busyId === ord.orderNumber;
        return <article key={ord.orderNumber} className="service-card admin-order-card">
          <div className="section-heading">
            <div>
              <strong className="order-reference" dir="ltr">{ord.orderNumber}</strong>
              <p className="muted">{ord.customer?.name} · <span dir="ltr">{ord.customer?.phone}</span> · {ord.customer?.email}</p>
            </div>
            <div className="product-social-row">
              <span className={ord.paymentStatus === 'paid' ? 'stock-pill' : 'sold-pill'}>{ord.paymentStatus === 'paid' ? s.t('admPaid') : s.t('admUnpaid')}</span>
              <span className="payment-badge">{s.t(('status_' + ord.status) as MessageKey)}</span>
            </div>
          </div>
          <ul>{ord.items.map(i => <li key={i.productId}>{i.title} × {i.quantity} ({s.formatPrice(i.price, ord.currency)})</li>)}</ul>
          <div className="admin-meta-grid">
            <span><strong>{s.t('paymentMethod')}:</strong> {ord.paymentMethod}</span>
            <span><strong>{s.t('total')}:</strong> {s.formatPrice(ord.total, ord.currency)}{ord.paymentFee ? ` (${s.t('ooredooFee')}: +${s.formatPrice(ord.paymentFee, ord.currency)})` : ''}</span>
            {ord.playerAccount && <span><strong>{s.t('playerFieldLabel')}:</strong> {ord.playerAccount}</span>}
            {ord.paymentProof && <span><strong>{s.t('paymentProofLabel')}:</strong> {ord.paymentProof}</span>}
            {ord.isGift && <span><Gift size={14} /> <strong>{s.t('giftRecipientLabel')}:</strong> {ord.giftRecipientName} {ord.giftMessage ? `("${ord.giftMessage}")` : ''}</span>}
            {ord.notes && <span><strong>{s.t('orderNotes')}:</strong> {ord.notes}</span>}
          </div>
          <AdminReceipt order={ord} />
          {needsSending(ord) && <p className="admin-order-hint warn"><AlertTriangle size={16} /><span>{s.t('admUnsentHint')}</span></p>}
          {!!ord.deliveredAccounts?.length && <div className="admin-delivered"><KeyRound size={14} /> <strong>{s.t('deliveredAccountsTitle')}:</strong> {ord.deliveredAccounts.map(a => a.login + (a.warranty ? ` (${warrantyText(a.warranty).short})` : '')).join(', ')}</div>}
          <OrderWorkflow order={ord} busy={busy} onUpdate={patch => updateOrder(ord.orderNumber, patch)} onAddAccounts={onAddAccounts}>
            {clientWa && <a className="button secondary" href={clientWa} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} />WhatsApp</a>}
            <button type="button" className={confirmDelete === ord.orderNumber ? 'button danger' : 'button secondary'} disabled={busy} onClick={() => removeOrder(ord.orderNumber)} onBlur={() => confirmDelete === ord.orderNumber && setConfirmDelete('')}><Trash2 size={16} />{confirmDelete === ord.orderNumber ? s.t('admConfirmDelete') : s.t('admDelete')}</button>
          </OrderWorkflow>
        </article>;
      })}
      {!visible.length && <div className="empty-state"><p>{s.t('noResults')}</p></div>}
    </div>
  </>;
}

/* ---------------- Products ---------------- */
type PriceInput = Record<CurrencyCode, string>;
type PlanInput = { id: string; label: string; prices: PriceInput; region: string };
type RegionInput = { id: string; label: string; flag: string };
type ProductInput = {
  slug: string; title: string; image: string; platform: string; category: string; description: string;
  featured: boolean; inStock: boolean; active: boolean; codeDelivery: boolean; accountField: string; trailerUrl: string;
  prices: PriceInput; keyGames: string; library: string; plans: PlanInput[]; regions: RegionInput[]; defaultPlan: string; defaultRegion: string;
  position: string; warrantyDays: string; specs?: Product['specs']; salePercent: string; saleEndsAt: string;
};
const priceText = (p?: Record<CurrencyCode, number | null>): PriceInput => ({ TND: p?.TND == null ? '' : String(p.TND), EUR: p?.EUR == null ? '' : String(p.EUR), USD: p?.USD == null ? '' : String(p.USD) });
const priceValue = (p: PriceInput) => ({ TND: p.TND === '' ? null : Number(p.TND), EUR: p.EUR === '' ? null : Number(p.EUR), USD: p.USD === '' ? null : Number(p.USD) });
const slugify = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
const saleRunning = (sale?: Product['sale']) => Boolean(sale) && (!sale!.endsAt || new Date(sale!.endsAt).getTime() > Date.now());
const optionalNumber = (v: string) => v.trim() === '' ? undefined : Number(v);

function toInput(p?: Product): ProductInput {
  return {
    slug: p?.slug || '', title: p?.title || '', image: p?.image || '', platform: p?.platform || '', category: p?.category || 'steam',
    description: p?.description || '', featured: Boolean(p?.featured), inStock: p ? p.inStock : true, active: p ? p.active !== false : true, codeDelivery: Boolean(p?.codeDelivery),
    accountField: p?.accountField === 'steamOffline' ? '' : p?.accountField || '', trailerUrl: p?.trailerUrl || '', prices: priceText(p?.prices), keyGames: (p?.keyGames || []).join('\n'),
    plans: (p?.plans || []).map(pl => ({ id: pl.id, label: pl.label, prices: priceText(pl.prices), region: pl.region || '' })),
    regions: (p?.regions || []).map(r => ({ id: r.id, label: r.label, flag: r.flag || '' })),
    defaultPlan: p?.defaultPlan || '', defaultRegion: p?.defaultRegion || '',
    library: (p?.library || []).join('\n'),
    position: p?.position == null ? '' : String(p.position), warrantyDays: p?.warrantyDays == null ? '' : String(p.warrantyDays), specs: p?.specs,
    salePercent: p?.sale ? String(p.sale.percent) : '', saleEndsAt: toLocalInput(p?.sale?.endsAt),
  };
}
function toPayload(f: ProductInput) {
  return {
    slug: f.slug, title: f.title, image: f.image, platform: f.platform, category: f.category, description: f.description,
    featured: f.featured, inStock: f.inStock, active: f.active, codeDelivery: f.codeDelivery, accountField: f.accountField, trailerUrl: f.trailerUrl,
    prices: priceValue(f.prices), keyGames: f.keyGames.split('\n').map(v => v.trim()).filter(Boolean),
    plans: f.plans.map(pl => ({ id: pl.id.trim(), label: pl.label.trim(), prices: priceValue(pl.prices), region: pl.region })),
    regions: f.regions.map(r => ({ id: r.id.trim(), label: r.label.trim(), flag: r.flag.trim() })),
    defaultPlan: f.defaultPlan, defaultRegion: f.defaultRegion,
    library: f.library.split('\n').map(v => v.trim()).filter(Boolean), position: optionalNumber(f.position), warrantyDays: optionalNumber(f.warrantyDays),
    specs: f.specs,
    sale: f.salePercent ? { percent: Number(f.salePercent), endsAt: fromLocalInput(f.saleEndsAt) } : null,
  };
}

function ProductsTab({ onManageAccounts }: { onManageAccounts: (slug: string) => void }) {
  const s = useShop();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  // Product read from an imported document: opens in the form as a new product, with the analysis summary.
  const [draft, setDraft] = useState<{ product: Product; report: ImportReport } | null>(null);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [confirmDelete, setConfirmDelete] = useState('');
  const load = useCallback(() => api<{ products: Product[] }>('/admin/products').then(d => setProducts(d.products)).catch(err => s.setToast(s.errorText(err))), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  async function quickUpdate(p: Product, patch: Partial<Product>) {
    try {
      await api('/admin/products/' + encodeURIComponent(p.slug), toPayload(toInput({ ...p, ...patch })), 'PUT');
      await load(); s.refreshCatalog(); s.setToast(s.t('admSaved'));
    } catch (err) { s.setToast(s.errorText(err)); }
  }
  async function remove(p: Product) {
    if (confirmDelete !== p.slug) { setConfirmDelete(p.slug); return; }
    try {
      await api('/admin/products/' + encodeURIComponent(p.slug), undefined, 'DELETE');
      setConfirmDelete(''); await load(); s.refreshCatalog(); s.setToast(s.t('admDeleted'));
    } catch (err) { s.setToast(s.errorText(err)); }
  }

  async function importDocument(file?: File) {
    if (!file) return;
    setImporting(true);
    try {
      const data = await fileToBase64(file);
      const res = await api<{ product: Product; report: ImportReport }>('/admin/products/import', { fileName: file.name, data });
      setDraft(res);
    } catch (err) { s.setToast(s.errorText(err)); }
    finally { setImporting(false); }
  }

  if (draft) return <ProductForm draft={draft.product} report={draft.report} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); load(); s.refreshCatalog(); }} />;
  if (editing) return <ProductForm product={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); s.refreshCatalog(); }} />;
  const q = search.trim().toLowerCase();
  const visible = (products || []).filter(p => (category === 'all' || p.category === category) && (p.title + ' ' + p.slug + ' ' + p.platform).toLowerCase().includes(q));
  return <>
    <div className="admin-toolbar">
      <label className="search-field"><Search size={18} /><input aria-label={s.t('search')} placeholder={s.t('search')} value={search} onChange={e => setSearch(e.target.value)} /></label>
      <select aria-label={s.t('categories')} value={category} onChange={e => setCategory(e.target.value)}>
        <option value="all">{s.t('all')}</option>
        {CATEGORIES.map(c => <option key={c} value={c}>{s.t(c)}</option>)}
      </select>
      <label className={'button secondary admin-upload' + (importing ? ' is-busy' : '')} title={s.t('admImportHint')}>
        <FileUp size={17} />{importing ? s.t('admImporting') : s.t('admImportDoc')}
        <input type="file" hidden disabled={importing} accept=".docx,.pdf,.xlsx,.ods,.odt,.csv,.tsv,.txt,.md,.json,.rtf,.html,.htm,text/*,application/pdf" onChange={e => { importDocument(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      <button type="button" className="button primary" onClick={() => setEditing('new')}><Plus size={17} />{s.t('admNewProduct')}</button>
    </div>
    <p className="muted small admin-import-hint"><Sparkles size={14} aria-hidden="true" /> {s.t('admImportHint')}</p>
    {products === null ? <p className="muted">{s.t('admLoading')}</p> : <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>{s.t('admProduct')}</th><th>{s.t('admCategory')}</th><th>{s.t('admPriceTnd')}</th><th>{s.t('admStock')}</th><th>{s.t('admStatus')}</th><th><span className="sr-only">{s.t('admActions')}</span></th></tr></thead>
      <tbody>{visible.map(p => <tr key={p.slug} className={p.active === false ? 'is-hidden' : ''}>
        <td><div className="admin-product-cell"><img src={coverSrc(p.image)} alt="" width="36" height="45" /><div><strong>{p.title}</strong><small dir="ltr">{p.slug} · {p.platform}</small></div></div></td>
        <td>{s.t(p.category as MessageKey)}</td>
        <td>{p.plans?.length ? <small>{p.plans.length} {s.t('admPlansCount')}</small> : s.formatPrice(p.prices.TND, 'TND')}{saleRunning(p.sale) && <small><span className="sale-pill" dir="ltr">−{p.sale!.percent} %</span></small>}</td>
        <td>{p.accountStock && (p.accountStock.available + p.accountStock.delivered) > 0
          ? <button type="button" className={p.accountStock.available ? 'stock-pill' : 'sold-pill'} title={s.t('admAddAccounts')} onClick={() => onManageAccounts(p.slug)}>{p.accountStock.available} {s.t('admAvailableShort')} <Plus size={12} /></button>
          : <button type="button" className="sold-pill" title={s.t('admAddAccounts')} onClick={() => onManageAccounts(p.slug)}><Plus size={12} />{s.t('admAddStock')}</button>}</td>
        <td><div className="admin-pills">
          <button type="button" className={p.active === false ? 'sold-pill' : 'stock-pill'} onClick={() => quickUpdate(p, { active: p.active === false })}>{p.active === false ? <><EyeOff size={12} />{s.t('admHidden')}</> : <><Eye size={12} />{s.t('admVisible')}</>}</button>
          <button type="button" className={p.inStock ? 'stock-pill' : 'sold-pill'} onClick={() => quickUpdate(p, { inStock: !p.inStock })}>{p.inStock ? s.t('admInStock') : s.t('admOutOfStock')}</button>
          {p.featured && <span className="sold-pill">★ {s.t('admFeatured')}</span>}
        </div></td>
        <td><div className="admin-row-actions">
          <button type="button" className="icon-button" aria-label={s.t('admEdit')} title={s.t('admEdit')} onClick={() => setEditing(p)}><Pencil size={16} /></button>
          <button type="button" className={confirmDelete === p.slug ? 'button danger small' : 'icon-button'} aria-label={s.t('admDelete')} title={s.t('admDelete')} onClick={() => remove(p)}>{confirmDelete === p.slug ? s.t('admConfirmDelete') : <Trash2 size={16} />}</button>
        </div></td>
      </tr>)}</tbody>
    </table>{!visible.length && <div className="empty-state"><p>{s.t('noResults')}</p></div>}</div>}
  </>;
}

type ImportReport = { games: number; priceFound: boolean; titleFound: boolean; highlights: number; platform: string; autoCover: boolean };

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

const isAutoCover = (image: string) => /^\/api\/products\/[a-z0-9-]+\/cover\.svg$/.test(image);

async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL('image/webp', 0.86);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

function PriceFields({ value, onChange, prefix }: { value: PriceInput; onChange: (v: PriceInput) => void; prefix: string }) {
  const { onlinePayment } = useShop();
  return <>{onlinePayment.currencies.map(c => <label key={c}><span>{prefix} {c}</span><input type="number" min="0" step="0.001" inputMode="decimal" value={value[c]} onChange={e => onChange({ ...value, [c]: e.target.value })} /></label>)}</>;
}

// Percentage off the normal price, with an optional end date (flash sale). Shows what the customer will see.
function SaleFields({ f, onChange }: { f: ProductInput; onChange: (patch: Partial<ProductInput>) => void }) {
  const s = useShop();
  const percent = Number(f.salePercent);
  const valid = Number.isInteger(percent) && percent >= 1 && percent <= 90;
  const examples = (f.plans.length ? f.plans.map(pl => ({ label: pl.label, price: Number(pl.prices.TND) })) : [{ label: '', price: Number(f.prices.TND) }]).filter(e => e.price > 0);
  const [openedAt] = useState(() => Date.now());
  const ended = Boolean(f.saleEndsAt) && new Date(f.saleEndsAt).getTime() <= openedAt;
  return <fieldset className="span-3 admin-fieldset">
    <legend>{s.t('admSale')}</legend>
    <p className="muted small">{s.t('admSaleHint')}</p>
    <div className="admin-sale-fields">
      <label><span>{s.t('admSalePercent')}</span><input type="number" min="1" max="90" step="1" inputMode="numeric" required={Boolean(f.saleEndsAt)} value={f.salePercent} onChange={e => onChange({ salePercent: e.target.value })} /></label>
      <label><span>{s.t('admSaleEnd')}</span><input type="datetime-local" value={f.saleEndsAt} onChange={e => onChange({ saleEndsAt: e.target.value })} /></label>
      {(f.salePercent || f.saleEndsAt) && <button type="button" className="button secondary" onClick={() => onChange({ salePercent: '', saleEndsAt: '' })}><X size={15} />{s.t('admSaleRemove')}</button>}
    </div>
    {valid && !ended && examples.length > 0 && <ul className="admin-sale-preview">{examples.map((e, i) => <li key={i}>{e.label && <span>{e.label}</span>}<del className="strike-price">{s.formatPrice(e.price, 'TND')}</del><strong>{s.formatPrice(salePreview(e.price, percent), 'TND')}</strong></li>)}</ul>}
    {ended && <p className="admin-order-hint warn"><AlertTriangle size={16} /><span>{s.t('admSaleEnded')}</span></p>}
  </fieldset>;
}

function ProductForm({ product, draft, report, onClose, onSaved }: { product?: Product; draft?: Product; report?: ImportReport; onClose: () => void; onSaved: () => void }) {
  const s = useShop();
  const [f, setF] = useState<ProductInput>(() => toInput(product || draft));
  const [slugTouched, setSlugTouched] = useState(Boolean(product || draft));
  const libraryCount = f.library.split('\n').filter(l => l.trim()).length;
  // Preview of the generated cover while the product is not saved yet.
  const [coverPreview, setCoverPreview] = useState('');
  const keyGamesList = f.keyGames;
  useEffect(() => {
    if (!isAutoCover(f.image)) return;
    const timer = setTimeout(() => {
      api<{ dataUrl: string }>('/admin/products/cover-preview', { title: f.title, platform: f.platform, count: libraryCount, keyGames: keyGamesList.split('\n').map(v => v.trim()).filter(Boolean).slice(0, 14) })
        .then(d => setCoverPreview(d.dataUrl)).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [f.image, f.title, f.platform, libraryCount, keyGamesList]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => setF(old => ({ ...old, [key]: value }));
  const platforms = useMemo(() => [...new Set(s.catalog.map(p => p.platform))], [s.catalog]);

  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await compressImage(file);
      const { url } = await api<{ url: string }>('/admin/images', { dataUrl });
      set('image', url);
    } catch (err) { s.setToast(s.errorText(err)); }
    finally { setUploading(false); }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (product) await api('/admin/products/' + encodeURIComponent(product.slug), toPayload(f), 'PUT');
      else await api('/admin/products', toPayload(f));
      s.setToast(s.t('admSaved'));
      onSaved();
    } catch (err) { setError(s.errorText(err)); }
    finally { setBusy(false); }
  }

  return <form className="admin-form service-card" onSubmit={submit}>
    <div className="section-heading"><h2>{product ? s.t('admEditProduct') : s.t('admNewProduct')}</h2><button type="button" className="icon-button" aria-label={s.t('close')} onClick={onClose}><X size={20} /></button></div>
    {report && <div className="admin-import-report" role="status">
      <Sparkles size={18} aria-hidden="true" />
      <div>
        <strong>{s.t('admImportReport').replace('{games}', String(report.games))}</strong>
        <p>{report.priceFound ? s.t('admImportCheck') : s.t('admImportNoPrice')}</p>
      </div>
    </div>}
    <div className="admin-form-grid">
      <label className="span-2"><span>{s.t('admTitle')}</span><input required minLength={2} maxLength={160} value={f.title} onChange={e => { set('title', e.target.value); if (!slugTouched) set('slug', slugify(e.target.value)); }} /></label>
      <label><span>{s.t('admSlug')}</span><input required dir="ltr" pattern="[a-z0-9]+(-[a-z0-9]+)*" disabled={Boolean(product)} value={f.slug} onChange={e => { setSlugTouched(true); set('slug', slugify(e.target.value)); }} /><small>{s.t('admSlugHint')}</small></label>
      <label><span>{s.t('admCategory')}</span><select value={f.category} onChange={e => set('category', e.target.value)}>{CATEGORIES.map(c => <option key={c} value={c}>{s.t(c)}</option>)}</select></label>
      <label><span>{s.t('platform')}</span><input required list="admin-platforms" maxLength={60} value={f.platform} onChange={e => set('platform', e.target.value)} /><datalist id="admin-platforms">{platforms.map(p => <option key={p} value={p} />)}</datalist></label>
      <label><span>{s.t('admAccountField')}</span><select value={f.accountField} onChange={e => set('accountField', e.target.value)}>{ACCOUNT_FIELDS.map(([v, k]) => <option key={v} value={v}>{s.t(k)}</option>)}</select></label>

      <div className="span-3 admin-image-field">
        {f.image && <img src={isAutoCover(f.image) ? coverPreview || coverSrc(f.image) : coverSrc(f.image)} alt="" width="80" height="100" />}
        <label className="grow"><span>{s.t('admImage')}</span><input required dir="ltr" value={f.image} placeholder="/assets/games/… ou https://…" onChange={e => set('image', e.target.value)} /></label>
        <label className="button secondary admin-upload"><Upload size={16} />{uploading ? s.t('admUploading') : s.t('admUpload')}<input type="file" accept="image/*" hidden onChange={e => upload(e.target.files?.[0])} /></label>
      </div>

      {isAutoCover(f.image) && <p className="span-3 muted small">{s.t('admAutoCover')}</p>}
      <label className="span-3"><span>{s.t('admDescription')}</span><textarea rows={5} maxLength={2000} value={f.description} placeholder={s.t('admDescriptionHint')} onChange={e => set('description', e.target.value)} /></label>

      {!f.plans.length && <PriceFields prefix={s.t('admPrice')} value={f.prices} onChange={v => set('prices', v)} />}
      <label><span>{s.t('admWarrantyDays')}</span><input type="number" min="0" max="3650" step="1" inputMode="numeric" value={f.warrantyDays} onChange={e => set('warrantyDays', e.target.value)} /><small>{s.t('admWarrantyProductHint')}</small></label>
      <SaleFields f={f} onChange={patch => setF(old => ({ ...old, ...patch }))} />
      <div className="span-3 admin-checks">
        <label className="terms-check"><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)} />{s.t('admVisibleLong')}</label>
        <label className="terms-check"><input type="checkbox" checked={f.inStock} onChange={e => set('inStock', e.target.checked)} />{s.t('admInStock')}</label>
        <label className="terms-check"><input type="checkbox" checked={f.featured} onChange={e => set('featured', e.target.checked)} />{s.t('admFeaturedLong')}</label>
        <label className="terms-check"><input type="checkbox" checked={f.codeDelivery} onChange={e => set('codeDelivery', e.target.checked)} />{s.t('admCodeDelivery')}</label>
      </div>

      <label className="span-3"><span>{s.t('admLibrary')} · {s.t('admLibraryCount').replace('{n}', String(libraryCount))}</span><textarea rows={libraryCount ? 8 : 3} value={f.library} onChange={e => set('library', e.target.value)} /></label>

      <fieldset className="span-3 admin-fieldset">
        <legend>{s.t('admPlans')}</legend>
        <p className="muted small">{s.t('admPlansHint')}</p>
        {f.plans.map((pl, i) => <div className={f.regions.length || pl.region ? 'admin-subrow with-region' : 'admin-subrow'} style={{ '--price-columns': s.onlinePayment.currencies.length } as CSSProperties} key={i}>
          <input aria-label={s.t('admPlanId')} placeholder={s.t('admPlanId')} dir="ltr" value={pl.id} onChange={e => set('plans', f.plans.map((x, j) => j === i ? { ...x, id: e.target.value } : x))} />
          <input aria-label={s.t('admPlanLabel')} placeholder={s.t('admPlanLabel')} value={pl.label} onChange={e => set('plans', f.plans.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
          {s.onlinePayment.currencies.map(c => <input key={c} type="number" min="0" step="0.001" aria-label={c} placeholder={c} value={pl.prices[c]} onChange={e => set('plans', f.plans.map((x, j) => j === i ? { ...x, prices: { ...x.prices, [c]: e.target.value } } : x))} />)}
          {(f.regions.length > 0 || pl.region) && <select aria-label={s.t('admPlanRegion')} value={pl.region} onChange={e => set('plans', f.plans.map((x, j) => j === i ? { ...x, region: e.target.value } : x))}>
            <option value="">{s.t('admAllRegions')}</option>
            {f.regions.filter(r => r.id).map((r, j) => <option key={j} value={r.id}>{r.label || r.id}</option>)}
            {pl.region && !f.regions.some(r => r.id === pl.region) && <option value={pl.region}>{pl.region} ?</option>}
          </select>}
          <button type="button" className="icon-button" aria-label={s.t('admDelete')} onClick={() => set('plans', f.plans.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
        </div>)}
        <button type="button" className="button secondary small" onClick={() => set('plans', [...f.plans, { id: '', label: '', prices: { TND: '', EUR: '', USD: '' }, region: '' }])}><Plus size={15} />{s.t('admAddPlan')}</button>
      </fieldset>

      <fieldset className="span-3 admin-fieldset">
        <legend>{s.t('admRegions')}</legend>
        <p className="muted small">{s.t('admRegionsHint')}</p>
        <div className="admin-region-presets">
          {REGION_PRESETS.filter(p => !f.regions.some(r => r.id === p.id)).map(p => <button type="button" className="button secondary small" key={p.id} onClick={() => set('regions', [...f.regions, { id: p.id, label: p.names.fr, flag: p.flag }])}><RegionFlag flag={p.flag} />{p.names[s.locale]}</button>)}
        </div>
        {f.regions.map((r, i) => <div className="admin-subrow regions" key={i}>
          <input aria-label={s.t('admPlanId')} placeholder={s.t('admPlanId')} dir="ltr" value={r.id} onChange={e => set('regions', f.regions.map((x, j) => j === i ? { ...x, id: e.target.value } : x))} />
          <input aria-label={s.t('admPlanLabel')} placeholder={s.t('admPlanLabel')} value={r.label} onChange={e => set('regions', f.regions.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
          <input aria-label={s.t('admFlag')} placeholder="🇺🇸" value={r.flag} onChange={e => set('regions', f.regions.map((x, j) => j === i ? { ...x, flag: e.target.value } : x))} />
          <button type="button" className="icon-button" aria-label={s.t('admDelete')} onClick={() => set('regions', f.regions.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
        </div>)}
        <button type="button" className="button secondary small" onClick={() => set('regions', [...f.regions, { id: '', label: '', flag: '' }])}><Plus size={15} />{s.t('admAddRegion')}</button>
      </fieldset>

      <details className="span-3 admin-more">
        <summary>{s.t('admMoreOptions')}</summary>
        <div className="admin-form-grid">
          <label className="span-3"><span>{s.t('admKeyGames')}</span><textarea rows={4} value={f.keyGames} onChange={e => set('keyGames', e.target.value)} /></label>
          <label className="span-2"><span>{s.t('admTrailer')}</span><input type="url" dir="ltr" value={f.trailerUrl} placeholder="https://…" onChange={e => set('trailerUrl', e.target.value)} /></label>
          <label><span>{s.t('admPosition')}</span><input type="number" min="0" value={f.position} onChange={e => set('position', e.target.value)} /></label>
        </div>
      </details>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="button-row">
      <button className="button primary" disabled={busy || uploading}><CheckCircle2 size={17} />{s.t('admSave')}</button>
      <button type="button" className="button secondary" onClick={onClose}>{s.t('admCancel')}</button>
    </div>
  </form>;
}

/* ---------------- Game accounts in stock ---------------- */
type AccountDraft = { login: string; secret: string; email: string; emailPassword: string; notes: string };
const emptyDraft = (): AccountDraft => ({ login: '', secret: '', email: '', emailPassword: '', notes: '' });

// Bulk lines: identifiant | mot de passe | e-mail | mot de passe e-mail | note, or identifiant:mot de passe, or a code alone.
// The older 3-column form (identifiant | mot de passe | note) still works when the third column is not an e-mail.
function parseAccounts(text: string): AccountDraft[] {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    if (!line.includes('|')) {
      const colon = line.indexOf(':');
      return { ...emptyDraft(), login: (colon < 0 ? line : line.slice(0, colon)).trim(), secret: colon < 0 ? '' : line.slice(colon + 1).trim() };
    }
    const parts = line.split('|').map(p => p.trim());
    if (parts.length === 3 && !parts[2].includes('@')) return { ...emptyDraft(), login: parts[0], secret: parts[1], notes: parts[2] };
    return { login: parts[0] || '', secret: parts[1] || '', email: parts[2] || '', emailPassword: parts[3] || '', notes: parts.slice(4).join(' | ') };
  }).filter(a => a.login);
}

// Games shown as cover tiles, so an admin recognises the right one at a glance.
function GamePicker({ products, stock, value, onChange }: { products: Product[]; stock: Record<string, { available: number }>; value: string; onChange: (slug: string) => void }) {
  const s = useShop();
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const visible = products.filter(p => (p.title + ' ' + p.slug + ' ' + p.platform).toLowerCase().includes(q));
  return <div className="admin-game-picker">
    {products.length > 8 && <label className="search-field"><Search size={16} /><input aria-label={s.t('search')} placeholder={s.t('search')} value={search} onChange={e => setSearch(e.target.value)} /></label>}
    <div className="admin-game-grid" role="radiogroup" aria-label={s.t('admLinkProduct')}>
      {visible.map(p => {
        const available = stock[p.slug]?.available || 0;
        const selected = value === p.slug;
        return <button key={p.slug} type="button" role="radio" aria-checked={selected} className={'admin-game-tile' + (selected ? ' is-selected' : '')} onClick={() => onChange(selected ? '' : p.slug)}>
          <img src={coverSrc(p.image)} alt="" width="64" height="80" />
          <span className="admin-game-info"><strong>{p.title}</strong><small>{p.platform}</small><span className={available ? 'stock-pill' : 'sold-pill'}>{available} {s.t('admAvailableShort')}</span></span>
          {selected && <CheckCircle2 size={18} className="admin-game-check" aria-hidden="true" />}
        </button>;
      })}
    </div>
    {!visible.length && <p className="muted small">{s.t('noResults')}</p>}
  </div>;
}

const variantIds = (value: string) => { const [planId = '', region = ''] = value.split(':'); return { planId, region }; };

// Amount of a code in the stock list. A code that does not say it (added before amounts were recorded, or whose
// amount was removed) is never delivered: the admin picks its amount here.
function StockVariant({ account, product, onAssign }: { account: StockAccount; product?: Product; onAssign: (value: string) => void }) {
  const s = useShop();
  const options = stockVariants(product, s.locale);
  if (account.status !== 'available' || !options.length || options.some(o => o.value === `${account.planId}:${account.region}`)) {
    const label = variantLabel(product, account.planId, account.region, s.locale);
    return label ? <small className="muted"><bdi>{label}</bdi></small> : null;
  }
  return <select className="admin-variant-missing" aria-label={s.t('admCodesFor')} value="" onChange={e => onAssign(e.target.value)}>
    <option value="">{s.t('admAmountMissing')}</option>
    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>;
}

function AccountsTab({ initialProduct = '', initialVariant = '' }: { initialProduct?: string; initialVariant?: string }) {
  const s = useShop();
  const [products, setProducts] = useState<Product[]>([]);
  const [product, setProductSlug] = useState(initialProduct);
  const [variant, setVariant] = useState(initialVariant);
  const setProduct = (slug: string) => { setProductSlug(slug); setVariant(''); };
  const [status, setStatus] = useState<'available' | 'delivered' | ''>('available');
  const [accounts, setAccounts] = useState<StockAccount[]>([]);
  const [stock, setStock] = useState<Record<string, AccountStock>>({});
  const [mode, setMode] = useState<'form' | 'bulk'>('form');
  const [drafts, setDrafts] = useState<AccountDraft[]>([emptyDraft()]);
  const [bulk, setBulk] = useState('');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string[]>([]);
  // Passwords are not in the list: each one is fetched on demand (and the reveal is logged by the server).
  const [revealed, setRevealed] = useState<Record<string, { secret: string; emailPassword: string }>>({});
  const [confirmDelete, setConfirmDelete] = useState('');
  useEffect(() => { api<{ products: Product[] }>('/admin/products').then(d => setProducts(d.products)).catch(err => s.setToast(s.errorText(err))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(() => {
    const q = new URLSearchParams();
    if (product) q.set('product', product);
    if (status) q.set('status', status);
    api<{ accounts: StockAccount[]; stock: typeof stock }>('/admin/accounts?' + q).then(d => { setAccounts(d.accounts); setStock(d.stock); }).catch(err => s.setToast(s.errorText(err)));
  }, [product, status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const parsed = mode === 'bulk' ? parseAccounts(bulk) : drafts.map(d => ({ ...d, login: d.login.trim() })).filter(d => d.login);
  const setDraft = (i: number, field: keyof AccountDraft, value: string) => setDrafts(old => old.map((d, j) => j === i ? { ...d, [field]: value } : d));
  async function toggleShown(id: string, key: string) {
    if (!shown.includes(key) && !revealed[id]) {
      try {
        const values = await api<{ secret: string; emailPassword: string }>(`/admin/accounts/${id}/reveal`, {});
        setRevealed(old => ({ ...old, [id]: values }));
      } catch (err) { s.setToast(s.errorText(err)); return; }
    }
    setShown(old => old.includes(key) ? old.filter(x => x !== key) : [...old, key]);
  }
  const hidden = (id: string, field: 'secret' | 'emailPassword', present: boolean | undefined) => {
    const key = id + ':' + field;
    return present ? <button type="button" className="link-button" onClick={() => toggleShown(id, key)}>{shown.includes(key) && revealed[id] ? <code>{revealed[id][field]}</code> : '••••••'}</button> : '—';
  };
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!product || !parsed.length || needsVariant) return;
    setBusy(true);
    try {
      const res = await api<{ added: number }>('/admin/accounts', { productSlug: product, ...variantIds(variant), accounts: parsed });
      setBulk(''); setDrafts([emptyDraft()]); load(); s.setToast(s.t('admAccountsAdded').replace('{n}', String(res.added)));
    } catch (err) { s.setToast(s.errorText(err)); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (confirmDelete !== id) { setConfirmDelete(id); return; }
    try { await api('/admin/accounts/' + id, undefined, 'DELETE'); setConfirmDelete(''); load(); s.setToast(s.t('admDeleted')); }
    catch (err) { s.setToast(s.errorText(err)); }
  }
  async function assignVariant(id: string, value: string) {
    try { await api('/admin/accounts/' + id, variantIds(value), 'PATCH'); load(); s.setToast(s.t('admSaved')); }
    catch (err) { s.setToast(s.errorText(err)); }
  }
  // Codes of a product sold in several amounts or regions say which one they are for.
  const variants = stockVariants(products.find(p => p.slug === product), s.locale);
  const needsVariant = !products.length || (variants.length > 0 && !variants.some(v => v.value === variant));
  const titleOf = (slug: string) => products.find(p => p.slug === slug)?.title || slug;
  const current = product ? stock[product] || { available: 0, delivered: 0 } : null;

  return <>
    <p className="notice">{s.t('admAccountsIntro')}</p>
    <div className="admin-toolbar">
      <select aria-label={s.t('admProduct')} value={product} onChange={e => setProduct(e.target.value)}>
        <option value="">{s.t('admAllProducts')}</option>
        {products.map(p => <option key={p.slug} value={p.slug}>{p.title} ({stock[p.slug]?.available || 0})</option>)}
      </select>
      <select aria-label={s.t('admStatus')} value={status} onChange={e => setStatus(e.target.value as typeof status)}>
        <option value="available">{s.t('admAvailable')}</option>
        <option value="delivered">{s.t('admDeliveredStatus')}</option>
        <option value="">{s.t('all')}</option>
      </select>
      {current && <span className="admin-stock-summary"><span className="stock-pill">{current.available} {s.t('admAvailableShort')}</span><span className="sold-pill">{current.delivered} {s.t('admDeliveredShort')}</span></span>}
    </div>
    <form className="service-card admin-form" onSubmit={add}>
      <h3>{s.t('admAddAccounts')}{product && <> — {titleOf(product)}</>}</h3>
      <div className="admin-field"><span>{s.t('admLinkProduct')}</span><GamePicker products={products} stock={stock} value={product} onChange={setProduct} /></div>
      {variants.length > 0 && <div className="admin-field">
        <span>{s.t('admCodesFor')} *</span>
        <div className="admin-variant-chips" role="radiogroup" aria-label={s.t('admCodesFor')}>
          {variants.map(v => <button type="button" role="radio" key={v.value} aria-checked={v.value === variant} className={v.value === variant ? 'option-chip active' : 'option-chip'} onClick={() => setVariant(v.value)}><span><bdi>{v.label}</bdi></span><strong>{stock[product]?.variants?.[v.value] || 0} {s.t('admAvailableShort')}</strong></button>)}
        </div>
        <small className="muted">{s.t('admCodesForHint')}</small>
      </div>}
      <div className="segmented" role="tablist" aria-label={s.t('admAddAccounts')}>
        <button type="button" role="tab" aria-selected={mode === 'form'} className={mode === 'form' ? 'active' : ''} onClick={() => setMode('form')}>{s.t('admAccountsModeForm')}</button>
        <button type="button" role="tab" aria-selected={mode === 'bulk'} className={mode === 'bulk' ? 'active' : ''} onClick={() => setMode('bulk')}>{s.t('admAccountsModeBulk')}</button>
      </div>
      {mode === 'form' ? <div className="admin-account-drafts">
        {drafts.map((d, i) => <fieldset className="admin-account-draft" key={i}>
          <legend>{s.t('accountNumber')} {i + 1}</legend>
          <div className="admin-account-fields" dir="ltr">
            <label><span>{s.t('accountLogin')} *</span><input value={d.login} autoComplete="off" onChange={e => setDraft(i, 'login', e.target.value)} /></label>
            <label><span>{s.t('accountSecret')}</span><input value={d.secret} autoComplete="off" onChange={e => setDraft(i, 'secret', e.target.value)} /></label>
            <label><span>{s.t('accountEmail')}</span><input type="email" value={d.email} autoComplete="off" onChange={e => setDraft(i, 'email', e.target.value)} /></label>
            <label><span>{s.t('accountEmailPassword')}</span><input value={d.emailPassword} autoComplete="off" onChange={e => setDraft(i, 'emailPassword', e.target.value)} /></label>
            <label className="admin-account-note"><span>{s.t('accountNotes')}</span><input dir="auto" value={d.notes} autoComplete="off" onChange={e => setDraft(i, 'notes', e.target.value)} /></label>
          </div>
          {drafts.length > 1 && <button type="button" className="icon-button admin-account-remove" aria-label={s.t('admRemoveAccountRow')} onClick={() => setDrafts(old => old.filter((_, j) => j !== i))}><Trash2 size={15} /></button>}
        </fieldset>)}
        <button type="button" className="button secondary small" onClick={() => setDrafts(old => [...old, emptyDraft()])}><Plus size={15} />{s.t('admAddAccountRow')}</button>
      </div> : <label><span>{s.t('admAccountsFormat')}</span><textarea rows={5} dir="ltr" value={bulk} placeholder={'login1 | motdepasse1 | mail1@gmail.com | motdepassemail1 | note\nlogin2:motdepasse2\nCODE-XXXX-YYYY'} onChange={e => setBulk(e.target.value)} /></label>}
      <div className="button-row"><button className="button primary" disabled={busy || !product || !parsed.length || needsVariant}><Plus size={16} />{s.t('admAddAccounts')} ({parsed.length})</button>{!product ? <small className="muted">{s.t('admPickProduct')}</small> : variants.length > 0 && needsVariant && <small className="muted">{s.t('admPickAmount')}</small>}</div>
    </form>
    <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>{s.t('admProduct')}</th><th>{s.t('accountLogin')}</th><th>{s.t('accountSecret')}</th><th>{s.t('accountEmail')}</th><th>{s.t('admStatus')}</th><th><span className="sr-only">{s.t('admActions')}</span></th></tr></thead>
      <tbody>{accounts.map(a => <tr key={a.id}>
        <td>{titleOf(a.productSlug)}<StockVariant account={a} product={products.find(p => p.slug === a.productSlug)} onAssign={value => assignVariant(a.id, value)} />{a.notes && <small className="muted">{a.notes}</small>}</td>
        <td dir="ltr"><code>{a.login}</code></td>
        <td dir="ltr">{hidden(a.id, 'secret', a.hasSecret)}</td>
        <td dir="ltr">{a.email ? <><code>{a.email}</code>{a.hasEmailPassword && <small className="muted">{hidden(a.id, 'emailPassword', a.hasEmailPassword)}</small>}</> : '—'}</td>
        <td>{a.status === 'available' ? <span className="stock-pill">{s.t('admAvailable')}</span> : <span className="sold-pill" dir="ltr">{a.orderNumber || s.t('admDeliveredStatus')}</span>}{a.warranty && <WarrantyBadge warranty={a.warranty} />}</td>
        <td>{a.status === 'available' && <button type="button" className={confirmDelete === a.id ? 'button danger small' : 'icon-button'} aria-label={s.t('admDelete')} onClick={() => remove(a.id)}>{confirmDelete === a.id ? s.t('admConfirmDelete') : <Trash2 size={15} />}</button>}</td>
      </tr>)}</tbody>
    </table>{!accounts.length && <div className="empty-state"><p>{s.t('admNoAccounts')}</p></div>}</div>
  </>;
}

/* ---------------- Security: audit log ---------------- */
type AuditEntry = { id: number; userEmail: string; action: string; target: string; ip: string; details: string; createdAt: string };
function SecurityTab() {
  const s = useShop();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  useEffect(() => { api<{ entries: AuditEntry[] }>('/admin/audit').then(d => setEntries(d.entries)).catch(err => s.setToast(s.errorText(err))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function logoutEverywhere() {
    try { await api('/auth/logout-all', {}); s.setUser(null); } catch (err) { s.setToast(s.errorText(err)); }
  }
  return <>
    <div className="admin-toolbar">
      <p className="muted small">{s.t('admLogoutAllHint')}</p>
      <button type="button" className="button secondary" onClick={logoutEverywhere}><ShieldCheck size={16} />{s.t('admLogoutAll')}</button>
    </div>
    <h2>{s.t('admAuditTitle')}</h2>
    <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>{s.t('admAuditWhen')}</th><th>{s.t('admAuditWho')}</th><th>{s.t('admAuditAction')}</th><th>{s.t('admAuditTarget')}</th><th>IP</th></tr></thead>
      <tbody>{entries.map(e => <tr key={e.id}>
        <td dir="ltr">{new Date(e.createdAt).toLocaleString()}</td>
        <td dir="ltr">{e.userEmail || '—'}</td>
        <td dir="ltr"><code>{e.action}</code></td>
        <td dir="ltr">{e.target || '—'}{e.details && <small className="muted">{e.details}</small>}</td>
        <td dir="ltr">{e.ip || '—'}</td>
      </tr>)}</tbody>
    </table>{!entries.length && <div className="empty-state"><p>{s.t('admAuditEmpty')}</p></div>}</div>
  </>;
}

/* ---------------- Customers ---------------- */
function UsersTab() {
  const s = useShop();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState('');
  const load = useCallback((q = '') => api<{ users: AdminUser[] }>('/admin/users?search=' + encodeURIComponent(q)).then(d => setUsers(d.users)).catch(err => s.setToast(s.errorText(err))), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const timer = setTimeout(() => load(search.trim()), 250); return () => clearTimeout(timer); }, [search, load]);
  async function setRole(u: AdminUser, role: AdminUser['role']) {
    try { await api('/admin/users/' + u.id, { role }, 'PATCH'); load(search.trim()); s.setToast(s.t('admSaved')); }
    catch (err) { s.setToast(s.errorText(err)); }
  }
  const googleCount = users.filter(u => u.provider !== 'local').length;
  return <>
    <div className="admin-kpis">
      <div className="service-card"><span>{s.t('admCustomers')}</span><h2>{users.length}</h2></div>
      <div className="service-card"><span>{s.t('admGoogleAccounts')}</span><h2>{googleCount}</h2></div>
      <div className="service-card"><span>{s.t('admAdmins')}</span><h2>{users.filter(u => u.role === 'admin').length}</h2></div>
      <div className="service-card"><span>{s.t('adminTotalOrders')}</span><h2>{users.reduce((n, u) => n + u.orderCount, 0)}</h2></div>
    </div>
    <div className="admin-toolbar"><label className="search-field"><Search size={18} /><input aria-label={s.t('search')} placeholder={s.t('admSearchUsers')} value={search} onChange={e => setSearch(e.target.value)} /></label></div>
    <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>{s.t('admName')}</th><th>{s.t('email')}</th><th>{s.t('admSignInMethod')}</th><th>{s.t('admOrders')}</th><th>{s.t('admRole')}</th></tr></thead>
      <tbody>{users.map(u => <tr key={u.id}>
        <td><strong>{u.username}</strong>{u.phone && <small dir="ltr">{u.phone}</small>}</td>
        <td dir="ltr">{u.email}</td>
        <td>{u.provider === 'local' ? <span className="sold-pill">{s.t('email')}</span> : <span className="stock-pill">{u.provider.split('+').filter(p => p !== 'local').map(p => p === 'google' ? 'Google' : 'Discord').join(' + ')}</span>}</td>
        <td>{u.orderCount}</td>
        <td><select aria-label={s.t('admRole')} value={u.role} disabled={u.id === s.user?.id} onChange={e => setRole(u, e.target.value as AdminUser['role'])}>
          <option value="customer">{s.t('admRoleCustomer')}</option>
          <option value="admin">{s.t('admRoleAdmin')}</option>
        </select></td>
      </tr>)}</tbody>
    </table>{!users.length && <div className="empty-state"><p>{s.t('noResults')}</p></div>}</div>
  </>;
}

/* ---------------- Settings ---------------- */
type ShopSettings = {
  googleClientId: string; googleClientIdFromEnv: boolean; effectiveGoogleClientId: string;
  trc20Address: string; trc20AddressFromEnv: boolean; effectiveTrc20Address: string; trongridApiKeySet: boolean;
  konnectApiKeySet: boolean; konnectApiKeyFromEnv: boolean; konnectWalletId: string; konnectEnv: string;
  discordClientId: string; discordClientIdFromEnv: boolean; discordClientSecretSet: boolean; discordClientSecretFromEnv: boolean; discordEnabled: boolean;
  turnstileSiteKey: string; turnstileSiteKeyFromEnv: boolean; turnstileSecretKeySet: boolean; turnstileSecretKeyFromEnv: boolean; turnstileEnabled: boolean;
  smtpHost: string; smtpPort: string; smtpUser: string; smtpFrom: string; smtpPassSet: boolean; smtpHostFromEnv: boolean; emailEnabled: boolean;
  warrantyDays: string; effectiveWarrantyDays: number;
  effectiveReviewRequestDays: string;
};

function SettingsTab() {
  const s = useShop();
  const [info, setInfo] = useState<ShopSettings | null>(null);
  useEffect(() => {
    api<{ settings: ShopSettings }>('/admin/settings').then(d => setInfo(d.settings)).catch(err => s.setToast(s.errorText(err)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Saves only the given fields, then reloads so the storefront picks up the new configuration.
  async function save(fields: Record<string, string>) {
    try {
      const d = await api<{ settings: ShopSettings }>('/admin/settings', fields, 'PUT');
      setInfo(d.settings); s.setToast(s.t('admSaved'));
      setTimeout(() => window.location.reload(), 600);
      return true;
    } catch (err) { s.setToast(s.errorText(err)); return false; }
  }
  if (!info) return <p className="muted">{s.t('working')}</p>;
  return <div className="admin-settings">
    <WarrantySettings info={info} save={save} />
    <GoogleSettings info={info} save={save} />
    <DiscordSettings info={info} save={save} />
    <TurnstileSettings info={info} save={save} />
    <EmailSettings info={info} save={save} />
    <CardSettings info={info} save={save} />
    {s.onlinePayment.crypto && <Trc20Settings info={info} save={save} />}
  </div>;
}

type SettingsCardProps = { info: ShopSettings; save: (fields: Record<string, string>) => Promise<boolean> };

function WarrantySettings({ info, save }: SettingsCardProps) {
  const s = useShop();
  const [days, setDays] = useState(String(info.effectiveWarrantyDays));
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) { e.preventDefault(); setBusy(true); await save({ warrantyDays: days.trim() }); setBusy(false); }
  return <form className="service-card admin-form" onSubmit={submit}>
    <h2>{s.t('admWarrantyTitle')}</h2>
    <p className="muted">{s.t('admWarrantyHint')}</p>
    <label><span>{s.t('admWarrantyDays')}</span><input type="number" min="0" max="3650" step="1" inputMode="numeric" required value={days} onChange={e => setDays(e.target.value)} /></label>
    <div className="button-row"><button className="button primary" disabled={busy}><CheckCircle2 size={17} />{s.t('admSave')}</button></div>
  </form>;
}

function GoogleSettings({ info, save }: SettingsCardProps) {
  const s = useShop();
  const [clientId, setClientId] = useState(info.googleClientId);
  const [busy, setBusy] = useState(false);
  // This tab only renders after a click in the browser, so window is available.
  const [origin] = useState(() => (typeof window === 'undefined' ? '' : window.location.origin));
  async function submit(e: FormEvent) { e.preventDefault(); setBusy(true); await save({ googleClientId: clientId.trim() }); setBusy(false); }
  return <form className="service-card admin-form" onSubmit={submit}>
    <h2>{s.t('admGoogleTitle')}</h2>
    <p className={info.effectiveGoogleClientId ? 'stock-pill' : 'sold-pill'}>{info.effectiveGoogleClientId ? s.t('admGoogleOn') : s.t('admGoogleOff')}</p>
    <ol className="admin-steps">
      <li>{s.t('admGoogleStep1')} <a className="text-link" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">console.cloud.google.com</a></li>
      <li>{s.t('admGoogleStep2')}</li>
      <li>{s.t('admGoogleStep3')} <code dir="ltr">{origin}</code></li>
      <li>{s.t('admGoogleStep4')}</li>
    </ol>
    <label><span>{s.t('admGoogleClientId')}</span><input dir="ltr" value={clientId} placeholder="123456789-xxxx.apps.googleusercontent.com" onChange={e => setClientId(e.target.value)} /></label>
    {info.googleClientIdFromEnv && !clientId && <p className="muted">{s.t('admGoogleFromEnv')}</p>}
    <div className="button-row"><button className="button primary" disabled={busy}><CheckCircle2 size={17} />{s.t('admSave')}</button></div>
  </form>;
}

function CardSettings({ info, save }: SettingsCardProps) {
  const s = useShop();
  const [apiKey, setApiKey] = useState('');
  const [walletId, setWalletId] = useState(info.konnectWalletId);
  const [mode, setMode] = useState(info.konnectEnv || 'sandbox');
  const [busy, setBusy] = useState(false);
  const on = (info.konnectApiKeySet && Boolean(info.konnectWalletId)) || info.konnectApiKeyFromEnv;
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    await save({ ...(apiKey.trim() ? { konnectApiKey: apiKey.trim() } : {}), konnectWalletId: walletId.trim(), konnectEnv: mode });
    setBusy(false);
  }
  async function clear() { setBusy(true); await save({ konnectApiKey: '', konnectWalletId: '' }); setBusy(false); }
  return <form className="service-card admin-form" onSubmit={submit}>
    <h2>{s.t('admCardTitle')}</h2>
    <p className={on ? 'stock-pill' : 'sold-pill'}>{on ? s.t('admCardOn') : s.t('admCardOff')}</p>
    <ol className="admin-steps">
      <li>{s.t('admCardStep1')} <a className="text-link" href="https://dashboard.sandbox.konnect.network" target="_blank" rel="noopener noreferrer">dashboard.sandbox.konnect.network</a> · <a className="text-link" href="https://dashboard.konnect.network" target="_blank" rel="noopener noreferrer">dashboard.konnect.network</a></li>
      <li>{s.t('admCardStep2')}</li>
      <li>{s.t('admCardStep3')}</li>
    </ol>
    <label><span>{s.t('admKonnectApiKey')}</span><input dir="ltr" type="password" autoComplete="off" value={apiKey} placeholder={info.konnectApiKeySet ? '••••••••' : ''} onChange={e => setApiKey(e.target.value)} /></label>
    {info.konnectApiKeySet && <p className="muted">{s.t('admSecretSet')}</p>}
    {info.konnectApiKeyFromEnv && !info.konnectApiKeySet && <p className="muted">{s.t('admFromEnv')}</p>}
    <label><span>{s.t('admKonnectWalletId')}</span><input dir="ltr" value={walletId} onChange={e => setWalletId(e.target.value)} /></label>
    <label><span>{s.t('admKonnectEnv')}</span><select value={mode} onChange={e => setMode(e.target.value)}><option value="sandbox">Sandbox (test)</option><option value="production">Production</option></select></label>
    <div className="button-row">
      <button className="button primary" disabled={busy}><CheckCircle2 size={17} />{s.t('admSave')}</button>
      {info.konnectApiKeySet && <button type="button" className="button secondary" disabled={busy} onClick={clear}>{s.t('admClearCard')}</button>}
    </div>
  </form>;
}

function Trc20Settings({ info, save }: SettingsCardProps) {
  const s = useShop();
  const [address, setAddress] = useState(info.trc20Address);
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    await save({ trc20Address: address.trim(), ...(apiKey.trim() ? { trongridApiKey: apiKey.trim() } : {}) });
    setBusy(false);
  }
  return <form className="service-card admin-form" onSubmit={submit}>
    <h2>{s.t('admTrc20Title')}</h2>
    <p className={info.effectiveTrc20Address ? 'stock-pill' : 'sold-pill'}>{info.effectiveTrc20Address ? s.t('admTrc20On') : s.t('admTrc20Off')}</p>
    <ol className="admin-steps">
      <li>{s.t('admTrc20Step1')}</li>
      <li>{s.t('admTrc20Step2')}</li>
      <li>{s.t('admTrc20Step3')} <a className="text-link" href="https://www.trongrid.io" target="_blank" rel="noopener noreferrer">trongrid.io</a></li>
    </ol>
    <label><span>{s.t('admTrc20Address')}</span><input dir="ltr" value={address} maxLength={34} placeholder="T…" onChange={e => setAddress(e.target.value)} /></label>
    {info.trc20AddressFromEnv && !address && <p className="muted">{s.t('admFromEnv')}</p>}
    <label><span>{s.t('admTrongridKey')}</span><input dir="ltr" type="password" autoComplete="off" value={apiKey} placeholder={info.trongridApiKeySet ? '••••••••' : ''} onChange={e => setApiKey(e.target.value)} /></label>
    {info.trongridApiKeySet && <p className="muted">{s.t('admSecretSet')}</p>}
    <div className="button-row"><button className="button primary" disabled={busy}><CheckCircle2 size={17} />{s.t('admSave')}</button></div>
  </form>;
}

function DiscordSettings({ info, save }: SettingsCardProps) {
  const s = useShop();
  const [clientId, setClientId] = useState(info.discordClientId);
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [origin] = useState(() => (typeof window === 'undefined' ? '' : window.location.origin));
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    await save({ discordClientId: clientId.trim(), ...(secret.trim() ? { discordClientSecret: secret.trim() } : {}) });
    setBusy(false);
  }
  async function clear() { setBusy(true); await save({ discordClientId: '', discordClientSecret: '' }); setBusy(false); }
  return <form className="service-card admin-form" onSubmit={submit}>
    <h2>{s.t('admDiscordTitle')}</h2>
    <p className={info.discordEnabled ? 'stock-pill' : 'sold-pill'}>{info.discordEnabled ? s.t('admDiscordOn') : s.t('admDiscordOff')}</p>
    <ol className="admin-steps">
      <li>{s.t('admDiscordStep1')} <a className="text-link" href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer">discord.com/developers</a></li>
      <li>{s.t('admDiscordStep2')} <code dir="ltr">{origin}/api/auth/discord/callback</code></li>
      <li>{s.t('admDiscordStep3')}</li>
      <li>{s.t('admDiscordStep4')}</li>
    </ol>
    <label><span>{s.t('admDiscordClientId')}</span><input dir="ltr" value={clientId} inputMode="numeric" placeholder="123456789012345678" onChange={e => setClientId(e.target.value)} /></label>
    {info.discordClientIdFromEnv && !clientId && <p className="muted">{s.t('admFromEnv')}</p>}
    <label><span>{s.t('admDiscordSecret')}</span><input dir="ltr" type="password" autoComplete="off" value={secret} placeholder={info.discordClientSecretSet ? '••••••••' : ''} onChange={e => setSecret(e.target.value)} /></label>
    {info.discordClientSecretSet && <p className="muted">{s.t('admSecretSet')}</p>}
    <div className="button-row">
      <button className="button primary" disabled={busy}><CheckCircle2 size={17} />{s.t('admSave')}</button>
      {(info.discordClientId || info.discordClientSecretSet) && <button type="button" className="button secondary" disabled={busy} onClick={clear}>{s.t('admDisable')}</button>}
    </div>
  </form>;
}

function TurnstileSettings({ info, save }: SettingsCardProps) {
  const s = useShop();
  const [siteKey, setSiteKey] = useState(info.turnstileSiteKey);
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    await save({ turnstileSiteKey: siteKey.trim(), ...(secret.trim() ? { turnstileSecretKey: secret.trim() } : {}) });
    setBusy(false);
  }
  async function clear() { setBusy(true); await save({ turnstileSiteKey: '', turnstileSecretKey: '' }); setBusy(false); }
  return <form className="service-card admin-form" onSubmit={submit}>
    <h2>{s.t('admTurnstileTitle')}</h2>
    <p className={info.turnstileEnabled ? 'stock-pill' : 'sold-pill'}>{info.turnstileEnabled ? s.t('admTurnstileOn') : s.t('admTurnstileOff')}</p>
    <ol className="admin-steps">
      <li>{s.t('admTurnstileStep1')} <a className="text-link" href="https://dash.cloudflare.com/?to=/:account/turnstile" target="_blank" rel="noopener noreferrer">dash.cloudflare.com</a></li>
      <li>{s.t('admTurnstileStep2')}</li>
      <li>{s.t('admTurnstileStep3')}</li>
    </ol>
    <label><span>{s.t('admTurnstileSiteKey')}</span><input dir="ltr" value={siteKey} placeholder="0x4AAAAAAA…" onChange={e => setSiteKey(e.target.value)} /></label>
    {info.turnstileSiteKeyFromEnv && !siteKey && <p className="muted">{s.t('admFromEnv')}</p>}
    <label><span>{s.t('admTurnstileSecret')}</span><input dir="ltr" type="password" autoComplete="off" value={secret} placeholder={info.turnstileSecretKeySet ? '••••••••' : ''} onChange={e => setSecret(e.target.value)} /></label>
    {info.turnstileSecretKeySet && <p className="muted">{s.t('admSecretSet')}</p>}
    <div className="button-row">
      <button className="button primary" disabled={busy}><CheckCircle2 size={17} />{s.t('admSave')}</button>
      {(info.turnstileSiteKey || info.turnstileSecretKeySet) && <button type="button" className="button secondary" disabled={busy} onClick={clear}>{s.t('admDisable')}</button>}
    </div>
  </form>;
}

function EmailSettings({ info, save }: SettingsCardProps) {
  const s = useShop();
  const [host, setHost] = useState(info.smtpHost);
  const [port, setPort] = useState(info.smtpPort || '587');
  const [user, setUser] = useState(info.smtpUser);
  const [pass, setPass] = useState('');
  const [from, setFrom] = useState(info.smtpFrom);
  const [reviewDays, setReviewDays] = useState(info.effectiveReviewRequestDays);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    await save({ smtpHost: host.trim(), smtpPort: port.trim(), smtpUser: user.trim(), smtpFrom: from.trim(), reviewRequestDays: reviewDays, ...(pass ? { smtpPass: pass } : {}) });
    setBusy(false);
  }
  async function test() {
    setBusy(true);
    try { await api('/admin/settings/test-email', {}); s.setToast(s.t('admEmailTestSent')); }
    catch (err) { s.setToast(s.errorText(err)); }
    finally { setBusy(false); }
  }
  async function clear() { setBusy(true); await save({ smtpHost: '', smtpUser: '', smtpPass: '', smtpFrom: '' }); setBusy(false); }
  return <form className="service-card admin-form" onSubmit={submit}>
    <h2>{s.t('admEmailTitle')}</h2>
    <p className={info.emailEnabled ? 'stock-pill' : 'sold-pill'}>{info.emailEnabled ? s.t('admEmailOn') : s.t('admEmailOff')}</p>
    <ol className="admin-steps">
      <li>{s.t('admEmailStep1')}</li>
      <li>{s.t('admEmailStep2')}</li>
      <li>{s.t('admEmailStep3')}</li>
    </ol>
    <label><span>{s.t('admSmtpHost')}</span><input dir="ltr" value={host} placeholder="smtp.gmail.com" onChange={e => setHost(e.target.value)} /></label>
    {info.smtpHostFromEnv && !host && <p className="muted">{s.t('admFromEnv')}</p>}
    <label><span>{s.t('admSmtpPort')}</span><input dir="ltr" inputMode="numeric" value={port} placeholder="587" onChange={e => setPort(e.target.value)} /></label>
    <label><span>{s.t('admSmtpUser')}</span><input dir="ltr" autoComplete="off" value={user} placeholder="ionarashop@gmail.com" onChange={e => setUser(e.target.value)} /></label>
    <label><span>{s.t('admSmtpPass')}</span><input dir="ltr" type="password" autoComplete="off" value={pass} placeholder={info.smtpPassSet ? '••••••••' : ''} onChange={e => setPass(e.target.value)} /></label>
    {info.smtpPassSet && <p className="muted">{s.t('admSecretSet')}</p>}
    <label><span>{s.t('admSmtpFrom')}</span><input dir="ltr" value={from} placeholder="IONARA <ionarashop@gmail.com>" onChange={e => setFrom(e.target.value)} /></label>
    <label><span>{s.t('admReviewRequest')}</span><select value={reviewDays} onChange={e => setReviewDays(e.target.value)}>
      <option value="0">{s.t('admReviewRequestOff')}</option>
      <option value="1">{s.t('admReviewRequest1')}</option>
      <option value="3">{s.t('admReviewRequest3')}</option>
      <option value="7">{s.t('admReviewRequest7')}</option>
    </select></label>
    <p className="muted">{s.t('admReviewRequestHint')}</p>
    <div className="button-row">
      <button className="button primary" disabled={busy}><CheckCircle2 size={17} />{s.t('admSave')}</button>
      {info.emailEnabled && <button type="button" className="button secondary" disabled={busy} onClick={test}>{s.t('admEmailTest')}</button>}
      {(info.smtpHost || info.smtpPassSet) && <button type="button" className="button secondary" disabled={busy} onClick={clear}>{s.t('admDisable')}</button>}
    </div>
  </form>;
}
