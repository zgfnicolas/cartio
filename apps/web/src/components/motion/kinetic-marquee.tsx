'use client';

import { Pause, Play } from 'lucide-react';
import { useState, type CSSProperties } from 'react';

import { cn } from '@/lib/utils';

export type KineticMarqueeProps = {
  items: readonly string[];
  tone?: 'orange' | 'ink' | 'lime';
  durationSeconds?: number;
  className?: string;
};

const toneStyles = {
  orange: {
    bar: 'bg-orange text-ink border-ink',
    dot: 'bg-ink',
    controlWrap: 'bg-orange',
    button: 'bg-ink text-cream border-ink hover:bg-cream hover:text-ink',
  },
  ink: {
    bar: 'bg-ink text-cream border-ink',
    dot: 'bg-orange',
    controlWrap: 'bg-ink',
    button: 'bg-cream text-ink border-cream hover:bg-lime hover:text-ink',
  },
  lime: {
    bar: 'bg-lime text-ink border-ink',
    dot: 'bg-ink',
    controlWrap: 'bg-lime',
    button: 'bg-ink text-cream border-ink hover:bg-cream hover:text-ink',
  },
} as const;

/**
 * Cinta editorial en movimiento continuo con botón visible y accesible de pausa/reanudar
 * (WCAG 2.2.2). Cuando el texto alterna entre "Pausar cinta" y "Reanudar cinta", no usa
 * `aria-pressed` para evitar anuncios contradictorios en lectores de pantalla.
 */
export function KineticMarquee({
  items,
  tone = 'ink',
  durationSeconds = 30,
  className,
}: KineticMarqueeProps) {
  const [paused, setPaused] = useState(false);
  const styles = toneStyles[tone];

  const renderGroup = (hidden: boolean) => (
    <div
      aria-hidden={hidden || undefined}
      className="flex shrink-0 items-center gap-6 pr-6 font-display text-sm font-extrabold tracking-wide uppercase md:text-base"
    >
      {items.map((item, idx) => (
        <span key={`${item}-${idx}`} className="inline-flex shrink-0 items-center gap-6">
          <span>{item}</span>
          <span aria-hidden="true" className={cn('size-2 rounded-full', styles.dot)} />
        </span>
      ))}
    </div>
  );

  return (
    <div
      role="region"
      aria-label="Destacados de Cartio"
      className={cn('relative flex items-center overflow-hidden border-y-2', styles.bar, className)}
    >
      <div className="min-w-0 flex-1 overflow-hidden py-3">
        <div
          className="cartio-marquee-track"
          data-paused={paused ? 'true' : 'false'}
          style={{ '--marquee-duration': `${durationSeconds}s` } as CSSProperties}
        >
          {renderGroup(false)}
          {renderGroup(true)}
        </div>
      </div>

      <div className={cn('shrink-0 border-l-2 border-current/25 px-2 py-1.5', styles.controlWrap)}>
        <button
          type="button"
          onClick={() => setPaused((prev) => !prev)}
          className={cn(
            'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-sm border-2 px-2.5 font-mono text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue',
            styles.button,
          )}
        >
          {paused ? (
            <>
              <Play aria-hidden="true" className="size-3.5" />
              <span>Reanudar</span>
            </>
          ) : (
            <>
              <Pause aria-hidden="true" className="size-3.5" />
              <span>Pausar</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
