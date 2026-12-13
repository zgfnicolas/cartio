'use client';

import { redemptionItemParamsSchema } from '@cartio/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Clock, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { ResultScreen, resultLinkClassName } from '@/components/result-screen';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import {
  computeRemainingSeconds,
  createRedemptionIdempotencyKey,
  isTransientRedemptionError,
} from '@/lib/redemptions/format-redemption';
import {
  pendingRedemptionsQueryKey,
  REDEMPTION_POLL_INTERVAL_MS,
  useCancelRedemption,
  useRedemption,
  useRequestRedemption,
} from '@/lib/redemptions/use-redemptions';
import { redemptionPath, routes } from '@/lib/routes';
import { stampCardsQueryKey } from '@/lib/stamps/use-stamp-cards';

import { RedemptionDeliveredView } from './redemption-delivered-view';
import { RedemptionHeader } from './redemption-header';
import { RedemptionPendingView } from './redemption-pending-view';

export type RedemptionScreenProps = {
  redemptionId: string;
  /** Permite acortar el intervalo de polling en tests. */
  pollIntervalMs?: number;
};

const cancelRaceCodes = new Set([
  'redemption_already_delivered',
  'redemption_expired',
  'redemption_already_cancelled',
]);

function RedemptionSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col items-center gap-5">
      <span className="sr-only">Cargando tu canje…</span>
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-36 w-full rounded-lg" />
      <Skeleton className="h-16 w-full rounded-md" />
      <Skeleton className="h-12 w-full rounded-md" />
    </div>
  );
}

/**
 * Pantalla privada de canje del cliente (`/canjes/[redemptionId]`, docs/screens.md › HU-09):
 * muestra el código de 6 dígitos con tiempo restante (`04d`), actualiza el estado al entregarse
 * (`04e`) o vencer (`RN-07`) con anuncios accesibles, y permite cancelar con confirmación.
 */
