// Autoverificación del eval de cobertura (#330): no llama a ningún proveedor. Comprueba que cada
// pregunta se puede responder (o que no, si se espera abstención) con los datos del seed, y que el
// oráculo no da conjuntos triviales. Si el seed cambia y una pregunta queda sin respuesta, falla acá.
import { describe, expect, it } from 'vitest';
import { DEMO_CUSTOMER } from '../../../src/db/seed/catalog/people.ts';
import { generateSeed } from '../../../src/db/seed/generate.ts';
import { seedId } from '../../../src/db/seed/ids.ts';
import { acceptable, buildWorld, distanceMeters } from './oracle.ts';
import { coverageQuestions } from './questions/index.ts';
import { MIN_QUESTIONS_PER_DIMENSION, VARIABLE_DIMENSIONS } from './types.ts';

// Domingo 15:00 en Argentina: el mismo "ahora" que usa el eval del asistente.
const NOW = new Date('2026-12-13T15:00:00-03:00');
const seed = generateSeed({ now: NOW, passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' } });
const world = buildWorld(seed, NOW);

describe('preguntas del eval de cobertura', () => {
  it('tienen ids únicos', () => {
    const ids = coverageQuestions.map((question) => question.id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it(`cubren cada variable con al menos ${MIN_QUESTIONS_PER_DIMENSION} preguntas`, () => {
    const counts = Object.fromEntries(
      VARIABLE_DIMENSIONS.map((dimension) => [
        dimension,
        coverageQuestions.filter((question) => question.dimension === dimension).length,
      ]),
    );
    for (const dimension of VARIABLE_DIMENSIONS) {
      expect(counts[dimension], dimension).toBeGreaterThanOrEqual(MIN_QUESTIONS_PER_DIMENSION);
    }
  });

  it('la ubicación de cada pregunta de cercanía viene con el punto del cliente', () => {
    const missing = coverageQuestions.flatMap((question) =>
      question.expect === 'recommend' &&
      (question.hard.withinMeters !== undefined || question.rank?.by === 'distance') &&
      question.userLocation === undefined
        ? [question.id]
        : [],
    );
    expect(missing).toEqual([]);
  });

  describe('respuestas posibles según el seed', () => {
    const recommending = coverageQuestions.flatMap((question) =>
      question.expect === 'recommend' ? [question] : [],
    );

    it.each(recommending.map((question) => [question.id, question] as const))(
      '%s tiene al menos una respuesta aceptable y no es "todo el seed"',
      (_id, question) => {
        const result = acceptable(world, question);
        const sizes =
          question.hard.target === 'dish' ? result.dishIds.size : result.merchantIds.size;
        const total = question.hard.target === 'dish' ? world.dishes.length : world.merchants.size;
        expect(sizes, `"${question.question}" no tiene respuesta en el seed`).toBeGreaterThan(0);
        // Una pregunta que solo pide un orden ("el plato más caro") puede aceptar todo el seed.
        // (`textMatch` no cuenta: el oráculo no lo evalúa, solo se aplica a las tarjetas.)
        const restricts = Object.keys(question.hard).length > 1 || question.exclude !== undefined;
        if (restricts) expect(sizes, `"${question.question}" no filtra nada`).toBeLessThan(total);
        if (question.rank) expect(result.ideal.length).toBeGreaterThan(0);
      },
    );

    const impossible = coverageQuestions.flatMap((question) =>
      (question.expect === 'abstain' || question.expect === 'relax') && question.impossible
        ? [[question.id, question] as const]
        : [],
    );

    it('hay abstenciones con lo imposible declarado', () => {
      expect(impossible.length).toBeGreaterThan(0);
    });

    it.each(impossible)('%s: el seed no tiene nada que cumpla lo que pide', (_id, question) => {
      if (!question.impossible) return;
      const result = acceptable(world, { hard: question.impossible });
      expect(result.dishIds.size + result.merchantIds.size).toBe(0);
    });
  });

  it('el oráculo respeta el "abierto ahora" de domingo a las 15:00', () => {
    const open = acceptable(world, { hard: { target: 'merchant', openNow: true } });
    const names = [...open.merchantIds].map((id) => world.merchants.get(id)?.type);
    // Las 6 heladerías abren esa tarde; las de comida rápida del seed no.
    expect(names.filter((type) => type === 'ice_cream_shop')).toHaveLength(6);
    expect(names).not.toContain('fast_food');
  });

  it('la distancia es simétrica y cero entre el mismo punto', () => {
    const a = { latitude: -27.4691, longitude: -58.8306 };
    const b = { latitude: -27.4626, longitude: -58.8426 };
    expect(distanceMeters(a, a)).toBe(0);
    expect(distanceMeters(a, b)).toBeCloseTo(distanceMeters(b, a), 6);
    expect(distanceMeters(a, b)).toBeGreaterThan(1_000);
    expect(distanceMeters(a, b)).toBeLessThan(2_000);
  });
});

describe('datos del propio cliente de demo (#334, RN-06, RN-24)', () => {
  const ana = seedId(`user:${DEMO_CUSTOMER}`);
  const activeIds = new Set(world.merchants.keys());
  const merchantIds = (personal: 'mine' | 'with_stamps') =>
    acceptable(world, { hard: { target: 'merchant', personal } }).merchantIds;

  it('rn24 los favoritos y los sellos del oráculo son solo del cliente de demo y de comercios activos', () => {
    const expectedFavorites = seed.favorites
      .filter((row) => row.customerId === ana && activeIds.has(row.merchantId))
      .map((row) => row.merchantId);

    expect(world.customer.favoriteIds.size).toBeGreaterThan(0);
    expect(new Set(expectedFavorites)).toEqual(world.customer.favoriteIds);
    for (const id of [...world.customer.favoriteIds, ...world.customer.stampMerchantIds]) {
      expect(activeIds.has(id)).toBe(true);
    }
  });

  it('rn06 un comercio cuenta con sellos solo si tiene alguno vigente: sin canjear, sin vencer y sin anular', () => {
    const valid = new Set(
      seed.stamps
        .filter(
          (row) =>
            row.customerId === ana &&
            !row.redemptionId &&
            !row.voidedAt &&
            new Date(row.expiresAt) > world.now &&
            activeIds.has(row.merchantId),
        )
        .map((row) => row.merchantId),
    );

    expect(world.customer.stampMerchantIds.size).toBeGreaterThan(0);
    expect(world.customer.stampMerchantIds).toEqual(valid);
    expect(merchantIds('with_stamps')).toEqual(valid);
  });

  it('mine es la unión de favoritos y comercios con sellos, y se combina con los demás filtros', () => {
    const union = new Set([...world.customer.favoriteIds, ...world.customer.stampMerchantIds]);
    expect(merchantIds('mine')).toEqual(union);

    const cafes = acceptable(world, {
      hard: { target: 'merchant', personal: 'mine', types: ['cafe'] },
    }).merchantIds;
    for (const id of cafes) {
      expect(union.has(id)).toBe(true);
      expect(world.merchants.get(id)?.type).toBe('cafe');
    }
    expect(cafes.size).toBeLessThanOrEqual(union.size);
  });
});
