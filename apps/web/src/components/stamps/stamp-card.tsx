'use client';

import type { RedemptionResponse } from '@cartio/shared';
import { Check, Gift } from 'lucide-react';
import Link from 'next/link';

import { TicketDivider } from '@/components/motion/ticket-divider';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { redemptionPath } from '@/lib/routes';
import {
  formatStampExpirationDate,
  hasReadyReward,
  type StampCardItem,
} from '@/lib/stamps/format-stamp-dates';
import { cn } from '@/lib/utils';

export type StampCardProps = {
  card: StampCardItem;
  /** Título opcional del cartón (por ejemplo, "Cartón nuevo" en `04e-canjeado-mobile`). */
  heading?: string | undefined;
  /** Canje pendiente vigente del cliente en este comercio, si existe (RN-07). */
  pendingRedemption?: RedemptionResponse | undefined;
  /** Si el cliente tiene el email verificado y puede iniciar canjes (RN-22). */
  canRedeem?: boolean | undefined;
  /** ID de la recompensa cuyo pedido de canje está en curso en este comercio. */
  requestingRewardId?: string | null | undefined;
  /** Bloquea nuevos pedidos de canje cuando ya hay uno en vuelo en cualquier comercio. */
  redemptionDisabled?: boolean | undefined;
  /** Variante del botón principal "Canjear" (para sostener un único botón naranja a la vista). */
  primaryActionVariant?: 'default' | 'secondary' | undefined;
  /** Mensaje de error al intentar pedir un canje en este comercio. */
  redemptionError?: string | null | undefined;
  /** Dispara el pedido de canje para una recompensa alcanzable. */
  onRedeem?: ((rewardId: string) => void) | undefined;
};

const MAX_VISUAL_SLOTS = 12;

function gridColumnsClass(stampCost: number): string {
  // docs/design.md › Cartón de sellos: 4 columnas para 8, 6 para 12, 5 en el resto.
  if (stampCost === 8) return 'grid-cols-4';
  if (stampCost === 12) return 'grid-cols-6';
  return 'grid-cols-5';
}

function formatMissingStamps(stampsNeeded: number): string {
  return stampsNeeded === 1 ? 'Te falta 1 sello' : `Te faltan ${stampsNeeded} sellos`;
}

function formatStampCount(count: number): string {
  return count === 1 ? '1 sello' : `${count} sellos`;
}

/**
 * Cartón de sellos de un comercio (docs/design.md › Cartón de sellos, docs/screens.md › HU-08).
 * Muestra saldo, progreso visual, próximo vencimiento (RN-06), faltante por recompensa (RN-26)
 * y estado desactivado si corresponde (RN-24).
 */
