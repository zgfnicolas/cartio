import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { MyReviewsScreen } from './my-reviews-screen';

const reviewId = '33333333-3333-4333-8333-333333333333';
const merchantId = '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0';
const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/perfil/resenas',
}));

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

afterEach(() => {
  localStorage.clear();
});

describe('MyReviewsScreen', () => {
  it('muestra el estado de moderación y confirma antes de borrar', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(apiUrl('/me'), () => HttpResponse.json(buildProfile())),
      http.get(apiUrl('/me/merchant-memberships'), () => HttpResponse.json({ items: [] })),
      http.get(apiUrl('/reviews/mine'), () =>
        HttpResponse.json({
          items: [
            {
              id: reviewId,
              merchantId,
              merchantName: 'El buen sabor',
              overall: 4,
              title: 'Una gran visita',
              body: 'b'.repeat(80),
              status: 'hidden',
              createdAt: '2026-12-01T15:00:00.000Z',
              editedAt: null,
              photos: [],
            },
          ],
          nextCursor: null,
        }),
      ),
      http.delete(apiUrl(`/reviews/${reviewId}`), () => new HttpResponse(null, { status: 204 })),
    );
    const { container } = renderWithSession(<MyReviewsScreen />, signedInTab());
    const card = (await screen.findByText('Oculta por moderación')).closest('li')!;
    expect(within(card).queryByRole('link', { name: /editar/i })).toBeNull();
    await expectNoAxeViolations(container);
    await user.click(within(card).getByRole('button', { name: 'Borrar' }));
    const dialog = screen.getByRole('dialog', { name: '¿Borramos esta reseña?' });
    expect(within(dialog).getByText(/La visita no va a quedar disponible/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
