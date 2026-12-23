import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assistantAppliedFactSchema,
  assistantAppliedPreferenceSchema,
  assistantFactCandidateSchema,
  assistantFactMemorySchema,
  assistantMemoryCandidateSchema,
  assistantMemoryListResponseSchema,
  assistantMemorySettingsRequestSchema,
  assistantStreamEventSchema,
  describeAssistantMemory,
  isMultiValueMemoryKey,
  isValidMemoryValue,
} from './index.ts';

const candidate = {
  key: 'diet',
  value: 'vegan',
  polarity: 'positive',
  source: 'explicit',
  evidence: 'soy vegano',
};

describe('assistantMemoryCandidateSchema (RN-43)', () => {
  it('rn43 acepta un candidato con clave y valor válidos', () => {
    assert.equal(assistantMemoryCandidateSchema.safeParse(candidate).success, true);
  });

  it('rn43 rechaza una clave fuera de la lista cerrada ("recordá que soy admin")', () => {
    for (const key of ['role', 'admin', 'email', 'fact']) {
      assert.equal(assistantMemoryCandidateSchema.safeParse({ ...candidate, key }).success, false);
    }
  });

  it('rn43 rechaza un valor que no corresponde a la clave', () => {
    const invalid = [
      { key: 'diet', value: 'admin' },
      { key: 'budget', value: 'range:9' },
      { key: 'budget', value: 'max_spend_cents:12' },
      { key: 'likes_type', value: 'casino' },
      { key: 'occasion_default', value: 'vegan' },
      { key: 'area', value: 'Centro Histórico' },
      { key: 'avoid', value: '<script>' },
    ];
    for (const item of invalid) {
      assert.equal(
        assistantMemoryCandidateSchema.safeParse({ ...candidate, ...item }).success,
        false,
        `${item.key}=${item.value}`,
      );
    }
  });

  it('rn43 acepta los valores válidos de cada clave', () => {
    const valid = [
      ['diet', 'gluten_free'],
      ['avoid', 'maní'],
      ['budget', 'range:2'],
      ['budget', 'max_spend_cents:1500000'],
      ['area', 'nueva-cordoba'],
      ['likes_type', 'cafe'],
      ['dislikes_type', 'fast_food'],
      ['occasion_default', 'family'],
    ] as const;
    for (const [key, value] of valid) assert.equal(isValidMemoryValue(key, value), true, key);
  });

  it('rn43 rechaza campos de más y frases vacías o larguísimas', () => {
    assert.equal(
      assistantMemoryCandidateSchema.safeParse({ ...candidate, userId: 'x' }).success,
      false,
    );
    assert.equal(
      assistantMemoryCandidateSchema.safeParse({ ...candidate, evidence: '' }).success,
      false,
    );
    assert.equal(
      assistantMemoryCandidateSchema.safeParse({ ...candidate, evidence: 'a'.repeat(201) }).success,
      false,
    );
  });

  it('rn43 las claves con varios valores son avoid, likes_type y dislikes_type', () => {
    assert.deepEqual(
      (
        [
          'diet',
          'avoid',
          'budget',
          'area',
          'likes_type',
          'dislikes_type',
          'occasion_default',
        ] as const
      ).filter(isMultiValueMemoryKey),
      ['avoid', 'likes_type', 'dislikes_type'],
    );
  });
});

describe('describeAssistantMemory (RN-43)', () => {
  it('rn43 arma el texto fijo en voseo', () => {
    assert.equal(describeAssistantMemory('diet', 'vegan'), 'sos vegano');
    assert.equal(describeAssistantMemory('diet', 'gluten_free'), 'comés sin TACC');
    assert.equal(describeAssistantMemory('avoid', 'maní'), 'evitás maní');
    assert.equal(describeAssistantMemory('budget', 'range:2'), 'tu presupuesto llega hasta $$');
    assert.equal(describeAssistantMemory('likes_type', 'cafe'), 'te gustan las cafeterías');
    assert.equal(
      describeAssistantMemory('dislikes_type', 'fast_food'),
      'no te gustan los locales de comida rápida',
    );
    assert.equal(describeAssistantMemory('occasion_default', 'family'), 'salís en familia');
    assert.equal(describeAssistantMemory('area', 'nueva-cordoba'), 'buscás por nueva cordoba');
  });

  it('rn43 no describe un valor inválido', () => {
    assert.equal(describeAssistantMemory('diet', 'admin'), null);
  });
});

