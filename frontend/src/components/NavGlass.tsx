'use client';
import { useEffect, useRef, type ReactNode } from 'react';

// Desktop navigation with a single "liquid glass" pill that glides between items, iOS style:
// it follows the pointer or keyboard focus and settles back on the current page when you leave.
// The pill is moved directly through its style (transform + width) so React does not re-render
// on every hover; prefers-reduced-motion makes it jump without animation (see globals.css).
export default function NavGlass({ label, children, routeKey }: { label: string; children: ReactNode; routeKey: string }) {
  const nav = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const hovered = useRef<HTMLElement | null>(null);
  const last = useRef<{ x: number; w: number } | null>(null);
  const squash = useRef<number | undefined>(undefined);

  function place() {
    const host = nav.current, glass = pill.current;
    if (!host || !glass) return;
    // An item can group several controls (the Catalogue link + its menu toggle): [data-nav-item] wraps them.
    const currentLink = host.querySelector<HTMLElement>('[aria-current="page"]');
    const current = currentLink?.closest<HTMLElement>('[data-nav-item]') || currentLink;
    const el = hovered.current && host.contains(hovered.current) ? hovered.current : current;
    if (!el) { delete glass.dataset.visible; last.current = null; return; }
    const next = { x: el.offsetLeft, w: el.offsetWidth };
    const prev = last.current;
    if (el !== current) glass.dataset.hover = ''; else delete glass.dataset.hover;
    glass.dataset.visible = '';
    if (prev && prev.x === next.x && prev.w === next.w) return;
    if (prev && host.dataset.ready !== undefined) {
      // A short squash while travelling gives the "liquid" feel.
      glass.dataset.moving = '';
      window.clearTimeout(squash.current);
      squash.current = window.setTimeout(() => { delete glass.dataset.moving; }, 180);
    }
    glass.style.transform = `translateX(${next.x}px)`;
    glass.style.width = next.w + 'px';
    last.current = next;
  }

  const itemFrom = (node: EventTarget | null) => {
    const el = node instanceof Element ? node.closest('[data-nav-item]') || node.closest('a,button') : null;
    return el instanceof HTMLElement && nav.current?.contains(el) ? el : null;
  };

  // Re-place on route, language or menu changes, and whenever the items change size (fonts, resize).
  useEffect(() => {
    const host = nav.current;
    if (!host) return;
    place();
    // Transitions start after the first placement, so the pill does not fly in from the edge.
    const frame = requestAnimationFrame(() => { host.dataset.ready = ''; });
    const observer = new ResizeObserver(() => place());
    observer.observe(host);
    Array.from(host.children).forEach(child => observer.observe(child));
    document.fonts?.ready.then(() => place()).catch(() => {});
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [routeKey]);
  useEffect(() => () => window.clearTimeout(squash.current), []);

  return <nav
    ref={nav}
    className="desktop-nav nav-glass-host"
    aria-label={label}
    onPointerOver={e => { const el = itemFrom(e.target); if (el && el !== hovered.current) { hovered.current = el; place(); } }}
    onPointerLeave={() => { hovered.current = null; place(); }}
    onFocus={e => { const el = itemFrom(e.target); if (el?.matches(':focus-visible')) { hovered.current = el; place(); } }}
    onBlur={e => { if (!nav.current?.contains(e.relatedTarget as Node | null)) { hovered.current = null; place(); } }}
  >
    <span ref={pill} className="nav-glass" aria-hidden="true" />
    {children}
  </nav>;
}
