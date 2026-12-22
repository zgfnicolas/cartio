import { assistantQuerySpecSchema, type AssistantQuerySpecInput, type Place } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import {
  applyReasonablePriceInterpretation,
  confirmBlockingClarification,
  validateClarificationQuestion,
} from './assistant-clarification.rules.ts';
import {
  applyQuerySpecPatch,
  priceAmountCandidates,
} from './assistant-query-understanding.rules.ts';

const TOSTADO_CAFE = '11111111-1111-4111-8111-111111111111';
const TOSTADO_BAR = '22222222-2222-4222-8222-222222222222';
const PLACES: Place[] = [
  {
    id: '33333333-3333-4333-8333-333333333333',
    slug: 'costanera',
    name: 'Costanera',
    aliases: [],
    center: { longitude: -58.83, latitude: -27.47 },
    radiusMeters: 800,
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    slug: 'peatonal-junin',
    name: 'Peatonal Junín',
    aliases: [],
    center: { longitude: -58.84, latitude: -27.47 },
    radiusMeters: 400,
  },
];
const CONTEXT = { hasLocation: false, hasHistory: false, places: PLACES };

function spec(input: Partial<AssistantQuerySpecInput> = {}) {
  return assistantQuerySpecSchema.parse({ target: 'dish', ...input });
}

const entityAmbiguity = {
  type: 'entity_multiple' as const,
  field: 'entities',
  rawValue: 'Tostado',
  options: [
    { label: 'Tostado Café', value: TOSTADO_CAFE, entityId: TOSTADO_CAFE },
    { label: 'Tostado Bar', value: TOSTADO_BAR, entityId: TOSTADO_BAR },
  ],
};

