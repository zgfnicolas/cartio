import { STATIC_AGENT_VOCABULARY, type AgentVocabulary } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import { createAssistantQueryUnderstandingService } from './assistant-query-understanding.service.ts';

const PLACE_ID = '11111111-1111-4111-8111-111111111111';
const MERCHANT_ID = '22222222-2222-4222-8222-222222222222';
const MERCHANT_ID_2 = '33333333-3333-4333-8333-333333333333';

const VOCABULARY: AgentVocabulary = {
  ...STATIC_AGENT_VOCABULARY,
  menuCategories: [{ key: 'minutas', label: 'Minutas', aliases: ['milanesas'] }],
  places: [
    {
      id: PLACE_ID,
      slug: 'costanera-norte',
      name: 'Costanera Norte',
      aliases: ['costanera'],
      center: { longitude: -58.8495, latitude: -27.4663 },
      radiusMeters: 900,
    },
  ],
};

describe('createAssistantQueryUnderstandingService', () => {
  it('rn42 cachea vocabulario y sinónimos con TTL, vincula lugar/categoría y loguea valores descartados sin texto libre', async () => {
    let nowMs = 1_000;
    const getVocabulary = vi.fn().mockResolvedValue({
      vocabulary: VOCABULARY,
      truncated: false,
      bytes: 500,
    });
    const listSynonyms = vi.fn().mockResolvedValue([
      { term: 'milanga', targetKind: 'canonical_term', targetValue: 'milanesa' },
      { term: 'sin tacc', targetKind: 'menu_item_tag', targetValue: 'gluten_free' },
    ]);
    const findCandidates = vi
      .fn()
      .mockResolvedValueOnce([
        { id: PLACE_ID, name: 'Costanera Norte', slug: 'costanera-norte', score: 0.91 },
      ])
      .mockResolvedValueOnce([
        { id: '44444444-4444-4444-8444-444444444444', name: 'Minutas', score: 0.88 },
      ]);
    const logger = { info: vi.fn(), warn: vi.fn() };

    const service = createAssistantQueryUnderstandingService({
      catalog: { getVocabulary },
      repository: { listSynonyms, findCandidates },
      logger,
      cacheTtlMs: 10_000,
      now: () => nowMs,
    });

    const prompt = await service.getPrompt();
    expect(prompt).toContain('costanera-norte');

    const result = await service.understand({
      question: 'milanga sin tacc en la costanera secreto_privado',
      rawContent: JSON.stringify({
        target: 'dish',
        keywords: ['milanga'],
        entities: [
          { kind: 'place', text: 'costanera' },
          { kind: 'category', text: 'minutas' },
        ],
        hard: {
          categories: ['Minutas', 'CategoriaInventada'],
          services: ['wifi', 'piscina_inventada'],
        },
      }),
    });

    expect(result?.spec.keywords).toContain('milanesa');
    expect(result?.spec.hard.dietaryTags).toEqual(['gluten_free']);
    expect(result?.spec.hard.categories).toEqual(['Minutas']);
    expect(result?.spec.hard.placeId).toBe(PLACE_ID);
    expect(result?.spec.hard.placeSlug).toBe('costanera-norte');
    expect(result?.spec.entities[0]).toMatchObject({
      resolvedId: PLACE_ID,
      resolvedName: 'Costanera Norte',
    });
    expect(result?.spec.entities[1]).toMatchObject({
      resolvedName: 'Minutas',
    });
    expect(result?.droppedFields).toEqual({
      'hard.services': 1,
      'hard.categories': 1,
    });

    // Segunda llamada dentro del TTL reutiliza la caché sin volver a consultar catálogo ni sinónimos.
    // #360: un vocabulario completo para validar y otro recortado para el prompt, por carga.
    expect(getVocabulary).toHaveBeenCalledTimes(2);
    expect(listSynonyms).toHaveBeenCalledTimes(1);

    // RN-42: el log estructurado informa solo campos y conteos, nunca texto de la pregunta.
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'assistant.query_spec_dropped_values',
        droppedFields: { 'hard.services': 1, 'hard.categories': 1 },
      },
      expect.any(String),
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('secreto_privado');

    // Al vencer el TTL refresca recursos.
    nowMs = 15_000;
    await service.getPrompt();
    expect(getVocabulary).toHaveBeenCalledTimes(4);
    expect(listSynonyms).toHaveBeenCalledTimes(2);
  });

  it('rn30 y rn42 usa catálogo por defecto cuando search_synonyms está vacío y nunca loguea texto libre', async () => {
    const logger = { info: vi.fn(), warn: vi.fn() };
    const service = createAssistantQueryUnderstandingService({
      catalog: {
        getVocabulary: vi
          .fn()
          .mockResolvedValue({ vocabulary: VOCABULARY, truncated: false, bytes: 100 }),
      },
      repository: {
        listSynonyms: vi.fn().mockResolvedValue([]),
        findCandidates: vi.fn().mockRejectedValue(new Error('timeout dato_sensible_no_debe_salir')),
      },
      logger,
    });

    const result = await service.understand({
      question: 'una birra secreto_usuario_privado',
      rawContent: JSON.stringify({
        target: 'dish',
        keywords: ['birra'],
        entities: [{ kind: 'dish', text: 'birra secreto_usuario_privado' }],
        hard: { services: ['inexistente'] },
      }),
    });

    expect(result?.spec.keywords).toEqual(expect.arrayContaining(['birra', 'cerveza']));
    const logsSerialized = JSON.stringify([...logger.info.mock.calls, ...logger.warn.mock.calls]);
    expect(logsSerialized).not.toContain('secreto_usuario_privado');
    expect(logsSerialized).not.toContain('dato_sensible_no_debe_salir');
  });

  it('rn30 y rn42 pasa entidades ambiguas a spec.ambiguity y degrada si fallan vocabulario, sinónimos o vinculación', async () => {
    const logger = { info: vi.fn(), warn: vi.fn() };
    const service = createAssistantQueryUnderstandingService({
      catalog: { getVocabulary: vi.fn().mockRejectedValue(new Error('db caída')) },
      repository: {
        listSynonyms: vi.fn().mockRejectedValue(new Error('tabla sinónimos caída')),
        findCandidates: vi
          .fn()
          .mockResolvedValueOnce([
            { id: MERCHANT_ID, name: 'Tostado Café', score: 0.78 },
            { id: MERCHANT_ID_2, name: 'Tostado Bar', score: 0.72 },
          ])
          .mockRejectedValueOnce(new Error('pg_trgm timeout')),
      },
      logger,
    });

    const result = await service.understand({
      question: 'algo de Tostado y milanga',
      rawContent: JSON.stringify({
        target: 'merchant_info',
        entities: [
          { kind: 'merchant', text: 'Tostado' },
          { kind: 'dish', text: 'milanga' },
        ],
      }),
    });

    expect(result?.spec.entities[0]?.resolvedId).toBeUndefined();
    expect(result?.spec.ambiguity).toEqual([
      {
        type: 'entity_multiple',
        field: 'entities',
        rawValue: 'Tostado',
        options: [
          { label: 'Tostado Café', value: MERCHANT_ID, entityId: MERCHANT_ID },
          { label: 'Tostado Bar', value: MERCHANT_ID_2, entityId: MERCHANT_ID_2 },
        ],
      },
    ]);
    // El vocabulario falla en sus dos cargas (validación y prompt), más sinónimos y vinculación.
    expect(logger.warn).toHaveBeenCalledTimes(4);
  });
});

