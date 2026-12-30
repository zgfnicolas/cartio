import { publicReviewListResponseSchema } from '@cartio/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { createTab, fakeAccessToken, sessionWrapper, type Tab } from '../../../test/session';
import { useMerchantReviews } from '@/lib/merchant-profile/use-merchant-reviews';
import { MerchantReviewsSection } from './merchant-reviews-section';

const reviewFull = {
  id: '00000000-0000-4000-8000-000000000101',
  merchantId: '00000000-0000-4000-8000-000000000001',
  authorName: 'Lucía',
  overall: 5,
  food: 5,
  service: 4,
  ambience: null,
  cleanliness: null,
  valueForMoney: 5,
  mealTime: 'afternoon_snack' as const,
  serviceMode: 'dine_in' as const,
  occasion: 'friends' as const,
  spendPerPersonCents: 950000,
  waitTime: 'under_10' as const,
  tags: ['friendly_staff' as const, 'good_value' as const],
  title: 'El mejor flat white del barrio',
  body: 'Vinimos a merendar y todo estuvo impecable, muy buena atención y porciones súper generosas.',
  wouldReturn: true,
  items: [
    {
      id: '00000000-0000-4000-8000-000000000201',
      menuItemId: '00000000-0000-4000-8000-000000000020',
      name: 'Flat White',
      score: 5,
      tags: ['cremoso'],
      comment: 'Temperatura justa',
      recommends: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000202',
      menuItemId: null,
      name: 'Tostada de palta',
      score: 3,
      tags: [],
      comment: null,
      recommends: false,
    },
  ],
  // Desordenadas por sortOrder para verificar que se muestran ordenadas.
  photos: [
    {
      id: '00000000-0000-4000-8000-000000000302',
      url: 'https://demo.supabase.co/storage/v1/object/public/cartio/photo-2.jpg',
      sortOrder: 1,
    },
    {
      id: '00000000-0000-4000-8000-000000000301',
      url: 'https://demo.supabase.co/storage/v1/object/public/cartio/photo-1.jpg',
      sortOrder: 0,
    },
  ],
  reply: {
    body: '¡Muchas gracias Lucía! Te esperamos pronto.',
    createdAt: '2026-12-09T20:00:00.000Z',
    editedAt: '2026-12-09T21:00:00.000Z',
  },
  createdAt: '2026-12-09T18:00:00.000Z',
  editedAt: '2026-12-09T19:00:00.000Z',
};

const reviewPage2 = {
  ...reviewFull,
  id: '00000000-0000-4000-8000-000000000102',
  authorName: 'Usuario dado de baja',
  title: null,
  body: 'Buena cafetería para pasar a buscar algo rápido antes de volver a la oficina.',
  overall: 4,
  food: null,
  service: null,
  valueForMoney: null,
  mealTime: null,
  serviceMode: null,
  occasion: null,
  spendPerPersonCents: null,
  waitTime: null,
  wouldReturn: null,
  tags: [],
  photos: [],
  reply: null,
  editedAt: null,
};

const pageResponse = (
  items: (typeof reviewFull | typeof reviewPage2)[],
  nextCursor: string | null,
) => HttpResponse.json(publicReviewListResponseSchema.parse({ items, nextCursor }));

function ReviewsHarness({
  slug = 'cafe-sur',
  averageScore = 4.7,
  reviewCount = 18,
  isNew = false,
}: {
  slug?: string;
  averageScore?: number | null;
  reviewCount?: number;
  isNew?: boolean;
}) {
  const reviewsQuery = useMerchantReviews(slug);
  return (
    <MerchantReviewsSection
      averageScore={averageScore}
      reviewCount={reviewCount}
      isNew={isNew}
      reviewsQuery={reviewsQuery}
    />
  );
}

function renderSection(props?: Parameters<typeof ReviewsHarness>[0], tab: Tab = createTab()) {
  return render(<ReviewsHarness {...props} />, { wrapper: sessionWrapper(tab) });
}

const screenTimeout = { timeout: 15_000 };

