// Etiqueta de campo (docs/design.md › Campo de formulario): un `label` nativo con el estilo
// `label` (14 px semibold). No hace falta el Label de Radix: no agrega nada a un `label` con `htmlFor`.
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn('font-sans text-sm font-semibold text-ink', className)}
      {...props}
    />
  );
}
