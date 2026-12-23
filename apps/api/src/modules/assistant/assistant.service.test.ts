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
  planCacheStatus: 'miss',
  memoryCandidates: [],
  appliedMemories: [],
  factCandidates: [],
  offeredFactIds: [],
  factsUsed: [],
  toolResults: [MERCHANT_TOOL_RESULT],
  toolsUsed: ['search_merchants'],
  toolFailures: false,
  rounds: 1,
  toolCalls: 1,
  usage: { promptTokens: 100, completionTokens: 50 },
};

function setup(
  result = loopResult,
  runOverride?: AssistantLoopService['run'],
  catalogNames?: () => Promise<readonly string[]>,
  memory?: NonNullable<Parameters<typeof createAssistantService>[0]['memory']>,
  memoryFacts?: NonNullable<Parameters<typeof createAssistantService>[0]['memoryFacts']>,
) {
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
    ...(catalogNames && { catalogNames }),
    ...(memory && { memory }),
    ...(memoryFacts && { memoryFacts }),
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
  it('rn42 no tacha los nombres del catálogo de la pregunta, y sigue sin ellos si la lectura falla', async () => {
    const question = 'Cómo llego a Café Martín desde el centro';
    const known = setup(loopResult, undefined, () => Promise.resolve(['Café Martín']));
    const failing = setup(loopResult, undefined, () => Promise.reject(new Error('caída')));
    const callbacks = { signal: new AbortController().signal, onProgress: vi.fn() };

    await known.service.ask(CUSTOMER_ID, { question }, callbacks);
    await failing.service.ask(CUSTOMER_ID, { question }, callbacks);

    expect(known.quota.reserve).toHaveBeenCalledWith(CUSTOMER_ID, question);
    // Sin la lista tacha de más, pero la consulta se responde igual y sin datos sin anonimizar.
    expect(failing.quota.reserve).toHaveBeenCalledWith(
      CUSTOMER_ID,
      expect.not.stringContaining('Martín'),
    );
    expect(failing.loop.run).toHaveBeenCalled();
  });

  it('rn42 el plan, la cuota y lo que se guarda reciben solo la consulta anonimizada', async () => {
    const { service, quota, loop } = setup();

    await service.ask(
      CUSTOMER_ID,
      {
        question: 'Algo rico, escribime a juan@gmail.com',
        history: [{ question: 'Mi cel es 11-5555-1234', outcome: 'reply' }],
      },
      { signal: new AbortController().signal, onProgress: vi.fn() },
    );

    expect(quota.reserve).toHaveBeenCalledWith(CUSTOMER_ID, 'Algo rico, escribime a [email]');
    const sent = vi.mocked(loop.run).mock.calls[0]?.[0];
    expect(JSON.stringify(sent)).not.toMatch(/juan@gmail|5555/u);
    expect(sent?.question).toBe('Algo rico, escribime a [email]');
  });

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
      { kind: 'reply', usage: { promptTokens: 100, completionTokens: 50 } },
    );
    expect(result.presentation.event).toBe('reply');
    expect(result.metrics).toMatchObject({
      toolsUsed: ['search_merchants'],
      rounds: 1,
      planCacheStatus: 'miss',
    });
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

  it('rn31 y rn44 libera una reserva si se agota toda la cadena de proveedores', async () => {
    const { service, quota, failLoop } = setup();
    const chainExhausted = new AssistantLoopError('provider_chain_exhausted', {
      retryAfterSeconds: 300,
    });
    failLoop(chainExhausted);

    await expect(
      service.ask(
        CUSTOMER_ID,
        { question: '¿Dónde hay café?' },
        {
          signal: new AbortController().signal,
          onProgress: () => {},
        },
      ),
    ).rejects.toBe(chainExhausted);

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
      data: { message: 'No encontré eso en Cartio', remainingToday: 19 },
      invalidCitations: true,
      discardedRecommendations: 1,
    });
    expect(quota.complete).toHaveBeenCalledWith(
      CUSTOMER_ID,
      'reservation-1',
      'No encontré eso en Cartio',
      ['search_merchants'],
      { kind: 'abstention', usage: { promptTokens: 100, completionTokens: 50 } },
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

  it('rn31 informa cuántas consultas con respuesta le quedan en el evento terminal', async () => {
    const { service } = setup();

    const result = await service.ask(
      CUSTOMER_ID,
      { question: '¿Dónde hay café?' },
      { signal: new AbortController().signal, onProgress: vi.fn() },
    );

    expect(result.presentation.data).toMatchObject({ remainingToday: 19 });
  });

  it('rn31 una repregunta se guarda como tal, sin texto libre, y informa lo que queda', async () => {
    const clarifying: AssistantLoopResult = {
      ...loopResult,
      answer: { answerable: false, message: '', recommendations: [] },
      toolResults: [],
      toolsUsed: [],
      clarification: { dimension: 'sort', options: ['price_asc', 'score'] },
    };
    const { service, quota } = setup(clarifying);

    const result = await service.ask(
      CUSTOMER_ID,
      { question: 'algo para comer' },
      { signal: new AbortController().signal, onProgress: vi.fn() },
    );

    expect(result.presentation).toMatchObject({
      event: 'clarification',
      data: { dimension: 'sort', options: ['price_asc', 'score'], remainingToday: 19 },
    });
    expect(quota.complete).toHaveBeenCalledWith(
      CUSTOMER_ID,
      'reservation-1',
      'clarification:sort',
      [],
      { kind: 'clarification', usage: { promptTokens: 100, completionTokens: 50 } },
    );
  });

  it('rn42 descarta la pregunta libre con datos personales, la registra sin texto y guarda solo la dimensión', async () => {
    const clarifying: AssistantLoopResult = {
      ...loopResult,
      answer: { answerable: false, message: '', recommendations: [] },
      toolResults: [],
      toolsUsed: [],
      clarification: {
        dimension: 'sort',
        options: ['price_asc', 'score'],
        question: '¿Te llamo al 379 4123456 para confirmar?',
      },
    };
    const { service, quota, logger } = setup(clarifying);

    const result = await service.ask(
      CUSTOMER_ID,
      { question: 'algo para comer' },
      { signal: new AbortController().signal, onProgress: vi.fn() },
    );

    expect(result.presentation).toMatchObject({ event: 'clarification' });
    expect(result.presentation.data).not.toHaveProperty('question');
    expect(logger.warn).toHaveBeenCalledWith(
      { event: 'assistant.clarification_question_rejected', reason: 'personal_data' },
      expect.any(String),
    );
    expect(quota.complete).toHaveBeenCalledWith(
      CUSTOMER_ID,
      'reservation-1',
      'clarification:sort',
      [],
      expect.anything(),
    );
  });

  it('rn30 la relajación del bucle llega al evento de respuesta como lista cerrada', async () => {
    const { service } = setup({ ...loopResult, relaxed: ['open_now'] });

    const result = await service.ask(
      CUSTOMER_ID,
      { question: 'un café abierto ahora' },
      { signal: new AbortController().signal, onProgress: vi.fn() },
    );

    expect(result.presentation).toMatchObject({ event: 'reply' });
    expect(result.presentation.data).toMatchObject({ relaxed: ['open_now'] });
  });

  it('rn30 una repregunta con opciones inválidas no sale: se trata como abstención', async () => {
    const invalid: AssistantLoopResult = {
      ...loopResult,
      answer: { answerable: false, message: '', recommendations: [] },
      toolResults: [],
      clarification: { dimension: 'sort', options: ['price_asc', 'takeaway'] },
    };
    const { service } = setup(invalid);

    const result = await service.ask(
      CUSTOMER_ID,
      { question: 'algo para comer' },
      { signal: new AbortController().signal, onProgress: vi.fn() },
    );

    expect(result.presentation.event).toBe('abstention');
  });

  it('rn31 pasa al bucle si la vuelta puede repreguntar y el contexto ya validado', async () => {
    const { quota, loop } = setup();
    vi.mocked(quota.reserve).mockResolvedValueOnce({
      reservationId: 'reservation-1',
      allowClarification: false,
    });
    const build = vi.fn().mockResolvedValue('<conversation_context>…</conversation_context>');
    const service = createAssistantService({
      quota,
      loop,
      context: { build },
      logger: { warn: vi.fn(), error: vi.fn() },
      now: () => 100,
    });
    const history = [{ question: 'algo para comer', outcome: 'clarification' as const }];

    await service.ask(
      CUSTOMER_ID,
      { question: 'algo para comer', history },
      { signal: new AbortController().signal, onProgress: vi.fn() },
    );

    expect(build).toHaveBeenCalledWith(history);
    expect(loop.run).toHaveBeenCalledWith(
      expect.objectContaining({ question: 'algo para comer' }),
      expect.any(AbortSignal),
      expect.any(Function),
      {
        customerId: CUSTOMER_ID,
        contextBlock: '<conversation_context>…</conversation_context>',
        allowClarification: false,
      },
    );
  });

  it('si falla el contexto igual responde, sin él, y lo registra', async () => {
    const { quota, loop } = setup();
    const logger = { warn: vi.fn(), error: vi.fn() };
    const service = createAssistantService({
      quota,
      loop,
      context: { build: vi.fn().mockRejectedValue(new Error('base caída')) },
      logger,
      now: () => 100,
    });

    const result = await service.ask(
      CUSTOMER_ID,
      { question: '¿Dónde hay café?', history: [{ question: 'hola', outcome: 'reply' }] },
      { signal: new AbortController().signal, onProgress: vi.fn() },
    );

    expect(result.presentation.event).toBe('reply');
    expect(loop.run).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(), {
      customerId: CUSTOMER_ID,
      contextBlock: undefined,
      allowClarification: true,
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant.context_failed' }),
      expect.any(String),
    );
  });
});

