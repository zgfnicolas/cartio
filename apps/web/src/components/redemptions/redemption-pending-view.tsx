'use client';

import type { RedemptionResponse } from '@cartio/shared';
import { RefreshCw } from 'lucide-react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { RedemptionCodeBox } from './redemption-code-box';
import { RedemptionHeader } from './redemption-header';

export type RedemptionPendingViewProps = {
  redemption: RedemptionResponse;
  secondsLeft: number;
  emailVerified: boolean;
  refreshError: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  confirmOpen: boolean;
  onConfirmOpenChange: (open: boolean) => void;
  cancelError: string | null;
  isCancelling: boolean;
  onConfirmCancel: () => void;
};

/**
 * Vista de código pendiente para mostrar en caja (`04d-canje-mobile` en docs/screens.md › HU-09):
 * código grande de 6 dígitos con cuenta regresiva, banner info, actualización de estado y diálogo
 * de confirmación accesible antes de cancelar.
 */
export function RedemptionPendingView({
  redemption,
  secondsLeft,
  emailVerified,
  refreshError,
  isRefreshing,
  onRefresh,
  confirmOpen,
  onConfirmOpenChange,
  cancelError,
  isCancelling,
  onConfirmCancel,
}: RedemptionPendingViewProps) {
  // Anuncia solo el hito del último minuto (nunca cada segundo ni cuando el diálogo deja el fondo inert).
  const milestoneAnnouncement =
    !confirmOpen && secondsLeft > 0 && secondsLeft <= 60
      ? 'Falta menos de un minuto para que venza el código de canje.'
      : '';

  return (
    <section className="flex flex-col gap-5">
      <RedemptionHeader label="Canje" />

      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-xs font-medium text-ink-muted">{redemption.merchant.name}</p>
        <h1 className="font-display text-h1 font-extrabold tracking-tight text-balance">
          Mostrale este código a la caja
        </h1>
        <p className="text-sm text-ink-muted">
          Recompensa: <strong className="font-semibold text-ink">{redemption.reward.name}</strong>
        </p>
      </div>

      <p role="status" className="sr-only">
        {milestoneAnnouncement}
      </p>

      <RedemptionCodeBox code={redemption.code} secondsLeft={secondsLeft} />

      <Banner tone="info" announce={false}>
        Es de un solo uso. La persona de la caja lo ingresa y te entrega la recompensa.
      </Banner>

      {(refreshError !== null || secondsLeft === 0) && (
        <div className="flex flex-col gap-2">
          {refreshError !== null && <Banner tone="error">{refreshError}</Banner>}
          <Button variant="secondary" loading={isRefreshing} onClick={onRefresh} className="w-full">
            <RefreshCw aria-hidden="true" />
            Actualizar estado
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2 pt-2">
        {emailVerified ? (
          <Button
            variant="destructive"
            className="w-full"
            onClick={() => onConfirmOpenChange(true)}
          >
            Cancelar canje
          </Button>
        ) : (
          <Banner tone="warning" announce={false} title="Email sin verificar.">
            Verificá tu email para poder cancelar este canje.
          </Banner>
        )}
        <p className="text-center text-xs text-ink-muted">
          Si lo cancelás o vence, no perdés ningún sello.
        </p>
      </div>

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!isCancelling) onConfirmOpenChange(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Cancelar este canje?</DialogTitle>
            <DialogDescription>
              El código deja de servir y conservás todos tus sellos. Podés pedir otro cuando estés
              en el comercio.
            </DialogDescription>
          </DialogHeader>

          {cancelError && <Banner tone="error">{cancelError}</Banner>}

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary" autoFocus disabled={isCancelling}>
                Seguir con el código
              </Button>
            </DialogClose>
            <Button variant="destructive" loading={isCancelling} onClick={onConfirmCancel}>
              Cancelar canje
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
