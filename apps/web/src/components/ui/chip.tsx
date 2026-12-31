// Chips de docs/design.md › Badges y chips y docs/screens.md › Chips: radio `radius-full`, borde de
// tinta y `shadow-sm`; sin elegir en `paper`, elegido en `blue-soft`. HTML propio: shadcn/ui no
// tiene chips.
// - `Chip`: botón de alternancia (`aria-pressed`) para filtros y opciones.
// - `RemovableChip`: un filtro ya aplicado, con "✕"; tocarlo lo quita.
// - `chipVariants`: el mismo aspecto para un enlace (las categorías del menú llevan a su sección).
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

export const chipVariants = cva(
  [
    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 border-ink px-3',
    'font-sans text-sm font-semibold whitespace-nowrap text-ink shadow-sm',
    'motion-safe:transition-[transform,box-shadow] motion-safe:duration-120',
    'active:translate-x-0.5 active:translate-y-0.5 active:shadow-none',
    'motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0',
    'disabled:pointer-events-none disabled:bg-sunken disabled:text-ink-muted disabled:shadow-none',
    '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  ],
  {
    variants: {
      selected: {
        true: 'bg-blue-soft',
        false: 'bg-paper',
      },
    },
    defaultVariants: { selected: false },
  },
);

export type ChipProps = Omit<ComponentProps<'button'>, 'aria-pressed'> & {
  /** Si el filtro u opción está elegido. Se anuncia con `aria-pressed`, no solo con el color. */
  selected: boolean;
};

export function Chip({ selected, className, type = 'button', ...props }: ChipProps) {
  return (
    <button
      data-slot="chip"
      type={type}
      aria-pressed={selected}
      className={cn(chipVariants({ selected }), className)}
      {...props}
    />
  );
}

export type RemovableChipProps = ComponentProps<'button'> & {
  /** Verbo que se lee antes del nombre del chip: "Quitar filtro: Heladería". */
  removeLabel?: string;
};

export function RemovableChip({
  removeLabel = 'Quitar filtro',
  className,
  type = 'button',
  children,
  ...props
}: RemovableChipProps) {
  return (
    <button
      data-slot="removable-chip"
      type={type}
      className={cn(chipVariants({ selected: true }), className)}
      {...props}
    >
      <span className="sr-only">{removeLabel}:</span> {children}
      <X aria-hidden="true" />
    </button>
  );
}

export type ChipVariantProps = VariantProps<typeof chipVariants>;
