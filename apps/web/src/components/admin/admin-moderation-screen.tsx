'use client';

import { adminModerationResponseSchema, type AdminModerationItem } from '@cartio/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { EyeOff, Flag, Star } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { formatReviewDate } from '@/lib/merchant-profile/review-format';
import { accessDenied } from '@/lib/owner/access-denied';
import { moderationKey, ReviewModerationAction } from './review-moderation-action';

const views = [
  ['open', 'Abiertas'],
  ['hidden', 'Reseñas ocultas'],
] as const;
type View = (typeof views)[number][0];

function OpenReview({
  review,
  onNotice,
}: {
  review: AdminModerationItem;
  onNotice: (value: string) => void;
}) {
  const flag = review.flags[0];
  const published = !review.deleted && review.status === 'published';
  const subject = `Reseña de ${review.authorName} en ${review.merchantName}`;
  return (
    <Card asChild>
      <article className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="font-display text-xl font-bold">{subject}</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="default">
              <Star aria-hidden="true" className="fill-mustard text-ink" />
              {review.overall} de 5
            </Badge>
            <Badge variant="tag">
              <Flag aria-hidden="true" />
              {review.flags.length} {review.flags.length === 1 ? 'denuncia' : 'denuncias'}
            </Badge>
            {review.deleted && (
              <Badge variant="tag" className="bg-sunken text-ink-muted">
                Borrada
              </Badge>
            )}
            {review.visitVoided && (
              <Badge variant="tag" className="bg-sunken text-ink-muted">
                Visita anulada
              </Badge>
            )}
          </div>
        </div>
        <p className="font-sans text-sm text-ink-muted">{formatReviewDate(review.createdAt)}</p>
        {review.title && <p className="font-semibold">{review.title}</p>}
        {review.deleted && <p>Esta reseña fue borrada.</p>}
        {review.body && (
          <blockquote className="rounded-sm bg-cream px-3 py-2 font-sans text-sm text-ink">
            {review.body}
          </blockquote>
        )}
        <div className="rounded-md border-2 border-line-muted bg-sunken p-3">
          <h3 className="font-semibold">Motivos</h3>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {review.flags.map((item) => (
              <li key={item.id}>
                {item.reporterName}
                {item.reporterIsOwner ? ' (dueño actual)' : ''}
                {item.reporterVoidedVisit ? ' (anuló la visita)' : ''} · {item.reason}
              </li>
            ))}
          </ul>
        </div>
        {review.visitVoided && (
          <div className="rounded-md bg-sunken p-3">
            <p className="font-semibold">Visita anulada</p>
            {review.voidReason && <p>Motivo de la anulación: {review.voidReason}</p>}
            {published && <p>La reseña sigue publicada hasta que decidas.</p>}
            <p>Una reseña oculta de una visita anulada no se puede restaurar.</p>
          </div>
        )}
        {flag && (
          <div className="flex flex-wrap gap-2">
            <ReviewModerationAction
              action={{ kind: 'reject', flagId: flag.id }}
              subject={subject}
              onNotice={onNotice}
              {...(review.visitVoided && published && { label: 'Rechazar: dejarla publicada' })}
            />
            <ReviewModerationAction
              action={{ kind: 'accept', flagId: flag.id }}
              subject={subject}
              onNotice={onNotice}
              {...(!published && {
                label: 'Aceptar denuncias',
                description:
                  'Se resolverán todas las denuncias abiertas. La reseña seguirá sin estar publicada.',
              })}
            />
          </div>
        )}
      </article>
    </Card>
  );
}

