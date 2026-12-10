'use client';
import { useEffect, useState } from 'react';

/**
 * Full-screen splash shown while the site first opens. It is rendered on the
 * server so it covers the page right away, then fades out once the page has
 * loaded (and at least a short moment has passed so it does not just flash).
 * A CSS fallback hides it after a few seconds even if JavaScript never runs.
 */
export default function SiteLoader() {
  const [state, setState] = useState<'show' | 'leaving' | 'gone'>('show');
  useEffect(() => {
    const started = performance.now();
    let leaveTimer = 0, goneTimer = 0;
    const finish = () => {
      const wait = Math.max(0, 900 - (performance.now() - started));
      leaveTimer = window.setTimeout(() => {
        setState('leaving');
        goneTimer = window.setTimeout(() => setState('gone'), 650);
      }, wait);
    };
    if (document.readyState === 'complete') finish();
    else window.addEventListener('load', finish, { once: true });
    return () => { window.removeEventListener('load', finish); clearTimeout(leaveTimer); clearTimeout(goneTimer); };
  }, []);
  if (state === 'gone') return null;
  return <div className={'site-loader' + (state === 'leaving' ? ' is-leaving' : '')} role="status" aria-live="polite" aria-label="IONARA">
    <div className="site-loader-inner">
      <span className="site-loader-glow" aria-hidden="true" />
      <img src="/assets/logo/ionara-icon.png" alt="" width="140" height="140" className="site-loader-logo" />
      <span className="site-loader-word" aria-hidden="true">IONARA</span>
      <span className="site-loader-bar" aria-hidden="true"><span /></span>
    </div>
  </div>;
}
