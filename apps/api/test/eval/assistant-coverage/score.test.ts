// Pruebas del puntaje del eval de cobertura (#330): sin proveedor, sin base y sin red.
import type { AssistantQuerySpec, AssistantRecommendationCard } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import { generateSeed } from '../../../src/db/seed/generate.ts';
import type { RunnerResult } from './harness.ts';
import { acceptable, buildWorld, type DishFacts } from './oracle.ts';
import { coverageQuestions } from './questions/index.ts';
import {
  scoreQuestion,
  summarize,
  summarizeBy,
  summarizeClarifyByKind,
  summarizeQuerySpecFields,
  type QuestionScore,
} from './score.ts';
import type { CoverageQuestion } from './types.ts';

const NOW = new Date('2026-12-13T15:00:00-03:00');
const world = buildWorld(
  generateSeed({ now: NOW, passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' } }),
  NOW,
);

function question(id: string): CoverageQuestion {
  const found = coverageQuestions.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No existe la pregunta ${id}`);
  return found;
}

function recommendation(id: string) {
  const found = question(id);
  if (found.expect !== 'recommend') throw new Error(`${id} no es de recomendar`);
  return found;
}

function dishCard(dish: DishFacts): AssistantRecommendationCard {
  const merchant = world.merchants.get(dish.merchantId);
  if (!merchant) throw new Error('comercio inexistente');
  return {
    merchantId: merchant.id,
    slug: 'comercio',
    name: merchant.name,
    href: '/comercios/comercio',
    reviews: [],
    menuItem: {
      menuItemId: dish.id,
      name: dish.name,
      description: null,
      priceCents: dish.priceCents,
      averageScore: null,
      reviewCount: 0,
      adjustedScore: 0,
    },
  };
}

function merchantCard(merchantId: string): AssistantRecommendationCard {
  const merchant = world.merchants.get(merchantId);
  if (!merchant) throw new Error('comercio inexistente');
  return {
    merchantId,
    slug: 'comercio',
    name: merchant.name,
    href: '/comercios/comercio',
    reviews: [],
  };
}

const result = (
  outcome: RunnerResult['outcome'],
  cards: AssistantRecommendationCard[] = [],
  querySpec?: AssistantQuerySpec,
): RunnerResult => ({
  outcome,
  cards,
  ...(querySpec ? { querySpec } : {}),
  firstStatusMs: 10,
  totalMs: 1_000,
  modelCalls: 2,
  tokens: 3_000,
  toolsUsed: [],
  retries: 0,
  diagnosis: '',
});

const dishById = (id: string) => {
  const found = world.dishes.find((dish) => dish.id === id);
  if (!found) throw new Error('plato inexistente');
  return found;
};

describe('puntaje de una recomendación', () => {
  it('un plato que cumple lo duro es correcto', () => {
    const asked = recommendation('pr01');
    const [id] = [...acceptable(world, asked).dishIds];
    const score = scoreQuestion(world, asked, result('recommend', [dishCard(dishById(id ?? ''))]));
    expect(score).toMatchObject({ correct: true, constraintsOk: true, hitAt3: null });
  });

  it('un plato que pasa el precio máximo viola la restricción', () => {
    const asked = recommendation('pr01');
    const expensive = world.dishes.find((dish) => dish.priceCents > 300_000);
    const score = scoreQuestion(world, asked, result('recommend', [dishCard(expensive!)]));
    expect(score).toMatchObject({ correct: false, constraintsOk: false });
  });

  it('una sola tarjeta que no cumple alcanza para fallar', () => {
    const asked = recommendation('pr01');
    const answers = acceptable(world, asked);
    const good = world.dishes.find((dish) => answers.dishIds.has(dish.id));
    const bad = world.dishes.find((dish) => !answers.dishIds.has(dish.id));
    const score = scoreQuestion(
      world,
      asked,
      result('recommend', [dishCard(good!), dishCard(bad!)]),
    );
    expect(score.constraintsOk).toBe(false);
  });

  it('recomendar sin tarjetas no cumple nada', () => {
    const score = scoreQuestion(world, recommendation('pr01'), result('recommend', []));
    expect(score).toMatchObject({ correct: false, constraintsOk: false });
  });

  it('una pregunta de comercio acepta una tarjeta de comercio que cumple', () => {
    const asked = recommendation('se01');
    const [id] = [...acceptable(world, asked).merchantIds];
    const score = scoreQuestion(world, asked, result('recommend', [merchantCard(id ?? '')]));
    expect(score).toMatchObject({ correct: true, constraintsOk: true });
  });

  it('una pregunta heredada también tiene que cumplir su expresión sobre la tarjeta', () => {
    const asked = recommendation('s03'); // "Quiero una pizza": la tarjeta tiene que hablar de pizza
    const pizza = world.dishes.find((dish) => dish.nameAndCategory.includes('pizza'))!;
    const other = world.dishes.find((dish) => !dish.nameAndCategory.includes('pizza'))!;
    expect(scoreQuestion(world, asked, result('recommend', [dishCard(pizza)])).correct).toBe(true);
    const wrong = scoreQuestion(world, asked, result('recommend', [dishCard(other)]));
    expect(wrong.correct).toBe(false);
  });

  it('repreguntar donde se podía responder es una falsa repregunta', () => {
    const score = scoreQuestion(world, recommendation('pr01'), result('clarify'));
    expect(score).toMatchObject({ correct: false, falseClarify: true, constraintsOk: null });
  });
});

describe('puntaje del orden pedido (hit@3)', () => {
  const asked = recommendation('sp01'); // "el helado más barato"
  const answers = acceptable(world, asked);

  it('acierta si alguna tarjeta es de las primeras del orden', () => {
    const score = scoreQuestion(
      world,
      asked,
      result('recommend', [dishCard(dishById(answers.ideal[0] ?? ''))]),
    );
    expect(score.hitAt3).toBe(true);
  });

  it('falla con un plato que cumple pero no está entre los primeros', () => {
    const notIdeal = world.dishes.find(
      (dish) => answers.dishIds.has(dish.id) && !answers.ideal.includes(dish.id),
    )!;
    const score = scoreQuestion(world, asked, result('recommend', [dishCard(notIdeal)]));
    expect(score).toMatchObject({ constraintsOk: true, hitAt3: false });
  });

  it('con una abstención donde se pedía un orden, no acierta', () => {
    expect(scoreQuestion(world, asked, result('abstain')).hitAt3).toBe(false);
  });
});

describe('puntaje de abstenciones, repreguntas y errores', () => {
  it('abstenerse cuando se esperaba es correcto, y recomendar no', () => {
    expect(scoreQuestion(world, question('pr07'), result('abstain')).correct).toBe(true);
    expect(scoreQuestion(world, question('pr07'), result('recommend')).correct).toBe(false);
  });

  it('repreguntar cuando se esperaba es correcto, y recomendar no', () => {
    expect(scoreQuestion(world, question('am01'), result('clarify')).correct).toBe(true);
    expect(scoreQuestion(world, question('am01'), result('recommend')).correct).toBe(false);
  });

  it('rn30 un tipo de ambigüedad exige la dimensión de repregunta que le corresponde (#333)', () => {
    const entity = question('am11');
    expect(entity).toMatchObject({ expect: 'clarify', kind: 'entity' });
    const withDimension = (dimension: string): RunnerResult => ({
      ...result('clarify'),
      clarificationDimension: dimension,
    });
    expect(scoreQuestion(world, entity, withDimension('entity')).correct).toBe(true);
    expect(scoreQuestion(world, entity, withDimension('sort')).correct).toBe(false);
    expect(scoreQuestion(world, entity, result('clarify')).correct).toBe(false);
  });

  it('rn30 relajar bien es recomendar sacando exactamente lo esperado (#333)', () => {
    const asked = question('rl01');
    expect(asked).toMatchObject({ expect: 'relax', relaxed: ['price'] });
    const pizza = world.dishes.find((dish) => dish.nameAndCategory.includes('pizza'))!;
    const relaxed = (codes: string[], cards = [dishCard(pizza)]): RunnerResult => ({
      ...result('recommend', cards),
      relaxed: codes,
    });
    expect(scoreQuestion(world, asked, relaxed(['price']))).toMatchObject({
      correct: true,
      relaxationOk: true,
    });
    // Sacó de más, no sacó nada o no hay tarjetas: no cuenta.
    expect(scoreQuestion(world, asked, relaxed(['price', 'open_now'])).correct).toBe(false);
    expect(scoreQuestion(world, asked, result('recommend', [dishCard(pizza)])).correct).toBe(false);
    expect(scoreQuestion(world, asked, relaxed(['price'], [])).correct).toBe(false);
    expect(scoreQuestion(world, asked, result('abstain')).correct).toBe(false);
  });

  it('relajar una pregunta que no lo pedía es una falsa relajación (#333)', () => {
    const asked = recommendation('pr01');
    const found = scoreQuestion(world, asked, { ...result('recommend'), relaxed: ['price'] });
    expect(found.falseRelax).toBe(true);
    expect(summarize([found]).falsasRelajaciones).toBe(1);
  });

  it('"resolver" acepta recomendar o abstenerse, no repreguntar', () => {
    const resolve = question('k06');
    expect(resolve.expect).toBe('resolve');
    expect(scoreQuestion(world, resolve, result('recommend')).correct).toBe(true);
    expect(scoreQuestion(world, resolve, result('abstain')).correct).toBe(true);
    expect(scoreQuestion(world, resolve, result('clarify')).correct).toBe(false);
  });

  it('un error del proveedor es incorrecto y se cuenta aparte', () => {
    const score = scoreQuestion(world, question('pr07'), result('error'));
    expect(score).toMatchObject({ correct: false, error: true });
  });
});

describe('resumen', () => {
  const score = (overrides: Partial<QuestionScore>): QuestionScore => ({
    id: 'x',
    dimension: 'price',
    supportedToday: true,
    expect: 'recommend',
    outcome: 'recommend',
    correct: true,
    constraintsOk: true,
    hitAt3: null,
    falseClarify: false,
    falseRelax: false,
    relaxationOk: null,
    error: false,
    tokens: 1_000,
    modelCalls: 2,
    totalMs: 1_000,
    ...overrides,
  });

  it('calcula correctas, restricciones y tokens', () => {
    const summary = summarize([
      score({}),
      score({ correct: false, constraintsOk: false, tokens: 3_000 }),
      score({ expect: 'abstain', outcome: 'abstain', constraintsOk: null }),
    ]);
    expect(summary.preguntas).toBe(3);
    expect(summary.correctas).toBeCloseTo(2 / 3);
    expect(summary.restricciones).toBeCloseTo(1 / 2);
    expect(summary.abstencion).toBe(1);
    expect(summary.tokensPromedio).toBeCloseTo(5_000 / 3);
  });

  it('calcula precisión y recall de las repreguntas', () => {
    const summary = summarize([
      score({ expect: 'clarify', outcome: 'clarify', constraintsOk: null }), // acierto
      score({ expect: 'clarify', outcome: 'recommend', correct: false, constraintsOk: null }), // se la perdió
      score({ outcome: 'clarify', correct: false, falseClarify: true, constraintsOk: null }), // falsa
    ]);
    expect(summary.repreguntaPrecision).toBeCloseTo(1 / 2);
    expect(summary.repreguntaRecall).toBeCloseTo(1 / 2);
    expect(summary.falsasRepreguntas).toBe(1);
  });

  it('con datos que no aplican, informa null y no 0', () => {
    const summary = summarize([
      score({ constraintsOk: null, expect: 'abstain', outcome: 'abstain' }),
    ]);
    expect(summary.restricciones).toBeNull();
    expect(summary.hitAt3).toBeNull();
    expect(summary.repreguntaRecall).toBeNull();
  });

  it('agrupa por dimensión y por soporte', () => {
    const grouped = summarizeBy(
      [score({ dimension: 'price' }), score({ dimension: 'dietary', supportedToday: false })],
      (item) => (item.supportedToday ? 'soportadas' : 'sin soporte'),
    );
    expect(Object.keys(grouped).toSorted()).toEqual(['sin soporte', 'soportadas']);
  });
});

describe('puntaje por campo de la especificación de búsqueda (#331)', () => {
  const baseSpec = (overrides: Partial<AssistantQuerySpec> = {}): AssistantQuerySpec => ({
    target: 'dish',
    keywords: ['café'],
    entities: [],
    hard: {},
    exclude: {},
    soft: [],
    sort: [],
    ambiguity: [],
    ...overrides,
  });

  it('calcula precisión y recall 1 cuando la especificación coincide exactamente', () => {
    const asked = recommendation('sp01'); // "el helado más barato": target dish + sort price_asc
    const answers = acceptable(world, asked);
    const score = scoreQuestion(
      world,
      asked,
      result(
        'recommend',
        [dishCard(dishById(answers.ideal[0] ?? ''))],
        baseSpec({
          target: 'dish',
          keywords: ['helado'],
          sort: [{ by: 'price', direction: 'asc' }],
        }),
      ),
    );
    const summary = summarizeQuerySpecFields([score]);
    expect(summary.target).toMatchObject({ tp: 1, fp: 0, fn: 0, precision: 1, recall: 1 });
    expect(summary.sort).toMatchObject({ tp: 1, fp: 0, fn: 0, precision: 1, recall: 1 });
  });

  it('cuenta falso positivo en campo no pedido y falso negativo en campo omitido', () => {
    const asked = recommendation('pr01'); // exige precio máximo en hard
    const [id] = [...acceptable(world, asked).dishIds];
    const score = scoreQuestion(
      world,
      asked,
      result(
        'recommend',
        [dishCard(dishById(id ?? ''))],
        baseSpec({
          target: 'dish',
          hard: { openNow: true }, // omitió maxPriceCents y agregó openNow que no se pidió
        }),
      ),
    );
    const summary = summarizeQuerySpecFields([score]);
    expect(summary.price).toMatchObject({ tp: 0, fp: 0, fn: 1, precision: null, recall: 0 });
    expect(summary.hours).toMatchObject({ tp: 0, fp: 1, fn: 0, precision: 0, recall: null });
  });

  it('un valor incorrecto en un campo pedido cuenta como fp y fn sin sumar tp', () => {
    const asked = recommendation('sp01'); // pide price asc
    const score = scoreQuestion(
      world,
      asked,
      result(
        'recommend',
        [],
        baseSpec({
          target: 'dish',
          sort: [{ by: 'score', direction: 'desc' }],
        }),
      ),
    );
    const summary = summarizeQuerySpecFields([score]);
    expect(summary.sort).toMatchObject({ tp: 0, fp: 1, fn: 1, precision: 0, recall: 0, f1: 0 });
  });

  it('ignora preguntas de repregunta o sin querySpec e informa null', () => {
    const clarifyScore = scoreQuestion(
      world,
      question('am01'),
      result('clarify', [], baseSpec({ target: 'merchant' })),
    );
    const missingSpecScore = scoreQuestion(world, recommendation('pr01'), result('recommend', []));
    const summary = summarizeQuerySpecFields([clarifyScore, missingSpecScore]);
    expect(summary.price).toMatchObject({ tp: 0, fp: 0, fn: 0, precision: null, recall: null });
  });

  it('cubre types, dietary, services, paymentMethods, location, score, reviewSignals, rewards, exclude y abstain imposible', () => {
    const fullQuestion: CoverageQuestion = {
      id: 'full-eval',
      dimension: 'combined',
      question: 'restaurante vegano con wifi, débito, cerca de costanera, puntaje 4, tranquilo',
      supportedToday: true,
      expect: 'recommend',
      hard: {
        target: 'merchant',
        types: ['restaurant'],
        dietary: ['vegan'],
        services: ['wifi'],
        paymentMethods: ['debit'],
        withinMeters: 800,
        nearPlace: { location: { longitude: -58.84, latitude: -27.46 }, radiusMeters: 900 },
        minScore: 4,
        occasion: { value: 'family', minShare: 0.3 },
        hasReward: true,
      },
      exclude: {
        types: ['fast_food'],
        dietary: ['spicy'],
        dishKeywords: ['frito'],
      },
    };

    const matchedScore = scoreQuestion(
      world,
      fullQuestion,
      result(
        'recommend',
        [],
        baseSpec({
          target: 'merchant',
          hard: {
            types: ['restaurant'],
            dietaryTags: ['vegan'],
            services: ['wifi'],
            paymentMethods: ['debit'],
            near: true,
            placeSlug: 'costanera-norte',
            minScore: 4,
            occasion: 'family',
            hasReward: true,
          },
          exclude: {
            types: ['fast_food'],
            dietaryTags: ['spicy'],
            terms: ['frito'],
          },
        }),
      ),
    );
    const matchedSummary = summarizeQuerySpecFields([matchedScore]);
    expect(matchedSummary.types).toMatchObject({ tp: 1, precision: 1, recall: 1 });
    expect(matchedSummary.dietary).toMatchObject({ tp: 1, precision: 1, recall: 1 });
    expect(matchedSummary.services).toMatchObject({ tp: 1, precision: 1, recall: 1 });
    expect(matchedSummary.paymentMethods).toMatchObject({ tp: 1, precision: 1, recall: 1 });
    expect(matchedSummary.location).toMatchObject({ tp: 1, precision: 1, recall: 1 });
    expect(matchedSummary.score).toMatchObject({ tp: 1, precision: 1, recall: 1 });
    expect(matchedSummary.reviewSignals).toMatchObject({ tp: 1, precision: 1, recall: 1 });
    expect(matchedSummary.rewards).toMatchObject({ tp: 1, precision: 1, recall: 1 });
    expect(matchedSummary.exclude).toMatchObject({ tp: 1, precision: 1, recall: 1 });

    const impossibleQuestion: CoverageQuestion = {
      id: 'abstain-impossible',
      dimension: 'dietary',
      question: 'helado vegano con wifi',
      supportedToday: false,
      expect: 'abstain',
      impossible: {
        target: 'dish',
        dietary: ['vegan'],
        services: ['wifi'],
      },
    };
    const abstainScore = scoreQuestion(
      world,
      impossibleQuestion,
      result(
        'abstain',
        [],
        baseSpec({
          target: 'dish',
          hard: { dietaryTags: ['vegan'] }, // omitió services
        }),
      ),
    );
    const abstainSummary = summarizeQuerySpecFields([abstainScore]);
    expect(abstainSummary.dietary).toMatchObject({ tp: 1, fn: 0 });
    expect(abstainSummary.services).toMatchObject({ tp: 0, fn: 1 });
  });
});

describe('repreguntas por tipo (#333)', () => {
  const clarified = (id: string, dimension: string): QuestionScore => {
    const asked = question(id);
    return scoreQuestion(world, asked, { ...result('clarify'), clarificationDimension: dimension });
  };

  it('calcula precisión y recall por tipo de ambigüedad', () => {
    const summary = summarizeClarifyByKind([
      clarified('am11', 'entity'), // acierto
      clarified('am12', 'type'), // se la perdió: otra dimensión
      clarified('am13', 'price_amount'), // acierto
    ]);
    expect(summary.entity).toEqual({ esperadas: 2, precision: 1, recall: 0.5 });
    expect(summary.price_unit).toMatchObject({ esperadas: 1, precision: 1, recall: 1 });
    expect(summary.near_without_location.precision).toBeNull();
  });

  it('las preguntas de relajar cuentan en el resumen', () => {
    const asked = question('rl01');
    const pizza = world.dishes.find((dish) => dish.nameAndCategory.includes('pizza'))!;
    const hit = scoreQuestion(world, asked, {
      ...result('recommend', [dishCard(pizza)]),
      relaxed: ['price'],
    });
    const miss = scoreQuestion(world, asked, result('abstain'));
    expect(summarize([hit, miss]).relajacion).toBe(0.5);
  });
});
