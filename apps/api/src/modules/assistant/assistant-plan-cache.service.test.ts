import type { AssistantQuerySpec } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AssistantPlanCacheTransaction } from './assistant-plan-cache.repository.ts';
import { createAssistantPlanCacheService } from './assistant-plan-cache.service.ts';

const SAMPLE_VECTOR = Array.from({ length: 384 }, (_, index) => (index === 0 ? 1 : 0));
const SAMPLE_PLAN: AssistantQuerySpec = {
  target: 'dish',
  keywords: ['café'],
  entities: [],
  hard: { priceRanges: [1, 2] },
  exclude: {},
  soft: [],
  sort: [],
  ambiguity: [],
};

const BASE_CTX = {
  question: '¿Dónde hay café barato?',
  hasContextBlock: false,
  hasHistory: false,
  hasMemoriesApplied: false,
  hasPatch: false,
};

function setup() {
  const txOps = {
    findExact: vi.fn().mockResolvedValue(undefined),
    findNearest: vi.fn().mockResolvedValue([]),
    recordHit: vi.fn().mockResolvedValue(undefined),
    upsert: vi.fn().mockResolvedValue(undefined),
    deleteObsolete: vi.fn().mockResolvedValue(undefined),
    pruneToMaxEntries: vi.fn().mockResolvedValue(undefined),
  } satisfies AssistantPlanCacheTransaction;
  const transactionCalls = vi.fn();
  const repository = {
    findExact: vi.fn().mockResolvedValue(undefined),
    findNearest: vi.fn().mockResolvedValue([]),
    recordHit: vi.fn().mockResolvedValue(undefined),
    transaction<T>(operation: (tx: AssistantPlanCacheTransaction) => Promise<T>): Promise<T> {
      transactionCalls();
      return operation(txOps);
    },
  };
  const embedQuery = vi.fn().mockResolvedValue(SAMPLE_VECTOR);
  const logger = { warn: vi.fn() };
  const now = () => new Date('2026-12-22T03:00:00.000Z');
  const service = createAssistantPlanCacheService({
    repository,
    embedQuery,
    logger,
    promptVersion: 'plan-v1-test',
    similarityThreshold: 0.935,
    maxEntries: 50,
    ttlDays: 30,
    now,
  });

  return { service, repository, txOps, transactionCalls, embedQuery, logger };
}

