import {
  mealTimeSchema,
  menuItemTagSchema,
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantTypeSchema,
  occasionSchema,
  reviewTagSchema,
  serviceModeSchema,
  waitTimeSchema,
} from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import { generateSeed } from '../generate.ts';
import { searchSynonyms } from './search-synonyms.ts';

const CLOSED_SCHEMAS = {
  menu_item_tag: menuItemTagSchema,
  merchant_type: merchantTypeSchema,
  service: merchantServiceSchema,
  payment_method: merchantPaymentMethodSchema,
  occasion: occasionSchema,
  meal_time: mealTimeSchema,
  service_mode: serviceModeSchema,
  wait_time: waitTimeSchema,
  review_tag: reviewTagSchema,
} as const;

describe('catálogo curado de sinónimos (#331)', () => {
  it('mantiene términos normalizados, únicos, dentro del largo permitido y con valores válidos', () => {
    expect(searchSynonyms.length).toBeGreaterThanOrEqual(30);
    const seenTerms = new Set<string>();

    for (const entry of searchSynonyms) {
      expect(entry.term.length).toBeGreaterThanOrEqual(1);
      expect(entry.term.length).toBeLessThanOrEqual(80);
      expect(entry.term).toBe(
        entry.term
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .toLowerCase()
          .trim(),
      );
      expect(seenTerms.has(entry.term), `término duplicado: ${entry.term}`).toBe(false);
      seenTerms.add(entry.term);

      expect(entry.targetValue.length).toBeGreaterThanOrEqual(1);
      expect(entry.targetValue.length).toBeLessThanOrEqual(80);

      if (entry.targetKind in CLOSED_SCHEMAS) {
        const schema = CLOSED_SCHEMAS[entry.targetKind as keyof typeof CLOSED_SCHEMAS];
        expect(
          schema.safeParse(entry.targetValue).success,
          `valor inválido ${entry.targetKind}:${entry.targetValue}`,
        ).toBe(true);
      }
    }
  });

  it('generateSeed genera filas de search_synonyms con ids deterministas únicos y categorías existentes', () => {
    const seed = generateSeed({
      now: new Date('2026-12-22T12:00:00.000Z'),
      passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' },
    });

    expect(seed.searchSynonyms).toHaveLength(searchSynonyms.length);
    const ids = new Set(seed.searchSynonyms.map((row) => row.id));
    expect(ids.size).toBe(searchSynonyms.length);

    const seedCategoryNames = new Set(seed.categories.map((category) => category.name));
    for (const entry of searchSynonyms) {
      if (entry.targetKind === 'menu_category') {
        expect(
          seedCategoryNames.has(entry.targetValue),
          `categoría inexistente en el seed: ${entry.targetValue}`,
        ).toBe(true);
      }
    }
  });
});
