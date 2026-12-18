import Link from 'next/link';

import { footerSectionsFor } from '@/lib/navigation/footer-links';
import type { NavigationAudience } from '@/lib/navigation/destinations';
import { cn } from '@/lib/utils';

import { BrandLink } from './brand-link';

export type AppFooterProps = {
  pathname: string;
  audiences: readonly NavigationAudience[];
};

const footerLinkClass =
  'inline-flex min-h-11 items-center font-sans text-sm font-semibold text-blue underline underline-offset-4';

/**
 * Pie común de la app (plan #187, #296): banda `paper` en 4 columnas con identidad de Cartio,
 * accesos organizados en `footerSectionsFor` y aclaración académica.
 */
export function AppFooter({ pathname, audiences }: AppFooterProps) {
  const sections = footerSectionsFor(pathname, { audiences });

  return (
    <footer className="border-t-2 border-ink bg-paper">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
          <div className="flex flex-col items-start gap-3">
            <BrandLink size="sm" />
            <p className="max-w-[34ch] font-sans text-sm text-ink-muted">
              Menús reales, sellos por visita con QR, reseñas verificadas y asistente de IA para
              comercios gastronómicos de tu barrio.
            </p>
          </div>

          {sections.map((section) => (
            <div key={section.id} className="flex flex-col gap-1">
              <p className="font-display text-sm font-bold text-ink">{section.title}</p>
              <ul
                // Tailwind quita los marcadores con `list-style: none` y Safari elimina el rol de
                // lista fuera de `<nav>` si no se declara explícitamente.
                role="list"
                className="flex flex-col gap-0.5"
              >
                {section.links.map((link) => (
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
          ))}
        </div>

        <div className="border-t-2 border-line-muted pt-4">
          <p className="font-sans text-xs font-medium text-ink-muted">
            Cartio es un proyecto final del Bootcamp 5.0 by Devlights, sin fines comerciales.
          </p>
        </div>
      </div>
    </footer>
  );
}
