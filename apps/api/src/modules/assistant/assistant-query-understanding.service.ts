import type { AgentVocabulary, AssistantQuerySpec, Place, QuerySpecEntity } from '@cartio/shared';
import type { Logger } from 'pino';
import { DEFAULT_SEARCH_SYNONYMS } from './assistant-search-synonyms.catalog.ts';
import type { AssistantCatalogService } from './assistant-catalog.service.ts';
import type { AssistantEntityLinkingRepository } from './assistant-entity-linking.repository.ts';
import {
  applyPreferencesToSpec,
  type PreferenceApplication,
  type StoredMemory,
} from './assistant-memory.rules.ts';
import {
  DEFAULT_AGENT_VOCABULARY,
  buildQueryUnderstandingPrompt,
} from './assistant-query-understanding.prompt.ts';
import {
  normalizeQuerySpec,
  parseRawQuerySpec,
  mergeSynonyms,
  resolveEntityCandidates,
  type SearchSynonymEntry,
} from './assistant-query-understanding.rules.ts';

const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
const PROMPT_VOCABULARY_MAX_BYTES = 6_144;

type AssistantQueryUnderstandingDeps = {
  catalog: Pick<AssistantCatalogService, 'getVocabulary'>;
  repository: Pick<AssistantEntityLinkingRepository, 'listSynonyms' | 'findCandidates'>;
  logger: Pick<Logger, 'info' | 'warn'>;
  cacheTtlMs?: number;
  now?: () => number;
};

type CachedResources = {
  vocabulary: AgentVocabulary;
  synonyms: SearchSynonymEntry[];
  prompt: string;
  expiresAt: number;
};

export type QueryUnderstandingResult = {
  spec: AssistantQuerySpec;
  droppedFields: Record<string, number>;
};

