import type {
  MealTime,
  Occasion,
  ReviewTag,
  ServiceMode,
  UpdateReviewRequest,
  WaitTime,
} from '@cartio/shared';
import { REDACTION_VERSION } from '@cartio/shared';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { redactText } from './reviews-redaction.ts';
import { selectRedactionExceptions } from './reviews-redaction.repository.ts';
import {
  menuItems,
  merchantMembers,
  merchants,
  reviewMenuItems,
  reviewPhotos,
  reviews,
  users,
  visits,
} from '../../db/schema/index.ts';
import type { MenuItemScoreDelta } from './reviews.rules.ts';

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

const reviewColumns = {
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
};

const reviewMenuItemColumns = {
  id: reviewMenuItems.id,
  menuItemId: reviewMenuItems.menuItemId,
  customName: reviewMenuItems.customName,
  score: reviewMenuItems.score,
  tags: reviewMenuItems.tags,
  comment: reviewMenuItems.comment,
  recommends: reviewMenuItems.recommends,
};

// Lo editable de una reseña (RN-13): todo menos la visita; los productos van aparte.
export type ReviewContentUpdate = Omit<UpdateReviewRequest, 'items'>;
// Los embeddings salen solo del texto anonimizado con la versión vigente (RN-42, #322): una fila
// sin anonimizar no entra hasta que el reprocesamiento la actualice.
const redactedCurrent = and(
  eq(reviews.redactionVersion, REDACTION_VERSION),
  isNotNull(reviews.bodyRedacted),
);
const embeddingSourceColumns = {
  id: reviews.id,
  title: reviews.titleRedacted,
  body: sql<string>`${reviews.bodyRedacted}`,
};

