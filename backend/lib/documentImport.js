// Turns a document uploaded from the admin panel (Word, PDF, Excel, CSV, text, JSON…) into a product draft:
// it reads the text, finds the title, price, platform and description lines, keeps the game list, picks the
// best-known games as highlights and writes a short sales description. The admin reviews the draft before saving.
const zip = require('./zip');
const { POPULAR_GAMES } = require('./popularGames');
const { LIBRARY_MAX } = require('./productInput');

const MAX_TEXT = 3 * 1024 * 1024;

/* ---------------- Text extraction ---------------- */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeXml = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ''; }
  return ENTITIES[e.toLowerCase()] ?? m;
});
const stripTags = s => decodeXml(s.replace(/<[^>]*>/g, ''));

function docxText(file) {
  const xml = file.text('word/document.xml');
  if (xml === null) throw new Error('UNREADABLE');
  return stripTags(xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n'));
}

function xlsxText(file) {
  const shared = [];
  const sst = file.text('xl/sharedStrings.xml');
  if (sst) for (const si of sst.match(/<si>[\s\S]*?<\/si>/g) || []) shared.push(stripTags((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).join('')));
  const sheets = file.names().filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
  if (!sheets.length) throw new Error('UNREADABLE');
  const lines = [];
  for (const sheet of sheets) {
    for (const row of file.text(sheet).match(/<row[^>]*>[\s\S]*?<\/row>/g) || []) {
      const cells = [];
      for (const cell of row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
        const type = (cell.match(/\bt="([^"]+)"/) || [])[1];
        const value = (cell.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        if (type === 's') cells.push(shared[Number(value)] ?? '');
        else if (type === 'inlineStr') cells.push(stripTags((cell.match(/<is>([\s\S]*?)<\/is>/) || ['', ''])[1]));
        else cells.push(value === undefined ? '' : decodeXml(value));
      }
      lines.push(cells.join('\t'));
    }
  }
  return lines.join('\n');
}

function odfText(file) {
  const xml = file.text('content.xml');
  if (xml === null) throw new Error('UNREADABLE');
  return stripTags(xml.replace(/<text:tab\/>/g, '\t').replace(/<text:line-break\/>/g, '\n').replace(/<\/text:(p|h)>/g, '\n').replace(/<\/table:table-cell>/g, '\t').replace(/<\/table:table-row>/g, '\n'));
}

function htmlText(html) {
  return stripTags(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n').replace(/<\/t[dh]>/gi, '\t'));
}

function rtfText(rtf) {
  return rtf.replace(/\{\\\*[^{}]*\}/g, '').replace(/\\par[d]?\b ?/g, '\n').replace(/\\tab ?/g, '\t')
    .replace(/\\'([0-9a-f]{2})/gi, (m, h) => Buffer.from([parseInt(h, 16)]).toString('latin1'))
    .replace(/\\u(-?\d+) ?\??/g, (m, n) => String.fromCharCode((Number(n) + 65536) % 65536))
    .replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
}

function plainText(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.subarray(2).toString('utf16le');
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return Buffer.from(buffer.subarray(2)).swap16().toString('utf16le');
  const utf8 = buffer.toString('utf8').replace(/^﻿/, '');
  // Windows-1252 / Latin-1 files show replacement characters when read as UTF-8.
  return (utf8.match(/�/g) || []).length > 3 ? buffer.toString('latin1') : utf8;
}

async function pdfText(buffer) {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  return text.join('\n');
}

async function extractText(buffer, fileName = '') {
  const ext = (String(fileName).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
  let text;
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') text = await pdfText(buffer);
  else if (buffer.readUInt32LE(0) === 0x04034b50) {
    const file = zip.open(buffer);
    const names = file.names();
    if (names.includes('word/document.xml')) text = docxText(file);
    else if (names.includes('xl/workbook.xml')) text = xlsxText(file);
    else if (names.includes('content.xml')) text = odfText(file);
    else throw new Error('UNSUPPORTED');
  } else if (buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) {
    throw new Error('UNSUPPORTED'); // Old binary .doc / .xls: ask for .docx / .xlsx / PDF.
  } else {
    const raw = plainText(buffer);
    if (ext === 'rtf' || raw.startsWith('{\\rtf')) text = rtfText(raw);
    else if (['html', 'htm'].includes(ext) || /^\s*<(!doctype html|html)/i.test(raw)) text = htmlText(raw);
    else text = raw;
  }
  return text.replace(/\r\n?/g, '\n').replace(/ /g, ' ').slice(0, MAX_TEXT);
}

/* ---------------- Analysis ---------------- */
const fold = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const KEYS = {
  title: /^(titre|title|nom( du produit)?|produit|product|name|offre|article)$/,
  price: /^(prix|price|tarif|cout|montant|prix de vente|price tnd|prix tnd)$/,
  platform: /^(plateforme|platform|launcher|support|store)$/,
  description: /^(description|desc|details?|a propos|about|presentation|infos?|informations?)$/,
  category: /^(categorie|category|type|rayon)$/,
  region: /^(region|zone)$/,
  image: /^(image|photo|cover|couverture|visuel)$/,
  trailer: /^(trailer|bande annonce|video)$/,
  stock: /^(stock|disponibilite|availability|quantite)$/,
};
const GAME_HEADERS = /^(liste( complete)? des jeux|liste|jeux( inclus| disponibles| du compte| du pack)?|games?( list| included)?|library|bibliotheque|titres?|contenu( du pack)?)\s*(\(\s*\d[\d\s.,]*\s*\))?\s*:?$/;
const PLATFORMS = [
  [/\bsteam\b/, 'Steam'], [/\b(playstation|psn|ps5|ps4)\b/, 'PlayStation'], [/\b(xbox|game ?pass)\b/, 'Xbox'],
  [/\bepic( games)?\b/, 'Epic Games'], [/\b(ubisoft|uplay)\b/, 'Ubisoft Connect'], [/\b(ea app|origin)\b/, 'EA App'],
  [/\brockstar\b/, 'Rockstar'], [/\b(riot|valorant)\b/, 'Riot Games'], [/\bbattle\.?net\b/, 'Battle.net'], [/\bgog\b/, 'GOG'],
  [/\bnintendo|switch\b/, 'Nintendo'], [/\broblox\b/, 'Roblox'],
];
const CURRENCY = [
  [/(\d[\d\s]*(?:[.,]\d{1,3})?)\s*(?:dt|tnd|dinars?|د\.?ت)(?![a-z])/i, 'TND'], [/(?:dt|tnd)\s*(\d[\d\s]*(?:[.,]\d{1,3})?)/i, 'TND'],
  [/(\d[\d\s]*(?:[.,]\d{1,2})?)\s*(?:€|eur|euros?)(?![a-z])/i, 'EUR'], [/(?:€|eur)\s*(\d[\d\s]*(?:[.,]\d{1,2})?)/i, 'EUR'],
  [/(\d[\d\s]*(?:[.,]\d{1,2})?)\s*(?:\$|usd|dollars?)/i, 'USD'], [/(?:\$|usd)\s*(\d[\d\s]*(?:[.,]\d{1,2})?)/i, 'USD'],
];

const toNumber = s => { const n = Number(String(s).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 && n < 1e6 ? n : null; };

function findPrices(text) {
  const prices = {};
  for (const [re, code] of CURRENCY) {
    if (prices[code] !== undefined) continue;
    const m = re.exec(text);
    if (m) { const n = toNumber(m[1]); if (n !== null) prices[code] = n; }
  }
  return prices;
}

// Removes list bullets, numbering ("1.", "12)", "#4 -") and checkbox marks before a game title.
function cleanLine(line) {
  return line
    .replace(/^[\s\-–—•·*▪►▶✓✔☑✅🎮+>~|-​-‍﻿]+/u, '')
    .replace(/^(?:#|n°|no\.?)?\s*\d{1,5}\s*[.)\]:-]\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function looksLikeProse(line) {
  const words = line.split(' ').length;
  return line.length > 110 || (words >= 12 && /[.!?:]$/.test(line)) || (words >= 16);
}

// Picks a column of game titles when the document is a table (CSV, Excel, tab separated).
function tableColumn(lines) {
  for (const sep of ['\t', ';', '|', ',']) {
    const counts = lines.map(l => l.split(sep).length - 1);
    const most = counts.filter(c => c > 0);
    if (most.length < Math.max(3, lines.length * 0.6)) continue;
    const rows = lines.map(l => l.split(sep).map(c => c.trim().replace(/^"(.*)"$/, '$1')));
    const header = rows[0].map(fold);
    let col = header.findIndex(h => /^(titre|title|nom|name|jeu|game|jeux|games|produit)$/.test(h));
    if (col < 0) col = header.findIndex(h => /\b(titre|title|nom|name|jeux?|games?)\b/.test(h) && h.length < 40);
    const hasHeader = col >= 0;
    if (!hasHeader) {
      // The column with the most distinct text values (not numbers, not prices).
      const width = Math.max(...rows.map(r => r.length));
      let best = -1;
      for (let c = 0; c < width; c++) {
        const values = rows.map(r => r[c] || '').filter(v => v && !/^[\d\s.,€$%:/-]+$/.test(v));
        const score = new Set(values).size;
        if (score > best) { best = score; col = c; }
      }
    }
    return { titles: rows.slice(hasHeader ? 1 : 0).map(r => r[col] || ''), separator: sep };
  }
  return null;
}

function fromJson(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  const pick = o => typeof o === 'string' ? o : (o && (o.title || o.name || o.nom || o.titre || o.game || o.jeu)) || '';
  if (Array.isArray(data)) return { games: data.map(pick), meta: {} };
  if (data && typeof data === 'object') {
    const list = data.games || data.jeux || data.library || data.bibliotheque || data.items || data.list || [];
    return { games: Array.isArray(list) ? list.map(pick) : [], meta: { title: data.title || data.titre || data.name || data.nom, price: data.price ?? data.prix, platform: data.platform || data.plateforme, description: data.description } };
  }
  return null;
}

function prettifyFileName(fileName) {
  const base = String(fileName || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!base || /^(document|doc|liste|list|untitled|sans titre|copie)\b/i.test(base) && base.length < 14) return '';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

const slugify = v => fold(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

function highlightsOf(games, max = 12) {
  const byKey = new Map(games.map(g => [fold(g).replace(/[^a-z0-9]+/g, ' ').trim(), g]));
  const keys = [...byKey.keys()];
  const picked = [];
  // One game per series ("Resident Evil 4" and "Resident Evil 2" share "resident evil"), for variety.
  const series = new Set();
  const seriesOf = g => fold(g).replace(/^the /, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 2).join(' ');
  for (const famous of POPULAR_GAMES) {
    const f = fold(famous).replace(/[^a-z0-9]+/g, ' ').trim();
    const hit = byKey.get(f) || keys.map(k => (k.startsWith(f + ' ') ? byKey.get(k) : null)).find(Boolean);
    if (hit && !picked.includes(hit) && !series.has(seriesOf(hit))) { picked.push(hit); series.add(seriesOf(hit)); }
    if (picked.length >= max) break;
  }
  // Not enough famous titles: complete with the first games of the list.
  for (const g of games) { if (picked.length >= Math.min(max, 8)) break; if (!picked.includes(g)) picked.push(g); }
  return picked;
}

function writeDescription({ platform, count, highlights, shared, offline }) {
  if (!count) return '';
  const top = highlights.slice(0, 4);
  const more = count > top.length;
  const names = more || top.length < 2 ? top.join(', ') : top.slice(0, -1).join(', ') + ' et ' + top[top.length - 1];
  const account = `un compte ${platform}${shared ? ' partagé' : ''}`;
  const parts = [
    count > 1 ? `Profitez de ${fmt(count)} jeux sur ${account}${offline ? ', à jouer en mode hors ligne' : ''}.` : `Profitez de ${names} sur ${account}.`,
    count > 1 && names ? `Au programme : ${names}${more ? ' et bien d’autres' : ''}.` : '',
    'Retrouvez la liste complète et cherchez vos jeux préférés juste en dessous avant de commander.',
    'Identifiants envoyés après confirmation de votre commande, avec l’aide de notre support.',
  ];
  return parts.filter(Boolean).join(' ');
}

function guessCategory(text, fallback) {
  const t = fold(text);
  if (/carte cadeau|gift ?card/.test(t)) return 'giftcards';
  if (/game ?pass|abonnement|subscription|\bpass\b/.test(t)) return 'passes';
  if (/precommande|pre-?order/.test(t)) return 'preorder';
  if (/\b(points|coins|credits|v-?bucks|robux|vp)\b/.test(t) && !/jeux|games/.test(t)) return 'currencies';
  return fallback;
}

function analyze(rawText, fileName = '') {
  const text = String(rawText || '');
  const meta = {};
  let candidates = [];
  const descriptionLines = [];
  let declaredCount = null;

  const json = /^\s*[[{]/.test(text) ? fromJson(text) : null;
  if (json) {
    candidates = json.games;
    Object.assign(meta, Object.fromEntries(Object.entries(json.meta).filter(([, v]) => v !== undefined && v !== null && v !== '')));
    if (typeof meta.price === 'number') meta.prices = { TND: meta.price };
    else if (meta.price) meta.prices = findPrices(String(meta.price));
  } else {
    const lines = text.split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
    const table = tableColumn(lines);
    const body = table ? table.titles : lines;
    // When the document announces its game list ("Liste des jeux :"), the lines before it describe the offer.
    const hasGameHeader = !table && body.some(l => GAME_HEADERS.test(fold(l.trim())));
    let inGames = false;
    for (const original of body) {
      const line = original.trim();
      if (!line) continue;
      const folded = fold(line);
      // "Clé : valeur" lines (title, price, platform, description…).
      const kv = /^([^:：=]{2,30})\s*[:：=]\s*(.*)$/.exec(line);
      const key = kv && Object.entries(KEYS).find(([, re]) => re.test(fold(kv[1]).trim()))?.[0];
      if (key) {
        const value = kv[2].trim();
        if (key === 'price') {
          // "Prix : 30" without a currency is in dinars.
          const found = findPrices(value);
          if (!Object.keys(found).length && toNumber(value) !== null) found.TND = toNumber(value);
          meta.prices = { ...(meta.prices || {}), ...found };
        } else if (key === 'description') { if (value) descriptionLines.push(value); }
        else if (value && !meta[key]) meta[key] = value;
        continue;
      }
      if (GAME_HEADERS.test(folded)) { inGames = true; continue; }
      const total = /^(?:total\s*:?\s*)?(\d[\d\s.,]*)\s*(jeux|games|titres|titles)\b/.exec(folded) || /^total\s*:?\s*(\d[\d\s.,]*)$/.exec(folded);
      if (total && line.length < 40) { declaredCount = toNumber(total[1].replace(/[.,]/g, '')); continue; }
      // Short lines with a price ("30 DT", "Prix 30dt / 9€") anywhere in the document.
      const prices = findPrices(line);
      if (Object.keys(prices).length && line.length < 60 && !inGames) { meta.prices = { ...prices, ...(meta.prices || {}) }; continue; }
      const cleaned = cleanLine(line);
      if (!cleaned || cleaned.length < 2) continue;
      if (hasGameHeader && !inGames && meta.title && cleaned.split(' ').length >= 4) { descriptionLines.push(cleaned); continue; }
      if (hasGameHeader && !inGames && !meta.title) { meta.title = cleaned; continue; }
      if (looksLikeProse(cleaned)) { if (!inGames || descriptionLines.length < 3) descriptionLines.push(cleaned); continue; }
      candidates.push(cleaned);
    }
    // Without a "Titre :" line, a heading-like first line (with no price, before the game list) is the title.
    if (!meta.title && candidates.length > 3) {
      const first = candidates[0];
      if (/\b(compte|account|pack|bundle|offre|steam|jeux|games|partag|shared|library|bibliotheque)\b/i.test(fold(first)) && first.split(' ').length >= 2) {
        meta.title = first; candidates.shift();
      }
    }
  }

  // Clean the game list: trim, drop noise and duplicates; the document's order is kept.
  const seen = new Set();
  const games = [];
  for (const entry of candidates) {
    const title = cleanLine(String(entry || '')).replace(/\s*[-–—]\s*(steam|epic|offline|hors ligne)$/i, '');
    if (!title || title.length < 2 || title.length > 150 || /^[\d\s.,:/-]+$/.test(title) || /^https?:\/\//i.test(title)) continue;
    const k = fold(title);
    if (seen.has(k)) continue;
    seen.add(k); games.push(title);
    if (games.length >= LIBRARY_MAX) break;
  }

  const everything = fold([fileName, meta.title, meta.platform, text.slice(0, 4000)].join(' '));
  const platform = meta.platform || PLATFORMS.find(([re]) => re.test(everything))?.[1] || 'Steam';
  const shared = /partag|shared/.test(everything);
  const offline = /hors ligne|offline/.test(everything);
  const highlights = highlightsOf(games);
  const count = games.length;
  const fileTitle = prettifyFileName(fileName);
  const title = (meta.title
    || (count > 1 ? `Compte ${platform}${shared ? ' partagé' : ''} · ${fmt(count)} jeux` : fileTitle)
    || fileTitle || `Compte ${platform}`).slice(0, 160);
  const slug = slugify(title) || 'produit-' + Date.now().toString(36);
  const category = meta.category && ['steam', 'preorder', 'nouveautes', 'passes', 'currencies', 'giftcards'].includes(fold(meta.category)) ? fold(meta.category) : guessCategory(title, 'steam');
  // The document's own words first, completed by a generated sales text about the included games.
  const description = [descriptionLines.join(' ').slice(0, 1000), writeDescription({ platform, count, highlights, shared, offline })].filter(Boolean).join('\n\n').slice(0, 2000);
  const prices = { TND: meta.prices?.TND ?? null, EUR: meta.prices?.EUR ?? null, USD: meta.prices?.USD ?? null };
  const image = meta.image && /^(\/[^\s]*|https:\/\/\S+)$/.test(meta.image) ? meta.image : `/api/products/${slug}/cover.svg`;

  const product = {
    slug, title, image, platform: platform.slice(0, 60), category, description,
    featured: true, inStock: !/^(0|non|no|rupture|epuise)/.test(fold(meta.stock || '')), active: true,
    accountField: /steam/i.test(platform) ? 'steamOffline' : '',
    prices, keyGames: highlights.slice(0, 12), library: games,
  };
  if (meta.trailer && /^https:\/\/\S+$/.test(meta.trailer)) product.trailerUrl = meta.trailer;
  return {
    product,
    report: {
      games: count,
      declaredCount,
      highlights: highlights.length,
      priceFound: Object.values(prices).some(v => v !== null),
      titleFound: Boolean(meta.title),
      descriptionFound: descriptionLines.length > 0,
      platform,
      autoCover: image.endsWith('/cover.svg'),
    },
  };
}

module.exports = { extractText, analyze };
