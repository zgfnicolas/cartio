import { describe, expect, it, vi } from 'vitest';
import { assistantModelAnswerSchema } from './assistant-answer.schema.ts';
import { AssistantLoopError } from './assistant-loop.errors.ts';
import type { AssistantLoopResult, AssistantLoopService } from './assistant-loop.service.ts';
import type { AssistantQuotaService } from './assistant-quota.service.ts';
import type { AssistantToolExecution } from './assistant-tools.ts';
import { createAssistantService } from './assistant.service.ts';

const CUSTOMER_ID = 'customer-1';
const MERCHANT_ID = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const MERCHANT_TOOL_RESULT: AssistantToolExecution = {
  ok: true,
  tool: 'search_merchants',
  result: {
    results: [
      {
        merchantId: MERCHANT_ID,
        slug: 'la-esquina',
        name: 'La Esquina',
        typeSlug: 'cafe',
        averageScore: 4.5,
        reviewCount: 8,
        isNew: false,
        adjustedScore: 4.3,
        openNow: true,
      },
    ],
  },
};

const loopResult: AssistantLoopResult = {
  answer: assistantModelAnswerSchema.parse({
    answerable: true,
    message: 'Mensaje libre del modelo.',
    recommendations: [
      { merchantId: MERCHANT_ID, reviewIds: [], reason: 'Motivo libre del modelo.' },
    ],
  }),
  toolResults: [MERCHANT_TOOL_RESULT],
  toolsUsed: ['search_merchants'],
  toolFailures: false,
  rounds: 1,
  toolCalls: 1,
  usage: { promptTokens: 100, completionTokens: 50 },
};

function setup(result = loopResult, runOverride?: AssistantLoopService['run']) {
  const order: string[] = [];
  let failLoop: Error | undefined;
  const quota: Pick<AssistantQuotaService, 'reserve' | 'complete' | 'release'> = {
    reserve: vi.fn(() => {
      order.push('reserve');
      return Promise.resolve({ reservationId: 'reservation-1', allowClarification: true });
    }),
    complete: vi.fn((_customerId, _reservationId, answer) => {
      order.push(`complete:${answer}`);
      return Promise.resolve({ remainingToday: 19 });
    }),
    release: vi.fn(() => {
      order.push('release');
      return Promise.resolve(true);
    }),
  };
  const defaultRun: AssistantLoopService['run'] = async (_input, _signal, onProgress) => {
    order.push('loop');
    if (onProgress) await onProgress('searching');
    if (failLoop !== undefined) throw failLoop;
    return result;
  };
  const loop: Pick<AssistantLoopService, 'run'> = {
    run: vi.fn(runOverride ?? defaultRun),
  };
  const logger = { warn: vi.fn(), error: vi.fn() };
  const service = createAssistantService({
    quota,
    loop,
    logger,
    now: () => 100,
  });

  return {
    service,
    quota,
    loop,
    logger,
    order,
    failLoop: (error: Error) => {
      failLoop = error;
    },
  };
}

