'use client';
import { useEffect } from 'react';

/**
 * Adds a "scrolled" class to <html> once the page leaves the top, so the header can show its edge, and
 * "scrolling-down" while the visitor reads on, so the floating support button gets out of the way on phones.
 */
export function ScrollState() {
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0, last = window.scrollY;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      root.classList.toggle('scrolled', y > 8);
      if (Math.abs(y - last) > 6 || y <= 8) { root.classList.toggle('scrolling-down', y > last && y > 200); last = y; }
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  return null;
}
