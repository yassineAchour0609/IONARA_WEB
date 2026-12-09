'use client';
import { useEffect, type PointerEvent } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Reveals every element marked with [data-reveal] as it scrolls into view.
 * Hidden states only apply once <html> has the "motion-ready" class, so content
 * stays visible without JavaScript and when the user prefers reduced motion.
 */
export function RevealObserver() {
  const path = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduce.matches || !('IntersectionObserver' in window)) { root.classList.remove('motion-ready'); return; }
    root.classList.add('motion-ready');
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    const scan = () => document.querySelectorAll('[data-reveal]:not(.is-visible)').forEach(el => io.observe(el));
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    const onChange = () => { if (reduce.matches) { root.classList.remove('motion-ready'); io.disconnect(); mo.disconnect(); } };
    reduce.addEventListener('change', onChange);
    return () => { io.disconnect(); mo.disconnect(); reduce.removeEventListener('change', onChange); };
  }, [path]);
  return null;
}

/** Adds a "scrolled" class to <html> once the page leaves the top, for the compact header. */
export function ScrollState() {
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    const update = () => { frame = 0; root.classList.toggle('scrolled', window.scrollY > 12); };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  return null;
}

/** Pointer handler that feeds --mx/--my (spotlight) and --rx/--ry (tilt) CSS variables. */
export function trackPointer(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
  el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
  el.style.setProperty('--rx', ((0.5 - y) * 8).toFixed(2) + 'deg');
  el.style.setProperty('--ry', ((x - 0.5) * 10).toFixed(2) + 'deg');
}
export function resetPointer(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  el.style.setProperty('--rx', '0deg');
  el.style.setProperty('--ry', '0deg');
}
