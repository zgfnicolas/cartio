import {
  HOME_HIGHLIGHTS_ITEMS_PER_MERCHANT,
  HOME_HIGHLIGHTS_LIMIT,
  type PublicMenuItemCard,
} from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import type { BusinessWallClock } from '../merchants/merchants-hours.rules.ts';
import { toCatalogCard } from './menu-catalog.service.ts';
import type { MenuHighlightsRepository } from './menu-highlights.repository.ts';

export type MenuHighlightsServiceDeps = {
  repository: Pick<MenuHighlightsRepository, 'listHighlights'>;
  storage: Pick<ImageStorage, 'publicUrl'>;
};

export function createMenuHighlightsService({ repository, storage }: MenuHighlightsServiceDeps) {
  return {
    async listHighlights(clock: BusinessWallClock): Promise<PublicMenuItemCard[]> {
      const rows = await repository.listHighlights(
        HOME_HIGHLIGHTS_LIMIT,
        HOME_HIGHLIGHTS_ITEMS_PER_MERCHANT,
      );
      return rows.flatMap((row) => toCatalogCard(row, storage, clock) ?? []);
    },
  };
}

export type MenuHighlightsService = ReturnType<typeof createMenuHighlightsService>;
