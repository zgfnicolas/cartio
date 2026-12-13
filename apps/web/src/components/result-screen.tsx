'use client';

import { CircleAlert, Info, LoaderCircle, Mail, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

// Pantalla de resultado de docs/screens.md › Pantalla de resultado: sin tarjeta, sobre `cream`, con
// un círculo de 96 px, el antetítulo, el `h1`, el texto y, pegadas al pie, la acción principal y la
// alternativa. La usan los errores y avisos de Escanear (#208) y, después, otros flujos.

export type ResultTone = 'error' | 'notice' | 'notice-soft' | 'pending';

const circleClasses = {
  error: 'border-error bg-paper text-error',
  notice: 'border-ink bg-paper text-ink',
  // "Falta un paso": el sobre sobre `blue-soft`.
  'notice-soft': 'border-ink bg-blue-soft text-ink',
  // Esperando a la API: el indicador gira (sin movimiento, queda quieto).
  pending: 'border-ink bg-paper text-ink',
} as const satisfies Record<ResultTone, string>;

const defaultIcons = {
  error: CircleAlert,
  notice: Info,
  'notice-soft': Mail,
  pending: LoaderCircle,
} as const satisfies Record<ResultTone, LucideIcon>;

/** Estilo del enlace de la acción alternativa ("Mostrar mi QR"): de 44 px, como los botones. */
export const resultLinkClassName =
  'inline-flex min-h-11 items-center justify-center font-sans text-sm font-semibold text-blue underline underline-offset-4';

export type ResultScreenProps = {
  tone: ResultTone;
  /** Ícono de lucide del círculo. Sin él, el del tono. */
  icon?: LucideIcon;
  /** "Error · lejos del comercio", "Aviso · un sello por día". */
  eyebrow?: string;
  title: ReactNode;
  /** El texto que explica la causa y qué hacer. */
  children?: ReactNode;
  /** El Primario (o el Secundario) a todo el ancho. */
  primaryAction?: ReactNode;
  /** La acción alternativa, como enlace (`resultLinkClassName`). */
  secondaryAction?: ReactNode;
  /**
   * Anuncia el resultado: `alert` para el error y `status` para el resto. Pasá `false` cuando el
   * resultado ya se anuncia por otro lado (el foco va al título al montarse).
   */
  announce?: boolean;
};

export function ResultScreen({
  tone,
  icon,
  eyebrow,
  title,
  children,
  primaryAction,
  secondaryAction,
  announce = true,
}: ResultScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const Icon = icon ?? defaultIcons[tone];
  const role = announce ? (tone === 'error' ? 'alert' : 'status') : undefined;

  // Un cambio de estado sin navegar (escaneó, llegó la respuesta): el lector dice dónde quedó.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div
      data-slot="result-screen"
      data-tone={tone}
      className="flex flex-1 flex-col gap-6 px-4 pt-8 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-ink"
    >
      <div role={role} className="flex flex-col items-center gap-3 text-center">
        <div
          aria-hidden="true"
          className={cn(
            'mb-2 flex size-24 items-center justify-center rounded-full border-[3px] shadow-md',
            circleClasses[tone],
          )}
        >
          <Icon className={cn('size-11', tone === 'pending' && 'motion-safe:animate-spin')} />
        </div>
        {eyebrow !== undefined && (
          <p
            className={cn(
              'font-sans text-[13px] font-semibold',
              tone === 'error' ? 'text-error' : 'text-ink',
            )}
          >
            {eyebrow}
          </p>
        )}
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-h1 font-extrabold tracking-tight text-balance"
        >
          {title}
        </h1>
        {children !== undefined && (
          <div className="max-w-sm font-sans text-sm text-pretty text-ink-muted">{children}</div>
        )}
      </div>
      {(primaryAction !== undefined || secondaryAction !== undefined) && (
        <div className="mt-auto flex flex-col items-stretch gap-2">
          {primaryAction}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
