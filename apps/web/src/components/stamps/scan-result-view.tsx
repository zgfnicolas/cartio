'use client';

import type { CheckoutVisitResponse } from '@cartio/shared';
import {
  AlertCircle,
  CalendarCheck,
  CameraOff,
  CheckCircle2,
  Clock,
  MapPin,
  MapPinOff,
} from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

export function ScanResultView({ result, onRetry }: ScanResultViewProps) {
  if (result.kind === 'success') {
    return (
      <Card className="w-full items-center gap-4 p-6 text-center shadow-lg">
        <div className="flex size-16 items-center justify-center rounded-full border-2 border-ink bg-lime text-ink shadow-md">
          <CheckCircle2 aria-hidden="true" className="size-8" />
        </div>
        <p className="text-xs font-semibold text-success">Visita confirmada</p>
        <h1 className="font-display text-h1 font-extrabold">Sello sumado</h1>
        <p className="text-sm text-ink-muted">
          Sumaste 1 sello por tu visita de hoy. Vence el{' '}
          <strong className="font-semibold text-ink">
            {formatStampExpiry(result.visit.stampExpiresAt)}
          </strong>
          .
        </p>
        <Button asChild variant="default" className="w-full">
          <Link href={routes.home}>Seguir</Link>
        </Button>
      </Card>
    );
  }

  const { reason, detail } = result;

  // Alineado a docs/screens.md › HU-07 (tabla de pantallas de resultado).
  switch (reason) {
    case 'outside_geofence':
      return (
        <Card role="alert" className="w-full items-center gap-4 p-6 text-center shadow-lg">
          <div className="flex size-16 items-center justify-center rounded-full border-2 border-error bg-paper text-error shadow-md">
            <MapPin aria-hidden="true" className="size-7" />
          </div>
          <p className="text-xs font-semibold text-error">Error · lejos del comercio</p>
          <h1 className="font-display text-h1 font-extrabold">
            Parece que no estás en el comercio
          </h1>
          <p className="text-sm text-ink-muted">
            Para sumar con el QR de la caja tenés que estar a 150 metros o menos del comercio.
          </p>
          <Button asChild variant="default" className="w-full">
            <Link href={routes.myQr}>Mostrar mi QR a la caja</Link>
          </Button>
          <Button variant="secondary" onClick={onRetry} className="w-full">
            Probar de nuevo
          </Button>
        </Card>
      );

    case 'location_required':
      return (
        <Card role="alert" className="w-full items-center gap-4 p-6 text-center shadow-lg">
          <div className="flex size-16 items-center justify-center rounded-full border-2 border-error bg-paper text-error shadow-md">
            <MapPinOff aria-hidden="true" className="size-7" />
          </div>
          <p className="text-xs font-semibold text-error">Error · ubicación</p>
          <h1 className="font-display text-h1 font-extrabold">Activá la ubicación precisa</h1>
          <p className="text-sm text-ink-muted">
            Necesitamos saber que estás en el comercio. Activá la ubicación precisa en tu celular, o
            mostrá tu QR y la caja confirma la visita.
          </p>
          <Button asChild variant="default" className="w-full">
            <Link href={routes.myQr}>Mostrar mi QR a la caja</Link>
          </Button>
          <Button variant="secondary" onClick={onRetry} className="w-full">
            Probar de nuevo
          </Button>
        </Card>
      );

    case 'camera_denied':
    case 'camera_unavailable':
      return (
        <Card role="alert" className="w-full items-center gap-4 p-6 text-center shadow-lg">
          <div className="flex size-16 items-center justify-center rounded-full border-2 border-error bg-paper text-error shadow-md">
            <CameraOff aria-hidden="true" className="size-7" />
          </div>
          <p className="text-xs font-semibold text-error">Error · cámara</p>
          <h1 className="font-display text-h1 font-extrabold">
            {reason === 'camera_denied'
              ? 'Necesitamos permiso para la cámara'
              : 'No pudimos abrir la cámara'}
          </h1>
          <p className="text-sm text-ink-muted">
            {reason === 'camera_denied'
              ? 'Habilitá la cámara en tu navegador para leer el QR del mostrador, o mostrá tu QR a la caja.'
              : 'No encontramos una cámara disponible en este dispositivo. Podés mostrar tu QR a la caja.'}
          </p>
          <Button asChild variant="default" className="w-full">
            <Link href={routes.myQr}>Mostrar mi QR a la caja</Link>
          </Button>
          <Button variant="secondary" onClick={onRetry} className="w-full">
            Probar de nuevo
          </Button>
        </Card>
      );

    case 'already_visited_today':
      return (
        <Card role="alert" className="w-full items-center gap-4 p-6 text-center shadow-lg">
          <div className="flex size-16 items-center justify-center rounded-full border-2 border-ink bg-blue-soft text-ink shadow-md">
            <CalendarCheck aria-hidden="true" className="size-7" />
          </div>
          <p className="text-xs font-semibold text-ink-muted">Aviso · un sello por día</p>
          <h1 className="font-display text-h1 font-extrabold">Ya sumaste el sello de hoy</h1>
          <p className="text-sm text-ink-muted">
            En cada comercio se suma un sello por día. Volvé mañana y sumá el próximo.
          </p>
          <Button asChild variant="secondary" className="w-full">
            <Link href={routes.home}>Volver al inicio</Link>
          </Button>
        </Card>
      );

    case 'invalid_qr':
    case 'not_cartio_qr':
      return (
        <Card role="alert" className="w-full items-center gap-4 p-6 text-center shadow-lg">
          <div className="flex size-16 items-center justify-center rounded-full border-2 border-error bg-paper text-error shadow-md">
            <Clock aria-hidden="true" className="size-7" />
          </div>
          <p className="text-xs font-semibold text-error">
            {reason === 'invalid_qr' ? 'Error · QR vencido' : 'Error · QR inválido'}
          </p>
          <h1 className="font-display text-h1 font-extrabold">
            {reason === 'invalid_qr'
              ? 'Ese QR ya no sirve'
              : 'Ese QR no es de un comercio de Cartio'}
          </h1>
          <p className="text-sm text-ink-muted">
            {reason === 'invalid_qr'
              ? 'Cada QR dura un minuto y se usa una sola vez. Pedile a la caja uno nuevo y escanealo otra vez.'
              : 'Apuntá al QR que aparece en la pantalla del comercio cuando pagás.'}
          </p>
          <Button variant="default" onClick={onRetry} className="w-full">
            Escanear otra vez
          </Button>
          <Link
            href={routes.myQr}
            className="inline-flex min-h-11 items-center justify-center font-sans text-sm font-semibold text-blue underline underline-offset-4"
          >
            Mostrar mi QR
          </Link>
        </Card>
      );

    case 'member_cannot_earn':
      return (
        <Card role="alert" className="w-full items-center gap-4 p-6 text-center shadow-lg">
          <div className="flex size-16 items-center justify-center rounded-full border-2 border-ink bg-sunken text-ink shadow-md">
            <AlertCircle aria-hidden="true" className="size-7" />
          </div>
          <p className="text-xs font-semibold text-error">Aviso · miembro del comercio</p>
          <h1 className="font-display text-h1 font-extrabold">
            No podés sumar sellos en tu comercio
          </h1>
          <p className="text-sm text-ink-muted">
            Quienes trabajan o son dueños de un comercio no pueden sumar sellos en ese mismo
            comercio.
          </p>
          <Button asChild variant="secondary" className="w-full">
            <Link href={routes.home}>Volver al inicio</Link>
          </Button>
        </Card>
      );

    default:
      return (
        <Card role="alert" className="w-full items-center gap-4 p-6 text-center shadow-lg">
          <div className="flex size-16 items-center justify-center rounded-full border-2 border-error bg-paper text-error shadow-md">
            <AlertCircle aria-hidden="true" className="size-7" />
          </div>
          <p className="text-xs font-semibold text-error">Error</p>
          <h1 className="font-display text-h1 font-extrabold">No pudimos sumar el sello</h1>
          <p className="text-sm text-ink-muted">
            {detail ?? 'Algo salió mal al validar el QR. Probá de nuevo o mostrá tu QR a la caja.'}
          </p>
          <Button variant="default" onClick={onRetry} className="w-full">
            Probar de nuevo
          </Button>
          <Link
            href={routes.myQr}
            className="inline-flex min-h-11 items-center justify-center font-sans text-sm font-semibold text-blue underline underline-offset-4"
          >
            Mostrar mi QR
          </Link>
        </Card>
      );
  }
}
