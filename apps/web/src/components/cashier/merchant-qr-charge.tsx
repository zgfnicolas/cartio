'use client';

import { Loader2, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { MERCHANT_QR_REFRESH_MS, useMerchantQr } from '@/lib/cashier/use-merchant-qr';

const REFRESH_SECONDS = MERCHANT_QR_REFRESH_MS / 1000;

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.min(REFRESH_SECONDS, seconds));
  return `0:${String(safe).padStart(2, '0')}`;
}

function computeSecondsLeft(receivedAt: number, now: number): number {
  const elapsedMs = Math.max(0, now - receivedAt);
  const remainingMs = Math.max(0, MERCHANT_QR_REFRESH_MS - elapsedMs);
  return Math.min(REFRESH_SECONDS, Math.ceil(remainingMs / 1000));
}

type Props = {
  merchantId: string;
  onUsed: (firstName: string) => void;
  onCancel: () => void;
  onAccessLost: () => void;
};

/**
 * Pantalla `06b-cobrar-mobile`: muestra el QR rotativo del comercio (cada 30 s, TTL 60 s,
 * RN-03) y consulta cada 2 s si el cliente ya lo escaneó (RN-01).
 */
export function MerchantQrCharge({ merchantId, onUsed, onCancel, onAccessLost }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const {
    qr,
    usedBy,
    accessLost,
    expired,
    isPending,
    isPaused,
    isFetching,
    isError,
    error,
    pollFailed,
    regenerate,
  } = useMerchantQr(merchantId, true);

  const [now, setNow] = useState(() => Date.now());
  const [seenJti, setSeenJti] = useState<string | null>(null);
  const [renewalCount, setRenewalCount] = useState(0);

  if (qr && qr.jti !== seenJti) {
    if (seenJti !== null) {
      setRenewalCount((count) => count + 1);
    }
    setSeenJti(qr.jti);
    setNow(qr.receivedAt);
  }

  const notifyUsed = useEffectEvent(onUsed);
  const notifyAccessLost = useEffectEvent(onAccessLost);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    if (usedBy !== null) notifyUsed(usedBy);
  }, [usedBy]);

  useEffect(() => {
    if (accessLost) notifyAccessLost();
  }, [accessLost]);

  useEffect(() => {
    if (!qr || expired) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [qr, expired]);

  const handleRegenerate = () => {
    setSeenJti(null);
    setRenewalCount(0);
    regenerate();
  };

  const secondsLeft = qr ? computeSecondsLeft(qr.receivedAt, now) : REFRESH_SECONDS;
  const announcement =
    renewalCount === 0 ? '' : renewalCount === 1 ? 'QR renovado' : `QR renovado (${renewalCount})`;
  const errorText = error instanceof ApiError ? error.message : errorMessage('internal_error', 500);

  return (
    <div className="flex flex-1 flex-col items-center gap-4 text-center">
      <p role="status" className="sr-only">
        {announcement}
      </p>

      <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
        Que el cliente escanee este QR
      </h1>
      {/* RN-04: el escaneo del QR del comercio exige que el cliente esté en el lugar. */}
      <p className="text-base text-ink-muted">Desde su app Cartio, estando en el comercio.</p>

      {isPending && isPaused ? (
        <Banner
          tone="error"
          className="w-full"
          title="Sin conexión. Revisá tu internet: el QR aparece cuando vuelva."
        />
      ) : (isError && !qr) || expired ? (
        <Card role="alert" className="w-full items-start gap-3 text-left">
          <p className="font-display text-lg font-bold">
            {expired ? 'El QR venció' : 'No pudimos generar el QR'}
          </p>
          <p className="text-sm text-ink-muted">
            {!expired && isError
              ? errorText
              : 'Por seguridad, el código vence al minuto. Generá uno nuevo para mostrarle al cliente.'}
          </p>
          <Button
            size="cashier"
            variant="secondary"
            className="w-full"
            loading={isFetching}
            onClick={handleRegenerate}
          >
            {expired ? 'Generar QR nuevo' : 'Reintentar'}
          </Button>
        </Card>
      ) : isPending || !qr ? (
        <div role="status" aria-busy="true" className="w-full">
          <span className="sr-only">Generando el QR del comercio…</span>
          <Skeleton className="mx-auto size-64" />
        </div>
      ) : (
        <>
          <div className="rounded-md border-3 border-ink bg-paper p-4.5 shadow-lg">
            <QRCodeSVG
              value={qr.token}
              size={232}
              bgColor="var(--color-paper)"
              fgColor="var(--color-ink)"
              level="M"
              aria-label="QR del comercio, de un solo uso"
              title="QR del comercio, de un solo uso"
              className="size-58"
            />
          </div>

          <div role="timer" className="flex items-center gap-2 text-base text-ink">
            <RefreshCw aria-hidden="true" className="size-5 shrink-0" />
            <span>
              {isFetching ? (
                'Renovando…'
              ) : secondsLeft > 0 ? (
                <>
                  Se renueva en{' '}
                  <span className="font-mono font-bold tabular-nums">
                    {formatCountdown(secondsLeft)}
                  </span>
                </>
              ) : (
                'Esperando renovación'
              )}
              {' · sirve para un solo sello'}
            </span>
          </div>

          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
            Esperando el escaneo…
          </p>

          {isError ? (
            <Banner tone="error" className="w-full" title={errorText} />
          ) : (
            pollFailed && (
              <Banner
                tone="warning"
                className="w-full"
                title="No pudimos comprobar si ya escanearon. Seguimos intentando…"
              />
            )
          )}
        </>
      )}

      <Button size="cashier" variant="secondary" className="mt-auto w-full" onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  );
}