export function RedemptionScreen({
  redemptionId,
  pollIntervalMs = REDEMPTION_POLL_INTERVAL_MS,
}: RedemptionScreenProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const userQuery = useCurrentUser();
  const profile = userQuery.data;

  const validId = redemptionItemParamsSchema.safeParse({ redemptionId }).success;
  const isCustomer = profile?.role === 'customer';

  const redemptionQuery = useRedemption(redemptionId, {
    enabled: validId && isCustomer,
    pollIntervalMs,
  });
  const cancelRedemption = useCancelRedemption();
  const requestRedemption = useRequestRedemption();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [retryRequestError, setRetryRequestError] = useState<string | null>(null);
  const [cancelledByUser, setCancelledByUser] = useState(false);

  const wasPendingRef = useRef(false);
  const cancelledByUserRef = useRef(false);
  const expiredRefetchTriggeredRef = useRef(false);
  const cancellingRef = useRef(false);
  const requestingAgainRef = useRef(false);
  const retryKeyRef = useRef<{ rewardId: string; key: string } | null>(null);

  const redemption = redemptionQuery.data;
  const status = redemption?.status;

  // Detecta la salida en vivo desde `pending` para refrescar cartones y pendientes en caché.
  useEffect(() => {
    if (status === 'pending') {
      wasPendingRef.current = true;
      return;
    }
    if (!status || !wasPendingRef.current) return;
    wasPendingRef.current = false;
    // `useCancelRedemption.onSuccess` ya invalidó estas queries cuando canceló el propio usuario.
    if (!cancelledByUserRef.current) {
      void queryClient.invalidateQueries({ queryKey: stampCardsQueryKey });
      void queryClient.invalidateQueries({ queryKey: pendingRedemptionsQueryKey });
    }
  }, [status, queryClient]);

  // Cuenta regresiva cada 1 s mientras el canje está pendiente.
  useEffect(() => {
    if (status !== 'pending') return;
    expiredRefetchTriggeredRef.current = false;
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [status]);

  const secondsLeft =
    status === 'pending' && redemption ? computeRemainingSeconds(redemption.expiresAt, nowMs) : 0;

  // Al llegar el contador local a 00:00, consulta de inmediato a la API para confirmar `expired` (RN-07).
  const { refetch: refetchRedemption } = redemptionQuery;
  useEffect(() => {
    if (status !== 'pending' || secondsLeft > 0) return;
    if (expiredRefetchTriggeredRef.current) return;
    expiredRefetchTriggeredRef.current = true;
    void refetchRedemption();
  }, [status, secondsLeft, refetchRedemption]);

  async function handleConfirmCancel() {
    if (cancellingRef.current) return;
    cancellingRef.current = true;
    setCancelError(null);
    try {
      await cancelRedemption.mutateAsync(redemptionId);
      cancelledByUserRef.current = true;
      setCancelledByUser(true);
      setConfirmOpen(false);
    } catch (error) {
      if (error instanceof ApiError && cancelRaceCodes.has(error.code)) {
        setConfirmOpen(false);
        void redemptionQuery.refetch();
        return;
      }
      setCancelError(
        error instanceof ApiError ? error.message : errorMessage('internal_error', 500),
      );
    } finally {
      cancellingRef.current = false;
    }
  }

  async function handleRequestAgain(rewardId: string) {
    if (requestingAgainRef.current) return;
    requestingAgainRef.current = true;
    setRetryRequestError(null);

    const idempotencyKey =
      retryKeyRef.current?.rewardId === rewardId
        ? retryKeyRef.current.key
        : createRedemptionIdempotencyKey();
    retryKeyRef.current = { rewardId, key: idempotencyKey };

    try {
      const next = await requestRedemption.mutateAsync({ rewardId, idempotencyKey });
      retryKeyRef.current = null;
      router.push(redemptionPath(next.id));
    } catch (error) {
      if (!(error instanceof ApiError && isTransientRedemptionError(error))) {
        retryKeyRef.current = null;
      }
      setRetryRequestError(
        error instanceof ApiError ? error.message : errorMessage('internal_error', 500),
      );
    } finally {
      requestingAgainRef.current = false;
    }
  }

  if (userQuery.isPending) {
    return (
      <section className="flex flex-col gap-6">
        <RedemptionHeader label="Canje" />
        <RedemptionSkeleton />
      </section>
    );
  }

  if (userQuery.isError || !profile) {
    return (
      <section className="flex flex-col gap-6">
        <RedemptionHeader label="Canje" />
        <Card role="alert" className="items-start gap-3">
          <h1 className="font-display text-xl font-bold">No pudimos cargar tu perfil</h1>
          <p className="text-sm text-ink-muted">
            {userQuery.error instanceof ApiError
              ? userQuery.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button
            variant="secondary"
            loading={userQuery.isFetching}
            onClick={() => void userQuery.refetch()}
          >
            Reintentar
          </Button>
        </Card>
      </section>
    );
  }

  // RN-27: un administrador no tiene canjes de cliente.
  if (profile.role !== 'customer') {
    return (
      <section className="flex flex-col gap-6">
        <RedemptionHeader label="Canje" />
        <Card className="items-start gap-3">
          <h1 className="font-display text-h1 font-extrabold">Canje</h1>
          <p className="text-sm text-ink-muted">Esta pantalla es solo para clientes.</p>
          <Button asChild variant="secondary">
            <Link href={routes.home}>Volver al inicio</Link>
          </Button>
        </Card>
      </section>
    );
  }

  if (!validId) {
    return (
      <section className="flex flex-1 flex-col gap-4">
        <RedemptionHeader label="Canje" />
        <ResultScreen
          tone="error"
          icon={CircleAlert}
          eyebrow="Error · canje no encontrado"
          title="No encontramos este canje"
          primaryAction={
            <Button asChild variant="secondary" className="w-full">
              <Link href={routes.stamps}>Volver a Mis sellos</Link>
            </Button>
          }
        >
          El enlace del canje no es válido o ya no está disponible.
        </ResultScreen>
      </section>
    );
  }

  if (redemptionQuery.isPending) {
    return (
      <section className="flex flex-col gap-6">
        <RedemptionHeader label="Canje" />
        <RedemptionSkeleton />
      </section>
    );
  }

  if (redemptionQuery.isError && !redemption) {
    const isNotFound =
      redemptionQuery.error instanceof ApiError && redemptionQuery.error.status === 404;

    if (isNotFound) {
      return (
        <section className="flex flex-1 flex-col gap-4">
          <RedemptionHeader label="Canje" />
          <ResultScreen
            tone="error"
            icon={CircleAlert}
            eyebrow="Error · canje no encontrado"
            title="No encontramos este canje"
            primaryAction={
              <Button asChild variant="secondary" className="w-full">
                <Link href={routes.stamps}>Volver a Mis sellos</Link>
              </Button>
            }
          >
            Revisá tus cartones para ver si tenés otro canje disponible.
          </ResultScreen>
        </section>
      );
    }

    return (
      <section className="flex flex-col gap-6">
        <RedemptionHeader label="Canje" />
        <Card role="alert" className="items-start gap-3">
          <h1 className="font-display text-xl font-bold">No pudimos cargar tu canje</h1>
          <p className="text-sm text-ink-muted">
            {redemptionQuery.error instanceof ApiError
              ? redemptionQuery.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              loading={redemptionQuery.isFetching}
              onClick={() => void redemptionQuery.refetch()}
            >
              Reintentar
            </Button>
            <Button asChild variant="secondary">
              <Link href={routes.stamps}>Volver a Mis sellos</Link>
            </Button>
          </div>
        </Card>
      </section>
    );
  }

  if (!redemption) return null;

  if (redemption.status === 'delivered') {
    return <RedemptionDeliveredView redemption={redemption} />;
  }

  if (redemption.status === 'expired') {
    return (
      <section className="flex flex-1 flex-col gap-4">
        <RedemptionHeader label="Canje" />
        <ResultScreen
          tone="notice"
          icon={Clock}
          eyebrow="Aviso · código vencido"
          title="Este código venció"
          primaryAction={
            profile.emailVerified ? (
              <div className="flex flex-col gap-3">
                {retryRequestError && <Banner tone="error">{retryRequestError}</Banner>}
                <Button
                  className="w-full"
                  loading={requestRedemption.isPending}
                  onClick={() => void handleRequestAgain(redemption.reward.id)}
                >
                  Pedir canje nuevo
                </Button>
              </div>
            ) : (
              <Button asChild variant="secondary" className="w-full">
                <Link href={routes.stamps}>Volver a Mis sellos</Link>
              </Button>
            )
          }
          secondaryAction={
            profile.emailVerified ? (
              <Link href={routes.stamps} className={resultLinkClassName}>
                Volver a Mis sellos
              </Link>
            ) : undefined
          }
        >
          El código dura 15 minutos. No perdiste ningún sello: cuando estés en{' '}
          {redemption.merchant.name}, podés pedir un canje nuevo por {redemption.reward.name}.
        </ResultScreen>
      </section>
    );
  }

  if (redemption.status === 'cancelled') {
    return (
      <section className="flex flex-1 flex-col gap-4">
        <RedemptionHeader label="Canje" />
        <ResultScreen
          tone="notice"
          icon={XCircle}
          eyebrow="Aviso · canje cancelado"
          title="Canje cancelado"
          primaryAction={
            <Button asChild variant="secondary" className="w-full">
              <Link href={routes.stamps}>Volver a Mis sellos</Link>
            </Button>
          }
        >
          {cancelledByUser
            ? `Cancelaste este canje en ${redemption.merchant.name}. Conservás todos tus sellos y podés pedir otro cuando estés en el comercio.`
            : `Este canje en ${redemption.merchant.name} fue cancelado y el código ya no sirve. Conservás tus sellos según el estado del comercio.`}
        </ResultScreen>
      </section>
    );
  }

  const refreshError = redemptionQuery.isError
    ? redemptionQuery.error instanceof ApiError
      ? redemptionQuery.error.message
      : errorMessage('internal_error', 500)
    : null;

  return (
    <RedemptionPendingView
      redemption={redemption}
      secondsLeft={secondsLeft}
      emailVerified={profile.emailVerified}
      refreshError={refreshError}
      isRefreshing={redemptionQuery.isFetching}
      onRefresh={() => void redemptionQuery.refetch()}
      confirmOpen={confirmOpen}
      onConfirmOpenChange={(open) => {
        setConfirmOpen(open);
        if (!open) setCancelError(null);
      }}
      cancelError={cancelError}
      isCancelling={cancelRedemption.isPending}
      onConfirmCancel={() => void handleConfirmCancel()}
    />
  );
}
