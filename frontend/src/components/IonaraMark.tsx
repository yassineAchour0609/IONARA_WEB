// Ring of the IONARA emblem: it swells and thins like an eclipse.
const RING = 'M446 0A446 446 0 1 1-446 0A446 446 0 1 1 446 0ZM420 0C425 36 426 76 419 112C412 149 396 185 378 218C360 251 335 282 309 309C282 335 251 360 219 378C186 397 149 412 112 419C76 426 36 426 0 421C-36 417 -72 405 -105 392C-138 379 -169 362 -198 343C-226 323 -252 301 -277 277C-301 252 -323 226 -343 198C-362 169 -380 138 -393 105C-406 72 -416 36 -420 0C-425 -36 -426 -76 -419 -112C-412 -149 -396 -185 -378 -218C-360 -251 -335 -282 -309 -309C-282 -335 -251 -360 -219 -378C-186 -397 -149 -412 -112 -419C-76 -426 -36 -426 0 -421C36 -417 72 -405 105 -392C138 -379 169 -362 198 -343C226 -323 252 -301 277 -277C301 -252 323 -226 343 -198C362 -169 380 -138 393 -105C406 -72 416 -36 420 0Z';

/** Center, radius and tilt of the star, in view box units: it is drawn by lib/transition-art.ts, which makes it fly, land and open. */
export const STAR_GEOMETRY = { size: 940, x: -7, y: 29, radius: 462, tilt: 63 * Math.PI / 180 };

/** The ring, drawn in by the "ionara-trace" mask. Its star is on the canvas underneath. */
export default function IonaraMark() {
  return <svg className="ionara-mark" viewBox="-470 -470 940 940" aria-hidden="true">
    <defs>
      <linearGradient id="ionara-ring" x1="-446" x2="446" y1="0" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0.02" stopColor="#5b70ff" /><stop offset="0.27" stopColor="#886dec" /><stop offset="0.5" stopColor="#b26ade" /><stop offset="0.71" stopColor="#d868d1" /><stop offset="0.87" stopColor="#ff66c4" />
      </linearGradient>
      <mask id="ionara-trace" maskUnits="userSpaceOnUse" x="-470" y="-470" width="940" height="940">
        <circle className="ionara-trace" r="433" fill="none" stroke="#fff" strokeWidth="72" pathLength="1" strokeDasharray="1 1" strokeDashoffset="1" />
      </mask>
    </defs>
    <g className="ionara-ring"><g mask="url(#ionara-trace)"><path className="ionara-turn" d={RING} fill="url(#ionara-ring)" fillRule="evenodd" /></g></g>
  </svg>;
}
