// Records the accent colour of the covers added by hand to public/assets/covers (the Instagram products),
// which make-covers.mjs does not know about. Existing entries and image files are left as they are.
// Run after adding a cover there:  npm run cover-colors   (from the frontend folder)
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { accentOf } from '../src/lib/accent.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const coversDir = path.join(root, 'public/assets/covers');
const manifestFile = path.join(root, 'src/lib/covers.json');

const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
const known = new Set(Object.values(manifest).map(cover => cover.src));
for (const file of (await readdir(coversDir)).filter(f => /\.(webp|png|jpe?g)$/i.test(f)).sort()) {
  const src = '/assets/covers/' + file;
  if (known.has(src)) continue;
  const pixels = await sharp(path.join(coversDir, file)).resize(24, 30, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  manifest[src] = { src, color: accentOf(pixels, 3) };
  console.log(file + ' ' + manifest[src].color);
}
await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
