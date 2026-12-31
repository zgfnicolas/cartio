import { describe, expect, it, vi } from 'vitest';
import { createHomeService } from './home.service.ts';

describe('createHomeService', () => {
  it('rn40 rn47 pide comercios y platos con la misma hora de Argentina', async () => {
    const merchants = { listHighlights: vi.fn().mockResolvedValue([]) };
    const menu = { listHighlights: vi.fn().mockResolvedValue([]) };
    // Lunes 01:30 UTC = domingo 22:30 en Argentina.
    const service = createHomeService({
      merchants,
      menu,
      now: () => new Date('2026-12-28T01:30:00.000Z'),
    });

    await expect(service.getHighlights()).resolves.toEqual({ merchants: [], menuItems: [] });
    const clock: unknown = merchants.listHighlights.mock.calls[0]?.[0];
    expect(clock).toMatchObject({ dayOfWeek: 0, minutes: 22 * 60 + 30 });
    expect(menu.listHighlights).toHaveBeenCalledWith(clock);
  });
});
