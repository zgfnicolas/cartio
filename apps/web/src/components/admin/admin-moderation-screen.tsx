'use client';

import { adminModerationResponseSchema, type AdminModerationItem } from '@cartio/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
        <h2 className="font-display text-xl font-bold">{subject}</h2>
        <p>
          {review.overall} de 5 · {formatReviewDate(review.createdAt)} · {review.flags.length}{' '}
          {review.flags.length === 1 ? 'denuncia' : 'denuncias'}
        </p>
        {review.title && <p className="font-semibold">{review.title}</p>}
        {review.deleted && <p>Esta reseña fue borrada.</p>}
        {review.body && (
          <blockquote className="border-l-2 border-ink pl-3">{review.body}</blockquote>
        )}
        <div className="rounded-md bg-sunken p-3">
          <h3 className="font-semibold">Motivos</h3>
          <ul>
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
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-3xl font-bold">Denuncias</h1>
      <p>
        Al aceptar o rechazar se resuelven todas las denuncias abiertas de esa reseña. No se mandan
        mails.
      </p>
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
      {notice && <p role="status">{notice}</p>}
      {query.isPending && <p role="status">Cargando…</p>}
      {query.isError && (
        <div role="alert">
          {retryNext
            ? 'No pudimos cargar la página siguiente.'
            : 'No pudimos cargar la moderación.'}{' '}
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
        <p>{view === 'open' ? 'No hay denuncias abiertas.' : 'No hay reseñas ocultas.'}</p>
      )}
      {view === 'open' &&
        items.map((review) => <OpenReview key={review.id} review={review} onNotice={setNotice} />)}
      {view === 'hidden' && items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th scope="col">Reseña</th>
                <th scope="col">Comercio</th>
                <th scope="col">Ocultada</th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {items.map((review) => (
                <tr key={review.id} className="border-b-2 border-ink">
                  <th scope="row" className="p-2">
                    {review.title ?? review.authorName}
                    <p className="font-normal">{review.body}</p>
                  </th>
                  <td className="p-2">{review.merchantName}</td>
                  <td className="p-2">
                    {review.hiddenAt && formatReviewDate(review.hiddenAt)}
                    <p>{review.hiddenByFlag ? 'Por denuncia' : 'Ocultación directa'}</p>
                    {review.hiddenReason && <p>{review.hiddenReason}</p>}
                  </td>
                  <td className="p-2">
                    {review.visitVoided ? (
                      <>
                        <Button disabled>Restaurar</Button>
                        <p>La visita está anulada.</p>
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
        >
          Cargar más
        </Button>
      )}
      <p>También podés ocultar una reseña publicada desde la ficha de su comercio.</p>
    </div>
  );
}
