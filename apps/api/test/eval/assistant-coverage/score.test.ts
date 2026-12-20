// Pruebas del puntaje del eval de cobertura (#330): sin proveedor, sin base y sin red.
import type { AssistantRecommendationCard } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import { generateSeed } from '../../../src/db/seed/generate.ts';
import type { RunnerResult } from './harness.ts';
import { acceptable, buildWorld, type DishFacts } from './oracle.ts';
import { coverageQuestions } from './questions/index.ts';
import { scoreQuestion, summarize, summarizeBy, type QuestionScore } from './score.ts';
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
): RunnerResult => ({
  outcome,
  cards,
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
