import Link from 'next/link';

import { footerLinksFor } from '@/lib/navigation/footer-links';
import { cn } from '@/lib/utils';

import { BrandLink } from './brand-link';

export type AppFooterProps = {
  pathname: string;
};

const footerLinkClass =
  'inline-flex min-h-11 items-center font-sans text-sm font-semibold text-blue underline underline-offset-4';

/**
 * Pie común de la app (plan #187): banda `paper` con borde superior `ink`, logo, enlaces de
 * configuración pura (`footerLinksFor`) y aclaración académica. Vive dentro de `AppShell`, sobre
 * la reserva de la barra inferior.
 */
export function AppFooter({ pathname }: AppFooterProps) {
  const links = footerLinksFor(pathname);

  return (
    <footer className="border-t-2 border-ink bg-paper">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6">
        <div className="flex flex-col items-start gap-4 md:flex-row md:items-center md:justify-between">
          {/* En el pie el logo va más liviano (ícono de 32 px, docs/design.md › Logo) que en el header. */}
          <BrandLink className="[&_img]:size-8 [&_span]:text-xl" />
          <ul
            // Tailwind quita los marcadores con `list-style: none` y Safari elimina el rol de lista
            // fuera de `<nav>` si no se declara explícitamente.
            role="list"
            className="flex flex-col gap-1 md:flex-row md:flex-wrap md:items-center md:justify-end md:gap-x-6 md:gap-y-2"
          >
            {links.map((link) => (
              <li key={link.id} className="flex flex-wrap items-center gap-x-1.5">
                {link.prefix !== undefined && (
                  <span className="font-sans text-sm text-ink-muted">{link.prefix}</span>
                )}
                {link.mailto ? (
                  <a href={link.href} className={cn(footerLinkClass, 'break-all')}>
                    {link.label}
                  </a>
                ) : (
                  <Link
                    href={link.href}
                    aria-current={link.current ? 'page' : undefined}
                    className={footerLinkClass}
                  >
                    {link.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
        <p className="font-sans text-xs font-medium text-ink-muted">
          Cartio es un proyecto final del Bootcamp 5.0 by Devlights, sin fines comerciales.
        </p>
      </div>
    </footer>
  );
}
