const { test, expect } = require('@playwright/test');
test('a delivered account shows its warranty and its guide, and a Robux order shows its guide before delivery', async ({ page }) => {
  const send = async (method, path, data) => {
    const res = await page.request[method]('/api' + path, { data, headers: { Origin: 'http://127.0.0.1:3100' } });
    expect(res.ok(), path + ' ' + res.status()).toBeTruthy();
    return res.json();
  };
  // The browser tests share one database and shop.spec.cjs registers this admin: this file is named to run after it.
  const admin = { username: 'Shop Admin', email: 'admin@example.com', password: 'browser-password-123' };
  const signIn = await page.request.post('/api/auth/login', { data: admin, headers: { Origin: 'http://127.0.0.1:3100' } });
  if (!signIn.ok()) await send('post', '/auth/register', admin);
  const product = { image: '/assets/games/gta-6.png', featured: false, inStock: true, prices: { TND: 20, EUR: null, USD: null }, keyGames: [] };
  await send('post', '/admin/products', { ...product, slug: 'guide-steam', title: 'Guide Steam account', platform: 'Steam', category: 'steam' });
  await send('post', '/admin/products', { ...product, slug: 'guide-robux', title: 'Guide Robux', platform: 'Roblox', category: 'currencies' });
  await send('post', '/admin/accounts', { productSlug: 'guide-steam', accounts: [{ login: 'guide_01', secret: 'pw' }] });
  const order = async slug => (await send('post', '/orders', { customer: { name: 'Client', phone: '+21622123456' }, currency: 'TND', requestId: crypto.randomUUID(), items: [{ slug, quantity: 1 }] })).order.orderNumber;

  const steam = await order('guide-steam');
  await page.goto('/mes-commandes/' + steam);
  await expect(page.locator('.od-hero')).toBeVisible();
  await expect(page.locator('.order-guides')).toHaveCount(0);
  await send('patch', '/orders/' + steam, { paymentStatus: 'paid', status: 'delivered' });
  await page.reload();
  await expect(page.locator('.warranty-badge')).toContainText('30 jours restants');
  await expect(page.locator('.order-guides')).toContainText('Compte Steam (mode hors ligne)');

  await page.goto('/mes-commandes/' + await order('guide-robux'));
  await expect(page.locator('.order-guides')).toContainText("nom d'utilisateur Roblox");

  await page.goto('/produit/guide-steam');
  await page.getByRole('link', { name: "Comment l'activer", exact: true }).click();
  await expect(page).toHaveURL(/\/guides#steam-account$/);
  await expect(page.locator('#steam-account')).toBeInViewport();
});
