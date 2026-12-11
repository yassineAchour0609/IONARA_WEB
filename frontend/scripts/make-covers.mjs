// Builds the store covers from the product visuals in public/assets/games.
//
// Most visuals are Instagram posters: the game art sits in a framed panel on the right,
// next to the IONARA logo, a price, an "order now" button and payment logos. In the store
// the cards already show the title and the live price, so only that panel is kept: the
// grid then reads like a game store and never shows a price that has gone stale.
// Visuals that are not posters are only resized. Every cover is a light WebP (the posters
// weigh 1.5 to 2 MB each), and the script records each cover's dominant colour.
//
// The gift card artworks (SVG) get the same treatment: the card itself is placed on a
// soft backdrop made from its own colours, like a packshot.
//
// Output: public/assets/covers/*.webp and src/lib/covers.json (image path -> cover).
// Run again after adding a visual:  node scripts/make-covers.mjs   (from the frontend folder)
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.join(root, 'public/assets/games');
const outDir = path.join(root, 'public/assets/covers');
const manifestFile = path.join(root, 'src/lib/covers.json');
const WIDTH = 640;

// Poster template (1080 x 1350): where the art panel usually is, and how far its edges may move.
const PANEL = { left: 492, top: 386, right: 1000, bottom: 1012 };
const DARK = 20; // mean brightness of the empty gutter around the panel is below this

const slugify = name => name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function grey(file) {
  const { data, info } = await sharp(file).greyscale().raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => data[y * info.width + x];
  const column = x => { let sum = 0, n = 0; for (let y = 500; y < 900; y += 4) { sum += at(x, y); n++; } return sum / n; };
  const row = y => { let sum = 0, n = 0; for (let x = 560; x < 940; x += 4) { sum += at(x, y); n++; } return sum / n; };
  return { info, column, row };
}

// Finds the art panel of a poster, or null when the image does not follow the template.
async function findPanel(file) {
  const meta = await sharp(file).metadata();
  if (meta.width !== 1080 || meta.height !== 1350) return null;
  const { column, row } = await grey(file);
  if (column(476) >= 12 || row(1040) >= 12) return null; // no dark gutter: not a poster
  const scan = (from, to, step, mean, fallback, min, max) => {
    for (let v = from; step > 0 ? v <= to : v >= to; v += step) if (mean(v) > DARK) return v >= min && v <= max ? v : fallback;
    return fallback;
  };
  const left = scan(478, 540, 1, column, PANEL.left, 480, 520);
  const right = scan(1012, 960, -1, column, PANEL.right, 975, 1012);
  const top = scan(366, 430, 1, row, PANEL.top, 370, 412);
  const bottom = scan(1036, 980, -1, row, PANEL.bottom, 985, 1036);
  const inset = 3;
  return { left: left + inset, top: top + inset, width: right - left - inset * 2, height: bottom - top - inset * 2 };
}

// Gift card artwork (800 x 1000 SVG): the card is the 540 x 320 rectangle at (130, 240).
async function giftCardCover(file) {
  const full = await sharp(file, { density: 144 }).png().toBuffer();
  const k = (await sharp(full).metadata()).width / 800;
  const card = await sharp(full).extract({ left: Math.round(130 * k), top: Math.round(240 * k), width: Math.round(540 * k), height: Math.round(320 * k) }).png().toBuffer();
  const W = WIDTH, H = WIDTH * 5 / 4, cw = 520, ch = Math.round(cw * 320 / 540);
  const backdrop = await sharp(card).resize(W, H, { fit: 'cover' }).blur(60).modulate({ brightness: 0.36, saturation: 0.85 }).png().toBuffer();
  const mask = Buffer.from(`<svg width="${cw}" height="${ch}"><rect width="${cw}" height="${ch}" rx="24" fill="#fff"/></svg>`);
  const face = await sharp(card).resize(cw, ch).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  const shadow = await sharp({ create: { width: cw + 80, height: ch + 80, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from(`<svg width="${cw + 80}" height="${ch + 80}"><rect x="40" y="52" width="${cw}" height="${ch}" rx="24" fill="#000" fill-opacity="0.5"/></svg>`) }])
    .blur(18).png().toBuffer();
  return sharp(backdrop).composite([
    { input: shadow, left: Math.round((W - cw - 80) / 2), top: Math.round((H - ch - 80) / 2) },
    { input: face, left: Math.round((W - cw) / 2), top: Math.round((H - ch) / 2) },
  ]);
}

const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

// A calm accent taken from the cover (used to tint the home spotlight): the average hue of
// its colourful pixels, kept dark and moderately saturated so white text stays readable on it.
async function accent(buffer) {
  const { data } = await sharp(buffer).resize(24, 30, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let x = 0, y = 0, weight = 0;
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (sat < 0.3 || l < 0.15 || l > 0.85) continue;
    const hue = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const angle = hue * Math.PI / 3;
    x += Math.cos(angle) * sat; y += Math.sin(angle) * sat; weight += sat;
  }
  const hue = weight > 2 ? ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360 : 230;
  const sat = weight > 2 ? 0.45 : 0.2, light = 0.3;
  // HSL -> RGB
  const c = (1 - Math.abs(2 * light - 1)) * sat, h = hue / 60, xx = c * (1 - Math.abs(h % 2 - 1)), m = light - c / 2;
  const [r, g, b] = h < 1 ? [c, xx, 0] : h < 2 ? [xx, c, 0] : h < 3 ? [0, c, xx] : h < 4 ? [0, xx, c] : h < 5 ? [xx, 0, c] : [c, 0, xx];
  return hex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

// Files already named like a URL slug come first, so duplicates share the cover named after them.
const plain = f => path.parse(f).name === slugify(path.parse(f).name) ? 0 : 1;
const isGiftCard = f => /-gift-card\.svg$/i.test(f);
const files = (await readdir(sourceDir)).filter(f => /\.(png|jpe?g|webp)$/i.test(f) || isGiftCard(f)).sort((a, b) => plain(a) - plain(b) || a.localeCompare(b));
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
const manifest = {};
const byContent = new Map();
for (const file of files) {
  const full = path.join(sourceDir, file);
  const hash = createHash('sha1').update(await readFile(full)).digest('hex');
  let cover = byContent.get(hash);
  if (!cover) {
    const panel = isGiftCard(file) ? null : await findPanel(full);
    let image = isGiftCard(file) ? await giftCardCover(full) : sharp(full);
    if (panel) image = image.extract(panel);
    const name = slugify(path.parse(file).name) + '.webp';
    const buffer = await image.resize({ width: WIDTH, withoutEnlargement: true }).webp({ quality: 80, effort: 6 }).toBuffer();
    await writeFile(path.join(outDir, name), buffer);
    cover = { src: '/assets/covers/' + name, color: await accent(buffer) };
    byContent.set(hash, cover);
    console.log((panel ? 'poster ' : isGiftCard(file) ? 'card   ' : 'image  ') + file + ' -> ' + name + ' (' + Math.round(buffer.length / 1024) + ' KB)');
  }
  manifest['/assets/games/' + file] = cover;
}
await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
console.log(Object.keys(manifest).length + ' images, ' + byContent.size + ' covers');
