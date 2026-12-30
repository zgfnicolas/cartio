'use client';

import { checkoutQrRequestSchema } from '@cartio/shared';
import { onlineManager } from '@tanstack/react-query';
import { Check, Gift, QrCode, ScanLine } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { UserAvatar } from '@/components/profile/user-avatar';
import { ResultScreen } from '@/components/result-screen';
import { CameraViewport } from '@/components/stamps/camera-viewport';
import type {
  CameraErrorReason,
  QrCameraScannerProps,
} from '@/components/stamps/qr-camera-scanner';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useCashierCheckout } from '@/lib/cashier/use-cashier-checkout';
import { MerchantQrCharge } from './merchant-qr-charge';

const CameraScanner = dynamic(() => import('@/components/stamps/qr-camera-scanner'), {
  ssr: false,
  loading: () => (
    <div role="status" aria-busy="true" className="flex flex-col gap-2">
      <span className="sr-only">Cargando lector de QR…</span>
      <Skeleton className="h-64 w-full rounded-md" />
    </div>
  ),
});

type Intent = { token: string; firstName: string; idempotencyKey: string };
type Step =
  | { kind: 'start' }
  | { kind: 'charge' }
  | { kind: 'scan' }
  | { kind: 'previewing' }
  | { kind: 'review'; intent: Intent; retryMessage?: string }
  | { kind: 'confirming'; intent: Intent }
  | { kind: 'registered'; firstName: string; businessDate?: string }
  | { kind: 'failed'; title: string; detail: string; accessLost?: boolean };

const invalidQr = {
  title: 'Ese QR ya no sirve',
  detail: 'Pedile al cliente que abra Mi QR y escaneá el código nuevo.',
};

const offlineMessage = {
  title: 'Sin conexión',
  detail: 'Volvé a conectarte y luego reintentá.',
};

// La API devuelve un día de negocio, sin hora. UTC conserva ese día ya calculado por el servidor.
const businessDateFormatter = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

const accessLostMessage = {
  title: 'La caja ya no está disponible',
  detail: 'Comprobá el estado del comercio y los permisos de tu cuenta.',
};

function checkoutMessage(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'already_visited_today':
        return {
          title: 'Este cliente ya sumó el sello de hoy',
          detail: 'Puede volver a sumar mañana.',
        };
      case 'invalid_qr':
      case 'qr_used':
        return invalidQr;
      case 'member_cannot_earn':
        return {
          title: 'No se puede sumar este sello',
          detail: 'Los miembros no suman sellos en el comercio donde trabajan.',
        };
      case 'not_found':
      case 'forbidden':
        return accessLostMessage;
      default:
        return { title: 'No pudimos completar la operación', detail: error.message };
    }
  }
  return { title: 'No pudimos completar la operación', detail: 'Probá de nuevo.' };
}

const cameraMessages = {
  denied: 'Permití el acceso a la cámara en el navegador y volvé a intentar.',
  unsupported: 'Usá un celular o una tablet con cámara y un navegador compatible.',
  unavailable: 'Comprobá que la cámara esté disponible y volvé a intentar.',
} satisfies Record<CameraErrorReason, string>;

type Props = {
  merchantId: string;
  operatorName: string;
  Scanner?: ComponentType<QrCameraScannerProps>;
  onAccessLost: () => void;
  onOpenRedemptions: () => void;
};

