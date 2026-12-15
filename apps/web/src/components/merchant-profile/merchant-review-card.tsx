'use client';

import type { PublicReview, PublicReviewPhoto } from '@cartio/shared';
import { BadgeCheck, MessageSquareReply, Star, ThumbsDown, ThumbsUp } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ReviewFlagSheet } from '@/components/merchant-profile/review-flag-sheet';
import { ReviewModerationAction } from '@/components/admin/review-moderation-action';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatPriceArs } from '@/lib/merchant-profile/format';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useSession } from '@/lib/auth/session-provider';
import {
  MEAL_TIME_LABELS,
  OCCASION_LABELS,
  REVIEW_TAG_LABELS,
  SERVICE_MODE_LABELS,
  WAIT_TIME_LABELS,
  extractReviewAspectScores,
  formatReviewDate,
} from '@/lib/merchant-profile/review-format';
import { cn } from '@/lib/utils';

/** Separador "·" entre datos de una misma línea; decorativo. */
function Dot() {
  return <span aria-hidden="true">·</span>;
}

export type MerchantReviewCardProps = {
  review: PublicReview;
  ownerReplyActions?: ReactNode;
  onModerationNotice?: (message: string) => void;
};

export function MerchantReviewCard({
  review,
  ownerReplyActions,
  onModerationNotice,
}: MerchantReviewCardProps) {
  const [selectedPhoto, setSelectedPhoto] = useState<PublicReviewPhoto | null>(null);
  const { status } = useSession();
  const currentUser = useCurrentUser();
  const canFlag =
    status === 'authenticated' &&
    currentUser.data?.role === 'customer' &&
    currentUser.data.emailVerified;
  const photos = review.photos.toSorted((a, b) => a.sortOrder - b.sortOrder);
  const aspects = extractReviewAspectScores(review);

  const contextItems: string[] = [];
  if (review.serviceMode) contextItems.push(SERVICE_MODE_LABELS[review.serviceMode]);
  if (review.occasion) contextItems.push(OCCASION_LABELS[review.occasion]);
  if (review.waitTime) contextItems.push(`Espera: ${WAIT_TIME_LABELS[review.waitTime]}`);
  if (review.spendPerPersonCents !== null) {
    contextItems.push(`Gasto aprox.: ${formatPriceArs(review.spendPerPersonCents)}`);
  }
  if (review.wouldReturn !== null) {
    contextItems.push(review.wouldReturn ? 'Volvería' : 'No volvería');
  }

  const mealTime = review.mealTime ? MEAL_TIME_LABELS[review.mealTime] : null;

  return (
    <Card asChild>
      <article className="gap-3">
        {/* R2: autor con "Visita verificada" (RN-10: toda reseña sale de una visita validada). */}
        <header className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* RN-23: el nombre de pila o "Usuario dado de baja" viene resuelto desde la API. */}
            <p className="font-sans text-sm font-semibold text-ink">{review.authorName}</p>
            <Badge variant="default">
              <BadgeCheck aria-hidden="true" className="size-3.5 text-success" />
              Visita verificada
            </Badge>
          </div>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-0.5" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={cn(
                    'size-3.5 text-ink',
                    star <= review.overall ? 'fill-mustard' : 'fill-paper',
                  )}
                />
              ))}
            </span>
            <span className="font-semibold text-ink">
              <span className="sr-only">Puntuación: </span>
              {review.overall}
              <span className="sr-only"> de 5</span>
            </span>
            <Dot />
            <time dateTime={review.createdAt}>{formatReviewDate(review.createdAt)}</time>
            {mealTime && (
              <>
                <Dot />
                <span>{mealTime.toLocaleLowerCase('es-AR')}</span>
              </>
            )}
            {/* RN-13: la reseña puede editarse en las primeras 48 h. */}
            {review.editedAt && (
              <>
                <Dot />
                <span>Editada</span>
              </>
            )}
          </p>
        </header>

        <div className="flex flex-col gap-1">
          {review.title && (
            <h3 className="font-sans text-base font-semibold text-ink">{review.title}</h3>
          )}
          <p className="text-sm leading-relaxed whitespace-pre-line text-ink">{review.body}</p>
        </div>

        {/* R2: productos, uno por línea y compactos, con su puntuación y si lo recomienda. */}
        {review.items.length > 0 && (
          <ul aria-label="Productos reseñados" className="flex flex-col gap-1 text-xs">
            {review.items.map((item) => (
              <li key={item.id} className="flex flex-col">
                <p className="flex flex-wrap items-center gap-x-1.5 text-ink">
                  <span className="font-semibold">{item.name}</span>
                  <span className="inline-flex items-center gap-0.5">
                    <Star aria-hidden="true" className="size-3 fill-mustard text-ink" />
                    <span className="sr-only">Puntuación del producto: </span>
                    {item.score}
                  </span>
                  <Dot />
                  <span className="inline-flex items-center gap-1 text-ink-muted">
                    {item.recommends ? (
                      <ThumbsUp aria-hidden="true" className="size-3" />
                    ) : (
                      <ThumbsDown aria-hidden="true" className="size-3" />
                    )}
                    {item.recommends ? 'Recomendado' : 'No recomendado'}
                  </span>
                  {item.tags.map((tag) => (
                    <Fragment key={tag}>
                      <Dot />
                      <span className="text-ink-muted">{tag}</span>
                    </Fragment>
                  ))}
                </p>
                {item.comment && <p className="text-ink-muted">{item.comment}</p>}
              </li>
            ))}
          </ul>
        )}

        {/* R3: aspectos, contexto y "Volvería", que el tablero no dibuja, en una línea compacta. */}
        {aspects.length > 0 && (
          <dl className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-muted">
            {aspects.map((aspect) => (
              <div key={aspect.key} className="inline-flex items-center gap-1">
                <dt>{aspect.label}:</dt>
                <dd className="font-semibold text-ink">{aspect.value}/5</dd>
              </div>
            ))}
          </dl>
        )}
        {(review.tags.length > 0 || contextItems.length > 0) && (
          <p className="text-xs text-ink-muted">
            {[...review.tags.map((tag) => REVIEW_TAG_LABELS[tag]), ...contextItems].join(' · ')}
          </p>
        )}

        {photos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {photos.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                aria-label={`Ver foto ${index + 1} de la reseña de ${review.authorName}`}
                onClick={() => setSelectedPhoto(photo)}
                className="size-20 overflow-hidden rounded-sm border-2 border-ink bg-sunken shadow-sm motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-md active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0"
              >
                <img
                  src={photo.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover"
                />
              </button>
            ))}
          </div>
        )}

        {/* RN-18: respuesta pública del dueño, en caja `sunken` con borde izquierdo de tinta. */}
        {review.reply && (
          <div className="flex flex-col gap-1 rounded-r-sm border-l-4 border-ink bg-sunken p-3">
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <MessageSquareReply aria-hidden="true" className="size-4 shrink-0" />
                {ownerReplyActions ? 'Tu respuesta' : 'Respuesta del comercio'}
              </span>
              <Dot />
              <time dateTime={review.reply.createdAt}>
                {formatReviewDate(review.reply.createdAt)}
              </time>
              {review.reply.editedAt && (
                <>
                  <Dot />
                  <span>Editada</span>
                </>
              )}
            </p>
            <p className="text-sm whitespace-pre-line text-ink">{review.reply.body}</p>
          </div>
        )}

        {ownerReplyActions}
        {canFlag && <ReviewFlagSheet reviewId={review.id} authorName={review.authorName} />}
        {status === 'authenticated' &&
          !currentUser.isError &&
          currentUser.data?.role === 'admin' && (
            <ReviewModerationAction
              action={{ kind: 'hide', reviewId: review.id }}
              subject={`Reseña de ${review.authorName}`}
              {...(onModerationNotice && { onNotice: onModerationNotice })}
            />
          )}

        <Dialog
          open={selectedPhoto !== null}
          onOpenChange={(open) => {
            if (!open) setSelectedPhoto(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Foto de la reseña de {review.authorName}</DialogTitle>
              <DialogDescription className="sr-only">
                Vista ampliada de la foto publicada en la reseña.
              </DialogDescription>
            </DialogHeader>
            {selectedPhoto && (
              <img
                src={selectedPhoto.url}
                alt={`Foto publicada por ${review.authorName}`}
                className="max-h-[70dvh] w-full rounded-sm border-2 border-ink bg-sunken object-contain"
              />
            )}
          </DialogContent>
        </Dialog>
      </article>
    </Card>
  );
}
