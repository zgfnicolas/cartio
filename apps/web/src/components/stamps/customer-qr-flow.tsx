'use client';

import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';

import { TicketDivider } from '@/components/motion/ticket-divider';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { routes } from '@/lib/routes';
import {
  CUSTOMER_QR_REFRESH_MS,
  CUSTOMER_QR_TTL_MS,
  customerQrKeys,
  useCustomerQr,
} from '@/lib/stamps/use-customer-qr';
import { useVisitConfirmation } from '@/lib/stamps/use-visit-confirmation';

import { MyQrLayout, MyQrSkeleton } from './my-qr-layout';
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
 * Mi QR de un cliente con el email verificado (RN-22, RN-27): el QR (`05b`, `05-sello-desktop`), la
 * espera (`05c`) y el éxito. `MyQrScreen` lo monta con `key` por usuario: si en otra pestaña ingresa
 * otra persona, nada de esta (la visita confirmada, la espera) sobrevive.
 */
export function CustomerQrFlow({ name }: { name: string }) {
  const queryClient = useQueryClient();

  // `qr` es el 05b y `waiting` el 05c ("Ya me escanearon").
  const [view, setView] = useState<'qr' | 'waiting'>('qr');
  const [timedOut, setTimedOut] = useState(false);
  // Cuándo emitió el servidor el primer QR de la pantalla: desde ahí, una visita nueva es la de hoy.
  const [issuedSince, setIssuedSince] = useState<number | null>(null);
  const confirmation = useVisitConfirmation({ since: issuedSince });
  // Fuera del 05b, o con la visita confirmada, no se emiten más QR.
  const qrQuery = useCustomerQr(view === 'qr' && confirmation.visit === null);

  if (issuedSince === null && qrQuery.data) {
    setIssuedSince(Date.parse(qrQuery.data.expiresAt) - CUSTOMER_QR_TTL_MS);
  }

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

  const showQrAgain = () => {
    // El token de antes ya venció: se descarta para que no aparezca "Tu QR venció" mientras llega
    // el nuevo.
    queryClient.removeQueries({ queryKey: customerQrKeys.all });
    // El que llega es un QR nuevo, no una renovación: no se anuncia "QR renovado".
    setSeenToken(null);
    setRenewalCount(0);
    setTimedOut(false);
    setView('qr');
  };

  const secondsLeft = qrQuery.data
    ? computeSecondsLeft(qrQuery.dataUpdatedAt, now)
    : REFRESH_SECONDS;
  const expired = qrQuery.data ? isTokenExpired(qrQuery.dataUpdatedAt, now) : false;
  // Cambia el texto en cada renovación para que los lectores de pantalla anuncien también la 2.ª, 3.ª, etc.
  const renewalAnnouncement =
    renewalCount === 0 ? '' : renewalCount === 1 ? 'QR renovado' : `QR renovado (${renewalCount})`;
  const waitingAnnouncement = timedOut
    ? 'Todavía no vemos tu visita'
    : 'Estamos confirmando tu visita';
  const announcement = confirmation.visit
    ? `Visita confirmada en ${confirmation.visit.merchant.name}`
    : view === 'waiting'
      ? waitingAnnouncement
      : renewalAnnouncement;

  const countdownLabel = qrQuery.isFetching
    ? 'Renovando…'
    : secondsLeft > 0
      ? 'Se renueva en'
      : 'Esperando renovación';

  // Sin selector mientras se confirma la visita, como en Escanear: salir desarma la espera (#220).
  const confirming = view === 'waiting' && !timedOut && !confirmation.visit;

  return (
    <MyQrLayout showMethodNav={!confirming}>
      {/*
        Una sola región `status`, montada desde el principio: muchos lectores de pantalla no anuncian
        una región que aparece ya con el texto adentro.
      */}
      <p role="status" className="sr-only">
        {announcement}
      </p>

      {confirmation.visit ? (
        // La caja confirmó la visita: la API la devuelve. El sello ya lo sumó el servidor (RN-01).
        <VisitConfirmedView
          continueHref={routes.stamps}
          detail={
            <>
              Tu visita en{' '}
              <strong className="font-semibold text-ink">{confirmation.visit.merchant.name}</strong>{' '}
              ya cuenta. Mirá tu cartón para ver cuánto te falta.
            </>
          }
        />
      ) : view === 'waiting' ? (
        <WaitingConfirmationView
          timedOut={timedOut}
          failed={confirmation.failed}
          refreshing={confirmation.isRefreshing}
          onRefresh={confirmation.refresh}
          onShowQr={showQrAgain}
        />
      ) : (
        // 05b-mi-qr-mobile: el contenido arranca debajo de la barra, con 18 px entre bloques.
        // 05-sello-desktop (desde `md`): 22 px entre bloques, `h1` de 40 px y los textos de
        // escritorio, que se eligen con clases y no con JS para no romper la hidratación.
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

          {qrQuery.isPending && qrQuery.isPaused ? (
            <Banner tone="error" className="w-full">
              Sin conexión. Revisá tu internet: el QR aparece cuando vuelva.
            </Banner>
          ) : qrQuery.isPending ? (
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
              {/* docs/design.md: stroke-thick (border-3), radius-lg y shadow-lg solo para el QR (RN-03). */}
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

              <TicketDivider variant="ticket" className="max-w-xs" />

              {/* Anillo radial geométrico sincronizado con los 30 s de renovación (RN-03). */}
              <div role="timer" className="flex items-center gap-2.5 text-base text-ink md:text-lg">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 28 28"
                  className="size-7 shrink-0 -rotate-90 md:hidden"
                >
                  <circle
                    cx="14"
                    cy="14"
                    r="11"
                    fill="none"
                    stroke="var(--color-line-muted)"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="14"
                    cy="14"
                    r="11"
                    fill="none"
                    stroke={secondsLeft <= 6 ? 'var(--color-orange)' : 'var(--color-ink)'}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 11}
                    strokeDashoffset={
                      2 *
                      Math.PI *
                      11 *
                      (1 - Math.max(0, Math.min(1, secondsLeft / REFRESH_SECONDS)))
                    }
                    className="motion-safe:transition-[stroke-dashoffset,stroke] motion-safe:duration-500"
                  />
                </svg>
                <RefreshCw aria-hidden="true" className="sr-only" />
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
                tone="plain"
                icon={Smartphone}
                announce={false}
                className="hidden w-full md:flex"
              >
                Para <strong className="font-semibold">escanear el QR del comercio</strong> abrí
                Cartio en tu celular: necesitamos la cámara y tu ubicación.
              </Banner>

              <p className="text-sm text-ink-muted md:hidden">
                {firstNameOf(name)} · subí el brillo si la caja no lo lee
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
      )}
    </MyQrLayout>
  );
}
