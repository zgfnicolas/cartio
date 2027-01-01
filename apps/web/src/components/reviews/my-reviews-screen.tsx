'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RequireSession } from '@/components/auth/require-session';
import { ScreenHeading } from '@/components/auth/screen-heading';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { FormAlert } from '@/components/auth/form-alert';
import { ProfileWorkspaceShell } from '@/components/profile/profile-workspace-shell';
import { routes, reviewEditPath } from '@/lib/routes';
import { useDeleteReview, useOwnReviews } from '@/lib/reviews/use-reviews';

export function MyReviewsScreen() {
  return (
    <RequireSession>
      <MyReviewsContent />
    </RequireSession>
  );
}

const reviewDateFormatter = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium',
  timeZone: 'America/Argentina/Buenos_Aires',
});

function MyReviewsContent() {
  const query = useOwnReviews();
  const remove = useDeleteReview();
  const [deleting, setDeleting] = useState<{ id: string; title: string }>();
  const [now, setNow] = useState<number>();
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const reviews = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <ProfileWorkspaceShell>
      <div className="flex max-w-3xl flex-col gap-5">
        <ScreenHeading>Mis reseñas</ScreenHeading>
        {query.isPending ? (
          <div aria-busy="true" className="grid grid-cols-1 gap-3">
            <span className="sr-only">Cargando tus reseñas</span>
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        ) : null}
        {query.isError && (
          <div className="grid grid-cols-1 gap-3">
            <FormAlert error={query.error} />
            <Button variant="secondary" onClick={() => void query.refetch()} className="self-start">
              Reintentar
            </Button>
          </div>
        )}
        {!query.isPending && !query.isError && reviews.length === 0 && (
          <EmptyState title="Todavía no escribiste reseñas">
            Después de una visita confirmada, podés contarle a otras personas cómo te fue.
          </EmptyState>
        )}
        <ul className="grid grid-cols-1 gap-4">
          {reviews.map((review) => {
            const expiresAt = new Date(review.createdAt).getTime() + 48 * 60 * 60 * 1000;
            const editable = review.status === 'published' && now !== undefined && now < expiresAt;
            const remainingHours =
              now === undefined ? undefined : Math.max(0, Math.ceil((expiresAt - now) / 3_600_000));
            return (
              <li key={review.id}>
                <Card className="gap-3 p-4">
                  <p className="text-sm text-ink-muted">
                    {review.merchantName} · {reviewDateFormatter.format(new Date(review.createdAt))}
                  </p>
                  <h2 className="font-display text-xl font-bold">
                    {review.title ?? `${review.overall} de 5 estrellas`}
                  </h2>
                  {review.status === 'hidden' && (
                    <p className="rounded border-2 border-warning p-2 text-sm font-semibold">
                      Oculta por moderación
                    </p>
                  )}
                  <p className="line-clamp-3 whitespace-pre-wrap">{review.body}</p>
                  {review.photos.length > 0 && (
                    <p className="text-sm text-ink-muted">
                      {review.photos.length} {review.photos.length === 1 ? 'foto' : 'fotos'}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {editable && (
                      <Link
                        href={reviewEditPath(review.id)}
                        className="inline-flex min-h-11 items-center font-semibold text-blue underline"
                      >
                        Editar · quedan {remainingHours} h
                      </Link>
                    )}
                    {review.status === 'published' && now === undefined && (
                      <span className="inline-flex min-h-11 items-center text-sm text-ink-muted">
                        Verificando plazo de edición…
                      </span>
                    )}
                    {!editable && review.status === 'published' && (
                      <span className="inline-flex min-h-11 items-center text-sm text-ink-muted">
                        Se cerró el plazo de edición
                      </span>
                    )}
                    <Button
                      variant="destructive"
                      onClick={() =>
                        setDeleting({ id: review.id, title: review.title ?? review.merchantName })
                      }
                    >
                      Borrar
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
        {query.hasNextPage && (
          <Button
            variant="secondary"
            loading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            Ver más
          </Button>
        )}
        {remove.isError && <FormAlert error={remove.error} />}
        <Dialog
          open={Boolean(deleting)}
          onOpenChange={(open) => {
            if (!open && !remove.isPending) setDeleting(undefined);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>¿Borramos esta reseña?</DialogTitle>
              <DialogDescription>
                “{deleting?.title}” va a dejar de aparecer y sus fotos se van a borrar. La visita no
                va a quedar disponible para escribir otra reseña.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setDeleting(undefined)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                loading={remove.isPending}
                onClick={() => {
                  if (deleting)
                    remove.mutate(deleting.id, { onSuccess: () => setDeleting(undefined) });
                }}
              >
                Borrar reseña
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Link
          href={routes.profile}
          className="inline-flex min-h-11 items-center self-start font-semibold text-blue underline"
        >
          Volver al perfil
        </Link>
      </div>
    </ProfileWorkspaceShell>
  );
}
