'use client';

import { checkoutQrRequestSchema } from '@cartio/shared';
import { Check, ScanLine } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { ResultScreen } from '@/components/result-screen';
import type {
  CameraErrorReason,
  QrCameraScannerProps,
} from '@/components/stamps/qr-camera-scanner';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/api-error';
import { useCashierCheckout } from '@/lib/cashier/use-cashier-checkout';

const CameraScanner = dynamic(() => import('@/components/stamps/qr-camera-scanner'), {
  ssr: false,
  loading: () => <p role="status">Cargando lector de QR…</p>,
});

type Intent = { token: string; firstName: string; idempotencyKey: string };
type Step =
  | { kind: 'start' }
  | { kind: 'scan' }
  | { kind: 'previewing' }
  | { kind: 'review'; intent: Intent; retryMessage?: string }
  | { kind: 'confirming'; intent: Intent }
  | { kind: 'registered'; firstName: string }
  | { kind: 'failed'; title: string; detail: string };

const invalidQr = {
  title: 'Ese QR ya no sirve',
  detail: 'Pedile al cliente que abra Mi QR y escaneá el código nuevo.',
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
        return {
          title: 'La caja ya no está disponible',
          detail: 'Comprobá el estado del comercio y los permisos de tu cuenta.',
        };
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
  Scanner?: ComponentType<QrCameraScannerProps>;
  onAccessLost: () => void;
};

export function CashierCheckout({ merchantId, Scanner = CameraScanner, onAccessLost }: Props) {
  const [step, setStep] = useState<Step>({ kind: 'start' });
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
    setStep({ kind: 'failed', ...checkoutMessage(error) });
    if (error instanceof ApiError && ['forbidden', 'not_found'].includes(error.code))
      onAccessLost();
  }

  async function readQr(raw: string) {
    if (acceptedScan.current || operation.current) return;
    acceptedScan.current = true;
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
    const controller = new AbortController();
    operation.current = controller;
    setStep({ kind: 'confirming', intent });
    try {
      await confirm.mutateAsync({
        token: intent.token,
        idempotencyKey: intent.idempotencyKey,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setStep({ kind: 'registered', firstName: intent.firstName });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && (error.status === 0 || error.status >= 500)) {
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
          <h1 className="font-display text-3xl font-bold">Sumar un sello</h1>
          <p>Usá la cámara para leer el QR que te muestra el cliente.</p>
          <Button size="cashier" onClick={openCamera}>
            <ScanLine aria-hidden="true" />
            Escanear QR del cliente
          </Button>
        </div>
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
          <Card>
            <p className="text-sm text-ink-muted">QR leído</p>
            <h2 className="break-words font-display text-2xl font-bold">{intent.firstName}</h2>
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
            <Button size="cashier" onClick={openCamera}>
              Escanear otra vez
            </Button>
          }
          secondaryAction={
            <Button size="cashier" variant="secondary" onClick={reset}>
              Volver al inicio
            </Button>
          }
        >
          {step.detail}
        </ResultScreen>
      );
  }
}
