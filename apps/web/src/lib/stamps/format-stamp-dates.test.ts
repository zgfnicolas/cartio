import { describe, expect, it } from 'vitest';

import {
  formatStampExpirationDate,
  formatVisitDateTime,
  hasReadyReward,
  sortStampCards,
  type StampCardItem,
} from './format-stamp-dates';

function makeCard(overrides: Partial<StampCardItem> = {}): StampCardItem {
  return {
    merchant: { id: '00000000-0000-4000-8000-000000000001', name: 'Cafetería Andén', active: true },
    balance: 3,
    nextExpirationAt: '2027-06-02T15:00:00.000Z',
    rewards: [
      {
        id: '00000000-0000-4000-8000-000000000011',
        name: 'Café con leche',
        stampCost: 8,
        stampsNeeded: 5,
      },
    ],
    ...overrides,
  };
}

describe('formatStampExpirationDate y formatVisitDateTime', () => {
  it('rn40 formatea el vencimiento en zona horaria de Argentina ante el cruce de medianoche UTC', () => {
    // 01:30 UTC del 12 de marzo es 22:30 del 11 de marzo en Argentina (UTC-3).
    const formatted = formatStampExpirationDate('2027-03-12T01:30:00.000Z');
    expect(formatted).toContain('11');
    expect(formatted).not.toContain('12');
    expect(formatStampExpirationDate('no-es-fecha')).toBe('no-es-fecha');
  });

  it('rn40 formatea fecha y hora de una visita en zona horaria de Argentina', () => {
    // 02:15 UTC del 5 de diciembre es 23:15 del 4 de diciembre en Argentina (UTC-3).
    const formatted = formatVisitDateTime('2026-12-05T02:15:00.000Z');
    expect(formatted).toContain('4');
    expect(formatted).toContain('23:15');
    expect(formatVisitDateTime('fecha-invalida')).toBe('fecha-invalida');
  });
});

describe('sortStampCards y hasReadyReward', () => {
  it('rn24 ordena primero activos con recompensa lista, luego en progreso, saldo 0 y desactivados conservando empates', () => {
    const inactiveReady = makeCard({
      merchant: { id: '00000000-0000-4000-8000-000000000001', name: 'A Inactivo', active: false },
      balance: 8,
      rewards: [
        {
          id: '00000000-0000-4000-8000-000000000011',
          name: 'Café',
          stampCost: 8,
          stampsNeeded: 0,
        },
      ],
    });
    const zeroBalance = makeCard({
      merchant: { id: '00000000-0000-4000-8000-000000000002', name: 'B Saldo cero', active: true },
      balance: 0,
      nextExpirationAt: null,
    });
    const inProgressFirst = makeCard({
      merchant: { id: '00000000-0000-4000-8000-000000000003', name: 'C En progreso', active: true },
      balance: 4,
    });
    const inProgressNoRewards = makeCard({
      merchant: {
        id: '00000000-0000-4000-8000-000000000005',
        name: 'D Sin recompensas',
        active: true,
      },
      balance: 2,
      rewards: [],
    });
    const ready = makeCard({
      merchant: { id: '00000000-0000-4000-8000-000000000004', name: 'E Listo', active: true },
      balance: 8,
      rewards: [
        {
          id: '00000000-0000-4000-8000-000000000012',
          name: 'Pizza muzzarella',
          stampCost: 10,
          stampsNeeded: 2,
        },
        {
          id: '00000000-0000-4000-8000-000000000013',
          name: 'Fainá',
          stampCost: 8,
          stampsNeeded: 0,
        },
      ],
    });

    expect(hasReadyReward(ready)).toBe(true);
    expect(hasReadyReward(inProgressFirst)).toBe(false);
    expect(hasReadyReward(inProgressNoRewards)).toBe(false);
    expect(hasReadyReward(inactiveReady)).toBe(false);

    const sorted = sortStampCards([
      inactiveReady,
      zeroBalance,
      inProgressFirst,
      inProgressNoRewards,
      ready,
    ]);
    expect(sorted.map((card) => card.merchant.name)).toEqual([
      'E Listo',
      'C En progreso',
      'D Sin recompensas',
      'B Saldo cero',
      'A Inactivo',
    ]);
  });
});
