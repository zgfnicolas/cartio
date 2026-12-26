import { describe, expect, it } from 'vitest';

import { formatSessionDate, sessionDeviceName } from './format-session';

describe('formatSessionDate', () => {
  it('rn40 muestra la fecha y la hora de Argentina', () => {
    expect(formatSessionDate('2026-12-26T02:30:00.000Z')).toBe('25/12, 23:30');
  });
});

describe('sessionDeviceName', () => {
  it.each([
    [{ browser: 'Chrome', os: 'Windows' }, 'Chrome en Windows'],
    [{ browser: 'Firefox', os: null }, 'Firefox'],
    [{ browser: null, os: 'Android' }, 'Android'],
    [{ browser: null, os: null }, 'Dispositivo sin identificar'],
  ])('nombra %j como "%s"', (session, name) => {
    expect(sessionDeviceName(session)).toBe(name);
  });
});
