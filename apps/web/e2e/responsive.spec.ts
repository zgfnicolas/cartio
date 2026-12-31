import { expect, test, type Page } from '@playwright/test';

import { menuItemName, merchantName, mockPublicApi } from './public-api';

const widths = [320, 360, 390, 600, 768, 1024, 1200, 1280, 1440];
const publicPaths = [
  '/asistente',
  '/definir-contrasena',
  '/verificar-email',
  '/quienes-somos',
  '/ingresar',
  '/registrarse',
  '/recuperar-contrasena',
  '/sumar-comercio',
  '/demo',
  '/terminos-y-privacidad',
];

/** Recorre los anchos y devuelve los que tienen scroll horizontal, con cuánto mide la página. */
async function overflowingWidths(page: Page): Promise<string[]> {
  const overflowing: string[] = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    const [content, viewport] = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return [scrollWidth, clientWidth] as const;
    });
    if (content > viewport) overflowing.push(`${width}px: la página mide ${content}px`);
  }
  return overflowing;
}

test.beforeEach(async ({ page }) => mockPublicApi(page));

test('rnf05 la portada no se desborda a lo ancho en ningún tamaño', async ({ page }) => {
  await page.goto('/');
  // Con los datos cargados: el desborde aparecía recién con los comercios destacados.
  await expect(
    page.getByRole('heading', { level: 4, name: merchantName, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver todos los platos' })).toBeVisible();
  await expect(page.locator('section[aria-labelledby="landing-hero-heading"]')).toContainText(
    merchantName,
  );

  expect(await overflowingWidths(page)).toEqual([]);
});

test('las secciones de la portada arrancan en el mismo margen', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 4, name: merchantName, exact: true }),
  ).toBeVisible();
  const headings = [
    page.getByRole('heading', { level: 1 }),
    page.getByRole('heading', { level: 2, name: 'Explorá tu zona' }),
    page.getByRole('heading', { level: 2, name: '¿Tenés un comercio gastronómico?' }),
  ];
  for (const heading of headings) await expect(heading).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    const lefts = await Promise.all(
      headings.map(async (heading) => Math.round((await heading.boundingBox())?.x ?? -1)),
    );
    expect(new Set(lefts).size, `a ${width}px: ${lefts.join(', ')}`).toBe(1);
  }
});

test('rnf05 en 320 px los títulos de la portada no se recortan a lo ancho', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  const name = page.getByRole('heading', { level: 4, name: merchantName, exact: true });
  await expect(name).toBeVisible();
  for (const text of [page.getByRole('heading', { level: 1 }), name]) {
    const [content, visible] = await text.evaluate(
      (element) => [element.scrollWidth, element.clientWidth] as const,
    );
    expect(content).toBeLessThanOrEqual(visible);
  }
});

test('rnf05 el catálogo de comercios no se desborda a lo ancho en ningún tamaño', async ({
  page,
}) => {
  await page.goto('/comercios');
  await expect(
    page.getByRole('heading', { level: 2, name: merchantName, exact: true }),
  ).toBeVisible();
  expect(await overflowingWidths(page)).toEqual([]);
});

test('rnf05 el catálogo de platos no se desborda a lo ancho en ningún tamaño', async ({ page }) => {
  await page.goto('/platos');
  await expect(page.getByText(menuItemName).first()).toBeVisible();
  expect(await overflowingWidths(page)).toEqual([]);
});

test('una URL vieja de la portada lleva al catálogo y conserva el filtro', async ({ page }) => {
  await page.goto('/?mode=platos&openNow=true');
  await expect(page).toHaveURL(/\/platos\?openNow=true$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Platos' })).toBeVisible();
});

test('rnf05 la ficha del comercio no se desborda a lo ancho en ningún tamaño', async ({ page }) => {
  await page.goto('/comercios/comercio-1');
  await expect(
    page.getByRole('heading', { level: 1, name: merchantName, exact: true }),
  ).toBeVisible();
  await expect(page.getByText(menuItemName).first()).toBeVisible();
  expect(await overflowingWidths(page)).toEqual([]);
});

for (const path of publicPaths) {
  test(`rnf05 ${path} no se desborda a lo ancho en ningún tamaño`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await overflowingWidths(page)).toEqual([]);
  });
}
