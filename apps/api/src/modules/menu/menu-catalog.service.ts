import {
  menuItemTagSchema,
  merchantPriceRangeSchema,
  merchantTypeSchema,
  toScoreSummary,
  type MenuItemCatalogQuery,
  type PublicMenuItemCard,
  type PublicMenuItemCatalogResponse,
} from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import {
  isOpenNow,
  wallClockAt,
  type BusinessWallClock,
} from '../merchants/merchants-hours.rules.ts';
import type { MenuCatalogRepository } from './menu-catalog.repository.ts';
import { decodeMenuCatalogCursor, encodeMenuCatalogCursor } from './menu-catalog.rules.ts';

function toPublicUrl(path: string | null, storage: Pick<ImageStorage, 'publicUrl'>): string | null {
  if (path === null) return null;
  try {
    return storage.publicUrl(path);
  } catch {
    return null;
  }
}

export type CatalogCardRow = Omit<
  Awaited<ReturnType<MenuCatalogRepository['listAvailable']>>[number],
  'adjustedScore'
>;

/** Arma la tarjeta pública de un plato; `null` si el comercio tiene datos fuera de catálogo. */
export function toCatalogCard(
  row: CatalogCardRow,
  storage: Pick<ImageStorage, 'publicUrl'>,
  clock: BusinessWallClock,
): PublicMenuItemCard | null {
  const parsedType = merchantTypeSchema.safeParse(row.merchantTypeSlug);
  const parsedPriceRange = merchantPriceRangeSchema.safeParse(row.merchantPriceRange);
  if (!parsedType.success || !parsedPriceRange.success) return null;

  const tags = row.tags.flatMap((tag) => {
    const parsedTag = menuItemTagSchema.safeParse(tag);
    return parsedTag.success ? [parsedTag.data] : [];
  });

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    priceCents: row.priceCents,
    photoUrl: toPublicUrl(row.photoPath, storage),
    tags,
    categoryName: row.categoryName,
    // RN-14: la Puntuación es visible desde 3 reseñas; antes figura como "Nuevo".
    ...toScoreSummary(row.scoreSum, row.reviewCount),
    merchant: {
      id: row.merchantId,
      slug: row.merchantSlug,
      name: row.merchantName,
      typeSlug: parsedType.data,
      address: row.merchantAddress,
      priceRange: parsedPriceRange.data,
      logoUrl: toPublicUrl(row.merchantLogoPath, storage),
      // RN-41: cálculo unificado con el filtro SQL de horarios.
      openNow: isOpenNow(row.openingHours, clock),
      featuredReward: row.featuredReward,
    },
  };
}

export type MenuCatalogServiceDeps = {
  repository: Pick<MenuCatalogRepository, 'listAvailable'>;
  storage: Pick<ImageStorage, 'publicUrl'>;
  now?: () => Date;
  // El composition root pasa env.BUSINESS_TZ; el default simplifica los tests (RN-40).
  timeZone?: string;
};

export function createMenuCatalogService({
  repository,
  storage,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: MenuCatalogServiceDeps) {
  return {
    async list(query: MenuItemCatalogQuery): Promise<PublicMenuItemCatalogResponse> {
      const cursor = query.cursor ? decodeMenuCatalogCursor(query.cursor, query.sort) : undefined;
      // RN-40: la hora actual y "abierto ahora" se calculan con la zona horaria del negocio.
      const clock = wallClockAt(now(), timeZone);
      const rows = await repository.listAvailable({
        q: query.q,
        merchantType: query.merchantType,
        tag: query.tag,
        maxPriceCents: query.maxPriceCents,
        openAtWeekMinute: query.openNow ? clock.dayOfWeek * 24 * 60 + clock.minutes : undefined,
        sort: query.sort,
        cursor,
        limit: query.limit,
      });

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const last = page.at(-1);

      const items = page.flatMap((row) => toCatalogCard(row, storage, clock) ?? []);

      return {
        items,
        nextCursor:
          hasMore && last
            ? encodeMenuCatalogCursor({
                sort: query.sort,
                adjustedScore: last.adjustedScore,
                priceCents: last.priceCents,
                id: last.id,
              })
            : null,
      };
    },
  };
}

export type MenuCatalogService = ReturnType<typeof createMenuCatalogService>;