describe('createAssistantPlanCacheService', () => {
  it('rn45 hace bypass cuando hay contexto, historial, memorias aplicadas, parche o datos personales', async () => {
    const { service, repository, embedQuery } = setup();

    await expect(service.lookup({ ...BASE_CTX, hasContextBlock: true })).resolves.toEqual({
      status: 'bypass',
    });
    await expect(service.lookup({ ...BASE_CTX, hasHistory: true })).resolves.toEqual({
      status: 'bypass',
    });
    await expect(service.lookup({ ...BASE_CTX, hasMemoriesApplied: true })).resolves.toEqual({
      status: 'bypass',
    });
    await expect(service.lookup({ ...BASE_CTX, hasPatch: true })).resolves.toEqual({
      status: 'bypass',
    });
    await expect(
      service.lookup({ ...BASE_CTX, question: 'Escribime a juan@gmail.com' }),
    ).resolves.toEqual({
      status: 'bypass',
    });

    expect(repository.findExact).not.toHaveBeenCalled();
    expect(embedQuery).not.toHaveBeenCalled();
  });

  it('rn45 en hit exacto no embebe ni consulta vecinos y registra el hit', async () => {
    const { service, repository, embedQuery } = setup();
    repository.findExact.mockResolvedValueOnce({
      id: 'cache-1',
      questionNormalized: 'donde hay cafe barato',
      spec: SAMPLE_PLAN,
      hits: 3,
    });

    const result = await service.lookup(BASE_CTX);

    expect(result).toEqual({
      status: 'hit',
      match: 'exact',
      plan: SAMPLE_PLAN,
      similarity: 1,
    });
    expect(embedQuery).not.toHaveBeenCalled();
    expect(repository.findNearest).not.toHaveBeenCalled();
    expect(repository.recordHit).toHaveBeenCalledWith(
      'cache-1',
      new Date('2026-12-22T03:00:00.000Z'),
    );
  });

  it('rn45 si findExact trae un spec con repregunta o inválido cae al paso semántico', async () => {
    const { service, repository, embedQuery } = setup();
    repository.findExact.mockResolvedValueOnce({
      id: 'corrupt-exact',
      questionNormalized: 'donde hay cafe barato',
      spec: {
        ...SAMPLE_PLAN,
        clarification: { dimension: 'sort', options: ['price_asc', 'score'] },
      },
      hits: 0,
    });
    repository.findNearest.mockResolvedValueOnce([
      {
        id: 'semantic-valid',
        questionNormalized: 'donde consigo cafe economico',
        spec: SAMPLE_PLAN,
        cosineDistance: 0.03,
      },
    ]);

    const result = await service.lookup(BASE_CTX);

    expect(embedQuery).toHaveBeenCalledWith('donde hay cafe barato');
    expect(result).toEqual({
      status: 'hit',
      match: 'semantic',
      plan: SAMPLE_PLAN,
      similarity: 0.97,
    });
  });

  it('rn45 en hit semántico consulta vecinos, descarta opuestos y devuelve el plan válido', async () => {
    const { service, repository, embedQuery } = setup();
    repository.findNearest.mockResolvedValueOnce([
      {
        id: 'opposite',
        questionNormalized: 'donde hay cafe caro',
        spec: SAMPLE_PLAN,
        cosineDistance: 0.01,
      },
      {
        id: 'semantic-1',
        questionNormalized: 'donde consigo cafe economico',
        spec: SAMPLE_PLAN,
        cosineDistance: 0.03,
      },
    ]);

    const result = await service.lookup(BASE_CTX);

    expect(embedQuery).toHaveBeenCalledWith('donde hay cafe barato');
    expect(result).toEqual({
      status: 'hit',
      match: 'semantic',
      plan: SAMPLE_PLAN,
      similarity: 0.97,
    });
    expect(repository.recordHit).toHaveBeenCalledWith(
      'semantic-1',
      new Date('2026-12-22T03:00:00.000Z'),
    );
  });

  it('rn45 si findNearest solo trae candidatos rechazados devuelve miss con embedding sin registrar hit', async () => {
    const { service, repository } = setup();
    repository.findNearest.mockResolvedValueOnce([
      {
        id: 'opposite',
        questionNormalized: 'donde hay cafe caro',
        spec: SAMPLE_PLAN,
        cosineDistance: 0.01,
      },
    ]);

    const result = await service.lookup(BASE_CTX);

    expect(result).toEqual({ status: 'miss', embedding: SAMPLE_VECTOR });
    expect(repository.recordHit).not.toHaveBeenCalled();
  });

  it('rn45 en miss reutiliza el embedding y coordina upsert, purga y tope en transacción', async () => {
    const { service, transactionCalls, txOps, embedQuery } = setup();

    const lookup = await service.lookup(BASE_CTX);
    expect(lookup).toEqual({ status: 'miss', embedding: SAMPLE_VECTOR });

    if (lookup.status === 'miss') {
      await service.store(BASE_CTX, SAMPLE_PLAN, lookup.embedding);
    }

    expect(embedQuery).toHaveBeenCalledTimes(1);
    expect(transactionCalls).toHaveBeenCalledTimes(1);
    expect(txOps.upsert).toHaveBeenCalledWith({
      questionNormalized: 'donde hay cafe barato',
      embedding: SAMPLE_VECTOR,
      spec: SAMPLE_PLAN,
      promptVersion: 'plan-v1-test',
      now: new Date('2026-12-22T03:00:00.000Z'),
    });
    expect(txOps.deleteObsolete).toHaveBeenCalledWith({
      promptVersion: 'plan-v1-test',
      cutoff: new Date('2026-11-22T03:00:00.000Z'),
    });
    expect(txOps.pruneToMaxEntries).toHaveBeenCalledWith(50);
  });

  it('rn45 store sin embedding precalculado calcula embedQuery y no guarda repregunta, out_of_scope ni bypass', async () => {
    const { service, transactionCalls, txOps, embedQuery } = setup();

    await service.store(BASE_CTX, SAMPLE_PLAN);
    expect(embedQuery).toHaveBeenCalledWith('donde hay cafe barato');
    expect(txOps.upsert).toHaveBeenCalledTimes(1);

    await service.store(BASE_CTX, {
      ...SAMPLE_PLAN,
      clarification: { dimension: 'sort', options: ['price_asc', 'score'] },
    });
    await service.store(BASE_CTX, {
      ...SAMPLE_PLAN,
      ambiguity: [{ type: 'vague_request', options: [] }],
    });
    await service.store(BASE_CTX, {
      ...SAMPLE_PLAN,
      target: 'out_of_scope',
    });
    await service.store(BASE_CTX, {
      ...SAMPLE_PLAN,
      semantic: 'juan@gmail.com',
    });
    await service.store({ ...BASE_CTX, hasContextBlock: true }, SAMPLE_PLAN);
    await service.store({ ...BASE_CTX, hasHistory: true }, SAMPLE_PLAN);
    await service.store({ ...BASE_CTX, hasMemoriesApplied: true }, SAMPLE_PLAN);
    await service.store({ ...BASE_CTX, hasPatch: true }, SAMPLE_PLAN);
    await service.store({ ...BASE_CTX, question: '11-5555-1234' }, SAMPLE_PLAN);

    expect(transactionCalls).toHaveBeenCalledTimes(1);
  });

  it('rn42 ante fallos de DB, recordHit, embedQuery o store degrada limpio y loguea sin texto de la pregunta', async () => {
    const { service, repository, embedQuery, logger } = setup();

    repository.findExact.mockRejectedValueOnce(new Error('falló conexión a db'));
    await expect(service.lookup(BASE_CTX)).resolves.toEqual({ status: 'error' });

    embedQuery.mockRejectedValueOnce(new Error('falló embedder'));
    await expect(service.lookup(BASE_CTX)).resolves.toEqual({ status: 'error' });

    repository.findNearest.mockRejectedValueOnce(new Error('falló nearest'));
    await expect(service.lookup(BASE_CTX)).resolves.toEqual({ status: 'error' });

    // Si falla recordHit, devuelve el hit igual y loguea warn.
    repository.findExact.mockResolvedValueOnce({
      id: 'cache-1',
      questionNormalized: 'donde hay cafe barato',
      spec: SAMPLE_PLAN,
      hits: 1,
    });
    repository.recordHit.mockRejectedValueOnce(new Error('falló update hits'));
    await expect(service.lookup(BASE_CTX)).resolves.toMatchObject({
      status: 'hit',
      match: 'exact',
    });

    vi.spyOn(repository, 'transaction').mockRejectedValueOnce(new Error('falló escritura'));
    await expect(service.store(BASE_CTX, SAMPLE_PLAN, SAMPLE_VECTOR)).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledWith(
      {
        event: 'assistant.plan_cache_failed',
        phase: 'lookup',
        errorName: 'Error',
      },
      'Falló la lectura del caché de planes',
    );
    expect(logger.warn).toHaveBeenCalledWith(
      {
        event: 'assistant.plan_cache_failed',
        phase: 'record_hit',
        errorName: 'Error',
      },
      'No se pudo registrar el acierto del caché de planes',
    );
    expect(logger.warn).toHaveBeenCalledWith(
      {
        event: 'assistant.plan_cache_failed',
        phase: 'store',
        errorName: 'Error',
      },
      'No se pudo guardar el plan en el caché',
    );

    const serializedLogs = JSON.stringify(logger.warn.mock.calls).toLowerCase();
    expect(serializedLogs).not.toContain('café');
    expect(serializedLogs).not.toContain('cafe');
    expect(serializedLogs).not.toContain('barato');
  });
});
