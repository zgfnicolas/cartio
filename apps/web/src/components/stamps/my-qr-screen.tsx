'use client';

import { RefreshCw, X } from 'lucide-react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';

import { EmailVerificationNotice } from '@/components/auth/email-verification-notice';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { routes } from '@/lib/routes';
import {
  CUSTOMER_QR_REFRESH_MS,
  CUSTOMER_QR_TTL_MS,
  useCustomerQr,
} from '@/lib/stamps/use-customer-qr';

const REFRESH_SECONDS = CUSTOMER_QR_REFRESH_MS / 1000;

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.min(REFRESH_SECONDS, seconds));
  return `0:${String(safe).padStart(2, '0')}`;
}

/**
 * Calcula los segundos restantes usando solo el reloj local (`updatedAt` vs `now`) para no
 * depender de desfases entre el reloj del dispositivo y el servidor (RN-03).
 */
function computeSecondsLeft(updatedAt: number, now: number): number {
  const elapsedMs = Math.max(0, now - updatedAt);
  const remainingMs = Math.max(0, CUSTOMER_QR_REFRESH_MS - elapsedMs);
  return Math.min(REFRESH_SECONDS, Math.ceil(remainingMs / 1000));
}

function isTokenExpired(updatedAt: number, now: number): boolean {
  return updatedAt > 0 && now - updatedAt >= CUSTOMER_QR_TTL_MS;
}

function firstNameOf(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function MyQrHeader() {
  return (
    <header className="flex items-center gap-3">
      <Link
        href={routes.home}
        aria-label="Cerrar"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm border-2 border-ink bg-paper text-ink shadow-sm motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-md active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0"
      >
        <X aria-hidden="true" className="size-5" />
      </Link>
      <span className="font-display text-lg font-bold text-ink">Mi QR</span>
    </header>
  );
}

function MyQrSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col items-center gap-4">
      <span className="sr-only">Cargando tu QR…</span>
      <Skeleton className="h-8 w-56" />
      <Skeleton className="aspect-square w-full max-w-72 rounded-md" />
      <Skeleton className="h-4 w-48" />
    </div>
  );
}

