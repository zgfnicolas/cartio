'use client';

import { useEffect, useRef, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

import { onScrollNear } from './on-scroll-near';

export type ParallaxFrameProps = {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  /** Amplitud vertical del paralaje en porcentaje (`scrub`). */
  strength?: number;
};

/**
 * Marco con recorte (`overflow-clip`) y paralaje suave en scroll usando `transform` (compositor).
 * Se desactiva automáticamente si `prefers-reduced-motion: reduce`.
 */
export function ParallaxFrame({
  children,
  className,
  innerClassName,
  strength = 10,
}: ParallaxFrameProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const inner = innerRef.current;
    if (!wrapper || !inner) return;

    let cancelled = false;
    let revert: (() => void) | undefined;
    const stop = onScrollNear(wrapper, () => {
      void import('./gsap-client').then(({ ensureGsapScrollTrigger, gsap }) => {
        if (cancelled || !ensureGsapScrollTrigger()) return;
        const mm = gsap.matchMedia();
        revert = () => mm.revert();
        mm.add('(prefers-reduced-motion: no-preference)', () => {
          gsap.fromTo(
            inner,
            { yPercent: -strength / 2, scale: 1.06 },
            {
              yPercent: strength / 2,
              scale: 1.06,
              ease: 'none',
              scrollTrigger: {
                trigger: wrapper,
                start: 'top bottom',
                end: 'bottom top',
                scrub: 0.6,
              },
            },
          );
        });
      });
    });

    return () => {
      cancelled = true;
      stop();
      revert?.();
    };
  }, [strength]);

  return (
    <div ref={wrapperRef} className={cn('overflow-clip', className)}>
      <div ref={innerRef} className={cn('size-full', innerClassName)}>
        {children}
      </div>
    </div>
  );
}