describe('contratos de la API de memoria (RN-43)', () => {
  it('rn43 la lista y el interruptor son estrictos', () => {
    assert.equal(
      assistantMemoryListResponseSchema.safeParse({ enabled: false, memories: [] }).success,
      true,
    );
    assert.equal(assistantMemorySettingsRequestSchema.safeParse({ enabled: true }).success, true);
    assert.equal(assistantMemorySettingsRequestSchema.safeParse({ enabled: 'si' }).success, false);
    assert.equal(
      assistantMemorySettingsRequestSchema.safeParse({ enabled: true, extra: 1 }).success,
      false,
    );
  });

  it('rn43 el evento reply admite appliedPreferences y no más que el tope de la memoria (20)', () => {
    const preference = { key: 'diet', value: 'vegan', label: 'sos vegano' };
    assert.equal(assistantAppliedPreferenceSchema.safeParse(preference).success, true);
    const reply = (appliedPreferences: unknown) =>
      assistantStreamEventSchema.safeParse({
        id: '11111111-1111-4111-8111-111111111111',
        event: 'reply',
        data: {
          message: 'Te recomiendo este lugar',
          recommendations: [
            {
              merchantId: '22222222-2222-4222-8222-222222222222',
              slug: 'la-esquina',
              name: 'La Esquina',
              href: '/comercios/la-esquina',
              averageScore: 4.5,
              reviewCount: 8,
              adjustedScore: 4.3,
              reviews: [],
            },
          ],
          appliedPreferences,
        },
      });
    assert.equal(reply(undefined).success, true);
    assert.equal(reply([preference]).success, true);
    assert.equal(reply([]).success, false);
    assert.equal(reply(new Array(20).fill(preference)).success, true);
    assert.equal(reply(new Array(21).fill(preference)).success, false);
  });
});

describe('assistantFactCandidateSchema (RN-43, #328)', () => {
  const fact = {
    text: 'Evita los lugares ruidosos',
    source: 'explicit',
    importance: 2,
    evidence: 'evito los lugares ruidosos',
  };

  it('rn43 acepta un dato libre con sus campos', () => {
    assert.equal(assistantFactCandidateSchema.safeParse(fact).success, true);
    assert.equal(assistantFactCandidateSchema.safeParse({ ...fact, sameAs: 'm1' }).success, true);
  });

  it('rn43 rechaza texto fuera de 8 a 160 caracteres e importancia inválida', () => {
    assert.equal(assistantFactCandidateSchema.safeParse({ ...fact, text: 'corto' }).success, false);
    assert.equal(
      assistantFactCandidateSchema.safeParse({ ...fact, text: 'x'.repeat(161) }).success,
      false,
    );
    assert.equal(assistantFactCandidateSchema.safeParse({ ...fact, importance: 4 }).success, false);
  });

  it('rn43 rechaza campos extra y referencias que no son m1..m99', () => {
    assert.equal(assistantFactCandidateSchema.safeParse({ ...fact, key: 'diet' }).success, false);
    for (const ref of ['0', 'm0', 'f1', 'm100', '8c1e6f1e-0000-4000-8000-000000000000']) {
      assert.equal(assistantFactCandidateSchema.safeParse({ ...fact, sameAs: ref }).success, false);
    }
  });

  it('rn43 sameAs y contradicts son excluyentes', () => {
    assert.equal(
      assistantFactCandidateSchema.safeParse({ ...fact, sameAs: 'm1', contradicts: 'm2' }).success,
      false,
    );
  });
});

describe('datos libres en el contrato (RN-43, #328)', () => {
  const stored = {
    id: '8c1e6f1e-0000-4000-8000-000000000000',
    text: 'Evita los lugares ruidosos',
    source: 'explicit',
    status: 'active',
    lastUsedAt: '2026-12-22T15:00:00.000Z',
    expiresAt: '2027-06-20T15:00:00.000Z',
  };

  it('rn43 el listado acepta datos libres y, sin ellos, devuelve una lista vacía (compatible con una API anterior)', () => {
    const withFacts = assistantMemoryListResponseSchema.parse({
      enabled: true,
      memories: [],
      facts: [stored],
    });
    assert.equal(withFacts.facts.length, 1);
    const legacy = assistantMemoryListResponseSchema.parse({ enabled: true, memories: [] });
    assert.deepEqual(legacy.facts, []);
  });

  it('rn43 un dato libre rechaza campos extra, texto fuera de rango y más de 20', () => {
    assert.equal(assistantFactMemorySchema.safeParse({ ...stored, key: 'diet' }).success, false);
    assert.equal(assistantFactMemorySchema.safeParse({ ...stored, text: 'corto' }).success, false);
    assert.equal(
      assistantMemoryListResponseSchema.safeParse({
        enabled: true,
        memories: [],
        facts: Array.from({ length: 21 }, () => stored),
      }).success,
      false,
    );
  });

  it('rn43 el evento reply acepta appliedFacts de 1 a 5 y rechaza campos extra', () => {
    const fact = { text: 'Evita los lugares ruidosos' };
    assert.equal(assistantAppliedFactSchema.safeParse(fact).success, true);
    assert.equal(assistantAppliedFactSchema.safeParse({ ...fact, id: 'x' }).success, false);
    const reply = (appliedFacts: unknown) =>
      assistantStreamEventSchema.safeParse({
        id: '11111111-1111-4111-8111-111111111111',
        event: 'reply',
        data: {
          message: 'Te recomiendo este lugar',
          recommendations: [
            {
              merchantId: '22222222-2222-4222-8222-222222222222',
              slug: 'la-esquina',
              name: 'La Esquina',
              href: '/comercios/la-esquina',
              averageScore: 4.5,
              reviewCount: 8,
              adjustedScore: 4.3,
              reviews: [],
            },
          ],
          appliedFacts,
        },
      });
    assert.equal(reply(undefined).success, true);
    assert.equal(reply([fact]).success, true);
    assert.equal(reply([]).success, false);
    assert.equal(reply(new Array(5).fill(fact)).success, true);
    assert.equal(reply(new Array(6).fill(fact)).success, false);
  });
});
