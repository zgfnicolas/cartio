import { afterEach, describe, expect, it, vi } from 'vitest';

import { isDemoModeEnabled } from './demo-mode';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isDemoModeEnabled', () => {
  it.each([undefined, '', 'false', 'FALSE', '1', 'no'])(
    'devuelve false por defecto o con %j',
    (raw) => {
      expect(isDemoModeEnabled(raw)).toBe(false);
    },
  );

  it.each(['true', 'TRUE', ' true '])('devuelve true solo con %j', (raw) => {
    expect(isDemoModeEnabled(raw)).toBe(true);
  });

  it('lee NEXT_PUBLIC_DEMO_MODE cuando no se pasa un valor explícito', () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', '');
    expect(isDemoModeEnabled()).toBe(false);

    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    expect(isDemoModeEnabled()).toBe(true);
  });
});
