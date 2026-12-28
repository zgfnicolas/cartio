// Basado en el Badge `new-york` de shadcn/ui, adaptado a docs/design.md › Badges y chips.
// El estado nunca va solo en el color: siempre con texto. Los íconos quedan a 14px (`size-3.5`),
// el tamaño decidido para badges en docs/design.md; "Abierto" lleva el punto `success` y
// "Cerrado" el candado, automáticos para que ningún uso los olvide.
import { cva, type VariantProps } from 'class-variance-authority';
import { Lock } from 'lucide-react';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-sm border-2 border-ink px-2 py-0.5 font-sans text-xs font-medium whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        // Tipo de comercio.
        default: 'bg-paper text-ink',
        // Etiqueta de producto: SIN TACC, vegano.
        tag: 'bg-sunken text-ink',
        // Abierto: lleva un punto `success` además del texto.
        open: 'bg-paper text-ink',
        // Cerrado: lleva el candado además del texto.
        closed: 'bg-paper text-ink-muted',
        // El único badge en `lime`: aparece solo cuando el cliente ya puede canjear.
        reward: 'bg-lime text-ink',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export type BadgeProps = ComponentProps<'span'> & VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, children, ...props }: BadgeProps) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props}>
      {variant === 'open' && (
        <span
          aria-hidden="true"
          className="cartio-pulse-dot size-2 shrink-0 rounded-full bg-success"
        />
      )}
      {variant === 'closed' && <Lock aria-hidden="true" />}
      {children}
    </span>
  );
}
