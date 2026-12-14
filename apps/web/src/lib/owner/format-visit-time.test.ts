import { describe, expect, it } from 'vitest';
import { visitTime } from './format-visit-time';

describe('hora de una visita', () => {
  // En Argentina (UTC−3) el día cambia a las 03:00 UTC.
  const now = new Date('2026-12-14T03:30:00.000Z');

  it.each([
    ['2026-12-14T03:05:00.000Z', '00:05', false],
    ['2026-12-14T02:59:00.000Z', '23:59', true],
    ['2026-12-13T12:41:00.000Z', '09:41', true],
  ])('rn40 lee %s como %s, ayer: %s', (iso, time, yesterday) => {
    expect(visitTime(iso, now)).toEqual({ time, yesterday });
  });
});
