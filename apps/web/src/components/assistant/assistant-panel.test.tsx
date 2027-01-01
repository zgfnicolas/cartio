import { profileResponseSchema, roundLocationTo100m } from '@cartio/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, fakeAccessToken, renderWithSession } from '../../../test/session';
import { AreaSelectorDialog } from '@/components/navigation/area-selector-dialog';
import { findCorrientesZone } from '@/lib/merchants/corrientes-zones';
import { UserLocationProvider, useSharedUserLocation } from '@/lib/merchants/user-location-context';
import { AssistantPanel } from './assistant-panel';
import { AssistantProvider } from './assistant-provider';
import { STARTER_ROTATION_MS, starterQuestionBatch } from './assistant-turns';

const customerProfile = profileResponseSchema.parse({
  id: '6f1a2c3e-8b4d-4e5f-9a0b-1c2d3e4f5a6b',
  name: 'Ana',
  email: 'ana@example.com',
  role: 'customer',
  emailVerified: true,
  sharedAccount: false,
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

function sse(body: string) {
  return new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

function installProfile(profile = customerProfile) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json(profile)));
}

function card(id: string, name: string) {
  const slug = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replaceAll(' ', '-');
  return { merchantId: id, slug, name, href: `/comercios/${slug}`, reviews: [] };
}

function installReply() {
  let question: unknown;
  server.use(
    http.post(apiUrl('/assistant/queries'), async ({ request }) => {
      question = await request.json();
      return sse(
        sseEvent('status', { phase: 'searching', tool: 'search_dishes' }) +
          sseEvent('reply', {
            message: 'Encontré una opción en Cartio.',
            recommendations: [
              {
                ...card(merchantId, 'Café Sur'),
                typeSlug: 'cafe',
                averageScore: 4.5,
                reviewCount: 8,
              },
            ],
          }),
      );
    }),
  );
  return () => question;
}

/** Respuesta SSE que el test mantiene abierta y va completando evento por evento. */
function heldStream() {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(streamController) {
      controller = streamController;
    },
  });
  server.use(
    http.post(
      apiUrl('/assistant/queries'),
      () => new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    ),
  );
  return {
    send(event: string, data: unknown) {
      controller?.enqueue(encoder.encode(sseEvent(event, data)));
    },
    close() {
      controller?.close();
    },
  };
}

/** Renderiza el botón flotante y abre el panel, como lo hace la persona. */
async function openPanel(tab = signedInTab()) {
  const user = userEvent.setup();
  const view = renderWithSession(
    <AssistantProvider>
      <AssistantPanel />
    </AssistantProvider>,
    tab,
  );
  await user.click(await screen.findByRole('button', { name: 'Preguntar al asistente' }));
  await screen.findByRole('dialog', { name: 'Asistente de IA' });
  return { user, ...view };
}

/** Escribe y envía una pregunta cuando el campo ya está habilitado (el perfil llegó). */
async function ask(user: ReturnType<typeof userEvent.setup>, question: string) {
  await waitFor(() =>
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Tu pregunta/ }).disabled).toBe(
      false,
    ),
  );
  await user.type(screen.getByRole('textbox', { name: /Tu pregunta/ }), question);
  await user.click(screen.getByRole('button', { name: 'Preguntar' }));
}

beforeEach(() => {
  server.use(http.post(apiUrl('/auth/refresh'), () => problem(401, 'unauthenticated')));
});

afterEach(() => {
  localStorage.clear();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  vi.unstubAllGlobals();
});