describe('createAssistantService', () => {
  it('rn31 reserva antes de llamar al bucle y completa con el mensaje del servidor', async () => {
    const { service, quota, order } = setup();
    const progress = vi.fn();
    const result = await service.ask(
      CUSTOMER_ID,
      { question: '¿Dónde hay café?' },
      { signal: new AbortController().signal, onProgress: progress },
    );

    expect(order).toEqual([
      'reserve',
      'loop',
      'complete:Soy la IA de Cartio. Encontré estas opciones para vos.',
    ]);
    expect(quota.complete).toHaveBeenCalledWith(
      CUSTOMER_ID,
      'reservation-1',
      'Soy la IA de Cartio. Encontré estas opciones para vos.',
      ['search_merchants'],
    );
    expect(result.presentation.event).toBe('reply');
    expect(result.metrics).toMatchObject({ toolsUsed: ['search_merchants'], rounds: 1 });
    expect(progress).toHaveBeenCalledWith('searching');
  });

  it('rn31 libera una reserva si falla el proveedor', async () => {
    const { service, quota, failLoop } = setup();
    const providerError = new AssistantLoopError('provider_rate_limited', {
      retryAfterSeconds: 45,
    });
    failLoop(providerError);

    await expect(
      service.ask(
        CUSTOMER_ID,
        { question: '¿Dónde hay café?' },
        {
          signal: new AbortController().signal,
          onProgress: () => {},
        },
      ),
    ).rejects.toBe(providerError);

    expect(quota.release).toHaveBeenCalledWith(CUSTOMER_ID, 'reservation-1');
    expect(quota.complete).not.toHaveBeenCalled();
  });

  it('rn31 libera la reserva cuando se cancela por desconexión del cliente', async () => {
    const abortableRun: AssistantLoopService['run'] = (_input, signal) =>
      new Promise<AssistantLoopResult>((_resolve, reject) => {
        const abort = () => reject(new AssistantLoopError('cancelled'));
        if (signal?.aborted) abort();
        else signal?.addEventListener('abort', abort, { once: true });
      });
    const { service, quota } = setup(loopResult, abortableRun);
    const clientAbort = new AbortController();
    const pending = service.ask(
      CUSTOMER_ID,
      { question: '¿Dónde hay café?' },
      { signal: clientAbort.signal, onProgress: () => {} },
    );
    await Promise.resolve();
    await Promise.resolve();
    clientAbort.abort();

    await expect(pending).rejects.toMatchObject({ reason: 'cancelled' });
    expect(quota.release).toHaveBeenCalledOnce();
    expect(quota.complete).not.toHaveBeenCalled();
  });

  it('rn31 no reserva cupo si el proceso ya inició el apagado', async () => {
    const { service, quota } = setup();
    const shutdown = new AbortController();
    shutdown.abort(new AssistantLoopError('shutting_down'));

    await expect(
      service.ask(
        CUSTOMER_ID,
        { question: '¿Dónde hay café?' },
        {
          signal: shutdown.signal,
          onProgress: () => {},
        },
      ),
    ).rejects.toMatchObject({ reason: 'shutting_down' });
    expect(quota.reserve).not.toHaveBeenCalled();
    expect(quota.release).not.toHaveBeenCalled();
  });

  it('rn30 no presenta como abstención una falla de herramienta', async () => {
    const { service, quota } = setup({
      ...loopResult,
      toolFailures: true,
    });

    await expect(
      service.ask(
        CUSTOMER_ID,
        { question: '¿Dónde hay café?' },
        {
          signal: new AbortController().signal,
          onProgress: () => {},
        },
      ),
    ).rejects.toMatchObject({ reason: 'tool_unavailable' });

    expect(quota.release).toHaveBeenCalledOnce();
    expect(quota.complete).not.toHaveBeenCalled();
  });

  it('rn30 una respuesta parcial se entrega, se registra el descarte y se cobra la consulta', async () => {
    const partial = {
      ...loopResult,
      answer: assistantModelAnswerSchema.parse({
        answerable: true,
        message: 'No debe mostrarse.',
        recommendations: [
          { merchantId: MERCHANT_ID, reviewIds: [] },
          { merchantId: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', reviewIds: [] },
        ],
      }),
    };
    const { service, logger, quota } = setup(partial);

    const result = await service.ask(
      CUSTOMER_ID,
      { question: '¿Dónde hay café?' },
      { signal: new AbortController().signal, onProgress: () => {} },
    );

    expect(result.presentation).toMatchObject({
      event: 'reply',
      invalidCitations: true,
      discardedRecommendations: 1,
    });
    expect(quota.complete).toHaveBeenCalledOnce();
    expect(quota.release).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'assistant.invalid_citations',
        discardedRecommendations: 1,
        answered: true,
      }),
      expect.any(String),
    );
  });

  it('rn30 registra citas inválidas y persiste solo la abstención segura', async () => {
    const invalid = {
      ...loopResult,
      answer: assistantModelAnswerSchema.parse({
        answerable: true,
        message: 'No debe mostrarse.',
        recommendations: [
          {
            merchantId: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
            reviewIds: [],
            reason: 'falsa',
          },
        ],
      }),
    };
    const { service, logger, quota } = setup(invalid);

    const result = await service.ask(
      CUSTOMER_ID,
      { question: '¿Dónde hay café?' },
      { signal: new AbortController().signal, onProgress: () => {} },
    );

    expect(result.presentation).toEqual({
      event: 'abstention',
      data: { message: 'No encontré eso en Cartio' },
      invalidCitations: true,
      discardedRecommendations: 1,
    });
    expect(quota.complete).toHaveBeenCalledWith(
      CUSTOMER_ID,
      'reservation-1',
      'No encontré eso en Cartio',
      ['search_merchants'],
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant.invalid_citations' }),
      expect.any(String),
    );
  });

  it('rn31 libera si la reserva desaparece antes de completarse', async () => {
    const { service, quota } = setup();
    vi.mocked(quota.complete).mockResolvedValueOnce(undefined);

    await expect(
      service.ask(
        CUSTOMER_ID,
        { question: '¿Dónde hay café?' },
        {
          signal: new AbortController().signal,
          onProgress: () => {},
        },
      ),
    ).rejects.toMatchObject({ reason: 'reservation_lost' });

    expect(quota.release).toHaveBeenCalledOnce();
  });
});
