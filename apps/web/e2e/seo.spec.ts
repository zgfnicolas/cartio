// SEO y AEO (#449): lo que ve un buscador, sin ejecutar JavaScript.
import { expect, test } from '@playwright/test';

import { mockPublicApi } from './public-api';

test('robots.txt, sitemap.xml y llms.txt responden', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain('Disallow: /panel');

  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain('/quienes-somos</loc>');

  const llms = await request.get('/llms.txt');
  expect(llms.status()).toBe(200);
  expect(llms.headers()['content-type']).toContain('text/plain');

  expect((await request.get('/og.jpg')).headers()['content-type']).toBe('image/jpeg');
});

for (const [path, type] of [
  ['/', 'WebSite'],
  ['/quienes-somos', 'FAQPage'],
] as const) {
  test(`${path} llega del servidor con metadatos y JSON-LD`, async ({ page, request }) => {
    const html = await (await request.get(path)).text();
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('property="og:image"');
    expect(html).toContain('name="twitter:card"');
    expect(html).toContain('type="application/ld+json"');

    const violations: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes("directive 'script-src")) violations.push(message.text());
    });
    await mockPublicApi(page);
    await page.goto(path, { waitUntil: 'networkidle' });

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(blocks.join()).toContain(`"${type}"`);
    expect(violations).toEqual([]);
  });
}
