import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export type PageHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  headingLevel?: 1 | 2;
  className?: string;
};

/**
 * Encabezado estandarizado para pantallas y secciones (sin eyebrow decorativo encima del título,
 * manteniendo jerarquía limpia y una sola línea de acción a la derecha en escritorio).
 */
export function PageHeader({
  title,
  description,
  actions,
  headingLevel = 1,
  className,
}: PageHeaderProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h1';

  return (
    <header
      className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          className={cn(
            'font-display font-extrabold tracking-tight text-balance',
            headingLevel === 1 ? 'text-3xl md:text-4xl' : 'text-2xl md:text-3xl',
          )}
        >
          {title}
        </Heading>
        {description && (
          <p className="max-w-[65ch] text-sm text-ink-muted md:text-base">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
