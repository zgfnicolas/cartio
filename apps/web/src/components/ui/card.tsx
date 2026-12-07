// Basado en el Card `new-york` de shadcn/ui, adaptado a docs/design.md › Tarjeta de comercio:
// `paper`, borde `stroke`, `radius-md`, `shadow-md` y padding `space-4`.
// Cambios: `interactive` (hover que sube) y `asChild` para que toda la tarjeta sea un enlace, y
// `CardTitle` con el nivel de encabezado a elección.
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

const cardVariants = cva(
  'flex flex-col gap-4 rounded-md border-2 border-ink bg-paper p-4 text-ink shadow-md',
  {
    variants: {
      // Cuando toda la tarjeta es un enlace: la misma mecánica de cartón que el botón.
      interactive: {
        true: [
          'motion-safe:transition-[transform,box-shadow] motion-safe:duration-120',
          'hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-lg',
          'active:translate-x-0.5 active:translate-y-0.5 active:shadow-sm',
          'motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0',
          'motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0',
        ],
        false: '',
      },
    },
    defaultVariants: { interactive: false },
  },
);

export type CardProps = ComponentProps<'div'> &
  VariantProps<typeof cardVariants> & {
    /** Usa el hijo como elemento: `<Card asChild interactive><a href="…">…</a></Card>`. */
    asChild?: boolean;
  };

export function Card({ className, interactive, asChild = false, ...props }: CardProps) {
  const Comp = asChild ? Slot.Root : 'div';
  return (
    <Comp data-slot="card" className={cn(cardVariants({ interactive }), className)} {...props} />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div data-slot="card-header" className={cn('flex flex-col gap-1', className)} {...props} />
  );
}

export type CardTitleProps = ComponentProps<'h3'> & {
  /** Nivel del encabezado: depende de la pantalla donde se use la tarjeta. */
  as?: 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
};

export function CardTitle({ as: Heading = 'h3', className, ...props }: CardTitleProps) {
  return (
    <Heading
      data-slot="card-title"
      className={cn('font-display text-xl font-bold', className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      data-slot="card-description"
      className={cn('font-sans text-sm text-ink-muted', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div data-slot="card-content" className={cn('font-sans text-base', className)} {...props} />
  );
}

export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div data-slot="card-footer" className={cn('flex items-center gap-2', className)} {...props} />
  );
}
