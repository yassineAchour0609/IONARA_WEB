'use client';
import { useEffect, useState } from 'react';

const KEY = 'ionara_intro';

/** Runs at the top of <body>, before the first paint: after the first page of the session the opening screen is skipped. */
export const INTRO_SCRIPT = `try{if(sessionStorage.getItem('${KEY}'))document.documentElement.classList.add('no-intro')}catch(e){}`;

/**
 * Opening screen, once per browser session: the IONARA logo with a thin progress line,
 * faded out as soon as the page has loaded. Rendered on the server so it covers the page
 * at once; a CSS fail-safe hides it even if JavaScript never runs.
 */
export default function SiteLoader() {
  const [state, setState] = useState<'show' | 'leaving' | 'gone'>('show');

  useEffect(() => {
    const skip = document.documentElement.classList.contains('no-intro');
    try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode: the screen simply shows again */ }
    let leave = 0, gone = 0;
    const finish = () => {
      leave = window.setTimeout(() => {
        setState('leaving');
        gone = window.setTimeout(() => setState('gone'), 400);
      }, skip ? 0 : 300);
    };
    if (skip || document.readyState === 'complete') finish();
    else window.addEventListener('load', finish, { once: true });
    return () => { window.removeEventListener('load', finish); window.clearTimeout(leave); window.clearTimeout(gone); };
  }, []);

  if (state === 'gone') return null;
  return <div className={'site-loader' + (state === 'leaving' ? ' is-leaving' : '')} aria-hidden="true">
    <img src="/assets/logo/ionara-mark.svg" alt="" width="148" height="61" />
    <span className="site-loader-bar"><span /></span>
  </div>;
}
