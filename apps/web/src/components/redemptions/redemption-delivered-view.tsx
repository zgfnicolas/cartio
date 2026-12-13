'use client';

import type { RedemptionResponse } from '@cartio/shared';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { StampCard } from '@/components/stamps/stamp-card';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { formatDeliveredDate } from '@/lib/redemptions/format-redemption';
import { useMerchantDeliveredRedemptions } from '@/lib/redemptions/use-redemptions';
import { routes } from '@/lib/routes';
import { useStampCards } from '@/lib/stamps/use-stamp-cards';

import { RedemptionHeader } from './redemption-header';

export type RedemptionDeliveredViewProps = {
  redemption: RedemptionResponse;
};

/**
 * Vista de canje entregado (`04e-canjeado-mobile` en docs/screens.md › HU-09):
 * banner de éxito anunciado, cartón actualizado del comercio y listado "Canjes" entregados.
 */
export function RedemptionDeliveredView({ redemption }: RedemptionDeliveredViewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stampCards = useStampCards({ enabled: true });
  const deliveredHistory = useMerchantDeliveredRedemptions(redemption.merchant.id, {
    enabled: true,
  });

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const merchantCard = stampCards.data?.items.find(
    (card) => card.merchant.id === redemption.merchant.id,
  );

  // Garantiza que el canje recién entregado figure en "Canjes" incluso antes de que termine el refetch.
  const deliveredItems = deliveredHistory.data?.items ?? [];
  const visibleDelivered = deliveredItems.some((item) => item.id === redemption.id)
    ? deliveredItems
    : [redemption, ...deliveredItems];

  return (
    <section className="flex flex-col gap-6">
      <RedemptionHeader label="Mis sellos" />

      <Banner tone="success" title="Canje entregado.">
        Disfrutá tu {redemption.reward.name}.
      </Banner>

      <div className="flex flex-col gap-1">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-h1 font-extrabold tracking-tight"
        >
          {redemption.merchant.name}
        </h1>
        <p className="text-sm text-ink-muted">
          Recompensa entregada:{' '}
          <strong className="font-semibold text-ink">{redemption.reward.name}</strong>
        </p>
      </div>

      {stampCards.isPending ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">Actualizando tu cartón…</span>
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
      ) : stampCards.isError ? (
        <div className="flex flex-col gap-3">
          <Banner tone="error" title="No pudimos actualizar tu cartón.">
            {stampCards.error instanceof ApiError
              ? stampCards.error.message
              : errorMessage('internal_error', 500)}
          </Banner>
          <Button
            variant="secondary"
            loading={stampCards.isFetching}
            onClick={() => void stampCards.refetch()}
          >
            Reintentar cartón
          </Button>
        </div>
      ) : merchantCard ? (
        <div className="flex flex-col gap-2">
          <StampCard
            card={merchantCard}
            heading={merchantCard.balance === 0 ? 'Cartón nuevo' : 'Tu cartón'}
          />
          {merchantCard.balance === 0 && (
            <p className="text-sm text-ink-muted">Empezás de nuevo con tu próxima visita.</p>
          )}
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        <h2 className="font-display text-xl font-bold text-ink">Canjes</h2>
        {deliveredHistory.isPending ? (
          <div role="status" aria-busy="true" className="flex flex-col gap-2">
            <span className="sr-only">Cargando tus canjes…</span>
            <Skeleton className="h-14 w-full rounded-md" />
          </div>
        ) : (
          <>
            {deliveredHistory.isError && (
              <div className="flex flex-col gap-2">
                <Banner tone="error" title="No pudimos cargar tu historial de canjes.">
                  {deliveredHistory.error instanceof ApiError
                    ? deliveredHistory.error.message
                    : errorMessage('internal_error', 500)}
                </Banner>
                <Button
                  variant="secondary"
                  loading={deliveredHistory.isFetching}
                  onClick={() => void deliveredHistory.refetch()}
                >
                  Reintentar historial
                </Button>
              </div>
            )}
            <ul
              aria-label="Canjes entregados"
              className="divide-y divide-line-muted rounded-md border-2 border-ink bg-paper shadow-md"
            >
              {visibleDelivered.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-ink">
                      {formatDeliveredDate(item.deliveredAt ?? item.createdAt)} · {item.reward.name}
                    </p>
                  </div>
                  <Badge variant="default" className="shrink-0">
                    Entregado
                  </Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Button asChild variant="secondary" className="w-full">
        <Link href={routes.stamps}>Volver a Mis sellos</Link>
      </Button>
    </section>
  );
}
