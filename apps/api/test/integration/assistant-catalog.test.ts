import { randomUUID } from 'node:crypto';
import { REDACTION_VERSION } from '@cartio/shared';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import {
  menuCategories,
  menuItems,
  merchants,
  places as placesTable,
  reviewMenuItems,
  reviews,
  rewards,
} from '../../src/db/schema/index.ts';
import { DEMO_MERCHANT_A, DEMO_MERCHANT_B } from '../../src/db/seed/catalog/merchants.ts';
import { ADMIN } from '../../src/db/seed/catalog/people.ts';
import { seedId } from '../../src/db/seed/ids.ts';
import { runSeed } from '../../src/db/seed/run-seed.ts';
import { createAssistantCatalogRepository } from '../../src/modules/assistant/assistant-catalog.repository.ts';
import { createAssistantCatalogService } from '../../src/modules/assistant/assistant-catalog.service.ts';

const NOW = new Date('2026-12-13T15:00:00-03:00');
const passwordHashes = { demo: 'hash-demo', admin: 'hash-admin' };

const db = createDb(inject('databaseUrl'));
const service = createAssistantCatalogService({
  repository: createAssistantCatalogRepository(db),
});

beforeAll(async () => {
  await runSeed(db, { now: NOW, passwordHashes });
});

afterAll(async () => {
  await db.$client.end();
});

