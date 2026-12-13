'use client';

import type { CheckoutVisitResponse } from '@cartio/shared';
import {
  CalendarCheck,
  CameraOff,
  Check,
  CircleAlert,
  Clock,
  MapPin,
  MapPinOff,
  QrCode,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';

import { ResultScreen, resultLinkClassName } from '@/components/result-screen';
import { Button } from '@/components/ui/button';
import { routes } from '@/lib/routes';

export type ScanFailureKind =
  | 'camera_denied'
  | 'camera_unavailable'
  | 'location_required'
  | 'outside_geofence'
  | 'already_visited_today'
  | 'invalid_qr'
  | 'not_cartio_qr'
  | 'member_cannot_earn'
  | 'merchant_not_found'
  | 'generic_error';

export type ScanResultState =
  | { kind: 'success'; visit: CheckoutVisitResponse }
  | { kind: 'error'; reason: ScanFailureKind; detail?: string };

export type ScanResultViewProps = {
  result: ScanResultState;
  onRetry: () => void;
};

const stampDateFormatter = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium',
  // RN-40: fechas visibles al cliente en hora de Argentina.
  timeZone: 'America/Argentina/Buenos_Aires',
});

function formatStampExpiry(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : stampDateFormatter.format(date);
}

/**
 * `05d-exito-mobile` sin el cartón (decisión 7 de #208): sin tarjeta y alineado a la izquierda. En
 * el lugar del cartón va la línea de cuándo vence el sello (RN-40), que el tablero no tiene pero
 * ya funciona. Desde acá también se puede iniciar la reseña verificada de esta visita (#83).
 */
function SuccessView({ visit }: { visit: CheckoutVisitResponse }) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // El resultado llega sin navegar: el foco va al título para que el lector diga dónde quedó.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div
      data-slot="scan-success"
      className="flex flex-1 flex-col gap-3 px-4 pt-8 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-ink"
    >
      <p className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-success">
        <Check aria-hidden="true" className="size-5" />
        Visita confirmada
      </p>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="font-display text-display font-extrabold tracking-tight text-balance"
      >
        Sumaste un sello
      </h1>
      <p className="font-sans text-sm text-ink-muted">
        Vence el{' '}
        <strong className="font-semibold text-ink">
          {formatStampExpiry(visit.stampExpiresAt)}
        </strong>
        .
      </p>
      <Button asChild variant="secondary">
        <Link href={`${routes.newReview}?${new URLSearchParams({ visitId: visit.visitId })}`}>
          Escribir una reseña
        </Link>
      </Button>
      <Button asChild className="mt-auto">
        <Link href={routes.home}>Seguir</Link>
      </Button>
    </div>
  );
}

/** Acción alternativa que no navega ("Probar de nuevo"): un botón con aspecto de enlace. */
function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={resultLinkClassName}>
      {children}
    </button>
  );
}

const showMyQrToTheCashier = (
  <Button asChild>
    <Link href={routes.myQr}>Mostrar mi QR a la caja</Link>
  </Button>
);

const showMyQrLink = (
  <Link href={routes.myQr} className={resultLinkClassName}>
    Mostrar mi QR
  </Link>
);

const backHome = (
  <Button asChild variant="secondary">
    <Link href={routes.home}>Volver al inicio</Link>
  </Button>
);

/**
 * Resultado de escanear el QR del comercio: cada motivo es una pantalla de resultado de
 * docs/screens.md › HU-07 (`05-error-*`), o, donde el tablero no la tiene, la misma con los
 * textos de siempre. El nombre del comercio no está en los textos: la web no lo tiene.
 */
