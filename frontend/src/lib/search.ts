// Same matching as backend/lib/search.js: accent and case insensitive, every word must match.
export const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const searchWords = (query: string) => fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 8);
export function matchesSearch(haystack: string, query: string) {
  const text = fold(haystack);
  return searchWords(query).every(term => text.includes(term));
}
