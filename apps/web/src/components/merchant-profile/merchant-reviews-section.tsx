'use client';

import { MessageSquareText, Star } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { formatScore } from '@/lib/merchant-profile/format';
import type { useMerchantReviews } from '@/lib/merchant-profile/use-merchant-reviews';

import { MerchantReviewCard } from './merchant-review-card';

export type MerchantReviewsSectionProps = {
  averageScore: number | null;
  reviewCount: number;
  isNew: boolean;
  reviewsQuery: ReturnType<typeof useMerchantReviews>;
};

export function MerchantReviewsSection({
  averageScore,
  reviewCount,
  isNew,
  reviewsQuery,
}: MerchantReviewsSectionProps) {
  // RN-14: la Puntuación del comercio es visible desde 3 reseñas; antes figura como "Nuevo".
  const hasScore = !isNew && averageScore !== null;
  const reviews = reviewsQuery.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section aria-labelledby="merchant-reviews-heading" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="merchant-reviews-heading"
          className="flex items-center gap-2 font-display text-2xl font-extrabold"
        >
          <MessageSquareText aria-hidden="true" className="size-6 shrink-0" />
          Reseñas
        </h2>

        {hasScore ? (
          <span
            aria-label={`Puntuación del comercio: ${formatScore(averageScore)} sobre 5, ${reviewCount} reseñas`}
            className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-ink"
          >
            <Star aria-hidden="true" className="size-4 fill-mustard text-ink" />
            <span>{formatScore(averageScore)}</span>
            <span className="font-normal text-ink-muted">
              ({reviewCount} {reviewCount === 1 ? 'reseña' : 'reseñas'})
            </span>
          </span>
        ) : (
          <Badge variant="tag">Nuevo</Badge>
        )}
      </div>

      {reviewsQuery.isPending ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">Cargando reseñas…</span>
          <Card className="gap-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </Card>
          <Card className="gap-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/5" />
          </Card>
        </div>
      ) : reviewsQuery.isError && reviews.length === 0 ? (
        <Card role="alert" className="items-start gap-3">
          <p className="font-display text-lg font-bold">No pudimos cargar las reseñas</p>
          <p className="text-sm text-ink-muted">
            {reviewsQuery.error instanceof ApiError
              ? reviewsQuery.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button
            variant="secondary"
            loading={reviewsQuery.isFetching}
            onClick={() => void reviewsQuery.refetch()}
          >
            Reintentar
          </Button>
        </Card>
      ) : reviews.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-muted">Todavía no hay reseñas para este comercio.</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-4">
            {reviews.map((review) => (
              <li key={review.id}>
                <MerchantReviewCard review={review} />
              </li>
            ))}
          </ul>

          {reviewsQuery.isFetchNextPageError && (
            <Card role="alert" className="items-start gap-2">
              <p className="text-sm text-ink-muted">
                {reviewsQuery.error instanceof ApiError
                  ? reviewsQuery.error.message
                  : errorMessage('internal_error', 500)}
              </p>
              <Button
                variant="secondary"
                loading={reviewsQuery.isFetchingNextPage}
                onClick={() => void reviewsQuery.fetchNextPage()}
              >
                Reintentar
              </Button>
            </Card>
          )}

          {reviewsQuery.hasNextPage && !reviewsQuery.isFetchNextPageError && (
            <div className="flex justify-center pt-1">
              <Button
                variant="secondary"
                loading={reviewsQuery.isFetchingNextPage}
                onClick={() => void reviewsQuery.fetchNextPage()}
              >
                {reviewsQuery.isFetchingNextPage ? 'Cargando más reseñas…' : 'Cargar más reseñas'}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
