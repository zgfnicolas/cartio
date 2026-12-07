// Basado en el Button `new-york` de shadcn/ui, adaptado a la mecánica de cartón (docs/design.md › Botón).
// Cambios: variante `blue`, tamaño `cashier`, `loading` y `type="button"` por defecto.
// El foco lo da la regla `:focus-visible` de globals.css.
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps, MouseEvent } from 'react';

import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 rounded-md border-2 border-ink px-4 py-3',
    'font-sans text-sm font-semibold whitespace-nowrap shadow-md',
    'motion-safe:transition-[transform,box-shadow] motion-safe:duration-120',
    'hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-lg',
    'active:translate-x-0.5 active:translate-y-0.5 active:shadow-sm',
    'motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0',
    'motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0',
    'disabled:pointer-events-none disabled:bg-sunken disabled:text-ink-muted disabled:shadow-none',
    'aria-disabled:pointer-events-none aria-disabled:bg-sunken aria-disabled:text-ink-muted aria-disabled:shadow-none',
    '[&_svg]:pointer-events-none [&_svg]:size-5 [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        // Primario: la acción principal, uno solo a la vista.
        default: 'bg-orange text-ink',
        secondary: 'bg-paper text-ink',
        blue: 'bg-blue text-white',
        destructive: 'bg-error text-white',
      },
      size: {
        default: 'min-h-11',
        // Modo caja del comercio (GLOSSARY.md: CashierMode): 48 px.
        cashier: 'min-h-12',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

// Sin `loading` ni `onClick` el botón no lleva ningún manejador: así también sirve en un Server
// Component, donde React no deja pasar funciones a un elemento.
function blockClick(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
}

export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** Usa el hijo como elemento (un enlace con aspecto de botón): un enlace que navega nunca es un `<button>`. */
    asChild?: boolean;
    /**
     * Pedido en curso: queda `aria-busy` y `aria-disabled` sin perder el foco y sin repetir el envío.
     * Traba el clic con una función, así que solo se usa en un Client Component (donde hay un pedido).
     */
    loading?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  type = 'button',
  onClick,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
      aria-busy={loading || undefined}
      aria-disabled={loading || props['aria-disabled']}
      onClick={loading ? blockClick : onClick}
    />
  );
}
