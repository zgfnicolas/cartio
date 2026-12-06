import type { MealTime, Occasion, ReviewTag, ServiceMode, WaitTime } from '@cartio/shared';
import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  menuItems,
  merchantMembers,
  merchants,
  reviewMenuItems,
  reviews,
  users,
  visits,
} from '../../db/schema/index.ts';

export class DuplicateVisitReviewError extends Error {}

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];

export type InsertReviewInput = {
  visitId: string;
  customerId: string;
  merchantId: string;
  overall: number;
  food: number | null;
  service: number | null;
  ambience: number | null;
  cleanliness: number | null;
  valueForMoney: number | null;
  mealTime: MealTime | null;
  serviceMode: ServiceMode | null;
  occasion: Occasion | null;
  spendPerPersonCents: number | null;
  waitTime: WaitTime | null;
  tags: readonly ReviewTag[];
  title: string | null;
  body: string;
  wouldReturn: boolean | null;
  createdAt: Date;
};

export type InsertReviewMenuItemInput = {
  menuItemId: string | null;
  customName: string | null;
  score: number;
  tags: readonly string[];
  comment: string | null;
  recommends: boolean;
};

function pgError(error: unknown): { code?: string; constraint?: string } | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidate =
    'cause' in error && error.cause && typeof error.cause === 'object' ? error.cause : error;
  const { code, constraint } = candidate as { code?: unknown; constraint?: unknown };
  return {
    ...(typeof code === 'string' && { code }),
    ...(typeof constraint === 'string' && { constraint }),
  };
}

