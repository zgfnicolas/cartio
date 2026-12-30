'use client';

import { MessageSquareText, Star } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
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
  const [moderationNotice, setModerationNotice] = useState('');
  // RN-14: la Puntuación del comercio es visible desde 3 reseñas; antes figura como "Nuevo".
  const hasScore = !isNew && averageScore !== null;
  const reviews = reviewsQuery.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    // Las reseñas son texto para leer: en pantallas anchas se quedan en un ancho cómodo.
    <section
      aria-labelledby="merchant-reviews-heading"
      className="flex flex-col gap-4 lg:max-w-2xl"
    >
      <Card className="flex-row flex-wrap items-center justify-between gap-4 p-4 shadow-sm">
        <div className="flex flex-col gap-1">
          <h2 id="merchant-reviews-heading" className="font-display text-xl font-bold">
            Reseñas verificadas
          </h2>
          {/* RN-10: solo reseñas con visita verificada. */}
          <p className="text-xs text-ink-muted">
            Solo clientes con visita verificada · Más nuevas primero
          </p>
        </div>

        {hasScore ? (
          <div className="flex items-center gap-2">
            <Star aria-hidden="true" className="size-6 fill-mustard text-ink" />
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-3xl leading-none font-extrabold text-ink">
                <span className="sr-only">Puntuación del comercio: </span>
                {formatScore(averageScore)}
              </span>
              <span className="font-sans text-sm text-ink-muted">
                ({reviewCount} {reviewCount === 1 ? 'reseña' : 'reseñas'})
              </span>
            </div>
          </div>
        ) : (
          <Badge variant="tag">Nuevo</Badge>
        )}
      </Card>

      {moderationNotice && <p role="status">{moderationNotice}</p>}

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
        <EmptyState icon={<MessageSquareText />} title="Todavía no hay reseñas" titleAs="h3">
          Las reseñas las dejan clientes con una visita verificada en este comercio.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-4">
            {reviews.map((review) => (
              <li key={review.id}>
                <MerchantReviewCard review={review} onModerationNotice={setModerationNotice} />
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
