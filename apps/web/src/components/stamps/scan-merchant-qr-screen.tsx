'use client';

import { Camera, MapPin, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';

import { EmailVerificationNotice } from '@/components/auth/email-verification-notice';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { routes } from '@/lib/routes';
import { parseMerchantQrToken } from '@/lib/stamps/parse-merchant-qr';
import { requestPreciseLocation } from '@/lib/stamps/request-precise-location';
import { useScanMerchantQr } from '@/lib/stamps/use-scan-merchant-qr';

import type { CameraErrorReason, QrCameraScannerProps } from './qr-camera-scanner';
import { ScanResultView, type ScanFailureKind, type ScanResultState } from './scan-result-view';

// ADR 0013 / spec #23: el lector con zxing-wasm se carga solo en el navegador (ssr: false).
const DynamicQrCameraScanner = dynamic(() => import('./qr-camera-scanner'), {
  ssr: false,
  loading: () => (
    <div role="status" aria-busy="true" className="w-full">
      <span className="sr-only">Cargando lector de QR…</span>
      <Skeleton className="aspect-square w-full rounded-md" />
    </div>
  ),
});

type ScreenStep =
  | { kind: 'intro' }
  | { kind: 'scanning' }
  | { kind: 'submitting' }
  | { kind: 'result'; result: ScanResultState };

export type ScanMerchantQrScreenProps = {
  /** Solo para tests: permite reemplazar el lector dinámico sin depender de WebAssembly. */
  ScannerComponent?: ComponentType<QrCameraScannerProps>;
};

function mapApiErrorToFailure(error: unknown): { reason: ScanFailureKind; detail?: string } {
  if (!(error instanceof ApiError)) {
    return { reason: 'generic_error', detail: errorMessage('internal_error', 500) };
  }
  switch (error.code) {
    // RN-04: fuera de geocerca de 150 m o ubicación poco precisa (> 100 m).
    case 'outside_geofence':
      return { reason: 'outside_geofence' };
    case 'inaccurate_location':
      return { reason: 'location_required' };
    // RN-02: una visita por día por comercio.
    case 'already_visited_today':
      return { reason: 'already_visited_today' };
    // RN-03: QR vencido (> 60 s) o ya utilizado.
    case 'invalid_qr':
    case 'qr_used':
      return { reason: 'invalid_qr' };
    // RN-08: un miembro del comercio no suma sellos en su propio comercio.
    case 'member_cannot_earn':
      return { reason: 'member_cannot_earn' };
    // RN-24: comercio desactivado o inexistente.
    case 'not_found':
      return { reason: 'merchant_not_found', detail: 'No encontramos este comercio.' };
    default:
      return { reason: 'generic_error', detail: error.message };
  }
}

function ScanHeader() {
  return (
    <header className="flex items-center gap-3">
      <Link
        href={routes.home}
        aria-label="Cerrar"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm border-2 border-ink bg-paper text-ink shadow-sm motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-md active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0"
      >
        <X aria-hidden="true" className="size-5" />
      </Link>
      <span className="font-display text-lg font-bold text-ink">Sumar sello</span>
    </header>
  );
}

export function ScanMerchantQrScreen({
  ScannerComponent = DynamicQrCameraScanner,
}: ScanMerchantQrScreenProps) {
  const userQuery = useCurrentUser();
  const scanMutation = useScanMerchantQr();
  const [step, setStep] = useState<ScreenStep>({ kind: 'intro' });
  const [statusMessage, setStatusMessage] = useState('');
  const mountedRef = useRef(true);
  const processingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      // RNF-09: si la persona sale de `/escanear` mientras espera el GPS o la API, aborta el flujo.
      mountedRef.current = false;
      processingRef.current = false;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const handleCameraError = useCallback((reason: CameraErrorReason) => {
    setStep({
      kind: 'result',
      result: {
        kind: 'error',
        reason: reason === 'denied' ? 'camera_denied' : 'camera_unavailable',
      },
    });
  }, []);

  const handleDetect = useCallback(
    async (rawValue: string) => {
      if (processingRef.current) return;
      processingRef.current = true;

      try {
        const parsed = parseMerchantQrToken(rawValue);
        if (!parsed) {
          setStep({
            kind: 'result',
            result: { kind: 'error', reason: 'not_cartio_qr' },
          });
          return;
        }

        setStep({ kind: 'submitting' });
        setStatusMessage('Validando ubicación y QR…');

        // RN-04: pide la ubicación precisa recién al escanear el QR, nunca antes.
        const locationResult = await requestPreciseLocation();
        if (!mountedRef.current) return;
        if (!locationResult.ok) {
          setStatusMessage('');
          setStep({
            kind: 'result',
            result: { kind: 'error', reason: 'location_required' },
          });
          return;
        }

        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
          const idempotencyKey =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `scan-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

          const visit = await scanMutation.mutateAsync({
            merchantId: parsed.merchantId,
            idempotencyKey,
            signal: controller.signal,
            body: {
              token: parsed.token,
              location: locationResult.location,
            },
          });
          if (!mountedRef.current) return;
          setStatusMessage('Sello sumado');
          setStep({ kind: 'result', result: { kind: 'success', visit } });
        } catch (error) {
          if (!mountedRef.current || controller.signal.aborted) return;
          setStatusMessage('');
          const failure = mapApiErrorToFailure(error);
          setStep({
            kind: 'result',
            result: {
              kind: 'error',
              reason: failure.reason,
              ...(failure.detail ? { detail: failure.detail } : {}),
            },
          });
        } finally {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
        }
      } finally {
        processingRef.current = false;
      }
    },
    [scanMutation],
  );

  if (userQuery.isPending) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
        <ScanHeader />
        <div role="status" aria-busy="true" className="flex flex-1 flex-col justify-center gap-4">
          <span className="sr-only">Cargando…</span>
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  const profile = userQuery.data;
  if (userQuery.isError || !profile) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
        <ScanHeader />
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
        <ScanHeader />
        <div className="flex flex-1 flex-col justify-center">
          <Card className="items-start gap-3">
            <h1 className="font-display text-h1 font-extrabold">Sumar sello</h1>
            <p className="text-sm text-ink-muted">Esta pantalla es solo para clientes.</p>
            <Button asChild variant="secondary">
              <Link href={routes.home}>Volver al inicio</Link>
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  // RN-22: sin email verificado se muestra el aviso antes de pedir permisos.
  if (!profile.emailVerified) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
        <ScanHeader />
        <div className="flex flex-1 flex-col justify-center gap-4">
          <h1 className="font-display text-h1 font-extrabold">Sumar sello</h1>
          <EmailVerificationNotice />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6">
      <ScanHeader />

      <p role="status" className="sr-only">
        {statusMessage}
      </p>

      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        {step.kind === 'intro' && (
          <Card className="w-full gap-5 p-6 shadow-lg">
            <div className="flex flex-col gap-1.5">
              <h1 className="font-display text-h1 font-extrabold">Escaneá el QR de la caja</h1>
              <p className="text-sm text-ink-muted">
                Antes de empezar, te contamos para qué vamos a pedirte estos permisos:
              </p>
            </div>

            <ul className="flex flex-col gap-3 text-sm">
              <li className="flex items-start gap-3 rounded-sm border-2 border-ink bg-paper p-3">
                <Camera aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink" />
                <div>
                  <p className="font-semibold text-ink">Cámara</p>
                  <p className="text-ink-muted">
                    Solo para leer el QR que te muestra la persona de la caja. Se apaga apenas lo
                    escanea o salís de la pantalla.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-sm border-2 border-ink bg-paper p-3">
                <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
                <div>
                  <p className="font-semibold text-ink">Ubicación precisa</p>
                  <p className="text-ink-muted">
                    La pedimos recién al escanear, solo para confirmar que estás a 150 metros o
                    menos del comercio. No la guardamos.
                  </p>
                </div>
              </li>
            </ul>

            <Button
              variant="default"
              onClick={() => setStep({ kind: 'scanning' })}
              className="w-full"
            >
              Activar cámara y escanear
            </Button>

            <Link
              href={routes.myQr}
              className="inline-flex min-h-11 items-center justify-center text-center font-sans text-sm font-semibold text-blue underline underline-offset-4"
            >
              No puedo escanear: mostrar mi QR
            </Link>
          </Card>
        )}

        {step.kind === 'scanning' && (
          <>
            <div className="flex flex-col items-center gap-1.5 text-center">
              <h1 className="font-display text-h1 font-extrabold">Escaneá el QR de la caja</h1>
              <p className="text-sm text-ink-muted">
                Cuando pagues, pedile a la persona de la caja que muestre el QR y apuntalo con la
                cámara.
              </p>
            </div>

            <ScannerComponent
              onDetect={(value) => void handleDetect(value)}
              onCameraError={handleCameraError}
            />

            <div className="flex w-full items-start gap-2.5 rounded-md border-2 border-ink bg-paper p-3 text-sm">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              <p className="text-ink-muted">
                <strong className="font-semibold text-ink">Ubicación solo al escanear.</strong> La
                usamos para confirmar que estás en el comercio. No la guardamos.
              </p>
            </div>

            <Link
              href={routes.myQr}
              className="inline-flex min-h-11 items-center justify-center font-sans text-sm font-semibold text-blue underline underline-offset-4"
            >
              No puedo escanear: mostrar mi QR
            </Link>
          </>
        )}

        {step.kind === 'submitting' && (
          <Card className="w-full items-center gap-4 p-6 text-center shadow-lg">
            <h1 className="font-display text-h1 font-extrabold">Confirmando tu visita</h1>
            <p className="text-sm text-ink-muted">
              Estamos verificando el QR y tu ubicación. Tarda unos segundos.
            </p>
            <Skeleton className="h-4 w-48" />
          </Card>
        )}

        {step.kind === 'result' && (
          <ScanResultView result={step.result} onRetry={() => setStep({ kind: 'scanning' })} />
        )}
      </div>
    </div>
  );
}