describe('sinónimos del catálogo base con la tabla (#360)', () => {
  it('rn30 la tabla de la base completa el catálogo base: un sinónimo nuevo del catálogo rige sin re-seed', async () => {
    const service = createAssistantQueryUnderstandingService({
      catalog: {
        getVocabulary: vi
          .fn()
          .mockResolvedValue({ vocabulary: VOCABULARY, truncated: false, bytes: 100 }),
      },
      repository: {
        listSynonyms: vi
          .fn()
          .mockResolvedValue([
            { term: 'milanga', targetKind: 'canonical_term', targetValue: 'milanesa' },
          ]),
        findCandidates: vi.fn().mockResolvedValue([]),
      },
      logger: { info: vi.fn(), warn: vi.fn() },
    });

    const result = await service.understand({
      question: 'un restaurante con milanga',
      rawContent: JSON.stringify({ target: 'merchant', keywords: ['milanga'] }),
    });

    expect(result?.spec.hard.types).toEqual(['restaurant']);
    expect(result?.spec.keywords).toEqual(expect.arrayContaining(['milanga', 'milanesa']));
  });
});

describe('vocabulario completo para validar y recortado para el prompt (#360)', () => {
  it('rn30 una categoría o un lugar que no entran en el prompt se validan igual contra el catálogo completo', async () => {
    const full: AgentVocabulary = {
      ...VOCABULARY,
      menuCategories: [
        ...VOCABULARY.menuCategories,
        { key: 'postres', label: 'Postres', aliases: ['postres'] },
      ],
    };
    const trimmed: AgentVocabulary = { ...VOCABULARY, menuCategories: [], places: [] };
    const getVocabulary = vi.fn((options?: { maxBytes?: number }) =>
      Promise.resolve({
        vocabulary: options?.maxBytes === undefined ? full : trimmed,
        truncated: options?.maxBytes !== undefined,
        bytes: 100,
      }),
    );
    const service = createAssistantQueryUnderstandingService({
      catalog: { getVocabulary },
      repository: {
        listSynonyms: vi.fn().mockResolvedValue([]),
        findCandidates: vi.fn().mockResolvedValue([]),
      },
      logger: { info: vi.fn(), warn: vi.fn() },
    });

    const result = await service.understand({
      question: 'algo de postres',
      rawContent: JSON.stringify({ target: 'dish', semantic: 'algo de postres' }),
    });

    expect(result?.spec.hard.categories).toEqual(['Postres']);
    expect(await service.getPrompt()).not.toContain('Postres');
    expect((await service.getPlaces()).map((place) => place.slug)).toEqual(['costanera-norte']);
    expect(getVocabulary).toHaveBeenCalledWith();
    expect(getVocabulary).toHaveBeenCalledWith({ maxBytes: 6_144 });
  });
});

