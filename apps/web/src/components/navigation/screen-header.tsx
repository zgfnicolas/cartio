import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { ScreenHeading } from '@/components/auth/screen-heading';

// Encabezado de segundo nivel de docs/screens.md › Encabezados de celular: "←" de 24 px
// (`aria-label` "Volver") y el título. Es el encabezado de las pantallas que no son destino de la
// barra de navegación (#186): Favoritos, la baja y la ficha. Vive en un solo lugar.

export type BackLinkProps = {
  href: string;
  label?: string;
};

export function BackLink({ href, label = 'Volver' }: BackLinkProps) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="-ml-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink"
    >
      <ArrowLeft aria-hidden="true" className="size-6" />
    </Link>
  );
}

export type ScreenHeaderProps = {
  backHref: string;
  backLabel?: string;
  title: ReactNode;
  /** Lo que va a la derecha del título (un botón). */
  action?: ReactNode;
  /** Lleva el foco al título al montarse (un cambio de estado sin navegar). */
  focusTitle?: boolean;
};

/** "← Título" de las pantallas de segundo nivel, con el título como `h1`. */
export function ScreenHeader({
  backHref,
  backLabel,
  title,
  action,
  focusTitle = false,
}: ScreenHeaderProps) {
  return (
    <div className="flex items-center gap-1">
      <BackLink href={backHref} {...(backLabel ? { label: backLabel } : {})} />
      <ScreenHeading focusOnMount={focusTitle}>{title}</ScreenHeading>
      {action !== undefined && <div className="ml-auto">{action}</div>}
    </div>
  );
}
