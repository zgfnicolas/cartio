'use client';

import {
  confirmPhotoRequestSchema,
  createReviewRequestSchema,
  ownReviewListResponseSchema,
  ownReviewResponseSchema,
  reviewResponseSchema,
  photoUploadRequestSchema,
  photoUploadResponseSchema,
  reviewPhotoResponseSchema,
  reviewVisitContextResponseSchema,
  updateReviewRequestSchema,
  type CreateReviewRequest,
  type OwnReviewListResponse,
  type OwnReviewResponse,
  type ReviewVisitContextResponse,
  type UpdateReviewRequest,
} from '@cartio/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { uploadToSignedUrl } from '@/lib/images/upload-to-signed-url';
import { prepareReviewImage } from './prepare-review-image';

export const reviewKeys = {
  all: ['own-reviews'] as const,
  detail: (id: string) => ['own-reviews', id] as const,
  visit: (id: string) => ['review-visit', id] as const,
};

export function useOwnReviews() {
  const client = useSessionApiClient();
  return useInfiniteQuery<OwnReviewListResponse>({
    queryKey: reviewKeys.all,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      const cursor = typeof pageParam === 'string' ? pageParam : undefined;
      const query = cursor ? `?${new URLSearchParams({ cursor }).toString()}` : '';
      return client.get(`/reviews/mine${query}`, {
        auth: true,
        response: ownReviewListResponseSchema,
        signal,
      });
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useReviewVisitContext(visitId: string) {
  const client = useSessionApiClient();
  return useQuery<ReviewVisitContextResponse>({
    queryKey: reviewKeys.visit(visitId),
    enabled: Boolean(visitId),
    queryFn: ({ signal }) =>
      client.get(`/reviews/visits/${encodeURIComponent(visitId)}/context`, {
        auth: true,
        response: reviewVisitContextResponseSchema,
        signal,
      }),
  });
}

export function useOwnReview(reviewId: string) {
  const client = useSessionApiClient();
  return useQuery<OwnReviewResponse>({
    queryKey: reviewKeys.detail(reviewId),
    enabled: Boolean(reviewId),
    queryFn: ({ signal }) =>
      client.get(`/reviews/${encodeURIComponent(reviewId)}`, {
        auth: true,
        response: ownReviewResponseSchema,
        signal,
      }),
  });
}

export class ReviewPhotoUploadError extends Error {
  constructor(
    readonly reviewId: string,
    readonly files: File[],
    options?: ErrorOptions,
  ) {
    super('No se pudo subir una foto', options);
  }
}

export function usePublishReview() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      input,
      photos,
      resumeReviewId,
    }: {
      input: CreateReviewRequest;
      photos: File[];
      resumeReviewId?: string;
    }) => {
      const review = resumeReviewId
        ? await client.get(`/reviews/${encodeURIComponent(resumeReviewId)}`, {
            auth: true,
            response: ownReviewResponseSchema,
          })
        : await client.post('/reviews', {
            auth: true,
            request: createReviewRequestSchema,
            body: input,
            response: reviewResponseSchema,
          });
      for (const [index, file] of photos.entries()) {
        try {
          const prepared = await prepareReviewImage(file);
          const target = await client.post(`/reviews/${review.id}/photos/upload-url`, {
            auth: true,
            request: photoUploadRequestSchema,
            body: { contentType: prepared.contentType },
            response: photoUploadResponseSchema,
          });
          await uploadToSignedUrl({
            uploadUrl: target.uploadUrl,
            blob: prepared.blob,
            contentType: prepared.contentType,
          });
          await client.post(`/reviews/${review.id}/photos`, {
            auth: true,
            request: confirmPhotoRequestSchema,
            body: { path: target.path },
            response: reviewPhotoResponseSchema,
          });
        } catch (error) {
          throw new ReviewPhotoUploadError(review.id, photos.slice(index), { cause: error });
        }
      }
      if (resumeReviewId)
        return client.get(`/reviews/${encodeURIComponent(review.id)}`, {
          auth: true,
          response: ownReviewResponseSchema,
        });
      return review;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    },
  });
}

export function useUpdateReview(reviewId: string) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateReviewRequest) =>
      client.patch(`/reviews/${encodeURIComponent(reviewId)}`, {
        auth: true,
        request: updateReviewRequestSchema,
        body: input,
        response: ownReviewResponseSchema,
      }),
    onSuccess: async (review) => {
      queryClient.setQueryData(reviewKeys.detail(review.id), review);
      await queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    },
  });
}

export function useDeleteReview() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reviewId: string) =>
      client.delete(`/reviews/${encodeURIComponent(reviewId)}`, { auth: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    },
  });
}

export function useDeleteReviewPhoto(reviewId: string) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (photoId: string) =>
      client.delete(
        `/reviews/${encodeURIComponent(reviewId)}/photos/${encodeURIComponent(photoId)}`,
        { auth: true },
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: reviewKeys.detail(reviewId) });
      await queryClient.invalidateQueries({ queryKey: reviewKeys.all });
    },
  });
}