describe('MerchantReviewsSection', screenTimeout, () => {
  it('rn16 permite al administrador ocultar desde la ficha y actualiza la lista pública', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('admin'));
    serveProfile(buildProfile({ role: 'admin' }));
    let visible = true;
    server.use(
      http.get('*/api/v1/merchants/cafe-sur/reviews', () =>
        pageResponse(visible ? [reviewFull] : [], null),
      ),
      http.post(`*/api/v1/admin/reviews/${reviewFull.id}/hide`, async ({ request }) => {
        expect(await request.json()).toEqual({ reason: 'Contenido indebido' });
        visible = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderSection(undefined, tab);
    await user.click(await screen.findByRole('button', { name: /^Ocultar reseña/ }));
    const dialog = within(screen.getByRole('dialog'));
    await user.type(dialog.getByLabelText('Motivo (opcional)'), 'Contenido indebido');
    await user.click(dialog.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Reseña ocultada.')).toBeTruthy();
    expect(await screen.findByText('Todavía no hay reseñas')).toBeTruthy();
  });

  it('no muestra la acción a visitantes, clientes sin verificar ni administradores', async () => {
    const cases = [
      { token: false, profile: buildProfile() },
      { token: true, profile: buildProfile({ emailVerified: false }) },
      { token: true, profile: buildProfile({ role: 'admin' }) },
    ];

    for (const [index, testCase] of cases.entries()) {
      const tab = createTab();
      if (testCase.token) tab.session.setAccessToken(fakeAccessToken(`user-${index}`));
      serveProfile(testCase.profile);
      server.use(
        http.get('*/api/v1/merchants/cafe-sur/reviews', () => pageResponse([reviewFull], null)),
      );
      const { unmount } = renderSection(undefined, tab);
      await screen.findByText('El mejor flat white del barrio');
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Denunciar' })).toBeNull());
      unmount();
    }
  });

  it('permite denunciar a un cliente verificado y confirma el envío', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('customer-1'));
    serveProfile(buildProfile());
    server.use(
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => pageResponse([reviewFull], null)),
      http.post('*/api/v1/reviews/:reviewId/flags', async ({ request, params }) => {
        expect(params.reviewId).toBe(reviewFull.id);
        expect(await request.json()).toEqual({ reason: 'Contenido ofensivo' });
        return HttpResponse.json({
          id: '00000000-0000-4000-8000-000000000401',
          reviewId: reviewFull.id,
          reason: 'Contenido ofensivo',
          status: 'open',
          createdAt: '2026-12-10T18:00:00.000Z',
        });
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderSection(undefined, tab);
    await screen.findByText('El mejor flat white del barrio');
    await user.click(await screen.findByRole('button', { name: 'Denunciar' }));
    const dialog = await screen.findByRole('dialog');
    within(dialog).getByText(/Reseña de Lucía/);
    const reason = within(dialog).getByRole('textbox', { name: 'Motivo *' });
    await user.click(within(dialog).getByRole('button', { name: 'Enviar denuncia' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Contanos el motivo en 5 a 500 caracteres',
    );
    expect(reason.getAttribute('aria-describedby')).toContain('review-flag-reason-error');
    await user.type(reason, 'Contenido ofensivo');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar denuncia' }));

    await within(dialog).findByRole('status');
    expect(within(dialog).getByRole('status').textContent).toContain('Recibimos tu denuncia');
    expect(within(dialog).getByRole('status').textContent).toContain(
      'No te vamos a mandar un mail',
    );
    await expectNoAxeViolations(container);
  });

  it('muestra los motivos de denuncia duplicada y límite diario sin perder el motivo', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('customer-1'));
    serveProfile(buildProfile());
    let status = 409;
    let code = 'flag_already_exists';
    server.use(
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => pageResponse([reviewFull], null)),
      http.post('*/api/v1/reviews/:reviewId/flags', () => problem(status, code)),
    );

    const user = userEvent.setup({ delay: null });
    renderSection(undefined, tab);
    await screen.findByText('El mejor flat white del barrio');
    await user.click(await screen.findByRole('button', { name: 'Denunciar' }));
    const dialog = await screen.findByRole('dialog');
    const reason = within(dialog).getByRole('textbox', { name: 'Motivo *' });
    await user.type(reason, 'Contenido ofensivo');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar denuncia' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Ya denunciaste esta reseña',
    );
    expect((reason as HTMLTextAreaElement).value).toBe('Contenido ofensivo');

    status = 429;
    code = 'rate_limited';
    await user.click(within(dialog).getByRole('button', { name: 'Enviar denuncia' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Llegaste al límite de 10 denuncias por día, probá más tarde',
    );
  });

  it('muestra esqueleto mientras carga y pasa axe', async () => {
    const deferred = Promise.withResolvers<void>();
    server.use(
      http.get('*/api/v1/merchants/cafe-sur/reviews', async () => {
        await deferred.promise;
        return pageResponse([], null);
      }),
    );

    const { container } = renderSection();

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-busy')).toBe('true');
    screen.getByText('Cargando reseñas…');
    await expectNoAxeViolations(container);

    deferred.resolve();
    await screen.findByRole('heading', { level: 3, name: 'Todavía no hay reseñas' });
  });

  it('rn13 rn14 rn18 rn23 rn40 muestra productos, fotos con diálogo ampliado, respuesta del dueño, paginación y pasa axe', async () => {
    let page2Attempts = 0;
    server.use(
      http.get('*/api/v1/merchants/cafe-sur/reviews', ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('cursor') === 'cursor-2') {
          page2Attempts += 1;
          if (page2Attempts === 1) return problem(500, 'internal_error');
          return pageResponse([reviewPage2], null);
        }
        return pageResponse([reviewFull], 'cursor-2');
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderSection();

    await screen.findByText('El mejor flat white del barrio');
    screen.getByRole('heading', { level: 2, name: 'Reseñas verificadas' });
    screen.getByText('Solo clientes con visita verificada · Más nuevas primero');
    screen.getByText('(18 reseñas)');
    expect(screen.getAllByText('Visita verificada').length).toBeGreaterThan(0);
    screen.getByText('Lucía');
    screen.getByText(/Buena atención/);
    // La franja va en la línea de la puntuación; el resto del contexto, en una línea compacta.
    screen.getByText('merienda');
    screen.getByText(/En el comercio/);
    screen.getByText(/Gasto aprox\.: \$ 9\.500/);
    screen.getByText(/Volvería/);
    screen.getByText('Comida:');
    screen.getByText('4/5');
    // Fechas en hora de Argentina (RN-40) y marcas de edición en reseña y respuesta (RN-13, RN-18)
    expect(container.querySelectorAll('time')).toHaveLength(2);
    expect(screen.getAllByText(/Editada/)).toHaveLength(2);

    // Productos reseñados
    screen.getByText('Flat White');
    screen.getByText('Temperatura justa');
    screen.getByText('Recomendado');
    screen.getByText('Tostada de palta');
    screen.getByText('No recomendado');

    // Respuesta del dueño (RN-18)
    const replyBox = screen.getByText('Respuesta del comercio').closest('div')!;
    expect(replyBox.classList).toContain('border-l-4');
    expect(replyBox.classList).toContain('bg-sunken');
    screen.getByText('¡Muchas gracias Lucía! Te esperamos pronto.');

    // Fotos ordenadas por sortOrder y diálogo ampliado con axe sobre document.body
    const photoButtons = screen.getAllByRole('button', {
      name: /Ver foto \d+ de la reseña de Lucía/,
    });
    expect(photoButtons).toHaveLength(2);
    expect(photoButtons[0]!.querySelector('img')?.getAttribute('src')).toBe(
      'https://demo.supabase.co/storage/v1/object/public/cartio/photo-1.jpg',
    );
    expect(photoButtons[1]!.querySelector('img')?.getAttribute('src')).toBe(
      'https://demo.supabase.co/storage/v1/object/public/cartio/photo-2.jpg',
    );

    await user.click(photoButtons[0]!);
    const dialog = await screen.findByRole('dialog');
    const enlargedImg = within(dialog).getByAltText('Foto publicada por Lucía');
    expect(enlargedImg.getAttribute('src')).toBe(
      'https://demo.supabase.co/storage/v1/object/public/cartio/photo-1.jpg',
    );
    await expectNoAxeViolations(document.body);
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    // Paginación: si falla página 2, conserva la página 1 y permite reintentar
    await user.click(screen.getByRole('button', { name: 'Cargar más reseñas' }));
    const inlineAlert = await screen.findByRole('alert');
    expect(inlineAlert.textContent).toContain('Algo salió mal de nuestro lado');
    screen.getByText('El mejor flat white del barrio');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('Usuario dado de baja');
    screen.getByText('El mejor flat white del barrio');
    // La reseña de página 2 no fue editada: siguen existiendo solo las 2 marcas de `reviewFull`.
    expect(screen.getAllByText(/Editada/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Cargar más reseñas' })).toBeNull();

    await expectNoAxeViolations(container);
  });

  it('rn14 muestra "Nuevo" en el encabezado aunque ya existan 1 o 2 reseñas publicadas', async () => {
    server.use(
      http.get('*/api/v1/merchants/cafe-sur/reviews', () =>
        pageResponse([reviewFull, reviewPage2], null),
      ),
    );

    const { container } = renderSection({ averageScore: null, reviewCount: 2, isNew: true });

    await screen.findByText('El mejor flat white del barrio');
    screen.getByText('Usuario dado de baja');
    screen.getByText('Nuevo');
    expect(screen.queryByRole('heading', { name: 'Todavía no hay reseñas' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn14 muestra "Nuevo" y estado vacío cuando no hay reseñas', async () => {
    server.use(http.get('*/api/v1/merchants/cafe-sur/reviews', () => pageResponse([], null)));

    const { container } = renderSection({ averageScore: null, reviewCount: 0, isNew: true });

    await screen.findByRole('heading', { level: 3, name: 'Todavía no hay reseñas' });
    screen.getByText('Nuevo');
    await expectNoAxeViolations(container);
  });

  it('muestra error inicial en role="alert" y permite reintentar', async () => {
    let attempts = 0;
    server.use(
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => {
        attempts += 1;
        if (attempts === 1) return problem(500, 'internal_error');
        return pageResponse([reviewFull], null);
      }),
    );

    const user = userEvent.setup({ delay: null });
    renderSection();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar las reseñas');
    expect(alert.textContent).toContain('Algo salió mal de nuestro lado');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByText('El mejor flat white del barrio')).toBeTruthy());
  });
});
