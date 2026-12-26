const { test, expect } = require('@playwright/test');
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

test('a link to another page plays the emblem transition, then gives the page back', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/contact');
  // Every phase the curtain goes through is recorded.
  await page.evaluate(() => {
    const curtain = document.querySelector('.page-transition');
    window.phases = [];
    new MutationObserver(() => window.phases.push(curtain.dataset.phase)).observe(curtain, { attributeFilter: ['data-phase'] });
  });
  const curtain = page.locator('.page-transition');
  await page.locator('.nav-mega-item > a').click();
  await expect(page).toHaveURL(/\/catalogue$/);
  await expect(curtain).toHaveAttribute('data-phase', 'idle');
  expect(await page.evaluate(() => window.phases)).toEqual(['cover', 'hold', 'open', 'idle']);
  // A click in the page that has just opened works, and history goes back without the curtain.
  await page.locator('.product-image').first().click();
  await expect(page).toHaveURL(/\/produit\//);
  await expect(curtain).toHaveAttribute('data-phase', 'idle');
  const before = await page.evaluate(() => window.phases.length);
  await page.goBack();
  await expect(page).toHaveURL(/\/catalogue$/);
  await expect(page.locator('.product-card').first()).toBeVisible();
  expect(await page.evaluate(() => window.phases.length)).toBe(before);
  expect(errors).toEqual([]);
});

test('reduced motion goes straight to the page', async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto('/contact');
  await page.evaluate(() => { window.moved = false; new MutationObserver(() => { window.moved = true; }).observe(document.querySelector('.page-transition'), { attributeFilter: ['data-phase'] }); });
  await page.locator('.nav-mega-item > a').click();
  await expect(page).toHaveURL(/\/catalogue$/);
  expect(await page.evaluate(() => window.moved)).toBe(false);
  await page.close();
});

for (const locale of ['fr', 'ar']) test(`phone (${locale}): bottom navigation, purchase bar and no sideways overflow`, async ({ browser }) => {
  const context = await browser.newContext(phone);
  await context.addCookies([{ name: 'ionara_locale', value: locale, url: 'http://127.0.0.1:3100' }]);
  const page = await context.newPage();
  await page.goto('/');
  // The badge of the Next.js dev server sits on the bottom navigation.
  const noBadge = () => page.addStyleTag({ content: 'nextjs-portal { display: none; }' });
  await noBadge();
  const bar = page.locator('.tab-bar');
  await expect(bar.locator('a, button')).toHaveCount(5);
  for (const box of await bar.locator('a, button').evaluateAll(all => all.map(el => el.getBoundingClientRect().toJSON()))) { expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44); }
  await bar.locator('a[href="/catalogue"]').tap();
  await expect(page).toHaveURL(/\/catalogue$/);
  await expect(bar.locator('a[href="/catalogue"]')).toHaveAttribute('aria-current', 'page');
  // The product page swaps the navigation for its purchase bar, which leads to the cart.
  await page.goto('/produit/pack-1000-games');
  await noBadge();
  await expect(bar).toBeHidden();
  await page.locator('.mobile-buy-bar .button').tap();
  await expect(page).toHaveURL(/\/panier$/);
  await expect(page.locator('.mobile-buy-bar')).toBeVisible();
  for (const path of ['/', '/catalogue', '/produit/pack-1000-games', '/panier', '/contact', '/guides', '/conditions']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBeTruthy();
  }
  await context.close();
});
