import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/api-error';

import { readAssistantStream } from './assistant-stream';

const merchantId = '11111111-1111-4111-8111-111111111111';
const eventId = '22222222-2222-4222-8222-222222222222';

function responseFromText(text: string, contentType = 'text/event-stream') {
  return new Response(text, { headers: { 'Content-Type': contentType } });
}

function eventFrame(event: string, data: unknown, id = eventId, delimiter = '\n'): string {
  return [`id: ${id}`, `event: ${event}`, `data: ${JSON.stringify(data)}`, '', ''].join(delimiter);
}

describe('lector SSE del asistente', () => {
  it('decodifica UTF-8 y eventos cortados entre chunks, e ignora heartbeats', async () => {
    const status =
      ': keep-alive\r\n\r\nid: 22222222-2222-4222-8222-222222222222\r\nevent: status\r\ndata: {"phase":\r\ndata: "searching"}\r\n\r\n';
    const reply = eventFrame('reply', {
      message: 'La milanesa está en Cartio.',
      recommendations: [
        {
          merchantId,
          slug: 'cafe-sur',
          name: 'Café Sur',
          href: '/comercios/cafe-sur',
          reviews: [],
        },
      ],
    });
    const bytes = new TextEncoder().encode(`${status}${reply}`);
    const accentStart = bytes.indexOf(0xc3);
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes.slice(0, accentStart + 1));
          controller.enqueue(bytes.slice(accentStart + 1, accentStart + 9));
          controller.enqueue(bytes.slice(accentStart + 9));
          controller.close();
        },
      }),
      { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } },
    );
    const phases: string[] = [];

    const terminal = await readAssistantStream(response, (event) => {
      if (event.event === 'status') phases.push(event.data.phase);
    });

    expect(phases).toEqual(['searching']);
    expect(terminal).toMatchObject({
      event: 'reply',
      data: {
        message: 'La milanesa está en Cartio.',
        recommendations: [{ merchantId, href: '/comercios/cafe-sur' }],
      },
    });
  });

  it('rn30 entrega la herramienta del estado de búsqueda y rechaza una desconocida o fuera de fase (#264)', async () => {
    const abstention = eventFrame('abstention', { message: 'No encontré eso en Cartio' });
    const tools: Array<string | undefined> = [];

    await readAssistantStream(
      responseFromText(
        `${eventFrame('status', { phase: 'searching', tool: 'search_review_insights' })}${eventFrame('status', { phase: 'generating' })}${abstention}`,
      ),
      (event) => tools.push(event.data.tool),
    );

    expect(tools).toEqual(['search_review_insights', undefined]);
    await expect(
      readAssistantStream(
        responseFromText(eventFrame('status', { phase: 'searching', tool: 'drop_all_tables' })),
      ),
    ).rejects.toMatchObject({ code: 'invalid_response' });
    await expect(
      readAssistantStream(
        responseFromText(
          eventFrame('status', { phase: 'generating', tool: 'search_review_insights' }),
        ),
      ),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('rn30 acepta los motivos y los criterios y rechaza texto libre en los criterios (#277)', async () => {
    const reply = (criteria: unknown) =>
      eventFrame('reply', {
        message: 'Encontré esto en Cartio.',
        criteria,
        recommendations: [
          {
            merchantId,
            slug: 'cafe-sur',
            name: 'Café Sur',
            href: '/comercios/cafe-sur',
            highlights: ['price', 'open_now'],
            reviews: [],
          },
        ],
      });

    const accepted = await readAssistantStream(
      responseFromText(reply({ kind: 'dish', maxPriceCents: 1_000_000, openNow: true })),
    );
    expect(accepted.event === 'reply' && accepted.data.criteria?.maxPriceCents).toBe(1_000_000);

    await expect(
      readAssistantStream(responseFromText(reply({ kind: 'dish', query: 'milanesa' }))),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('rechaza un Content-Type que no es SSE', async () => {
    await expect(
      readAssistantStream(responseFromText('{}', 'application/json')),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('rechaza un evento desconocido o con datos fuera del esquema', async () => {
    await expect(
      readAssistantStream(responseFromText(eventFrame('tool_call', { tool: 'search' }))),
    ).rejects.toMatchObject({ code: 'invalid_response' });
    await expect(
      readAssistantStream(responseFromText(eventFrame('status', { phase: 'thinking' }))),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('rechaza un stream que termina sin respuesta terminal', async () => {
    await expect(
      readAssistantStream(responseFromText(eventFrame('status', { phase: 'searching' }))),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('rechaza eventos posteriores al terminal', async () => {
    const body =
      eventFrame('abstention', { message: 'No encontré eso en Cartio' }) +
      eventFrame('status', { phase: 'searching' });

    await expect(readAssistantStream(responseFromText(body))).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });

  it('rechaza frames que exceden el límite de bytes', async () => {
    const oversized = `id: ${eventId}\nevent: status\ndata: ${'x'.repeat(70_000)}\n\n`;

    await expect(readAssistantStream(responseFromText(oversized))).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });

  it('cancela la lectura cuando se aborta la señal', async () => {
    const controller = new AbortController();
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start() {},
      }),
      { headers: { 'Content-Type': 'text/event-stream' } },
    );
    const reading = readAssistantStream(response, undefined, controller.signal);

    controller.abort();

    await expect(reading).rejects.toBeInstanceOf(DOMException);
  });

  it('no expone el contenido inválido en el error', async () => {
    const response = responseFromText(
      `id: ${eventId}\nevent: reply\ndata: ${JSON.stringify({
        message: '<script>dato privado</script>',
        recommendations: [],
      })}\n\n`,
    );

    const error = await readAssistantStream(response).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as Error).message).not.toContain('dato privado');
  });
});
