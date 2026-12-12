'use client';

import { Clock, Loader2 } from 'lucide-react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';

export type WaitingConfirmationViewProps = {
  /** Pasó un minuto sin que aparezca la visita (el QR dura 60 s: RN-03). */
  timedOut: boolean;
  /** La última consulta falló (sin conexión o error de la API). */
  failed: boolean;
  /** Se está consultando si la caja ya confirmó. */
  refreshing: boolean;
  /** "Actualizar": consulta en el momento. */
  onRefresh: () => void;
  /** "Volver a mostrar mi QR": pide un QR nuevo. */
  onShowQr: () => void;
};

/**
 * `05c-esperando-mobile`: el cliente ya mostró su QR y espera que la caja confirme la visita. La
 * pantalla no suma nada: solo pregunta a la API si ya existe la visita (RN-01). El nombre del
 * comercio no se muestra porque no se conoce hasta que la visita existe.
 *
 * El estado de `timedOut` no tiene diseño: la caja pudo rechazar la visita (ya sumó hoy, RN-02, o
 * es miembro del comercio, RN-08) y el cliente no lo ve, así que el texto no afirma qué pasó.
 */
export function WaitingConfirmationView({
  timedOut,
  failed,
  refreshing,
  onRefresh,
  onShowQr,
}: WaitingConfirmationViewProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4.5 text-center">
      <div
        aria-hidden="true"
        className="flex size-30 items-center justify-center rounded-full border-3 border-ink bg-paper shadow-md"
      >
        {timedOut ? (
          <Clock className="size-16" strokeWidth={2.5} />
        ) : (
          // Gira solo si el usuario no pidió reducir el movimiento.
          <Loader2 className="size-16 motion-safe:animate-spin" strokeWidth={2.5} />
        )}
      </div>

      {/* El cambio de estado lo anuncia la región `status` de `CustomerQrFlow`. */}
      <h1 className="font-display text-h1 font-extrabold tracking-tight">
        {timedOut ? 'Todavía no vemos tu visita' : 'Estamos confirmando tu visita'}
      </h1>

      <p className="text-base text-ink">
        {timedOut
          ? 'Puede que la caja todavía no la haya confirmado. Probá actualizar o mostrá tu QR otra vez.'
          : 'Tarda unos segundos. No cierres la app.'}
      </p>

      {failed && (
        <Banner tone="error" className="w-full">
          No pudimos consultar si la caja ya confirmó tu visita. Revisá tu conexión y actualizá.
        </Banner>
      )}

      <Banner tone="neutral" announce={false} className="w-full bg-paper">
        Si mostraste tu QR, la caja tiene que tocar &quot;Confirmar&quot;. Si ya lo hizo y no ves el
        sello, actualizá.
      </Banner>

      {timedOut && (
        <Button onClick={onShowQr} className="w-full">
          Volver a mostrar mi QR
        </Button>
      )}
      <Button variant="secondary" loading={refreshing} onClick={onRefresh} className="w-full">
        Actualizar
      </Button>
    </div>
  );
}
