// Product cover drawn as an SVG from the product data: platform colours, the number of included games,
// a few game names in the background and the product title. Used by products imported from a document,
// so a new product looks finished without uploading a picture. Every text is escaped; the SVG has no script.

const THEMES = [
  { test: /steam/i, label: 'STEAM', from: '#06101d', mid: '#12304d', to: '#1d5a85', accent: '#66c0f4' },
  { test: /playstation|psn|ps[45]/i, label: 'PLAYSTATION', from: '#020b24', mid: '#0a2a78', to: '#0070d1', accent: '#7fb5ff' },
  { test: /xbox|game ?pass/i, label: 'XBOX', from: '#04150a', mid: '#0d3d17', to: '#107c10', accent: '#9bf00b' },
  { test: /epic/i, label: 'EPIC GAMES', from: '#0b0b0d', mid: '#1f1f25', to: '#3a3a46', accent: '#f5f5f5' },
  { test: /ubisoft|uplay/i, label: 'UBISOFT', from: '#030a1f', mid: '#0b2a6b', to: '#1667d9', accent: '#8ec5ff' },
  { test: /\bea\b|origin/i, label: 'EA', from: '#1a0407', mid: '#4d0b12', to: '#c8102e', accent: '#ff7a8a' },
  { test: /riot|valorant/i, label: 'RIOT', from: '#1a0507', mid: '#4a0f16', to: '#d13639', accent: '#ff8a8c' },
  { test: /rockstar/i, label: 'ROCKSTAR', from: '#140c00', mid: '#3d2700', to: '#fcaf17', accent: '#ffd36b' },
];
const DEFAULT_THEME = { label: '', from: '#0d0820', mid: '#2a1660', to: '#6b3df0', accent: '#b9a2ff' };

const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const formatCount = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// Greedy word wrap with an average glyph width; long words are cut.
function wrap(text, fontSize, width, maxLines) {
  const perLine = Math.max(6, Math.floor(width / (fontSize * 0.56)));
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? line + ' ' + word : word;
    if (next.length <= perLine) { line = next; continue; }
    if (line) lines.push(line);
    line = word.length > perLine ? word.slice(0, perLine - 1) + '…' : word;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/.{0,2}$/, '') + '…';
    return kept;
  }
  return lines;
}

function coverSvg(product) {
  const theme = THEMES.find(t => t.test.test(product.platform || '') || t.test.test(product.title || '')) || DEFAULT_THEME;
  const games = Array.isArray(product.library) ? product.library : [];
  const count = games.length || product.libraryCount || 0;
  const label = theme.label || String(product.platform || '').toUpperCase().slice(0, 18);
  const highlights = (product.keyGames?.length ? product.keyGames : games).slice(0, 14);
  const W = 600, H = 750;
  const font = "'Segoe UI', 'Inter', 'Helvetica Neue', Arial, sans-serif";

  // Background: faint game names on tilted rows.
  const rows = [];
  for (let i = 0; i < 16 && highlights.length; i++) {
    const names = [0, 1, 2].map(k => highlights[(i * 3 + k) % highlights.length]).join('   •   ');
    rows.push(`<text x="-40" y="${40 + i * 52}" font-size="26" font-weight="700" fill="#fff" opacity="${i % 2 ? 0.05 : 0.08}">${escape(names)}</text>`);
  }

  const titleLines = wrap(product.title || '', 40, W - 96, 3);
  const titleY = H - 70 - (titleLines.length - 1) * 48;
  const title = titleLines.map((l, i) => `<text x="48" y="${titleY + i * 48}" font-size="40" font-weight="800" fill="#fff">${escape(l)}</text>`).join('');

  const hero = count
    ? `<text x="48" y="330" font-size="${count >= 10000 ? 128 : 150}" font-weight="900" fill="url(#num)" letter-spacing="-4">${escape(formatCount(count))}</text>
       <text x="52" y="384" font-size="30" font-weight="800" fill="${theme.accent}" letter-spacing="9">${count > 1 ? 'JEUX INCLUS' : 'JEU INCLUS'}</text>
       <rect x="52" y="408" width="90" height="6" rx="3" fill="${theme.accent}"/>`
    : `<rect x="52" y="300" width="90" height="6" rx="3" fill="${theme.accent}"/>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${font}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${theme.from}"/><stop offset=".55" stop-color="${theme.mid}"/><stop offset="1" stop-color="${theme.to}"/></linearGradient>
    <radialGradient id="glow" cx=".85" cy=".1" r=".75"><stop offset="0" stop-color="${theme.accent}" stop-opacity=".45"/><stop offset="1" stop-color="${theme.accent}" stop-opacity="0"/></radialGradient>
    <radialGradient id="glow2" cx=".05" cy=".95" r=".6"><stop offset="0" stop-color="${theme.to}" stop-opacity=".6"/><stop offset="1" stop-color="${theme.to}" stop-opacity="0"/></radialGradient>
    <linearGradient id="num" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${theme.accent}"/></linearGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".65"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <g transform="rotate(-14 300 375)">${rows.join('')}</g>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect width="${W}" height="${H}" fill="url(#glow2)"/>
  <circle cx="520" cy="110" r="150" fill="none" stroke="${theme.accent}" stroke-opacity=".25" stroke-width="2"/>
  <circle cx="520" cy="110" r="210" fill="none" stroke="${theme.accent}" stroke-opacity=".12" stroke-width="2"/>
  <rect width="${W}" height="${H}" fill="url(#shade)"/>
  ${label ? `<g><rect x="48" y="48" rx="18" height="36" width="${label.length * 13 + 40}" fill="#000" fill-opacity=".35" stroke="${theme.accent}" stroke-opacity=".6"/><text x="68" y="73" font-size="17" font-weight="800" fill="#fff" letter-spacing="3">${escape(label)}</text></g>` : ''}
  ${hero}
  ${title}
  <text x="${W - 48}" y="${H - 28}" text-anchor="end" font-size="15" font-weight="800" fill="#fff" fill-opacity=".55" letter-spacing="4">IONARA</text>
</svg>`;
}

module.exports = { coverSvg };