describe('AssistantPanel · apertura', () => {
  it('abre el panel desde el botón flotante, cierra con ✕ y devuelve el foco al botón', async () => {
    installProfile();
    const { user } = await openPanel();

    // La conversación se baja al abrir el panel (#448): hay que esperarla.
    expect(await screen.findByRole('heading', { name: '¿Qué querés encontrar?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cerrar el asistente' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Preguntar al asistente' }),
    );
  });

  it('el panel no se puede desplazar por código: la pregunta nueva no corre el encabezado', async () => {
    installProfile();
    await openPanel();

    // `scrollIntoView` mueve a todos los contenedores `overflow: hidden`; `clip` no se desplaza.
    const panel = screen.getByRole('dialog', { name: 'Asistente de IA' });
    expect(panel.classList).toContain('overflow-clip');
    expect(panel.classList).not.toContain('overflow-hidden');
  });

  it('el título del panel no suma un segundo encabezado de página', async () => {
    installProfile();
    await openPanel();

    expect(screen.getByRole('dialog').querySelector('header')).toBeNull();
  });

  it('cierra con Escape', async () => {
    installProfile();
    const { user } = await openPanel();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('la conversación sobrevive a cerrar y volver a abrir el panel', async () => {
    installProfile();
    installReply();
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay milanesas?');
    expect(await screen.findByText('Encontré una opción en Cartio.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Cerrar el asistente' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Preguntar al asistente' }));

    expect(await screen.findByText('Encontré una opción en Cartio.')).toBeTruthy();
    expect(screen.getByText('¿Dónde hay milanesas?')).toBeTruthy();
  });

  it('al visitante le explica el asistente y lo lleva a ingresar con vuelta al panel', async () => {
    const { baseElement } = await openPanel(createTab());

    expect(
      await screen.findByRole('heading', { name: 'Preguntale a Cartio dónde comer' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(
      '/ingresar?next=%2Fasistente',
    );
    expect(screen.getByRole('link', { name: 'Crear cuenta' }).getAttribute('href')).toBe(
      '/registrarse',
    );
    expect(screen.queryByRole('textbox', { name: /Tu pregunta/ })).toBeNull();
    await expectNoAxeViolations(baseElement);
  });
});

describe('AssistantPanel · conversación', () => {
  it('al enviar lleva el panel a la pregunta nueva una sola vez', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    installProfile();
    installReply();
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay milanesas?');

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
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay milanesas?');

    expect(await screen.findByText('Encontré una opción en Cartio.')).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
  });

  it('rn30 envía la pregunta y renderiza solo la tarjeta validada que devuelve Cartio', async () => {
    installProfile();
    const receivedQuestion = installReply();
    const { user, baseElement } = await openPanel();

    await waitFor(() =>
      expect(
        screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Tu pregunta/ }).disabled,
      ).toBe(false),
    );
    await user.type(screen.getByRole('textbox', { name: /Tu pregunta/ }), '¿Dónde hay milanesas?');
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Encontré una opción en Cartio.')).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Comercios recomendados' });
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/comercios/cafe-sur');
    expect(links[0]?.textContent).toContain('Café Sur');
    expect(receivedQuestion()).toEqual({ question: '¿Dónde hay milanesas?' });
    await expectNoAxeViolations(baseElement);
  });

  it('hu11 lista las recomendaciones en vertical, numeradas en el orden del servidor', async () => {
    installProfile();
    const stream = heldStream();
    const { user } = await openPanel();
    await ask(user, '¿Dónde como asado?');

    stream.send('reply', {
      message: 'Encontré estas opciones para vos.',
      recommendations: [
        card(merchantId, 'Parrilla Sur'),
        card('33333333-3333-4333-8333-333333333333', 'Parrilla Norte'),
        card('44444444-4444-4444-8444-444444444444', 'Parrilla Este'),
      ],
    });
    stream.close();

    const list = await screen.findByRole('list', { name: 'Comercios recomendados' });
    expect(list.tagName).toBe('OL');
    const links = within(list).getAllByRole('link');
    expect(links.map((link) => link.textContent?.slice(0, 1))).toEqual(['1', '2', '3']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/comercios/parrilla-sur',
      '/comercios/parrilla-norte',
      '/comercios/parrilla-este',
    ]);
    // La entrada escalonada de #264 sigue: cada tarjeta lleva su posición.
    expect(links.map((link) => link.style.getPropertyValue('--card-index'))).toEqual([
      '0',
      '1',
      '2',
    ]);
    expect(links.every((link) => link.classList.contains('cartio-card-in'))).toBe(true);
  });

  it('hu11 la tarjeta muestra el plato, su precio, la puntuación y la cita con su nota', async () => {
    installProfile();
    const stream = heldStream();
    const { user } = await openPanel();
    await ask(user, '¿Dónde hay milanesas?');

    stream.send('reply', {
      message: 'Encontré esto en Cartio.',
      recommendations: [
        {
          ...card(merchantId, 'Bodegón Sur'),
          typeSlug: 'restaurant',
          averageScore: 4.5,
          reviewCount: 12,
          menuItem: {
            menuItemId: '55555555-5555-4555-8555-555555555555',
            name: 'Milanesa napolitana',
            description: null,
            priceCents: 850000,
            averageScore: 4.6,
            reviewCount: 5,
            adjustedScore: 4.4,
          },
          reviews: [
            {
              reviewId: '66666666-6666-4666-8666-666666666666',
              title: 'Enorme',
              excerpt: 'La milanesa cubre el plato entero.',
              overall: 5,
            },
          ],
        },
      ],
    });
    stream.close();

    const link = await screen.findByRole('link', { name: /Bodegón Sur/ });
    expect(link.textContent).toContain('Milanesa napolitana');
    expect(link.textContent).toMatch(/8.500/);
    expect(link.textContent).toContain('12 reseñas');
    expect(link.querySelector('blockquote')?.textContent).toBe(
      '5/5 Enorme. La milanesa cubre el plato entero.',
    );
  });

  it('rn30 muestra el resumen de criterios y el "Por qué" con los datos verificados y pasa axe', async () => {
    installProfile();
    const stream = heldStream();
    const { user, baseElement } = await openPanel();
    await ask(user, 'Milanesas de menos de $10.000 abiertas ahora');

    stream.send('reply', {
      message: 'Encontré esto en Cartio.',
      criteria: { kind: 'dish', maxPriceCents: 1000000, openNow: true },
      recommendations: [
        {
          ...card(merchantId, 'Bodegón Sur'),
          typeSlug: 'restaurant',
          averageScore: 4.6,
          reviewCount: 5,
          isNew: false,
          openNow: true,
          distanceMeters: 600,
          highlights: ['price', 'score', 'open_now', 'distance'],
          menuItem: {
            menuItemId: '55555555-5555-4555-8555-555555555555',
            name: 'Milanesa napolitana',
            description: null,
            priceCents: 850000,
            averageScore: 4.6,
            reviewCount: 5,
            adjustedScore: 4.4,
          },
        },
      ],
    });
    stream.close();

    expect(
      await screen.findByText('Busqué platos de menos de $ 10.000 abiertos ahora'),
    ).toBeTruthy();
    const link = await screen.findByRole('link', { name: /Bodegón Sur/ });
    expect(link.textContent).toContain(
      'Por qué: $ 8.500 · 4,6 en 5 reseñas · Abierto ahora · A 600 m',
    );
    await expectNoAxeViolations(baseElement);
  });

  it('rn43 dice qué preferencias de la memoria tuvo en cuenta el servidor y pasa axe', async () => {
    installProfile();
    const stream = heldStream();
    const { user, baseElement } = await openPanel();
    await ask(user, '¿Dónde hay pizza?');

    stream.send('reply', {
      message: 'Encontré esto en Cartio.',
      appliedPreferences: [
        { key: 'diet', value: 'vegan', label: 'sos vegano' },
        { key: 'avoid', value: 'maní', label: 'evitás maní' },
      ],
      recommendations: [card(merchantId, 'Verde Sur')],
    });
    stream.close();

    expect(await screen.findByText('Tuve en cuenta que sos vegano y evitás maní.')).toBeTruthy();
    await expectNoAxeViolations(baseElement);
  });

  it('rn43 dice qué datos libres de la memoria usó el asistente, con el texto del cliente', async () => {
    installProfile();
    const stream = heldStream();
    const { user, baseElement } = await openPanel();
    await ask(user, 'Un café para trabajar');

    stream.send('reply', {
      message: 'Encontré esto en Cartio.',
      appliedFacts: [{ text: 'Evita los lugares ruidosos' }],
      recommendations: [card(merchantId, 'Verde Sur')],
    });
    stream.close();

    expect(
      await screen.findByText('Tuve en cuenta lo que me contaste: "Evita los lugares ruidosos".'),
    ).toBeTruthy();
    await expectNoAxeViolations(baseElement);
  });

  it('rn43 sin preferencias aplicadas no aparece la línea "Tuve en cuenta"', async () => {
    installProfile();
    installReply();
    const { user } = await openPanel();
    await ask(user, '¿Dónde hay café?');

    await screen.findByRole('link', { name: /Café Sur/ });
    expect(screen.queryByText(/Tuve en cuenta/)).toBeNull();
  });

  it('sin criterios ni motivos no muestra el resumen ni el "Por qué"', async () => {
    installProfile();
    installReply();
    const { user } = await openPanel();
    await ask(user, '¿Dónde hay café?');

    await screen.findByRole('link', { name: /Café Sur/ });
    expect(screen.queryByText(/^Busqué/)).toBeNull();
    expect(screen.queryByText(/Por qué/)).toBeNull();
  });

  it('en el primer uso muestra sugerencias, valida el campo y pasa axe', async () => {
    installProfile();
    const { user, baseElement } = await openPanel();

    await screen.findByRole('heading', { name: '¿Qué querés encontrar?' });
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Tu pregunta/ }).disabled,
      ).toBe(false),
    );
    await expectNoAxeViolations(baseElement);

    await user.click(screen.getByRole('button', { name: '¿Dónde hay milanesas?' }));
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Tu pregunta/ }).value).toBe(
      '¿Dónde hay milanesas?',
    );

    await user.clear(screen.getByRole('textbox', { name: /Tu pregunta/ }));
    await user.click(screen.getByRole('button', { name: 'Preguntar' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Escribí una pregunta de al menos 2 caracteres.',
    );
  });

  it('ante una abstención ofrece preguntas independientes y filtros', async () => {
    installProfile();
    server.use(
      http.post(apiUrl('/assistant/queries'), () =>
        sse(sseEvent('abstention', { message: 'No encontré eso en Cartio' })),
      ),
    );
    const { user, baseElement } = await openPanel();

    await ask(user, '¿Hay sushi?');

    expect(await screen.findAllByText('No encontré eso en Cartio')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Buscar con filtros' }).getAttribute('href')).toBe(
      '/comercios',
    );
    await expectNoAxeViolations(baseElement);
  });

  it('rn31 si alcanza el límite diario explica cómo seguir y bloquea nuevos envíos', async () => {
    installProfile();
    server.use(
      http.post(apiUrl('/assistant/queries'), () => problem(429, 'assistant_daily_limit')),
    );
    const { user, baseElement } = await openPanel();

    await ask(user, '¿Qué hay para comer?');

    expect(await screen.findAllByText(/Llegaste a las 20 consultas de hoy/)).toHaveLength(2);
    expect(screen.getByRole('textbox', { name: /Tu pregunta/ }).hasAttribute('disabled')).toBe(
      true,
    );
    await expectNoAxeViolations(baseElement);
  });

  it.each([
    [429, 'assistant_minute_limit', 'Hiciste varias consultas seguidas.'],
    [409, 'assistant_query_in_progress', 'Ya hay una consulta en curso.'],
  ] as const)('explica el error HTTP %s (%s)', async (status, code, message) => {
    installProfile();
    server.use(http.post(apiUrl('/assistant/queries'), () => problem(status, code)));
    const { user } = await openPanel();

    await ask(user, '¿Qué hay?');

    expect((await screen.findByRole('alert')).textContent).toContain(message);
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
          : sse(sseEvent('abstention', { message: 'No encontré eso en Cartio' }));
      }),
    );
    const { user } = await openPanel();

    await ask(user, '¿Qué hay?');
    expect((await screen.findByRole('alert')).textContent).toContain('Tu pregunta no se descontó');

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
    const { user } = await openPanel();

    await ask(user, '¿Qué hay?');

    expect((await screen.findByRole('alert')).textContent).toContain('Sin conexión.');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Tu pregunta/ }).value).toBe(
      '¿Qué hay?',
    );
    expect(attempts).toBe(1);
  });

  it('maneja un error terminal de SSE después del progreso', async () => {
    installProfile();
    server.use(
      http.post(apiUrl('/assistant/queries'), () =>
        sse(
          sseEvent('status', { phase: 'generating' }) +
            sseEvent('error', {
              code: 'assistant_timeout',
              message: 'El proveedor tardó demasiado.',
              status: 504,
            }),
        ),
      ),
    );
    const { user } = await openPanel();

    await ask(user, '¿Qué hay?');

    expect((await screen.findByRole('alert')).textContent).toContain(
      'La consulta tardó demasiado.',
    );
  });

  it('no habilita el envío de una cuenta no verificada', async () => {
    installProfile(profileResponseSchema.parse({ ...customerProfile, emailVerified: false }));
    const handler = vi.fn(() => HttpResponse.json({}));
    server.use(http.post(apiUrl('/assistant/queries'), handler));
    await openPanel();

    expect(await screen.findByText('Verificá tu email para enviar una pregunta.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Preguntar' }).hasAttribute('disabled')).toBe(true);
    expect(handler).not.toHaveBeenCalled();
  });

  it('rn27 el administrador no envía preguntas y tiene una salida al directorio', async () => {
    installProfile(profileResponseSchema.parse({ ...customerProfile, role: 'admin' }));
    const handler = vi.fn(() => HttpResponse.json({}));
    server.use(http.post(apiUrl('/assistant/queries'), handler));
    await openPanel();

    expect(await screen.findByText('El asistente es para Clientes.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver comercios' }).getAttribute('href')).toBe(
      '/comercios',
    );
    expect(screen.queryByRole('textbox', { name: /Tu pregunta/ })).toBeNull();
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('AssistantPanel · progreso de la consulta', () => {
  it('rn30 muestra qué herramienta usa el servidor y vuelve al texto de la fase al cambiar (#264)', async () => {
    installProfile();
    const stream = heldStream();
    const { user } = await openPanel();
    await ask(user, '¿Qué dicen del servicio?');

    stream.send('status', { phase: 'searching', tool: 'search_review_insights' });
    expect(await screen.findAllByText('Leyendo reseñas de clientes…')).toHaveLength(3);
    expect(
      within(screen.getByRole('status')).getByText('Leyendo reseñas de clientes…'),
    ).toBeTruthy();

    stream.send('status', { phase: 'searching', tool: 'search_dishes' });
    expect(await screen.findAllByText('Buscando platos en los menús…')).toHaveLength(3);
    expect(screen.queryByText('Leyendo reseñas de clientes…')).toBeNull();

    stream.send('status', { phase: 'generating' });
    expect(
      await screen.findAllByText('Preparando una respuesta con esos resultados…'),
    ).toHaveLength(3);

    stream.send('abstention', { message: 'No encontré eso en Cartio' });
    stream.close();
    expect(await screen.findAllByText('No encontré eso en Cartio')).toHaveLength(2);
  });

  it('sin herramienta (una API que todavía no la manda) conserva el texto genérico de la búsqueda', async () => {
    installProfile();
    const stream = heldStream();
    const { user } = await openPanel();
    await ask(user, 'Busco café');

    stream.send('status', { phase: 'searching' });
    expect(
      await screen.findAllByText('Buscando en comercios, platos y reseñas de Cartio…'),
    ).toHaveLength(3);

    stream.send('abstention', { message: 'No encontré eso en Cartio' });
    stream.close();
    await screen.findAllByText('No encontré eso en Cartio');
    expect(screen.getByText('Buscó en Cartio')).toBeTruthy();
  });

  it('despliega los pasos reales sin repetir uno igual al anterior y al terminar queda un resumen', async () => {
    installProfile();
    const stream = heldStream();
    const { user } = await openPanel();
    await ask(user, '¿Dónde hay milanesas baratas?');

    stream.send('status', { phase: 'searching', tool: 'search_dishes' });
    stream.send('status', { phase: 'searching', tool: 'search_dishes' });
    stream.send('status', { phase: 'searching', tool: 'search_review_insights' });
    await screen.findAllByText('Leyendo reseñas de clientes…');

    const toggle = screen.getByRole('button', { name: 'Ver pasos' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toContain('Ocultar pasos');

    const steps = within(document.getElementById(toggle.getAttribute('aria-controls') ?? '')!)
      .getAllByRole('listitem')
      .map((step) => step.textContent);
    expect(steps).toEqual([
      'Buscando platos en los menús (hecho)',
      'Leyendo reseñas de clientes… (en curso)',
    ]);

    stream.send('reply', {
      message: 'Encontré esto en Cartio.',
      recommendations: [card(merchantId, 'Bodegón Sur')],
    });
    stream.close();

    expect(await screen.findByText('Buscó en menús y reseñas')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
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
    const { user, baseElement } = await openPanel();

    await ask(user, '¿Qué hay?');
    expect(
      await screen.findAllByText('Buscando en comercios, platos y reseñas de Cartio…'),
    ).toHaveLength(3);
    await expectNoAxeViolations(baseElement);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(
      await screen.findByText('Cancelaste la consulta. Podés volver a enviarla si querés.'),
    ).toBeTruthy();
    await waitFor(() => expect(cancelStream).toHaveBeenCalled());
  });
});

describe('AssistantPanel · cuenta y sesión', () => {
  async function askAndReceiveReply() {
    installProfile();
    installReply();
    const opened = await openPanel();
    await ask(opened.user, '¿Dónde hay milanesas?');
    await screen.findByText('Encontré una opción en Cartio.');
    return opened;
  }

  it('rn31 si entra otra cuenta, la conversación y el límite diario no pasan a ella', async () => {
    const { user, tab } = await askAndReceiveReply();

    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({ ...customerProfile, id: '7a2b3c4d-9c5e-4f60-8b1c-2d3e4f5a6b7c' }),
      ),
    );
    act(() => {
      tab.session.setAccessToken(fakeAccessToken('otra-cuenta'));
    });

    // El panel se cierra al cambiar de cuenta y, al reabrirlo, no queda nada de la anterior.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Preguntar al asistente' }));
    expect(await screen.findByRole('heading', { name: '¿Qué querés encontrar?' })).toBeTruthy();
    expect(document.querySelector('[data-turn-id]')).toBeNull();
    expect(screen.queryByText('Encontré una opción en Cartio.')).toBeNull();
  });

  it('al cerrar la sesión se vacía la conversación y el visitante ve la invitación', async () => {
    const { user, tab } = await askAndReceiveReply();

    act(() => {
      tab.session.clearSession();
      tab.queryClient.clear();
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Si la misma persona vuelve a ingresar, empieza de cero.
    act(() => {
      tab.session.setAccessToken(fakeAccessToken('cliente'));
    });
    await user.click(await screen.findByRole('button', { name: 'Preguntar al asistente' }));
    expect(await screen.findByRole('heading', { name: '¿Qué querés encontrar?' })).toBeTruthy();
    expect(document.querySelector('[data-turn-id]')).toBeNull();
  });

  it('si la caché se limpia (renovar la sesión), la misma cuenta conserva su conversación', async () => {
    const { tab } = await askAndReceiveReply();

    act(() => {
      tab.queryClient.clear();
    });

    expect(screen.getByRole('dialog', { name: 'Asistente de IA' })).toBeTruthy();
    expect(screen.getByText('Encontré una opción en Cartio.')).toBeTruthy();
    expect(screen.getByText('¿Dónde hay milanesas?')).toBeTruthy();
  });

  it('rn31 un segundo envío con una consulta en curso no manda otro pedido', async () => {
    installProfile();
    let requests = 0;
    const stream = heldStream();
    server.use(
      http.post(apiUrl('/assistant/queries'), () => {
        requests += 1;
        return new HttpResponse(new ReadableStream<Uint8Array>(), {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );
    const { user } = await openPanel();
    await ask(user, '¿Qué hay?');
    await screen.findByRole('button', { name: 'Cancelar' });

    await user.click(screen.getByRole('button', { name: 'Preguntar' }));
    await user.keyboard('{Enter}');

    expect(requests).toBe(1);
    stream.close();
  });
});

describe('AssistantPanel · escritorio', () => {
  /** Detiene la navegación de los enlaces, que en jsdom no hay router, y deja correr su `onClick`. */
  function stopNavigation() {
    const prevent = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('a')) event.preventDefault();
    };
    document.addEventListener('click', prevent, true);
    return () => document.removeEventListener('click', prevent, true);
  }

  function abstain() {
    installProfile();
    server.use(
      http.post(apiUrl('/assistant/queries'), () =>
        sse(sseEvent('abstention', { message: 'No encontré eso en Cartio' })),
      ),
    );
  }

  it('desde md el panel no tapa la página: sin fondo, y tocar afuera no lo cierra', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 48rem)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    installProfile();
    const { user } = await openPanel();

    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeNull();
    await user.click(document.body);
    expect(screen.getByRole('dialog', { name: 'Asistente de IA' })).toBeTruthy();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('desde md seguir un enlace del panel lo deja abierto', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 48rem)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const restore = stopNavigation();
    abstain();
    const { user } = await openPanel();
    await ask(user, '¿Hay sushi?');

    await user.click(await screen.findByRole('link', { name: 'Buscar con filtros' }));
    expect(screen.getByRole('dialog', { name: 'Asistente de IA' })).toBeTruthy();
    restore();
  });

  it('en el celular hay fondo y seguir un enlace del panel lo cierra', async () => {
    const restore = stopNavigation();
    abstain();
    const { user } = await openPanel();
    expect(document.querySelector('[data-slot="dialog-overlay"]')).not.toBeNull();
    await ask(user, '¿Hay sushi?');

    await user.click(await screen.findByRole('link', { name: 'Buscar con filtros' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    restore();
  });
});

/** Responde a cada pedido con el siguiente cuerpo SSE y guarda lo que mandó la web. */
function installQueue(responses: string[]) {
  const bodies: Array<Record<string, unknown>> = [];
  server.use(
    http.post(apiUrl('/assistant/queries'), async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return sse(responses[Math.min(bodies.length, responses.length) - 1] ?? '');
    }),
  );
  return bodies;
}

const cafeReply = (extra: Record<string, unknown> = {}) =>
  sseEvent('reply', {
    message: 'Encontré una opción en Cartio.',
    recommendations: [
      {
        ...card(merchantId, 'Café Sur'),
        typeSlug: 'cafe',
        menuItem: {
          menuItemId: menuItemId,
          name: 'Café con leche',
          description: null,
          priceCents: 350000,
          averageScore: 4.5,
          reviewCount: 8,
          adjustedScore: 4.4,
        },
      },
    ],
    criteria: { kind: 'dish' },
    ...extra,
  });

const menuItemId = '33333333-3333-4333-8333-333333333333';

describe('AssistantPanel · conversación (#278)', () => {
  it('rn30 la segunda pregunta lleva las últimas vueltas con los ids que salieron del servidor', async () => {
    installProfile();
    const bodies = installQueue([cafeReply(), cafeReply()]);
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay café?');
    await screen.findByText('Encontré una opción en Cartio.');
    await ask(user, 'Y algo dulce');
    await waitFor(() => expect(bodies).toHaveLength(2));

    expect(bodies[0]).toEqual({ question: '¿Dónde hay café?' });
    expect(bodies[1]).toEqual({
      question: 'Y algo dulce',
      history: [
        {
          question: '¿Dónde hay café?',
          outcome: 'reply',
          merchantIds: [merchantId],
          menuItemIds: [menuItemId],
          criteria: { kind: 'dish' },
        },
      ],
    });
  });

  it('hu11 "Más barato" repite la pregunta original con el refinamiento y muestra el chip como burbuja', async () => {
    installProfile();
    const bodies = installQueue([
      cafeReply(),
      cafeReply({ criteria: { kind: 'dish', sort: 'price_asc' } }),
    ]);
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay café?');
    await screen.findByText('Encontré una opción en Cartio.');
    const chips = screen.getByRole('list', { name: 'Afinar la respuesta' });
    expect(
      within(chips)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Más barato', 'Abierto ahora']);
    await user.click(within(chips).getByRole('button', { name: 'Más barato' }));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({ question: '¿Dónde hay café?', refine: 'cheaper' });
    expect(bodies[1]?.history).toHaveLength(1);
    // La burbuja del cliente dice lo que tocó, no repite la pregunta.
    expect(await screen.findAllByText('Más barato')).not.toHaveLength(0);
    // Los chips quedan solo debajo de la última respuesta, y el que ya se aplicó se oculta.
    await waitFor(() =>
      expect(screen.getAllByRole('list', { name: 'Afinar la respuesta' })).toHaveLength(1),
    );
    const remaining = within(screen.getByRole('list', { name: 'Afinar la respuesta' }));
    expect(remaining.queryByRole('button', { name: 'Más barato' })).toBeNull();
    expect(remaining.getByRole('button', { name: 'Abierto ahora' })).toBeTruthy();
  });

  it('oculta el refinamiento que la búsqueda ya aplicó', async () => {
    installProfile();
    installQueue([cafeReply({ criteria: { kind: 'dish', openNow: true } })]);
    const { user } = await openPanel();

    await ask(user, 'Café abierto');

    const chips = within(await screen.findByRole('list', { name: 'Afinar la respuesta' }));
    expect(chips.queryByRole('button', { name: 'Abierto ahora' })).toBeNull();
    expect(chips.getByRole('button', { name: 'Más barato' })).toBeTruthy();
  });

  it('rn30 la repregunta arma el texto y los chips con valores cerrados y pasa axe', async () => {
    installProfile();
    installQueue([
      sseEvent('clarification', {
        dimension: 'sort',
        options: ['price_asc', 'score'],
        remainingToday: 20,
      }),
    ]);
    const { user, baseElement } = await openPanel();

    await ask(user, 'algo para comer');

    // Una vez en la conversación y otra en la región que lee el lector de pantalla.
    expect(await screen.findAllByText('¿Priorizo precio o puntaje?')).toHaveLength(2);
    const options = within(screen.getByRole('list', { name: 'Opciones' }));
    expect(options.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Más barato',
      'Mejor puntuado',
    ]);
    await expectNoAxeViolations(baseElement);
  });

  it('tocar una opción manda la respuesta con la pregunta original y deja los chips solo en la última vuelta', async () => {
    installProfile();
    const bodies = installQueue([
      sseEvent('clarification', { dimension: 'sort', options: ['price_asc', 'score'] }),
      cafeReply(),
    ]);
    const { user } = await openPanel();

    await ask(user, 'algo para comer');
    await user.click(await screen.findByRole('button', { name: 'Mejor puntuado' }));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual({
      question: 'algo para comer',
      history: [{ question: 'algo para comer', outcome: 'clarification', dimension: 'sort' }],
      clarificationAnswer: { dimension: 'sort', value: 'score' },
    });
    await screen.findByText('Encontré una opción en Cartio.');
    expect(screen.queryByRole('list', { name: 'Opciones' })).toBeNull();
  });

  it('rn30 la repregunta libre del servidor reemplaza la cerrada y los candidatos salen de la base (#333)', async () => {
    installProfile();
    const tostadoCafe = '11111111-1111-4111-8111-111111111111';
    const tostadoBar = '22222222-2222-4222-8222-222222222222';
    const bodies = installQueue([
      sseEvent('clarification', {
        dimension: 'entity',
        question: '¿Cuál Tostado decís, el café o el bar?',
        options: [
          { value: tostadoCafe, label: 'Tostado Café' },
          { value: tostadoBar, label: 'Tostado Bar' },
        ],
      }),
      cafeReply(),
    ]);
    const { user, baseElement } = await openPanel();

    await ask(user, 'un café en Tostado');

    expect(await screen.findAllByText('¿Cuál Tostado decís, el café o el bar?')).toHaveLength(2);
    expect(screen.queryByText('¿A cuál te referís?')).toBeNull();
    await expectNoAxeViolations(baseElement);
    await user.click(
      within(screen.getByRole('list', { name: 'Opciones' })).getByRole('button', {
        name: 'Tostado Bar',
      }),
    );

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({
      question: 'un café en Tostado',
      clarificationAnswer: { dimension: 'entity', value: tostadoBar },
    });
    // La burbuja del cliente dice el comercio que tocó.
    expect(await screen.findAllByText('Tostado Bar')).not.toHaveLength(0);
  });

  it('rn30 un monto dudoso se elige en pesos y viaja en centavos (#333)', async () => {
    installProfile();
    const bodies = installQueue([
      sseEvent('clarification', {
        dimension: 'price_amount',
        field: 'maxPriceCents',
        options: [1_000, 1_000_000],
      }),
      cafeReply(),
    ]);
    const { user } = await openPanel();

    await ask(user, 'milanesa por menos de 10');
    const options = within(await screen.findByRole('list', { name: 'Opciones' }));
    expect(options.getAllByRole('button').map((button) => button.textContent)).toEqual([
      expect.stringMatching(/^\$\s?10$/),
      expect.stringMatching(/^\$\s?10\.000$/),
    ]);
    await user.click(options.getAllByRole('button')[1] as HTMLElement);

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({
      clarificationAnswer: { dimension: 'price_amount', value: 1_000_000 },
    });
  });

  it('cercanía sin ubicación ofrece los lugares y "Elegir zona", que abre el selector del navbar (#333, #423)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 48rem)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    installProfile();
    const bodies = installQueue([
      sseEvent('clarification', {
        dimension: 'place',
        options: [
          { value: 'costanera', label: 'Costanera' },
          { value: 'peatonal-junin', label: 'Peatonal Junín' },
        ],
      }),
      cafeReply(),
    ]);
    function Harness() {
      const { areaDialogOpen } = useSharedUserLocation();
      return <span data-testid="place-area-dialog">{areaDialogOpen ? 'open' : 'closed'}</span>;
    }
    const user = userEvent.setup();
    renderWithSession(
      <UserLocationProvider>
        <Harness />
        <AssistantProvider>
          <AssistantPanel />
        </AssistantProvider>
      </UserLocationProvider>,
      signedInTab(),
    );
    await user.click(await screen.findByRole('button', { name: 'Preguntar al asistente' }));
    await screen.findByRole('dialog', { name: 'Asistente de IA' });

    await ask(user, 'un café cerca');

    const options = within(await screen.findByRole('list', { name: 'Opciones' }));
    expect(options.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Costanera',
      'Peatonal Junín',
    ]);
    expect(screen.queryByRole('button', { name: 'Usar mi ubicación' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Elegir zona' }));
    expect(screen.getByTestId('place-area-dialog').textContent).toBe('open');
    await user.click(options.getByRole('button', { name: 'Costanera' }));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({
      clarificationAnswer: { dimension: 'place', value: 'costanera' },
    });
  });

  it('rn30 una respuesta relajada dice qué no se cumple y cuándo abre el comercio (#333)', async () => {
    installProfile();
    installQueue([
      cafeReply({
        message: 'No encontré todo lo que pediste. Esto es lo más cercano.',
        relaxed: ['open_now'],
        recommendations: [
          {
            ...card(merchantId, 'Café Sur'),
            typeSlug: 'cafe',
            openNow: false,
            signals: { opensAt: { day: 'today', time: '20:00' } },
          },
        ],
        criteria: { kind: 'dish', dietaryTags: ['vegan'] },
      }),
    ]);
    const { user, baseElement } = await openPanel();

    await ask(user, 'algo vegano abierto ahora');

    expect(await screen.findByText('No se cumple: abierto ahora.')).toBeTruthy();
    expect(screen.getByText(/Abre hoy a las 20:00/)).toBeTruthy();
    expect(screen.getByText(/Busqué platos con opciones vegano/)).toBeTruthy();
    await expectNoAxeViolations(baseElement);
  });

  it.each([
    [5, 'Te quedan 5 consultas hoy.'],
    [1, 'Te queda 1 consulta hoy.'],
  ])('rn31 con %i restantes avisa "%s"', async (remainingToday, notice) => {
    installProfile();
    installQueue([cafeReply({ remainingToday })]);
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay café?');

    expect(await screen.findByText(notice)).toBeTruthy();
  });

  it('rn31 con más de 5 restantes no muestra el contador', async () => {
    installProfile();
    installQueue([cafeReply({ remainingToday: 6 })]);
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay café?');
    await screen.findByText('Encontré una opción en Cartio.');

    expect(screen.queryByText(/Te quedan|Te queda/)).toBeNull();
  });

  it('rn31 el tope técnico de pedidos explica que se vuelve mañana y bloquea el envío', async () => {
    installProfile();
    server.use(
      http.post(apiUrl('/assistant/queries'), () => problem(429, 'assistant_request_limit')),
    );
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay café?');

    expect((await screen.findAllByText(/máximo de pedidos de hoy/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('textbox', { name: /Tu pregunta/ }).hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('reintentar un refinamiento que falló conserva el refinamiento y el contexto', async () => {
    installProfile();
    let calls = 0;
    const bodies: Array<Record<string, unknown>> = [];
    server.use(
      http.post(apiUrl('/assistant/queries'), async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>);
        calls += 1;
        if (calls === 2) return problem(503, 'assistant_provider_rate_limited');
        return sse(cafeReply());
      }),
    );
    const { user } = await openPanel();

    await ask(user, '¿Dónde hay café?');
    await user.click(await screen.findByRole('button', { name: 'Más barato' }));
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(bodies).toHaveLength(3));
    expect(bodies[2]).toMatchObject({ question: '¿Dónde hay café?', refine: 'cheaper' });
    expect(bodies[2]?.history).toHaveLength(1);
  });
});

describe('encabezado y sugerencias rotativas (#286)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('muestra "Asistente de IA", rota con "Otras ideas" anunciando el cambio, pasa axe y deja 3 fijas al abstenerse', async () => {
    installProfile();
    server.use(
      http.post(apiUrl('/assistant/queries'), () =>
        sse(sseEvent('abstention', { message: 'No encontré eso en Cartio' })),
      ),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user, baseElement } = await openPanel();

    const dialog = screen.getByRole('dialog', { name: 'Asistente de IA' });
    expect(within(dialog).getByRole('heading', { name: 'Asistente de IA' })).toBeTruthy();
    await screen.findByRole('button', { name: starterQuestionBatch(0)[0] ?? '' });
    for (const question of starterQuestionBatch(0)) {
      expect(screen.getByRole('button', { name: question })).toBeTruthy();
    }
    await expectNoAxeViolations(baseElement);

    await user.click(screen.getByRole('button', { name: 'Otras ideas' }));
    for (const question of starterQuestionBatch(1)) {
      expect(screen.getByRole('button', { name: question })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: starterQuestionBatch(0)[0] ?? '' })).toBeNull();
    expect(screen.getByText('Mostrando otras 3 preguntas de ejemplo.')).toBeTruthy();

    // Al elegir manualmente con "Otras ideas", se detiene la rotación automática (WCAG 2.2.2).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTER_ROTATION_MS * 2);
    });
    expect(screen.getByRole('button', { name: starterQuestionBatch(1)[0] ?? '' })).toBeTruthy();

    await ask(user, '¿Dónde hay sushi?');
    expect((await screen.findAllByText('No encontré eso en Cartio')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Otras ideas' })).toBeNull();
    for (const question of starterQuestionBatch(0)) {
      expect(screen.getByRole('button', { name: question })).toBeTruthy();
    }

    // En abstención las 3 sugerencias quedan fijas aunque pase el intervalo.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTER_ROTATION_MS * 2);
    });
    for (const question of starterQuestionBatch(0)) {
      expect(screen.getByRole('button', { name: question })).toBeTruthy();
    }
  });

  it('rota automáticamente cada 8 s y pausa en hover y foco sin pisarse entre sí', async () => {
    installProfile();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = await openPanel();

    const first = starterQuestionBatch(0)[0] ?? '';
    const second = starterQuestionBatch(1)[0] ?? '';
    const third = starterQuestionBatch(2)[0] ?? '';
    await screen.findByRole('button', { name: first });

    // Rotación inicial desde el montaje.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTER_ROTATION_MS);
    });
    expect(screen.getByRole('button', { name: second })).toBeTruthy();

    // Pausa por hover y reanudación al salir.
    const chipSecond = screen.getByRole('button', { name: second });
    const listContainer = chipSecond.closest('div');
    if (!listContainer) throw new Error('Se esperaba el contenedor de sugerencias');
    fireEvent.mouseEnter(listContainer);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTER_ROTATION_MS);
    });
    expect(screen.getByRole('button', { name: second })).toBeTruthy();

    // Si además está enfocado un chip, mouseLeave no debe despausar ni perder el foco.
    fireEvent.focus(chipSecond);
    fireEvent.mouseLeave(listContainer);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTER_ROTATION_MS);
    });
    expect(screen.getByRole('button', { name: second })).toBeTruthy();

    // Mover el foco dentro del mismo contenedor (a "Otras ideas") mantiene la pausa.
    const moreButton = screen.getByRole('button', { name: 'Otras ideas' });
    fireEvent.blur(chipSecond, { relatedTarget: moreButton });
    fireEvent.focus(moreButton);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTER_ROTATION_MS);
    });
    expect(screen.getByRole('button', { name: second })).toBeTruthy();

    // Al salir el foco hacia el campo de pregunta, se reanuda la rotación.
    const textbox = screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Tu pregunta/ });
    fireEvent.blur(moreButton, { relatedTarget: textbox });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTER_ROTATION_MS);
    });
    expect(screen.getByRole('button', { name: third })).toBeTruthy();

    vi.useRealTimers();
    await user.click(screen.getByRole('button', { name: third }));
    expect(textbox.value).toBe(third);
  });

  it('con prefers-reduced-motion no rota automáticamente desde el montaje', async () => {
    installProfile();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion: reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.useFakeTimers({ shouldAdvanceTime: true });

    await openPanel();
    const first = starterQuestionBatch(0)[0] ?? '';
    await screen.findByRole('button', { name: first });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STARTER_ROTATION_MS * 2);
    });
    expect(screen.getByRole('button', { name: first })).toBeTruthy();
  });
});

