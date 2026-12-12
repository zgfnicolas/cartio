import { ArrowLeft, X } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { ScreenHeading } from '@/components/auth/screen-heading';
import { routes } from '@/lib/routes';

// Encabezado de segundo nivel de docs/screens.md › Encabezados de celular: "←" de 24 px
// (`aria-label` "Volver") y el título. Es el encabezado de las pantallas que no son destino de la
// barra de navegación (#186): Favoritos, la baja y la ficha. Vive en un solo lugar.
// El de los flujos ("✕ Mi QR", "✕ Sumar sello") es `FlowHeader`, más abajo.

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

export type CloseLinkProps = {
  /** A dónde lleva el "✕"; por defecto, al inicio. */
  href?: string;
};

/** "✕" de 24 px sin caja, con un área de 44 px (`aria-label` "Cerrar"). */
export function CloseLink({ href = routes.home }: CloseLinkProps) {
  return (
    <Link
      href={href}
      aria-label="Cerrar"
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink"
    >
      <X aria-hidden="true" className="size-6" />
    </Link>
  );
}

export type FlowHeaderProps = {
  /** El nombre del flujo, en `label` ("Mi QR", "Sumar sello"). */
  title: string;
  closeHref?: string;
};

/**
 * Barra "✕ Título" de los flujos a pantalla completa del celular (`05b-mi-qr-mobile`,
 * `05-sello-mobile`): `paper`, con borde inferior, a todo el ancho. Desde `md` no se ve: ahí
 * manda la barra superior de la app y los tableros de escritorio no llevan "✕".
 */
export function FlowHeader({ title, closeHref }: FlowHeaderProps) {
  return (
    <header className="flex items-center gap-2 border-b-2 border-ink bg-paper px-4 py-3 md:hidden">
      <CloseLink {...(closeHref ? { href: closeHref } : {})} />
      <span className="font-sans text-sm font-semibold text-ink">{title}</span>
    </header>
  );
}
