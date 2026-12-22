import { createHash } from 'node:crypto';
import {
  REDACTION_VERSION,
  assistantQuerySpecSchema,
  containsPersonalData,
  type AssistantQuerySpec,
} from '@cartio/shared';
import { DEFAULT_QUERY_UNDERSTANDING_PROMPT } from './assistant-query-understanding.prompt.ts';

export const PLAN_CACHE_MAX_ENTRIES = 1_000;
export const PLAN_CACHE_TTL_DAYS = 30;
export const PLAN_CACHE_NEAREST_LIMIT = 5;
export const PLAN_CACHE_MAX_QUESTION_LENGTH = 500;
// Umbral coseno calibrado con `Xenova/multilingual-e5-small` (ver plan #326).
export const PLAN_CACHE_SIMILARITY_THRESHOLD = 0.935;

// Cualquier cambio al prompt o a las reglas de anonimización (RN-42) invalida el caché automáticamente.
export const PLAN_CACHE_PROMPT_VERSION = `spec-v1-r${REDACTION_VERSION}-${createHash('sha256')
  .update(DEFAULT_QUERY_UNDERSTANDING_PROMPT)
  .digest('hex')
  .slice(0, 16)}`;

export type PlanCacheEligibilityContext = {
  question: string;
  hasContextBlock: boolean;
  hasHistory: boolean;
  hasMemoriesApplied: boolean;
  hasPatch: boolean;
};

export type PlanCacheSemanticCandidate = {
  id: string;
  questionNormalized: string;
  spec: unknown;
  cosineDistance: number;
};

export type PlanCacheSemanticMatch = {
  id: string;
  questionNormalized: string;
  plan: AssistantQuerySpec;
  similarity: number;
};

type ModifierSignature = {
  negations: string;
  flags: string;
  numbers: string;
  days: string;
};

const MODIFIER_FLAG_PATTERNS: ReadonlyArray<[string, RegExp]> = [
  ['cheap', /\b(barat[oa]s?|economic[oa]s?|accesibles?)\b/u],
  ['expensive', /\b(car[oa]s?|lujo|premium|exclusiv[oa]s?)\b/u],
  ['best', /\b(mejor(?:es)?|top)\b/u],
  ['worst', /\b(peor(?:es)?)\b/u],
  ['less_than', /\b(menos de|hasta|maximo|menor)\b/u],
  ['more_than', /\b(mas de|desde|minimo|mayor|arriba de)\b/u],
  ['thousands', /\b(lucas?|mil|k)\b/u],
  ['gamba', /\bgambas?\b/u],
  ['open', /\babiert[oa]s?\b/u],
  ['closed', /\bcerrad[oa]s?\b/u],
  ['now', /\bahora\b/u],
  ['today', /\bhoy\b/u],
  ['weekend', /\b(finde|fin de semana)\b/u],
  ['morning', /\b(por la manana|a la manana|manana temprano|desayun[oa]r?)\b/u],
  ['noon', /\b(mediodia|almuerz[oa]s?|almorzar)\b/u],
  ['afternoon', /\b(tarde|meriendas?|merendar)\b/u],
  ['night', /\b(noche|cenas?|cenar|trasnoche|madrugada)\b/u],
  ['near', /\b(cerca|cercan[oa]s?)\b/u],
  ['far', /\blejos\b/u],
  ['vegan', /\bvegan[oa]s?\b/u],
  ['vegetarian', /\bvegetarian[oa]s?\b|\bveggie\b/u],
  ['gluten_free', /\bsin tacc\b|\bceliac[oa]s?\b|\bsin gluten\b/u],
  ['with_gluten', /\bcon tacc\b|\bcon gluten\b/u],
  ['lactose_free', /\bsin lactosa\b/u],
  ['spicy', /\bpicantes?\b/u],
  ['decaf', /\bdescafeinad[oa]s?\b/u],
  ['only', /\bsolo\b/u],
  ['delivery', /\bdelivery\b|\benvio\b/u],
  ['takeaway', /\bpara llevar\b|\btakeaway\b|\bretirar\b/u],
  ['outdoor_seating', /\b(afuera|patio|terraza|vereda|aire libre)\b/u],
  ['wifi', /\bwifi\b|\bwi fi\b/u],
  ['parking', /\bestacionamiento\b|\bcochera\b|\bparking\b/u],
  ['accessible', /\baccesible\b|\brampa\b/u],
  ['cash', /\befectivo\b/u],
  ['debit', /\bdebito\b/u],
  ['credit', /\bcredito\b/u],
  ['card', /\btarjeta\b/u],
  ['transfer', /\btransferencia\b|\bmp\b|\bmercado pago\b/u],
];

