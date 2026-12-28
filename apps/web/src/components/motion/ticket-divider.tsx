import { cn } from '@/lib/utils';

export type TicketDividerProps = {
  variant?: 'checker' | 'checker-orange' | 'ticket';
  className?: string;
};

/**
 * Separador gráfico editorial reutilizable entre bandas a sangre. Decorativo (`aria-hidden`).
 */
export function TicketDivider({ variant = 'checker', className }: TicketDividerProps) {
  if (variant === 'ticket') {
    return (
      <div
        aria-hidden="true"
        className={cn(
          'flex w-full items-center gap-2 overflow-hidden py-1 text-ink-muted',
          className,
        )}
      >
        <div className="size-3 shrink-0 -ml-1.5 rounded-full border-2 border-ink bg-cream" />
        <div className="h-0 flex-1 border-t-2 border-dashed border-ink/50" />
        <div className="size-3 shrink-0 -mr-1.5 rounded-full border-2 border-ink bg-cream" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      data-tone={variant === 'checker-orange' ? 'orange' : undefined}
      className={cn('cartio-checker-band w-full border-y-2 border-ink', className)}
    />
  );
}
