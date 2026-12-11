'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

const DEPTH = 6; // extruded layers that give the emblem its 3D thickness

/**
 * Opening screen. Rendered on the server so it covers the page at once, then:
 * the IONARA emblem spins as a 3D coin inside two orbiting rings while a counter
 * runs to 100, and the screen opens like a shutter once the page has loaded.
 * Progress is written straight to the DOM (no re-render per frame).
 * A CSS fail-safe hides it after a few seconds even if JavaScript never runs.
 */
export default function SiteLoader() {
  const [state, setState] = useState<'show' | 'leaving' | 'gone'>('show');
  const root = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const started = performance.now();
    let loaded = document.readyState === 'complete';
    let shown = 0, frame = 0, leaveTimer = 0, goneTimer = 0;
    const onLoad = () => { loaded = true; };
    if (!loaded) window.addEventListener('load', onLoad, { once: true });

    const tick = () => {
      const elapsed = performance.now() - started;
      // Glide towards 90 % while loading, then finish to 100 once the page is ready (min ~1 s on screen).
      const target = loaded && elapsed > 850 ? 100 : Math.min(90, elapsed / 12);
      shown += (target - shown) * (target === 100 ? 0.18 : 0.08);
      if (target === 100 && shown > 99.5) shown = 100;
      const value = Math.round(shown);
      if (count.current) count.current.textContent = String(value).padStart(3, '0');
      root.current?.style.setProperty('--p', (shown / 100).toFixed(3));
      if (shown >= 100) {
        leaveTimer = window.setTimeout(() => {
          setState('leaving');
          goneTimer = window.setTimeout(() => setState('gone'), 1100);
        }, 120);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { window.removeEventListener('load', onLoad); cancelAnimationFrame(frame); clearTimeout(leaveTimer); clearTimeout(goneTimer); };
  }, []);

  if (state === 'gone') return null;
  return <div ref={root} className={'site-loader' + (state === 'leaving' ? ' is-leaving' : '')} role="status" aria-live="polite" aria-label="IONARA">
    <span className="sl-half sl-half-top" aria-hidden="true" />
    <span className="sl-half sl-half-bottom" aria-hidden="true" />
    <div className="sl-content" aria-hidden="true">
      <div className="sl-scene">
        <div className="sl-gyro">
          <span className="sl-orbit sl-orbit-a" />
          <span className="sl-orbit sl-orbit-b" />
          <div className="sl-coin">
            {Array.from({ length: DEPTH }, (_, i) => <img key={i} src="/assets/logo/ionara-icon.png" alt="" width="120" height="120" className={'sl-face' + (i === 0 ? ' sl-face-front' : '')} style={{ '--z': i } as CSSProperties} />)}
          </div>
        </div>
        <span className="sl-floor" />
      </div>
      <div className="sl-meta">
        <span className="sl-word">IONARA</span>
        <span className="sl-count"><span ref={count}>000</span><small>%</small></span>
      </div>
      <span className="sl-line"><span /></span>
    </div>
  </div>;
}