const WEEKDAY_PATTERN = /\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/gu;
const MORNING_PHRASE_PATTERN = /\b(por la manana|a la manana|manana temprano)\b/gu;

// Frases de ausencia ya capturadas como etiquetas positivas equivalentes (ej. "sin TACC" = "celíaco").
const NORMALIZED_DIETARY_NEGATIONS = /\b(sin tacc|sin gluten|sin lactosa)\b/gu;
const NEGATED_TERM_PATTERN =
  /\b(sin|no|nada|ni|excepto|libre|salvo|tampoco|nunca|evitar)\s+([\p{L}\p{N}$]+)/gu;
const STANDALONE_NEGATION_PATTERN = /\b(sin|no|nada|ni|excepto|salvo|tampoco|nunca|evitar)\b/gu;

/**
 * Normaliza la pregunta ya anonimizada para búsqueda exacta y cálculo de embedding (`RN-45`).
 * Quita tildes, mayúsculas y puntuación superflua conservando números, `$` y etiquetas `[...]`.
 */
export function normalizePlanCacheQuestion(question: string): string {
  const withoutThousandsDots = question
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    // Junta miles como "$10.000" -> "$10000" sin romper decimales cortos.
    .replace(/(?<=\d)[.,](?=\d{3}(?:\D|$))/gu, '');

  return withoutThousandsDots
    .replace(/[^\p{L}\p{N}$[\]\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function buildModifierSignature(normalized: string): ModifierSignature {
  const forNegations = normalized.replace(NORMALIZED_DIETARY_NEGATIONS, ' ');
  const negationTokens = new Set<string>();
  for (const match of forNegations.matchAll(NEGATED_TERM_PATTERN)) {
    if (match[1] && match[2]) negationTokens.add(`${match[1]}:${match[2]}`);
  }
  for (const match of forNegations.matchAll(STANDALONE_NEGATION_PATTERN)) {
    if (match[1]) negationTokens.add(match[1]);
  }

  const matchedFlags = MODIFIER_FLAG_PATTERNS.filter(([, pattern]) => pattern.test(normalized)).map(
    ([name]) => name,
  );
  // Evita confundir la franja "por la mañana" con el día siguiente ("mañana").
  if (/\bmanana\b/u.test(normalized.replace(MORNING_PHRASE_PATTERN, ' '))) {
    matchedFlags.push('tomorrow');
  }

  // Preserva el orden de números para no igualar horarios o rangos invertidos ("10:20" vs "20:10").
  const numbers = (normalized.match(/\d+/gu) ?? []).join(',');
  const days = [...new Set(normalized.match(WEEKDAY_PATTERN) ?? [])].sort().join(',');

  return {
    negations: [...negationTokens].sort().join(','),
    flags: matchedFlags.sort().join(','),
    numbers,
    days,
  };
}

/**
 * Guardia determinista de polaridad y modificadores críticos (`RN-45`).
 * Impide que pares con sentido opuesto ("café barato" vs "café caro", "con TACC" vs "sin TACC")
 * compartan plan aunque su similitud coseno sea alta.
 */
export function hasCompatibleCacheModifiers(
  incomingNormalized: string,
  cachedNormalized: string,
): boolean {
  const incoming = buildModifierSignature(incomingNormalized);
  const cached = buildModifierSignature(cachedNormalized);
  return (
    incoming.negations === cached.negations &&
    incoming.flags === cached.flags &&
    incoming.numbers === cached.numbers &&
    incoming.days === cached.days
  );
}

/**
 * Valida que la especificación cacheada cumpla el esquema, no pida repregunta ni tenga ambigüedad (`RN-45`),
 * no fije `out_of_scope` globalmente y no contenga datos personales en campos de texto (`RN-42`).
 */
export function parseCachedPlan(spec: unknown): AssistantQuerySpec | undefined {
  const parsed = assistantQuerySpecSchema.safeParse(spec);
  if (!parsed.success) return undefined;
  const plan = parsed.data;
  if (
    plan.clarification !== undefined ||
    plan.target === 'out_of_scope' ||
    plan.ambiguity.length > 0
  ) {
    return undefined;
  }
  if (plan.semantic && containsPersonalData(plan.semantic)) return undefined;
  if (plan.keywords.some((keyword) => containsPersonalData(keyword))) return undefined;
  if (
    plan.entities.some(
      (entity) =>
        containsPersonalData(entity.text) ||
        (entity.resolvedName !== undefined && containsPersonalData(entity.resolvedName)),
    )
  ) {
    return undefined;
  }
  if (plan.hard.categories?.some((category) => containsPersonalData(category))) return undefined;
  if (plan.exclude.categories?.some((category) => containsPersonalData(category))) return undefined;
  if (plan.exclude.terms?.some((term) => containsPersonalData(term))) return undefined;
  if (plan.exclude.merchantNames?.some((name) => containsPersonalData(name))) return undefined;
  return plan;
}

/** Solo lee el caché en preguntas independientes, sin contexto ni datos personales (`RN-42`, `RN-45`). */
export function isPlanCacheReadEligible(ctx: PlanCacheEligibilityContext): boolean {
  if (ctx.hasContextBlock || ctx.hasHistory || ctx.hasMemoriesApplied || ctx.hasPatch) {
    return false;
  }
  const normalized = normalizePlanCacheQuestion(ctx.question);
  if (normalized.length === 0 || normalized.length > PLAN_CACHE_MAX_QUESTION_LENGTH) {
    return false;
  }
  if (containsPersonalData(ctx.question)) {
    return false;
  }
  return true;
}

/** Solo guarda planes válidos, sin repregunta ni datos personales en el spec (`RN-42`, `RN-45`). */
export function isPlanCacheWriteEligible(
  ctx: PlanCacheEligibilityContext,
  plan: AssistantQuerySpec,
): boolean {
  return isPlanCacheReadEligible(ctx) && parseCachedPlan(plan) !== undefined;
}

export function planCacheCutoff(now: Date, ttlDays = PLAN_CACHE_TTL_DAYS): Date {
  return new Date(now.getTime() - ttlDays * 24 * 60 * 60 * 1_000);
}

/**
 * Selecciona el candidato semántico más cercano que supere el umbral calibrado,
 * respete la guardia de modificadores críticos y pase la validación del plan cacheado.
 */
export function selectSemanticCacheHit(
  incomingNormalized: string,
  candidates: readonly PlanCacheSemanticCandidate[],
  threshold = PLAN_CACHE_SIMILARITY_THRESHOLD,
): PlanCacheSemanticMatch | undefined {
  let best: PlanCacheSemanticMatch | undefined;

  for (const candidate of candidates) {
    if (!Number.isFinite(candidate.cosineDistance)) continue;
    const similarity = 1 - candidate.cosineDistance;
    if (similarity < threshold) continue;
    if (!hasCompatibleCacheModifiers(incomingNormalized, candidate.questionNormalized)) continue;

    const plan = parseCachedPlan(candidate.spec);
    if (!plan) continue;

    if (!best || similarity > best.similarity) {
      best = {
        id: candidate.id,
        questionNormalized: candidate.questionNormalized,
        plan,
        similarity,
      };
    }
  }

  return best;
}
