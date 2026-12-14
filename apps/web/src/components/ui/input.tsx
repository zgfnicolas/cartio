'use client';

// Basado en el Input `new-york` de shadcn/ui, adaptado a docs/design.md › Campo de formulario.
// Texto a 16 px (`text-base`): con menos, iOS hace zoom al tocarlo. Dentro de un `Field` toma el
// id, `aria-describedby` y `aria-invalid` del contexto. `ref` es una prop más (React 19), así que
// sirve con `register` de React Hook Form. Dentro de un `Field` el `id` del contexto manda sobre
// uno que se pase al `Input`: la etiqueta apunta a ese id, y con otro no enfocaría el campo.
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

import { useFieldControl } from './field';

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  const field = useFieldControl({
    'aria-describedby': props['aria-describedby'],
    'aria-invalid': props['aria-invalid'],
  });

  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'min-h-11 w-full rounded-sm border-2 border-ink bg-paper p-3 font-sans text-base text-ink',
        'placeholder:text-ink-muted focus-visible:shadow-sm',
        'aria-invalid:border-error',
        'disabled:bg-sunken disabled:text-ink-muted',
        className,
      )}
      {...props}
      {...field}
    />
  );
}
