import { STAR_GEOMETRY } from '@/components/IonaraMark';

// Drawing of the page transition (PageTransition.tsx). Everything is a function of the time elapsed, so a
// slow frame never leaves the comet, the ring and the dust out of step with one another.
export type Point = { x: number; y: number };
type Particle = { a: number; b: number; c: number; d: number };
export type Ring = { traced: number; from: number; turn: number; scale: number; opacity: number };
export type Scene = {
  ctx: CanvasRenderingContext2D; width: number; height: number;
  accent: string; brand: CanvasGradient; haze: CanvasGradient; glow: HTMLCanvasElement;
  origin: Point; center: Point; heart: Point; unit: number; path: Path;
};

export const COVER_MS = 620; // tap to emblem: the comet crosses the page, draws the ring and lands
export const OPEN_MS = 760;
const NIGHT_MS = 480; // the night has filled the screen
const NIGHT = '#07070d';
const REST = '#d868d1'; // the star of the logo
const ACCENT = '#a855f7';
const RING_RADIUS = 433;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const easeInOut = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

const particles = (count: number): Particle[] => Array.from({ length: count }, () => ({ a: Math.random(), b: Math.random(), c: Math.random(), d: Math.random() }));
const SKY = particles(70), DUST = particles(44), SPARKS = particles(30);

// Four-pointed star. "body" 0 gives the thin star of the logo, higher values fill the space between its points.
function starPath(ctx: CanvasRenderingContext2D, { x, y }: Point, radius: number, angle: number, body: number) {
  const tip = (i: number, r: number): [number, number] => [x + r * Math.cos(angle + i * Math.PI / 2), y + r * Math.sin(angle + i * Math.PI / 2)];
  ctx.beginPath();
  ctx.moveTo(...tip(0, radius));
  for (let i = 0; i < 4; i++) ctx.bezierCurveTo(...tip(i, radius * body), ...tip(i + 1, radius * body), ...tip(i + 1, radius));
  ctx.closePath();
}
const BODY = 0.45;
// Radius at which the star covers the screen from "from": its narrowest point is at 0.41 × radius.
function fullRadius(from: Point, width: number, height: number) {
  const reach = Math.hypot(Math.max(from.x, width - from.x), Math.max(from.y, height - from.y));
  return reach / ((0.125 + 0.375 * BODY) * Math.SQRT2) * 1.03;
}

/**
 * Route of the comet: straight to the ring, which it meets along its edge, one full turn that draws the
 * ring, then a spiral to the center. Its speed stays continuous from one part to the next.
 */
type Path = { at: (t: number) => Point; from: number; orbit: [number, number] };
function route(origin: Point, center: Point, heart: Point, radius: number): Path {
  const distance = Math.hypot(origin.x - center.x, origin.y - center.y), bearing = Math.atan2(origin.y - center.y, origin.x - center.x);
  const outside = distance > radius * 1.05;
  const from = outside ? bearing + Math.acos(radius / distance) : bearing + Math.PI * 0.75;
  const around = (angle: number, r: number) => ({ x: center.x + r * Math.cos(angle), y: center.y + r * Math.sin(angle) });
  const entry = around(from, radius);
  const start = 0.34, end = 0.76, speed = Math.PI * 2 * radius / (end - start);
  const approach = outside ? Math.hypot(entry.x - origin.x, entry.y - origin.y) : radius * Math.PI * 0.75;
  const arriving = Math.min(3, speed * start / Math.max(1, approach)), leaving = Math.min(3, speed * (1 - end) / (Math.PI * 0.8 * radius));
  return {
    from, orbit: [start, end],
    at(t) {
      if (t < start) {
        const x = t / start, u = smooth(x) + arriving * (x ** 3 - x * x);
        return outside ? { x: mix(origin.x, entry.x, u), y: mix(origin.y, entry.y, u) } : around(mix(bearing, from, u), mix(distance, radius, smooth(clamp(u))));
      }
      if (t < end) return around(from + Math.PI * 2 * (t - start) / (end - start), radius);
      const x = clamp((t - end) / (1 - end)), u = smooth(x) + leaving * (x ** 3 - 2 * x * x + x), fall = smooth(clamp(u));
      const p = around(from + Math.PI * 0.8 * u, radius * (1 - fall));
      return { x: p.x + (heart.x - center.x) * fall, y: p.y + (heart.y - center.y) * fall };
    },
  };
}