export function ScanResultView({ result, onRetry }: ScanResultViewProps) {
  if (result.kind === 'success') return <SuccessView visit={result.visit} />;

  const { reason, detail } = result;

  switch (reason) {
    // RN-04: fuera de la geocerca de 150 m.
    case 'outside_geofence':
      return (
        <ResultScreen
          tone="error"
          icon={MapPin}
          eyebrow="Error · lejos del comercio"
          title="Parece que no estás en el comercio"
          primaryAction={showMyQrToTheCashier}
          secondaryAction={<LinkButton onClick={onRetry}>Probar de nuevo</LinkButton>}
        >
          Para sumar con el QR de la caja tenés que estar a 150 metros o menos del comercio.
        </ResultScreen>
      );

    // RN-04: sin ubicación precisa no hay visita por QR. "Cómo activar la ubicación" no tiene
    // destino en el artefacto: queda "Probar de nuevo", que vuelve a pedir los permisos.
    case 'location_required':
      return (
        <ResultScreen
          tone="error"
          icon={MapPinOff}
          eyebrow="Error · ubicación"
          title="Activá la ubicación precisa"
          primaryAction={showMyQrToTheCashier}
          secondaryAction={<LinkButton onClick={onRetry}>Probar de nuevo</LinkButton>}
        >
          Necesitamos saber que estás en el comercio. Activá la ubicación precisa en tu celular, o
          mostrá tu QR y la caja confirma la visita.
        </ResultScreen>
      );

    // Sin tablero.
    case 'camera_denied':
    case 'camera_unavailable':
      return (
        <ResultScreen
          tone="error"
          icon={CameraOff}
          eyebrow="Error · cámara"
          title={
            reason === 'camera_denied'
              ? 'Necesitamos permiso para la cámara'
              : 'No pudimos abrir la cámara'
          }
          primaryAction={showMyQrToTheCashier}
          secondaryAction={<LinkButton onClick={onRetry}>Probar de nuevo</LinkButton>}
        >
          {reason === 'camera_denied'
            ? 'Habilitá la cámara en tu navegador para leer el QR del mostrador, o mostrá tu QR a la caja.'
            : 'No encontramos una cámara disponible en este dispositivo. Podés mostrar tu QR a la caja.'}
        </ResultScreen>
      );

    // RN-02: un sello por día. "Ver mi cartón" llega con #81.
    case 'already_visited_today':
      return (
        <ResultScreen
          tone="notice"
          icon={CalendarCheck}
          eyebrow="Aviso · un sello por día"
          title="Ya sumaste el sello de hoy"
          primaryAction={backHome}
        >
          En cada comercio se suma un sello por día. Volvé mañana y sumá el próximo.
        </ResultScreen>
      );

    // RN-03: el QR dura un minuto y se usa una sola vez.
    case 'invalid_qr':
      return (
        <ResultScreen
          tone="error"
          icon={Clock}
          eyebrow="Error · QR vencido"
          title="Ese QR ya no sirve"
          primaryAction={<Button onClick={onRetry}>Escanear otra vez</Button>}
          secondaryAction={showMyQrLink}
        >
          Cada QR dura un minuto y se usa una sola vez. Pedile a la caja que toque &quot;Cobrar con
          sello&quot; de nuevo y escaneá el QR nuevo.
        </ResultScreen>
      );

    // Sin tablero.
    case 'not_cartio_qr':
      return (
        <ResultScreen
          tone="error"
          icon={QrCode}
          eyebrow="Error · QR inválido"
          title="Ese QR no es de un comercio de Cartio"
          primaryAction={<Button onClick={onRetry}>Escanear otra vez</Button>}
          secondaryAction={showMyQrLink}
        >
          Apuntá al QR que aparece en la pantalla del comercio cuando pagás.
        </ResultScreen>
      );

    // RN-08, del lado del cliente. Sin tablero.
    case 'member_cannot_earn':
      return (
        <ResultScreen
          tone="notice"
          icon={CircleAlert}
          eyebrow="Aviso · miembro del comercio"
          title="No podés sumar sellos en tu comercio"
          primaryAction={backHome}
        >
          Quienes trabajan o son dueños de un comercio no pueden sumar sellos en ese mismo comercio.
        </ResultScreen>
      );

    // El comercio no existe o está desactivado (RN-24) y los errores que no tienen su pantalla.
    default:
      return (
        <ResultScreen
          tone="error"
          icon={CircleAlert}
          eyebrow="Error"
          title="No pudimos sumar el sello"
          primaryAction={<Button onClick={onRetry}>Probar de nuevo</Button>}
          secondaryAction={showMyQrLink}
        >
          {detail ?? 'Algo salió mal al validar el QR. Probá de nuevo o mostrá tu QR a la caja.'}
        </ResultScreen>
      );
  }
}