export function MyQrScreen() {
  const userQuery = useCurrentUser();
  const profile = userQuery.data;

  // RN-22 y RN-27: solo clientes con email verificado emiten QR del cliente.
  const canIssueQr = profile?.role === 'customer' && profile.emailVerified === true;
  const qrQuery = useCustomerQr(canIssueQr);

  const [now, setNow] = useState(() => Date.now());
  const [renewalCount, setRenewalCount] = useState(0);
  const [seenToken, setSeenToken] = useState<string | null>(null);

  const currentToken = qrQuery.data?.token ?? null;
  if (currentToken !== null && currentToken !== seenToken) {
    if (seenToken !== null) {
      setRenewalCount((count) => count + 1);
    }
    setSeenToken(currentToken);
    setNow(qrQuery.dataUpdatedAt);
  }

  useEffect(() => {
    if (!qrQuery.data) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [qrQuery.data]);

  if (userQuery.isPending) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
        <MyQrHeader />
        <div className="flex flex-1 flex-col justify-center">
          <MyQrSkeleton />
        </div>
      </div>
    );
  }

  if (userQuery.isError || !profile) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
        <MyQrHeader />
        <div className="flex flex-1 flex-col justify-center">
          <Card role="alert" className="items-start gap-3">
            <h1 className="font-display text-h1 font-extrabold">No pudimos cargar tu perfil</h1>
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
        </div>
      </div>
    );
  }

  // RN-27: un administrador no opera como cliente.
  if (profile.role !== 'customer') {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
        <MyQrHeader />
        <div className="flex flex-1 flex-col justify-center">
          <Card className="items-start gap-3">
            <h1 className="font-display text-h1 font-extrabold">Mi QR</h1>
            <p className="text-sm text-ink-muted">Esta pantalla es solo para clientes.</p>
            <Button asChild variant="secondary">
              <Link href={routes.home}>Volver al inicio</Link>
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  // RN-22: sin email verificado se muestra el aviso para verificar antes de emitir el QR.
  if (!profile.emailVerified) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
        <MyQrHeader />
        <div className="flex flex-1 flex-col justify-center gap-4">
          <h1 className="font-display text-h1 font-extrabold tracking-tight">Mi QR</h1>
          <EmailVerificationNotice />
        </div>
      </div>
    );
  }

  const secondsLeft = qrQuery.data
    ? computeSecondsLeft(qrQuery.dataUpdatedAt, now)
    : REFRESH_SECONDS;
  const expired = qrQuery.data ? isTokenExpired(qrQuery.dataUpdatedAt, now) : false;
  const progressPercent = Math.round((secondsLeft / REFRESH_SECONDS) * 100);
  // Cambia el texto en cada renovación para que los lectores de pantalla anuncien también la 2.ª, 3.ª, etc.
  const statusAnnouncement =
    renewalCount === 0 ? '' : renewalCount === 1 ? 'QR renovado' : `QR renovado (${renewalCount})`;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
      <MyQrHeader />

      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <div className="flex flex-col items-center gap-1.5 text-center">
          <h1 className="font-display text-h1 font-extrabold tracking-tight">
            Mostrale este QR a la caja
          </h1>
          <p className="text-sm text-ink-muted">
            La persona de la caja lo escanea y confirma tu visita.
          </p>
        </div>

        <p role="status" className="sr-only">
          {statusAnnouncement}
        </p>

        {qrQuery.isPending ? (
          <MyQrSkeleton />
        ) : (qrQuery.isError && !qrQuery.data) || expired ? (
          <Card role="alert" className="w-full items-start gap-3">
            <p className="font-display text-lg font-bold">
              {expired ? 'Tu QR venció' : 'No pudimos generar tu QR'}
            </p>
            <p className="text-sm text-ink-muted">
              {qrQuery.isError
                ? qrQuery.error instanceof ApiError
                  ? qrQuery.error.message
                  : errorMessage('internal_error', 500)
                : 'Por seguridad, el código vence al minuto. Generá uno nuevo para mostrar en la caja.'}
            </p>
            <Button
              variant="secondary"
              loading={qrQuery.isFetching}
              onClick={() => void qrQuery.refetch()}
            >
              {expired ? 'Generar QR nuevo' : 'Reintentar'}
            </Button>
          </Card>
        ) : (
          <>
            {/* docs/design.md: stroke-thick (border-3) y alto contraste para el QR del cliente (RN-03). */}
            <Card className="w-full items-center gap-5 border-3 border-ink bg-paper p-6 shadow-lg">
              <div className="flex w-full max-w-72 items-center justify-center rounded-md bg-paper p-3">
                <QRCodeSVG
                  value={qrQuery.data.token}
                  size={260}
                  bgColor="var(--color-paper)"
                  fgColor="var(--color-ink)"
                  level="M"
                  aria-label="Tu QR para sumar un sello"
                  title="Tu QR para sumar un sello"
                  className="h-auto w-full"
                />
              </div>

              <div className="flex w-full flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-ink-muted">
                    {qrQuery.isFetching
                      ? 'Renovando…'
                      : secondsLeft > 0
                        ? 'Se renueva en'
                        : 'Esperando renovación'}
                  </span>
                  <span className="font-mono font-bold text-ink tabular-nums">
                    {formatCountdown(secondsLeft)}
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-label="Tiempo restante para renovar el QR"
                  aria-valuemin={0}
                  aria-valuemax={REFRESH_SECONDS}
                  aria-valuenow={secondsLeft}
                  className="h-3 w-full overflow-hidden rounded-full border-2 border-ink bg-sunken"
                >
                  <div
                    className="h-full bg-ink motion-safe:transition-[width] motion-safe:duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              {qrQuery.isError && (
                <div
                  role="alert"
                  className="w-full rounded-sm border-2 border-error bg-paper p-3 text-sm text-error"
                >
                  {qrQuery.error instanceof ApiError
                    ? qrQuery.error.message
                    : errorMessage('internal_error', 500)}
                </div>
              )}

              <Button
                variant="secondary"
                loading={qrQuery.isFetching}
                onClick={() => void qrQuery.refetch()}
                className="w-full"
              >
                <RefreshCw aria-hidden="true" />
                Renovar ahora
              </Button>
            </Card>

            <div className="w-full rounded-md border-2 border-ink bg-orange-soft p-3 text-center text-sm text-ink">
              Es de un solo uso y cambia cada 30 segundos, así una captura no sirve.
            </div>

            <p className="text-center text-xs text-ink-muted">
              {firstNameOf(profile.name)} · subí el brillo si la caja no lo lee
            </p>
          </>
        )}
      </div>
    </div>
  );
}