export type ReviewEmbeddingSource = {
  id: string;
  title: string | null;
  body: string;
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

export function createReviewsTransaction(tx: TransactionDb) {
  const transaction = {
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

    async findReviewVisitContext(visitId: string, customerId: string) {
      const [visit] = await tx
        .select({
          id: visits.id,
          merchantId: merchants.id,
          merchantName: merchants.name,
          businessDate: visits.businessDate,
          createdAt: visits.createdAt,
          voided: visits.voided,
          active: merchants.active,
        })
        .from(visits)
        .innerJoin(merchants, eq(merchants.id, visits.merchantId))
        .where(and(eq(visits.id, visitId), eq(visits.customerId, customerId)));
      if (!visit) return undefined;
      const items = await tx
        .select({ id: menuItems.id, name: menuItems.name })
        .from(menuItems)
        .where(and(eq(menuItems.merchantId, visit.merchantId), isNull(menuItems.archivedAt)))
        .orderBy(asc(menuItems.sortOrder), asc(menuItems.name));
      return { ...visit, menuItems: items };
    },

    async listOwnReviews(
      customerId: string,
      options: { cursor?: { createdAt: Date; id: string }; limit: number },
    ) {
      const conditions = [eq(reviews.customerId, customerId), isNull(reviews.deletedAt)];
      if (options.cursor) {
        conditions.push(
          sql`(${reviews.createdAt} < ${options.cursor.createdAt.toISOString()}::timestamptz OR (${reviews.createdAt} = ${options.cursor.createdAt.toISOString()}::timestamptz AND ${reviews.id} < ${options.cursor.id}::uuid))`,
        );
      }
      const rows = await tx
        .select({
          id: reviews.id,
          merchantId: reviews.merchantId,
          merchantName: merchants.name,
          overall: reviews.overall,
          title: reviews.title,
          body: reviews.body,
          status: reviews.status,
          createdAt: reviews.createdAt,
          editedAt: reviews.editedAt,
        })
        .from(reviews)
        .innerJoin(merchants, eq(merchants.id, reviews.merchantId))
        .where(and(...conditions))
        .orderBy(desc(reviews.createdAt), desc(reviews.id))
        .limit(options.limit + 1);
      if (rows.length === 0) return [];
      const photos = await tx
        .select({
          id: reviewPhotos.id,
          reviewId: reviewPhotos.reviewId,
          path: reviewPhotos.url,
          sortOrder: reviewPhotos.sortOrder,
        })
        .from(reviewPhotos)
        .where(
          inArray(
            reviewPhotos.reviewId,
            rows.map((row) => row.id),
          ),
        )
        .orderBy(asc(reviewPhotos.sortOrder));
      const photosByReview = new Map<string, typeof photos>();
      for (const photo of photos) {
        const existing = photosByReview.get(photo.reviewId);
        if (existing) existing.push(photo);
        else photosByReview.set(photo.reviewId, [photo]);
      }
      return rows.map((row) => ({ ...row, photos: photosByReview.get(row.id) ?? [] }));
    },

    async listReviewPhotos(reviewId: string) {
      return tx
        .select({ id: reviewPhotos.id, path: reviewPhotos.url, sortOrder: reviewPhotos.sortOrder })
        .from(reviewPhotos)
        .where(eq(reviewPhotos.reviewId, reviewId))
        .orderBy(asc(reviewPhotos.sortOrder));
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
      const exceptions = await selectRedactionExceptions(tx, input.merchantId);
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
            titleRedacted: redactText(input.title, exceptions),
            bodyRedacted: redactText(input.body, exceptions),
            redactionVersion: REDACTION_VERSION,
            wouldReturn: input.wouldReturn,
            createdAt: input.createdAt,
          })
          .returning(reviewColumns);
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
      const exceptions = await selectRedactionExceptions(tx, merchantId);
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
            customNameRedacted: redactText(item.customName, exceptions),
            commentRedacted: redactText(item.comment, exceptions),
            recommends: item.recommends,
          })),
        )
        .returning(reviewMenuItemColumns);
    },

    async incrementMerchantScore(merchantId: string, scoreDelta: number, updatedAt: Date) {
      await transaction.applyMerchantScoreDelta(merchantId, scoreDelta, 1, updatedAt);
    },

    async incrementMenuItemScores(
      merchantId: string,
      items: readonly { menuItemId: string; score: number }[],
      updatedAt: Date,
    ) {
      await transaction.applyMenuItemScoreDeltas(
        merchantId,
        items.map(({ menuItemId, score }) => ({ menuItemId, scoreDelta: score, countDelta: 1 })),
        updatedAt,
      );
    },

    async applyMerchantScoreDelta(
      merchantId: string,
      scoreDelta: number,
      countDelta: number,
      updatedAt: Date,
    ) {
      if (scoreDelta === 0 && countDelta === 0) return;
      // RN-14: score_sum y review_count se actualizan juntos en el mismo UPDATE (ck_merchants_score_sum).
      await tx
        .update(merchants)
        .set({
          scoreSum: sql`${merchants.scoreSum} + ${scoreDelta}::int`,
          reviewCount: sql`${merchants.reviewCount} + ${countDelta}::int`,
          updatedAt,
        })
        .where(eq(merchants.id, merchantId));
    },

    async applyMenuItemScoreDeltas(
      merchantId: string,
      deltas: readonly MenuItemScoreDelta[],
      updatedAt: Date,
    ) {
      if (deltas.length === 0) return;
      // RN-14: score_sum y review_count de los productos del catálogo en un solo UPDATE (ck_menu_items_score_sum).
      const scoreCases = sql.join(
        deltas.map((d) => sql`WHEN ${eq(menuItems.id, d.menuItemId)} THEN ${d.scoreDelta}::int`),
        sql` `,
      );
      const countCases = sql.join(
        deltas.map((d) => sql`WHEN ${eq(menuItems.id, d.menuItemId)} THEN ${d.countDelta}::int`),
        sql` `,
      );
      await tx
        .update(menuItems)
        .set({
          scoreSum: sql`${menuItems.scoreSum} + CASE ${scoreCases} ELSE 0 END`,
          reviewCount: sql`${menuItems.reviewCount} + CASE ${countCases} ELSE 0 END`,
          updatedAt,
        })
        .where(
          and(
            eq(menuItems.merchantId, merchantId),
            inArray(
              menuItems.id,
              deltas.map((d) => d.menuItemId),
            ),
          ),
        );
    },

    async lockAuthorReview(reviewId: string, customerId: string) {
      // RN-13: solo la reseña del autor; se bloquea para editar o borrar sin carreras.
      const [review] = await tx
        .select({ ...reviewColumns, deletedAt: reviews.deletedAt })
        .from(reviews)
        .where(and(eq(reviews.id, reviewId), eq(reviews.customerId, customerId)))
        .for('update');
      return review;
    },

    listReviewMenuItems(reviewId: string) {
      return tx
        .select(reviewMenuItemColumns)
        .from(reviewMenuItems)
        .where(eq(reviewMenuItems.reviewId, reviewId))
        .orderBy(asc(reviewMenuItems.id));
    },

    async lockMenuItems(merchantId: string, itemIds: readonly string[]) {
      if (itemIds.length === 0) return [];
      // Incluye los archivados: al editar se puede conservar un producto que se archivó después.
      const rows = await tx
        .select({ id: menuItems.id, archivedAt: menuItems.archivedAt })
        .from(menuItems)
        .where(and(eq(menuItems.merchantId, merchantId), inArray(menuItems.id, [...itemIds])))
        .orderBy(asc(menuItems.id))
        .for('update');
      return rows.map(({ id, archivedAt }) => ({ id, archived: archivedAt !== null }));
    },

    async updateReviewContent(
      reviewId: string,
      content: ReviewContentUpdate,
      editedAt: Date,
      embeddingTextChanged = false,
    ) {
      const { tags, ...fields } = content;
      // RN-42: se recalculan título y cuerpo anonimizados a partir del texto resultante y se deja la
      // fila con la versión vigente, aunque se edite solo uno. Así el reprocesamiento no la pisa.
      const [current] = await tx
        .select({
          merchantId: reviews.merchantId,
          title: reviews.title,
          body: reviews.body,
          redactionVersion: reviews.redactionVersion,
        })
        .from(reviews)
        .where(eq(reviews.id, reviewId));
      if (!current) throw new Error('No se pudo actualizar la reseña');
      const exceptions = await selectRedactionExceptions(tx, current.merchantId);
      const title = fields.title !== undefined ? fields.title : current.title;
      const body = fields.body !== undefined ? fields.body : current.body;
      const [updated] = await tx
        .update(reviews)
        .set({
          ...fields,
          titleRedacted: redactText(title, exceptions),
          bodyRedacted: redactText(body, exceptions),
          redactionVersion: REDACTION_VERSION,
          ...(tags !== undefined && { tags: [...tags] }),
          // El embedding sale del texto anonimizado: si cambió, o si la fila venía de una versión
          // anterior, se anula para que se recalcule.
          ...((embeddingTextChanged || current.redactionVersion < REDACTION_VERSION) && {
            embedding: null,
          }),
          editedAt,
        })
        .where(eq(reviews.id, reviewId))
        .returning(reviewColumns);
      if (!updated) throw new Error('No se pudo actualizar la reseña');
      return updated;
    },

    async replaceReviewMenuItems(
      reviewId: string,
      merchantId: string,
      items: readonly InsertReviewMenuItemInput[],
    ) {
      await tx.delete(reviewMenuItems).where(eq(reviewMenuItems.reviewId, reviewId));
      return transaction.insertReviewMenuItems(reviewId, merchantId, items);
    },

    async markReviewDeleted(reviewId: string, deletedAt: Date) {
      await tx.update(reviews).set({ deletedAt }).where(eq(reviews.id, reviewId));
    },

    async deleteReviewPhotos(reviewId: string): Promise<string[]> {
      const rows = await tx
        .delete(reviewPhotos)
        .where(eq(reviewPhotos.reviewId, reviewId))
        .returning({ path: reviewPhotos.url });
      return rows.map((row) => row.path);
    },
  };
  return transaction;
}