/** Bright version of a dark cover colour, or nothing for a colour that is almost grey. */
export function brighten(hex: string | undefined) {
  if (!hex) return undefined;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), max = Math.max(r, g, b), range = max - Math.min(r, g, b);
  if (range < 24) return undefined;
  const hue = 60 * (max === r ? (g - b) / range : max === g ? 2 + (b - r) / range : 4 + (r - g) / range);
  return `hsl(${Math.round((hue + 360) % 360)}, 90%, 62%)`;
}

export function createScene(canvas: HTMLCanvasElement, mark: HTMLElement, light: boolean, from?: Point, tint?: string): Scene {
  const ctx = canvas.getContext('2d')!, width = canvas.clientWidth, height = canvas.clientHeight;
  // Sharp enough for the thin points of the star, and light for phones with very dense screens.
  const scale = Math.min(window.devicePixelRatio || 1, light ? 1 : width < 700 ? 2 : 1.5);
  const w = Math.round(width * scale), h = Math.round(height * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const accent = tint || ACCENT;
  const brand = ctx.createLinearGradient(0, height * 0.15, width, height * 0.85);
  brand.addColorStop(0, tint ? '#8b5cf6' : '#5b70ff'); brand.addColorStop(0.5, accent); brand.addColorStop(1, '#ff66c4');
  // Soft light, drawn once then stamped: much cheaper than a blur on every frame.
  const glow = document.createElement('canvas');
  glow.width = glow.height = 128;
  const soft = glow.getContext('2d')!, halo = soft.createRadialGradient(64, 64, 0, 64, 64, 64);
  halo.addColorStop(0, 'rgba(255,255,255,0.95)'); halo.addColorStop(0.16, 'rgba(255,190,240,0.6)'); halo.addColorStop(0.45, 'rgba(168,85,247,0.2)'); halo.addColorStop(1, 'rgba(91,112,255,0)');
  soft.fillStyle = halo; soft.fillRect(0, 0, 128, 128);

  const box = mark.getBoundingClientRect(), unit = box.width / STAR_GEOMETRY.size;
  const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const heart = { x: center.x + STAR_GEOMETRY.x * unit, y: center.y + STAR_GEOMETRY.y * unit };
  const haze = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, Math.max(width, height) * 0.62);
  haze.addColorStop(0, accent); haze.addColorStop(0.3, '#4c2a9e'); haze.addColorStop(1, 'rgba(7,7,13,0)');
  const origin = from || { x: width / 2, y: height * 0.8 };
  return { ctx, width, height, accent, brand, haze, glow, origin, center, heart, unit, path: route(origin, center, heart, RING_RADIUS * unit) };
}

function stamp({ ctx, glow }: Scene, { x, y }: Point, radius: number, alpha: number) {
  ctx.globalAlpha = clamp(alpha);
  ctx.drawImage(glow, x - radius, y - radius, radius * 2, radius * 2);
}

