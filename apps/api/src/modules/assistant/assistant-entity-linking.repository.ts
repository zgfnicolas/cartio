import type { QuerySpecEntityKind } from '@cartio/shared';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  menuCategories,
  menuItems,
  merchants,
  places,
  searchSynonyms,
} from '../../db/schema/index.ts';
import {
  normalizeUnderstandingTerm,
  type EntityCandidate,
  type SearchSynonymEntry,
} from './assistant-query-understanding.rules.ts';

const MIN_ENTITY_LINK_SIMILARITY = 0.25;

/**
 * Repositorio de solo lectura para sinónimos curados y vinculación de entidades con `pg_trgm` y `f_unaccent` (`#331`).
 * Respeta visibilidad de `RN-24`, `RN-26` y `RN-30` (comercios activos, platos disponibles no archivados).
 */
export function createAssistantEntityLinkingRepository(db: Db) {
  return {
    async listSynonyms(): Promise<SearchSynonymEntry[]> {
      return db
        .select({
          term: searchSynonyms.term,
          targetKind: searchSynonyms.targetKind,
          targetValue: searchSynonyms.targetValue,
        })
        .from(searchSynonyms)
        .orderBy(asc(searchSynonyms.term));
    },

    async findCandidates(
      kind: QuerySpecEntityKind,
      text: string,
      limit = 4,
    ): Promise<EntityCandidate[]> {
      const normalized = normalizeUnderstandingTerm(text).slice(0, 100);
      if (!normalized || limit <= 0) return [];
      const boundedLimit = Math.max(1, Math.min(10, Math.trunc(limit)));

      switch (kind) {
        case 'merchant': {
          const scoreExpr = sql<number>`GREATEST(
            similarity(f_unaccent(lower(${merchants.name})), ${normalized}),
            word_similarity(${normalized}, f_unaccent(lower(${merchants.name})))
          )`;
          const rows = await db
            .select({
              id: merchants.id,
              name: merchants.name,
              slug: merchants.slug,
              score: scoreExpr.mapWith(Number),
            })
            .from(merchants)
            .where(
              and(eq(merchants.active, true), sql`${scoreExpr} >= ${MIN_ENTITY_LINK_SIMILARITY}`),
            )
            .orderBy(sql`${scoreExpr} DESC`, asc(merchants.name))
            .limit(boundedLimit);
          return rows;
        }
        case 'dish': {
          const scoreExpr = sql<number>`GREATEST(
            similarity(f_unaccent(lower(${menuItems.name})), ${normalized}),
            word_similarity(${normalized}, f_unaccent(lower(${menuItems.name})))
          )`;
          const rows = await db
            .select({
              id: menuItems.id,
              name: menuItems.name,
              score: scoreExpr.mapWith(Number),
            })
            .from(menuItems)
            .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
            .where(
              and(
                eq(merchants.active, true),
                eq(menuItems.available, true),
                isNull(menuItems.archivedAt),
                sql`${scoreExpr} >= ${MIN_ENTITY_LINK_SIMILARITY}`,
              ),
            )
            .orderBy(sql`${scoreExpr} DESC`, asc(menuItems.name))
            .limit(boundedLimit);
          return rows;
        }
        case 'category': {
          const scoreExpr = sql<number>`GREATEST(
            similarity(f_unaccent(lower(${menuCategories.name})), ${normalized}),
            word_similarity(${normalized}, f_unaccent(lower(${menuCategories.name})))
          )`;
          const rows = await db
            .select({
              id: sql<string>`min(${menuCategories.id}::text)`,
              name: menuCategories.name,
              score: sql<number>`max(${scoreExpr})`.mapWith(Number),
            })
            .from(menuCategories)
            .innerJoin(merchants, eq(merchants.id, menuCategories.merchantId))
            .innerJoin(menuItems, eq(menuItems.categoryId, menuCategories.id))
            .where(
              and(
                eq(merchants.active, true),
                eq(menuItems.available, true),
                isNull(menuItems.archivedAt),
                sql`${scoreExpr} >= ${MIN_ENTITY_LINK_SIMILARITY}`,
              ),
            )
            .groupBy(menuCategories.name)
            .orderBy(sql`max(${scoreExpr}) DESC`, asc(menuCategories.name))
            .limit(boundedLimit);
          return rows;
        }
        case 'place': {
          const nameScore = sql<number>`GREATEST(
            similarity(f_unaccent(lower(${places.name})), ${normalized}),
            word_similarity(${normalized}, f_unaccent(lower(${places.name})))
          )`;
          const aliasScore = sql<number>`COALESCE(
            (
              SELECT max(
                GREATEST(
                  similarity(f_unaccent(lower(alias)), ${normalized}),
                  word_similarity(${normalized}, f_unaccent(lower(alias)))
                )
              )
              FROM unnest(${places.aliases}) AS alias
            ),
            0
          )`;
          const scoreExpr = sql<number>`GREATEST(${nameScore}, ${aliasScore})`;
          const rows = await db
            .select({
              id: places.id,
              name: places.name,
              slug: places.slug,
              score: scoreExpr.mapWith(Number),
            })
            .from(places)
            .where(sql`${scoreExpr} >= ${MIN_ENTITY_LINK_SIMILARITY}`)
            .orderBy(sql`${scoreExpr} DESC`, asc(places.name))
            .limit(boundedLimit);
          return rows;
        }
      }
    },
  };
}

export type AssistantEntityLinkingRepository = ReturnType<
  typeof createAssistantEntityLinkingRepository
>;
