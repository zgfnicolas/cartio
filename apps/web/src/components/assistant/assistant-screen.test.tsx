import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { serveProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { AssistantScreen } from './assistant-screen';

const EVENT_ID = '22222222-2222-4222-8222-222222222222';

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
      const frame = [`id: ${EVENT_ID}`, `event: ${event}`, `data: ${JSON.stringify(data)}`, '', ''];
      controller?.enqueue(encoder.encode(frame.join('\n')));
    },
    close() {
      controller?.close();
    },
  };
}

function card(merchantId: string, name: string) {
  return {
    merchantId,
    slug: name.toLowerCase().replaceAll(' ', '-'),
    name,
    href: `/comercios/${name.toLowerCase().replaceAll(' ', '-')}`,
    reviews: [],
  };
}

async function askQuestion(question: string) {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  serveProfile();
  renderWithSession(<AssistantScreen />, tab);

  // La pantalla se remonta cuando llega el perfil (`key` por usuario): se vuelve a buscar el campo.
  await waitFor(() =>
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Tu pregunta/ }).disabled).toBe(
      false,
    ),
  );
  await userEvent.type(screen.getByRole('textbox', { name: /Tu pregunta/ }), question);
  await userEvent.click(screen.getByRole('button', { name: 'Preguntar' }));
}

describe('AssistantScreen · progreso de la consulta', () => {
  it('rn30 muestra qué herramienta usa el servidor y vuelve al texto de la fase al cambiar (#264)', async () => {
    const stream = heldStream();
    await askQuestion('¿Qué dicen del servicio?');

    stream.send('status', { phase: 'searching', tool: 'search_reviews' });
    expect(await screen.findAllByText('Leyendo reseñas de clientes…')).not.toHaveLength(0);
    expect(
      within(screen.getByRole('status')).getByText('Leyendo reseñas de clientes…'),
    ).toBeTruthy();

    stream.send('status', { phase: 'searching', tool: 'search_menu_items' });
    expect(await screen.findAllByText('Buscando platos en los menús…')).not.toHaveLength(0);
    expect(screen.queryByText('Leyendo reseñas de clientes…')).toBeNull();

    stream.send('status', { phase: 'generating' });
    expect(
      await screen.findAllByText('Preparando una respuesta con esos resultados…'),
    ).not.toHaveLength(0);
    expect(screen.queryByText('Buscando platos en los menús…')).toBeNull();

    stream.send('abstention', { message: 'No encontré eso en Cartio' });
    stream.close();
    expect(await screen.findAllByText('No encontré eso en Cartio')).not.toHaveLength(0);
  });

  it('sin herramienta (una API que todavía no la manda) conserva el texto genérico de la búsqueda', async () => {
    const stream = heldStream();
    await askQuestion('Busco café');

    stream.send('status', { phase: 'searching', tool: 'search_merchants' });
    expect(await screen.findAllByText('Buscando comercios…')).not.toHaveLength(0);

    stream.send('status', { phase: 'searching' });
    expect(
      await screen.findAllByText('Buscando en comercios, platos y reseñas de Cartio…'),
    ).not.toHaveLength(0);
    expect(screen.queryByText('Buscando comercios…')).toBeNull();

    stream.send('abstention', { message: 'No encontré eso en Cartio' });
    stream.close();
    await screen.findAllByText('No encontré eso en Cartio');
  });

  it('las tarjetas de la respuesta se escalonan por posición y siguen accesibles', async () => {
    const stream = heldStream();
    await askQuestion('¿Dónde como asado?');

    stream.send('reply', {
      message: 'Soy la IA de Cartio. Encontré estas opciones para vos.',
      recommendations: [
        card('11111111-1111-4111-8111-111111111111', 'Parrilla Sur'),
        card('33333333-3333-4333-8333-333333333333', 'Parrilla Norte'),
      ],
    });
    stream.close();

    const articles = await screen.findAllByRole('article');
    expect(articles).toHaveLength(2);
    expect(articles.map((article) => article.style.getPropertyValue('--card-index'))).toEqual([
      '0',
      '1',
    ]);
    expect(articles.every((article) => article.classList.contains('cartio-card-in'))).toBe(true);
    expect(screen.getByRole('link', { name: /Parrilla Sur/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Parrilla Norte/ })).toBeTruthy();
  });
});
