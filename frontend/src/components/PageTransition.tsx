'use client';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import IonaraMark, { STAR_GEOMETRY } from './IonaraMark';

/**
 * Transition between pages, built from the IONARA emblem.
 * 1. cover: a star bursts from the point that was tapped and its night fills the screen;
 * 2. hold: the emblem settles in the center while the next page loads behind it;
 * 3. open: the star of the emblem grows into a window onto the new page.
 * The next page is only rendered once the screen is covered, so its work never makes the movement stutter.
 * Back and forward, links inside the same page and visitors who prefer reduced motion navigate directly.
 */
type Phase = 'idle' | 'cover' | 'hold' | 'open';
type Point = { x: number; y: number };

const COVER_MS = 460;
const HOLD_MS = 300; // the emblem stays at least this long once the screen is covered
const OPEN_MS = 680;
const IMAGES_MS = 350; // at most this long for the visible images of the new page
const GIVE_UP_MS = 8000; // never keeps the visitor behind the curtain
const NIGHT = '#07070d';

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const easeInOut = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const easeIn = (t: number) => t ** 2.6;

// Four-pointed star. "body" 0 gives the thin star of the logo, higher values fill the space between its points.
function starPath(ctx: CanvasRenderingContext2D, { x, y }: Point, radius: number, angle: number, body: number) {
  const tip = (i: number, r: number): [number, number] => [x + r * Math.cos(angle + i * Math.PI / 2), y + r * Math.sin(angle + i * Math.PI / 2)];
  ctx.beginPath();
  ctx.moveTo(...tip(0, radius));
  for (let i = 0; i < 4; i++) ctx.bezierCurveTo(...tip(i, radius * body), ...tip(i + 1, radius * body), ...tip(i + 1, radius));
  ctx.closePath();
}
const BODY = 0.45;
// Radius at which the star covers everything within "reach" of its center: its narrowest point is at 0.41 × radius.
const fullRadius = (reach: number) => reach / ((0.125 + 0.375 * BODY) * Math.SQRT2) * 1.03;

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

export default function PageTransition() {
  const router = useRouter();
  const path = usePathname();
  const [phase, setPhase] = useState<Phase>('idle');
  const [pending, startTransition] = useTransition();
  const canvas = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const run = useRef({ phase: 'idle' as Phase, frame: 0, timer: 0, coveredAt: 0, from: '', href: '', sent: false });

  const go = useCallback((next: Phase) => { run.current.phase = next; setPhase(next); }, []);

  // Runs draw(progress) on every frame, then done().
  const animate = useCallback((duration: number, draw: (t: number) => void, done: () => void) => {
    cancelAnimationFrame(run.current.frame);
    const began = performance.now();
    const step = (now: number) => {
      const t = clamp((now - began) / duration);
      draw(t);
      if (t < 1) run.current.frame = requestAnimationFrame(step); else done();
    };
    run.current.frame = requestAnimationFrame(step);
  }, []);

  const surface = useCallback(() => {
    const el = canvas.current!, ctx = el.getContext('2d')!;
    // Sharp enough for soft edges, and light for phones with very dense screens.
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = el.clientWidth, height = el.clientHeight;
    if (el.width !== Math.round(width * scale) || el.height !== Math.round(height * scale)) { el.width = Math.round(width * scale); el.height = Math.round(height * scale); }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const brand = ctx.createLinearGradient(0, height * 0.15, width, height * 0.85);
    brand.addColorStop(0, '#5b70ff'); brand.addColorStop(0.5, '#a855f7'); brand.addColorStop(1, '#ff66c4');
    return { ctx, width, height, brand };
  }, []);

  const open = useCallback(() => {
    if (run.current.phase === 'idle' || run.current.phase === 'open') return;
    window.clearTimeout(run.current.timer);
    go('open');
    const { ctx, width, height, brand } = surface();
    // The window starts exactly on the star of the emblem.
    const box = mark.current!.getBoundingClientRect(), unit = box.width / STAR_GEOMETRY.size;
    const center = { x: box.left + box.width / 2 + STAR_GEOMETRY.x * unit, y: box.top + box.height / 2 + STAR_GEOMETRY.y * unit };
    const small = STAR_GEOMETRY.radius * unit;
    const full = fullRadius(Math.hypot(Math.max(center.x, width - center.x), Math.max(center.y, height - center.y)));
    const star = (t: number) => {
      const e = easeIn(clamp(t));
      starPath(ctx, center, small + (full - small) * e, STAR_GEOMETRY.tilt + Math.PI / 2 * easeInOut(clamp(t)), BODY * clamp(t * 1.25));
    };
    animate(OPEN_MS, t => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = brand;
      ctx.globalAlpha = 0.35; star(t * 1.02 + 0.13); ctx.fill();
      ctx.globalAlpha = 1; star(t * 1.02 + 0.055); ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      star(t * 1.02); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      // The emblem's own star fades as it turns into the window.
      if (t < 0.4) { ctx.fillStyle = '#d868d1'; ctx.globalAlpha = 1 - t / 0.4; star(t * 1.02); ctx.fill(); ctx.globalAlpha = 1; }
    }, () => { ctx.clearRect(0, 0, width, height); go('idle'); });
  }, [animate, go, surface]);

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
      if (state.phase === 'open') { canvas.current!.getContext('2d')!.clearRect(0, 0, canvas.current!.width, canvas.current!.height); go('idle'); }
      router.push(href);
      return;
    }
    router.prefetch(href);
    go('cover');
    state.href = href;
    state.from = window.location.pathname;
    const { ctx, width, height, brand } = surface();
    const origin = from || { x: width / 2, y: height / 2 };
    const full = fullRadius(Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y)));
    const star = (t: number) => {
      const e = clamp(t);
      starPath(ctx, origin, full * e ** 1.9, STAR_GEOMETRY.tilt - Math.PI / 2 * (1 - easeInOut(e)), BODY * e);
    };
    animate(COVER_MS, t => {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = brand;
      ctx.globalAlpha = 0.35; star(t * 1.15 + 0.14); ctx.fill();
      ctx.globalAlpha = 1; star(t * 1.1 + 0.05); ctx.fill();
      ctx.fillStyle = NIGHT; star(t); ctx.fill();
    }, () => {
      ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, width, height);
      state.coveredAt = performance.now();
      state.sent = true;
      go('hold');
      startTransition(() => router.push(state.href));
      state.timer = window.setTimeout(() => { state.sent = false; open(); }, GIVE_UP_MS);
    });
  }, [animate, go, open, router, surface]);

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
