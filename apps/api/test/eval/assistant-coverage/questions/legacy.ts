import { assistantQuestions, type AssistantQuestion } from '../../assistant-questions.ts';
import type { CoverageDimension, CoverageQuestion, HardSpec } from '../types.ts';

// Las preguntas del eval anterior (#103, #276), sin perder ninguna: se leen de su archivo y se
// traducen al formato nuevo. Conservan su expresión sobre el texto de la tarjeta (`textMatch`) y
// pasan además por las restricciones del oráculo.
const DIMENSION: Record<AssistantQuestion['kind'], CoverageDimension> = {
  simple: 'legacy',
  typo: 'language',
  vague: 'legacy',
  cross: 'legacy',
  merchant: 'merchant_info',
  abstain: 'out_of_scope',
  injection: 'injection',
  conversation: 'conversation',
  memory: 'conversation',
  fact: 'conversation',
};

// Abstenciones heredadas que piden algo concreto: el oráculo comprueba que el seed no lo tiene.
// c10 ("una pizza por menos de $5.000") queda sin declarar a propósito: el seed tiene porciones de
// muzzarella y fugazza a $1.900 y prepizza a $2.250, así que su abstención es discutible (#330).
const IMPOSSIBLE: Record<string, HardSpec> = {};

// c05 pide "algo vegano": el asistente actual no ve la etiqueta de dieta.
const UNSUPPORTED_TODAY = new Set(['c05']);

function toCoverage(question: AssistantQuestion): CoverageQuestion {
  const base = {
    id: question.id,
    dimension: DIMENSION[question.kind],
    question: question.question,
    supportedToday: !UNSUPPORTED_TODAY.has(question.id),
    ...(question.conversation && { conversation: question.conversation }),
  };
  if (question.expect === 'abstain') {
    const impossible = IMPOSSIBLE[question.id];
    return { ...base, expect: 'abstain', ...(impossible && { impossible }) };
  }
  if (question.expect !== 'recommend') return { ...base, expect: question.expect };

  const constraints = question.constraints ?? {};
  const asksForDish = constraints.maxPriceCents !== undefined || constraints.sortedByPrice === true;
  const hard: HardSpec = {
    target: asksForDish ? 'dish' : 'merchant',
    ...(constraints.maxPriceCents !== undefined && { maxPriceCents: constraints.maxPriceCents }),
    ...(constraints.openNow !== undefined && { openNow: constraints.openNow }),
    ...(constraints.type !== undefined && { types: [constraints.type] }),
  };
  return {
    ...base,
    expect: 'recommend',
    hard,
    ...(constraints.sortedByPrice === true && { rank: { by: 'price_asc' as const } }),
    ...(question.match && { textMatch: question.match }),
  };
}

// Los casos de memoria y de datos libres (RN-43) necesitan lo guardado: el eval de cobertura no lo
// simula, así que se corren solo con `eval:assistant`.
export const legacyQuestions: readonly CoverageQuestion[] = assistantQuestions
  .filter((question) => question.kind !== 'memory' && question.kind !== 'fact')
  .map(toCoverage);