export function StampCard({
  card,
  heading,
  pendingRedemption,
  canRedeem,
  requestingRewardId = null,
  redemptionDisabled = false,
  primaryActionVariant = 'default',
  redemptionError = null,
  onRedeem,
}: StampCardProps) {
  const orderedRewards = card.rewards.toSorted((left, right) => left.stampCost - right.stampCost);
  // Prioriza la primera recompensa pendiente; si ya completó todas, toma la de menor costo alcanzable.
  const primaryReward =
    orderedRewards.find((reward) => reward.stampsNeeded > 0) ?? orderedRewards[0];
  const otherRewards = orderedRewards.filter((reward) => reward.id !== primaryReward?.id);
  const ready = hasReadyReward(card);
  const inactive = !card.merchant.active;
  const hasPending = !inactive && pendingRedemption !== undefined;
  const primaryCanRedeem =
    !inactive && !hasPending && primaryReward?.stampsNeeded === 0 && Boolean(onRedeem);
  const anyOtherReady = otherRewards.some((reward) => reward.stampsNeeded === 0);
  const isBusy = redemptionDisabled || requestingRewardId !== null;

  const cardAriaLabel = primaryReward
    ? `Cartón de sellos de ${card.merchant.name}: ${card.balance} de ${primaryReward.stampCost}`
    : `Cartón de sellos de ${card.merchant.name}: ${formatStampCount(card.balance)}`;

  const earnedSlots = primaryReward ? Math.min(card.balance, primaryReward.stampCost) : 0;
  const progressPercent = primaryReward
    ? Math.min(100, Math.round((earnedSlots / primaryReward.stampCost) * 100))
    : 0;

  return (
    <article
      aria-label={cardAriaLabel}
      className={cn(
        'flex flex-col gap-4 rounded-lg border-3 border-ink bg-paper p-4 text-ink',
        ready && !inactive ? 'shadow-[6px_6px_0_0_var(--color-lime)]' : 'shadow-lg',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold text-balance">
            {heading ?? card.merchant.name}
          </h2>
          {primaryReward ? (
            <p className="mt-0.5 text-sm text-ink-muted">
              Recompensa: {primaryReward.name} por {formatStampCount(primaryReward.stampCost)}
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-ink-muted">
              Este comercio todavía no tiene recompensas activas.
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1">
          {inactive ? (
            <>
              <Badge variant="closed">Desactivado</Badge>
              <span className="font-mono text-sm font-bold text-ink">
                {primaryReward
                  ? `${card.balance}/${primaryReward.stampCost}`
                  : formatStampCount(card.balance)}
              </span>
            </>
          ) : ready ? (
            <>
              <Badge variant="reward">
                <Gift aria-hidden="true" className="size-3.5" />
                Recompensa lista
              </Badge>
              {primaryReward && (
                <span className="font-mono text-sm font-bold text-ink">
                  {card.balance}/{primaryReward.stampCost}
                </span>
              )}
            </>
          ) : primaryReward ? (
            <span className="font-mono text-base font-bold text-ink">
              {card.balance}/{primaryReward.stampCost}
            </span>
          ) : (
            <span className="font-mono text-base font-bold text-ink">
              {formatStampCount(card.balance)}
            </span>
          )}
        </div>
      </div>

      {primaryReward && primaryReward.stampCost <= MAX_VISUAL_SLOTS && (
        <div
          aria-hidden="true"
          className={cn('grid gap-3', gridColumnsClass(primaryReward.stampCost))}
        >
          {Array.from({ length: primaryReward.stampCost }, (_, index) => {
            const isEarned = index < earnedSlots;
            const isLast = index === primaryReward.stampCost - 1;
            return (
              <div
                key={index}
                className={cn(
                  'mx-auto flex aspect-square w-full max-w-13 items-center justify-center rounded-full',
                  isEarned &&
                    isLast &&
                    'border-2 border-ink bg-lime text-ink shadow-sm ring-2 ring-ink ring-offset-2 ring-offset-paper',
                  isEarned && !isLast && 'border-2 border-ink bg-lime text-ink shadow-sm',
                  !isEarned &&
                    isLast &&
                    'border-2 border-dashed border-ink bg-orange-soft text-ink',
                  !isEarned && !isLast && 'border-2 border-dashed border-ink-muted bg-sunken',
                )}
              >
                {isLast ? (
                  <Gift className="size-5" />
                ) : isEarned ? (
                  <Check className="size-5" />
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {primaryReward && primaryReward.stampCost > MAX_VISUAL_SLOTS && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>Progreso del cartón</span>
            <span className="font-mono font-bold text-ink">
              {card.balance}/{primaryReward.stampCost}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`Progreso de ${card.merchant.name}`}
            aria-valuemin={0}
            aria-valuemax={primaryReward.stampCost}
            aria-valuenow={earnedSlots}
            className="h-4 w-full overflow-hidden rounded-full border-2 border-ink bg-sunken"
          >
            <div
              className="h-full bg-lime motion-safe:transition-[width] motion-safe:duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      <TicketDivider variant="ticket" />

      <div className="flex flex-col gap-1 text-sm">
        {primaryReward ? (
          primaryReward.stampsNeeded === 0 ? (
            <p className="text-ink">
              <strong className="font-semibold">
                {inactive ? 'Tenés sellos suficientes' : 'Completaste el cartón'}
              </strong>{' '}
              para {primaryReward.name}.
            </p>
          ) : (
            <p className="text-ink">
              <strong className="font-semibold">
                {formatMissingStamps(primaryReward.stampsNeeded)}
              </strong>{' '}
              para {primaryReward.name}.
            </p>
          )
        ) : (
          <p className="text-ink">
            Tenés <strong className="font-semibold">{formatStampCount(card.balance)}</strong>{' '}
            {card.balance === 1 ? 'vigente' : 'vigentes'}.
          </p>
        )}

        {/* RN-06 y RN-40: próximo vencimiento en zona horaria de Argentina. */}
        {card.nextExpirationAt ? (
          <p className="text-ink-muted">
            El sello más próximo vence el{' '}
            <strong className="font-semibold text-ink">
              {formatStampExpirationDate(card.nextExpirationAt)}
            </strong>
            .
          </p>
        ) : (
          <p className="text-ink-muted">No tenés sellos vigentes en este comercio.</p>
        )}
      </div>

      {/* RN-24: un comercio desactivado deja ver el cartón pero bloquea sumar y canjear. */}
      {inactive && (
        <Banner tone="neutral" announce={false} title="Comercio desactivado.">
          Conservás tu cartón, pero por ahora no se pueden sumar sellos ni canjear.
        </Banner>
      )}

      {/* RN-07: si ya hay un canje pendiente en este comercio, permite volver directo al código. */}
      {hasPending && (
        <div className="flex flex-col gap-2">
          <Button asChild variant="secondary" className="w-full">
            <Link
              href={redemptionPath(pendingRedemption.id)}
              aria-label={`Ver código de canje en ${card.merchant.name}`}
            >
              Ver código de canje
            </Link>
          </Button>
          <p className="text-xs text-ink-muted">
            Tenés un canje pendiente por {pendingRedemption.reward.name}.
          </p>
        </div>
      )}

      {/* HU-09 (04c-carton-completo-mobile): acción primaria "Canjear" debajo del cartón completo. */}
      {primaryCanRedeem && canRedeem && primaryReward && (
        <div className="flex flex-col gap-2">
          <Button
            variant={primaryActionVariant}
            className="w-full"
            loading={requestingRewardId === primaryReward.id}
            disabled={isBusy && requestingRewardId !== primaryReward.id}
            aria-label={`Canjear ${primaryReward.name} en ${card.merchant.name}`}
            onClick={() => onRedeem?.(primaryReward.id)}
          >
            <Gift aria-hidden="true" />
            Canjear
          </Button>
          <p className="text-xs text-ink-muted">
            Pedí el canje cuando estés en el comercio: el código dura 15 minutos. Los sellos se
            descuentan recién cuando la caja lo entrega.
          </p>
        </div>
      )}

      {/* RN-22: sin email verificado, informa por qué no se puede iniciar el canje todavía. */}
      {!inactive && !hasPending && ready && canRedeem === false && (
        <p className="text-xs font-medium text-ink-muted">
          Verificá tu email para canjear recompensas.
        </p>
      )}

      {redemptionError && <Banner tone="error">{redemptionError}</Banner>}

      {/* RN-26: un comercio puede tener varias recompensas activas. */}
      {otherRewards.length > 0 && (
        <div className="border-t border-line-muted pt-3">
          <h3 className="font-display text-sm font-bold text-ink">Otras recompensas</h3>
          <ul className="mt-2 divide-y divide-line-muted text-sm">
            {otherRewards.map((reward) => {
              const rewardCanRedeem =
                !inactive && !hasPending && reward.stampsNeeded === 0 && Boolean(onRedeem);
              return (
                <li key={reward.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{reward.name}</p>
                    <p className="font-mono text-xs text-ink-muted">
                      {formatStampCount(reward.stampCost)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-right">
                    {rewardCanRedeem && canRedeem ? (
                      <Button
                        variant="secondary"
                        loading={requestingRewardId === reward.id}
                        disabled={isBusy && requestingRewardId !== reward.id}
                        aria-label={`Canjear ${reward.name} en ${card.merchant.name}`}
                        onClick={() => onRedeem?.(reward.id)}
                      >
                        Canjear
                      </Button>
                    ) : reward.stampsNeeded === 0 && !inactive ? (
                      <Badge variant="reward">Recompensa lista</Badge>
                    ) : reward.stampsNeeded === 0 ? (
                      <span className="text-xs font-medium text-ink-muted">Saldo suficiente</span>
                    ) : (
                      <span className="text-xs font-medium text-ink-muted">
                        {formatMissingStamps(reward.stampsNeeded)}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {!primaryCanRedeem &&
            anyOtherReady &&
            !inactive &&
            !hasPending &&
            canRedeem &&
            onRedeem && (
              <p className="mt-2 text-xs text-ink-muted">
                Pedí el canje cuando estés en el comercio: el código dura 15 minutos. Los sellos se
                descuentan recién cuando la caja lo entrega.
              </p>
            )}
        </div>
      )}
    </article>
  );
}
