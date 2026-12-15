import { describe, expect, it } from 'vitest';
import { rankMerchantsByText } from './merchants-assistant.rules.ts';

const merchant = (merchantId: string, adjustedScore: number, distanceMeters?: number) => ({
  merchantId,
  adjustedScore,
  ...(distanceMeters !== undefined && { distanceMeters }),
});

describe('rankMerchantsByText', () => {
  it('rn15 un comercio que coincide por palabras y por trigramas gana aunque tenga peor puntaje', () => {
    const exacto = merchant('exacto', 3.2);
    const ranked = rankMerchantsByText({
      primary: [exacto],
      fuzzy: [exacto, merchant('parecido', 4.9)],
    });

    expect(ranked.map((row) => row.merchantId)).toEqual(['exacto', 'parecido']);
  });

  it('rn15 con la misma relevancia desempata el puntaje ajustado y después la cercanía', () => {
    // Cada uno es primero en un ranking distinto: suman lo mismo.
    const porPuntaje = rankMerchantsByText({
      primary: [merchant('a-peor', 3.5)],
      fuzzy: [merchant('b-mejor', 4.6)],
    });
    const porCercania = rankMerchantsByText({
      primary: [merchant('a-lejos', 4, 900)],
      fuzzy: [merchant('b-cerca', 4, 100)],
    });

    expect(porPuntaje.map((row) => row.merchantId)).toEqual(['b-mejor', 'a-peor']);
    expect(porCercania.map((row) => row.merchantId)).toEqual(['b-cerca', 'a-lejos']);
  });

  it('devuelve cada comercio una sola vez', () => {
    const repetido = merchant('x', 4);
    const ranked = rankMerchantsByText({ primary: [repetido], fuzzy: [repetido] });

    expect(ranked).toHaveLength(1);
  });

  it('sin candidatos no devuelve nada', () => {
    expect(rankMerchantsByText({ primary: [], fuzzy: [] })).toEqual([]);
  });
});
