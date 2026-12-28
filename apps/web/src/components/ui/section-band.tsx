import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export type SectionBandTone = 'cream' | 'paper' | 'sunken' | 'ink' | 'orange';

const toneClasses: Record<SectionBandTone, string> = {
  cream: 'bg-cream text-ink',
  paper: 'bg-paper text-ink',
  sunken: 'bg-sunken text-ink',
  ink: 'bg-ink text-cream',
  orange: 'bg-orange text-ink',
};

export type SectionBandProps = {
  id?: string;
  tone?: SectionBandTone;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  /** Permite controlar si la banda ocupa el ancho total con contenedor interno `max-w-6xl`. */
  contained?: boolean;
  /** Permite enfocar la sección al navegar con anclas del navbar (scroll-spy). */
  tabIndex?: number;
};

/**
 * Banda estructural a sangre para alternar ritmo y jerarquía visual entre secciones de Cartio.
 */
export function SectionBand({
  id,
  tone = 'cream',
  children,
  className,
  innerClassName,
  contained = true,
  tabIndex,
}: SectionBandProps) {
  return (
    <section
      id={id}
      tabIndex={tabIndex}
      className={cn('w-full scroll-mt-20', toneClasses[tone], className)}
    >
      {contained ? (
        <div className={cn('mx-auto w-full max-w-6xl px-4 py-10 md:py-14', innerClassName)}>
          {children}
        </div>
      ) : (
        children
      )}
    </section>
  );
}
