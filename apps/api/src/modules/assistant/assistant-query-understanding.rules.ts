import {
  QUERY_SPEC_AMBIGUITY_TYPES,
  QUERY_SPEC_ENTITY_KINDS,
  QUERY_SPEC_REVIEW_ASPECTS,
  QUERY_SPEC_SOFT_PREFERENCES,
  QUERY_SPEC_SORT_KEYS,
  QUERY_SPEC_TARGETS,
  assistantQuerySpecSchema,
  querySpecClarificationSchema,
  mealTimeSchema,
  menuItemTagSchema,
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantTypeSchema,
  occasionSchema,
  serviceModeSchema,
  waitTimeSchema,
  type AgentVocabulary,
  type AssistantClarificationAnswer,
  type AssistantClarificationDimension,
  type AssistantQuerySpec,
  type AssistantRefinement,
  type Place,
  type QuerySpecAmbiguity,
  type QuerySpecAmbiguityOption,
  type QuerySpecEntity,
  type QuerySpecMoment,
} from '@cartio/shared';
import type { SearchSynonymTargetKind } from './assistant-search-synonyms.catalog.ts';
import { byteLength } from './assistant-loop.rules.ts';

export const MAX_QUERY_SPEC_BYTES = 4_096;
export const CATALOG_MIN_REASONABLE_PRICE_CENTS = 50_000; // $500 ARS
export const CATALOG_MAX_REASONABLE_PRICE_CENTS = 50_000_000; // $500.000 ARS
export const ENTITY_STRONG_THRESHOLD = 0.65;
export const ENTITY_WEAK_THRESHOLD = 0.35;
export const ENTITY_AMBIGUITY_MARGIN = 0.12;

const QUERY_RESULT_LIMIT = 5;

export type SearchSynonymEntry = {
  term: string;
  targetKind: SearchSynonymTargetKind;
  targetValue: string;
};

export type EntityCandidate = {
  id: string;
  name: string;
  slug?: string | undefined;
  score: number;
};

export type RawQuerySpecParseResult = {
  spec: AssistantQuerySpec;
  droppedFields: Record<string, number>;
};

export type PlannedToolCall = {
  name: string;
  arguments: Record<string, unknown>;
};

export type QuerySpecPatch = {
  clarificationAnswer?: AssistantClarificationAnswer | undefined;
  refine?: AssistantRefinement | undefined;
};

/** Repregunta lista para validar y mandar (#278, #333): las opciones con nombre salen de la base. */
export type PlannedQuerySpecClarification = {
  dimension: AssistantClarificationDimension;
  options: Array<string | number | { value: string; label: string }>;
  /** Solo en `price_amount`: qué monto es el dudoso. */
  field?: 'maxPriceCents' | 'minPriceCents' | 'maxSpendPerPersonCents';
  /** Pregunta libre del modelo, todavía sin validar (#333). */
  question?: string;
};

const VALID_TARGETS = new Set<string>(QUERY_SPEC_TARGETS);
const VALID_ENTITY_KINDS = new Set<string>(QUERY_SPEC_ENTITY_KINDS);
const VALID_MERCHANT_TYPES = new Set<string>(merchantTypeSchema.options);
const VALID_DIETARY_TAGS = new Set<string>(menuItemTagSchema.options);
const VALID_SERVICES = new Set<string>(merchantServiceSchema.options);
const VALID_PAYMENTS = new Set<string>(merchantPaymentMethodSchema.options);
const VALID_OCCASIONS = new Set<string>(occasionSchema.options);
const VALID_MEAL_TIMES = new Set<string>(mealTimeSchema.options);
const VALID_SERVICE_MODES = new Set<string>(serviceModeSchema.options);
const VALID_WAIT_TIMES = new Set<string>(waitTimeSchema.options);
const VALID_ASPECTS = new Set<string>(QUERY_SPEC_REVIEW_ASPECTS);
const VALID_SOFT_PREFERENCES = new Set<string>(QUERY_SPEC_SOFT_PREFERENCES);
const VALID_SORT_KEYS = new Set<string>(QUERY_SPEC_SORT_KEYS);
const VALID_AMBIGUITY_TYPES = new Set<string>(QUERY_SPEC_AMBIGUITY_TYPES);

/** Normaliza texto en minúsculas sin tildes ni espacios repetidos. */
export function normalizeUnderstandingTerm(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function dropNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.filter((entry) => entry !== null).map(dropNulls);
  if (isPlainRecord(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== null)
        .map(([key, entry]) => [key, dropNulls(entry)]),
    );
  }
  return value;
}

function recordDrop(droppedFields: Record<string, number>, field: string, count = 1): void {
  if (count <= 0) return;
  droppedFields[field] = (droppedFields[field] ?? 0) + count;
}

function sanitizeStringArray(
  raw: unknown,
  allowed: ReadonlySet<string>,
  field: string,
  droppedFields: Record<string, number>,
): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const kept: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && allowed.has(item)) {
      if (!kept.includes(item)) kept.push(item);
    } else {
      recordDrop(droppedFields, field);
    }
  }
  return kept.length > 0 ? kept : undefined;
}

function sanitizeSingleEnum(
  raw: unknown,
  allowed: ReadonlySet<string>,
  field: string,
  droppedFields: Record<string, number>,
): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw === 'string' && allowed.has(raw)) return raw;
  recordDrop(droppedFields, field);
  return undefined;
}

function sanitizeHardSection(
  rawHard: unknown,
  droppedFields: Record<string, number>,
): Record<string, unknown> | undefined {
  if (!isPlainRecord(rawHard)) return undefined;
  const next: Record<string, unknown> = { ...rawHard };

  const arrayChecks: ReadonlyArray<[string, ReadonlySet<string>]> = [
    ['types', VALID_MERCHANT_TYPES],
    ['dietaryTags', VALID_DIETARY_TAGS],
    ['services', VALID_SERVICES],
    ['paymentMethods', VALID_PAYMENTS],
  ];
  for (const [key, allowed] of arrayChecks) {
    if (key in next) {
      const cleaned = sanitizeStringArray(next[key], allowed, `hard.${key}`, droppedFields);
      if (cleaned) next[key] = cleaned;
      else delete next[key];
    }
  }

  const singleChecks: ReadonlyArray<[string, ReadonlySet<string>]> = [
    ['occasion', VALID_OCCASIONS],
    ['mealTime', VALID_MEAL_TIMES],
    ['serviceMode', VALID_SERVICE_MODES],
    ['maxWaitTime', VALID_WAIT_TIMES],
  ];
  for (const [key, allowed] of singleChecks) {
    if (key in next) {
      const cleaned = sanitizeSingleEnum(next[key], allowed, `hard.${key}`, droppedFields);
      if (cleaned) next[key] = cleaned;
      else delete next[key];
    }
  }

  if ('minAspectScore' in next) {
    const rawAspect = next['minAspectScore'];
    if (
      !isPlainRecord(rawAspect) ||
      typeof rawAspect['aspect'] !== 'string' ||
      !VALID_ASPECTS.has(rawAspect['aspect'])
    ) {
      recordDrop(droppedFields, 'hard.minAspectScore');
      delete next['minAspectScore'];
    }
  }

  return next;
}