describe('memoria de preferencias en la consulta (RN-43, #327)', () => {
  const callbacks = () => ({ signal: new AbortController().signal, onProgress: vi.fn() });
  const withMemory = (extra = {}) => ({
    ...loopResult,
    memoryCandidates: [
      {
        key: 'diet' as const,
        value: 'vegan',
        polarity: 'positive' as const,
        source: 'explicit' as const,
        evidence: 'soy vegano',
      },
    ],
    appliedMemories: [{ id: 'mem-1', key: 'diet' as const, value: 'vegan', label: 'sos vegano' }],
    ...extra,
  });

  it('rn43 le pasa al bucle el estado de la memoria y guarda después de responder', async () => {
    const load = vi.fn(() =>
      Promise.resolve({
        enabled: true,
        preferences: [
          { id: 'mem-1', key: 'diet' as const, value: 'vegan', status: 'active' as const },
        ],
      }),
    );
    const record = vi.fn(() => Promise.resolve({ operations: 1 }));
    const { service, loop, order } = setup(withMemory(), undefined, undefined, {
      load,
      record,
    } as never);

    const result = await service.ask(
      CUSTOMER_ID,
      { question: 'Soy vegano, ¿dónde como?' },
      callbacks(),
    );

    expect(loop.run).toHaveBeenCalledWith(
      expect.objectContaining({ question: 'Soy vegano, ¿dónde como?' }),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ memoryEnabled: true }),
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: CUSTOMER_ID,
        question: 'Soy vegano, ¿dónde como?',
        usedIds: ['mem-1'],
      }),
    );
    // Guarda después de completar la consulta: la respuesta ya está armada.
    expect(order.at(-1)).toMatch(/^complete:/);
    expect(result.presentation.event).toBe('reply');
    if (result.presentation.event === 'reply') {
      expect(result.presentation.data.appliedPreferences).toEqual([
        { key: 'diet', value: 'vegan', label: 'sos vegano' },
      ]);
    }
  });

  it('rn43 si la escritura falla, la respuesta sale igual y se registra sin texto', async () => {
    const record = vi.fn(() => Promise.reject(new Error('caída de la base')));
    const load = vi.fn(() => Promise.resolve({ enabled: true, preferences: [] }));
    const { service, logger } = setup(withMemory(), undefined, undefined, {
      load,
      record,
    });

    const result = await service.ask(CUSTOMER_ID, { question: 'Soy vegano' }, callbacks());

    expect(result.presentation.event).toBe('reply');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant.memory_write_failed', errorName: 'Error' }),
      expect.any(String),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('caída de la base');
  });

  it('rn43 si falla la lectura responde sin memoria, como si estuviera apagada', async () => {
    const load = vi.fn(() => Promise.reject(new Error('caída')));
    const record = vi.fn(() => Promise.resolve({ operations: 0 }));
    const { service, loop, logger } = setup(loopResult, undefined, undefined, {
      load,
      record,
    });

    await service.ask(CUSTOMER_ID, { question: '¿Dónde como?' }, callbacks());

    expect(loop.run).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ memoryEnabled: false, preferences: [] }),
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant.memory_load_failed' }),
      expect.any(String),
    );
  });

  it('rn43 si la consulta falla no se guarda nada', async () => {
    const load = vi.fn(() => Promise.resolve({ enabled: true, preferences: [] }));
    const record = vi.fn(() => Promise.resolve({ operations: 0 }));
    const { service, failLoop } = setup(withMemory(), undefined, undefined, {
      load,
      record,
    });
    failLoop(new Error('proveedor caído'));

    await expect(service.ask(CUSTOMER_ID, { question: 'Soy vegano' }, callbacks())).rejects.toThrow(
      'proveedor caído',
    );
    expect(record).not.toHaveBeenCalled();
  });
});

