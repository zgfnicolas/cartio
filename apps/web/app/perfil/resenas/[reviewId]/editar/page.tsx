'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RequireSession } from '@/components/auth/require-session';
import { FormAlert } from '@/components/auth/form-alert';
import { ScreenHeading } from '@/components/auth/screen-heading';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useOwnReview } from '@/lib/reviews/use-reviews';
import { ReviewForm } from '@/components/reviews/review-form';

export default function EditReviewPage() {
  return (
    <RequireSession>
      <EditReviewContent />
    </RequireSession>
  );
}

function EditReviewContent() {
  const params = useParams<{ reviewId: string }>();
  const review = useOwnReview(params.reviewId);
  const [now, setNow] = useState<number>();
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), 0);
    return () => window.clearTimeout(timer);
  }, []);
  if (review.isPending)
    return (
      <main
        aria-busy="true"
        className="mx-auto flex w-full max-w-120 flex-1 flex-col gap-4 px-4 py-6"
      >
        <span className="sr-only">Cargando tu reseña</span>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-72 w-full" />
      </main>
    );
  if (review.isError)
    return (
      <main className="mx-auto flex max-w-120 flex-1 flex-col gap-4 px-4 py-6">
        <ScreenHeading>No pudimos abrir la reseña</ScreenHeading>
        <FormAlert error={review.error} />
        <Button variant="secondary" onClick={() => void review.refetch()} className="self-start">
          Reintentar
        </Button>
      </main>
    );
  if (review.data.status === 'hidden')
    return (
      <main className="mx-auto flex max-w-120 flex-1 flex-col gap-4 px-4 py-6">
        <ScreenHeading>Reseña oculta</ScreenHeading>
        <p>Esta reseña está oculta por moderación y no se puede editar.</p>
      </main>
    );
  if (now !== undefined && now >= new Date(review.data.createdAt).getTime() + 48 * 60 * 60 * 1000)
    return (
      <main className="mx-auto flex max-w-120 flex-1 flex-col gap-4 px-4 py-6">
        <ScreenHeading>Terminó el plazo de edición</ScreenHeading>
        <p>Podés borrar la reseña desde “Mis reseñas”.</p>
      </main>
    );
  return <ReviewForm review={review.data} />;
}