export function createAssistantQueryUnderstandingService({
  catalog,
  repository,
  logger,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  now = () => Date.now(),
}: AssistantQueryUnderstandingDeps) {
  let cached: CachedResources | undefined;

  async function loadVocabulary(maxBytes?: number): Promise<AgentVocabulary> {
    const scope = maxBytes === undefined ? 'full' : 'prompt';
    try {
      const loaded =
        maxBytes === undefined
          ? await catalog.getVocabulary()
          : await catalog.getVocabulary({ maxBytes });
      if (scope === 'full' && loaded.truncated) {
        // El completo también tiene un tope general: si se corta, alguna categoría o lugar real se
        // descartaría al validar. Solo conteos, sin texto libre (RN-42).
        logger.warn(
          {
            event: 'assistant.vocabulary_truncated',
            menuCategories: loaded.vocabulary.menuCategories.length,
            places: loaded.vocabulary.places.length,
          },
          'El vocabulario completo del catálogo se recortó; puede descartar valores reales',
        );
      }
      return loaded.vocabulary;
    } catch (error) {
      logger.warn(
        {
          event: 'assistant.vocabulary_load_failed',
          scope,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
        'No se pudo cargar el vocabulario dinámico; se usa el vocabulario estático',
      );
      return DEFAULT_AGENT_VOCABULARY;
    }
  }

  async function loadResources(): Promise<CachedResources> {
    const currentMs = now();
    if (cached && currentMs < cached.expiresAt) return cached;

    // #360: el prompt lleva el vocabulario recortado a su tope, pero la validación, los lugares y las
    // zonas de la memoria usan el catálogo completo. Con el recortado, categorías reales ("Postres") y
    // todos los lugares quedaban afuera y el servidor los descartaba (RN-30).
    const [vocabulary, promptVocabulary] = await Promise.all([
      loadVocabulary(),
      loadVocabulary(PROMPT_VOCABULARY_MAX_BYTES),
    ]);

    let synonyms: SearchSynonymEntry[] = DEFAULT_SEARCH_SYNONYMS.map((entry) => ({ ...entry }));
    try {
      const dbSynonyms = await repository.listSynonyms();
      // #360: la tabla completa el catálogo base, no lo reemplaza; si repite un término, gana la tabla.
      if (dbSynonyms.length > 0) synonyms = mergeSynonyms(synonyms, dbSynonyms);
    } catch (error) {
      logger.warn(
        {
          event: 'assistant.synonyms_load_failed',
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
        'No se pudo cargar la tabla de sinónimos; se usa el catálogo base',
      );
    }

    const next: CachedResources = {
      vocabulary,
      synonyms,
      prompt: buildQueryUnderstandingPrompt(promptVocabulary),
      expiresAt: currentMs + cacheTtlMs,
    };
    cached = next;
    return next;
  }

  async function linkEntities(spec: AssistantQuerySpec): Promise<AssistantQuerySpec> {
    if (spec.entities.length === 0 || spec.target === 'out_of_scope') return spec;

    const linkedEntities: QuerySpecEntity[] = [];
    const nextHard = { ...spec.hard };
    const nextAmbiguity = [...spec.ambiguity];

    for (const entity of spec.entities) {
      let candidates;
      try {
        candidates = await repository.findCandidates(entity.kind, entity.text);
      } catch (error) {
        logger.warn(
          {
            event: 'assistant.entity_linking_failed',
            kind: entity.kind,
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
          'Falló la vinculación de entidad; se conserva el texto sin resolver',
        );
        linkedEntities.push(entity);
        continue;
      }

      const resolution = resolveEntityCandidates(entity, candidates);
      if (resolution.status === 'resolved') {
        linkedEntities.push(resolution.entity);
        if (entity.kind === 'place' && resolution.entity.resolvedId) {
          nextHard.placeId = resolution.entity.resolvedId;
          if (resolution.slug) nextHard.placeSlug = resolution.slug;
        } else if (entity.kind === 'category' && resolution.entity.resolvedName) {
          const categories = nextHard.categories ? [...nextHard.categories] : [];
          if (!categories.includes(resolution.entity.resolvedName) && categories.length < 10) {
            categories.push(resolution.entity.resolvedName);
          }
          nextHard.categories = categories;
        }
      } else {
        linkedEntities.push(entity);
        if (nextAmbiguity.length < 6) {
          nextAmbiguity.push(resolution.ambiguity);
        }
      }
    }

    return {
      ...spec,
      entities: linkedEntities,
      hard: nextHard,
      ambiguity: nextAmbiguity,
    };
  }

  return {
    async getPrompt(): Promise<string> {
      return (await loadResources()).prompt;
    },

    /** Lugares curados del catálogo, para ofrecerlos cuando piden "cerca" sin ubicación (#333). */
    async getPlaces(): Promise<readonly Place[]> {
      return (await loadResources()).vocabulary.places;
    },

    linkEntities,

    /** RN-43: mezcla las preferencias validando las zonas contra el catálogo vigente (RN-30). */
    async applyPreferences(
      spec: AssistantQuerySpec,
      memories: readonly Pick<StoredMemory, 'id' | 'key' | 'value' | 'status'>[],
      hasLocation: boolean,
    ): Promise<PreferenceApplication> {
      const { vocabulary } = await loadResources();
      const knownPlaceSlugs =
        vocabulary.places.length > 0
          ? new Set(vocabulary.places.map((place) => place.slug))
          : undefined;
      return applyPreferencesToSpec({ spec, memories, hasLocation, knownPlaceSlugs });
    },

    async understand(params: {
      rawContent: string | null;
      question: string;
    }): Promise<QueryUnderstandingResult | undefined> {
      const parsed = parseRawQuerySpec(params.rawContent);
      if (!parsed) return undefined;

      const resources = await loadResources();
      const normalized = normalizeQuerySpec({
        spec: parsed.spec,
        question: params.question,
        synonyms: resources.synonyms,
        vocabulary: resources.vocabulary,
      });

      const mergedDrops: Record<string, number> = { ...parsed.droppedFields };
      for (const [field, count] of Object.entries(normalized.droppedFields)) {
        mergedDrops[field] = (mergedDrops[field] ?? 0) + count;
      }

      if (Object.keys(mergedDrops).length > 0) {
        // RN-42: solo registra nombres de campos y cantidades descartadas, nunca texto libre.
        logger.info(
          {
            event: 'assistant.query_spec_dropped_values',
            droppedFields: mergedDrops,
          },
          'Se descartaron valores fuera de vocabulario en la especificación de búsqueda',
        );
      }

      const linked = await linkEntities(normalized.spec);
      return { spec: linked, droppedFields: mergedDrops };
    },
  };
}

export type AssistantQueryUnderstandingService = ReturnType<
  typeof createAssistantQueryUnderstandingService
>;
