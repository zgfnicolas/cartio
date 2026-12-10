'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export type FormAlertProps = {
  /** Error del envío. Cada error nuevo (aunque diga lo mismo) vuelve a llevar el foco al aviso. */
  error: Error | null;
  /** Detalle que sigue al mensaje y se anuncia con él: qué hacer ahora, un enlace de contacto. */
  children?: ReactNode;
};

/**
 * Error de todo el formulario, arriba de los campos (plan #73, decisiones 12 y 13): nunca en un
 * campo, para no sugerir cuál falló. Se anuncia como alerta y recibe el foco, así quien usa
 * teclado o lector de pantalla no tiene que buscarlo.
 */
export function FormAlert({ error, children }: FormAlertProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) ref.current?.focus();
  }, [error]);

  if (!error) return null;

  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="rounded-sm border-2 border-error bg-paper p-3 font-sans text-sm font-semibold text-error"
    >
      <p>{error.message}</p>
      {children}
    </div>
  );
}
