import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';

import { server } from '../test/msw-server';
import { flushSession, renderWithSession } from '../test/session';
import HomePage from './page';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

beforeEach(() => {
  server.use(
    http.get('*/api/v1/merchants', () => HttpResponse.json({ items: [], nextCursor: null })),
  );
});

afterEach(() => {
  localStorage.clear();
});

describe('inicio', () => {
  it('el título principal es "Comercios" y la bajada se queda', async () => {
    renderWithSession(<HomePage />);
    // getByRole falla si no encuentra exactamente un título así.
    screen.getByRole('heading', { level: 1, name: 'Comercios' });
    screen.getByText('Menús, sellos y reseñas de los comercios de tu barrio.');
    await screen.findByText('Todavía no hay comercios publicados');
    await flushSession();
  });
});