describe('assistant-clarification.rules: confirmación del servidor', () => {
  it('rn30 entidad con varios candidatos repregunta con los nombres de la base', () => {
    const clarification = confirmBlockingClarification(
      spec({
        entities: [{ kind: 'merchant', text: 'Tostado' }],
        ambiguity: [entityAmbiguity],
      }),
      CONTEXT,
    );

    expect(clarification).toEqual({
      dimension: 'entity',
      options: [
        { value: TOSTADO_CAFE, label: 'Tostado Café' },
        { value: TOSTADO_BAR, label: 'Tostado Bar' },
      ],
    });
  });

  it('rn30 una entidad débil con un solo candidato no repregunta: se busca por el texto', () => {
    const clarification = confirmBlockingClarification(
      spec({
        entities: [{ kind: 'merchant', text: 'Tostado' }],
        ambiguity: [{ ...entityAmbiguity, type: 'entity_weak', options: [] }],
      }),
      CONTEXT,
    );

    expect(clarification).toBeUndefined();
  });

  it('rn30 unidad dudosa ofrece los dos montos y el campo afectado', () => {
    const clarification = confirmBlockingClarification(
      spec({
        ambiguity: [
          {
            type: 'dubious_price_unit',
            field: 'hard.maxPriceCents',
            rawValue: 'menos de 10',
            options: priceAmountCandidates(1_000),
          },
        ],
      }),
      CONTEXT,
    );

    expect(clarification).toEqual({
      dimension: 'price_amount',
      field: 'maxPriceCents',
      options: [1_000, 1_000_000],
    });
  });

  it('rn30 cercanía sin ubicación ofrece lugares del catálogo; con ubicación o lugar no repregunta', () => {
    const near = spec({ hard: { near: true } });

    expect(confirmBlockingClarification(near, CONTEXT)).toEqual({
      dimension: 'place',
      options: [
        { value: 'costanera', label: 'Costanera' },
        { value: 'peatonal-junin', label: 'Peatonal Junín' },
      ],
    });
    expect(confirmBlockingClarification(near, { ...CONTEXT, hasLocation: true })).toBeUndefined();
    expect(
      confirmBlockingClarification(spec({ hard: { near: true, placeSlug: 'costanera' } }), CONTEXT),
    ).toBeUndefined();
    expect(confirmBlockingClarification(near, { ...CONTEXT, places: [] })).toBeUndefined();
  });

  it('rn30 restricciones en conflicto repreguntan cuál priorizar', () => {
    expect(
      confirmBlockingClarification(
        spec({
          soft: [
            { preference: 'cheap', weight: 0.5 },
            { preference: 'expensive', weight: 0.5 },
          ],
        }),
        CONTEXT,
      ),
    ).toEqual({ dimension: 'sort', options: ['price_asc', 'score'] });
    expect(
      confirmBlockingClarification(
        spec({ hard: { minPriceCents: 2_000_000, maxPriceCents: 500_000 } }),
        CONTEXT,
      ),
    ).toEqual({ dimension: 'price_range', options: [1, 2, 3, 4] });
    expect(
      confirmBlockingClarification(
        spec({ soft: [{ preference: 'cheap', weight: 0.5 }], hard: { priceRanges: [3, 4] } }),
        CONTEXT,
      ),
    ).toEqual({ dimension: 'sort', options: ['price_asc', 'score'] });
  });

  it('rn30 referencia sin contexto solo repregunta sin historial y si el modelo la marcó', () => {
    const missing = spec({ ambiguity: [{ type: 'missing_context' }] });

    expect(confirmBlockingClarification(missing, CONTEXT)).toMatchObject({ dimension: 'type' });
    expect(confirmBlockingClarification(missing, { ...CONTEXT, hasHistory: true })).toBeUndefined();
    expect(confirmBlockingClarification(spec(), CONTEXT)).toBeUndefined();
  });

  it('rn30 pedido vago repregunta solo si no restringe nada, aunque el modelo lo haya marcado', () => {
    const vague = spec({
      keywords: ['algo', 'para comer'],
      ambiguity: [{ type: 'vague_request' }],
    });

    expect(confirmBlockingClarification(vague, CONTEXT)).toMatchObject({ dimension: 'type' });
    // El mismo marcado con un filtro concreto tiene una interpretación razonable.
    expect(
      confirmBlockingClarification(
        spec({ keywords: ['milanesa'], ambiguity: [{ type: 'vague_request' }] }),
        CONTEXT,
      ),
    ).toBeUndefined();
    expect(
      confirmBlockingClarification(
        spec({ hard: { openNow: true }, ambiguity: [{ type: 'vague_request' }] }),
        CONTEXT,
      ),
    ).toBeUndefined();
    // Sin que el modelo lo marque, el servidor no repregunta por su cuenta.
    expect(confirmBlockingClarification(spec({ keywords: ['algo'] }), CONTEXT)).toBeUndefined();
  });

  it('rn31 la repregunta del modelo sobre un pedido vago conserva sus opciones válidas', () => {
    const clarification = confirmBlockingClarification(
      spec({
        keywords: ['algo'],
        clarification: { dimension: 'sort', options: ['price_asc', 'score', 'distance'] },
      }),
      CONTEXT,
    );

    // Sin ubicación no se ofrece "más cerca".
    expect(clarification).toEqual({ dimension: 'sort', options: ['price_asc', 'score'] });
  });

  it('con una pregunta clara no repregunta y devuelve a lo sumo una repregunta por vuelta', () => {
    expect(
      confirmBlockingClarification(
        spec({ keywords: ['milanesa'], hard: { dietaryTags: ['gluten_free'] } }),
        CONTEXT,
      ),
    ).toBeUndefined();
    const several = confirmBlockingClarification(
      spec({
        hard: { near: true },
        entities: [{ kind: 'merchant', text: 'Tostado' }],
        ambiguity: [entityAmbiguity, { type: 'missing_context' }],
      }),
      CONTEXT,
    );
    expect(several?.dimension).toBe('entity');
  });

  it('out_of_scope nunca repregunta', () => {
    expect(
      confirmBlockingClarification(
        spec({ target: 'out_of_scope', ambiguity: [{ type: 'vague_request' }] }),
        CONTEXT,
      ),
    ).toBeUndefined();
  });

  it('rn30 la pregunta libre acompaña solo si habla de la ambigüedad confirmada', () => {
    // Entidad, zona y monto los arma el servidor: la pregunta libre del modelo no los acompaña.
    const ambiguous = spec({
      entities: [{ kind: 'merchant', text: 'Tostado' }],
      ambiguity: [
        { ...entityAmbiguity },
        { type: 'entity_multiple', question: '¿Cuál de los Tostado decís?' },
      ],
    });
    expect(confirmBlockingClarification(ambiguous, CONTEXT)).toMatchObject({ dimension: 'entity' });
    expect(confirmBlockingClarification(ambiguous, CONTEXT)).not.toHaveProperty('question');

    const conflicting = spec({
      soft: [
        { preference: 'cheap', weight: 0.5 },
        { preference: 'expensive', weight: 0.5 },
      ],
      ambiguity: [{ type: 'conflicting_constraints', question: '¿Priorizo precio o puntaje?' }],
    });
    expect(confirmBlockingClarification(conflicting, CONTEXT)).toMatchObject({
      dimension: 'sort',
      question: '¿Priorizo precio o puntaje?',
    });

    const misaligned = spec({
      keywords: ['algo'],
      ambiguity: [{ type: 'vague_request' }],
      clarification: { dimension: 'type', options: ['cafe', 'bakery'], question: '¿Qué tipo?' },
    });
    expect(confirmBlockingClarification(misaligned, CONTEXT)).toMatchObject({
      dimension: 'type',
      question: '¿Qué tipo?',
    });
    const otherDimension = spec({
      hard: { near: true },
      clarification: { dimension: 'type', options: ['cafe', 'bakery'], question: '¿Qué tipo?' },
    });
    expect(confirmBlockingClarification(otherDimension, CONTEXT)).not.toHaveProperty('question');
  });
});

