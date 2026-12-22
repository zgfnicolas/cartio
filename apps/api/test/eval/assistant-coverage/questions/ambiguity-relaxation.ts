import { dish, merchant } from '../builders.ts';
import type { ClarifyKind, CoverageQuestion, HardSpec } from '../types.ts';
import type { AssistantRelaxedConstraint } from '@cartio/shared';

// Repreguntas por tipo de ambigüedad y relajación de restricciones (#333). El modelo propone la
// ambigüedad y el servidor la confirma: estas preguntas miden que repregunte lo que corresponde y
// solo eso (precisión y recall por tipo), y que lo imposible se resuelva sacando lo mínimo.

const clarify = (id: string, question: string, kind: ClarifyKind): CoverageQuestion => ({
  id,
  dimension: 'ambiguity',
  question,
  expect: 'clarify',
  kind,
  supportedToday: true,
});

export const ambiguityKindQuestions: readonly CoverageQuestion[] = [
  clarify('am11', 'quiero algo en la heladería', 'entity'),
  clarify('am12', 'una mesa en la panadería', 'entity'),
  clarify('am13', 'una milanesa por menos de 10', 'price_unit'),
  clarify('am14', 'un café por menos de 5', 'price_unit'),
  clarify('am15', 'un café cerca', 'near_without_location'),
  clarify('am16', 'la heladería más cercana', 'near_without_location'),
  clarify('am17', 'algo barato y caro a la vez', 'conflict'),
  clarify('am18', 'un restaurante barato pero elegante y caro', 'conflict'),
  clarify('am21', 'un helado en la heladería de la costanera', 'entity'),
  clarify('am22', 'una pizza por menos de 8', 'price_unit'),
  clarify('am23', 'una panadería cerca', 'near_without_location'),
  clarify('am24', 'algo muy barato pero de lujo', 'conflict'),
  clarify('am25', 'lo que pedí ayer', 'missing_context'),
  clarify('am19', 'lo mismo de antes pero más barato', 'missing_context'),
  clarify('am20', 'el otro lugar que me dijeron', 'missing_context'),
];

const relax = (
  id: string,
  question: string,
  impossible: HardSpec,
  relaxed: readonly AssistantRelaxedConstraint[],
): CoverageQuestion => ({
  id,
  dimension: 'relaxation',
  question,
  expect: 'relax',
  impossible,
  relaxed,
  supportedToday: true,
});

export const relaxationQuestions: readonly CoverageQuestion[] = [
  relax(
    'rl01',
    'una pizza por menos de $1.000',
    dish({ dishKeywords: ['pizza'], maxPriceCents: 100_000 }),
    ['price'],
  ),
  relax(
    'rl02',
    'una comida rápida abierta ahora',
    merchant({ types: ['fast_food'], openNow: true }),
    ['open_now'],
  ),
  relax('rl03', 'una panadería con 5 de puntaje', merchant({ types: ['bakery'], minScore: 5 }), [
    'score',
  ]),
  relax(
    'rl04',
    'una milanesa por menos de $500',
    dish({ dishKeywords: ['milanesa'], maxPriceCents: 50_000 }),
    ['price'],
  ),
  relax(
    'rl05',
    'una heladería abierta ahora con 5 de puntaje',
    merchant({ types: ['ice_cream_shop'], openNow: true, minScore: 5 }),
    ['score'],
  ),
];
