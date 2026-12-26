'use client';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { colorOfCover } from '@/lib/covers';
import { brighten, COVER_MS, createScene, drawJourney, drawOpening, OPEN_MS, type Point, type Ring, type Scene } from '@/lib/transition-art';
import IonaraMark from './IonaraMark';

/**
 * Transition between pages, built from the IONARA emblem.
 * 1. cover: a star leaves the point that was tapped, draws the ring of the emblem on its way and lands in its center, while the night spreads behind it;
 * 2. hold: the emblem shines while the next page loads behind it;
 * 3. open: the star bursts into a window onto the new page, which comes forward to meet the visitor.
 * The light takes the colour of the game that was tapped, or the colours of the brand.
 * The next page is only rendered once the emblem is complete, so its work never makes the movement stutter.
 * Back and forward, links inside the same page and visitors who prefer reduced motion navigate directly.
 */
type Phase = 'idle' | 'cover' | 'hold' | 'open';

const HOLD_MS = 260; // the emblem stays at least this long once it is complete
const IMAGES_MS = 350; // at most this long for the visible images of the new page
const GIVE_UP_MS = 8000; // never keeps the visitor behind the curtain

const SMOOTH = COVER_MS / 28; // fewer frames than this in the cover: the device is struggling

let light = false; // set for the rest of the visit: a lighter drawing, and a page that stays still
let start: ((href: string, from?: Point) => void) | null = null;
let lastTap: (Point & { at: number }) | null = null;

/** Whether this is where the pointer was last pressed. */
export const isLastTap = (x: number, y: number) => lastTap !== null && Math.abs(lastTap.x - x) < 1 && Math.abs(lastTap.y - y) < 1;

/** Like router.push, with the page transition. */
export function usePageRouter() {
  const router = useRouter();
  return useMemo(() => ({
    push(href: string) {
      const from = lastTap && performance.now() - lastTap.at < 1200 ? lastTap : undefined;
      if (start) start(href, from); else router.push(href);
    },
  }), [router]);
}

// Waits for the images the visitor is about to see, without letting a slow one hold the page back.
function visibleImages() {
  const images = [...document.querySelectorAll<HTMLImageElement>('main img')].filter(img => {
    if (img.complete) return false;
    const r = img.getBoundingClientRect();
    return r.width > 0 && r.top < window.innerHeight && r.bottom > 0 && r.left < window.innerWidth && r.right > 0;
  });
  return Promise.race([Promise.allSettled(images.map(img => img.decode())), new Promise(done => setTimeout(done, IMAGES_MS))]);
}

// Colour of the game under the finger: the one of the home spotlight, else of the closest block around it
// that shows one cover, and only one.
function tappedColor(at?: Point) {
  let el = at ? document.elementFromPoint(at.x, at.y) : null;
  const tinted = el?.closest<HTMLElement>('.spotlight');
  if (tinted) return brighten(tinted.style.getPropertyValue('--tint'));
  for (; el && el.id !== 'main' && el !== document.body; el = el.parentElement) {
    const found = new Set([...el.querySelectorAll('img')].map(img => colorOfCover(img.getAttribute('src') || '')).filter(Boolean));
    if (found.size) return found.size === 1 ? brighten([...found][0]) : undefined;
  }
  return undefined;
}

// The new page comes forward as the window opens. Only the blocks on screen move, and never one that holds
// the purchase bar: a scaled block would carry this fixed bar away with it.
function comeForward() {
  const x = window.innerWidth / 2, y = window.innerHeight / 2;
  for (const el of document.querySelectorAll<HTMLElement>('#main > *')) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= window.innerHeight || el.matches('.mobile-buy-bar') || el.querySelector('.mobile-buy-bar')) continue;
    const transformOrigin = `${x - r.left}px ${y - r.top}px`;
    el.animate([{ scale: '0.93', transformOrigin }, { scale: '1', transformOrigin }], { duration: OPEN_MS + 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', delay: 120, fill: 'backwards' });
  }
}

