'use client';

import { Gift, RotateCcw, Stamp } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { editorialImage } from '@/lib/images/editorial';
import { cn } from '@/lib/utils';

const TOTAL_SLOTS = 5;

/** Cartón de ejemplo que se puede estampar. `StampBand` lo baja al acercarse (#448). */
export function StampCardDemo() {
  const [stamps, setStamps] = useState(3);
  const [lastStampedIndex, setLastStampedIndex] = useState<number | null>(null);
  const complete = stamps >= TOTAL_SLOTS;

  const handleStamp = () => {
    if (complete) {
      setStamps(0);
      setLastStampedIndex(null);
      return;
    }
    const next = stamps + 1;
    setStamps(next);
    setLastStampedIndex(next - 1);
  };

  return (
    <div className="flex flex-col gap-4 rounded-lg border-3 border-cream bg-cream p-5 text-ink shadow-[6px_6px_0_0_var(--color-lime)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="font-display text-lg font-extrabold">Café de barrio</span>
          <span className="font-mono text-xs font-semibold text-ink-muted">
            Ejemplo interactivo
          </span>
        </div>
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- Ilustración editorial en public/images/editorial */}
          <img
            {...editorialImage('stamp-craft')}
            sizes="52px"
            alt=""
            width={52}
            height={52}
            loading="lazy"
            decoding="async"
            className="size-13 rounded-md border-2 border-ink object-cover"
          />
          <span className="font-mono text-lg font-bold tabular-nums">
            {stamps}/{TOTAL_SLOTS}
          </span>
        </div>
      </div>

      <div
        role="img"
        aria-label={`Cartón interactivo de ejemplo: ${stamps} de ${TOTAL_SLOTS} sellos`}
        className="grid grid-cols-5 gap-2.5"
      >
        {Array.from({ length: TOTAL_SLOTS }, (_, index) => {
          const filled = index < stamps;
          const isGift = index === TOTAL_SLOTS - 1;
          const animate = lastStampedIndex === index;
          return (
            <div
              key={index}
              className={cn(
                'flex aspect-square items-center justify-center rounded-md border-2 transition-colors',
                filled
                  ? 'border-ink bg-lime text-ink shadow-sm'
                  : 'border-dashed border-ink bg-sunken text-ink-muted',
                animate && 'cartio-stamp-pop',
              )}
            >
              {isGift ? (
                <Gift aria-hidden="true" className="size-6" />
              ) : (
                <Stamp aria-hidden="true" className="size-6" />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Badge variant={complete ? 'reward' : 'tag'}>
          <Gift aria-hidden="true" />
          {complete ? 'Recompensa lista · Café gratis' : `${TOTAL_SLOTS} sellos · Café gratis`}
        </Badge>

        <button
          type="button"
          onClick={handleStamp}
          className="inline-flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-ink px-4 font-sans text-sm font-bold text-cream shadow-sm transition-[transform,box-shadow] duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
        >
          {complete ? (
            <>
              <RotateCcw aria-hidden="true" className="size-4" />
              Reiniciar ejemplo
            </>
          ) : (
            <>
              <Stamp aria-hidden="true" className="size-4" />
              Estampar sello de prueba
            </>
          )}
        </button>
      </div>
    </div>
  );
}