export function CashierCheckout({
  merchantId,
  operatorName,
  Scanner = CameraScanner,
  onAccessLost,
  onOpenRedemptions,
}: Props) {
  const [step, setStep] = useState<Step>({ kind: 'start' });
  const chargeDescId = useId();
  const scanDescId = useId();
  const redeemDescId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const operation = useRef<AbortController | null>(null);
  const acceptedScan = useRef(false);
  const { preview, confirm } = useCashierCheckout(merchantId);

  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (step.kind !== 'confirming') heading.current?.focus();
  }, [step.kind]);

  function reset() {
    operation.current?.abort();
    preview.reset();
    confirm.reset();
    setStep({ kind: 'start' });
  }

  function openCamera() {
    acceptedScan.current = false;
    setStep({ kind: 'scan' });
  }

  function showError(error: unknown) {
    const accessLost = error instanceof ApiError && ['forbidden', 'not_found'].includes(error.code);
    setStep({ kind: 'failed', ...checkoutMessage(error), accessLost });
    if (accessLost) onAccessLost();
  }

  async function readQr(raw: string) {
    if (acceptedScan.current || operation.current) return;
    acceptedScan.current = true;
    if (!onlineManager.isOnline()) {
      setStep({ kind: 'failed', ...offlineMessage });
      return;
    }
    const body = checkoutQrRequestSchema.safeParse({ token: raw.trim() });
    if (!body.success) {
      setStep({ kind: 'failed', ...invalidQr });
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setStep({ kind: 'previewing' });
    try {
      const { firstName } = await preview.mutateAsync({
        token: body.data.token,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setStep({
          kind: 'review',
          intent: { token: body.data.token, firstName, idempotencyKey: crypto.randomUUID() },
        });
      }
    } catch (error) {
      if (!controller.signal.aborted) showError(error);
    } finally {
      operation.current = null;
      preview.reset();
    }
  }

  async function confirmVisit(intent: Intent) {
    if (operation.current) return;
    if (!onlineManager.isOnline()) {
      setStep({
        kind: 'review',
        intent,
        retryMessage: 'Sin conexión. Volvé a conectarte y confirmá de nuevo.',
      });
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setStep({ kind: 'confirming', intent });
    try {
      const { businessDate } = await confirm.mutateAsync({
        token: intent.token,
        idempotencyKey: intent.idempotencyKey,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setStep({ kind: 'registered', firstName: intent.firstName, businessDate });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (
        error instanceof ApiError &&
        (error.status === 0 || error.status >= 500 || error.code === 'invalid_response')
      ) {
        setStep({
          kind: 'review',
          intent,
          retryMessage: 'No pudimos comprobar el resultado. Reintentá la confirmación.',
        });
      } else {
        showError(error);
      }
    } finally {
      operation.current = null;
      confirm.reset();
    }
  }

  switch (step.kind) {
    case 'start':
      return (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
              ¿Qué querés hacer?
            </h1>
            <p className="text-sm text-ink-muted">Cada acción queda registrada a tu nombre.</p>
          </div>

          {/* RN-03: QR rotativo de un solo uso con vencimiento a los 60 s. */}
          <button
            type="button"
            aria-label="Cobrar con sello"
            aria-describedby={chargeDescId}
            onClick={() => setStep({ kind: 'charge' })}
            className="flex min-h-28 w-full items-start gap-4 rounded-md border-2 border-ink bg-orange p-5 text-left text-ink shadow-md motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-y-0.5 hover:shadow-lg active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
          >
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-sm border-2 border-ink bg-paper">
              <QrCode aria-hidden="true" className="size-6" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-display text-xl font-extrabold">Cobrar con sello</span>
              <span id={chargeDescId} className="font-sans text-sm text-ink">
                Mostrá el QR rotativo (60 s) para que el cliente lo escanee desde su celular.
              </span>
            </span>
          </button>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* RN-01: la visita se valida en el servidor antes de sumar el sello. */}
            <button
              type="button"
              aria-label="Escanear QR del cliente"
              aria-describedby={scanDescId}
              onClick={openCamera}
              className="flex min-h-32 w-full flex-col items-start gap-3 rounded-md border-2 border-ink bg-paper p-4 text-left text-ink shadow-md motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-y-0.5 hover:shadow-lg active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            >
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm border-2 border-ink bg-cream">
                <ScanLine aria-hidden="true" className="size-5" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-display text-lg font-extrabold">Escanear QR del cliente</span>
                <span id={scanDescId} className="font-sans text-sm text-ink-muted">
                  Abrí la cámara para validar el QR del cliente y confirmar su visita.
                </span>
              </span>
            </button>

            {/* RN-07: entrega de canje en dos pasos con código de 6 dígitos y pendientes solo lectura. */}
            <button
              type="button"
              aria-label="Entregar canje con código"
              aria-describedby={redeemDescId}
              onClick={onOpenRedemptions}
              className="flex min-h-32 w-full flex-col items-start gap-3 rounded-md border-2 border-ink bg-paper p-4 text-left text-ink shadow-md motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-y-0.5 hover:shadow-lg active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            >
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm border-2 border-ink bg-cream">
                <Gift aria-hidden="true" className="size-5" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-display text-lg font-extrabold">
                  Entregar canje con código
                </span>
                <span id={redeemDescId} className="font-sans text-sm text-ink-muted">
                  Ingresá el código de 6 dígitos o revisá los canjes pendientes.
                </span>
              </span>
            </button>
          </div>
        </div>
      );
    case 'charge':
      return (
        <MerchantQrCharge
          merchantId={merchantId}
          onUsed={(firstName) => setStep({ kind: 'registered', firstName })}
          onCancel={reset}
          onAccessLost={() => {
            // RN-21, RN-24: bloquea la caja y revalida membresías si el comercio o permiso cambió.
            setStep({ kind: 'failed', ...accessLostMessage, accessLost: true });
            onAccessLost();
          }}
        />
      );
    case 'scan':
      return (
        <div className="flex flex-col gap-4">
          <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
            Escaneá el QR del cliente
          </h1>
          <Scanner
            viewportLabel="Visor de cámara para escanear el QR del cliente"
            onDetect={(raw) => void readQr(raw)}
            onCameraError={(reason) => {
              if (acceptedScan.current) return;
              acceptedScan.current = true;
              setStep({
                kind: 'failed',
                title: 'No pudimos abrir la cámara',
                detail: cameraMessages[reason],
              });
            }}
          />
          <Button size="cashier" variant="secondary" onClick={reset}>
            Cancelar
          </Button>
        </div>
      );
    case 'previewing':
      return <ResultScreen tone="pending" title="Validando el QR…" />;
    case 'review':
    case 'confirming': {
      const { intent } = step;
      return (
        <div className="flex flex-col gap-4">
          <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
            Confirmá la visita
          </h1>
          <CameraViewport className="h-36" frameClassName="size-24 border-lime" />
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Check aria-hidden="true" className="size-4" />
            QR leído
          </p>
          <Card>
            <div className="flex items-center gap-3">
              <UserAvatar name={intent.firstName} photoUrl={null} alt="" size="sm" />
              <h2 className="break-words font-display text-2xl font-bold">{intent.firstName}</h2>
            </div>
          </Card>
          <p>Confirmá solo si {intent.firstName} pagó en esta visita.</p>
          {step.kind === 'review' && step.retryMessage && (
            <Banner tone="error" title={step.retryMessage} />
          )}
          <Button
            size="cashier"
            loading={step.kind === 'confirming'}
            onClick={() => void confirmVisit(intent)}
          >
            Confirmar visita
          </Button>
          <Button
            size="cashier"
            variant="secondary"
            disabled={step.kind === 'confirming'}
            onClick={reset}
          >
            Cancelar
          </Button>
        </div>
      );
    }
    case 'registered':
      return (
        <div className="flex flex-col gap-5 text-center">
          <div role="status" className="flex flex-col items-center gap-4">
            <span className="grid size-24 place-items-center rounded-full border-3 border-ink bg-lime shadow-md">
              <Check aria-hidden="true" className="size-12" />
            </span>
            <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
              Sello sumado a {step.firstName}
            </h1>
            <p className="text-sm text-ink-muted">
              {step.businessDate && (
                <>
                  <time dateTime={step.businessDate}>
                    {businessDateFormatter.format(new Date(step.businessDate))}
                  </time>
                  {' · '}
                </>
              )}
              Registrado por {operatorName}
            </p>
          </div>
          <Button size="cashier" onClick={reset}>
            Listo, siguiente cliente
          </Button>
        </div>
      );
    case 'failed':
      return (
        <ResultScreen
          tone="error"
          title={step.title}
          primaryAction={
            step.accessLost ? undefined : (
              <Button size="cashier" onClick={openCamera}>
                Escanear otra vez
              </Button>
            )
          }
          secondaryAction={
            step.accessLost ? undefined : (
              <Button size="cashier" variant="secondary" onClick={reset}>
                Volver al inicio
              </Button>
            )
          }
        >
          {step.detail}
        </ResultScreen>
      );
  }
}