describe('catálogo completo del agente sobre el seed (#325)', () => {
  it('expone insights de los 30 comercios activos, recompensas más baratas y vocabulario completo', async () => {
    const merchantA = seedId(`merchant:${DEMO_MERCHANT_A}`);
    const merchantB = seedId(`merchant:${DEMO_MERCHANT_B}`);
    const insights = await service.getMerchantInsights({ maxBytes: 128_000 });
    expect(insights.truncated).toBe(false);
    expect(insights.items).toHaveLength(30);

    const aurora = insights.items.find((item) => item.merchantId === merchantA);
    expect(aurora).toBeDefined();

    // Verifica que los agregados SQL de Café Aurora coincidan exactamente con las filas del seed.
    const expectedReviewAgg = (
      await db.execute(sql`
        SELECT
          COUNT(*)::int AS published_review_count,
          ROUND(AVG(food)::numeric, 2)::float8 AS food_avg,
          ROUND(AVG(service)::numeric, 2)::float8 AS service_avg,
          ROUND(AVG(ambience)::numeric, 2)::float8 AS ambience_avg,
          ROUND(AVG(cleanliness)::numeric, 2)::float8 AS cleanliness_avg,
          ROUND(AVG(value_for_money)::numeric, 2)::float8 AS value_for_money_avg,
          ROUND(
            AVG(CASE WHEN would_return THEN 1.0 ELSE 0.0 END)
              FILTER (WHERE would_return IS NOT NULL)::numeric,
            4
          )::float8 AS would_return_rate,
          ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY spend_per_person_cents))::int AS median_spend
        FROM reviews
        WHERE merchant_id = ${merchantA}
          AND status = 'published'
          AND deleted_at IS NULL
          AND redaction_version = ${REDACTION_VERSION}
          AND body_redacted IS NOT NULL
      `)
    ).rows[0];
    const expectedWait = (
      await db.execute(sql`
        SELECT wait_time::text AS wait_time
        FROM reviews
        WHERE merchant_id = ${merchantA}
          AND status = 'published'
          AND deleted_at IS NULL
          AND redaction_version = ${REDACTION_VERSION}
          AND body_redacted IS NOT NULL
          AND wait_time IS NOT NULL
        GROUP BY wait_time
        ORDER BY COUNT(*) DESC, wait_time ASC
        LIMIT 1
      `)
    ).rows[0];
    const expectedMenuAgg = (
      await db.execute(sql`
        SELECT
          MIN(price_cents)::int AS min_price,
          ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY price_cents))::int AS median_price,
          MAX(price_cents)::int AS max_price,
          COUNT(*) FILTER (WHERE 'gluten_free' = ANY(tags))::int AS gluten_free,
          COUNT(*) FILTER (WHERE 'vegan' = ANY(tags))::int AS vegan,
          COUNT(*) FILTER (WHERE 'vegetarian' = ANY(tags))::int AS vegetarian,
          COUNT(*) FILTER (WHERE 'spicy' = ANY(tags))::int AS spicy,
          COUNT(*) FILTER (WHERE 'lactose_free' = ANY(tags))::int AS lactose_free
        FROM menu_items
        WHERE merchant_id = ${merchantA}
          AND archived_at IS NULL
          AND available = true
      `)
    ).rows[0];

    expect(aurora?.publishedReviewCount).toBe(Number(expectedReviewAgg?.published_review_count));
    expect(aurora?.aspectAverages).toEqual({
      food: Number(expectedReviewAgg?.food_avg),
      service: Number(expectedReviewAgg?.service_avg),
      ambience: Number(expectedReviewAgg?.ambience_avg),
      cleanliness: Number(expectedReviewAgg?.cleanliness_avg),
      valueForMoney: Number(expectedReviewAgg?.value_for_money_avg),
    });
    expect(aurora?.wouldReturnRate).toBe(Number(expectedReviewAgg?.would_return_rate));
    expect(aurora?.medianSpendPerPersonCents).toBe(Number(expectedReviewAgg?.median_spend));
    expect(aurora?.typicalWaitTime).toBe(expectedWait?.wait_time);
    expect(aurora?.reviewTagStats.length).toBeGreaterThan(0);
    expect(aurora?.occasions.length).toBeGreaterThan(0);
    expect(aurora?.mealTimes.length).toBeGreaterThan(0);
    expect(aurora?.serviceModes.length).toBeGreaterThan(0);
    expect(aurora?.menuPrices).toEqual({
      minCents: Number(expectedMenuAgg?.min_price),
      medianCents: Number(expectedMenuAgg?.median_price),
      maxCents: Number(expectedMenuAgg?.max_price),
    });
    expect(aurora?.dietaryTagCounts).toEqual({
      gluten_free: Number(expectedMenuAgg?.gluten_free),
      vegan: Number(expectedMenuAgg?.vegan),
      vegetarian: Number(expectedMenuAgg?.vegetarian),
      spicy: Number(expectedMenuAgg?.spicy),
      lactose_free: Number(expectedMenuAgg?.lactose_free),
    });
    expect(aurora?.rewards.activeCount).toBe(2);
    expect(aurora?.rewards.cheapest?.stampCost).toBe(4);
    expect(aurora?.categories.length).toBeGreaterThan(0);

    const fogon = insights.items.find((item) => item.merchantId === merchantB);
    expect(fogon?.rewards.cheapest?.stampCost).toBe(6);

    const { items: places } = await service.listPlaces({ maxBytes: 64_000 });
    expect(places).toHaveLength(12);

    const { vocabulary } = await service.getVocabulary({ maxBytes: 64_000 });
    expect(vocabulary.places).toHaveLength(12);
    expect(vocabulary.menuCategories.length).toBeGreaterThan(0);
    expect(vocabulary.menuItemTags).toHaveLength(5);

    // Filtros vacíos y combinados en el repositorio.
    const emptyMerchants = await service.getMerchantInsights({ merchantIds: [] });
    expect(emptyMerchants.items).toEqual([]);
    const emptyItems = await service.getMenuItemInsights({ menuItemIds: [] });
    expect(emptyItems.items).toEqual([]);

    const asadoId = seedId(`item:${DEMO_MERCHANT_B}:asado-de-tira`);
    const singleFiltered = await service.getMenuItemInsights({
      merchantId: merchantB,
      menuItemIds: [asadoId, asadoId],
    });
    expect(singleFiltered.items).toHaveLength(1);
    expect(singleFiltered.items[0]?.menuItemId).toBe(asadoId);
  });

  it('rn15 y rn42 expone insights de platos con fórmula RN-15, recorte de 2 comentarios en orden y exclusión de ocultas, borradas o sin anonimizar', async () => {
    const merchantA = seedId(`merchant:${DEMO_MERCHANT_A}`);
    const merchantB = seedId(`merchant:${DEMO_MERCHANT_B}`);
    const asadoId = seedId(`item:${DEMO_MERCHANT_B}:asado-de-tira`);
    const result = await service.getMenuItemInsights({ merchantId: merchantB, maxBytes: 64_000 });
    const asado = result.items.find((item) => item.menuItemId === asadoId);

    expect(asado).toBeDefined();
    expect(asado?.reviewCount).toBeGreaterThanOrEqual(8);
    const [expectedAsadoRecommend] = (
      await db.execute(sql`
        SELECT ROUND(AVG(CASE WHEN rmi.recommends THEN 1.0 ELSE 0.0 END)::numeric, 4)::float8 AS recommend_rate
        FROM review_menu_items rmi
        JOIN reviews r ON r.id = rmi.review_id AND r.merchant_id = rmi.merchant_id
        WHERE rmi.menu_item_id = ${asadoId}
          AND r.status = 'published'
          AND r.deleted_at IS NULL
          AND r.redaction_version = ${REDACTION_VERSION}
          AND r.body_redacted IS NOT NULL
      `)
    ).rows;
    expect(asado?.recommendRate).toBe(Number(expectedAsadoRecommend?.recommend_rate));
    expect(asado?.recentCommentsRedacted.length).toBeLessThanOrEqual(2);

    // Paridad entre las vistas SQL manuales y las funciones con REDACTION_VERSION vigente.
    const merchantViewRows = await db.execute(
      sql`SELECT merchant_id, published_review_count, active_rewards_count FROM merchant_insights ORDER BY merchant_id`,
    );
    const merchantFnRows = await db.execute(
      sql`SELECT merchant_id, published_review_count, active_rewards_count FROM merchant_insights_for_redaction(${REDACTION_VERSION}::int) ORDER BY merchant_id`,
    );
    expect(merchantViewRows.rows).toEqual(merchantFnRows.rows);

    const itemViewRows = await db.execute(
      sql`SELECT menu_item_id, recommend_rate, recent_comments_redacted FROM menu_item_insights ORDER BY menu_item_id LIMIT 20`,
    );
    const itemFnRows = await db.execute(
      sql`SELECT menu_item_id, recommend_rate, recent_comments_redacted FROM menu_item_insights_for_redaction(${REDACTION_VERSION}::int) ORDER BY menu_item_id LIMIT 20`,
    );
    expect(itemViewRows.rows).toEqual(itemFnRows.rows);

    const [priorRow] = await db
      .select({
        scoreSum: sql<number>`COALESCE(SUM(${menuItems.scoreSum}), 0)::int`,
        reviewCount: sql<number>`COALESCE(SUM(${menuItems.reviewCount}), 0)::int`,
      })
      .from(menuItems);
    const c = priorRow && priorRow.reviewCount > 0 ? priorRow.scoreSum / priorRow.reviewCount : 0;
    const expectedAdjustedScore =
      ((asado?.scoreSum ?? 0) + 5 * c) / ((asado?.reviewCount ?? 0) + 5);
    expect(asado?.adjustedScore).toBeCloseTo(expectedAdjustedScore, 6);

    await db
      .transaction(async (tx) => {
        const txService = createAssistantCatalogService({
          repository: createAssistantCatalogRepository(tx),
        });
        const [category] = await tx
          .select({ id: menuCategories.id })
          .from(menuCategories)
          .where(eq(menuCategories.merchantId, merchantA))
          .limit(1);
        const sampleReviews = await tx
          .select({ id: reviews.id })
          .from(reviews)
          .where(
            and(
              eq(reviews.merchantId, merchantA),
              eq(reviews.status, 'published'),
              isNull(reviews.deletedAt),
              eq(reviews.redactionVersion, REDACTION_VERSION),
            ),
          )
          .orderBy(asc(reviews.id))
          .limit(5);
        expect(category).toBeDefined();
        expect(sampleReviews).toHaveLength(5);

        const tempItemId = randomUUID();
        await tx.insert(menuItems).values({
          id: tempItemId,
          merchantId: merchantA,
          categoryId: category!.id,
          name: 'Tostado especial de prueba',
          priceCents: 450_000,
          available: true,
          tags: ['vegetarian'],
        });

        const [revOldest, revThird, revWhitespace, revNullComment, revNewest] = sampleReviews;
        await tx
          .update(reviews)
          .set({ createdAt: new Date('2026-12-01T12:00:00Z') })
          .where(eq(reviews.id, revOldest!.id));
        await tx
          .update(reviews)
          .set({ createdAt: new Date('2026-12-05T12:00:00Z') })
          .where(eq(reviews.id, revThird!.id));
        await tx
          .update(reviews)
          .set({ createdAt: new Date('2026-12-08T12:00:00Z') })
          .where(eq(reviews.id, revWhitespace!.id));
        await tx
          .update(reviews)
          .set({ createdAt: new Date('2026-12-09T12:00:00Z') })
          .where(eq(reviews.id, revNullComment!.id));
        await tx
          .update(reviews)
          .set({ createdAt: new Date('2026-12-10T12:00:00Z') })
          .where(eq(reviews.id, revNewest!.id));

        await tx.insert(reviewMenuItems).values([
          {
            id: randomUUID(),
            reviewId: revOldest!.id,
            merchantId: merchantA,
            menuItemId: tempItemId,
            score: 4,
            comment: 'Crudo 1',
            commentRedacted: 'Primero cronológico.',
            recommends: true,
          },
          {
            id: randomUUID(),
            reviewId: revThird!.id,
            merchantId: merchantA,
            menuItemId: tempItemId,
            score: 5,
            comment: 'Escribime a pii@secreto.test',
            commentRedacted: 'Segundo con [email].',
            recommends: true,
          },
          {
            id: randomUUID(),
            reviewId: revWhitespace!.id,
            merchantId: merchantA,
            menuItemId: tempItemId,
            score: 2,
            comment: 'Sin redactar visible',
            commentRedacted: '   ',
            recommends: false,
          },
          {
            id: randomUUID(),
            reviewId: revNullComment!.id,
            merchantId: merchantA,
            menuItemId: tempItemId,
            score: 3,
            comment: 'Comentario original que nunca debe filtrarse',
            commentRedacted: null,
            recommends: false,
          },
          {
            id: randomUUID(),
            reviewId: revNewest!.id,
            merchantId: merchantA,
            menuItemId: tempItemId,
            score: 5,
            comment: 'Llamá al +5493794112233',
            commentRedacted: 'Más reciente con [teléfono].',
            recommends: true,
          },
        ]);

        const [initial] = (await txService.getMenuItemInsights({ menuItemIds: [tempItemId] }))
          .items;
        // Orden created_at DESC, omite NULL y espacios en blanco, máximo 2 y nunca expone texto crudo.
        expect(initial?.recentCommentsRedacted).toEqual([
          'Más reciente con [teléfono].',
          'Segundo con [email].',
        ]);
        expect(initial?.recentCommentsRedacted.join(' ')).not.toContain('pii@secreto.test');
        expect(initial?.recentCommentsRedacted.join(' ')).not.toContain('+5493794112233');
        expect(initial?.recentCommentsRedacted.join(' ')).not.toContain('nunca debe filtrarse');
        expect(initial?.recommendRate).toBeCloseTo(0.6, 4);

        // Ocultar revNewest y borrar revThird deja revNullComment (NULL), revWhitespace (blancos) y revOldest.
        await tx
          .update(reviews)
          .set({ status: 'hidden', hiddenAt: NOW, hiddenBy: seedId(`user:${ADMIN}`) })
          .where(eq(reviews.id, revNewest!.id));
        await tx.update(reviews).set({ deletedAt: NOW }).where(eq(reviews.id, revThird!.id));
        const [afterModeration] = (
          await txService.getMenuItemInsights({ menuItemIds: [tempItemId] })
        ).items;
        expect(afterModeration?.recentCommentsRedacted).toEqual(['Primero cronológico.']);
        expect(afterModeration?.recommendRate).toBeCloseTo(1 / 3, 4);

        // Dejar bodyRedacted NULL en revOldest y redactionVersion = 0 en revWhitespace/revNullComment excluye todas.
        await tx.update(reviews).set({ bodyRedacted: null }).where(eq(reviews.id, revOldest!.id));
        await tx
          .update(reviews)
          .set({ redactionVersion: 0 })
          .where(eq(reviews.id, revWhitespace!.id));
        await tx
          .update(reviews)
          .set({ redactionVersion: 0 })
          .where(eq(reviews.id, revNullComment!.id));
        const [afterAllExcluded] = (
          await txService.getMenuItemInsights({ menuItemIds: [tempItemId] })
        ).items;
        expect(afterAllExcluded?.recentCommentsRedacted).toEqual([]);
        expect(afterAllExcluded?.recommendRate).toBeNull();

        throw new Error('ROLLBACK_ITEM_INSIGHTS_TX');
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== 'ROLLBACK_ITEM_INSIGHTS_TX') {
          throw error;
        }
      });
  });

  it('calcula recentReviews90d respecto a now() de PostgreSQL sin depender de la fecha del reloj', async () => {
    const merchantA = seedId(`merchant:${DEMO_MERCHANT_A}`);
    await db
      .transaction(async (tx) => {
        const txService = createAssistantCatalogService({
          repository: createAssistantCatalogRepository(tx),
        });
        const merchantReviews = await tx
          .select({ id: reviews.id })
          .from(reviews)
          .where(
            and(
              eq(reviews.merchantId, merchantA),
              eq(reviews.status, 'published'),
              isNull(reviews.deletedAt),
              eq(reviews.redactionVersion, REDACTION_VERSION),
            ),
          )
          .orderBy(asc(reviews.id));
        expect(merchantReviews.length).toBeGreaterThanOrEqual(2);

        await tx
          .update(reviews)
          .set({ createdAt: sql`now() - interval '120 days'` })
          .where(eq(reviews.merchantId, merchantA));

        const [zeroRecent] = (await txService.getMerchantInsights({ merchantIds: [merchantA] }))
          .items;
        expect(zeroRecent?.recentReviews90d).toBe(0);

        await tx
          .update(reviews)
          .set({ createdAt: sql`now() - interval '10 days'` })
          .where(eq(reviews.id, merchantReviews[0]!.id));
        await tx
          .update(reviews)
          .set({
            createdAt: sql`now() - interval '5 days'`,
            status: 'hidden',
            hiddenAt: NOW,
            hiddenBy: seedId(`user:${ADMIN}`),
          })
          .where(eq(reviews.id, merchantReviews[1]!.id));

        const [oneRecent] = (await txService.getMerchantInsights({ merchantIds: [merchantA] }))
          .items;
        expect(oneRecent?.recentReviews90d).toBe(1);

        throw new Error('ROLLBACK_90D_TX');
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== 'ROLLBACK_90D_TX') throw error;
      });
  });

  it('rn24, rn26, rn30 y rn42 excluye comercios inactivos, platos archivados o sin stock, recompensas inválidas, categorías inactivas y reseñas ocultas, borradas o sin anonimizar', async () => {
    const merchantA = seedId(`merchant:${DEMO_MERCHANT_A}`);
    const [commented] = await db
      .select({
        menuItemId: reviewMenuItems.menuItemId,
        reviewId: reviewMenuItems.reviewId,
      })
      .from(reviewMenuItems)
      .innerJoin(reviews, eq(reviews.id, reviewMenuItems.reviewId))
      .where(
        and(
          eq(reviews.merchantId, merchantA),
          eq(reviews.status, 'published'),
          isNull(reviews.deletedAt),
          eq(reviews.redactionVersion, REDACTION_VERSION),
          sql`${reviewMenuItems.menuItemId} IS NOT NULL`,
          sql`${reviewMenuItems.commentRedacted} IS NOT NULL AND btrim(${reviewMenuItems.commentRedacted}) <> ''`,
        ),
      )
      .orderBy(asc(reviews.id), asc(reviewMenuItems.id))
      .limit(1);
    expect(commented?.menuItemId).toBeTruthy();

    const targetItemId = commented!.menuItemId!;
    const targetReviewId = commented!.reviewId;

    await db
      .transaction(async (tx) => {
        const txService = createAssistantCatalogService({
          repository: createAssistantCatalogRepository(tx),
        });

        const [beforeMerchant] = (await txService.getMerchantInsights({ merchantIds: [merchantA] }))
          .items;
        const [beforeItem] = (await txService.getMenuItemInsights({ menuItemIds: [targetItemId] }))
          .items;
        expect(beforeMerchant).toBeDefined();
        expect(beforeItem?.recentCommentsRedacted.length).toBeGreaterThan(0);

        // 1) Reseña con versión menor a REDACTION_VERSION (falla cerrado RN-42).
        await tx
          .update(reviews)
          .set({ redactionVersion: Math.max(0, REDACTION_VERSION - 1) })
          .where(eq(reviews.id, targetReviewId));
        const [afterOldVersionMerchant] = (
          await txService.getMerchantInsights({ merchantIds: [merchantA] })
        ).items;
        expect(afterOldVersionMerchant?.publishedReviewCount).toBe(
          (beforeMerchant?.publishedReviewCount ?? 1) - 1,
        );

        // 2) Reseña sin anonimizar (body_redacted NULL, RN-42) con versión actual tampoco entra.
        await tx
          .update(reviews)
          .set({ redactionVersion: REDACTION_VERSION, bodyRedacted: null })
          .where(eq(reviews.id, targetReviewId));
        const [afterNullBodyMerchant] = (
          await txService.getMerchantInsights({ merchantIds: [merchantA] })
        ).items;
        expect(afterNullBodyMerchant?.publishedReviewCount).toBe(
          (beforeMerchant?.publishedReviewCount ?? 1) - 1,
        );

        // 3) Reseña oculta (`hidden`, RN-30) y borrada (`deleted_at`, RN-30).
        await tx
          .update(reviews)
          .set({
            bodyRedacted: 'Texto anonimizado.',
            status: 'hidden',
            hiddenAt: NOW,
            hiddenBy: seedId(`user:${ADMIN}`),
          })
          .where(eq(reviews.id, targetReviewId));
        const [afterHiddenMerchant] = (
          await txService.getMerchantInsights({ merchantIds: [merchantA] })
        ).items;
        expect(afterHiddenMerchant?.publishedReviewCount).toBe(
          (beforeMerchant?.publishedReviewCount ?? 1) - 1,
        );

        await tx
          .update(reviews)
          .set({ status: 'published', hiddenAt: null, hiddenBy: null, deletedAt: NOW })
          .where(eq(reviews.id, targetReviewId));
        const [afterDeletedMerchant] = (
          await txService.getMerchantInsights({ merchantIds: [merchantA] })
        ).items;
        expect(afterDeletedMerchant?.publishedReviewCount).toBe(
          (beforeMerchant?.publishedReviewCount ?? 1) - 1,
        );

        // 4) Todas las reseñas de `targetItemId` con redactionVersion = 0: no expone comentarios ni recommendRate.
        await tx
          .update(reviews)
          .set({ redactionVersion: 0 })
          .where(eq(reviews.merchantId, merchantA));
        const [afterItemUnredacted] = (
          await txService.getMenuItemInsights({ menuItemIds: [targetItemId] })
        ).items;
        expect(afterItemUnredacted?.recentCommentsRedacted).toEqual([]);
        expect(afterItemUnredacted?.recommendRate).toBeNull();

        // 5) Recompensa desactivada y recompensa cuyo producto se archiva (RN-26).
        const cheapestRewardId = beforeMerchant!.rewards.cheapest!.menuItemId;
        await tx.update(rewards).set({ active: false }).where(eq(rewards.merchantId, merchantA));
        const [afterRewardDisabled] = (
          await txService.getMerchantInsights({ merchantIds: [merchantA] })
        ).items;
        expect(afterRewardDisabled?.rewards).toEqual({ activeCount: 0, cheapest: null });

        await tx.update(rewards).set({ active: true }).where(eq(rewards.merchantId, merchantA));
        await tx
          .update(menuItems)
          .set({ archivedAt: NOW })
          .where(eq(menuItems.id, cheapestRewardId));
        const [afterRewardItemArchived] = (
          await txService.getMerchantInsights({ merchantIds: [merchantA] })
        ).items;
        expect(afterRewardItemArchived?.rewards.activeCount).toBe(
          (beforeMerchant?.rewards.activeCount ?? 1) - 1,
        );
        expect(afterRewardItemArchived?.rewards.cheapest).not.toBeNull();
        expect(afterRewardItemArchived?.rewards.cheapest?.menuItemId).not.toBe(cheapestRewardId);

        // 5b) Plato con available = false sale de menuPrices, dietaryTagCounts, categories y vocabulario (RN-30).
        const exclusiveCatId = randomUUID();
        const exclusiveItemId = randomUUID();
        await tx.insert(menuCategories).values({
          id: exclusiveCatId,
          merchantId: merchantA,
          name: 'Categoría Efímera Test',
          sortOrder: 99,
        });
        await tx.insert(menuItems).values({
          id: exclusiveItemId,
          merchantId: merchantA,
          categoryId: exclusiveCatId,
          name: 'Plato Efímero Picante',
          priceCents: 120,
          available: true,
          tags: ['spicy'],
        });
        const [withExclusive] = (await txService.getMerchantInsights({ merchantIds: [merchantA] }))
          .items;
        expect(withExclusive?.categories).toContain('Categoría Efímera Test');
        expect(withExclusive?.menuPrices.minCents).toBe(120);
        expect(withExclusive?.dietaryTagCounts.spicy).toBe(
          (afterRewardItemArchived?.dietaryTagCounts.spicy ?? 0) + 1,
        );
        const vocabWithExclusive = await txService.getVocabulary({ maxBytes: 64_000 });
        expect(vocabWithExclusive.vocabulary.menuCategories.map((cat) => cat.label)).toContain(
          'Categoría Efímera Test',
        );

        await tx
          .update(menuItems)
          .set({ available: false })
          .where(eq(menuItems.id, exclusiveItemId));
        const [afterUnavailable] = (
          await txService.getMerchantInsights({ merchantIds: [merchantA] })
        ).items;
        expect(afterUnavailable?.categories).not.toContain('Categoría Efímera Test');
        expect(afterUnavailable?.menuPrices.minCents).toBe(
          afterRewardItemArchived?.menuPrices.minCents,
        );
        expect(afterUnavailable?.dietaryTagCounts.spicy).toBe(
          afterRewardItemArchived?.dietaryTagCounts.spicy,
        );
        const vocabAfterUnavailable = await txService.getVocabulary({ maxBytes: 64_000 });
        expect(
          vocabAfterUnavailable.vocabulary.menuCategories.map((cat) => cat.label),
        ).not.toContain('Categoría Efímera Test');

        // 6) Plato archivado desaparece de menu_item_insights (RN-30).
        await tx.update(menuItems).set({ archivedAt: NOW }).where(eq(menuItems.id, targetItemId));
        const afterArchivedItem = await txService.getMenuItemInsights({
          menuItemIds: [targetItemId],
        });
        expect(afterArchivedItem.items).toEqual([]);

        // 7) Comercio desactivado desaparece de merchant_insights y menu_item_insights (RN-24, RN-30).
        await tx.update(merchants).set({ active: false }).where(eq(merchants.id, merchantA));
        const afterInactiveMerchant = await txService.getMerchantInsights({
          merchantIds: [merchantA],
        });
        expect(afterInactiveMerchant.items).toEqual([]);
        const afterInactiveItems = await txService.getMenuItemInsights({ merchantId: merchantA });
        expect(afterInactiveItems.items).toEqual([]);

        throw new Error('ROLLBACK_TEST_TX');
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== 'ROLLBACK_TEST_TX') throw error;
      });
  });

  it('consulta places con ST_DWithin en orden (lon, lat) y aplica uq_places_slug y checks', async () => {
    const nearby = await db.execute(sql`
      SELECT slug
      FROM ${placesTable}
      WHERE ST_DWithin(
        center::geography,
        ST_SetSRID(ST_MakePoint(-58.8535, -27.4795), 4326)::geography,
        100
      )
    `);
    expect(nearby.rows.map((row) => row.slug)).toContain('costanera-sur');

    const getPgError = (err: unknown): { code?: string; constraint?: string } => {
      if (typeof err !== 'object' || err === null) return {};
      const record = err as { code?: unknown; constraint?: unknown; cause?: unknown };
      if (typeof record.code === 'string') {
        return {
          code: record.code,
          ...(typeof record.constraint === 'string' && { constraint: record.constraint }),
        };
      }
      return getPgError(record.cause);
    };

    const expectPgConstraint = async (
      action: () => Promise<unknown>,
      expectedCode: string,
      expectedConstraint: string,
    ) => {
      let caught: unknown;
      try {
        await action();
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeDefined();
      const pgErr = getPgError(caught);
      expect(pgErr.code).toBe(expectedCode);
      expect(pgErr.constraint).toBe(expectedConstraint);
    };

    await db
      .transaction(async (tx) => {
        await expectPgConstraint(
          () =>
            tx.execute(sql`SAVEPOINT sp_dup`).then(() =>
              tx
                .insert(placesTable)
                .values({
                  slug: 'costanera-sur',
                  name: 'Duplicado',
                  aliases: [],
                  center: { x: -58.85, y: -27.47 },
                  radiusMeters: 500,
                })
                .catch(async (err) => {
                  await tx.execute(sql`ROLLBACK TO SAVEPOINT sp_dup`);
                  throw err;
                }),
            ),
          '23505',
          'uq_places_slug',
        );

        await expectPgConstraint(
          () =>
            tx.execute(sql`SAVEPOINT sp_slug`).then(() =>
              tx
                .insert(placesTable)
                .values({
                  slug: 'Slug Inválido',
                  name: 'Zona válida',
                  aliases: [],
                  center: { x: -58.85, y: -27.47 },
                  radiusMeters: 500,
                })
                .catch(async (err) => {
                  await tx.execute(sql`ROLLBACK TO SAVEPOINT sp_slug`);
                  throw err;
                }),
            ),
          '23514',
          'ck_places_slug_format',
        );

        await expectPgConstraint(
          () =>
            tx.execute(sql`SAVEPOINT sp_name`).then(() =>
              tx
                .insert(placesTable)
                .values({
                  slug: 'zona-corta',
                  name: 'A',
                  aliases: [],
                  center: { x: -58.85, y: -27.47 },
                  radiusMeters: 500,
                })
                .catch(async (err) => {
                  await tx.execute(sql`ROLLBACK TO SAVEPOINT sp_name`);
                  throw err;
                }),
            ),
          '23514',
          'ck_places_name_length',
        );

        await expectPgConstraint(
          () =>
            tx.execute(sql`SAVEPOINT sp_radius`).then(() =>
              tx
                .insert(placesTable)
                .values({
                  slug: 'zona-radio-invalido',
                  name: 'Zona radio inválido',
                  aliases: [],
                  center: { x: -58.85, y: -27.47 },
                  radiusMeters: 50,
                })
                .catch(async (err) => {
                  await tx.execute(sql`ROLLBACK TO SAVEPOINT sp_radius`);
                  throw err;
                }),
            ),
          '23514',
          'ck_places_radius_meters',
        );

        throw new Error('ROLLBACK_PLACES_TX');
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== 'ROLLBACK_PLACES_TX') throw error;
      });
  });
});
