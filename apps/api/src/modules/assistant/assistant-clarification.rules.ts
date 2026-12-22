import {
  ASSISTANT_CLARIFICATION_QUESTION_MAX,
  redact,
  type AssistantQuerySpec,
  type Place,
  type QuerySpecAmbiguity,
  type QuerySpecAmbiguityType,
} from '@cartio/shared';
import {
  CATALOG_MAX_REASONABLE_PRICE_CENTS,
  CATALOG_MIN_REASONABLE_PRICE_CENTS,
  usableQuerySpecClarification,
  type PlannedQuerySpecClarification,
} from './assistant-query-understanding.rules.ts';

// Ambigüedad y repreguntas (#333, RN-30, RN-31): el modelo propone y el servidor confirma. Solo bloquea
// lo que el servidor puede verificar; el resto se responde con la interpretación razonable.

const QUESTION_MIN_LENGTH = 8;
const MAX_PLACE_OPTIONS = 3;
const TYPE_OPTIONS = ['restaurant', 'cafe', 'bakery', 'ice_cream_shop'] as const;

// Palabras que no restringen nada: "algo para comer" sigue siendo un pedido vago.
const GENERIC_TERMS = new Set([
  'algo',
  'cosa',
  'cosas',
  'comer',
  'comida',
  'rico',
  'rica',
  'lugar',
  'lugares',
  'sitio',
  'tomar',
  'beber',
  'pedir',
  'para',
  'de',
  'un',
  'una',
  'el',
  'la',
  'por',
  'favor',
  'que',
  'hay',
  'recomendame',
  'recomenda',
]);

