'use client';

import type { PublicReview, PublicReviewPhoto } from '@cartio/shared';
import { MessageSquareReply, Star, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatPriceArs } from '@/lib/merchant-profile/format';
import {
  MEAL_TIME_LABELS,
  OCCASION_LABELS,
  REVIEW_TAG_LABELS,
  SERVICE_MODE_LABELS,
  WAIT_TIME_LABELS,
  extractReviewAspectScores,
  formatReviewDate,
} from '@/lib/merchant-profile/review-format';

export type MerchantReviewCardProps = {
  review: PublicReview;
};

export function MerchantReviewCard({ review }: MerchantReviewCardProps) {
  const [selectedPhoto, setSelectedPhoto] = useState<PublicReviewPhoto | null>(null);
  const photos = review.photos.toSorted((a, b) => a.sortOrder - b.sortOrder);
  const aspects = extractReviewAspectScores(review);

  const contextItems: string[] = [];
  if (review.mealTime) contextItems.push(MEAL_TIME_LABELS[review.mealTime]);
  if (review.serviceMode) contextItems.push(SERVICE_MODE_LABELS[review.serviceMode]);
  if (review.occasion) contextItems.push(OCCASION_LABELS[review.occasion]);
  if (review.waitTime) contextItems.push(`Espera: ${WAIT_TIME_LABELS[review.waitTime]}`);
  if (review.spendPerPersonCents !== null) {
    contextItems.push(`Gasto aprox.: ${formatPriceArs(review.spendPerPersonCents)}`);
  }
  if (review.wouldReturn !== null) {
    contextItems.push(review.wouldReturn ? 'Volvería' : 'No volvería');
  }

  return (
    <Card asChild>
      <article className="gap-4">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            {/* RN-23: el nombre de pila o "Usuario dado de baja" viene resuelto desde la API. */}
            <p className="font-display text-base font-bold text-ink">{review.authorName}</p>
            <p className="text-xs text-ink-muted">
              <time dateTime={review.createdAt}>{formatReviewDate(review.createdAt)}</time>
              {/* RN-13: la reseña puede editarse en las primeras 48 h. */}
              {review.editedAt && <span> · Editada</span>}
            </p>
          </div>

          <span
            aria-label={`Puntuación: ${review.overall} de 5`}
            className="inline-flex items-center gap-1 rounded-sm border-2 border-ink bg-paper px-2 py-0.5 font-sans text-sm font-bold text-ink"
          >
            <Star aria-hidden="true" className="size-4 fill-mustard text-ink" />
            <span>{review.overall}</span>
          </span>
        </header>

        <div className="flex flex-col gap-2">
          {review.title && (
            <h3 className="font-display text-base font-bold text-ink">{review.title}</h3>
          )}
          <p className="text-sm leading-relaxed whitespace-pre-line text-ink">{review.body}</p>
        </div>

        {(review.tags.length > 0 || contextItems.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {review.tags.map((tag) => (
              <Badge key={tag} variant="tag">
                {REVIEW_TAG_LABELS[tag]}
              </Badge>
            ))}
            {contextItems.map((entry) => (
              <Badge key={entry} variant="default">
                {entry}
              </Badge>
            ))}
          </div>
        )}

        {aspects.length > 0 && (
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
            {aspects.map((aspect) => (
              <div key={aspect.key} className="inline-flex items-center gap-1">
                <dt>{aspect.label}:</dt>
                <dd className="font-semibold text-ink">{aspect.value}/5</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="flex flex-col gap-2">
          <p className="font-display text-sm font-bold text-ink">Productos reseñados</p>
          <ul className="flex flex-col gap-2">
            {review.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-1.5 rounded-sm border-2 border-ink bg-paper p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-ink">{item.name}</span>
                  <div className="flex items-center gap-2">
                    <span
                      aria-label={`Puntuación del producto: ${item.score} de 5`}
                      className="inline-flex items-center gap-1 text-xs font-bold text-ink"
                    >
                      <Star aria-hidden="true" className="size-3.5 fill-mustard text-ink" />
                      <span>{item.score}</span>
                    </span>
                    <Badge variant={item.recommends ? 'default' : 'closed'}>
                      {item.recommends ? (
                        <ThumbsUp aria-hidden="true" className="size-3" />
                      ) : (
                        <ThumbsDown aria-hidden="true" className="size-3" />
                      )}
                      {item.recommends ? 'Recomendado' : 'No recomendado'}
                    </Badge>
                  </div>
                </div>

                {item.comment && <p className="text-xs text-ink-muted">{item.comment}</p>}

                {item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {item.tags.map((tag) => (
                      <Badge key={tag} variant="tag">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>

        {photos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {photos.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                aria-label={`Ver foto ${index + 1} de la reseña de ${review.authorName}`}
                onClick={() => setSelectedPhoto(photo)}
                className="size-24 overflow-hidden rounded-sm border-2 border-ink bg-sunken shadow-sm motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-md active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0"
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

        {/* RN-18: respuesta pública del dueño de la reseña. */}
        {review.reply && (
          <div className="flex flex-col gap-1.5 rounded-sm border-2 border-ink bg-sunken p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-ink">
                <MessageSquareReply aria-hidden="true" className="size-4 shrink-0" />
                Respuesta del comercio
              </p>
              <p className="text-xs text-ink-muted">
                <time dateTime={review.reply.createdAt}>
                  {formatReviewDate(review.reply.createdAt)}
                </time>
                {review.reply.editedAt && <span> · Editada</span>}
              </p>
            </div>
            <p className="text-sm whitespace-pre-line text-ink">{review.reply.body}</p>
          </div>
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
