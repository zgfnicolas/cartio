'use client';

import { ArrowLeft, RefreshCw } from 'lucide-react';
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
import { CUSTOMER_QR_REFRESH_MS, useCustomerQr } from '@/lib/stamps/use-customer-qr';

const REFRESH_SECONDS = CUSTOMER_QR_REFRESH_MS / 1000;

function computeSecondsLeft(expiresAt: string, updatedAt: number, now: number): number {
  const nextRefreshMs = updatedAt + CUSTOMER_QR_REFRESH_MS - now;
  const expiresMs = Date.parse(expiresAt) - now;
  const remainingMs = Number.isNaN(expiresMs) ? nextRefreshMs : Math.min(nextRefreshMs, expiresMs);
  return Math.max(0, Math.min(REFRESH_SECONDS, Math.ceil(remainingMs / 1000)));
}

function firstNameOf(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function MyQrHeader() {
  return (
    <header className="flex items-center justify-between gap-4">
      <Link
        href={routes.home}
        className="inline-flex min-h-11 items-center gap-1.5 font-sans text-sm font-semibold text-blue underline underline-offset-4"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Volver
      </Link>
    </header>
  );
}

function MyQrSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col items-center gap-4">
      <span className="sr-only">Cargando tu QR…</span>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="aspect-square w-full max-w-72 rounded-md" />
      <Skeleton className="h-4 w-48" />
    </div>
  );
}

export function MyQrScreen() {
  const userQuery = useCurrentUser();
  const profile = userQuery.data;

  // RN-22 y RN-27: solo clientes con email verificado emiten QR personal.
  const canIssueQr = profile?.role === 'customer' && profile.emailVerified === true;
  const qrQuery = useCustomerQr(canIssueQr);

  const [now, setNow] = useState(() => Date.now());
  const [announcement, setAnnouncement] = useState('');
  const [seenToken, setSeenToken] = useState<string | null>(null);

  const currentToken = qrQuery.data?.token ?? null;
  if (currentToken !== null && currentToken !== seenToken) {
    if (seenToken !== null) {
      setAnnouncement('QR renovado');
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
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col justify-center gap-6 px-4 py-6">
        <MyQrHeader />
        <MyQrSkeleton />
      </div>
    );
  }

  if (userQuery.isError || !profile) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col justify-center gap-6 px-4 py-6">
        <MyQrHeader />
        <Card role="alert" className="items-start gap-3">
          <h1 className="font-display text-2xl font-extrabold">No pudimos cargar tu perfil</h1>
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
    );
  }

  // RN-27: un administrador no opera como cliente.
  if (profile.role !== 'customer') {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col justify-center gap-6 px-4 py-6">
        <MyQrHeader />
        <Card className="items-start gap-3">
          <h1 className="font-display text-2xl font-extrabold">Mi QR</h1>
          <p className="text-sm text-ink-muted">Esta pantalla es solo para clientes.</p>
          <Button asChild variant="secondary">
            <Link href={routes.home}>Volver al inicio</Link>
          </Button>
        </Card>
      </div>
    );
  }

  // RN-22: sin email verificado se muestra el aviso para verificar antes de emitir el QR.
  if (!profile.emailVerified) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col justify-center gap-6 px-4 py-6">
        <MyQrHeader />
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Mi QR</h1>
        <EmailVerificationNotice />
      </div>
    );
  }

  const secondsLeft = qrQuery.data
    ? computeSecondsLeft(qrQuery.data.expiresAt, qrQuery.dataUpdatedAt, now)
    : REFRESH_SECONDS;
  const progressPercent = Math.round((secondsLeft / REFRESH_SECONDS) * 100);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
      <MyQrHeader />

      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        <div className="flex flex-col items-center gap-1 text-center">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Mi QR</h1>
          <p className="text-sm text-ink-muted">
            Mostrá este código en la caja para sumar un sello.
          </p>
        </div>

        <p role="status" className="sr-only">
          {announcement}
        </p>

        {qrQuery.isPending ? (
          <MyQrSkeleton />
        ) : qrQuery.isError && !qrQuery.data ? (
          <Card role="alert" className="w-full items-start gap-3">
            <p className="font-display text-lg font-bold">No pudimos generar tu QR</p>
            <p className="text-sm text-ink-muted">
              {qrQuery.error instanceof ApiError
                ? qrQuery.error.message
                : errorMessage('internal_error', 500)}
            </p>
            <Button
              variant="secondary"
              loading={qrQuery.isFetching}
              onClick={() => void qrQuery.refetch()}
            >
              Reintentar
            </Button>
          </Card>
        ) : (
          <Card className="w-full items-center gap-5 border-2 border-ink bg-paper p-6 shadow-lg">
            {/* RN-03: QR SVG de alto contraste (#111111 sobre #ffffff) con quiet zone generosa. */}
            <div className="flex w-full max-w-72 items-center justify-center rounded-md bg-paper p-3">
              <QRCodeSVG
                value={qrQuery.data.token}
                size={260}
                bgColor="#ffffff"
                fgColor="#111111"
                level="M"
                title="Tu código QR personal"
                className="h-auto w-full"
              />
            </div>

            <p className="font-display text-xl font-bold text-ink">{firstNameOf(profile.name)}</p>

            <div className="flex w-full flex-col gap-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-muted">Renovación automática</span>
                <span className="font-mono font-bold text-ink tabular-nums">
                  {secondsLeft > 0 ? `Se renueva en ${secondsLeft} s` : 'Renovando…'}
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
                  className="h-full bg-blue motion-safe:transition-[width] motion-safe:duration-300"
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
        )}
      </div>
    </div>
  );
}
