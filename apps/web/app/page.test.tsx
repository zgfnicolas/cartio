import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../test/msw-server';
import { flushSession, renderWithSession } from '../test/session';
import HomePage from './page';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn() }),
  redirect: vi.fn(),
}));

vi.mock('next/headers', () => ({ cookies: () => Promise.resolve(new Set<string>()) }));

// `HomePrefetch` es un Server Component async: jsdom no lo puede renderizar. Se prueba aparte
// (`home-prefetch.test.tsx`); acá se reemplaza por el cliente al que le pasa los datos.
vi.mock('@/components/home/home-prefetch', async () => {
  const { HomeLanding } = await import('@/components/merchants/home-landing');
  return { HomePrefetch: () => <HomeLanding hasSessionCookie={false} /> };
});

beforeEach(() => {
  server.use(
    http.get('*/api/v1/merchants/category-leaders', () =>
      HttpResponse.json({ categories: [], leaders: [], stampsPodium: [] }),
    ),
    http.get('*/api/v1/home/highlights', () => HttpResponse.json({ merchants: [], menuItems: [] })),
  );
});

afterEach(() => {
  localStorage.clear();
});

async function renderHome() {
  renderWithSession(await HomePage({ searchParams: Promise.resolve({}) }));
}

describe('inicio', () => {
  it('renderiza el titular principal y los destacados', async () => {
    await renderHome();
    await screen.findByRole('heading', {
      level: 1,
      name: 'Elegí qué comer hoy, sumá sellos y canjeá recompensas',
    });
    screen.getByRole('heading', { level: 2, name: 'Explorá tu zona' });
    await screen.findByText('Todavía no hay comercios publicados');
    await flushSession();
  });

  it('no tiene pie propio: el footer lo pone AppShell', async () => {
    await renderHome();

    expect(screen.queryByRole('contentinfo')).toBeNull();
    await screen.findByText('Todavía no hay comercios publicados');
    await flushSession();
  });
});