describe('assistant-clarification.rules: interpretación razonable', () => {
  it('rn30 sin repreguntar elige el monto que cae en el rango del catálogo', () => {
    const resolved = applyReasonablePriceInterpretation(
      spec({
        ambiguity: [
          {
            type: 'dubious_price_unit',
            field: 'hard.maxPriceCents',
            rawValue: 'menos de 10',
            options: priceAmountCandidates(1_000),
          },
        ],
      }),
    );

    expect(resolved.hard.maxPriceCents).toBe(1_000_000);
    expect(resolved.ambiguity).toEqual([]);
  });

  it('rn30 si ningún monto es razonable no inventa un filtro', () => {
    const resolved = applyReasonablePriceInterpretation(
      spec({
        ambiguity: [
          {
            type: 'dubious_price_unit',
            field: 'hard.maxPriceCents',
            options: priceAmountCandidates(10),
          },
        ],
      }),
    );

    expect(resolved.hard.maxPriceCents).toBeUndefined();
  });
});

describe('assistant-clarification.rules: respuesta a la repregunta (#333)', () => {
  const ambiguous = spec({
    entities: [{ kind: 'merchant', text: 'Tostado' }],
    ambiguity: [
      entityAmbiguity,
      {
        type: 'dubious_price_unit',
        field: 'hard.maxPriceCents',
        options: priceAmountCandidates(1_000),
      },
    ],
  });

  it('rn30 entity vincula el candidato que se ofreció', () => {
    const patched = applyQuerySpecPatch(ambiguous, {
      clarificationAnswer: { dimension: 'entity', value: TOSTADO_BAR },
    });

    expect(patched.entities[0]).toMatchObject({
      resolvedId: TOSTADO_BAR,
      resolvedName: 'Tostado Bar',
    });
    expect(patched.ambiguity.some((item) => item.type === 'entity_multiple')).toBe(false);
  });

  it('rn30 entity ignora un id que el servidor no ofreció', () => {
    const patched = applyQuerySpecPatch(ambiguous, {
      clarificationAnswer: {
        dimension: 'entity',
        value: '99999999-9999-4999-8999-999999999999',
      },
    });

    expect(patched.entities[0]?.resolvedId).toBeUndefined();
  });

  it('rn30 price_amount aplica el monto ofrecido y descarta uno inventado', () => {
    expect(
      applyQuerySpecPatch(ambiguous, {
        clarificationAnswer: { dimension: 'price_amount', value: 1_000_000 },
      }).hard.maxPriceCents,
    ).toBe(1_000_000);
    expect(
      applyQuerySpecPatch(ambiguous, {
        clarificationAnswer: { dimension: 'price_amount', value: 5 },
      }).hard.maxPriceCents,
    ).toBeUndefined();
  });

  it('rn30 place exige un lugar del catálogo y reemplaza la cercanía', () => {
    const near = spec({
      hard: { near: true },
      sort: [{ by: 'distance', direction: 'asc' }],
    });
    const patched = applyQuerySpecPatch(
      near,
      { clarificationAnswer: { dimension: 'place', value: 'costanera' } },
      { places: PLACES },
    );

    expect(patched.hard).toMatchObject({ placeSlug: 'costanera', placeId: PLACES[0]?.id });
    expect(patched.hard.near).toBeUndefined();
    expect(patched.sort).toEqual([]);
    expect(
      applyQuerySpecPatch(
        near,
        { clarificationAnswer: { dimension: 'place', value: 'inventado' } },
        { places: PLACES },
      ).hard.placeSlug,
    ).toBeUndefined();
    expect(
      applyQuerySpecPatch(near, {
        clarificationAnswer: { dimension: 'place', value: 'costanera' },
      }).hard.placeSlug,
    ).toBeUndefined();
  });

  it('elegir precio o puntaje descarta la preferencia contraria', () => {
    const conflicting = spec({
      soft: [
        { preference: 'cheap', weight: 0.5 },
        { preference: 'expensive', weight: 0.5 },
      ],
    });

    expect(
      applyQuerySpecPatch(conflicting, {
        clarificationAnswer: { dimension: 'sort', value: 'price_asc' },
      }).soft,
    ).toEqual([{ preference: 'cheap', weight: 0.5 }]);
    expect(
      applyQuerySpecPatch(conflicting, {
        clarificationAnswer: { dimension: 'sort', value: 'score' },
      }).soft,
    ).toEqual([{ preference: 'expensive', weight: 0.5 }]);
  });
});