function sanitizeExcludeSection(
  rawExclude: unknown,
  droppedFields: Record<string, number>,
): Record<string, unknown> | undefined {
  if (!isPlainRecord(rawExclude)) return undefined;
  const next: Record<string, unknown> = { ...rawExclude };

  if ('types' in next) {
    const cleaned = sanitizeStringArray(
      next['types'],
      VALID_MERCHANT_TYPES,
      'exclude.types',
      droppedFields,
    );
    if (cleaned) next['types'] = cleaned;
    else delete next['types'];
  }
  if ('dietaryTags' in next) {
    const cleaned = sanitizeStringArray(
      next['dietaryTags'],
      VALID_DIETARY_TAGS,
      'exclude.dietaryTags',
      droppedFields,
    );
    if (cleaned) next['dietaryTags'] = cleaned;
    else delete next['dietaryTags'];
  }

  return next;
}

/**
 * Parsea el JSON crudo de comprensión descartando valores fuera del vocabulario cerrado
 * sin romper el resto de la especificación ni inventar filtros (`RN-30`).
 */
export function parseRawQuerySpec(content: string | null): RawQuerySpecParseResult | undefined {
  if (content === null || byteLength(content) > MAX_QUERY_SPEC_BYTES) return undefined;

  let parsedJson: unknown;
  try {
    parsedJson = dropNulls(JSON.parse(content));
  } catch {
    return undefined;
  }
  if (!isPlainRecord(parsedJson)) return undefined;
  if (typeof parsedJson['target'] !== 'string' || !VALID_TARGETS.has(parsedJson['target'])) {
    return undefined;
  }

  const droppedFields: Record<string, number> = {};
  const cleaned: Record<string, unknown> = { ...parsedJson };
  // Los candidatos de memoria no son parte de la especificación (RN-43): se leen aparte.
  delete cleaned['memoryCandidates'];
  delete cleaned['factCandidates'];
  delete cleaned['factsUsed'];

  if (Array.isArray(cleaned['entities'])) {
    const keptEntities: unknown[] = [];
    for (const entity of cleaned['entities']) {
      if (
        isPlainRecord(entity) &&
        typeof entity['kind'] === 'string' &&
        VALID_ENTITY_KINDS.has(entity['kind'])
      ) {
        // Frontera RN-30: el LLM nunca puede inyectar IDs ni puntajes resueltos por servidor.
        const strippedEntity = { ...entity };
        delete strippedEntity['resolvedId'];
        delete strippedEntity['resolvedName'];
        delete strippedEntity['confidence'];
        keptEntities.push(strippedEntity);
      } else {
        recordDrop(droppedFields, 'entities');
      }
    }
    cleaned['entities'] = keptEntities;
  }

  if ('hard' in cleaned) {
    const sanitizedHard = sanitizeHardSection(cleaned['hard'], droppedFields);
    if (sanitizedHard) {
      delete sanitizedHard['placeId'];
      cleaned['hard'] = sanitizedHard;
    } else {
      delete cleaned['hard'];
    }
  }

  if ('exclude' in cleaned) {
    const sanitizedExclude = sanitizeExcludeSection(cleaned['exclude'], droppedFields);
    if (sanitizedExclude) {
      delete sanitizedExclude['merchantIds'];
      cleaned['exclude'] = sanitizedExclude;
    } else {
      delete cleaned['exclude'];
    }
  }

  if (Array.isArray(cleaned['soft'])) {
    const keptSoft: unknown[] = [];
    for (const item of cleaned['soft']) {
      if (
        isPlainRecord(item) &&
        typeof item['preference'] === 'string' &&
        VALID_SOFT_PREFERENCES.has(item['preference'])
      ) {
        keptSoft.push(item);
      } else {
        recordDrop(droppedFields, 'soft');
      }
    }
    cleaned['soft'] = keptSoft;
  }

  if (Array.isArray(cleaned['sort'])) {
    const keptSort: unknown[] = [];
    for (const clause of cleaned['sort']) {
      if (
        !isPlainRecord(clause) ||
        typeof clause['by'] !== 'string' ||
        !VALID_SORT_KEYS.has(clause['by'])
      ) {
        recordDrop(droppedFields, 'sort');
        continue;
      }
      if (
        clause['aspect'] !== undefined &&
        (typeof clause['aspect'] !== 'string' || !VALID_ASPECTS.has(clause['aspect']))
      ) {
        recordDrop(droppedFields, 'sort.aspect');
        continue;
      }
      keptSort.push(clause);
    }
    cleaned['sort'] = keptSort;
  }

  if (Array.isArray(cleaned['ambiguity'])) {
    const keptAmbiguity: unknown[] = [];
    for (const item of cleaned['ambiguity']) {
      if (
        isPlainRecord(item) &&
        typeof item['type'] === 'string' &&
        VALID_AMBIGUITY_TYPES.has(item['type'])
      ) {
        const sanitizedItem: Record<string, unknown> = { ...item };
        // Los montos que se ofrecen salen de lo que detecta el servidor, no de lo que propone el modelo.
        if (sanitizedItem['type'] === 'dubious_price_unit') sanitizedItem['options'] = [];
        if (Array.isArray(sanitizedItem['options'])) {
          sanitizedItem['options'] = sanitizedItem['options'].map((option: unknown): unknown => {
            if (!isPlainRecord(option)) return option;
            const cleanOption = { ...option };
            delete cleanOption['entityId'];
            return cleanOption;
          });
        }
        keptAmbiguity.push(sanitizedItem);
      } else {
        recordDrop(droppedFields, 'ambiguity');
      }
    }
    cleaned['ambiguity'] = keptAmbiguity;
  }

  // Una repregunta inválida (opciones repetidas o de otra dimensión) no tira toda la especificación:
  // se descarta y la pregunta se responde con la interpretación razonable (#333).
  if (cleaned['clarification'] !== undefined) {
    if (!querySpecClarificationSchema.safeParse(cleaned['clarification']).success) {
      delete cleaned['clarification'];
      recordDrop(droppedFields, 'clarification');
    }
  }

  const result = assistantQuerySpecSchema.safeParse(cleaned);
  if (!result.success) return undefined;
  return { spec: result.data, droppedFields };
}

type InformalPriceHint = {
  minPriceCents?: number;
  maxPriceCents?: number;
  perPerson: boolean;
  rawValue: string;
  outOfCatalogRange: boolean;
};

const INFORMAL_PRICE_PATTERN =
  /(?:\b(menos de|hasta|por menos de|maximo|no mas de|mas de|desde|arriba de)\s+)?(?:\$\s*|\b)(\d+(?:[.,]\d{3})*|\d+|una)\s*(lucas?|mil|k|gambas?)?\b/gu;