export default function PageTransition() {
  const router = useRouter();
  const path = usePathname();
  const [phase, setPhase] = useState<Phase>('idle');
  const [pending, startTransition] = useTransition();
  const canvas = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const run = useRef({ phase: 'idle' as Phase, frame: 0, timer: 0, began: 0, coveredAt: 0, scene: null as Scene | null, from: '', href: '', sent: false });

  const go = useCallback((next: Phase) => { run.current.phase = next; setPhase(next); }, []);

  // Calls draw(milliseconds since "began") on every frame, until it returns false.
  const loop = useCallback((began: number, draw: (ms: number) => boolean) => {
    cancelAnimationFrame(run.current.frame);
    const step = (now: number) => { if (draw(Math.max(0, now - began))) run.current.frame = requestAnimationFrame(step); };
    run.current.frame = requestAnimationFrame(step);
  }, []);

  // The ring is an SVG above the canvas, moved by the same clock.
  const showRing = useCallback(({ traced, from, turn, scale, opacity }: Ring) => {
    const el = mark.current!;
    const trace = el.querySelector<SVGElement>('.ionara-trace')!, ring = el.querySelector<SVGElement>('.ionara-ring')!;
    trace.setAttribute('transform', `rotate(${from * 180 / Math.PI})`);
    trace.setAttribute('stroke-dashoffset', String(1 - traced));
    el.querySelector('.ionara-turn')!.setAttribute('transform', `rotate(${turn})`);
    ring.setAttribute('transform', `scale(${scale})`);
    ring.style.opacity = String(traced ? opacity : 0);
  }, []);

  const clear = useCallback(() => {
    const el = canvas.current!;
    cancelAnimationFrame(run.current.frame);
    el.getContext('2d')!.clearRect(0, 0, el.width, el.height);
    go('idle');
  }, [go]);

  const open = useCallback(() => {
    const state = run.current;
    if (state.phase === 'idle' || state.phase === 'open') return;
    window.clearTimeout(state.timer);
    go('open');
    if (!light) comeForward();
    const began = performance.now(), before = began - state.began;
    loop(began, ms => {
      if (ms >= OPEN_MS) { clear(); return false; }
      showRing(drawOpening(state.scene!, ms, before));
      return true;
    });
  }, [clear, go, loop, showRing]);

  // The new page is on screen, behind the curtain.
  const arrived = useCallback(() => {
    const state = run.current;
    if (!state.sent) return;
    state.sent = false;
    window.clearTimeout(state.timer);
    const wait = Math.max(0, HOLD_MS - (performance.now() - state.coveredAt));
    Promise.all([visibleImages(), new Promise(done => setTimeout(done, wait))]).then(() => requestAnimationFrame(open));
  }, [open]);

  const begin = useCallback((href: string, from?: Point) => {
    const state = run.current;
    // Asked again on the way: the last request wins. While the window opens, the page is already usable, so a new trip starts at once.
    if (state.phase === 'cover') { state.href = href; return; }
    if (state.phase === 'hold') { router.push(href); return; }
    cancelAnimationFrame(state.frame);
    const target = new URL(href, window.location.href);
    if (target.pathname === window.location.pathname || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (state.phase === 'open') clear();
      router.push(href);
      return;
    }
    router.prefetch(href);
    state.href = href;
    state.from = window.location.pathname;
    state.scene = createScene(canvas.current!, mark.current!, light, from, tappedColor(from));
    state.began = performance.now();
    go('cover');
    let frames = 0;
    loop(state.began, ms => {
      frames++;
      showRing(drawJourney(state.scene!, ms));
      if (ms >= COVER_MS && state.phase === 'cover') {
        if (frames < SMOOTH) light = true;
        state.coveredAt = performance.now();
        state.sent = true;
        go('hold');
        startTransition(() => router.push(state.href));
        state.timer = window.setTimeout(() => { state.sent = false; open(); }, GIVE_UP_MS);
      }
      return true;
    });
  }, [clear, go, loop, open, router, showRing]);

  // Arrival: the address changed, or the navigation settled without changing it.
  const wasPending = useRef(false);
  useEffect(() => {
    const settled = wasPending.current && !pending;
    wasPending.current = pending;
    if (settled || (run.current.sent && path !== run.current.from)) arrived();
  }, [path, pending, arrived]);

  useEffect(() => {
    const state = run.current;
    start = begin;
    const tap = (e: PointerEvent) => { lastTap = { x: e.clientX, y: e.clientY, at: performance.now() }; };
    // Every link to another page of the shop, wherever it is. Next's <Link> leaves a prevented click alone.
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname || url.pathname.startsWith('/api/') || url.pathname.startsWith('/assets/')) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      e.preventDefault();
      // A click from the keyboard has no position: the star then starts from the link itself.
      const r = link.getBoundingClientRect();
      begin(url.pathname + url.search + url.hash, e.detail ? { x: e.clientX, y: e.clientY } : { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    };
    const back = () => { if (state.phase === 'hold') { state.sent = false; open(); } };
    document.addEventListener('pointerdown', tap, true);
    document.addEventListener('click', click, true);
    window.addEventListener('popstate', back);
    return () => {
      start = null;
      document.removeEventListener('pointerdown', tap, true);
      document.removeEventListener('click', click, true);
      window.removeEventListener('popstate', back);
    };
  }, [begin, open]);
  useEffect(() => { const state = run.current; return () => { cancelAnimationFrame(state.frame); window.clearTimeout(state.timer); }; }, []);

  return <div className="page-transition" data-phase={phase} aria-hidden="true">
    <canvas ref={canvas} />
    <div className="page-transition-emblem">
      <div className="page-transition-mark" ref={mark}><IonaraMark /></div>
      <span className="page-transition-name">IONARA</span>
    </div>
  </div>;
}
