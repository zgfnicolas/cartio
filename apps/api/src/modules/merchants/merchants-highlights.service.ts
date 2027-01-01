import {
  HOME_HIGHLIGHTS_LIMIT,
  merchantPriceRangeSchema,
  merchantTypeSchema,
  type MerchantCard,
} from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import type { BusinessWallClock } from './merchants-hours.rules.ts';
import type { MerchantHighlightsRepository } from './merchants-highlights.repository.ts';
import { toMerchantCard } from './merchants-listing.service.ts';

export type MerchantHighlightsServiceDeps = {
  repository: Pick<MerchantHighlightsRepository, 'listHighlights'>;
  storage: Pick<ImageStorage, 'publicUrl'>;
};

export function createMerchantHighlightsService({
  repository,
  storage,
}: MerchantHighlightsServiceDeps) {
  return {
    // RN-47: el reloj lo fija quien llama, para que comercios y platos usen el mismo instante.
    async listHighlights(clock: BusinessWallClock): Promise<MerchantCard[]> {
      const rows = await repository.listHighlights(HOME_HIGHLIGHTS_LIMIT);
      // Un tipo o rango fuera de catálogo descarta la fila, no toda la respuesta.
      return rows.flatMap((row) => {
        const type = merchantTypeSchema.safeParse(row.typeSlug);
        const priceRange = merchantPriceRangeSchema.safeParse(row.priceRange);
        if (!type.success || !priceRange.success) return [];
        const card = toMerchantCard(row, storage, clock);
        return [{ ...card, typeSlug: type.data, priceRange: priceRange.data }];
      });
    },
  };
}

export type MerchantHighlightsService = ReturnType<typeof createMerchantHighlightsService>;