function parsePesosAmount(rawNum: string, unit: string | undefined): number | undefined {
  if (rawNum === 'una') {
    if (unit?.startsWith('gamba')) return 100;
    if (unit === 'luca' || unit === 'lucas' || unit === 'mil') return 1_000;
    return undefined;
  }
  const cleanDigits = rawNum.replace(/[.,](?=\d{3}(?:\D|$))/gu, '');
  const numeric = Number(cleanDigits);
  if (!Number.isFinite(numeric) || numeric <= 0) return undefined;

  if (unit?.startsWith('gamba')) return numeric * 100;
  if (unit?.startsWith('luca') || unit === 'mil' || unit === 'k') return numeric * 1_000;
  return numeric;
}

const NON_MONETARY_TRAILING_UNIT =
  /^\s*(?:estrellas?|metros?|m\b|km\b|cuadras?|minutos?|min\b|horas?|personas?|sellos?|resenas?|puntos?)\b/u;
const NEGATED_MIN_COMPARATOR_PREFIX = /\b(?:no|nunca|sin|ni)\b(?:\s+\w+){0,3}\s*$/u;

/**
 * Extrae restricciones de precio en pesos argentinos ("10 lucas", "15 mil", "una gamba", "$10.000")
 * y detecta montos fuera del rango razonable del catálogo para marcar ambigüedad.
 */
export function extractInformalPriceHints(question: string): InformalPriceHint | undefined {
  const normalized = normalizeUnderstandingTerm(question);
  const perPerson = /\bpor persona\b/u.test(normalized);

  for (const match of normalized.matchAll(INFORMAL_PRICE_PATTERN)) {
    const comparator = match[1];
    const rawNumber = match[2];
    const unit = match[3];
    const matchIndex = match.index ?? 0;
    const hasCurrencyPrefix = match[0].includes('$');
    if (!rawNumber) continue;
    // Un número suelto sin "$", comparador de precio ni unidad informal puede ser cantidad de personas u horario.
    if (!comparator && !unit && !hasCurrencyPrefix) continue;
    // Evita falsos positivos sobre calificaciones, distancias o tiempos ("más de 4 estrellas").
    const trailing = normalized.slice(matchIndex + match[0].length);
    if (!unit && !hasCurrencyPrefix && NON_MONETARY_TRAILING_UNIT.test(trailing)) continue;

    const pesos = parsePesosAmount(rawNumber, unit);
    if (pesos === undefined) continue;
    const cents = Math.round(pesos * 100);
    const outOfCatalogRange =
      cents < CATALOG_MIN_REASONABLE_PRICE_CENTS || cents > CATALOG_MAX_REASONABLE_PRICE_CENTS;
    const rawIsMin =
      comparator === 'mas de' || comparator === 'desde' || comparator === 'arriba de';
    const prefix = normalized.slice(Math.max(0, matchIndex - 24), matchIndex);
    const isMin = rawIsMin && !NEGATED_MIN_COMPARATOR_PREFIX.test(prefix);

    return {
      ...(isMin ? { minPriceCents: cents } : { maxPriceCents: cents }),
      perPerson,
      rawValue: match[0].trim(),
      outOfCatalogRange,
    };
  }

  return undefined;
}

type MomentHint = {
  openNow?: true;
  at?: QuerySpecMoment;
  mealTime?: AssistantQuerySpec['hard']['mealTime'];
};

const WEEKDAY_NAMES: ReadonlyArray<readonly [RegExp, 0 | 1 | 2 | 3 | 4 | 5 | 6]> = [
  [/\bdomingos?\b/u, 0],
  [/\blunes\b/u, 1],
  [/\bmartes\b/u, 2],
  [/\bmiercoles\b/u, 3],
  [/\bjueves\b/u, 4],
  [/\bviernes\b/u, 5],
  [/\bsabados?\b/u, 6],
];

const MORNING_PHRASE = /\b(por la manana|a la manana|manana temprano)\b/gu;

const NEGATED_NOW_PHRASE = /\b(?:ahora\s+no|no\s+ahora)\b/gu;

