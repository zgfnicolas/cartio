import Link from 'next/link';

import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

export type BrandLinkProps = {
  className?: string;
};

/**
 * Ícono y logotipo de Cartio, enlace al inicio (docs/design.md › Logo). El nombre accesible es
 * "Cartio, inicio": dice adónde lleva, no solo la marca. El ícono es `/icons/icon.svg`, el mismo de
 * la PWA, así cambia junto con él.
 */
export function BrandLink({ className }: BrandLinkProps) {
  return (
    <Link
      href={routes.home}
      aria-label="Cartio, inicio"
      className={cn('inline-flex min-h-11 shrink-0 items-center gap-2 text-ink', className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG propio: next/image no suma nada. */}
      <img src="/icons/icon.svg" alt="" width={40} height={40} className="size-10" />
      <span
        aria-hidden="true"
        className="font-display text-2xl font-extrabold tracking-[-0.03em] lowercase"
      >
        cartio
      </span>
    </Link>
  );
}