describe('avisos del vocabulario (#360)', () => {
  const build = (getVocabulary: (options?: { maxBytes?: number }) => Promise<unknown>) => {
    const logger = { info: vi.fn(), warn: vi.fn() };
    const service = createAssistantQueryUnderstandingService({
      catalog: { getVocabulary } as never,
      repository: {
        listSynonyms: vi.fn().mockResolvedValue([]),
        findCandidates: vi.fn().mockResolvedValue([]),
      },
      logger,
    });
    return { service, logger };
  };

  it('rn30 si solo falla la carga completa, valida con el vocabulario estático y no inventa categorías', async () => {
    const { service, logger } = build((options) =>
      options?.maxBytes === undefined
        ? Promise.reject(new Error('db caída'))
        : Promise.resolve({ vocabulary: VOCABULARY, truncated: false, bytes: 100 }),
    );

    const result = await service.understand({
      question: 'unas milanesas',
      rawContent: JSON.stringify({ target: 'dish', hard: { categories: ['Minutas'] } }),
    });

    expect(result?.spec.hard.categories).toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'assistant.vocabulary_load_failed', scope: 'full' }),
      expect.any(String),
    );
  });

  it('rn42 avisa con conteos, sin texto libre, si el vocabulario completo viene truncado', async () => {
    const { service, logger } = build(() =>
      Promise.resolve({ vocabulary: VOCABULARY, truncated: true, bytes: 100 }),
    );

    await service.getPrompt();

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      { event: 'assistant.vocabulary_truncated', menuCategories: 1, places: 1 },
      expect.any(String),
    );
  });
});