export type ReviewsTransaction = ReturnType<typeof createReviewsTransaction>;

export function createReviewsRepository(db: Db) {
  return {
    async findReviewEmbeddingSource(reviewId: string): Promise<ReviewEmbeddingSource | undefined> {
      const [review] = await db
        .select(embeddingSourceColumns)
        .from(reviews)
        .where(
          and(
            eq(reviews.id, reviewId),
            eq(reviews.status, 'published'),
            isNull(reviews.deletedAt),
            redactedCurrent,
          ),
        );
      return review;
    },

    async listReviewsMissingEmbeddings(
      limit: number,
      afterId?: string,
    ): Promise<ReviewEmbeddingSource[]> {
      return db
        .select(embeddingSourceColumns)
        .from(reviews)
        .where(
          and(
            redactedCurrent,
            isNull(reviews.embedding),
            eq(reviews.status, 'published'),
            isNull(reviews.deletedAt),
            afterId === undefined ? undefined : gt(reviews.id, afterId),
          ),
        )
        .orderBy(asc(reviews.id))
        .limit(limit);
    },

    async saveReviewEmbeddingIfCurrent(source: ReviewEmbeddingSource, embedding: number[]) {
      const [updated] = await db
        .update(reviews)
        .set({ embedding })
        .where(
          and(
            eq(reviews.id, source.id),
            sql`${reviews.titleRedacted} IS NOT DISTINCT FROM ${source.title}`,
            eq(reviews.bodyRedacted, source.body),
            redactedCurrent,
            eq(reviews.status, 'published'),
            isNull(reviews.deletedAt),
            isNull(reviews.embedding),
          ),
        )
        .returning({ id: reviews.id });
      return updated !== undefined;
    },

    transaction<T>(operation: (transaction: ReviewsTransaction) => Promise<T>): Promise<T> {
      return db.transaction((tx) => operation(createReviewsTransaction(tx)));
    },
  };
}

export type ReviewsRepository = ReturnType<typeof createReviewsRepository>;
