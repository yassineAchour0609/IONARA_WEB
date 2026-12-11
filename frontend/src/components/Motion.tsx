'use client';
import { useEffect } from 'react';

/** Adds a "scrolled" class to <html> once the page leaves the top, so the header can show its edge. */
export function ScrollState() {
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    const update = () => { frame = 0; root.classList.toggle('scrolled', window.scrollY > 8); };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  return null;
}
