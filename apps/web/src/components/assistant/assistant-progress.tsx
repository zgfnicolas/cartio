'use client';

import { Check, ChevronDown, LoaderCircle } from 'lucide-react';
import { useId, useState } from 'react';

import { cn } from '@/lib/utils';

import type { AssistantStep } from './assistant-turns';

const quietLink =
  'inline-flex min-h-11 items-center gap-1 rounded-sm px-1 text-sm font-semibold text-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

/**
 * Línea de progreso del asistente (#269): un renglón `sunken`, sin borde ni sombra (como el
 * esqueleto de carga), con lo que el servidor hace en este momento. "Ver pasos" despliega los pasos
 * reales del SSE (#264). Mientras busca ofrece cancelar; al terminar queda como resumen de una
 * línea. Es solo una vista: el anuncio para lectores de pantalla lo hace la región `aria-live`.
 */
export function AssistantProgress({
  steps,
  status,
  onCancel,
}: {
  steps: readonly AssistantStep[];
  /** En curso, con el texto de la fase actual; o terminada, con el resumen. */
  status: { kind: 'running'; label: string } | { kind: 'done'; summary: string };
  onCancel?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const running = status.kind === 'running';

  return (
    <div className="flex flex-col rounded-md bg-sunken px-3 py-1 text-sm text-ink-muted">
      <div className="flex min-h-11 items-center gap-2">
        {running ? (
          <LoaderCircle
            aria-hidden="true"
            className="size-4 shrink-0 text-ink motion-safe:animate-spin"
          />
        ) : (
          <Check aria-hidden="true" className="size-4 shrink-0 text-ink" />
        )}
        <p className="min-w-0 flex-1 leading-snug">{running ? status.label : status.summary}</p>
        {running && onCancel && (
          <button type="button" className={quietLink} onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>

      {steps.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            className={cn(quietLink, 'self-start font-medium text-ink-muted')}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? 'Ocultar pasos' : 'Ver pasos'}
            <ChevronDown
              aria-hidden="true"
              className={cn('size-4 motion-safe:transition-transform', expanded && 'rotate-180')}
            />
          </button>
          <ol id={listId} hidden={!expanded} className="flex flex-col gap-1.5 pb-2 pl-1">
            {steps.map((step, index) => {
              const current = running && index === steps.length - 1;
              return (
                <li key={`${step.key}-${index}`} className="flex items-start gap-2 leading-snug">
                  {current ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="mt-0.5 size-3.5 shrink-0 motion-safe:animate-spin"
                    />
                  ) : (
                    <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                  )}
                  <span>
                    {current ? step.label : step.label.replace(/…$/, '')}
                    <span className="sr-only">{current ? ' (en curso)' : ' (hecho)'}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
