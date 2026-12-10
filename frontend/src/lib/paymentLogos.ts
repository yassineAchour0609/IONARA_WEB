// Official app icons (PNG, from the App Store / Google Play) replace the drawn SVG placeholders for these brands.
const OFFICIAL_PNG = new Set(['d17', 'flouci', 'wafacash', 'izi']);

export function paymentLogo(name: string): string {
  return `/assets/payments/${name}.${OFFICIAL_PNG.has(name) ? 'png' : 'svg'}`;
}