// Light along the edge of the current path, from a wide halo to a white-hot line.
function rim({ ctx, accent }: Scene, strength: number) {
  ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
  for (const [color, size, alpha] of [[accent, 30, 0.16], [accent, 14, 0.3], ['#ff8fd6', 6, 0.55], ['#ffffff', 2, 0.95]] as const) {
    ctx.strokeStyle = color; ctx.lineWidth = size; ctx.globalAlpha = alpha * strength; ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

// Night sky. "reach" is how far from the tap the night has spread; "warp" pulls the stars into lines past the visitor.
function sky(scene: Scene, ms: number, reach: number, warp: number) {
  const { ctx, width, height, center, origin, haze } = scene;
  ctx.globalAlpha = 0.34 * smooth(clamp((ms - 220) / 500));
  ctx.fillStyle = haze; ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  const drift = 1 + ms * 0.00004;
  for (const { a, b, c, d } of SKY) {
    const x0 = a * width, y0 = b * height;
    const lit = clamp((reach - Math.hypot(x0 - origin.x, y0 - origin.y)) / 90);
    if (!lit) continue;
    const near = 0.35 + c * 0.9, move = drift + warp * near * 1.5, tail = drift + warp * near * 0.75;
    const x = center.x + (x0 - center.x) * move, y = center.y + (y0 - center.y) * move;
    ctx.globalAlpha = lit * (0.3 + 0.7 * c) * (0.6 + 0.4 * Math.sin(ms * 0.006 + d * 6.3));
    ctx.fillStyle = ctx.strokeStyle = d < 0.3 ? '#ffb3e6' : d < 0.6 ? '#b9c2ff' : '#ffffff';
    if (warp > 0.01) {
      ctx.lineWidth = 0.8 + c * 1.4;
      ctx.beginPath(); ctx.moveTo(center.x + (x0 - center.x) * tail, center.y + (y0 - center.y) * tail); ctx.lineTo(x, y); ctx.stroke();
    } else if (c > 0.82) { starPath(ctx, { x, y }, 4 + c * 4, 0, 0.06); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(x, y, 0.5 + c * 1.1, 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
}

// Tapering trail behind a moving light.
function trail({ ctx, accent }: Scene, at: (back: number) => Point, width: number, alpha: number) {
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const steps = 22;
  let next = at(0);
  for (let i = 1; i <= steps; i++) {
    const p = at(i / steps), left = 1 - i / steps;
    for (const [color, size, light] of [[accent, 3.2, 0.22], ['#ffd6f3', 1, 0.8]] as const) {
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(0.4, width * size * left); ctx.globalAlpha = alpha * light * left;
      ctx.beginPath(); ctx.moveTo(next.x, next.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
    next = p;
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

// Stardust shed along the route, which goes on twinkling and falling once the comet has passed.
function dust(scene: Scene, ms: number) {
  const { ctx, path } = scene;
  ctx.globalCompositeOperation = 'lighter';
  DUST.forEach(({ a, b, c, d }, i) => {
    const born = i / DUST.length * 0.92, age = ms - born * COVER_MS, life = 320 + a * 520;
    if (age <= 0 || age >= life) return;
    const p = path.at(born), t = age / life, spread = (14 + c * 46) * (1 - (1 - t) ** 3), angle = b * Math.PI * 2;
    ctx.globalAlpha = (1 - t) * (0.55 + 0.45 * Math.sin(age * 0.03 + d * 6));
    ctx.fillStyle = d < 0.4 ? '#ffffff' : d < 0.7 ? '#ff9adb' : scene.accent;
    starPath(ctx, { x: p.x + Math.cos(angle) * spread, y: p.y + Math.sin(angle) * spread + 26 * t * t }, (3 + d * 7) * (1 - t * 0.6), angle + t * 2, 0.08);
    ctx.fill();
  });
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

/** Cover, then hold for as long as the next page needs. "ms" counts from the tap. */
export function drawJourney(scene: Scene, ms: number): Ring {
  const { ctx, width, height, origin, center, heart, unit, path, brand } = scene;
  const night = clamp(ms / NIGHT_MS), full = fullRadius(origin, width, height);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (night < 1) {
    ctx.clearRect(0, 0, width, height);
    const star = (t: number) => { const e = clamp(t); starPath(ctx, origin, full * e ** 1.9, STAR_GEOMETRY.tilt - Math.PI / 2 * (1 - easeInOut(e)), BODY * e); };
    ctx.fillStyle = brand;
    ctx.globalAlpha = 0.28; star(night * 1.12 + 0.12); ctx.fill();
    ctx.globalAlpha = 0.9; star(night * 1.06 + 0.04); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = NIGHT; star(night); ctx.fill();
    rim(scene, 1);
  } else { ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, width, height); }
  sky(scene, ms, full * night ** 1.9 * 0.42, 0);
  dust(scene, ms);

  const t = clamp(ms / COVER_MS), size = STAR_GEOMETRY.radius * unit, landed = ms - COVER_MS;
  const [start, end] = path.orbit, dive = clamp((t - end) / (1 - end));
  if (t < 1) {
    trail(scene, back => path.at(Math.max(0, t - back * 0.2)), 5, 1 - dive * 0.7);
    const p = path.at(t);
    ctx.globalCompositeOperation = 'lighter'; stamp(scene, p, mix(46, 80, dive), clamp(ms / 60)); ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1; ctx.fillStyle = '#fff';
    starPath(ctx, p, mix(Math.max(16, size * 0.34), size, dive ** 2), STAR_GEOMETRY.tilt - (1 - t) ** 1.6 * Math.PI * 3, 0.1 * (1 - dive)); ctx.fill();
  } else {
    // Landing: a flash, a wave of light, and a star that settles then breathes.
    const calm = clamp(landed / 380), wave = clamp(landed / 520);
    ctx.globalCompositeOperation = 'lighter';
    stamp(scene, heart, mix(size * 2.1, size * 1.1, calm), mix(0.95, 0.4, calm));
    if (wave < 1) {
      ctx.strokeStyle = scene.accent; ctx.lineWidth = 4 * (1 - wave) + 0.5; ctx.globalAlpha = 0.6 * (1 - wave) ** 1.5;
      ctx.beginPath(); ctx.arc(center.x, center.y, RING_RADIUS * unit * mix(0.4, 3.4, 1 - (1 - wave) ** 3), 0, 7); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    const spring = 1 + 0.2 * Math.exp(-landed / 110) * Math.cos(landed / 48), breath = 1 - 0.09 * (1 - Math.cos(Math.max(0, landed - 380) / 260)) / 2;
    starPath(ctx, heart, size * (landed < 380 ? spring : breath), STAR_GEOMETRY.tilt, 0);
    ctx.globalAlpha = 1; ctx.fillStyle = REST; ctx.fill();
    ctx.globalAlpha = 1 - calm; ctx.fillStyle = '#fff'; ctx.fill();
    // A page that takes its time: a light keeps circling the ring.
    const wait = clamp((landed - 500) / 400);
    if (wait) {
      const angle = path.from + (landed - 500) * 0.0055, circling = (back: number) => ({ x: center.x + RING_RADIUS * unit * Math.cos(angle - back * 1.5), y: center.y + RING_RADIUS * unit * Math.sin(angle - back * 1.5) });
      trail(scene, circling, 3.5, wait);
      ctx.globalCompositeOperation = 'lighter'; stamp(scene, circling(0), 22, wait); ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }
  return { traced: clamp((t - start) / (end - start)), from: path.from, turn: Math.max(0, landed) * 0.03, scale: 1, opacity: 1 };
}

/** The star of the emblem becomes the window onto the new page. "ms" counts from the start of the opening, "before" is the time already spent. */
export function drawOpening(scene: Scene, ms: number, before: number): Ring {
  const { ctx, width, height, heart, unit, brand } = scene;
  const t = clamp(ms / OPEN_MS), small = STAR_GEOMETRY.radius * unit, full = fullRadius(heart, width, height);
  // The star gathers itself before it bursts open.
  const gather = 1 - 0.22 * Math.sin(Math.PI * clamp(t / 0.26));
  const star = (at: number) => { const e = clamp(at); starPath(ctx, heart, (small + (full - small) * e ** 2.8) * gather, STAR_GEOMETRY.tilt + Math.PI / 2 * easeInOut(e), BODY * clamp(e * 1.25)); };
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, width, height);
  sky(scene, before + ms, Infinity, t * t * 1.6);
  ctx.globalCompositeOperation = 'lighter';
  stamp(scene, heart, small * mix(1.1, 7, t), 0.4 + 0.5 * Math.sin(Math.PI * clamp(t * 1.4)));
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = brand;
  ctx.globalAlpha = 0.28 * clamp(t * 6); star(t + 0.09); ctx.fill();
  ctx.globalAlpha = 0.9 * clamp(t * 6); star(t + 0.035); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-out'; star(t); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  // The star itself, white with light, clears as it turns into the window.
  const veil = 1 - clamp((t - 0.16) / 0.34);
  if (veil) {
    ctx.fillStyle = REST; ctx.globalAlpha = veil; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.globalAlpha = veil * clamp(t / 0.16); ctx.fill();
  }
  rim(scene, clamp(t * 5));
  // Sparks thrown over the new page.
  const flight = clamp((t - 0.2) / 0.8);
  if (flight > 0 && flight < 1) {
    ctx.globalCompositeOperation = 'lighter';
    for (const { a, b, c, d } of SPARKS) {
      const angle = a * Math.PI * 2, reach = small * 0.4 + (1 - (1 - flight) ** 2.2) * (0.25 + b * 0.75) * Math.max(width, height) * 0.55;
      ctx.globalAlpha = (1 - flight) ** 1.2 * (0.6 + 0.4 * Math.sin(ms * 0.03 + d * 6));
      ctx.fillStyle = d < 0.45 ? '#ffffff' : d < 0.72 ? '#ff9adb' : scene.accent;
      starPath(ctx, { x: heart.x + Math.cos(angle) * reach, y: heart.y + Math.sin(angle) * reach }, 5 + c * 12, angle + flight * 3, 0.08); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;
  const out = clamp(t / 0.6) ** 2.2;
  return { traced: 1, from: scene.path.from, turn: (before - COVER_MS) * 0.03 + out * 90, scale: gather + out * 3.2, opacity: 1 - out };
}