export function AdminModerationScreen() {
  const [view, setView] = useState<View>('open');
  const [notice, setNotice] = useState('');
  const client = useSessionApiClient();
  const query = useInfiniteQuery({
    queryKey: [...moderationKey, view],
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ view });
      if (pageParam) params.set('cursor', pageParam);
      return client.get(`/admin/review-moderation?${params}`, {
        auth: true,
        response: adminModerationResponseSchema,
        signal,
      });
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const denied = query.isError && accessDenied(query.error);
  const retryNext = query.isFetchNextPageError && !denied;
  const pages = denied ? [] : (query.data?.pages ?? []);
  const counts = pages[0]?.counts;
  const items = [
    ...new Map(
      pages.flatMap((page) => page.items.map((item) => [item.id, item] as const)),
    ).values(),
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Denuncias"
        description="Al aceptar o rechazar se resuelven todas las denuncias abiertas de esa reseña. No se mandan mails."
      />
      {query.isPending ? (
        <div aria-hidden="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Skeleton className="h-22 w-full rounded-md" />
          <Skeleton className="h-22 w-full rounded-md" />
        </div>
      ) : counts ? (
        <section
          aria-label="Resumen de moderación"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <Card className="gap-1 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-ink-muted">
              <Flag aria-hidden="true" className="size-4 text-ink" />
              <span className="font-mono text-xs font-semibold uppercase">Denuncias abiertas</span>
            </div>
            <p className="font-display text-2xl font-extrabold text-ink">{counts.open}</p>
          </Card>
          <Card className="gap-1 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-ink-muted">
              <EyeOff aria-hidden="true" className="size-4 text-ink-muted" />
              <span className="font-mono text-xs font-semibold uppercase">Reseñas ocultas</span>
            </div>
            <p className="font-display text-2xl font-extrabold text-ink">{counts.hidden}</p>
          </Card>
        </section>
      ) : null}
      <div role="group" aria-label="Vista de moderación" className="flex flex-wrap gap-2">
        {views.map(([key, label]) => (
          <Button
            key={key}
            aria-pressed={view === key}
            variant={view === key ? 'default' : 'secondary'}
            onClick={() => setView(key)}
          >
            {label}
            {counts && ` · ${counts[key]}`}
          </Button>
        ))}
      </div>
      {notice && <Banner tone="success" title={notice} />}
      {query.isPending && (
        <div role="status" aria-busy="true" className="flex flex-col gap-3">
          <span className="sr-only">Cargando…</span>
          <Skeleton className="h-32 w-full rounded-md" />
          <Skeleton className="h-32 w-full rounded-md" />
        </div>
      )}
      {query.isError && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <Banner
            tone="error"
            announce={false}
            title={
              retryNext
                ? 'No pudimos cargar la página siguiente.'
                : 'No pudimos cargar la moderación.'
            }
          />
          <Button
            variant="secondary"
            loading={query.isFetching}
            onClick={() => void (retryNext ? query.fetchNextPage() : query.refetch())}
          >
            Reintentar
          </Button>
        </div>
      )}
      {pages.length > 0 && items.length === 0 && !query.hasNextPage && (
        <EmptyState
          icon={<Flag />}
          title={view === 'open' ? 'No hay denuncias abiertas.' : 'No hay reseñas ocultas.'}
        />
      )}
      {view === 'open' &&
        items.map((review) => <OpenReview key={review.id} review={review} onNotice={setNotice} />)}
      {view === 'hidden' && items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border-2 border-ink bg-paper shadow-md">
          <table className="w-full min-w-180 border-collapse text-left">
            <thead className="border-b-2 border-ink bg-sunken font-mono text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">
                  Reseña
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Comercio
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Ocultada
                </th>
                <th scope="col" className="px-4 py-3 font-bold">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-line-muted text-sm">
              {items.map((review) => (
                <tr key={review.id} className="bg-paper">
                  <th scope="row" className="px-4 py-3 font-semibold text-ink">
                    {review.title ?? review.authorName}
                    {review.body && (
                      <p className="mt-0.5 text-xs font-normal text-ink-muted">{review.body}</p>
                    )}
                  </th>
                  <td className="px-4 py-3">{review.merchantName}</td>
                  <td className="px-4 py-3">
                    {review.hiddenAt && formatReviewDate(review.hiddenAt)}
                    <p className="text-xs text-ink-muted">
                      {review.hiddenByFlag ? 'Por denuncia' : 'Ocultación directa'}
                    </p>
                    {review.hiddenReason && (
                      <p className="text-xs text-ink-muted">{review.hiddenReason}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {review.visitVoided ? (
                      <>
                        <Button disabled>Restaurar</Button>
                        <p className="mt-1 text-xs text-ink-muted">La visita está anulada.</p>
                      </>
                    ) : (
                      <ReviewModerationAction
                        action={{ kind: 'restore', reviewId: review.id }}
                        subject={`Reseña de ${review.authorName}`}
                        onNotice={setNotice}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages.length > 0 && query.hasNextPage && !retryNext && (
        <Button
          variant="secondary"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
          className="self-start"
        >
          Cargar más
        </Button>
      )}
      <p className="text-sm text-ink-muted">
        También podés ocultar una reseña publicada desde la ficha de su comercio.
      </p>
    </div>
  );
}
