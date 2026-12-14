'use client';

import { Camera, MapPin } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';

import { FlowHeader } from '@/components/navigation/flow-header';
import { ResultScreen } from '@/components/result-screen';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { routes } from '@/lib/routes';
import { parseMerchantQrToken } from '@/lib/stamps/parse-merchant-qr';
import { requestPreciseLocation } from '@/lib/stamps/request-precise-location';
import { useScanMerchantQr } from '@/lib/stamps/use-scan-merchant-qr';

import { AddStampMethodNav } from './add-stamp-method-nav';
import { CameraViewport } from './camera-viewport';
import type { CameraErrorReason, QrCameraScannerProps } from './qr-camera-scanner';
import { UnverifiedEmailResult } from './unverified-email-result';
import { ScanResultView, type ScanFailureKind, type ScanResultState } from './scan-result-view';

// ADR 0013 / spec #23: el lector con zxing-wasm se carga solo en el navegador (ssr: false).
const DynamicQrCameraScanner = dynamic(() => import('./qr-camera-scanner'), {
  ssr: false,
  loading: () => (
    <div role="status" aria-busy="true" className="w-full">
      <span className="sr-only">Cargando lector de QR…</span>
      <Skeleton className="h-75 w-full rounded-lg" />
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

/** Qué reintentar según el motivo: lo que depende de un permiso vuelve a pedirlos (decisión 2). */
function needsPermissions(reason: ScanFailureKind): boolean {
  return (
    reason === 'location_required' || reason === 'camera_denied' || reason === 'camera_unavailable'
  );
}

/** Encabezado "✕ Sumar sello" y la columna del celular, que en escritorio queda a 480 px. */
function ScanLayout({
  showMethodNav = true,
  children,
}: {
  showMethodNav?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <FlowHeader title="Sumar sello" closeHref={routes.home} />
      <div className="mx-auto flex w-full max-w-120 flex-1 flex-col">
        {showMethodNav && (
          <div className="px-4 pt-5 md:px-0 md:pt-10">
            <AddStampMethodNav current="scan" />
          </div>
        )}
        {children}
      </div>
    </>
  );
}

/** Contenido de `05-sello-mobile` y su paso previo: márgenes de 16 px y la zona segura al pie. */
function ScanBody({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col gap-4 px-4 pt-5 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
      {children}
    </div>
  );
}

const showMyQrLinkClassName =
  'inline-flex min-h-11 items-center justify-center self-center text-center font-sans text-sm font-semibold text-blue underline underline-offset-4';

export function ScanMerchantQrScreen({
  ScannerComponent = DynamicQrCameraScanner,
}: ScanMerchantQrScreenProps) {
  const userQuery = useCurrentUser();
  const scanMutation = useScanMerchantQr();
  const [step, setStep] = useState<ScreenStep>({ kind: 'intro' });
  const [askingPermissions, setAskingPermissions] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const mountedRef = useRef(true);
  const processingRef = useRef(false);
  const askingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      // RNF-09: si la persona sale de `/escanear` mientras espera el GPS o la API, aborta el flujo.
      mountedRef.current = false;
      processingRef.current = false;
      askingRef.current = false;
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

  // Los permisos se piden juntos, en orden y nunca a la vez (algunos navegadores los encolan): la
  // ubicación primero y, si la dan, se abre la cámara. Sin ubicación no hay escaneo (RN-04): va
  // directo a "Activá la ubicación precisa", sin pedir la cámara.
  const activate = useCallback(async () => {
    if (askingRef.current) return;
    askingRef.current = true;
    setAskingPermissions(true);
    try {
      const locationResult = await requestPreciseLocation();
      if (!mountedRef.current) return;
      if (!locationResult.ok) {
        setStep({
          kind: 'result',
          result: { kind: 'error', reason: 'location_required' },
        });
        return;
      }
      setStep({ kind: 'scanning' });
    } finally {
      askingRef.current = false;
      if (mountedRef.current) setAskingPermissions(false);
    }
  }, []);

  const handleRetry = useCallback(
    (result: ScanResultState) => {
      if (result.kind === 'error' && needsPermissions(result.reason)) {
        setStep({ kind: 'intro' });
        void activate();
        return;
      }
      setStep({ kind: 'scanning' });
    },
    [activate],
  );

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

        // RN-04: lectura nueva de la ubicación (`maximumAge: 0`, sin pedir el permiso otra vez):
        // es la que viaja a la API, nunca la de cuando se activó la cámara.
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
          setStatusMessage('Sumaste un sello');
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
      <ScanLayout>
        <ScanBody>
          <div role="status" aria-busy="true" className="flex flex-col gap-4">
            <span className="sr-only">Cargando…</span>
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-75 w-full rounded-lg" />
          </div>
        </ScanBody>
      </ScanLayout>
    );
  }

  const profile = userQuery.data;
  if (userQuery.isError || !profile) {
    return (
      <ScanLayout>
        <ResultScreen
          tone="error"
          eyebrow="Error · tu perfil"
          title="No pudimos cargar tu perfil"
          primaryAction={
            <Button
              variant="secondary"
              loading={userQuery.isFetching}
              onClick={() => void userQuery.refetch()}
            >
              Reintentar
            </Button>
          }
        >
          {userQuery.error instanceof ApiError
            ? userQuery.error.message
            : errorMessage('internal_error', 500)}
        </ResultScreen>
      </ScanLayout>
    );
  }

  // RN-27: un administrador no opera como cliente.
  if (profile.role !== 'customer') {
    return (
      <ScanLayout showMethodNav={false}>
        <ResultScreen
          tone="notice"
          eyebrow="Aviso · solo para clientes"
          title="Sumar sello"
          primaryAction={
            <Button asChild variant="secondary">
              <Link href={routes.home}>Volver al inicio</Link>
            </Button>
          }
        >
          Esta pantalla es solo para clientes.
        </ResultScreen>
      </ScanLayout>
    );
  }

  // RN-22: sin email verificado no se piden permisos: se explica qué falta y se deja reenviar.
  if (!profile.emailVerified) {
    return (
      <ScanLayout>
        <UnverifiedEmailResult email={profile.email} />
      </ScanLayout>
    );
  }

  const showsCamera = step.kind === 'intro' || step.kind === 'scanning';

  return (
    // Sin selector mientras se confirma: salir ahí ocultaría que el sello quizá ya se sumó (RN-01).
    <ScanLayout showMethodNav={step.kind !== 'submitting'}>
      {/* Región viva montada desde el principio: anuncia el paso de "validando" al resultado. */}
      <p role="status" className="sr-only">
        {statusMessage}
      </p>

      {showsCamera && (
        <ScanBody>
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-h1 font-extrabold">Escaneá el QR de la caja</h1>
            <p className="text-sm text-ink-muted">
              Cuando pagues, pedile a la persona de la caja que toque{' '}
              <strong className="font-semibold text-ink">&quot;Cobrar con sello&quot;</strong>.
              Aparece un QR en su pantalla: apuntalo con la cámara.
            </p>
          </div>

          {step.kind === 'intro' && (
            <>
              {/* El visor apagado: el mismo rectángulo, para que no salte al prender la cámara. */}
              <CameraViewport frame={false}>
                <Button
                  variant="default"
                  loading={askingPermissions}
                  onClick={() => void activate()}
                >
                  Activar cámara y ubicación
                </Button>
              </CameraViewport>

              <Banner tone="plain" icon={Camera} announce={false}>
                <strong className="font-semibold">
                  Vamos a usar tu cámara y tu ubicación solo mientras escaneás el QR.
                </strong>{' '}
                La ubicación sirve para confirmar que estás en el comercio y no la guardamos.
              </Banner>

              <Link href={routes.myQr} className={showMyQrLinkClassName}>
                No puedo escanear: mostrar mi QR
              </Link>
            </>
          )}

          {step.kind === 'scanning' && (
            <>
              <ScannerComponent
                onDetect={(value) => void handleDetect(value)}
                onCameraError={handleCameraError}
              />

              <Banner
                tone="plain"
                icon={MapPin}
                iconClassName="text-success"
                announce={false}
                title="Ubicación activada."
              >
                La usamos solo para confirmar que estás en el comercio. No la guardamos.
              </Banner>

              <Link href={routes.myQr} className={showMyQrLinkClassName}>
                No puedo escanear: mostrar mi QR
              </Link>
            </>
          )}
        </ScanBody>
      )}

      {/* El "validando" se anuncia por la región de arriba: la pantalla no repite el anuncio. */}
      {step.kind === 'submitting' && (
        <ResultScreen tone="pending" title="Confirmando tu visita" announce={false}>
          Estamos verificando el QR y tu ubicación. Tarda unos segundos.
        </ResultScreen>
      )}

      {step.kind === 'result' && (
        <ScanResultView result={step.result} onRetry={() => handleRetry(step.result)} />
      )}
    </ScanLayout>
  );
}
