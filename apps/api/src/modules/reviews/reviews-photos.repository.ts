import { and, asc, count, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { reviewPhotos, reviews } from '../../db/schema/index.ts';

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];
type PhotoDb = Pick<Db, 'select' | 'insert' | 'delete'>;

const reviewStateColumns = {
  id: reviews.id,
  status: reviews.status,
  deletedAt: reviews.deletedAt,
  createdAt: reviews.createdAt,
};

const photoColumns = {
  id: reviewPhotos.id,
  path: reviewPhotos.url,
  sortOrder: reviewPhotos.sortOrder,
};

export type ReviewPhotoRecord = { id: string; path: string; sortOrder: number };

function createPhotoTransaction(tx: TransactionDb) {
  return {
    // RN-17: solo la reseña del autor; se bloquea para contar y elegir el lugar sin carreras.
    async lockAuthorReview(userId: string, reviewId: string) {
      const [review] = await tx
        .select(reviewStateColumns)
        .from(reviews)
        .where(and(eq(reviews.id, reviewId), eq(reviews.customerId, userId)))
        .for('update');
      return review;
    },

    listPhotos: (reviewId: string) => listPhotos(tx, reviewId),

    async insertPhoto(reviewId: string, path: string, sortOrder: number, createdAt: Date) {
      const [photo] = await tx
        .insert(reviewPhotos)
        .values({ reviewId, url: path, sortOrder, createdAt })
        .returning(photoColumns);
      if (!photo) throw new Error('No se pudo guardar la foto de la reseña');
      return photo;
    },

    async deletePhoto(reviewId: string, photoId: string) {
      const [photo] = await tx
        .delete(reviewPhotos)
        .where(and(eq(reviewPhotos.id, photoId), eq(reviewPhotos.reviewId, reviewId)))
        .returning({ path: reviewPhotos.url });
      return photo?.path;
    },
  };
}

function listPhotos(db: PhotoDb, reviewId: string): Promise<ReviewPhotoRecord[]> {
  return db
    .select(photoColumns)
    .from(reviewPhotos)
    .where(eq(reviewPhotos.reviewId, reviewId))
    .orderBy(asc(reviewPhotos.sortOrder));
}

export type ReviewPhotoTransaction = ReturnType<typeof createPhotoTransaction>;

export function createReviewPhotosRepository(db: Db) {
  return {
    async findAuthorReview(userId: string, reviewId: string) {
      const [review] = await db
        .select({ ...reviewStateColumns, photoCount: count(reviewPhotos.id) })
        .from(reviews)
        .leftJoin(reviewPhotos, eq(reviewPhotos.reviewId, reviews.id))
        .where(and(eq(reviews.id, reviewId), eq(reviews.customerId, userId)))
        .groupBy(reviews.id);
      return review;
    },

    transaction<T>(operation: (transaction: ReviewPhotoTransaction) => Promise<T>): Promise<T> {
      return db.transaction((tx) => operation(createPhotoTransaction(tx)));
    },
  };
}

export type ReviewPhotosRepository = ReturnType<typeof createReviewPhotosRepository>;