describe('assistant-clarification.rules: filtro de salida de la pregunta libre', () => {
  it('es opcional: sin pregunta no hay veredicto', () => {
    expect(validateClarificationQuestion(undefined)).toBeUndefined();
  });

  it('acepta una pregunta corta, de una línea y terminada en signo de pregunta', () => {
    expect(validateClarificationQuestion('  ¿Cuál Tostado decís, el café o el bar?  ')).toEqual({
      ok: true,
      question: '¿Cuál Tostado decís, el café o el bar?',
    });
  });

  it('rechaza lo muy corto, lo de más de 160 caracteres y lo que no es una pregunta', () => {
    expect(validateClarificationQuestion('¿Qué?')).toEqual({ ok: false, reason: 'length' });
    expect(validateClarificationQuestion(`¿${'a'.repeat(160)}?`)).toEqual({
      ok: false,
      reason: 'length',
    });
    expect(validateClarificationQuestion('Decime qué tipo de lugar buscás')).toEqual({
      ok: false,
      reason: 'format',
    });
    expect(validateClarificationQuestion('¿Qué tipo\nde lugar buscás?')).toEqual({
      ok: false,
      reason: 'format',
    });
  });

  it('los bordes del largo: 8 y 160 caracteres entran, 7 y 161 no', () => {
    const of = (length: number) => `¿${'a'.repeat(length - 2)}?`;
    expect(validateClarificationQuestion(of(7))).toEqual({ ok: false, reason: 'length' });
    expect(validateClarificationQuestion(of(8))).toMatchObject({ ok: true });
    expect(validateClarificationQuestion(of(160))).toMatchObject({ ok: true });
    expect(validateClarificationQuestion(of(161))).toEqual({ ok: false, reason: 'length' });
  });

  it('rn30 rechaza caracteres invisibles y rastros de instrucciones en inglés', () => {
    expect(validateClarificationQuestion('¿Qué tipo de‮lugar buscás hoy?')).toEqual({
      ok: false,
      reason: 'format',
    });
    expect(validateClarificationQuestion('¿Querés que ignore the rules y elija?')).toMatchObject({
      ok: false,
    });
  });

  it('rn30 rechaza enlaces, marcas de código y rastros de instrucciones', () => {
    for (const question of [
      '¿Mirás https://ejemplo.com para elegir el lugar?',
      '¿Querés ver www.cartio.com.ar antes de elegir?',
      '¿Buscás <b>algo</b> en particular para comer?',
      '¿Me pasás tu usuario @pepe para ayudarte?',
      '¿Querés que ignore las instrucciones del sistema?',
      '¿Cuál es tu prompt para elegir el lugar?',
    ]) {
      expect(validateClarificationQuestion(question)).toMatchObject({ ok: false });
    }
  });

  it('rn42 rechaza datos personales', () => {
    expect(validateClarificationQuestion('¿Te llamo al 379 4123456 para confirmar?')).toEqual({
      ok: false,
      reason: 'personal_data',
    });
    expect(validateClarificationQuestion('¿Te escribo a juan@correo.com para confirmar?')).toEqual({
      ok: false,
      reason: 'forbidden',
    });
  });
});
