import { describe, expect, it } from 'vitest';
import { rankMerchantsByText, resolveOpenAtWeekMinute } from './merchants-assistant.rules.ts';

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

describe('resolveOpenAtWeekMinute', () => {
  const timeZone = 'America/Argentina/Buenos_Aires';
  // Domingo 13/12/2026, 15:00 en Argentina.
  const now = new Date('2026-12-13T18:00:00.000Z');

  it('sin momento ni "abierto ahora" no filtra', () => {
    expect(resolveOpenAtWeekMinute({ openNow: false, now, timeZone })).toBeUndefined();
  });

  it('rn41 "abierto ahora" usa el día y la hora de Argentina', () => {
    expect(resolveOpenAtWeekMinute({ openNow: true, now, timeZone })).toBe(0 * 1440 + 15 * 60);
  });

  it('rn40 cerca de la medianoche argentina el día no es el de UTC', () => {
    // Sábado 12/12 23:30 en Argentina = domingo 13/12 02:30 UTC.
    const lateSaturday = new Date('2026-12-13T02:30:00.000Z');
    expect(resolveOpenAtWeekMinute({ openNow: true, now: lateSaturday, timeZone })).toBe(
      6 * 1440 + 23 * 60 + 30,
    );
  });

  it('"el domingo a la noche" es un día de la semana con su hora', () => {
    expect(
      resolveOpenAtWeekMinute({ moment: { day: 0, time: '21:00' }, openNow: false, now, timeZone }),
    ).toBe(21 * 60);
  });

  it('"mañana" desde el sábado es domingo, y desde el domingo es lunes', () => {
    const saturday = new Date('2026-12-12T15:00:00.000Z');
    expect(
      resolveOpenAtWeekMinute({
        moment: { day: 'tomorrow', time: '13:00' },
        openNow: false,
        now: saturday,
        timeZone,
      }),
    ).toBe(0 * 1440 + 13 * 60);
    expect(
      resolveOpenAtWeekMinute({
        moment: { day: 'tomorrow', time: '13:00' },
        openNow: false,
        now,
        timeZone,
      }),
    ).toBe(1 * 1440 + 13 * 60);
  });

  it('el momento pedido manda sobre "abierto ahora"', () => {
    expect(
      resolveOpenAtWeekMinute({
        moment: { day: 'today', time: '09:00' },
        openNow: true,
        now,
        timeZone,
      }),
    ).toBe(9 * 60);
  });
});