function createReviewsTransaction(tx: TransactionDb) {
  return {
    async hasActiveVerifiedCustomer(customerId: string): Promise<boolean> {
      // RN-22, RN-23, RN-27: cliente activo y con email verificado; se bloquea primero el usuario.
      const [customer] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, customerId),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            isNotNull(users.emailVerifiedAt),
          ),
        )
        .for('share');
      return customer !== undefined;
    },

    async lockCustomerVisit(visitId: string, customerId: string) {
      // RN-10, RN-11: bloquea la visita para serializar reseñas simultáneas sobre la misma visita.
      const [visit] = await tx
        .select({
          id: visits.id,
          merchantId: visits.merchantId,
          createdAt: visits.createdAt,
          voided: visits.voided,
        })
        .from(visits)
        .where(and(eq(visits.id, visitId), eq(visits.customerId, customerId)))
        .for('update');
      return visit;
    },

    async isMerchantMember(userId: string, merchantId: string): Promise<boolean> {
      // RN-08: ningún miembro (dueño o empleado) puede reseñar su propio comercio.
      const [member] = await tx
        .select({ userId: merchantMembers.userId })
        .from(merchantMembers)
        .where(and(eq(merchantMembers.userId, userId), eq(merchantMembers.merchantId, merchantId)));
      return member !== undefined;
    },

    async lockMerchant(merchantId: string) {
      // RN-14, RN-24: bloquea el comercio para validar estado activo y actualizar score_sum/review_count.
      const [merchant] = await tx
        .select({ id: merchants.id, active: merchants.active })
        .from(merchants)
        .where(eq(merchants.id, merchantId))
        .for('update');
      return merchant;
    },

    async hasReviewForVisit(visitId: string): Promise<boolean> {
      // RN-11: cualquier reseña previa (incluso oculta o borrada) ocupa la visita.
      const [existing] = await tx
        .select({ id: reviews.id })
        .from(reviews)
        .where(eq(reviews.visitId, visitId));
      return existing !== undefined;
    },

    async lockActiveMenuItems(merchantId: string, itemIds: readonly string[]): Promise<string[]> {
      if (itemIds.length === 0) return [];
      // Bloqueo en orden ascendente de UUID para evitar deadlocks entre reseñas simultáneas.
      const rows = await tx
        .select({ id: menuItems.id })
        .from(menuItems)
        .where(
          and(
            eq(menuItems.merchantId, merchantId),
            isNull(menuItems.archivedAt),
            inArray(menuItems.id, [...itemIds]),
          ),
        )
        .orderBy(asc(menuItems.id))
        .for('update');
      return rows.map((row) => row.id);
    },

    async insertReview(input: InsertReviewInput) {
      try {
        const [created] = await tx
          .insert(reviews)
          .values({
            visitId: input.visitId,
            customerId: input.customerId,
            merchantId: input.merchantId,
            overall: input.overall,
            food: input.food,
            service: input.service,
            ambience: input.ambience,
            cleanliness: input.cleanliness,
            valueForMoney: input.valueForMoney,
            mealTime: input.mealTime,
            serviceMode: input.serviceMode,
            occasion: input.occasion,
            spendPerPersonCents: input.spendPerPersonCents,
            waitTime: input.waitTime,
            tags: [...input.tags],
            title: input.title,
            body: input.body,
            wouldReturn: input.wouldReturn,
            createdAt: input.createdAt,
          })
          .returning({
            id: reviews.id,
            visitId: reviews.visitId,
            merchantId: reviews.merchantId,
            overall: reviews.overall,
            food: reviews.food,
            service: reviews.service,
            ambience: reviews.ambience,
            cleanliness: reviews.cleanliness,
            valueForMoney: reviews.valueForMoney,
            mealTime: reviews.mealTime,
            serviceMode: reviews.serviceMode,
            occasion: reviews.occasion,
            spendPerPersonCents: reviews.spendPerPersonCents,
            waitTime: reviews.waitTime,
            tags: reviews.tags,
            title: reviews.title,
            body: reviews.body,
            wouldReturn: reviews.wouldReturn,
            status: reviews.status,
            createdAt: reviews.createdAt,
            editedAt: reviews.editedAt,
          });
        if (!created) throw new Error('No se pudo insertar la reseña');
        return created;
      } catch (error) {
        const details = pgError(error);
        if (details?.code === '23505' && details.constraint === 'uq_reviews_visit') {
          throw new DuplicateVisitReviewError();
        }
        throw error;
      }
    },

    async insertReviewMenuItems(
      reviewId: string,
      merchantId: string,
      items: readonly InsertReviewMenuItemInput[],
    ) {
      return tx
        .insert(reviewMenuItems)
        .values(
          items.map((item) => ({
            reviewId,
            merchantId,
            menuItemId: item.menuItemId,
            customName: item.customName,
            score: item.score,
            tags: [...item.tags],
            comment: item.comment,
            recommends: item.recommends,
          })),
        )
        .returning({
          id: reviewMenuItems.id,
          menuItemId: reviewMenuItems.menuItemId,
          customName: reviewMenuItems.customName,
          score: reviewMenuItems.score,
          tags: reviewMenuItems.tags,
          comment: reviewMenuItems.comment,
          recommends: reviewMenuItems.recommends,
        });
    },

    async incrementMerchantScore(merchantId: string, scoreDelta: number, updatedAt: Date) {
      // RN-14: score_sum y review_count se actualizan juntos en el mismo UPDATE (ck_merchants_score_sum).
      await tx
        .update(merchants)
        .set({
          scoreSum: sql`${merchants.scoreSum} + ${scoreDelta}`,
          reviewCount: sql`${merchants.reviewCount} + 1`,
          updatedAt,
        })
        .where(eq(merchants.id, merchantId));
    },

    async incrementMenuItemScores(
      merchantId: string,
      items: readonly { menuItemId: string; score: number }[],
      updatedAt: Date,
    ) {
      if (items.length === 0) return;
      // RN-14: score_sum y review_count de los productos del catálogo en un solo UPDATE (ck_menu_items_score_sum).
      const scoreCases = sql.join(
        items.map((item) => sql`WHEN ${eq(menuItems.id, item.menuItemId)} THEN ${item.score}::int`),
        sql` `,
      );
      await tx
        .update(menuItems)
        .set({
          scoreSum: sql`${menuItems.scoreSum} + CASE ${scoreCases} ELSE 0 END`,
          reviewCount: sql`${menuItems.reviewCount} + 1`,
          updatedAt,
        })
        .where(
          and(
            eq(menuItems.merchantId, merchantId),
            inArray(
              menuItems.id,
              items.map((item) => item.menuItemId),
            ),
          ),
        );
    },
  };
}

export type ReviewsTransaction = ReturnType<typeof createReviewsTransaction>;

export function createReviewsRepository(db: Db) {
  return {
    transaction<T>(operation: (transaction: ReviewsTransaction) => Promise<T>): Promise<T> {
      return db.transaction((tx) => operation(createReviewsTransaction(tx)));
    },
  };
}

export type ReviewsRepository = ReturnType<typeof createReviewsRepository>;
