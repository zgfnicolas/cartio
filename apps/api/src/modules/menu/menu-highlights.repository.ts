import { MIN_REVIEWS_FOR_SCORE } from '@cartio/shared';
import { and, asc, desc, eq, isNull, lte, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuCategories, menuItems, merchants } from '../../db/schema/index.ts';
import {
  adjustedProductScore,
  catalogColumns,
  withMerchantDetails,
} from './menu-catalog.repository.ts';

export function createMenuHighlightsRepository(db: Pick<Db, 'select'>) {
  return {
    // RN-47: el tope por comercio se resuelve en la base, con ROW_NUMBER.
    async listHighlights(limit: number, perMerchant: number) {
      const hasScore = sql<boolean>`(${menuItems.reviewCount} >= ${MIN_REVIEWS_FOR_SCORE}::int)`;
      const ranked = db
        .select({
          itemId: sql<string>`${menuItems.id}`.as('item_id'),
          hasScore: hasScore.as('has_score'),
          adjustedScore: adjustedProductScore.as('adjusted_score'),
          position: sql<number>`ROW_NUMBER() OVER (
            PARTITION BY ${menuItems.merchantId}
            ORDER BY ${hasScore} DESC, ${adjustedProductScore} DESC, ${menuItems.id}
          )`.as('position'),
        })
        .from(menuItems)
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        // RN-24 y RN-47: comercios activos y platos disponibles sin archivar; RN-15 ordena.
        .where(
          and(
            eq(merchants.active, true),
            isNull(menuItems.archivedAt),
            eq(menuItems.available, true),
          ),
        )
        .as('ranked');

      const rows = await db
        .select(catalogColumns)
        .from(ranked)
        .innerJoin(menuItems, eq(menuItems.id, ranked.itemId))
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        .innerJoin(menuCategories, eq(menuCategories.id, menuItems.categoryId))
        .where(lte(ranked.position, perMerchant))
        .orderBy(desc(ranked.hasScore), desc(ranked.adjustedScore), asc(menuItems.id))
        .limit(limit);

      return withMerchantDetails(db, rows);
    },
  };
}

export type MenuHighlightsRepository = ReturnType<typeof createMenuHighlightsRepository>;
