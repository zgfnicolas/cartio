import type { PublicReview } from '@cartio/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { OwnerReviews } from './owner-reviews';

const merchantId = '00000000-0000-4000-8000-000000000001';
const reviewId = '00000000-0000-4000-8000-000000000002';
const date = '2026-12-14T12:00:00Z';
const review: PublicReview = {
  id: reviewId,
  merchantId,
  authorName: 'Lucía',
  overall: 5,
  food: null,
  service: null,
  ambience: null,
  cleanliness: null,
  valueForMoney: null,
  mealTime: null,
  serviceMode: null,
  occasion: null,
  spendPerPersonCents: null,
  waitTime: null,
  tags: [],
  title: null,
  body: 'Excelente café y atención.',
  wouldReturn: null,
  photos: [],
  reply: null,
  createdAt: date,
  editedAt: null,
  items: [
    {
      id: '00000000-0000-4000-8000-000000000003',
      menuItemId: null,
      name: 'Café',
      score: 5,
      tags: [],
      comment: null,
      recommends: true,
    },
  ],
};

function renderReviews() {
  serveProfile(buildProfile({ emailVerified: true }));
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(
    <main>
      <OwnerReviews merchantId={merchantId} />
    </main>,
    tab,
  );
  return userEvent.setup();
}

