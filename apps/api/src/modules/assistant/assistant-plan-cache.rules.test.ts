import { REDACTION_VERSION, type AssistantQuerySpec } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import {
  PLAN_CACHE_MAX_QUESTION_LENGTH,
  PLAN_CACHE_PROMPT_VERSION,
  PLAN_CACHE_SIMILARITY_THRESHOLD,
  hasCompatibleCacheModifiers,
  isPlanCacheReadEligible,
  isPlanCacheWriteEligible,
  normalizePlanCacheQuestion,
  parseCachedPlan,
  planCacheCutoff,
  selectSemanticCacheHit,
} from './assistant-plan-cache.rules.ts';

const BASE_PLAN: AssistantQuerySpec = {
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
  question: '¿Dónde tomo un café barato?',
  hasContextBlock: false,
  hasHistory: false,
  hasMemoriesApplied: false,
  hasPatch: false,
};

describe('assistant-plan-cache.rules', () => {
  it('rn45 normaliza preguntas quitando tildes, mayúsculas y puntuación sin perder números, decimales ni tokens', () => {
    expect(
      normalizePlanCacheQuestion('  ¿Dónde hay CAFÉ barato por menos de $10.000 o $10,000?! '),
    ).toBe('donde hay cafe barato por menos de $10000 o $10000');

    expect(normalizePlanCacheQuestion('Puntaje mayor a 4.5 en [teléfono] y [dirección]')).toBe(
      'puntaje mayor a 4 5 en [telefono] y [direccion]',
    );
  });

  it('rn42 y rn45 derivan un prompt_version estable que incluye REDACTION_VERSION y cabe en la columna', () => {
    expect(PLAN_CACHE_PROMPT_VERSION).toMatch(
      new RegExp(`^spec-v1-r${REDACTION_VERSION}-[0-9a-f]{16}$`),
    );
    expect(PLAN_CACHE_PROMPT_VERSION.length).toBeLessThanOrEqual(64);
  });

  it('rn45 rechaza lectura y escritura con historial, contexto, memorias aplicadas, parche, longitud excedida o repregunta', () => {
    expect(isPlanCacheReadEligible(BASE_CTX)).toBe(true);
    expect(isPlanCacheReadEligible({ ...BASE_CTX, hasContextBlock: true })).toBe(false);
    expect(isPlanCacheReadEligible({ ...BASE_CTX, hasHistory: true })).toBe(false);
    expect(isPlanCacheReadEligible({ ...BASE_CTX, hasMemoriesApplied: true })).toBe(false);
    expect(isPlanCacheReadEligible({ ...BASE_CTX, hasPatch: true })).toBe(false);
    expect(isPlanCacheReadEligible({ ...BASE_CTX, question: '   ?! ' })).toBe(false);

    const atLimit = 'a'.repeat(PLAN_CACHE_MAX_QUESTION_LENGTH);
    const overLimit = 'a'.repeat(PLAN_CACHE_MAX_QUESTION_LENGTH + 1);
    expect(isPlanCacheReadEligible({ ...BASE_CTX, question: atLimit })).toBe(true);
    expect(isPlanCacheReadEligible({ ...BASE_CTX, question: overLimit })).toBe(false);

    expect(isPlanCacheWriteEligible(BASE_CTX, BASE_PLAN)).toBe(true);
    expect(isPlanCacheWriteEligible({ ...BASE_CTX, hasContextBlock: true }, BASE_PLAN)).toBe(false);
    expect(isPlanCacheWriteEligible({ ...BASE_CTX, hasHistory: true }, BASE_PLAN)).toBe(false);
    expect(isPlanCacheWriteEligible({ ...BASE_CTX, hasMemoriesApplied: true }, BASE_PLAN)).toBe(
      false,
    );
    expect(isPlanCacheWriteEligible({ ...BASE_CTX, hasPatch: true }, BASE_PLAN)).toBe(false);
    expect(
      isPlanCacheWriteEligible(BASE_CTX, {
        ...BASE_PLAN,
        clarification: { dimension: 'sort', options: ['price_asc', 'score'] },
      }),
    ).toBe(false);
  });

  it('rn42 y rn45 parseCachedPlan rechaza repregunta, out_of_scope y datos personales en la pregunta o el spec', () => {
    expect(
      isPlanCacheReadEligible({
        ...BASE_CTX,
        question: 'Busco café, escribime a juan@gmail.com',
      }),
    ).toBe(false);
    expect(
      isPlanCacheReadEligible({
        ...BASE_CTX,
        question: 'Mi teléfono es 11-5555-1234',
      }),
    ).toBe(false);

    expect(parseCachedPlan(BASE_PLAN)).toEqual(BASE_PLAN);
    expect(
      parseCachedPlan({
        ...BASE_PLAN,
        clarification: { dimension: 'sort', options: ['price_asc', 'score'] },
      }),
    ).toBeUndefined();
    expect(parseCachedPlan({ ...BASE_PLAN, target: 'out_of_scope' })).toBeUndefined();
    expect(
      parseCachedPlan({
        ...BASE_PLAN,
        ambiguity: [{ type: 'vague_request', options: [] }],
      }),
    ).toBeUndefined();
    expect(
      parseCachedPlan({ ...BASE_PLAN, semantic: 'escribime a juan@gmail.com' }),
    ).toBeUndefined();
    expect(parseCachedPlan({ ...BASE_PLAN, keywords: ['11-5555-1234'] })).toBeUndefined();
    expect(
      parseCachedPlan({ ...BASE_PLAN, entities: [{ kind: 'merchant', text: '11-5555-1234' }] }),
    ).toBeUndefined();
    expect(
      parseCachedPlan({
        ...BASE_PLAN,
        entities: [{ kind: 'merchant', text: 'Bar', resolvedName: 'juan@gmail.com' }],
      }),
    ).toBeUndefined();
    expect(
      parseCachedPlan({ ...BASE_PLAN, hard: { categories: ['juan@gmail.com'] } }),
    ).toBeUndefined();
    expect(
      parseCachedPlan({ ...BASE_PLAN, exclude: { categories: ['11-5555-1234'] } }),
    ).toBeUndefined();
    expect(
      parseCachedPlan({ ...BASE_PLAN, exclude: { terms: ['juan@gmail.com'] } }),
    ).toBeUndefined();
    expect(
      parseCachedPlan({ ...BASE_PLAN, exclude: { merchantNames: ['11-5555-1234'] } }),
    ).toBeUndefined();
  });

  it('rn45 bloquea pares opuestos o con modificadores incompatibles y acepta paráfrasis equivalentes', () => {
    const oppositePairs: ReadonlyArray<[string, string]> = [
      ['café barato', 'café caro'],
      ['comida con TACC', 'comida sin TACC'],
      ['comida con gluten', 'comida sin gluten'],
      ['helado con lactosa', 'helado sin lactosa'],
      ['plato picante', 'plato sin picante'],
      ['helado vegano', 'helado no vegano'],
      ['menos de $10.000', 'más de $10.000'],
      ['menos de $10.000', 'menos de $20.000'],
      ['menos de 10 lucas', 'menos de 10 gamba'],
      ['abierto ahora', 'cerrado ahora'],
      ['abierto ahora', 'abierto mañana'],
      ['café por la mañana', 'café mañana'],
      ['café abierto al mediodía', 'café abierto a la noche'],
      ['abierto hoy', 'abierto el domingo'],
      ['horario 10:20', 'horario 20:10'],
      ['café cerca', 'café'],
      ['el más barato', 'el más caro'],
      ['pizzería con delivery', 'pizzería para llevar'],
      ['pizzería con débito', 'pizzería con crédito'],
      ['café con mesas afuera', 'café'],
      ['café común', 'café descafeinado'],
      ['café salvo los lunes', 'café los lunes'],
    ];

    for (const [incoming, cached] of oppositePairs) {
      expect(
        hasCompatibleCacheModifiers(
          normalizePlanCacheQuestion(incoming),
          normalizePlanCacheQuestion(cached),
        ),
      ).toBe(false);
    }

    const equivalentPairs: ReadonlyArray<[string, string]> = [
      ['¿Dónde tomo un café barato?', 'busco un cafecito económico'],
      ['algo sin TACC', 'comida apta para celíaco'],
      ['lugares abiertos ahora', 'qué hay abierto ahora'],
      ['milanesa cerca mío', 'donde comer milanesa cerca'],
      ['hamburguesa menos de $10.000', 'hamburguesas hasta $10000'],
      ['café a la mañana', 'café por la mañana'],
    ];

    for (const [incoming, cached] of equivalentPairs) {
      expect(
        hasCompatibleCacheModifiers(
          normalizePlanCacheQuestion(incoming),
          normalizePlanCacheQuestion(cached),
        ),
      ).toBe(true);
    }
  });

  it('rn45 selecciona el candidato válido de mayor similitud y descarta opuestos, no finitos, bajo umbral o inválidos', () => {
    const incoming = normalizePlanCacheQuestion('busco un cafecito económico');
    const selected = selectSemanticCacheHit(
      incoming,
      [
        {
          id: 'opposite',
          questionNormalized: normalizePlanCacheQuestion('café caro'),
          spec: BASE_PLAN,
          cosineDistance: 0.01,
        },
        {
          id: 'non-finite-nan',
          questionNormalized: normalizePlanCacheQuestion('café barato'),
          spec: BASE_PLAN,
          cosineDistance: Number.NaN,
        },
        {
          id: 'non-finite-inf',
          questionNormalized: normalizePlanCacheQuestion('café barato'),
          spec: BASE_PLAN,
          cosineDistance: Number.POSITIVE_INFINITY,
        },
        {
          id: 'invalid-spec',
          questionNormalized: normalizePlanCacheQuestion('café barato'),
          spec: { intent: 'invented' },
          cosineDistance: 0.01,
        },
        {
          id: 'with-clarification',
          questionNormalized: normalizePlanCacheQuestion('café barato'),
          spec: {
            ...BASE_PLAN,
            clarification: { dimension: 'sort', options: ['price_asc', 'score'] },
          },
          cosineDistance: 0.01,
        },
        {
          id: 'below-threshold',
          questionNormalized: normalizePlanCacheQuestion('café barato'),
          spec: BASE_PLAN,
          cosineDistance: 1 - PLAN_CACHE_SIMILARITY_THRESHOLD + 0.001,
        },
        // Primer candidato válido (en el borde exacto del umbral).
        {
          id: 'valid-at-threshold',
          questionNormalized: normalizePlanCacheQuestion('café barato'),
          spec: BASE_PLAN,
          cosineDistance: 1 - PLAN_CACHE_SIMILARITY_THRESHOLD,
        },
        // Segundo candidato válido con mayor similitud: debe ganar aunque venga después.
        {
          id: 'valid-best',
          questionNormalized: normalizePlanCacheQuestion('un café barato'),
          spec: { ...BASE_PLAN, sort: [{ by: 'score', direction: 'desc' }] },
          cosineDistance: 0.02,
        },
      ],
      PLAN_CACHE_SIMILARITY_THRESHOLD,
    );

    expect(selected).toEqual({
      id: 'valid-best',
      questionNormalized: 'un cafe barato',
      plan: { ...BASE_PLAN, sort: [{ by: 'score', direction: 'desc' }] },
      similarity: 0.98,
    });

    // El borde exacto similarity === threshold es aceptado cuando es el único válido.
    const atThreshold = selectSemanticCacheHit(
      incoming,
      [
        {
          id: 'exact-edge',
          questionNormalized: normalizePlanCacheQuestion('café barato'),
          spec: BASE_PLAN,
          cosineDistance: 1 - PLAN_CACHE_SIMILARITY_THRESHOLD,
        },
      ],
      PLAN_CACHE_SIMILARITY_THRESHOLD,
    );
    expect(atThreshold?.id).toBe('exact-edge');
  });

  it('rn45 calcula el corte de vencimiento según TTL en días', () => {
    const now = new Date('2026-12-31T00:00:00.000Z');
    expect(planCacheCutoff(now, 30).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
});
