'use client';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Gamepad2, Library, Search, Sparkles, X } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import type { Product } from '@/types';

export type LibraryGame = { id: number; title: string };

const fold = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const letterOf = (title: string) => { const c = fold(title).replace(/^[^a-z0-9]+/, '').charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
export const formatCount = (n: number, locale: string) => new Intl.NumberFormat(locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-FR').format(n);

/** Game list of a product, loaded once when needed. */
export function useLibrary(slug: string) {
  const [state, setState] = useState<{ slug: string; games: LibraryGame[]; highlights: string[]; error: boolean } | null>(null);
  useEffect(() => {
    if (!slug) return;
    let alive = true;
    api<{ data: LibraryGame[]; highlights: string[] }>('/products/' + encodeURIComponent(slug) + '/library')
      .then(d => { if (alive) setState({ slug, games: d.data || [], highlights: d.highlights || [], error: false }); })
      .catch(() => { if (alive) setState({ slug, games: [], highlights: [], error: true }); });
    return () => { alive = false; };
  }, [slug]);
  const current = state?.slug === slug ? state : null;
  return { games: current?.games || [], highlights: current?.highlights || [], loading: !current, error: Boolean(current?.error) };
}

// Each game gets its own colours from its name, so the wall of tiles looks varied but stays stable.
function hue(title: string) { let h = 0; for (const c of title) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function initials(title: string) {
  const words = title.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toUpperCase();
}

export function GameTile({ title, rank }: { title: string; rank?: number }) {
  return <li className="game-tile" style={{ '--h': hue(title) } as CSSProperties}>
    <span className="game-tile-art" aria-hidden="true"><span>{initials(title)}</span></span>
    {rank !== undefined && <span className="game-tile-rank" aria-hidden="true">{rank}</span>}
    <span className="game-tile-name">{title}</span>
  </li>;
}

/** Searchable, alphabetical game list (product page and library window). */
export function LibraryBrowser({ games, pageSize = 60 }: { games: LibraryGame[]; pageSize?: number }) {
  const s = useShop();
  const [search, setSearch] = useState('');
  const [letter, setLetter] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const indexed = useMemo(() => games.map(g => ({ ...g, key: fold(g.title), letter: letterOf(g.title) })), [games]);
  const letters = useMemo(() => [...new Set(indexed.map(g => g.letter))].sort((a, b) => a === '#' ? -1 : b === '#' ? 1 : a.localeCompare(b)), [indexed]);
  const q = fold(search.trim());
  const filtered = indexed.filter(g => (!letter || g.letter === letter) && (!q || g.key.includes(q)));
  return <div className="library-browser">
    <div className="library-tools">
      <label className="search-field library-search">
        <Search size={18} aria-hidden="true" />
        <input aria-label={s.t('librarySearch')} placeholder={s.t('librarySearch')} value={search} onChange={e => { setSearch(e.target.value); setLimit(pageSize); }} />
        {search && <button type="button" className="icon-button" aria-label={s.t('reset')} onClick={() => setSearch('')}><X size={16} /></button>}
      </label>
      <p className="library-count" aria-live="polite">{s.t('libraryResults').replace('{n}', formatCount(filtered.length, s.locale))}</p>
    </div>
    {letters.length > 3 && <div className="letter-bar" role="group" aria-label="A-Z">
      <button type="button" className={!letter ? 'active' : ''} aria-pressed={!letter} onClick={() => { setLetter(''); setLimit(pageSize); }}>{s.t('libraryAllLetters')}</button>
      {letters.map(l => <button type="button" key={l} className={letter === l ? 'active' : ''} aria-pressed={letter === l} onClick={() => { setLetter(letter === l ? '' : l); setLimit(pageSize); }}>{l}</button>)}
    </div>}
    <ul className="games-list">{filtered.slice(0, limit).map(g => <li key={g.id}><Gamepad2 size={14} aria-hidden="true" /><span>{g.title}</span></li>)}</ul>
    {!filtered.length && <p className="muted library-empty">{s.t(games.length ? 'noResults' : 'working')}</p>}
    {filtered.length > limit && <button type="button" className="button secondary library-more" onClick={() => setLimit(limit + pageSize * 2)}>{s.t('showMore')} ({formatCount(filtered.length - limit, s.locale)})</button>}
  </div>;
}

/** Product page section: big count, the best-known games as tiles, then the searchable list. */
export function LibraryShowcase({ product }: { product: Product }) {
  const s = useShop();
  const { games, loading, error } = useLibrary(product.slug);
  const count = product.libraryCount || games.length;
  const highlights = product.keyGames.slice(0, 12);
  return <article className="pdp-card library-showcase" id="library">
    <div className="library-hero">
      <div className="library-hero-copy">
        <p className="library-kicker"><Library size={15} aria-hidden="true" />{s.t('libraryShowcaseKicker')}</p>
        <h2>{s.t('libraryShowcaseTitle').replace('{n}', formatCount(count, s.locale))}</h2>
        <p className="muted">{s.t('libraryShowcaseText')}</p>
      </div>
      <div className="library-big" aria-hidden="true"><strong>{formatCount(count, s.locale)}</strong><span>{product.platform}</span></div>
    </div>
    {highlights.length > 0 && <>
      <h3 className="library-subtitle"><Sparkles size={16} aria-hidden="true" />{s.t('libraryHighlights')}</h3>
      <ul className="game-tiles">{highlights.map((g, i) => <GameTile key={g} title={g} rank={i + 1} />)}</ul>
    </>}
    {error ? <p role="alert" className="error">{s.t('SERVICE_UNAVAILABLE')}</p> : loading ? <p className="muted">{s.t('working')}</p> : <LibraryBrowser games={games} />}
  </article>;
}
