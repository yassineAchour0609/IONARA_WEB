'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { usePageRouter } from './PageTransition';
import { Search, X, ArrowRight, Loader2 } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import type { MessageKey } from '@/i18n';
import type { Product } from '@/types';
import { fold, searchWords } from '@/lib/search';
import { priceLabel } from './CatalogMegaMenu';
import { coverSrc } from '@/lib/covers';

type Result = { q: string; data: Product[]; total: number };

// Highlights the searched words in a product title (accent and case insensitive).
function highlight(text: string, query: string): ReactNode {
  const source = text.normalize('NFC');
  const folded = fold(source);
  const terms = searchWords(query);
  if (folded.length !== source.length || !terms.length) return source;
  const marks = new Array<boolean>(source.length).fill(false);
  for (const term of terms) {
    let from = folded.indexOf(term);
    while (from !== -1) { marks.fill(true, from, from + term.length); from = folded.indexOf(term, from + term.length); }
  }
  const parts: ReactNode[] = [];
  let start = 0;
  for (let i = 1; i <= source.length; i++) {
    if (i === source.length || marks[i] !== marks[start]) {
      const chunk = source.slice(start, i);
      parts.push(marks[start] ? <mark key={start}>{chunk}</mark> : chunk);
      start = i;
    }
  }
  return parts;
}

// Header search: live results from GET /api/products/search as you type (debounced), as an ARIA
// combobox. Wide screens show the field inline; narrower screens show a search button that opens
// the field over the header.
export default function HeaderSearch() {
  const s = useShop();
  const router = usePageRouter();
  const path = usePathname();
  const id = useId();
  const listId = id + '-results';
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trimmed = query.trim();

  // Close everything when the page changes.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) { setLastPath(path); setOpen(false); setExpanded(false); setActive(-1); }

  useEffect(() => {
    if (!trimmed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/products/search?limit=5&q=' + encodeURIComponent(trimmed), { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        setResult({ q: trimmed, data: Array.isArray(body.data) ? body.data : [], total: Number(body.total) || 0 });
        setActive(-1);
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
        setResult({ q: trimmed, data: [], total: 0 });
      }
      setLoading(false);
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [trimmed]);

  useEffect(() => {
    if (!open && !expanded) return;
    const outside = (target: EventTarget | null) => !(target instanceof Node && root.current?.contains(target));
    const down = (e: PointerEvent) => { if (outside(e.target)) { setOpen(false); setExpanded(false); } };
    const focus = (e: FocusEvent) => { if (outside(e.target)) { setOpen(false); setExpanded(false); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('focusin', focus);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('focusin', focus); };
  }, [open, expanded]);

  const products = result && trimmed ? result.data : [];
  const showAll = !!result && trimmed !== '' && result.total > 0;
  const count = products.length + (showAll ? 1 : 0);
  const visible = open && trimmed !== '' && (result !== null || loading);
  const fresh = result?.q === trimmed;

  function close(collapse = true) { setOpen(false); setActive(-1); if (collapse) setExpanded(false); }
  function viewAll() { close(); input.current?.blur(); router.push('/catalogue?q=' + encodeURIComponent(trimmed)); }
  function go(index: number) {
    if (index < products.length) { const slug = products[index].slug; setQuery(''); setResult(null); close(); input.current?.blur(); router.push('/produit/' + slug); }
    else if (trimmed) viewAll();
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!visible) { setOpen(true); return; }
      if (!count) return;
      setActive(old => e.key === 'ArrowDown' ? (old + 1) % count : (old <= 0 ? count - 1 : old - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (visible && active >= 0) go(active); else if (trimmed) viewAll();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (visible) close(false);
      else if (query) { setQuery(''); setResult(null); }
      else { close(); input.current?.blur(); }
    }
  }
  function openCompact() { setExpanded(true); requestAnimationFrame(() => input.current?.focus()); }
  function clear() {
    if (query) { setQuery(''); setResult(null); setActive(-1); input.current?.focus(); }
    else close();
  }
  const fill = (key: MessageKey, values: Record<string, string | number>) => s.t(key).replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ''));
  // Same as fill, but isolates the typed text so Latin queries display correctly inside Arabic sentences.
  const fillQuery = (key: MessageKey) => { const [before, after = ''] = s.t(key).split('{q}'); return <>{before}<bdi>{trimmed}</bdi>{after}</>; };

  return <div className="header-search-wrap" ref={root}>
    <button type="button" className="icon-button search-trigger" aria-label={s.t('searchOpen')} aria-expanded={expanded} onClick={openCompact}><Search size={18} /></button>
    <form role="search" className={'header-search' + (expanded ? ' is-expanded' : '') + (visible ? ' has-results' : '')} onSubmit={e => { e.preventDefault(); if (trimmed) viewAll(); }}>
      <Search size={17} className="header-search-icon" aria-hidden="true" />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={s.t('searchOpen')}
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={listId}
        aria-activedescendant={visible && active >= 0 ? `${id}-opt-${active}` : undefined}
        placeholder={s.t('searchHeaderPlaceholder')}
        value={query}
        maxLength={80}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        onChange={e => { setQuery(e.target.value); setOpen(true); setActive(-1); if (!e.target.value.trim()) { setResult(null); setLoading(false); } }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
      />
      {loading && <Loader2 size={16} className="header-search-spin" aria-hidden="true" />}
      {(query || expanded) && <button type="button" className="header-search-clear" aria-label={s.t('searchClear')} onClick={clear}><X size={16} /></button>}
      <button type="submit" className="header-search-go" aria-label={s.t('searchOpen')} data-ready={trimmed ? '' : undefined}><Search size={18} aria-hidden="true" /></button>
      <div className="search-results" hidden={!visible}>
        <p className="mega-label">{s.t('searchProducts')}</p>
        <ul id={listId} role="listbox" aria-label={s.t('searchProducts')} className={fresh ? '' : 'is-stale'}>
          {products.map((p, i) => <li key={p.slug} id={`${id}-opt-${i}`} role="option" aria-selected={active === i} className={active === i ? 'active' : ''} onPointerDown={e => e.preventDefault()} onClick={() => go(i)} onPointerMove={() => setActive(i)}>
            <img src={coverSrc(p.image)} alt="" width="36" height="45" loading="lazy" />
            <span className="search-result-text"><strong>{highlight(s.title(p), trimmed)}</strong><small>{s.t(p.category as MessageKey) || p.category} · {p.platform}</small></span>
            <span className="search-result-price">{priceLabel(s, p)}</span>
          </li>)}
          {showAll && <li id={`${id}-opt-${products.length}`} role="option" aria-selected={active === products.length} className={'search-view-all' + (active === products.length ? ' active' : '')} onPointerDown={e => e.preventDefault()} onClick={viewAll} onPointerMove={() => setActive(products.length)}>
            <span>{fillQuery('searchViewAll')} <bdi>({result!.total})</bdi></span><ArrowRight size={15} className="flip-rtl" />
          </li>}
        </ul>
        {result && fresh && !loading && result.total === 0 && <p className="search-empty">{fillQuery('searchNoResults')}</p>}
        {!result && loading && <p className="search-empty">{s.t('searchLoading')}</p>}
      </div>
      <span className="sr-only" aria-live="polite">{visible && result && fresh && !loading ? (result.total ? fill('searchCount', { n: result.total }) : fill('searchNoResults', { q: trimmed })) : ''}</span>
    </form>
  </div>;
}