/** Extrae horarios y momentos del día en formato relativo (`RN-40`). */
export function extractMomentHints(question: string): MomentHint {
  const normalized = normalizeUnderstandingTerm(question);
  const result: MomentHint = {};

  if (/\bahora\b/u.test(normalized.replace(NEGATED_NOW_PHRASE, ' '))) {
    result.openNow = true;
  }

  let day: QuerySpecMoment['day'] | undefined;
  for (const [pattern, weekday] of WEEKDAY_NAMES) {
    if (pattern.test(normalized)) {
      day = weekday;
      break;
    }
  }
  if (day === undefined && /\b(finde|fin de semana)\b/u.test(normalized)) {
    day = 6;
  }
  if (day === undefined && /\bmanana\b/u.test(normalized.replace(MORNING_PHRASE, ' '))) {
    day = 'tomorrow';
  }
  if (day === undefined && /\bhoy\b/u.test(normalized)) {
    day = 'today';
  }

  let time: string | undefined;
  if (/\b(desayun[oa]r?|por la manana|a la manana|manana temprano)\b/u.test(normalized)) {
    time = '09:00';
    result.mealTime = 'breakfast';
  } else if (/\b(mediodia|almorzar|almuerz[oa]s?)\b/u.test(normalized)) {
    time = '13:00';
    result.mealTime = 'lunch';
  } else if (/\b(merendar|meriendas?|a la tarde|por la tarde)\b/u.test(normalized)) {
    time = '17:00';
    result.mealTime = 'afternoon_snack';
  } else if (/\b(cenar|cenas?|a la noche|por la noche)\b/u.test(normalized)) {
    time = '21:00';
    result.mealTime = 'dinner';
  } else if (/\btrasnoche\b/u.test(normalized)) {
    time = '01:00';
    result.mealTime = 'late_night';
  }

  if (time) {
    result.at = { day: day ?? 'today', time };
  }
  return result;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function pushUnique<T>(list: T[] | undefined, value: T, max: number): T[] {
  const next = list ? [...list] : [];
  if (!next.includes(value) && next.length < max) next.push(value);
  return next;
}

function isNegatedTermMatch(normalizedQuestion: string, termIndex: number): boolean {
  const prefix = normalizedQuestion.slice(Math.max(0, termIndex - 28), termIndex);
  return /\b(sin|no|nada|ni|que no sea|evitar|salvo|excepto)\s*$/u.test(prefix);
}

function applySynonymTarget(
  spec: AssistantQuerySpec,
  synonym: SearchSynonymEntry,
  negated: boolean,
): void {
  switch (synonym.targetKind) {
    case 'canonical_term':
      if (!negated) {
        spec.keywords = pushUnique(spec.keywords, synonym.targetValue, 12);
      } else {
        spec.exclude.terms = pushUnique(spec.exclude.terms, synonym.targetValue, 12);
      }
      break;
    case 'menu_item_tag':
      if (VALID_DIETARY_TAGS.has(synonym.targetValue)) {
        const value = synonym.targetValue as AssistantQuerySpec['hard']['dietaryTags'] extends
          Array<infer T> | undefined
          ? T
          : never;
        if (negated) spec.exclude.dietaryTags = pushUnique(spec.exclude.dietaryTags, value, 5);
        else spec.hard.dietaryTags = pushUnique(spec.hard.dietaryTags, value, 5);
      }
      break;
    case 'merchant_type':
      if (VALID_MERCHANT_TYPES.has(synonym.targetValue)) {
        const value = synonym.targetValue as NonNullable<
          AssistantQuerySpec['hard']['types']
        >[number];
        if (negated) spec.exclude.types = pushUnique(spec.exclude.types, value, 5);
        else spec.hard.types = pushUnique(spec.hard.types, value, 5);
      }
      break;
    case 'menu_category':
      if (negated) {
        spec.exclude.categories = pushUnique(spec.exclude.categories, synonym.targetValue, 10);
      } else {
        spec.hard.categories = pushUnique(spec.hard.categories, synonym.targetValue, 10);
      }
      break;
    case 'service':
      if (!negated && VALID_SERVICES.has(synonym.targetValue)) {
        spec.hard.services = pushUnique(
          spec.hard.services,
          synonym.targetValue as NonNullable<AssistantQuerySpec['hard']['services']>[number],
          6,
        );
      }
      break;
    case 'payment_method':
      if (!negated && VALID_PAYMENTS.has(synonym.targetValue)) {
        spec.hard.paymentMethods = pushUnique(
          spec.hard.paymentMethods,
          synonym.targetValue as NonNullable<AssistantQuerySpec['hard']['paymentMethods']>[number],
          4,
        );
      }
      break;
    case 'occasion':
      if (!negated && !spec.hard.occasion && VALID_OCCASIONS.has(synonym.targetValue)) {
        spec.hard.occasion = synonym.targetValue as NonNullable<
          AssistantQuerySpec['hard']['occasion']
        >;
      }
      break;
    case 'meal_time':
      if (!negated && !spec.hard.mealTime && VALID_MEAL_TIMES.has(synonym.targetValue)) {
        spec.hard.mealTime = synonym.targetValue as NonNullable<
          AssistantQuerySpec['hard']['mealTime']
        >;
      }
      break;
    case 'service_mode':
      if (!negated && !spec.hard.serviceMode && VALID_SERVICE_MODES.has(synonym.targetValue)) {
        spec.hard.serviceMode = synonym.targetValue as NonNullable<
          AssistantQuerySpec['hard']['serviceMode']
        >;
      }
      break;
    case 'wait_time':
      if (!negated && !spec.hard.maxWaitTime && VALID_WAIT_TIMES.has(synonym.targetValue)) {
        spec.hard.maxWaitTime = synonym.targetValue as NonNullable<
          AssistantQuerySpec['hard']['maxWaitTime']
        >;
      }
      break;
    case 'review_tag':
      if (!negated && synonym.targetValue === 'work_friendly') {
        if (
          !spec.soft.some((item) => item.preference === 'work_friendly') &&
          spec.soft.length < 8
        ) {
          spec.soft.push({ preference: 'work_friendly', weight: 0.7 });
        }
      } else if (!negated && synonym.targetValue === 'generous_portions') {
        if (
          !spec.soft.some((item) => item.preference === 'generous_portions') &&
          spec.soft.length < 8
        ) {
          spec.soft.push({ preference: 'generous_portions', weight: 0.7 });
        }
      }
      break;
  }
}

function validateCategoryList(
  categories: readonly string[] | undefined,
  vocabulary: AgentVocabulary,
  field: string,
  droppedFields: Record<string, number>,
): string[] | undefined {
  if (!categories || categories.length === 0) return undefined;
  // RN-30: si el vocabulario dinámico no tiene categorías cargadas, falla cerrado y las descarta.
  if (vocabulary.menuCategories.length === 0) {
    recordDrop(droppedFields, field, categories.length);
    return undefined;
  }

  const lookup = new Map<string, string>();
  for (const entry of vocabulary.menuCategories) {
    lookup.set(normalizeUnderstandingTerm(entry.key), entry.label);
    lookup.set(normalizeUnderstandingTerm(entry.label), entry.label);
    for (const alias of entry.aliases) {
      lookup.set(normalizeUnderstandingTerm(alias), entry.label);
    }
  }

  const resolved: string[] = [];
  for (const category of categories) {
    const match = lookup.get(normalizeUnderstandingTerm(category));
    if (match) {
      if (!resolved.includes(match)) resolved.push(match);
    } else {
      recordDrop(droppedFields, field);
    }
  }
  return resolved.length > 0 ? resolved : undefined;
}

function formatPesosLabel(cents: number): string {
  return `$ ${Math.round(cents / 100).toLocaleString('es-AR')}`;
}

/**
 * Montos posibles de un precio dudoso ("menos de 10" puede ser $10 o $10.000): el literal y el que
 * sale de corregir la unidad por mil (#333). El servidor revalida el elegido contra estas opciones.
 */
export function priceAmountCandidates(cents: number): QuerySpecAmbiguityOption[] {
  const candidates = [cents];
  if (cents < CATALOG_MIN_REASONABLE_PRICE_CENTS) candidates.push(cents * 1_000);
  else if (cents > CATALOG_MAX_REASONABLE_PRICE_CENTS && cents % 1_000 === 0) {
    candidates.push(cents / 1_000);
  }
  return candidates
    .filter((value) => Number.isSafeInteger(value) && value > 0 && value <= 100_000_000)
    .sort((a, b) => a - b)
    .map((value) => ({ label: formatPesosLabel(value), value: String(value) }));
}

function pushAmbiguity(spec: AssistantQuerySpec, entry: QuerySpecAmbiguity): void {
  const existingIndex = spec.ambiguity.findIndex((item) =>
    entry.type === 'dubious_price_unit'
      ? item.type === entry.type && item.field === entry.field
      : item.type === entry.type && item.field === entry.field && item.rawValue === entry.rawValue,
  );
  if (existingIndex >= 0) {
    const existing = spec.ambiguity[existingIndex];
    if (
      existing &&
      ((!existing.rawValue && entry.rawValue) ||
        (existing.options.length === 0 && entry.options.length > 0))
    ) {
      spec.ambiguity[existingIndex] = { ...entry, question: entry.question ?? existing.question };
    }
    return;
  }
  if (spec.ambiguity.length < 6) {
    spec.ambiguity.push(entry);
  }
}

function isExcludedBySynonym(spec: AssistantQuerySpec, entry: SearchSynonymEntry): boolean {
  switch (entry.targetKind) {
    case 'canonical_term':
      return spec.exclude.terms?.includes(entry.targetValue) ?? false;
    case 'menu_item_tag':
      return spec.exclude.dietaryTags?.some((tag) => tag === entry.targetValue) ?? false;
    case 'merchant_type':
      return spec.exclude.types?.some((type) => type === entry.targetValue) ?? false;
    case 'menu_category':
      return spec.exclude.categories?.includes(entry.targetValue) ?? false;
    default:
      return false;
  }
}

function hasExternalNegationBeforeSin(normalizedQuestion: string, termIndex: number): boolean {
  const prefix = normalizedQuestion.slice(Math.max(0, termIndex - 12), termIndex);
  return /\bno\s*$/u.test(prefix);
}

/** Limpia los campos resueltos por servidor antes de guardar en `assistant_plan_cache` (`RN-30`, `RN-45`). */
export function stripLinkedEntityFields(spec: AssistantQuerySpec): AssistantQuerySpec {
  const hasPlaceEntity = spec.entities.some((entity) => entity.kind === 'place');
  const nextHard = { ...spec.hard };
  delete nextHard.placeId;
  if (hasPlaceEntity) delete nextHard.placeSlug;

  // La pregunta libre es texto del modelo que todavía no pasó el filtro de salida (RN-30, RN-42): no
  // se guarda en el caché (#333). La repregunta cerrada de la dimensión la reemplaza.
  const stripped: AssistantQuerySpec = {
    ...spec,
    entities: spec.entities.map(({ kind, text }) => ({ kind, text })),
    hard: nextHard,
    ambiguity: spec.ambiguity.map((item) => withoutQuestion(item)),
  };
  if (spec.clarification) stripped.clarification = withoutQuestion(spec.clarification);
  return stripped;
}

function withoutQuestion<T extends { question?: string | undefined }>(item: T): T {
  const copy = { ...item };
  delete copy.question;
  return copy;
}

function isOutOfCatalogPrice(cents: number | undefined): boolean {
  return (
    cents !== undefined &&
    (cents < CATALOG_MIN_REASONABLE_PRICE_CENTS || cents > CATALOG_MAX_REASONABLE_PRICE_CENTS)
  );
}

/**
 * Normaliza una especificación de búsqueda de forma determinista:
 * - expande sinónimos curados (`search_synonyms`);
 * - interpreta montos informales y detecta unidades dudosas;
 * - interpreta momentos relativos (`RN-40`);
 * - valida categorías y lugares contra `AgentVocabulary` descartando inventos (`RN-30`).
 */
export function normalizeQuerySpec(params: {
  spec: AssistantQuerySpec;
  question: string;
  synonyms: readonly SearchSynonymEntry[];
  vocabulary: AgentVocabulary;
}): RawQuerySpecParseResult {
  const droppedFields: Record<string, number> = {};
  const next: AssistantQuerySpec = {
    ...params.spec,
    keywords: [...params.spec.keywords],
    entities: params.spec.entities.map((entity) => ({ ...entity })),
    hard: { ...params.spec.hard },
    exclude: { ...params.spec.exclude },
    soft: params.spec.soft.map((item) => ({ ...item })),
    sort: params.spec.sort.map((clause) => ({ ...clause })),
    ambiguity: params.spec.ambiguity.map((item) => ({ ...item, options: [...item.options] })),
  };

  if (next.target === 'out_of_scope') {
    return { spec: next, droppedFields };
  }

  const normalizedQuestion = normalizeUnderstandingTerm(params.question);
  const synonymMap = new Map<string, SearchSynonymEntry>();
  for (const entry of params.synonyms) {
    synonymMap.set(normalizeUnderstandingTerm(entry.term), entry);
  }

  // Expande palabras clave ya extraídas por el LLM sin contradecir exclusiones ni negaciones.
  for (const keyword of [...next.keywords]) {
    const entry = synonymMap.get(normalizeUnderstandingTerm(keyword));
    if (entry && !isExcludedBySynonym(next, entry)) {
      applySynonymTarget(next, entry, false);
    }
  }

  // Detecta sinónimos directamente en la pregunta respetando negaciones cercanas.
  const orderedSynonyms = [...params.synonyms].sort((a, b) => b.term.length - a.term.length);
  for (const entry of orderedSynonyms) {
    const normalizedTerm = normalizeUnderstandingTerm(entry.term);
    if (!normalizedTerm) continue;
    // #360: en singular o plural ("postre" también encuentra "postres").
    const pattern = new RegExp(
      `(?<!\\p{L})${escapeRegExp(normalizedTerm)}(?:es|s)?(?!\\p{L})`,
      'u',
    );
    const match = pattern.exec(normalizedQuestion);
    if (!match) continue;
    // "sin tacc" / "sin gluten" / "sin lactosa" son etiquetas positivas salvo negación externa ("no sin tacc").
    const positiveDietaryPhrase =
      entry.targetKind === 'menu_item_tag' && normalizedTerm.startsWith('sin ');
    const negated = positiveDietaryPhrase
      ? hasExternalNegationBeforeSin(normalizedQuestion, match.index)
      : isNegatedTermMatch(normalizedQuestion, match.index);
    applySynonymTarget(next, entry, negated);
  }

  // Números informales y detección de precios fuera del rango del catálogo.
  const priceHint = extractInformalPriceHints(params.question);
  if (priceHint) {
    if (priceHint.outOfCatalogRange) {
      const dubiousCents = priceHint.minPriceCents ?? priceHint.maxPriceCents;
      pushAmbiguity(next, {
        type: 'dubious_price_unit',
        field:
          priceHint.minPriceCents !== undefined
            ? 'hard.minPriceCents'
            : priceHint.perPerson
              ? 'hard.maxSpendPerPersonCents'
              : 'hard.maxPriceCents',
        rawValue: priceHint.rawValue,
        options: dubiousCents === undefined ? [] : priceAmountCandidates(dubiousCents),
      });
    } else if (priceHint.maxPriceCents !== undefined) {
      if (priceHint.perPerson && next.hard.maxSpendPerPersonCents === undefined) {
        next.hard.maxSpendPerPersonCents = priceHint.maxPriceCents;
      } else if (!priceHint.perPerson && next.hard.maxPriceCents === undefined) {
        next.hard.maxPriceCents = priceHint.maxPriceCents;
      }
    } else if (priceHint.minPriceCents !== undefined && next.hard.minPriceCents === undefined) {
      next.hard.minPriceCents = priceHint.minPriceCents;
    }
  }

  if (next.hard.minPriceCents !== undefined && isOutOfCatalogPrice(next.hard.minPriceCents)) {
    const options = priceAmountCandidates(next.hard.minPriceCents);
    delete next.hard.minPriceCents;
    pushAmbiguity(next, { type: 'dubious_price_unit', field: 'hard.minPriceCents', options });
  }
  if (next.hard.maxPriceCents !== undefined && isOutOfCatalogPrice(next.hard.maxPriceCents)) {
    const options = priceAmountCandidates(next.hard.maxPriceCents);
    delete next.hard.maxPriceCents;
    pushAmbiguity(next, { type: 'dubious_price_unit', field: 'hard.maxPriceCents', options });
  }
  if (
    next.hard.maxSpendPerPersonCents !== undefined &&
    isOutOfCatalogPrice(next.hard.maxSpendPerPersonCents)
  ) {
    const options = priceAmountCandidates(next.hard.maxSpendPerPersonCents);
    delete next.hard.maxSpendPerPersonCents;
    pushAmbiguity(next, {
      type: 'dubious_price_unit',
      field: 'hard.maxSpendPerPersonCents',
      options,
    });
  }

  // Momentos relativos (RN-40).
  const momentHint = extractMomentHints(params.question);
  if (momentHint.openNow && next.hard.openNow === undefined) {
    next.hard.openNow = true;
  }
  if (momentHint.at && !next.hard.at && !next.hard.openNow) {
    next.hard.at = momentHint.at;
  }
  if (momentHint.mealTime && !next.hard.mealTime) {
    next.hard.mealTime = momentHint.mealTime;
  }

  // Validación contra el vocabulario dinámico del catálogo (RN-30).
  const validCategories = validateCategoryList(
    next.hard.categories,
    params.vocabulary,
    'hard.categories',
    droppedFields,
  );
  if (validCategories) next.hard.categories = validCategories;
  else delete next.hard.categories;

  const validExcludedCategories = validateCategoryList(
    next.exclude.categories,
    params.vocabulary,
    'exclude.categories',
    droppedFields,
  );
  if (validExcludedCategories) next.exclude.categories = validExcludedCategories;
  else delete next.exclude.categories;

  if (next.hard.placeSlug && params.vocabulary.places.length > 0) {
    const placeMatch = params.vocabulary.places.find((place) => place.slug === next.hard.placeSlug);
    if (placeMatch) {
      next.hard.placeId = placeMatch.id;
    } else {
      recordDrop(droppedFields, 'hard.placeSlug');
      delete next.hard.placeSlug;
    }
  }

  return { spec: next, droppedFields };
}

export type EntityResolution =
  | { status: 'resolved'; entity: QuerySpecEntity; slug?: string | undefined }
  | { status: 'ambiguous' | 'unresolved'; ambiguity: QuerySpecAmbiguity };

/**
 * Resuelve candidatos de `pg_trgm` para una entidad nombrada.
 * Si el vínculo es débil o hay empate cercano, marca ambigüedad sin elegir al azar (`RN-30`).
 */
export function resolveEntityCandidates(
  entity: QuerySpecEntity,
  candidates: readonly EntityCandidate[],
): EntityResolution {
  const [top, second] = candidates;
  if (!top || top.score < ENTITY_WEAK_THRESHOLD) {
    return {
      status: 'unresolved',
      ambiguity: {
        type: 'entity_weak',
        field: 'entities',
        rawValue: entity.text,
        options: [],
      },
    };
  }

  const options: QuerySpecAmbiguityOption[] = candidates
    .filter((candidate) => candidate.score >= ENTITY_WEAK_THRESHOLD)
    .slice(0, 4)
    .map((candidate) => ({
      label: candidate.name,
      value: candidate.id,
      entityId: candidate.id,
    }));

  if (second && top.score - second.score < ENTITY_AMBIGUITY_MARGIN) {
    return {
      status: 'ambiguous',
      ambiguity: {
        type: 'entity_multiple',
        field: 'entities',
        rawValue: entity.text,
        options,
      },
    };
  }

  if (top.score < ENTITY_STRONG_THRESHOLD) {
    return {
      status: 'ambiguous',
      ambiguity: {
        type: 'entity_weak',
        field: 'entities',
        rawValue: entity.text,
        options,
      },
    };
  }

  return {
    status: 'resolved',
    entity: {
      ...entity,
      resolvedId: top.id,
      resolvedName: top.name,
      confidence: Number(top.score.toFixed(4)),
    },
    ...(top.slug !== undefined && { slug: top.slug }),
  };
}

export function legacySortFromQuerySpec(
  spec: AssistantQuerySpec,
): 'relevance' | 'price_asc' | 'price_desc' | 'score' | 'distance' {
  const primary = spec.sort[0];
  if (!primary) return spec.hard.near ? 'distance' : 'relevance';
  switch (primary.by) {
    case 'price':
      return primary.direction === 'asc' ? 'price_asc' : 'price_desc';
    case 'score':
      return 'score';
    case 'distance':
      return 'distance';
    default:
      return spec.hard.near ? 'distance' : 'relevance';
  }
}

/**
 * "Mis favoritos abiertos ahora" (#334): `mine` sobre comercios sin nada más que buscar. Con palabras
 * clave, entidades, cualidades u otros filtros, la búsqueda de siempre con `scope: 'mine'` los respeta.
 */
function isPlainFavoritesRequest(spec: AssistantQuerySpec): boolean {
  const { hard, exclude } = spec;
  if (hard.scope !== 'mine') return false;
  const onlyAllowed = Object.entries(hard).every(
    ([key, value]) =>
      value === undefined || value === false || ['scope', 'openNow', 'types'].includes(key),
  );
  const noExclusions = Object.values(exclude).every((value) => !value || value.length === 0);
  return (
    onlyAllowed &&
    noExclusions &&
    spec.keywords.length === 0 &&
    spec.soft.length === 0 &&
    spec.sort.length === 0 &&
    spec.entities.length === 0
  );
}

/**
 * #360: el catálogo base más la tabla `search_synonyms`. La tabla agrega términos y, si repite uno del
 * catálogo (sin tildes ni mayúsculas), lo reemplaza; así un sinónimo nuevo del catálogo rige sin re-seed.
 */
export function mergeSynonyms(
  base: readonly SearchSynonymEntry[],
  table: readonly SearchSynonymEntry[],
): SearchSynonymEntry[] {
  const merged = new Map<string, SearchSynonymEntry>();
  for (const entry of [...base, ...table])
    merged.set(normalizeUnderstandingTerm(entry.term), entry);
  return [...merged.values()];
}

function hasFilterValue(value: unknown): boolean {
  if (value === undefined || value === false || value === 'all') return false;
  return !Array.isArray(value) || value.length > 0;
}

/**
 * RN-30 (#360): sin palabras clave ni entidades, el texto de búsqueda sería la pregunta o su resumen
 * ("que acepte transferencia", "algo abierto ahora"). Si el plan ya trae filtros concretos, ese texto
 * no agrega nada y la búsqueda por palabras lo exige: devolvería 0. En ese caso las búsquedas de platos y
 * comercios van solo por filtros; las recompensas no cambian (su texto busca el nombre del premio).
 */
function searchesByFiltersOnly(spec: AssistantQuerySpec): boolean {
  if (spec.keywords.some((keyword) => keyword.trim().length > 0) || spec.entities.length > 0) {
    return false;
  }
  return (
    Object.values(spec.hard).some(hasFilterValue) ||
    Object.values(spec.exclude).some(hasFilterValue)
  );
}

/**
 * Traduce `AssistantQuerySpec` a la primera llamada determinista sobre las 9 herramientas del agente (#332).
 */
export function querySpecToToolCall(
  spec: AssistantQuerySpec,
  question: string,
): PlannedToolCall | undefined {
  if (spec.target === 'out_of_scope') return undefined;

  const { hard, exclude } = spec;
  const merchantFilters = {
    ...(hard.types?.length && { types: hard.types }),
    ...(exclude.types?.length && { excludeTypes: exclude.types }),
    ...(exclude.merchantIds?.length && { excludeMerchantIds: exclude.merchantIds }),
    ...(hard.openNow !== undefined && { openNow: hard.openNow }),
    ...(hard.at !== undefined && { at: hard.at }),
    ...(hard.priceRanges !== undefined && { priceRanges: hard.priceRanges }),
    ...(hard.services !== undefined && { services: hard.services }),
    ...(hard.paymentMethods !== undefined && { paymentMethods: hard.paymentMethods }),
    ...(hard.minScore !== undefined && { minScore: hard.minScore }),
    ...(hard.placeSlug !== undefined && { placeSlug: hard.placeSlug }),
    ...(hard.maxDistanceMeters !== undefined && { maxDistanceMeters: hard.maxDistanceMeters }),
    // #334: palabra cerrada; el servidor resuelve "sus comercios" con la sesión, nunca con ids del modelo.
    ...(hard.scope === 'mine' && { scope: 'mine' as const }),
    ...(spec.sort.length > 0 && { sort: spec.sort }),
    ...(spec.soft.length > 0 && { soft: spec.soft }),
  };
  const near = Boolean(hard.near);
  const merchantEntities = spec.entities.filter((entity) => entity.kind === 'merchant');
  const resolvedMerchantIds = [
    ...new Set(
      merchantEntities
        .map((entity) => entity.resolvedId)
        .filter((id): id is string => id !== undefined),
    ),
  ];
  const dishEntity = spec.entities.find((entity) => entity.kind === 'dish');
  const queryText =
    spec.keywords.join(' ').trim() ||
    spec.semantic ||
    (question.trim().length >= 2 ? question.trim() : undefined);
  const searchText = searchesByFiltersOnly(spec) ? undefined : queryText;

  switch (spec.target) {
    case 'review_insight': {
      return {
        name: 'search_review_insights',
        arguments: {
          ...(queryText !== undefined && queryText.length >= 2 && { query: queryText }),
          ...(resolvedMerchantIds[0] !== undefined && { merchantId: resolvedMerchantIds[0] }),
          ...(dishEntity?.resolvedId !== undefined && { menuItemId: dishEntity.resolvedId }),
          limit: QUERY_RESULT_LIMIT,
        },
      };
    }
    case 'merchant_info': {
      if (resolvedMerchantIds[0]) {
        return {
          name: 'get_merchant_details',
          arguments: { merchantId: resolvedMerchantIds[0] },
        };
      }
      const merchantQuery = merchantEntities[0]?.text ?? queryText ?? question;
      return {
        name: 'search_merchants',
        arguments: { query: merchantQuery, near: false, limit: 3 },
      };
    }
    case 'compare': {
      if (resolvedMerchantIds.length >= 2 && resolvedMerchantIds.length <= 4) {
        return {
          name: 'compare_merchants',
          arguments: { merchantIds: resolvedMerchantIds },
        };
      }
      return {
        name: 'search_merchants',
        arguments: {
          ...(queryText !== undefined && queryText.length >= 2 && { query: queryText }),
          ...merchantFilters,
          near,
          limit: QUERY_RESULT_LIMIT,
        },
      };
    }
    case 'reward': {
      // "¿Dónde me falta poco?" (#334): el progreso de sellos del propio cliente.
      if (hard.scope === 'mine') {
        return {
          name: 'my_stamps',
          arguments: {
            ...(resolvedMerchantIds[0] !== undefined && { merchantId: resolvedMerchantIds[0] }),
            limit: QUERY_RESULT_LIMIT,
          },
        };
      }
      return {
        name: 'find_rewards',
        arguments: {
          ...(queryText !== undefined && queryText.length >= 2 && { query: queryText }),
          ...(resolvedMerchantIds[0] !== undefined && { merchantId: resolvedMerchantIds[0] }),
          ...(hard.types?.length && { merchantTypes: hard.types }),
          limit: QUERY_RESULT_LIMIT,
        },
      };
    }
    case 'merchant': {
      if (isPlainFavoritesRequest(spec)) {
        return {
          name: 'my_favorites',
          arguments: {
            ...(hard.openNow !== undefined && { openNow: hard.openNow }),
            ...(hard.types?.length && { types: hard.types }),
            limit: QUERY_RESULT_LIMIT,
          },
        };
      }
      return {
        name: 'search_merchants',
        arguments: {
          ...(searchText !== undefined && searchText.length >= 2 && { query: searchText }),
          ...merchantFilters,
          ...(hard.dietaryTags?.length && { dietaryTags: hard.dietaryTags }),
          ...(hard.minAspectScore !== undefined && { minAspectScore: hard.minAspectScore }),
          ...(hard.occasion !== undefined && { occasion: hard.occasion }),
          ...(hard.mealTime !== undefined && { mealTime: hard.mealTime }),
          ...(hard.serviceMode !== undefined && { serviceMode: hard.serviceMode }),
          ...(hard.maxWaitTime !== undefined && { maxWaitTime: hard.maxWaitTime }),
          ...(hard.maxSpendPerPersonCents !== undefined && {
            maxSpendPerPersonCents: hard.maxSpendPerPersonCents,
          }),
          ...(hard.hasReward !== undefined && { hasReward: hard.hasReward }),
          ...(hard.isNew !== undefined && { isNew: hard.isNew }),
          near,
          limit: QUERY_RESULT_LIMIT,
        },
      };
    }
    case 'dish': {
      const dishQuery = searchesByFiltersOnly(spec)
        ? undefined
        : (dishEntity?.resolvedName ??
          (spec.keywords.join(' ').trim() || spec.semantic || undefined));
      return {
        name: 'search_dishes',
        arguments: {
          ...(dishQuery !== undefined && dishQuery.length >= 2 && { query: dishQuery }),
          ...merchantFilters,
          ...(hard.minPriceCents !== undefined && { minPriceCents: hard.minPriceCents }),
          ...(hard.maxPriceCents !== undefined && { maxPriceCents: hard.maxPriceCents }),
          ...(hard.categories?.length && { categories: hard.categories }),
          ...(exclude.categories?.length && { excludeCategories: exclude.categories }),
          ...(hard.dietaryTags?.length && { dietaryTags: hard.dietaryTags }),
          ...(exclude.dietaryTags?.length && { excludeDietaryTags: exclude.dietaryTags }),
          ...(exclude.terms?.length && { excludeTerms: exclude.terms }),
          near,
          limit: QUERY_RESULT_LIMIT,
        },
      };
    }
  }
}

export function needsQuerySpecRefinement(
  spec: AssistantQuerySpec,
  resultCount: number,
  failed: boolean,
): boolean {
  return (
    spec.target === 'merchant_info' || spec.target === 'compare' || failed || resultCount === 0
  );
}

export function fallbackQuerySpec(question: string): AssistantQuerySpec {
  return assistantQuerySpecSchema.parse({
    target: 'dish',
    keywords: question.trim() ? [question.trim().slice(0, 80)] : [],
    semantic: question.trim().slice(0, 200) || undefined,
  });
}

export type QuerySpecPatchContext = {
  /** Lugares del catálogo: el slug elegido en una repregunta tiene que existir (RN-30). */
  places?: readonly Place[] | undefined;
};

const ENTITY_AMBIGUITY_TYPES = new Set<string>(['entity_multiple', 'entity_weak']);

// RN-30: lo que elige el cliente se vuelve a validar contra lo que el servidor ofreció al repreguntar.
// Al re-planificar la pregunta original salen las mismas ambigüedades; si ya no están, se ignora la opción.
function applyEntityAnswer(next: AssistantQuerySpec, entityId: string): void {
  for (const ambiguity of next.ambiguity) {
    if (!ENTITY_AMBIGUITY_TYPES.has(ambiguity.type)) continue;
    const option = ambiguity.options.find((candidate) => candidate.entityId === entityId);
    if (!option) continue;
    const target = next.entities.find(
      (entity) => entity.resolvedId === undefined && entity.text === ambiguity.rawValue,
    );
    if (!target) continue;
    target.resolvedId = entityId;
    target.resolvedName = option.label;
    target.confidence = 1;
    if (target.kind === 'category' && next.hard.categories?.includes(option.label) !== true) {
      next.hard.categories = [...(next.hard.categories ?? []), option.label].slice(0, 10);
    }
    next.ambiguity = next.ambiguity.filter((item) => item !== ambiguity);
    return;
  }
}

function applyPriceAmountAnswer(next: AssistantQuerySpec, cents: number): void {
  const ambiguity = next.ambiguity.find(
    (item) =>
      item.type === 'dubious_price_unit' &&
      item.options.some((option) => option.value === String(cents)),
  );
  if (!ambiguity) return;
  switch (ambiguity.field) {
    case 'hard.maxPriceCents':
      next.hard.maxPriceCents = cents;
      break;
    case 'hard.minPriceCents':
      next.hard.minPriceCents = cents;
      break;
    case 'hard.maxSpendPerPersonCents':
      next.hard.maxSpendPerPersonCents = cents;
      break;
    default:
      return;
  }
  next.ambiguity = next.ambiguity.filter((item) => item !== ambiguity);
}

function applyPlaceAnswer(
  next: AssistantQuerySpec,
  slug: string,
  places: readonly Place[] | undefined,
): void {
  const place = places?.find((candidate) => candidate.slug === slug);
  if (!place) return;
  next.hard.placeSlug = place.slug;
  next.hard.placeId = place.id;
  // El nombre sale del catálogo: es lo que se informa como lugar buscado (#333).
  if (!next.entities.some((entity) => entity.kind === 'place' && entity.resolvedId === place.id)) {
    const placeEntity: QuerySpecEntity = {
      kind: 'place',
      text: place.name,
      resolvedId: place.id,
      resolvedName: place.name,
    };
    next.entities = [
      ...next.entities.filter((entity) => entity.kind !== 'place'),
      placeEntity,
    ].slice(0, 8);
  }
  delete next.hard.near;
  next.sort = next.sort.filter((clause) => clause.by !== 'distance');
}

/** Aplica la opción de repregunta o refinamiento (#278, #333) como parche sobre la especificación. */
export function applyQuerySpecPatch(
  spec: AssistantQuerySpec,
  patch: QuerySpecPatch,
  context: QuerySpecPatchContext = {},
): AssistantQuerySpec {
  const next: AssistantQuerySpec = {
    ...spec,
    keywords: [...spec.keywords],
    entities: spec.entities.map((entity) => ({ ...entity })),
    hard: { ...spec.hard },
    exclude: { ...spec.exclude },
    soft: spec.soft.map((item) => ({ ...item })),
    sort: spec.sort.map((clause) => ({ ...clause })),
    ambiguity: spec.ambiguity.map((item) => ({ ...item, options: [...item.options] })),
  };
  delete next.clarification;

  const answer = patch.clarificationAnswer;
  if (answer) {
    switch (answer.dimension) {
      case 'entity':
        applyEntityAnswer(next, answer.value);
        break;
      case 'price_amount':
        applyPriceAmountAnswer(next, answer.value);
        break;
      case 'place':
        applyPlaceAnswer(next, answer.value, context.places);
        break;
      case 'sort':
        if (answer.value === 'price_asc') {
          next.sort = [{ by: 'price', direction: 'asc' }];
          if (next.target === 'merchant') next.target = 'dish';
          // "barato y de lujo": elegir precio descarta la preferencia contraria.
          next.soft = next.soft.filter((item) => item.preference !== 'expensive');
        } else if (answer.value === 'score') {
          next.sort = [{ by: 'score', direction: 'desc' }];
          next.soft = next.soft.filter((item) => item.preference !== 'cheap');
        } else {
          next.sort = [{ by: 'distance', direction: 'asc' }];
          next.hard.near = true;
        }
        break;
      case 'service':
        if (answer.value === 'dine_in') delete next.hard.services;
        else next.hard.services = [answer.value];
        break;
      case 'type':
        next.hard.types = [answer.value];
        break;
      case 'moment':
        if (answer.value === 'open_now') {
          next.hard.openNow = true;
          delete next.hard.at;
        } else {
          delete next.hard.openNow;
          delete next.hard.at;
        }
        break;
      case 'price_range':
        next.hard.priceRanges = [answer.value];
        if (
          next.hard.minPriceCents !== undefined &&
          next.hard.maxPriceCents !== undefined &&
          next.hard.minPriceCents > next.hard.maxPriceCents
        ) {
          delete next.hard.minPriceCents;
          delete next.hard.maxPriceCents;
        }
        break;
    }
  }

  switch (patch.refine) {
    case 'cheaper':
      if (spec.target === 'merchant') next.hard.priceRanges = [1, 2];
      else next.sort = [{ by: 'price', direction: 'asc' }];
      break;
    case 'open_now':
      next.hard.openNow = true;
      delete next.hard.at;
      break;
    case 'near':
      next.hard.near = true;
      break;
    case undefined:
      break;
  }

  return next;
}

export function usableQuerySpecClarification(
  clarification: NonNullable<AssistantQuerySpec['clarification']>,
  hasLocation: boolean,
): PlannedQuerySpecClarification | undefined {
  const options = clarification.options.filter(
    (value) => hasLocation || !(clarification.dimension === 'sort' && value === 'distance'),
  );
  return options.length >= 2 ? { dimension: clarification.dimension, options } : undefined;
}

/** Candidatos de memoria crudos del JSON de comprensión (RN-43); el servidor los valida aparte. */
export function extractRawMemoryCandidates(content: string | null): unknown {
  if (content === null || byteLength(content) > MAX_QUERY_SPEC_BYTES) return undefined;
  try {
    const parsed: unknown = JSON.parse(content);
    return isPlainRecord(parsed) ? parsed['memoryCandidates'] : undefined;
  } catch {
    return undefined;
  }
}

function extractRawField(content: string | null, field: string): unknown {
  if (content === null || byteLength(content) > MAX_QUERY_SPEC_BYTES) return undefined;
  try {
    const parsed: unknown = JSON.parse(content);
    return isPlainRecord(parsed) ? parsed[field] : undefined;
  } catch {
    return undefined;
  }
}

/** Datos libres crudos del JSON de comprensión (RN-43, #328); el servidor los valida aparte. */
export function extractRawFactCandidates(content: string | null): unknown {
  return extractRawField(content, 'factCandidates');
}

/** Referencias crudas de los datos que el modelo dice haber usado (RN-43, #328). */
export function extractRawFactsUsed(content: string | null): unknown {
  return extractRawField(content, 'factsUsed');
}
