import type { HomeHighlightsResponse } from '@cartio/shared';
import type { MenuHighlightsService } from '../menu/menu-highlights.service.ts';
import type { MerchantHighlightsService } from '../merchants/merchants-highlights.service.ts';
import { wallClockAt } from '../merchants/merchants-hours.rules.ts';

export type HomeServiceDeps = {
  merchants: Pick<MerchantHighlightsService, 'listHighlights'>;
  menu: Pick<MenuHighlightsService, 'listHighlights'>;
  now?: () => Date;
  // El composition root pasa env.BUSINESS_TZ; el default simplifica los tests (RN-40).
  timeZone?: string;
};

export function createHomeService({
  merchants,
  menu,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: HomeServiceDeps) {
  return {
    async getHighlights(): Promise<HomeHighlightsResponse> {
      const clock = wallClockAt(now(), timeZone);
      const [highlightedMerchants, highlightedMenuItems] = await Promise.all([
        merchants.listHighlights(clock),
        menu.listHighlights(clock),
      ]);
      return { merchants: highlightedMerchants, menuItems: highlightedMenuItems };
    },
  };
}

export type HomeService = ReturnType<typeof createHomeService>;
