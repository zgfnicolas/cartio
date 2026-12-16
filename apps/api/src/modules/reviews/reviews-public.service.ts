import type { ManagedReviewListQuery, PublicReviewListQuery } from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import type {
  PublicReviewPhotoRow,
  PublicReviewRow,
  PublicReviewsRepository,
} from './reviews-public.repository.ts';
import {
  InvalidReviewListCursorError,
  decodePublicReviewCursor,
  encodePublicReviewCursor,
  toReviewAuthorName,
} from './reviews-public.rules.ts';

export { InvalidReviewListCursorError };
export class PublicReviewsMerchantNotFoundError extends Error {}

export type PublicReviewsServiceDeps = {
  repository: Pick<
    PublicReviewsRepository,
    'findActiveMerchantIdBySlug' | 'listPublishedByMerchant'
  >;
  storage: Pick<ImageStorage, 'publicUrl'>;
};

function resolvePhotos(
  photos: readonly PublicReviewPhotoRow[],
  storage: Pick<ImageStorage, 'publicUrl'>,
) {
  const resolved: Array<{ id: string; url: string; sortOrder: number }> = [];
  for (const photo of photos) {
    try {
      resolved.push({
        id: photo.id,
        url: storage.publicUrl(photo.path),
        sortOrder: photo.sortOrder,
      });
    } catch {
      // Si Storage no está configurado o la ruta es inválida, se omite sin romper la lectura pública.
    }
  }
  return resolved;
}

export function createPublicReviewsService({ repository, storage }: PublicReviewsServiceDeps) {
  return {
    async listByMerchantSlug(slug: string, query: PublicReviewListQuery) {
      const cursor = query.cursor ? decodePublicReviewCursor(query.cursor) : undefined;
      // RN-24: un comercio desactivado o inexistente responde 404.
      const merchantId = await repository.findActiveMerchantIdBySlug(slug);
      if (!merchantId) throw new PublicReviewsMerchantNotFoundError();

      const rows = await repository.listPublishedByMerchant(merchantId, {
        cursor,
        limit: query.limit,
      });
      return mapPage(rows, query.limit, storage);
    },
  };
}

export function createManagedReviewsService(
  repository: Pick<PublicReviewsRepository, 'readManagedPage'>,
  storage: Pick<ImageStorage, 'publicUrl'>,
) {
  return async (userId: string, merchantId: string, query: ManagedReviewListQuery) => {
    const result = await repository.readManagedPage(userId, merchantId, {
      cursor: query.cursor ? decodePublicReviewCursor(query.cursor) : undefined,
      limit: query.limit,
      unanswered: query.filter === 'unanswered',
    });
    if (!result) throw new PublicReviewsMerchantNotFoundError();
    return { ...mapPage(result.rows, query.limit, storage), counts: result.counts };
  };
}

function mapPage(rows: PublicReviewRow[], limit: number, storage: Pick<ImageStorage, 'publicUrl'>) {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page.at(-1);

  return {
    items: page.map(
      ({
        authorName,
        authorDeactivatedAt,
        items,
        photos,
        reply,
        createdAt,
        editedAt,
        ...review
      }) => ({
        ...review,
        // HU-04 y RN-23: solo nombre de pila, o "Usuario dado de baja" si se dio de baja.
        authorName: toReviewAuthorName(authorName, authorDeactivatedAt),
        items: items.map(({ menuItemName, customName, ...item }) => ({
          ...item,
          name: menuItemName ?? customName ?? '',
        })),
        photos: resolvePhotos(photos, storage),
        reply: reply
          ? {
              body: reply.body,
              createdAt: reply.createdAt.toISOString(),
              editedAt: reply.editedAt ? reply.editedAt.toISOString() : null,
            }
          : null,
        createdAt: createdAt.toISOString(),
        editedAt: editedAt ? editedAt.toISOString() : null,
      }),
    ),
    nextCursor:
      hasMore && last ? encodePublicReviewCursor({ createdAt: last.createdAt, id: last.id }) : null,
  };
}

export type PublicReviewsService = ReturnType<typeof createPublicReviewsService>;
