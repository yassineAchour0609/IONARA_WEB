// Used by the cover scripts (Node) and by the shop (src/lib/useTint.ts), so both give the same colour.

const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

/**
 * A calm accent taken from a cover (used to tint its card and page): the main hue of its
 * colourful pixels, kept dark and moderately saturated so white text stays readable on it.
 * @param {ArrayLike<number>} data raw pixels of the cover, reduced to about 24 x 30
 * @param {3 | 4} channels values per pixel
 */
export function accentOf(data, channels) {
  // Colourful pixels sorted by hue, in 24 slices of 15 degrees.
  const slices = new Float64Array(24);
  const pixels = [];
  let weight = 0;
  for (let i = 0; i < data.length; i += channels) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (s < 0.3 || l < 0.15 || l > 0.85) continue;
    const h = ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
    pixels.push([h, d]); slices[Math.floor(h / 15) % 24] += d; weight += d;
  }
  // The strongest group of neighbouring hues wins: an average over all of them would mix blue and orange into a muddy green.
  let peak = 0, best = -1;
  for (let i = 0; i < 24; i++) {
    const sum = slices[(i + 23) % 24] + slices[i] + slices[(i + 1) % 24];
    if (sum > best) { best = sum; peak = i * 15 + 7.5; }
  }
  let shift = 0, near = 0;
  for (const [h, d] of pixels) {
    const gap = ((h - peak + 540) % 360) - 180;
    if (Math.abs(gap) <= 22.5) { shift += gap * d; near += d; }
  }
  const hue = weight > 2 && near ? (peak + shift / near + 360) % 360 : 230;
  const sat = weight > 2 ? 0.45 : 0.2, light = 0.3;
  // HSL -> RGB
  const c = (1 - Math.abs(2 * light - 1)) * sat, h = hue / 60, xx = c * (1 - Math.abs(h % 2 - 1)), m = light - c / 2;
  const [r, g, b] = h < 1 ? [c, xx, 0] : h < 2 ? [xx, c, 0] : h < 3 ? [0, c, xx] : h < 4 ? [0, xx, c] : h < 5 ? [xx, 0, c] : [c, 0, xx];
  return hex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
