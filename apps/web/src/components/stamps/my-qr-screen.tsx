'use client';

import { RefreshCw, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState, type ReactNode } from 'react';

import { EmailVerificationNotice } from '@/components/auth/email-verification-notice';
import { FlowHeader } from '@/components/navigation/screen-header';
import { Banner } from '@/components/ui/banner';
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
import { useVisitConfirmation } from '@/lib/stamps/use-visit-confirmation';

import { VisitConfirmedView } from './visit-confirmed-view';
import { WaitingConfirmationView } from './waiting-confirmation-view';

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

/**
 * Encabezado "✕ Mi QR" ("✕ Sumar sello" en la espera y el éxito; solo en el celular) y, debajo, la columna de la pantalla. La barra va a
 * todo el ancho, fuera de la columna, como en `05b-mi-qr-mobile`. Desde `md` (`05-sello-desktop`) la
 * columna mide 480 px, sin margen a los costados, con 40 px arriba y 64 px abajo.
 */
function MyQrLayout({ title = 'Mi QR', children }: { title?: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <FlowHeader title={title} />
      <div className="mx-auto flex w-full max-w-120 flex-1 flex-col gap-6 px-4 pt-5 pb-7 md:px-0 md:pt-10 md:pb-16">
        {children}
      </div>
    </div>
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

  // `qr` es el 05b y `waiting` el 05c ("Ya me escanearon"). Con la visita confirmada ya no se emite
  // más QR: la pantalla pasa al éxito.
  const [view, setView] = useState<'qr' | 'waiting'>('qr');
  const [timedOut, setTimedOut] = useState(false);
  const confirmation = useVisitConfirmation({ enabled: canIssueQr });
  const confirmed = confirmation.status === 'confirmed';
  const qrQuery = useCustomerQr(canIssueQr && view === 'qr' && !confirmed);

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

  // Pasado el minuto de vida del QR (RN-03) sin que aparezca la visita, la espera lo dice.
  useEffect(() => {
    if (view !== 'waiting') return;
    const timer = setTimeout(() => setTimedOut(true), CUSTOMER_QR_TTL_MS);
    return () => clearTimeout(timer);
  }, [view]);

  if (userQuery.isPending) {
    return (
      <MyQrLayout>
        <div className="flex flex-1 flex-col justify-center">
          <MyQrSkeleton />
        </div>
      </MyQrLayout>
    );
  }

  if (userQuery.isError || !profile) {
    return (
      <MyQrLayout>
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
      </MyQrLayout>
    );
  }

  // RN-27: un administrador no opera como cliente.
  if (profile.role !== 'customer') {
    return (
      <MyQrLayout>
        <div className="flex flex-1 flex-col justify-center">
          <Card className="items-start gap-3">
            <h1 className="font-display text-h1 font-extrabold">Mi QR</h1>
            <p className="text-sm text-ink-muted">Esta pantalla es solo para clientes.</p>
            <Button asChild variant="secondary">
              <Link href={routes.home}>Volver al inicio</Link>
            </Button>
          </Card>
        </div>
      </MyQrLayout>
    );
  }

  // RN-22: sin email verificado se muestra el aviso para verificar antes de emitir el QR.
  if (!profile.emailVerified) {
    return (
      <MyQrLayout>
        <div className="flex flex-1 flex-col justify-center gap-4">
          <h1 className="font-display text-h1 font-extrabold tracking-tight">Mi QR</h1>
          <EmailVerificationNotice />
        </div>
      </MyQrLayout>
    );
  }

  // La caja confirmó la visita: la API la devuelve. El sello ya lo sumó el servidor (RN-01).
  if (confirmation.visit) {
    return (
      <MyQrLayout title="Sumar sello">
        <VisitConfirmedView visit={confirmation.visit} />
      </MyQrLayout>
    );
  }

  if (view === 'waiting') {
    return (
      <MyQrLayout title="Sumar sello">
        <WaitingConfirmationView
          timedOut={timedOut}
          refreshing={confirmation.isFetching}
          onRefresh={() => void confirmation.refetch()}
          onShowQr={() => {
            setTimedOut(false);
            setView('qr');
          }}
        />
      </MyQrLayout>
    );
  }

  const secondsLeft = qrQuery.data
    ? computeSecondsLeft(qrQuery.dataUpdatedAt, now)
    : REFRESH_SECONDS;
  const expired = qrQuery.data ? isTokenExpired(qrQuery.dataUpdatedAt, now) : false;
  // Cambia el texto en cada renovación para que los lectores de pantalla anuncien también la 2.ª, 3.ª, etc.
  const statusAnnouncement =
    renewalCount === 0 ? '' : renewalCount === 1 ? 'QR renovado' : `QR renovado (${renewalCount})`;

  const countdownLabel = qrQuery.isFetching
    ? 'Renovando…'
    : secondsLeft > 0
      ? 'Se renueva en'
      : 'Esperando renovación';

  return (
    <MyQrLayout>
      {/*
        05b-mi-qr-mobile: el contenido arranca debajo de la barra, con 18 px entre bloques.
        05-sello-desktop (desde `md`): 22 px entre bloques, `h1` de 40 px y los textos de escritorio,
        que se eligen con clases y no con JS para no romper la hidratación.
      */}
      <div className="flex flex-1 flex-col items-center gap-4.5 text-center md:gap-5.5">
        <h1 className="font-display text-h1 font-extrabold tracking-tight md:text-display">
          Mostrale este QR a la caja
        </h1>
        <p className="text-base text-ink md:text-lg">
          La persona de la caja lo escanea y confirma tu visita.
          <span className="hidden md:inline">
            {' '}
            Cada visita suma un sello, una vez por día en cada comercio.
          </span>
        </p>

        <p role="status" className="sr-only">
          {statusAnnouncement}
        </p>

        {qrQuery.isPending ? (
          <MyQrSkeleton />
        ) : (qrQuery.isError && !qrQuery.data) || expired ? (
          <Card role="alert" className="w-full items-start gap-3 text-left">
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
            {/* docs/design.md: stroke-thick (border-3), radius-lg y shadow-lg para el QR del cliente (RN-03). */}
            <div className="rounded-lg border-3 border-ink bg-paper p-4.5 shadow-lg md:p-5.5">
              <QRCodeSVG
                value={qrQuery.data.token}
                size={232}
                bgColor="var(--color-paper)"
                fgColor="var(--color-ink)"
                level="M"
                aria-label="Tu QR para sumar un sello"
                title="Tu QR para sumar un sello"
                className="size-58 md:size-70"
              />
            </div>

            {/* Sin barra de progreso ni "Renovar ahora": el QR se renueva solo (RN-03). En escritorio, sin ícono. */}
            <div role="timer" className="flex items-center gap-2 text-base text-ink md:text-[17px]">
              <RefreshCw aria-hidden="true" className="size-5 md:hidden" />
              <span>
                {countdownLabel}{' '}
                <span className="font-mono font-bold tabular-nums">
                  {formatCountdown(secondsLeft)}
                </span>
              </span>
            </div>

            {qrQuery.isError && (
              <Banner tone="error" className="w-full">
                {qrQuery.error instanceof ApiError
                  ? qrQuery.error.message
                  : errorMessage('internal_error', 500)}
              </Banner>
            )}

            <Banner tone="info" announce={false} className="w-full">
              <span className="md:hidden">
                Es de un solo uso y cambia cada 30 segundos, así una captura no sirve.
              </span>
              <span className="hidden md:inline">
                Es de un solo uso y cambia cada 30 segundos. Cuando la caja confirme, vas a ver el
                sello en tu cartón.
              </span>
            </Banner>

            {/* Solo en escritorio: ahí no se escanea, y el banner manda a abrir Cartio en el celular. */}
            <Banner
              tone="neutral"
              icon={Smartphone}
              announce={false}
              className="hidden w-full bg-paper md:flex"
            >
              Para <strong className="font-semibold">escanear el QR del comercio</strong> abrí
              Cartio en tu celular: necesitamos la cámara y tu ubicación.
            </Banner>

            <p className="text-sm text-ink-muted md:hidden">
              {firstNameOf(profile.name)} · subí el brillo si la caja no lo lee
            </p>

            {/* Celular: la espera 05c. Escritorio: el tablero va al cartón (no hay 05c en escritorio). */}
            <button
              type="button"
              onClick={() => setView('waiting')}
              className="inline-flex min-h-11 items-center justify-center font-sans text-sm font-semibold text-blue underline underline-offset-4 md:hidden"
            >
              Ya me escanearon
            </button>
            <Button asChild variant="secondary" className="hidden w-full md:flex">
              <Link href={routes.stamps}>Ya me confirmaron: ver mi cartón</Link>
            </Button>
          </>
        )}
      </div>
    </MyQrLayout>
  );
}
