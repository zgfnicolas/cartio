import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { server } from '../../../test/msw-server';
import { AdminModerationScreen } from './admin-moderation-screen';

const id = '11111111-1111-4111-8111-111111111111';
const flagId = '22222222-2222-4222-8222-222222222222';
const createdAt = '2026-12-01T00:00:00.000Z';
const review = {
  id,
  merchantId: id,
  merchantName: 'Café',
  authorName: 'Ana',
  overall: 4,
  title: null,
  body: 'Muy rico',
  status: 'published',
  createdAt,
  hiddenAt: null,
  hiddenReason: null,
  deleted: false,
  hiddenByFlag: false,
  visitVoided: false,
  voidReason: null,
  flags: [
    {
      id: flagId,
      reporterName: 'Juan',
      reason: 'Motivo de prueba',
      reporterIsOwner: true,
      reporterVoidedVisit: false,
    },
  ],
};

function renderScreen() {
  const tab = createTab();
  tab.session.setAccessToken('token');
  tab.hint.set();
  renderWithSession(<AdminModerationScreen />, tab);
  return userEvent.setup();
}

it('reintenta el cursor fallido y distingue una reseña borrada aunque tenga denuncias', async () => {
  const seen: (string | null)[] = [];
  server.use(
    http.get(apiUrl('/admin/review-moderation'), ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      seen.push(cursor);
      if (cursor && seen.length === 2) return new HttpResponse(null, { status: 400 });
      return HttpResponse.json({
        items: cursor ? [] : [{ ...review, deleted: true, body: null, visitVoided: true }],
        counts: { open: 1, hidden: 0 },
        nextCursor: cursor ? null : 'siguiente',
      });
    }),
  );
  const user = renderScreen();
  expect(await screen.findByText('Esta reseña fue borrada.')).toBeTruthy();
  expect(screen.queryByText(/sigue publicada/)).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Aceptar denuncias · Reseña de Ana en Café' }),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Cargar más' }));
  const alert = await screen.findByRole('alert');
  await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(seen).toEqual([null, 'siguiente', 'siguiente']));
}, 15000);

it('acepta todas las denuncias de una reseña y solo permite restaurarla si la visita es válida', async () => {
  const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
  let status = 'open';
  const blocked = {
    ...review,
    id: '33333333-3333-4333-8333-333333333333',
    authorName: 'Eva',
    status: 'hidden',
    hiddenAt: createdAt,
    flags: [],
    visitVoided: true,
  };
  server.use(
    http.get(apiUrl('/admin/review-moderation'), ({ request }) => {
      const open = new URL(request.url).searchParams.get('view') === 'open';
      const hidden = { ...review, status: 'hidden', hiddenAt: createdAt, flags: [] };
      return HttpResponse.json({
        items: open
          ? status === 'open'
            ? [review]
            : []
          : status === 'hidden'
            ? [hidden, blocked]
            : [blocked],
        counts: { open: Number(status === 'open'), hidden: 1 + Number(status === 'hidden') },
        nextCursor: null,
      });
    }),
    http.post(apiUrl(`/admin/review-flags/${flagId}/accept`), () => {
      status = 'hidden';
      return HttpResponse.json({ resolvedCount: 1, hidden: true });
    }),
    http.post(apiUrl(`/admin/reviews/${id}/restore`), () => {
      status = 'restored';
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const user = renderScreen();
  expect(await screen.findByText('Juan (dueño actual) · Motivo de prueba')).toBeTruthy();
  const summary = screen.getByRole('region', { name: 'Resumen de moderación' });
  expect(
    within(summary).getByText('Denuncias abiertas').closest('[data-slot="card"]')?.textContent,
  ).toContain('1');
  expect(
    within(summary).getByText('Reseñas ocultas').closest('[data-slot="card"]')?.textContent,
  ).toContain('1');
  screen.getByText('4 de 5');
  screen.getByText('1 denuncia');
  await user.click(screen.getByRole('button', { name: /^Aceptar y ocultar/ }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar' }));
  await screen.findByText('No hay denuncias abiertas.');
  expect(
    within(screen.getByRole('region', { name: 'Resumen de moderación' }))
      .getByText('Denuncias abiertas')
      .closest('[data-slot="card"]')?.textContent,
  ).toContain('0');
  expect(
    within(screen.getByRole('region', { name: 'Resumen de moderación' }))
      .getByText('Reseñas ocultas')
      .closest('[data-slot="card"]')?.textContent,
  ).toContain('2');
  await user.click(screen.getByRole('button', { name: 'Reseñas ocultas · 2' }));
  const blockedRow = await screen.findByRole('row', { name: /Eva/ });
  expect(
    within(blockedRow).getByRole<HTMLButtonElement>('button', { name: 'Restaurar' }).disabled,
  ).toBe(true);
  const row = screen.getByRole('row', { name: /Ana/ });
  await user.click(within(row).getByRole('button', { name: /^Restaurar/ }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText('Reseña restaurada.')).toBeTruthy();
  // Al moderar, la portada y el catálogo de platos vuelven a pedir sus puntajes.
  const invalidated = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
  expect(invalidated).toContainEqual(['home', 'highlights']);
  expect(invalidated).toContainEqual(['menu-items-catalog']);
  invalidate.mockRestore();
}, 15000);

it('informa el conflicto cuando otro administrador ya resolvió la denuncia y refresca la cola', async () => {
  let open = true;
  const reject = vi.fn(() => {
    open = false;
    return HttpResponse.json(
      { type: 'about:blank', title: 'Conflicto', status: 409, code: 'flag_already_resolved' },
      { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
    );
  });
  server.use(
    http.get(apiUrl('/admin/review-moderation'), () =>
      HttpResponse.json({
        items: open ? [review] : [],
        counts: { open: Number(open), hidden: 0 },
        nextCursor: null,
      }),
    ),
    http.post(apiUrl(`/admin/review-flags/${flagId}/reject`), reject),
  );
  const user = renderScreen();
  await user.click(await screen.findByRole('button', { name: /^Rechazar/ }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText('Estas denuncias ya se resolvieron.')).toBeTruthy();
  expect(await screen.findByText('No hay denuncias abiertas.')).toBeTruthy();
  expect(reject).toHaveBeenCalledTimes(1);
}, 15000);
