import { profileResponseSchema } from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../test/api-responses';
import { expectNoAxeViolations } from '../../test/axe';
import { server } from '../../test/msw-server';
import { apiUrl, createTab, fakeAccessToken, renderWithSession } from '../../test/session';
import AssistantPage, { metadata } from './page';

const navigation = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => navigation }));

const customerProfile = profileResponseSchema.parse({
  id: '6f1a2c3e-8b4d-4e5f-9a0b-1c2d3e4f5a6b',
  name: 'Ana',
  email: 'ana@example.com',
  role: 'customer',
  emailVerified: true,
  photoUrl: null,
});

const merchantId = '11111111-1111-4111-8111-111111111111';
const eventId = '22222222-2222-4222-8222-222222222222';

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken(fakeAccessToken('cliente'));
  return tab;
}

function sseEvent(event: string, data: unknown) {
  return `id: ${eventId}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function installProfile(profile = customerProfile) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json(profile)));
}

function installReply() {
  let question: unknown;
  server.use(
    http.post(apiUrl('/assistant/queries'), async ({ request }) => {
      question = await request.json();
      return new HttpResponse(
        sseEvent('status', { phase: 'searching' }) +
          sseEvent('reply', {
            message: 'Encontré una opción en Cartio.',
            recommendations: [
              {
                merchantId,
                slug: 'cafe-sur',
                name: 'Café Sur',
                href: '/comercios/cafe-sur',
                typeSlug: 'cafe',
                averageScore: 4.5,
                reviewCount: 8,
                reviews: [],
              },
            ],
          }),
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    }),
  );
  return () => question;
}

afterEach(() => {
  navigation.push.mockReset();
  navigation.replace.mockReset();
  localStorage.clear();
  history.replaceState(null, '', '/');
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.unstubAllGlobals();
});

describe('/asistente', () => {
  it('tiene título propio y no se indexa', () => {
    expect(metadata.title).toBe('Asistente · Cartio');
    expect(metadata.robots).toEqual({ index: false });
  });

  it('sin sesión redirige al ingreso con una vuelta segura a la pantalla', async () => {
    history.replaceState(null, '', '/asistente');
    renderWithSession(<AssistantPage />);

    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/ingresar?next=%2Fasistente'),
    );
    expect(screen.queryByRole('heading', { level: 1, name: 'Asistente' })).toBeNull();
  });

  it('al enviar lleva la pantalla a la pregunta nueva una sola vez', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    installProfile();
    installReply();
    const user = userEvent.setup();
    renderWithSession(<AssistantPage />, signedInTab());

    await user.type(
      await screen.findByRole('textbox', { name: 'Tu pregunta' }),
      '¿Dónde hay milanesas?{Enter}',
    );

    expect(await screen.findByText('Encontré una opción en Cartio.')).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
    const target = scrollIntoView.mock.contexts[0] as HTMLElement;
    expect(target.textContent).toContain('¿Dónde hay milanesas?');
  });

  it('con movimiento reducido salta a la pregunta sin animación', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    installProfile();
    installReply();
    const user = userEvent.setup();
    renderWithSession(<AssistantPage />, signedInTab());

    await user.type(
      await screen.findByRole('textbox', { name: 'Tu pregunta' }),
      '¿Dónde hay milanesas?{Enter}',
    );

    expect(await screen.findByText('Encontré una opción en Cartio.')).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
  });

  it('envía la pregunta y renderiza solo la tarjeta validada que devuelve Cartio', async () => {
    installProfile();
    const receivedQuestion = installReply();
    const user = userEvent.setup();
    const { container } = renderWithSession(<AssistantPage />, signedInTab());

    const question = await screen.findByRole('textbox', { name: 'Tu pregunta' });
    await user.type(question, '¿Dónde hay milanesas?');
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Encontré una opción en Cartio.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver comercio: Café Sur' }).getAttribute('href')).toBe(
      '/comercios/cafe-sur',
    );
    expect(receivedQuestion()).toEqual({ question: '¿Dónde hay milanesas?' });
    await expectNoAxeViolations(container);
  });

  it('en el primer uso muestra sugerencias, valida el campo y pasa axe', async () => {
    installProfile();
    const user = userEvent.setup();
    const { container } = renderWithSession(<AssistantPage />, signedInTab());

    await screen.findByRole('heading', { level: 1, name: 'Asistente' });
    expect(screen.getByRole('button', { name: '¿Dónde hay milanesas?' })).toBeTruthy();
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Preguntar' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Escribí una pregunta de al menos 2 caracteres.',
    );
  });

  it('ante una abstención ofrece preguntas independientes y filtros', async () => {
    installProfile();
    server.use(
      http.post(
        apiUrl('/assistant/queries'),
        () =>
          new HttpResponse(sseEvent('abstention', { message: 'No encontré eso en Cartio' }), {
            headers: { 'Content-Type': 'text/event-stream' },
          }),
      ),
    );
    const user = userEvent.setup();
    const { container } = renderWithSession(<AssistantPage />, signedInTab());

    await user.type(await screen.findByRole('textbox', { name: 'Tu pregunta' }), '¿Hay sushi?');
    await user.click(screen.getByRole('button', { name: 'Preguntar' }));

    expect(await screen.findAllByText('No encontré eso en Cartio')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Buscar con filtros' }).getAttribute('href')).toBe('/');
    await expectNoAxeViolations(container);
  });

  it('si alcanza el límite diario explica cómo seguir y bloquea nuevos envíos', async () => {
    installProfile();
    server.use(
      http.post(apiUrl('/assistant/queries'), () => problem(429, 'assistant_daily_limit')),
    );
    const user = userEvent.setup();
    const { container } = renderWithSession(<AssistantPage />, signedInTab());

    const question = await screen.findByRole('textbox', { name: 'Tu pregunta' });
    await user.type(question, '¿Qué hay para comer?');
    await user.click(screen.getByRole('button', { name: 'Preguntar' }));

    expect(await screen.findAllByText(/Llegaste a las 20 consultas de hoy/)).toHaveLength(2);
    expect(screen.getByRole('textbox', { name: 'Tu pregunta' }).hasAttribute('disabled')).toBe(
      true,
    );
    await expectNoAxeViolations(container);
  });

  it.each([
    [429, 'assistant_minute_limit', 'Hiciste varias consultas seguidas.'],
    [409, 'assistant_query_in_progress', 'Ya hay una consulta en curso.'],
  ] as const)('explica el error HTTP %s (%s)', async (status, code, message) => {
    installProfile();
    server.use(http.post(apiUrl('/assistant/queries'), () => problem(status, code)));
    const user = userEvent.setup();
    const { container } = renderWithSession(<AssistantPage />, signedInTab());

    await user.type(await screen.findByRole('textbox', { name: 'Tu pregunta' }), '¿Qué hay?');
    await user.click(screen.getByRole('button', { name: 'Preguntar' }));

    expect((await screen.findByRole('alert')).textContent).toContain(message);
    await expectNoAxeViolations(container);
  });

  it('si Groq está saturado permite reintentar y aclara que no consume cuota', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    installProfile();
    let attempts = 0;
    server.use(
      http.post(apiUrl('/assistant/queries'), () => {
        attempts += 1;
        return attempts === 1
          ? problem(503, 'assistant_provider_rate_limited')
          : new HttpResponse(sseEvent('abstention', { message: 'No encontré eso en Cartio' }), {
              headers: { 'Content-Type': 'text/event-stream' },
            });
      }),
    );
    const user = userEvent.setup();
    renderWithSession(<AssistantPage />, signedInTab());

    await user.type(await screen.findByRole('textbox', { name: 'Tu pregunta' }), '¿Qué hay?');
    await user.click(screen.getByRole('button', { name: 'Preguntar' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Tu pregunta no se descontó');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findAllByText('No encontré eso en Cartio')).toHaveLength(2);
    expect(attempts).toBe(2);
    // Una por el envío y otra por el reintento.
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('ante una caída de red conserva la pregunta y no afirma si consumió cuota', async () => {
    installProfile();
    let attempts = 0;
    server.use(
      http.post(apiUrl('/assistant/queries'), () => {
        attempts += 1;
        return HttpResponse.error();
      }),
    );
    const user = userEvent.setup();
    renderWithSession(<AssistantPage />, signedInTab());

    const question = await screen.findByRole('textbox', { name: 'Tu pregunta' });
    await user.type(question, '¿Qué hay?');
    await user.click(screen.getByRole('button', { name: 'Preguntar' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Sin conexión.');
    expect((question as HTMLTextAreaElement).value).toBe('¿Qué hay?');
    expect(attempts).toBe(1);
  });

  it('maneja un error terminal de SSE después del progreso', async () => {
    installProfile();
    server.use(
      http.post(
        apiUrl('/assistant/queries'),
        () =>
          new HttpResponse(
            sseEvent('status', { phase: 'generating' }) +
              sseEvent('error', {
                code: 'assistant_timeout',
                message: 'El proveedor tardó demasiado.',
                status: 504,
              }),
            { headers: { 'Content-Type': 'text/event-stream' } },
          ),
      ),
    );
    const user = userEvent.setup();
    const { container } = renderWithSession(<AssistantPage />, signedInTab());

    await user.type(await screen.findByRole('textbox', { name: 'Tu pregunta' }), '¿Qué hay?');
    await user.click(screen.getByRole('button', { name: 'Preguntar' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'La consulta tardó demasiado.',
    );
    await expectNoAxeViolations(container);
  });

  it('anuncia el progreso real del servidor y permite cancelar la lectura', async () => {
    installProfile();
    const cancelStream = vi.fn();
    server.use(
      http.post(
        apiUrl('/assistant/queries'),
        () =>
          new HttpResponse(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(
                  new TextEncoder().encode(sseEvent('status', { phase: 'searching' })),
                );
              },
              cancel: cancelStream,
            }),
            { headers: { 'Content-Type': 'text/event-stream' } },
          ),
      ),
    );
    const user = userEvent.setup();
    const { container } = renderWithSession(<AssistantPage />, signedInTab());

    await user.type(await screen.findByRole('textbox', { name: 'Tu pregunta' }), '¿Qué hay?');
    await user.click(screen.getByRole('button', { name: 'Preguntar' }));
    expect(
      await screen.findAllByText('Buscando en comercios, platos y reseñas de Cartio…'),
    ).toHaveLength(2);
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole('button', { name: 'Cancelar consulta' }));

    expect(
      await screen.findByText('Cancelaste la consulta. Podés volver a enviarla si querés.'),
    ).toBeTruthy();
    await waitFor(() => expect(cancelStream).toHaveBeenCalled());
  });

  it('no habilita el envío de una cuenta no verificada', async () => {
    installProfile(profileResponseSchema.parse({ ...customerProfile, emailVerified: false }));
    const handler = vi.fn(() => HttpResponse.json({}));
    server.use(http.post(apiUrl('/assistant/queries'), handler));
    renderWithSession(<AssistantPage />, signedInTab());

    expect(await screen.findByText('Verificá tu email para enviar una pregunta.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Preguntar' }).hasAttribute('disabled')).toBe(true);
    expect(handler).not.toHaveBeenCalled();
  });

  it('admin no envía preguntas y tiene una salida al directorio', async () => {
    installProfile(profileResponseSchema.parse({ ...customerProfile, role: 'admin' }));
    const handler = vi.fn(() => HttpResponse.json({}));
    server.use(http.post(apiUrl('/assistant/queries'), handler));
    renderWithSession(<AssistantPage />, signedInTab());

    expect(await screen.findByText('El asistente es para Clientes.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver comercios' }).getAttribute('href')).toBe('/');
    expect(handler).not.toHaveBeenCalled();
  });
});
