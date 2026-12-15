import type { AssistantRecommendationCard as Recommendation } from '@cartio/shared';
import Link from 'next/link';
import type { CSSProperties } from 'react';

import { Card, CardTitle } from '@/components/ui/card';
import { formatPriceArs, formatScore } from '@/lib/merchant-profile/format';
import { MERCHANT_TYPE_LABELS } from '@/lib/merchant-labels';
import { formatDistance, formatDistanceAriaLabel } from '@/lib/merchants/distance';

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? words[0]?.[1] ?? ''}`.toLocaleUpperCase('es-AR');
}

const avatarTones = ['bg-orange-soft', 'bg-blue-soft'] as const;

function RecommendationScore({ card }: { card: Recommendation }) {
  const description = card.isNew
    ? `Nuevo · ${card.reviewCount ?? 0} reseñas`
    : card.averageScore === undefined || card.averageScore === null
      ? `${card.reviewCount ?? 0} reseñas`
      : `${formatScore(card.averageScore)} · ${card.reviewCount ?? 0} reseñas`;

  return (
    <p className="font-mono text-xs text-ink-muted">
      <span aria-hidden="true" className="text-mustard">
        ★{' '}
      </span>
      {description}
    </p>
  );
}

export function AssistantRecommendationCard({
  card,
  index = 0,
}: {
  card: Recommendation;
  /** Posición en la respuesta: escalona la entrada de las tarjetas (#264). */
  index?: number;
}) {
  const typeLabel = card.typeSlug ? MERCHANT_TYPE_LABELS[card.typeSlug] : undefined;
  const avatarTone = card.merchantId.charCodeAt(0) % 2 === 0 ? avatarTones[0] : avatarTones[1];

  return (
    <Card asChild className="cartio-card-in h-full min-w-0 gap-3 p-3">
      <article style={{ '--card-index': index } as CSSProperties}>
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className={`flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-sm font-bold ${avatarTone}`}
          >
            {initials(card.name)}
          </span>
          <div className="min-w-0">
            <CardTitle as="h2" className="truncate text-base">
              {card.name}
            </CardTitle>
            {typeLabel && <p className="text-xs text-ink-muted">{typeLabel}</p>}
          </div>
        </div>

        {(card.openNow !== undefined || card.distanceMeters !== undefined) && (
          <p className="text-xs text-ink-muted">
            {card.openNow !== undefined && (card.openNow ? 'Abierto ahora' : 'Cerrado ahora')}
            {card.openNow !== undefined && card.distanceMeters !== undefined && ' · '}
            {card.distanceMeters !== undefined && (
              <span aria-label={formatDistanceAriaLabel(card.distanceMeters)}>
                {formatDistance(card.distanceMeters)}
              </span>
            )}
          </p>
        )}

        {card.menuItem && (
          <div className="min-w-0 border-t border-line-muted pt-2">
            {card.menuItem.categoryName && (
              <p className="text-xs text-ink-muted">{card.menuItem.categoryName}</p>
            )}
            <p className="break-words text-sm font-semibold">{card.menuItem.name}</p>
            <p className="font-mono text-xs">{formatPriceArs(card.menuItem.priceCents)}</p>
            <p className="font-mono text-xs text-ink-muted">
              {card.menuItem.averageScore === null
                ? 'Sin puntuación del plato'
                : `${formatScore(card.menuItem.averageScore)} · ${card.menuItem.reviewCount} reseñas del plato`}
            </p>
          </div>
        )}

        <RecommendationScore card={card} />

        {card.reviews.length > 0 && (
          <ul className="flex flex-col gap-2 border-t border-line-muted pt-2">
            {card.reviews.map((review) => (
              <li key={review.reviewId}>
                <blockquote className="break-words text-xs text-ink-muted">
                  {review.title && <span className="font-semibold text-ink">{review.title}. </span>}
                  {review.excerpt}
                </blockquote>
                <p className="font-mono text-xs text-ink-muted">Reseña · {review.overall}/5</p>
              </li>
            ))}
          </ul>
        )}

        <Link
          href={card.href}
          className="mt-auto inline-flex min-h-11 items-center font-semibold text-blue underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
        >
          Ver comercio: {card.name}
        </Link>
      </article>
    </Card>
  );
}
