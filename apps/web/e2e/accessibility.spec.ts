// Accesibilidad en un navegador real (#447, RNF-05): axe con contraste, un `h1`, títulos sin
// saltos, navegaciones con nombre y áreas táctiles de 44 px. Lo que jsdom no puede medir.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { expect, test, type Page } from '@playwright/test';

import { mockPublicApi } from './public-api';
import { itemId, merchantId, mockSession, type PendingMode, type SessionKind } from './session-api';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
const widths = [390, 1280];
// Un comercio que no es suyo: la pantalla de acceso denegado.
const otherId = '11111111-1111-4111-8111-111111111111';

const publicPaths = [
  '/',
  '/comercios',
  '/comercios?view=map',
  '/platos',
  '/comercios/comercio-1',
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
  '/no-existe',
];

const privatePaths: Record<SessionKind, string[]> = {
  customer: [
    '/',
    '/favoritos',
    '/mis-sellos',
    '/mi-qr',
    '/perfil',
    '/perfil/seguridad',
    '/perfil/sesiones',
    '/perfil/resenas',
    '/perfil/baja',
    '/escanear',
    `/resenas/nueva?visitId=${itemId}`,
    `/perfil/resenas/${itemId}/editar`,
    `/canjes/${itemId}`,
  ],
  owner: [
    '/panel',
    `/panel/${merchantId}`,
    `/panel/${merchantId}/menu`,
    `/panel/${merchantId}/programa`,
    `/panel/${merchantId}/empleados`,
    `/panel/${merchantId}/resenas`,
    `/panel/${merchantId}/metricas`,
    '/caja',
    `/caja/${merchantId}`,
    `/panel/${otherId}`,
    `/caja/${otherId}`,
  ],
  admin: [
    '/admin/comercios',
    '/admin/comercios/nuevo',
    `/admin/comercios/${merchantId}/editar`,
    '/admin/denuncias',
  ],
};

type Audit = {
  axe: string[];
  h1: number;
  headingJumps: string[];
  navNames: string[];
  smallTargets: string[];
};

async function audit(page: Page): Promise<Audit> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const { violations } = await (
      window as unknown as {
        axe: {
          run: () => Promise<{
            violations: { id: string; nodes: { target: string[] }[] }[];
          }>;
        };
      }
    ).axe.run();
    const visible = (element: Element) =>
      element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });

    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter(visible)
      .map((heading) => ({ level: Number(heading.tagName[1]), text: heading.textContent ?? '' }));

    const smallTargets = [
      ...document.querySelectorAll('a[href],button,input,select,textarea,summary,[role="tab"]'),
    ]
      .filter(visible)
      .filter((element) => {
        // WCAG 2.5.8 exceptúa los enlaces dentro de un texto; los créditos del mapa son de Leaflet.
        if (element.closest('.leaflet-control-attribution')) return false;
        const inText =
          element.tagName === 'A' &&
          getComputedStyle(element).display === 'inline' &&
          (element.parentElement?.textContent?.trim().length ?? 0) >
            (element.textContent?.trim().length ?? 0);
        if (inText) return false;
        // Una casilla se toca desde su etiqueta.
        const target =
          element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)
            ? (element.closest('label') ?? element)
            : element;
        const { width, height } = target.getBoundingClientRect();
        // Lo que mide 1 px está oculto a la vista (`sr-only`).
        return width > 1 && height > 1 && (width < 43.5 || height < 43.5);
      })
      .map((element) => {
        const { width, height } = element.getBoundingClientRect();
        const name = element.getAttribute('aria-label') ?? element.textContent ?? '';
        return `${element.tagName} "${name.trim().slice(0, 40)}" ${Math.round(width)}x${Math.round(height)}`;
      });

    return {
      axe: violations.map(
        (violation) =>
          `${violation.id}: ${violation.nodes
            .slice(0, 3)
            .map((node) => node.target.join(' '))
            .join(' | ')}`,
      ),
      h1: headings.filter((heading) => heading.level === 1).length,
      headingJumps: headings
        .filter((heading, index) => index > 0 && heading.level - headings[index - 1]!.level > 1)
        .map((heading) => `h${heading.level} "${heading.text}"`),
      navNames: [...document.querySelectorAll('nav')]
        .filter(visible)
        .map((nav) => nav.getAttribute('aria-label') ?? ''),
      smallTargets,
    };
  });
}

async function expectAccessible(page: Page, path: string): Promise<void> {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(path);
    // Sin sesión, `RequireSession` manda al login, que también es accesible: no vale medirlo.
    // `/asistente` es la portada con el panel abierto.
    const target = path === '/asistente' ? '/' : path.split('?')[0]!;
    await expect.poll(() => new URL(page.url()).pathname).toBe(target);
    // Por selector: con un diálogo abierto (`/asistente`), el resto de la página no tiene rol.
    await expect(page.locator('h1').first()).toBeVisible();
    // Los datos simulados llegan enseguida; se espera a que los esqueletos se vayan.
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    if (path === '/') {
      await expect(page.getByRole('heading', { name: 'Comercios mejor puntuados' })).toBeVisible();
    }
    const result = await audit(page);
    const where = `${path} a ${width}px`;
    expect.soft(result.axe, where).toEqual([]);
    expect.soft(result.h1, where).toBe(1);
    expect.soft(result.headingJumps, where).toEqual([]);
    expect
      .soft(
        result.navNames.filter((name) => !name),
        where,
      )
      .toEqual([]);
    expect.soft(new Set(result.navNames).size, where).toBe(result.navNames.length);
    expect.soft(result.smallTargets, where).toEqual([]);
  }
}

test.use({ trace: 'retain-on-failure' });

test.describe('pantallas públicas', () => {
  test.beforeEach(async ({ page }) => mockPublicApi(page));

  for (const path of publicPaths) {
    test(`rnf05 ${path} es accesible`, async ({ page }) => {
      test.slow();
      await expectAccessible(page, path);
    });
  }

  for (const path of ['/', '/comercios', '/quienes-somos', '/ingresar']) {
    test(`rnf05 en ${path} el primer Tab salta al contenido`, async ({ page }) => {
      const skip = page.getByRole('link', { name: 'Saltar al contenido' });
      // El HTML del servidor llega antes que React: se repite hasta que el salto responde.
      await expect(async () => {
        await page.goto(path, { waitUntil: 'networkidle' });
        await page.keyboard.press('Tab');
        await expect(skip).toBeFocused();
        await expect(skip).toBeInViewport();
        await page.keyboard.press('Enter');
        await expect(page.locator('main')).toBeFocused({ timeout: 1000 });
      }).toPass();
    });
  }
});

for (const [kind, paths] of Object.entries(privatePaths) as [SessionKind, string[]][]) {
  test.describe(`pantallas con sesión (${kind})`, () => {
    for (const path of paths) {
      test(`rnf05 ${path} es accesible`, async ({ page }) => {
        test.slow();
        await mockPublicApi(page);
        await mockSession(page, kind);
        await expectAccessible(page, path);
      });
    }

    for (const pending of ['session', 'data', 'error'] as PendingMode[]) {
      test(`rnf05 con ${pending} pendiente cada pantalla mantiene un solo h1`, async ({ page }) => {
        test.slow();
        await mockPublicApi(page);
        await mockSession(page, kind, pending);
        for (const path of paths) {
          await page.goto(path);
          await expect.soft(page.locator('h1'), path).toHaveCount(1, { timeout: 10_000 });
        }
      });
    }
  });
}
