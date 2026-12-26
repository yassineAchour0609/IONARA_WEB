'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { intlLocale } from '@/i18n';
import { api } from '@/lib/api';
import { fromLocalInput, toLocalInput } from '@/lib/dates';
import type { PromoCode } from '@/types';

const usedUp = (p: PromoCode) => p.maxUses !== null && p.uses >= p.maxUses;

export function PromoCodesTab() {
  const s = useShop();
  // Loaded together with the time of the answer, which tells the codes that have expired.
  const [data, setData] = useState<{ codes: PromoCode[]; at: number } | null>(null);
  const [editing, setEditing] = useState<PromoCode | 'new' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState('');
  const load = useCallback(() => api<{ promoCodes: PromoCode[] }>('/admin/promo-codes').then(d => setData({ codes: d.promoCodes, at: Date.now() })).catch(err => s.setToast(s.errorText(err))), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  async function toggle(p: PromoCode) {
    try {
      await api('/admin/promo-codes/' + encodeURIComponent(p.code), { ...p, active: !p.active }, 'PUT');
      await load(); s.setToast(s.t('admSaved'));
    } catch (err) { s.setToast(s.errorText(err)); }
  }
  async function remove(p: PromoCode) {
    if (confirmDelete !== p.code) { setConfirmDelete(p.code); return; }
    try {
      await api('/admin/promo-codes/' + encodeURIComponent(p.code), undefined, 'DELETE');
      setConfirmDelete(''); await load(); s.setToast(s.t('admDeleted'));
    } catch (err) { s.setToast(s.errorText(err)); }
  }

  if (!data) return <p className="muted">{s.t('admLoading')}</p>;
  const expired = (p: PromoCode) => Boolean(p.endsAt) && new Date(p.endsAt!).getTime() <= data.at;
  return <>
    {editing
      ? <PromoForm key={editing === 'new' ? '' : editing.code} promo={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      : <div className="admin-toolbar"><button type="button" className="button primary" onClick={() => setEditing('new')}><Plus size={17} />{s.t('admPromoNew')}</button></div>}
    <div className="admin-table-wrap"><table className="admin-table">
      <thead><tr><th>{s.t('admPromoCode')}</th><th>{s.t('discount')}</th><th>{s.t('admPromoUses')}</th><th>{s.t('admPromoEndCol')}</th><th>{s.t('admStatus')}</th><th><span className="sr-only">{s.t('admActions')}</span></th></tr></thead>
      <tbody>{data.codes.map(p => <tr key={p.code}>
        <td><strong dir="ltr">{p.code}</strong></td>
        <td><span dir="ltr">−{p.percent} %</span></td>
        <td><span dir="ltr">{p.uses} / {p.maxUses ?? '∞'}</span></td>
        <td>{p.endsAt ? new Date(p.endsAt).toLocaleString(intlLocale[s.locale], { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' }) : <span className="muted">{s.t('admPromoNoEnd')}</span>}</td>
        <td><div className="admin-pills">
          <button type="button" className={p.active ? 'stock-pill' : 'sold-pill'} aria-pressed={p.active} onClick={() => toggle(p)}>{s.t(p.active ? 'admPromoOn' : 'admPromoOff')}</button>
          {expired(p) && <span className="sold-pill">{s.t('admPromoExpired')}</span>}
          {usedUp(p) && <span className="sold-pill">{s.t('admPromoUsedUp')}</span>}
        </div></td>
        <td><div className="admin-row-actions">
          <button type="button" className="icon-button" aria-label={s.t('admEdit') + ' ' + p.code} title={s.t('admEdit')} onClick={() => setEditing(p)}><Pencil size={16} /></button>
          <button type="button" className={confirmDelete === p.code ? 'button danger small' : 'icon-button'} aria-label={s.t('admDelete') + ' ' + p.code} title={s.t('admDelete')} onClick={() => remove(p)} onBlur={() => confirmDelete === p.code && setConfirmDelete('')}>{confirmDelete === p.code ? s.t('admConfirmDelete') : <Trash2 size={16} />}</button>
        </div></td>
      </tr>)}</tbody>
    </table>{!data.codes.length && <div className="empty-state"><p>{s.t('admPromoEmpty')}</p></div>}</div>
  </>;
}

function PromoForm({ promo, onClose, onSaved }: { promo?: PromoCode; onClose: () => void; onSaved: () => void }) {
  const s = useShop();
  const [code, setCode] = useState(promo?.code || '');
  const [percent, setPercent] = useState(promo ? String(promo.percent) : '');
  const [endsAt, setEndsAt] = useState(toLocalInput(promo?.endsAt));
  const [maxUses, setMaxUses] = useState(promo?.maxUses ? String(promo.maxUses) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const body = { percent: Number(percent), endsAt: fromLocalInput(endsAt), maxUses: maxUses ? Number(maxUses) : null, active: promo?.active ?? true };
    try {
      if (promo) await api('/admin/promo-codes/' + encodeURIComponent(promo.code), body, 'PUT');
      else await api('/admin/promo-codes', { code, ...body });
      s.setToast(s.t('admSaved'));
      onSaved();
    } catch (err) { setError(s.errorText(err)); setBusy(false); }
  }
  return <form className="admin-form service-card" onSubmit={submit}>
    <div className="section-heading"><h2>{s.t(promo ? 'admPromoEdit' : 'admPromoNew')}</h2><button type="button" className="icon-button" aria-label={s.t('close')} onClick={onClose}><X size={20} /></button></div>
    <div className="admin-form-grid promo-fields">
      <label><span>{s.t('admPromoCode')}</span><input required dir="ltr" minLength={3} maxLength={32} pattern="[A-Z0-9][A-Z0-9_\-]*" placeholder="NOEL15" disabled={Boolean(promo)} value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/\s/g, ''))} /></label>
      <label><span>{s.t('admSalePercent')}</span><input required type="number" min="1" max="90" step="1" inputMode="numeric" value={percent} onChange={e => setPercent(e.target.value)} /></label>
      <label><span>{s.t('admPromoEnd')}</span><input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} /></label>
      <label><span>{s.t('admPromoMax')}</span><input type="number" min="1" step="1" inputMode="numeric" value={maxUses} onChange={e => setMaxUses(e.target.value)} /><small>{s.t('admPromoMaxHint')}</small></label>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="button-row">
      <button className="button primary" disabled={busy}><CheckCircle2 size={17} />{s.t('admSave')}</button>
      <button type="button" className="button secondary" onClick={onClose}>{s.t('admCancel')}</button>
    </div>
  </form>;
}
