'use client';

import { useEffect, useRef, type ReactNode } from 'react';

import { Banner } from '@/components/ui/banner';

export type FormAlertProps = {
  /** Error del envío. Cada error nuevo (aunque diga lo mismo) vuelve a llevar el foco al aviso. */
  error: Error | null;
  /** Detalle que sigue al mensaje y se anuncia con él: qué hacer ahora, un enlace de contacto. */
  children?: ReactNode;
};

/**
 * Error de todo el formulario, arriba de los campos (plan #73, decisiones 12 y 13): nunca en un
 * campo, para no sugerir cuál falló. Es el banner de error del sistema de diseño: se anuncia como
 * alerta y recibe el foco, así quien usa teclado o lector de pantalla no tiene que buscarlo.
 */
export function FormAlert({ error, children }: FormAlertProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) ref.current?.focus();
  }, [error]);

  if (!error) return null;

  return (
    <Banner ref={ref} tone="error" title={error.message} tabIndex={-1}>
      {children}
    </Banner>
  );
}
