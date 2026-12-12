// Estado vacío de docs/screens.md (`09e`, `11b`): centrado y sin tarjeta, con un círculo punteado
// arriba, el título, el texto y, si hay, una acción. Es HTML propio: shadcn/ui no lo tiene.
import type { ComponentProps, ReactNode } from 'react';

import { cn } from '@/lib/utils';

export type EmptyStateProps = Omit<ComponentProps<'div'>, 'title'> & {
  /** Lo que va adentro del círculo: un número ("0") o un ícono de lucide. Es decorativo. */
  icon?: ReactNode;
  title: ReactNode;
  /** Nivel del título según la pantalla: `h2` debajo del `h1` de la página. */
  titleAs?: 'h2' | 'h3';
  /** Botón o enlace que saca al usuario del vacío ("Limpiar filtros", "Explorar comercios"). */
  action?: ReactNode;
};

export function EmptyState({
  icon,
  title,
  titleAs: Title = 'h2',
  action,
  children,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn('flex flex-col items-center gap-3 px-4 py-8 text-center text-ink', className)}
      {...props}
    >
      {icon !== undefined && (
        <div
          aria-hidden="true"
          className="flex size-16 items-center justify-center rounded-full border-2 border-dashed border-ink bg-paper font-display text-2xl font-extrabold [&_svg]:size-7"
        >
          {icon}
        </div>
      )}
      <Title className="max-w-sm font-display text-xl font-bold text-balance">{title}</Title>
      {children !== undefined && (
        <div className="max-w-sm text-sm text-pretty text-ink-muted">{children}</div>
      )}
      {action !== undefined && <div className="mt-2 flex flex-col items-center">{action}</div>}
    </div>
  );
}