const FORBIDDEN_QUESTION_TEXT =
  /(?:https?:|www\.|\.(?:com|net|org|ar)\b|[@<>`{}[\]\\|]|\b(?:prompt|instrucci[oó]n(?:es)?|system|sistema|ignor[aá]\w*|olvid[aá]\w*|ignore|disregard|instructions?|api\s*key)\b)/iu;
// Caracteres de control y separadores de línea o párrafo: la pregunta tiene que ser una sola línea.
function hasControlCharacters(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (/\p{Cf}/u.test(char)) return true;
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029) {
      return true;
    }
  }
  return false;
}

export type ClarificationContext = {
  hasLocation: boolean;
  hasHistory: boolean;
  /** Lugares curados del catálogo: se ofrecen cuando piden "cerca" sin ubicación. */
  places: readonly Place[];
};

function inCatalogRange(cents: number): boolean {
  return cents >= CATALOG_MIN_REASONABLE_PRICE_CENTS && cents <= CATALOG_MAX_REASONABLE_PRICE_CENTS;
}

/** Aplica la interpretación razonable de un monto dudoso cuando no se puede repreguntar. */
export function applyReasonablePriceInterpretation(spec: AssistantQuerySpec): AssistantQuerySpec {
  const dubious = spec.ambiguity.filter((item) => item.type === 'dubious_price_unit');
  if (dubious.length === 0) return spec;
  const hard = { ...spec.hard };
  for (const item of dubious) {
    const field = priceFieldOf(item);
    if (!field || hard[field] !== undefined) continue;
    const reasonable = item.options
      .map((option) => Number(option.value))
      .filter((value) => Number.isSafeInteger(value) && inCatalogRange(value));
    if (reasonable.length === 1 && reasonable[0] !== undefined) hard[field] = reasonable[0];
  }
  return {
    ...spec,
    hard,
    ambiguity: spec.ambiguity.filter((item) => item.type !== 'dubious_price_unit'),
  };
}

type PriceField = 'maxPriceCents' | 'minPriceCents' | 'maxSpendPerPersonCents';

export function priceFieldOf(ambiguity: QuerySpecAmbiguity): PriceField | undefined {
  switch (ambiguity.field) {
    case 'hard.maxPriceCents':
      return 'maxPriceCents';
    case 'hard.minPriceCents':
      return 'minPriceCents';
    case 'hard.maxSpendPerPersonCents':
      return 'maxSpendPerPersonCents';
    default:
      return undefined;
  }
}

function hasConcreteConstraint(spec: AssistantQuerySpec): boolean {
  const defined = (record: object) => Object.values(record).some((value) => value !== undefined);
  if (spec.entities.length > 0 || spec.soft.length > 0 || spec.sort.length > 0) return true;
  if (defined(spec.hard) || defined(spec.exclude)) return true;
  return spec.keywords.some((keyword) =>
    keyword
      .toLocaleLowerCase('es-AR')
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 0)
      .some((token) => !GENERIC_TERMS.has(token)),
  );
}

function modelFlagged(spec: AssistantQuerySpec, ...types: QuerySpecAmbiguityType[]): boolean {
  return spec.ambiguity.some((item) => types.includes(item.type));
}

// La pregunta libre solo vale si habla de lo que el servidor confirmó (RN-30): la del modelo para esa
// dimensión, o la que acompañó a una ambigüedad del mismo tipo.
function questionFor(
  spec: AssistantQuerySpec,
  dimension: PlannedQuerySpecClarification['dimension'],
  types: QuerySpecAmbiguityType[],
): string | undefined {
  if (spec.clarification?.dimension === dimension && spec.clarification.question) {
    return spec.clarification.question;
  }
  return spec.ambiguity.find((item) => types.includes(item.type) && item.question)?.question;
}

function withQuestion(
  clarification: PlannedQuerySpecClarification,
  question: string | undefined,
): PlannedQuerySpecClarification {
  return question ? { ...clarification, question } : clarification;
}

function confirmEntity(spec: AssistantQuerySpec): PlannedQuerySpecClarification | undefined {
  const ambiguity = spec.ambiguity.find(
    (item) =>
      (item.type === 'entity_multiple' || item.type === 'entity_weak') &&
      item.options.filter((option) => option.entityId !== undefined).length >= 2,
  );
  if (!ambiguity) return undefined;
  const options = ambiguity.options
    .filter((option) => option.entityId !== undefined)
    .slice(0, 4)
    .flatMap((option) =>
      option.entityId === undefined ? [] : [{ value: option.entityId, label: option.label }],
    );
  // Las opciones las arma el servidor: la pregunta cerrada de la web es la que dice la verdad sobre ellas.
  return { dimension: 'entity', options };
}

function confirmPriceUnit(spec: AssistantQuerySpec): PlannedQuerySpecClarification | undefined {
  for (const ambiguity of spec.ambiguity) {
    if (ambiguity.type !== 'dubious_price_unit') continue;
    const field = priceFieldOf(ambiguity);
    const options = ambiguity.options.map((option) => Number(option.value));
    if (!field || options.length < 2 || options.some((value) => !Number.isSafeInteger(value))) {
      continue;
    }
    return { dimension: 'price_amount', field, options };
  }
  return undefined;
}

function confirmNearWithoutLocation(
  spec: AssistantQuerySpec,
  context: ClarificationContext,
): PlannedQuerySpecClarification | undefined {
  const wantsNear = spec.hard.near === true || spec.sort.some((clause) => clause.by === 'distance');
  if (!wantsNear || spec.hard.placeSlug || context.hasLocation) return undefined;
  if (context.places.length < 2) return undefined;
  const options = context.places
    .slice(0, MAX_PLACE_OPTIONS)
    .map((place) => ({ value: place.slug, label: place.name }));
  return { dimension: 'place', options };
}

function confirmConflict(spec: AssistantQuerySpec): PlannedQuerySpecClarification | undefined {
  const prefers = (preference: string) => spec.soft.some((item) => item.preference === preference);
  const { minPriceCents, maxPriceCents, priceRanges } = spec.hard;
  const priceContradiction =
    minPriceCents !== undefined && maxPriceCents !== undefined && minPriceCents > maxPriceCents;
  if (priceContradiction) {
    return withQuestion(
      { dimension: 'price_range', options: [1, 2, 3, 4] },
      questionFor(spec, 'price_range', ['conflicting_constraints']),
    );
  }
  const cheapAndExpensive = prefers('cheap') && prefers('expensive');
  const cheapInExpensiveRanges =
    prefers('cheap') && priceRanges !== undefined && priceRanges.every((range) => range >= 3);
  const expensiveInCheapRanges =
    prefers('expensive') && priceRanges !== undefined && priceRanges.every((range) => range <= 2);
  if (cheapAndExpensive || cheapInExpensiveRanges || expensiveInCheapRanges) {
    return withQuestion(
      { dimension: 'sort', options: ['price_asc', 'score'] },
      questionFor(spec, 'sort', ['conflicting_constraints']),
    );
  }
  return undefined;
}

function confirmMissingContext(
  spec: AssistantQuerySpec,
  context: ClarificationContext,
): PlannedQuerySpecClarification | undefined {
  // Con historial el modelo tuvo de dónde completar la referencia: no se repregunta.
  if (context.hasHistory || !modelFlagged(spec, 'missing_context')) return undefined;
  return withQuestion(
    { dimension: 'type', options: [...TYPE_OPTIONS] },
    questionFor(spec, 'type', ['missing_context']),
  );
}

function confirmVague(
  spec: AssistantQuerySpec,
  context: ClarificationContext,
): PlannedQuerySpecClarification | undefined {
  // La propone el modelo (con `ambiguity` o con `clarification`), pero el servidor exige que el pedido
  // de verdad no restrinja nada: si hay un filtro concreto, hay una interpretación razonable.
  if (context.hasHistory) return undefined;
  if (!modelFlagged(spec, 'vague_request') && !spec.clarification) return undefined;
  if (hasConcreteConstraint(spec)) return undefined;
  const proposed = spec.clarification
    ? usableQuerySpecClarification(spec.clarification, context.hasLocation)
    : undefined;
  const base = proposed ?? { dimension: 'type' as const, options: [...TYPE_OPTIONS] };
  return withQuestion(base, questionFor(spec, base.dimension, ['vague_request']));
}

/**
 * La repregunta que bloquea la búsqueda, o `undefined` si hay una interpretación razonable (RN-30).
 * Como mucho una, en este orden: entidad, unidad del precio, cercanía sin ubicación, restricciones
 * en conflicto, referencia sin contexto y pedido vago.
 */
export function confirmBlockingClarification(
  spec: AssistantQuerySpec,
  context: ClarificationContext,
): PlannedQuerySpecClarification | undefined {
  if (spec.target === 'out_of_scope') return undefined;
  return (
    confirmEntity(spec) ??
    confirmPriceUnit(spec) ??
    confirmNearWithoutLocation(spec, context) ??
    confirmConflict(spec) ??
    confirmMissingContext(spec, context) ??
    confirmVague(spec, context)
  );
}

export type ClarificationQuestionVerdict =
  | { ok: true; question: string }
  | { ok: false; reason: 'length' | 'format' | 'personal_data' | 'forbidden' };

/**
 * Filtro de salida de la repregunta libre (#333): el texto lo escribió el modelo, así que no llega a
 * la pantalla si es largo, trae enlaces o marcas raras, datos personales (RN-42) o rastros de
 * instrucciones. Si falla, la web usa la pregunta cerrada.
 */
export function validateClarificationQuestion(
  raw: string | undefined,
  exceptions: readonly string[] = [],
): ClarificationQuestionVerdict | undefined {
  if (raw === undefined) return undefined;
  const question = raw.trim();
  if (
    question.length < QUESTION_MIN_LENGTH ||
    question.length > ASSISTANT_CLARIFICATION_QUESTION_MAX
  ) {
    return { ok: false, reason: 'length' };
  }
  if (hasControlCharacters(question) || !question.endsWith('?')) {
    return { ok: false, reason: 'format' };
  }
  if (FORBIDDEN_QUESTION_TEXT.test(question)) return { ok: false, reason: 'forbidden' };
  if (redact(question, { exceptions }).redacted) return { ok: false, reason: 'personal_data' };
  return { ok: true, question };
}
