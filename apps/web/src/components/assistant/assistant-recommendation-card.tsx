import type { AssistantRecommendationCard as Recommendation } from '@cartio/shared';
import { Star } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';

import { Card } from '@/components/ui/card';
import { formatHighlights, formatOpensAt } from '@/lib/assistant/assistant-explanation';
import { formatPriceArs, formatScore } from '@/lib/merchant-profile/format';
import { MERCHANT_TYPE_LABELS } from '@/lib/merchant-labels';
import { formatDistance, formatDistanceAriaLabel } from '@/lib/merchants/distance';

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? words[0]?.[1] ?? ''}`.toLocaleUpperCase('es-AR');
}

const avatarTones = ['bg-orange-soft', 'bg-blue-soft'] as const;

function scoreText(card: Recommendation): string {
  const reviews = `${card.reviewCount ?? 0} reseñas`;
  if (card.isNew) return `Nuevo · ${reviews}`;
  if (card.averageScore === undefined || card.averageScore === null) return reviews;
  return `${formatScore(card.averageScore)} · ${reviews}`;
}

/**
 * Un comercio que recomienda el asistente (#269): una fila compacta que es entera un enlace a la
 * ficha, pensada para el ancho del panel. Lleva el puesto en el orden del servidor (Puntaje
 * ajustado, HU-11), el plato y su precio, la puntuación y, si viene, una cita sin autor.
 */
export function AssistantRecommendationCard({
  card,
  index = 0,
  onNavigate,
}: {
  card: Recommendation;
  /** Posición en la respuesta: el número visible y la entrada escalonada (#264). */
  index?: number;
  /** Al tocar el enlace, por ejemplo para cerrar el panel en el celular. */
  onNavigate?: () => void;
}) {
  const typeLabel = card.typeSlug ? MERCHANT_TYPE_LABELS[card.typeSlug] : undefined;
  const avatarTone = card.merchantId.charCodeAt(0) % 2 === 0 ? avatarTones[0] : avatarTones[1];
  const review = card.reviews[0];
  const highlights = formatHighlights(card);
  const details = [
    typeLabel,
    card.openNow === undefined ? undefined : card.openNow ? 'Abierto ahora' : 'Cerrado ahora',
    formatOpensAt(card),
  ].filter(Boolean);

  return (
    <Card asChild interactive className="cartio-card-in flex min-w-0 gap-3 p-3">
      <Link
        href={card.href}
        onClick={() => onNavigate?.()}
        style={{ '--card-index': index } as CSSProperties}
      >
        <div className="flex shrink-0 flex-col items-center gap-1.5">
          <span aria-hidden="true" className="font-mono text-xs font-bold text-ink-muted">
            {index + 1}
          </span>
          <span
            aria-hidden="true"
            className={`flex size-10 items-center justify-center rounded-full border-2 border-ink font-display text-sm font-bold ${avatarTone}`}
          >
            {initials(card.name)}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="line-clamp-2 font-sans text-base leading-tight font-bold break-words">
            {card.name}
          </p>
          {(details.length > 0 || card.distanceMeters !== undefined) && (
            <p className="text-xs text-ink-muted">
              {details.join(' · ')}
              {details.length > 0 && card.distanceMeters !== undefined && ' · '}
              {card.distanceMeters !== undefined && (
                <span aria-label={formatDistanceAriaLabel(card.distanceMeters)}>
                  {formatDistance(card.distanceMeters)}
                </span>
              )}
            </p>
          )}

          {card.menuItem && (
            <p className="flex min-w-0 items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate font-semibold">{card.menuItem.name}</span>
              <span className="shrink-0 font-mono text-xs">
                {formatPriceArs(card.menuItem.priceCents)}
              </span>
            </p>
          )}

          <p className="flex items-center gap-1 font-mono text-xs text-ink-muted">
            <Star aria-hidden="true" className="size-3.5 shrink-0 fill-mustard text-mustard" />
            {scoreText(card)}
          </p>

          {highlights.length > 0 && (
            <p className="text-xs break-words text-ink-muted">
              <span className="font-semibold text-ink">Por qué: </span>
              {highlights.map((item, position) => (
                <span key={item.key}>
                  {position > 0 && ' · '}
                  <span aria-label={item.ariaLabel}>{item.text}</span>
                </span>
              ))}
            </p>
          )}

          {review && (
            <blockquote className="line-clamp-2 text-xs break-words text-ink-muted">
              <span className="font-mono font-semibold text-ink">{review.overall}/5</span>{' '}
              {review.title && <span className="font-semibold text-ink">{review.title}. </span>}
              {review.excerpt}
            </blockquote>
          )}
        </div>
      </Link>
    </Card>
  );
}
