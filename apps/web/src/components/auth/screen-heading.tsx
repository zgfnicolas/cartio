'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export type ScreenHeadingProps = {
  children: ReactNode;
  /**
   * Lleva el foco al título al montarse. Se usa cuando la pantalla cambia de estado sin navegar
   * (pedí el enlace, contraseña guardada): así el lector de pantalla anuncia dónde quedó.
   */
  focusOnMount?: boolean;
};

/** Título principal de las pantallas de sesión. */
export function ScreenHeading({ children, focusOnMount = false }: ScreenHeadingProps) {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);

  return (
    <h1 ref={ref} tabIndex={-1} className="font-display text-h1 font-extrabold tracking-tight">
      {children}
    </h1>
  );
}
