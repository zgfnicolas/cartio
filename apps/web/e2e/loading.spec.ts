// Carga de la portada (#448, RNF-03): qué llega en el HTML, qué se pide recién al bajar y cuánto
// se corre el contenido cuando la API tarda.
import { expect, test, type Page } from '@playwright/test';

import { mockPublicApi } from './public-api';
import { mockSession } from './session-api';

const heroTitle = 'Elegí qué comer hoy, sumá sellos y canjeá recompensas';
const phone = { width: 390, height: 844 };

/** Lo pedido por la página: el nombre de cada foto y el contenido de cada script. */
function watchRequests(page: Page) {
  const images: string[] = [];
  const scripts: Promise<string>[] = [];
  // Un script que no se pudo leer no puede contar como "no contiene el texto".
  const unread: string[] = [];
  page.on('response', (response) => {
    const url = response.url();
    if (url.includes('/images/editorial/')) images.push(url.split('/').pop()!);
    if (url.endsWith('.js')) {
      scripts.push(
        response.text().catch(() => {
          unread.push(url);
          return '';
        }),
      );
    }
  });
  return {
    images,
    /** Si algún script descargado contiene ese texto. */
    async downloaded(text: string): Promise<boolean> {
      const contents = await Promise.all(scripts);
      expect(unread).toEqual([]);
      return contents.some((script) => script.includes(text));
    },
  };
}

test.use({ viewport: phone, contextOptions: { reducedMotion: 'no-preference' } });

test.beforeEach(async ({ page }) => mockPublicApi(page));

test('rnf03 sin sesión, el HTML del servidor ya trae el título del hero', async ({ request }) => {
  const html = await (await request.get('/')).text();

  expect(html).toContain(heroTitle);
  expect(html).not.toContain('¿Qué comemos hoy');
});

// La CSP bloquea los atributos `style` que llegan en el HTML: lo que dependa de ellos se pierde.
// `/comercios` queda afuera: las pestañas de Radix mandan dos que no cambian nada a la vista.
for (const path of ['/', '/platos', '/quienes-somos']) {
  test(`${path} no manda atributos style desde el servidor`, async ({ request }) => {
    const html = await (await request.get(path)).text();

    expect(html).not.toContain(' style="');
  });
}

test('rnf03 lo de abajo se pide recién al acercarse', async ({ page }) => {
  const requests = watchRequests(page);
  await page.goto('/', { waitUntil: 'networkidle' });

  expect(requests.images.filter((name) => /stamp-craft|merchant-kitchen/.test(name))).toEqual([]);
  expect(await requests.downloaded('GreenSock')).toBe(false);
  expect(await requests.downloaded('Estampar sello de prueba')).toBe(false);

  await page.getByRole('heading', { name: 'Juntá sellos en cada visita' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Estampar sello de prueba' })).toBeVisible();
  expect(await requests.downloaded('Estampar sello de prueba')).toBe(true);
  await expect.poll(() => requests.images.join()).toContain('stamp-craft');
  await page
    .getByRole('heading', { name: '¿Tenés un comercio gastronómico?' })
    .scrollIntoViewIfNeeded();

  await expect.poll(() => requests.images.join()).toContain('merchant-kitchen');
  await expect.poll(() => requests.downloaded('GreenSock')).toBe(true);
});

// Una frase que solo está en la conversación.
const conversationOnly = 'proveedor externo de IA';

test('rnf03 el asistente se baja al abrirlo', async ({ page }) => {
  const requests = watchRequests(page);
  await mockSession(page, 'customer');
  await page.goto('/', { waitUntil: 'networkidle' });
  expect(await requests.downloaded(conversationOnly)).toBe(false);

  await page.getByRole('button', { name: 'Preguntar al asistente' }).click();

  await expect.poll(() => requests.downloaded(conversationOnly)).toBe(true);
});

test('si la conversación no se puede bajar, avisa en el panel y deja reintentar', async ({
  page,
}) => {
  await mockSession(page, 'customer');
  await page.goto('/', { waitUntil: 'networkidle' });
  // Todo script pedido desde acá es del asistente.
  const block = '**/_next/static/**/*.js';
  await page.route(block, (route) => route.abort());

  await page.getByRole('button', { name: 'Preguntar al asistente' }).click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByRole('alert')).toContainText('No pudimos cargar el asistente');
  await expect(page.locator('h1')).toBeAttached();

  await page.unroute(block);
  await panel.getByRole('button', { name: 'Reintentar' }).click();

  await expect(panel.getByRole('textbox')).toBeVisible();
});

test('rnf03 el espacio reservado del cartón mide lo mismo que el cartón', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const slot = page.getByTestId('stamp-card-slot');
  const reserved = (await slot.boundingBox())!.height;

  await slot.scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Estampar sello de prueba' })).toBeVisible();

  expect(Math.abs((await slot.boundingBox())!.height - reserved)).toBeLessThan(8);
});

for (const session of ['sin', 'con'] as const) {
  test(`rnf03 ${session} sesión y con la API lenta, el contenido casi no se corre (CLS menor a 0,1)`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const state = window as unknown as { cls: number; observer: PerformanceObserver };
      state.cls = 0;
      const add = (entries: PerformanceEntryList) => {
        for (const entry of entries as unknown as { value: number; hadRecentInput: boolean }[]) {
          if (!entry.hadRecentInput) state.cls += entry.value;
        }
      };
      state.observer = new PerformanceObserver((list) => add(list.getEntries()));
      state.observer.observe({ type: 'layout-shift', buffered: true });
      Object.assign(window, { flushShifts: () => add(state.observer.takeRecords()) });
    });
    if (session === 'con') await mockSession(page, 'customer');
    await page.route('**/api/v1/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.fallback();
    });

    await page.goto('/');
    // Un dato real: los títulos ya están en el esqueleto y un error también quita la carga.
    await expect(page.getByRole('heading', { level: 4 }).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);

    const cls = await page.evaluate(async () => {
      // El corrimiento se informa recién después de pintar.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const state = window as unknown as { cls: number; flushShifts: () => void };
      state.flushShifts();
      return state.cls;
    });
    console.log(`CLS ${session} sesión: ${cls}`);
    expect(cls).toBeLessThan(0.1);
  });
}