it('hu18 crea, edita, denuncia y borra, y conserva el borrador si falla el envío', async () => {
  let reply: PublicReview['reply'] = null;
  let rejectCreate = true;
  const replyUrl = apiUrl(`/reviews/${reviewId}/reply`);
  server.use(
    http.get(apiUrl(`/merchants/${merchantId}/reviews/management`), ({ request }) => {
      const filter = new URL(request.url).searchParams.get('filter');
      return HttpResponse.json({
        items: filter === 'all' || !reply ? [{ ...review, reply }] : [],
        counts: { all: 1, unanswered: reply ? 0 : 1 },
        nextCursor: null,
      });
    }),
    http.post(replyUrl, async ({ request }) => {
      expect(await request.json()).toEqual({ body: 'Gracias por venir' });
      if (rejectCreate) {
        rejectCreate = false;
        return problem(503, 'service_unavailable');
      }
      reply = { body: 'Gracias por venir', createdAt: date, editedAt: null };
      return HttpResponse.json({ reviewId, ...reply }, { status: 201 });
    }),
    http.patch(replyUrl, async ({ request }) => {
      expect(await request.json()).toEqual({ body: 'Gracias por venir de nuevo' });
      reply = { body: 'Gracias por venir de nuevo', createdAt: date, editedAt: date };
      return HttpResponse.json({ reviewId, ...reply });
    }),
    http.delete(replyUrl, () => {
      reply = null;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(apiUrl(`/reviews/${reviewId}/flags`), async ({ request }) => {
      expect(await request.json()).toEqual({ reason: 'Texto ofensivo' });
      return HttpResponse.json(
        {
          id: '00000000-0000-4000-8000-000000000004',
          reviewId,
          reason: 'Texto ofensivo',
          status: 'open',
          createdAt: date,
        },
        { status: 201 },
      );
    }),
  );
  const user = renderReviews();
  (await screen.findByRole('button', { name: 'Responder' })).focus();
  await user.keyboard('{Enter}');
  const field = screen.getByLabelText<HTMLTextAreaElement>('Tu respuesta');
  expect(document.activeElement).toBe(field);
  await user.click(screen.getByRole('button', { name: 'Publicar respuesta' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  await user.type(field, 'Gracias por venir');
  await user.click(screen.getByRole('button', { name: 'Publicar respuesta' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(field.value).toBe('Gracias por venir');
  await expectNoAxeViolations(screen.getByRole('main'));
  await user.click(screen.getByRole('button', { name: 'Publicar respuesta' }));
  await screen.findByText('No hay reseñas sin responder.');
  await user.click(screen.getByRole('button', { name: /Todas/ }));
  await user.click(await screen.findByRole('button', { name: 'Editar respuesta' }));
  await user.type(screen.getByLabelText('Tu respuesta'), ' de nuevo');
  await user.click(screen.getByRole('button', { name: 'Guardar respuesta' }));
  await screen.findByText('Gracias por venir de nuevo');
  await user.click(await screen.findByRole('button', { name: 'Denunciar' }));
  const flag = within(screen.getByRole('dialog', { name: 'Denunciar reseña' }));
  await user.type(flag.getByLabelText(/Motivo/), 'Texto ofensivo');
  await user.click(flag.getByRole('button', { name: 'Enviar denuncia' }));
  await flag.findByText(/Recibimos tu denuncia/);
  await user.keyboard('{Escape}');
  const deleteButton = await screen.findByRole('button', { name: 'Borrar respuesta' });
  deleteButton.focus();
  await user.keyboard('{Enter}');
  await screen.findByRole('dialog', { name: '¿Borrar tu respuesta?' });
  await user.keyboard('{Escape}');
  await waitFor(() => expect(document.activeElement).toBe(deleteButton));
  await user.keyboard('{Enter}');
  await user.click(screen.getByRole('button', { name: 'Confirmar borrado' }));
  await screen.findByRole('button', { name: 'Sin responder · 1' });
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Responder' })),
  );
}, 20000);

it('hu18 conserva el borrador ante un conflicto real y permite revisar la respuesta antes de editarla', async () => {
  let publishedReply: PublicReview['reply'] = null;
  const path = apiUrl(`/reviews/${reviewId}/reply`);
  server.use(
    http.get(apiUrl(`/merchants/${merchantId}/reviews/management`), ({ request }) => {
      const filter = new URL(request.url).searchParams.get('filter');
      return HttpResponse.json({
        items: filter === 'all' || !publishedReply ? [{ ...review, reply: publishedReply }] : [],
        counts: { all: 1, unanswered: publishedReply ? 0 : 1 },
        nextCursor: null,
      });
    }),
    http.post(path, () => {
      publishedReply = { body: 'Respuesta de otra sesión', createdAt: date, editedAt: null };
      return problem(409, 'review_reply_already_exists');
    }),
    http.patch(path, async ({ request }) => {
      expect(await request.json()).toEqual({ body: 'Mi borrador' });
      publishedReply = { body: 'Mi borrador', createdAt: date, editedAt: date };
      return HttpResponse.json({ reviewId, ...publishedReply });
    }),
  );
  const user = renderReviews();
  await user.click(await screen.findByRole('button', { name: 'Responder' }));
  await user.type(screen.getByLabelText('Tu respuesta'), 'Mi borrador');
  await user.click(screen.getByRole('button', { name: 'Publicar respuesta' }));
  expect(await screen.findByText('Respuesta de otra sesión')).toBeTruthy();
  expect(screen.getByLabelText<HTMLTextAreaElement>('Borrador conservado').value).toBe(
    'Mi borrador',
  );
  await user.click(screen.getByRole('button', { name: 'Editar respuesta' }));
  expect(screen.getByLabelText<HTMLTextAreaElement>('Tu respuesta').value).toBe('Mi borrador');
  await user.click(screen.getByRole('button', { name: 'Guardar respuesta' }));
  await screen.findByText('Guardaste la respuesta.');
  expect(screen.queryByLabelText('Borrador conservado')).toBeNull();
});

it('hu18 pagina las reseñas y cambia de filtro sin reutilizar el cursor', async () => {
  const calls: [string | null, string | null][] = [];
  const older = { ...review, id: '00000000-0000-4000-8000-000000000005', body: 'Otra visita' };
  server.use(
    http.get(apiUrl(`/merchants/${merchantId}/reviews/management`), ({ request }) => {
      const { searchParams } = new URL(request.url);
      const filter = searchParams.get('filter');
      const cursor = searchParams.get('cursor');
      calls.push([filter, cursor]);
      return HttpResponse.json({
        items: cursor ? [older] : [review],
        counts: { all: 2, unanswered: 2 },
        nextCursor: filter === 'unanswered' && !cursor ? 'older' : null,
      });
    }),
  );
  const user = renderReviews();
  await user.click(await screen.findByRole('button', { name: 'Ver más reseñas' }));
  await screen.findByText(older.body);
  await user.click(screen.getByRole('button', { name: 'Todas · 2' }));
  await waitFor(() =>
    expect(calls).toEqual([
      ['unanswered', null],
      ['unanswered', 'older'],
      ['all', null],
    ]),
  );
  expect(screen.queryByText(older.body)).toBeNull();
});