describe('datos libres en la consulta (RN-43, #328)', () => {
  const callbacks = () => ({ signal: new AbortController().signal, onProgress: vi.fn() });
  const enabledMemory = {
    load: vi.fn(() => Promise.resolve({ enabled: true, preferences: [] })),
    record: vi.fn(() => Promise.resolve({ operations: 0 })),
  };
  const withFacts = (extra = {}) => ({
    ...loopResult,
    factCandidates: [
      {
        text: 'Evita los lugares ruidosos',
        source: 'explicit' as const,
        importance: 2 as const,
        evidence: 'evito los lugares ruidosos',
      },
    ],
    offeredFactIds: ['f1'],
    factsUsed: ['f1'],
    ...extra,
  });
  const recalled = [
    {
      similarity: 0.9,
      fact: { id: 'f1', text: 'Prefiere lugares tranquilos' },
    },
  ];

  it('rn43 recupera los datos libres, se los pasa al bucle y guarda después de responder', async () => {
    const recall = vi.fn(() => Promise.resolve(recalled));
    const record = vi.fn(() => Promise.resolve({ operations: 1 }));
    const { service, loop, order } = setup(withFacts(), undefined, undefined, enabledMemory, {
      recall,
      record,
    } as never);

    await service.ask(CUSTOMER_ID, { question: 'Evito los lugares ruidosos' }, callbacks());

    expect(recall).toHaveBeenCalledWith({
      customerId: CUSTOMER_ID,
      question: 'Evito los lugares ruidosos',
    });
    expect(loop.run).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ facts: [{ id: 'f1', text: 'Prefiere lugares tranquilos' }] }),
    );
    const [recorded] = record.mock.calls[0] as unknown as [
      { offeredIds: Set<string>; usedIds: string[]; customerId: string },
    ];
    expect([...recorded.offeredIds]).toEqual(['f1']);
    expect(recorded.usedIds).toEqual(['f1']);
    expect(recorded.customerId).toBe(CUSTOMER_ID);
    expect(order.at(-1)).toMatch(/^complete:/);
  });

  it('rn43 con la memoria apagada no recupera ni guarda datos libres', async () => {
    const recall = vi.fn(() => Promise.resolve(recalled));
    const record = vi.fn(() => Promise.resolve({ operations: 0 }));
    const off = {
      load: vi.fn(() => Promise.resolve({ enabled: false, preferences: [] })),
      record: vi.fn(() => Promise.resolve({ operations: 0 })),
    };
    const { service } = setup(loopResult, undefined, undefined, off, {
      recall,
      record,
    } as never);

    await service.ask(CUSTOMER_ID, { question: '¿Dónde como?' }, callbacks());

    expect(recall).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('rn43 si falla la recuperación responde sin datos libres y lo registra sin texto', async () => {
    const recall = vi.fn(() => Promise.reject(new Error('modelo no disponible')));
    const record = vi.fn(() => Promise.resolve({ operations: 0 }));
    const { service, loop, logger } = setup(loopResult, undefined, undefined, enabledMemory, {
      recall,
      record,
    });

    const result = await service.ask(CUSTOMER_ID, { question: '¿Dónde como?' }, callbacks());

    expect(result.presentation.event).toBe('reply');
    expect(loop.run).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ facts: [] }),
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant.memory_recall_failed' }),
      expect.any(String),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('modelo no disponible');
  });

  it('rn43 si la escritura de datos libres falla, la respuesta sale igual', async () => {
    const recall = vi.fn(() => Promise.resolve([]));
    const record = vi.fn(() => Promise.reject(new Error('caída de la base')));
    const { service, logger } = setup(withFacts(), undefined, undefined, enabledMemory, {
      recall,
      record,
    });

    const result = await service.ask(CUSTOMER_ID, { question: 'Evito el ruido' }, callbacks());

    expect(result.presentation.event).toBe('reply');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant.memory_write_failed', kind: 'fact' }),
      expect.any(String),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('caída de la base');
  });

  it('rn43 la respuesta dice qué datos libres tuvo en cuenta: solo los usados y con su propio texto', async () => {
    const recall = vi.fn(() =>
      Promise.resolve([
        { similarity: 0.9, fact: { id: 'f1', text: 'Prefiere lugares tranquilos' } },
        { similarity: 0.85, fact: { id: 'f2', text: 'Le gusta el café de especialidad' } },
      ]),
    );
    const record = vi.fn(() => Promise.resolve({ operations: 0 }));
    // El modelo usó f1 y nombró un id que no se le mostró: ese no aparece.
    const { service } = setup(
      { ...loopResult, factsUsed: ['f1', 'ajeno'], offeredFactIds: ['f1', 'f2'] },
      undefined,
      undefined,
      enabledMemory,
      { recall, record } as never,
    );

    const result = await service.ask(CUSTOMER_ID, { question: 'Un café tranquilo' }, callbacks());

    expect(result.presentation.event).toBe('reply');
    if (result.presentation.event === 'reply') {
      expect(result.presentation.data.appliedFacts).toEqual([
        { text: 'Prefiere lugares tranquilos' },
      ]);
    }
  });

  it('rn43 si no se usó ningún dato libre la respuesta no trae appliedFacts', async () => {
    const recall = vi.fn(() =>
      Promise.resolve([
        { similarity: 0.9, fact: { id: 'f1', text: 'Prefiere lugares tranquilos' } },
      ]),
    );
    const record = vi.fn(() => Promise.resolve({ operations: 0 }));
    const { service } = setup(loopResult, undefined, undefined, enabledMemory, {
      recall,
      record,
    } as never);

    const result = await service.ask(CUSTOMER_ID, { question: 'Un café' }, callbacks());

    if (result.presentation.event === 'reply') {
      expect(result.presentation.data).not.toHaveProperty('appliedFacts');
    }
  });

  it('rn43 sin candidatos ni datos usados no escribe', async () => {
    const recall = vi.fn(() => Promise.resolve(recalled));
    const record = vi.fn(() => Promise.resolve({ operations: 0 }));
    const { service } = setup(loopResult, undefined, undefined, enabledMemory, {
      recall,
      record,
    } as never);

    await service.ask(CUSTOMER_ID, { question: '¿Dónde como?' }, callbacks());

    expect(record).not.toHaveBeenCalled();
  });
});
