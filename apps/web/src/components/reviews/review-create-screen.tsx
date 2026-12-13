'use client';

import { useSearchParams } from 'next/navigation';
import { FormAlert } from '@/components/auth/form-alert';
import { RequireSession } from '@/components/auth/require-session';
import { ScreenHeading } from '@/components/auth/screen-heading';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useReviewVisitContext } from '@/lib/reviews/use-reviews';
import { ReviewForm } from './review-form';

export function ReviewCreateScreen() {
  const visitId = useSearchParams().get('visitId') ?? '';
  return (
    <RequireSession>
      <ReviewCreateContent visitId={visitId} />
    </RequireSession>
  );
}

function ReviewCreateContent({ visitId }: { visitId: string }) {
  const context = useReviewVisitContext(visitId);
  if (!visitId)
    return (
      <main className="mx-auto flex max-w-120 flex-1 flex-col gap-4 px-4 py-6">
        <ScreenHeading>Reseñar una visita</ScreenHeading>
        <p>Necesitamos el enlace de una visita confirmada para empezar.</p>
      </main>
    );
  if (context.isPending)
    return (
      <main
        aria-busy="true"
        className="mx-auto flex w-full max-w-120 flex-1 flex-col gap-4 px-4 py-6"
      >
        <span className="sr-only">Cargando la visita</span>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-72 w-full" />
      </main>
    );
  if (context.isError)
    return (
      <main className="mx-auto flex max-w-120 flex-1 flex-col gap-4 px-4 py-6">
        <ScreenHeading>No pudimos abrir la visita</ScreenHeading>
        <FormAlert error={context.error} />
        <Button variant="secondary" onClick={() => void context.refetch()} className="self-start">
          Reintentar
        </Button>
      </main>
    );
  return (
    <>
      <div className="mx-auto w-full max-w-120 px-4 pt-6">
        <p className="text-sm text-ink-muted">
          Tu visita a <strong className="text-ink">{context.data.merchantName}</strong> ·{' '}
          {context.data.businessDate} · quedan {context.data.daysRemaining}{' '}
          {context.data.daysRemaining === 1 ? 'día' : 'días'} para reseñar
        </p>
      </div>
      <ReviewForm visitId={visitId} menuItems={context.data.menuItems} />
    </>
  );
}