describe('ubicación compartida con el navbar (#279, #423)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function NavbarLocationHarness() {
    const { selectZone, selectMapArea, clearArea, areaDialogOpen } = useSharedUserLocation();
    return (
      <div>
        <button type="button" onClick={() => selectZone('costanera-norte')}>
          Simular zona Costanera
        </button>
        <button
          type="button"
          onClick={() => selectMapArea({ longitude: -58.8348, latitude: -27.4672 }, 2000)}
        >
          Simular área en mapa
        </button>
        <button type="button" onClick={clearArea}>
          Simular limpiar zona
        </button>
        <span data-testid="area-dialog-state">{areaDialogOpen ? 'open' : 'closed'}</span>
      </div>
    );
  }

  function installReplyWithDistance() {
    const bodies: Array<Record<string, unknown>> = [];
    server.use(
      http.post(apiUrl('/assistant/queries'), async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        bodies.push(body);
        return sse(
          sseEvent('status', { phase: 'searching', tool: 'search_merchants' }) +
            sseEvent('reply', {
              message: 'Soy la IA de Cartio. Encontré estas opciones para vos.',
              recommendations: [
                {
                  ...card(merchantId, 'Café Sur'),
                  typeSlug: 'cafe',
                  averageScore: 4.5,
                  reviewCount: 8,
                  ...(body.location ? { distanceMeters: 650 } : {}),
                },
              ],
            }),
        );
      }),
    );
    return bodies;
  }

  async function openPanelWithSharedLocation(tab = signedInTab()) {
    const user = userEvent.setup();
    const view = renderWithSession(
      <UserLocationProvider>
        <NavbarLocationHarness />
        <AssistantProvider>
          <AssistantPanel />
        </AssistantProvider>
      </UserLocationProvider>,
      tab,
    );
    await user.click(await screen.findByRole('button', { name: 'Preguntar al asistente' }));
    await screen.findByRole('dialog', { name: 'Asistente de IA' });
    return { user, ...view };
  }

  it('rnf09 no muestra "Usar mi ubicación" en el compositor, envía por defecto la ubicación del navbar redondeada a 100 m, permite quitarla y no guarda en storage', async () => {
    installProfile();
    const bodies = installReplyWithDistance();
    const storageWrites: string[] = [];
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key) => {
      storageWrites.push(key);
    });

    const { user, baseElement } = await openPanelWithSharedLocation();
    expect(screen.queryByRole('button', { name: 'Usar mi ubicación' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ubicación activa' })).toBeNull();
    expect(screen.queryByText(/Zona activa:/)).toBeNull();

    // Sin zona activa no viaja location.
    await ask(user, '¿Dónde hay empanadas?');
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).not.toHaveProperty('location');

    fireEvent.click(screen.getByRole('button', { name: 'Simular área en mapa', hidden: true }));
    expect(await screen.findByText(/Zona activa:/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cambiar zona' })).toBeTruthy();
    await ask(user, '¿Dónde hay café?');

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]?.location).toEqual({ longitude: -58.835, latitude: -27.467 });
    expect(await screen.findByText('650 m')).toBeTruthy();
    await expectNoAxeViolations(baseElement);

    await user.click(screen.getByRole('button', { name: 'Cerca mío' }));
    await waitFor(() => expect(bodies).toHaveLength(3));
    expect(bodies[2]).toMatchObject({
      question: '¿Dónde hay café?',
      refine: 'near',
      location: { longitude: -58.835, latitude: -27.467 },
    });
    expect(bodies[2]?.history).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Cerca mío' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Quitar zona' }));
    expect(screen.queryByText(/Zona activa:/)).toBeNull();
    await ask(user, '¿Dónde hay medialunas?');
    await waitFor(() => expect(bodies).toHaveLength(4));
    expect(bodies[3]).not.toHaveProperty('location');
    expect(storageWrites).toEqual([]);
  }, 15_000);

  it('rnf09 ante location_required ofrece "Elegir zona", usa coordenadas redondeadas y cubre !isLast (#423)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 48rem)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    installProfile();
    const expectedCostanera = roundLocationTo100m(findCorrientesZone('costanera-norte')!.center);
    const bodies: Array<Record<string, unknown>> = [];
    server.use(
      http.post(apiUrl('/assistant/queries'), async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        bodies.push(body);
        if (!body.location) {
          return sse(
            sseEvent('abstention', {
              message: 'Necesito tu ubicación para buscar cerca tuyo',
              reason: 'location_required',
            }),
          );
        }
        return sse(
          sseEvent('reply', {
            message: 'Soy la IA de Cartio. Encontré estas opciones para vos.',
            recommendations: [{ ...card(merchantId, 'Café Sur'), distanceMeters: 300 }],
          }),
        );
      }),
    );

    const { user } = await openPanelWithSharedLocation();
    await ask(user, 'cafés cerca mío');
    expect(await screen.findByText(/Elegí tu zona desde la barra superior/)).toBeTruthy();
    await expectNoAxeViolations(screen.getByRole('dialog', { name: 'Asistente de IA' }));

    await user.click(screen.getByRole('button', { name: 'Elegir zona' }));
    expect(screen.getByTestId('area-dialog-state').textContent).toBe('open');

    fireEvent.click(screen.getByRole('button', { name: 'Simular zona Costanera', hidden: true }));
    expect(await screen.findByRole('button', { name: 'Buscar cerca mío' })).toBeTruthy();

    // Al enviar una nueva consulta, el turno anterior location_required pasa a !isLast con hasLocation=true.
    await ask(user, 'cafés abiertos');
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]?.location).toEqual(expectedCostanera);
    expect(await screen.findByText('300 m')).toBeTruthy();
    expect(
      screen.getByText('Activaste tu zona. Podés repetir la pregunta si querés buscar cerca tuyo.'),
    ).toBeTruthy();
  });

  it('rnf09 integra AreaSelectorDialog real en móvil (sin doble modal) y en escritorio (restaura foco) (#423)', async () => {
    installProfile();
    server.use(
      http.post(apiUrl('/assistant/queries'), () =>
        sse(
          sseEvent('abstention', {
            message: 'Necesito tu ubicación para buscar cerca tuyo',
            reason: 'location_required',
          }),
        ),
      ),
    );
    function RealShell() {
      const { areaDialogOpen, setAreaDialogOpen } = useSharedUserLocation();
      return (
        <>
          <AssistantProvider>
            <AssistantPanel />
          </AssistantProvider>
          <AreaSelectorDialog open={areaDialogOpen} onOpenChange={setAreaDialogOpen} />
        </>
      );
    }

    // Móvil (< md): cierra temporalmente la hoja del asistente al abrir el selector y la reabre al cerrar.
    const mobileUser = userEvent.setup();
    const mobile = renderWithSession(
      <UserLocationProvider>
        <RealShell />
      </UserLocationProvider>,
      signedInTab(),
    );
    await mobileUser.click(await screen.findByRole('button', { name: 'Preguntar al asistente' }));
    await screen.findByRole('dialog', { name: 'Asistente de IA' });
    await ask(mobileUser, 'cafés cerca mío');
    await mobileUser.click(await screen.findByRole('button', { name: 'Elegir zona' }));
    expect(screen.queryByRole('dialog', { name: 'Asistente de IA' })).toBeNull();
    const areaDialog = await screen.findByRole('dialog', {
      name: '¿Por qué zona querés explorar?',
    });
    expect(areaDialog.classList).toContain('z-60');
    await mobileUser.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '¿Por qué zona querés explorar?' })).toBeNull(),
    );
    await screen.findByRole('dialog', { name: 'Asistente de IA' });
    mobile.unmount();

    // Escritorio (md+): ambos conviven con z-60 encima y Escape devuelve el foco al botón disparador.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 48rem)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const desktopUser = userEvent.setup();
    renderWithSession(
      <UserLocationProvider>
        <RealShell />
      </UserLocationProvider>,
      signedInTab(),
    );
    await desktopUser.click(await screen.findByRole('button', { name: 'Preguntar al asistente' }));
    await screen.findByRole('dialog', { name: 'Asistente de IA' });
    await ask(desktopUser, 'cafés cerca mío');
    const chooseZoneBtn = await screen.findByRole('button', { name: 'Elegir zona' });
    await desktopUser.click(chooseZoneBtn);
    await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    await desktopUser.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '¿Por qué zona querés explorar?' })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).toBe(chooseZoneBtn));
  });

  it('rnf09 limpia la zona compartida y cierra el selector al cerrar sesión para no filtrarla a otra cuenta', async () => {
    installProfile();
    const bodies = installReplyWithDistance();
    const expectedCostanera = roundLocationTo100m(findCorrientesZone('costanera-norte')!.center);
    const tab = signedInTab();
    const { user } = await openPanelWithSharedLocation(tab);
    fireEvent.click(screen.getByRole('button', { name: 'Simular zona Costanera', hidden: true }));
    await ask(user, '¿Dónde hay café?');
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]?.location).toEqual(expectedCostanera);

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar zona' }));
    expect(screen.getByTestId('area-dialog-state').textContent).toBe('open');

    act(() => {
      tab.session.clearSession();
      tab.queryClient.clear();
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('area-dialog-state').textContent).toBe('closed');

    act(() => {
      tab.session.setAccessToken(fakeAccessToken('otra-cuenta'));
    });
    await user.click(await screen.findByRole('button', { name: 'Preguntar al asistente' }));
    await ask(user, '¿Dónde hay café?');
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).not.toHaveProperty('location');
  });
});
