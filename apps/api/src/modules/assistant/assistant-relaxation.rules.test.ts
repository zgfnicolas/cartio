import { assistantQuerySpecSchema, type AssistantQuerySpecInput } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import {
  MAX_RELAXATION_ATTEMPTS,
  nextRelaxation,
  relaxationTarget,
} from './assistant-relaxation.rules.ts';

function spec(input: Partial<AssistantQuerySpecInput>) {
  return assistantQuerySpecSchema.parse({ target: 'dish', ...input });
}

// Saca restricciones hasta que no quede ninguna y devuelve los códigos en el orden en que salieron.
function relaxAll(initial: ReturnType<typeof spec>) {
  const codes: string[] = [];
  let current = initial;
  for (let step = nextRelaxation(current); step; step = nextRelaxation(current)) {
    codes.push(step.code);
    current = step.spec;
  }
  return { codes, final: current };
}

describe('assistant-relaxation.rules', () => {
  it('rn30 en platos saca primero lo que menos importa y deja el tipo y la categoría para el final', () => {
    const { codes, final } = relaxAll(
      spec({
        hard: {
          paymentMethods: ['transfer'],
          services: ['wifi'],
          minScore: 4,
          openNow: true,
          near: true,
          maxDistanceMeters: 500,
          placeSlug: 'costanera',
          priceRanges: [1],
          maxPriceCents: 800_000,
          types: ['restaurant'],
          categories: ['Pizzas'],
        },
      }),
    );

    expect(codes).toEqual([
      'payment_methods',
      'services',
      'score',
      'open_now',
      'distance',
      'place',
      'price',
      'price',
      'type',
      'category',
    ]);
    expect(final.hard).toEqual({});
  });

  it('rn30 en comercios usa su propio orden, con espera y aspectos antes que el horario', () => {
    const { codes } = relaxAll(
      spec({
        target: 'merchant',
        hard: {
          maxWaitTime: 'under_10',
          minAspectScore: { aspect: 'ambience', min: 4 },
          openNow: true,
          maxSpendPerPersonCents: 1_000_000,
          occasion: 'family',
          hasReward: true,
          types: ['cafe'],
        },
      }),
    );

    expect(codes).toEqual([
      'wait_time',
      'aspect_score',
      'occasion',
      'reward',
      'open_now',
      'price',
      'type',
    ]);
  });

  it('rn30 en recompensas solo se afloja el tipo de comercio', () => {
    const { codes } = relaxAll(
      spec({ target: 'reward', hard: { types: ['bakery'], openNow: true, services: ['wifi'] } }),
    );

    expect(codes).toEqual(['type']);
  });

  it('rn30 nunca saca la dieta, las exclusiones ni los comercios nombrados', () => {
    const initial = spec({
      hard: { dietaryTags: ['vegan'], openNow: true },
      exclude: { dietaryTags: ['spicy'], types: ['fast_food'], terms: ['carne'] },
      entities: [{ kind: 'merchant', text: 'La Esquina' }],
    });

    const { codes, final } = relaxAll(initial);

    expect(codes).toEqual(['open_now']);
    expect(final.hard.dietaryTags).toEqual(['vegan']);
    expect(final.exclude).toEqual(initial.exclude);
    expect(final.entities).toEqual(initial.entities);
  });

  it('sacar la cercanía también saca el orden por distancia', () => {
    const step = nextRelaxation(
      spec({
        hard: { near: true },
        sort: [
          { by: 'distance', direction: 'asc' },
          { by: 'price', direction: 'asc' },
        ],
      }),
    );

    expect(step?.code).toBe('distance');
    expect(step?.spec.hard.near).toBeUndefined();
    expect(step?.spec.sort).toEqual([{ by: 'price', direction: 'asc' }]);
  });

  it('no relaja una restricción apagada ni modifica la especificación original', () => {
    const initial = spec({ hard: { openNow: false, hasReward: false } });

    expect(nextRelaxation(initial)).toBeUndefined();
    const withOpen = spec({ hard: { openNow: true } });
    nextRelaxation(withOpen);
    expect(withOpen.hard.openNow).toBe(true);
  });

  it('rn30 las búsquedas puntuales no se relajan', () => {
    for (const target of ['review_insight', 'merchant_info', 'compare', 'out_of_scope'] as const) {
      const candidate = spec({ target, hard: { openNow: true } });
      expect(relaxationTarget(candidate)).toBeUndefined();
      expect(nextRelaxation(candidate)).toBeUndefined();
    }
  });

  it('rn31 el tope de intentos es de tres', () => {
    expect(MAX_RELAXATION_ATTEMPTS).toBe(3);
  });
});

describe('scope mine en la relajación (#334, RN-30)', () => {
  it('rn30 ninguna relajación saca scope mine, ni siquiera hasta quedarse sin restricciones', () => {
    const { codes, final } = relaxAll(
      spec({
        target: 'dish',
        hard: {
          scope: 'mine',
          openNow: true,
          near: true,
          types: ['cafe'],
          services: ['wifi'],
          maxPriceCents: 5000,
        },
      }),
    );

    expect(codes.length).toBeGreaterThan(0);
    expect(final.hard.scope).toBe('mine');
  });

  it('rn30 conserva scope mine en cada paso de comercios', () => {
    let current = spec({
      target: 'merchant',
      hard: { scope: 'mine', openNow: true, services: ['wifi'], hasReward: true },
    });
    for (let step = nextRelaxation(current); step; step = nextRelaxation(current)) {
      expect(step.spec.hard.scope).toBe('mine');
      current = step.spec;
    }
  });

  it('rn30 las recompensas propias (my_stamps) no tienen nada para aflojar', () => {
    const mine = spec({ target: 'reward', hard: { scope: 'mine', types: ['cafe'] } });

    expect(relaxationTarget(mine)).toBeUndefined();
    expect(nextRelaxation(mine)).toBeUndefined();
    expect(relaxationTarget(spec({ target: 'reward', hard: { types: ['cafe'] } }))).toBe('reward');
  });
});
