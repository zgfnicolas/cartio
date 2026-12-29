import { ArrowDownRight, Sparkles } from 'lucide-react';
import Link from 'next/link';

import { TicketDivider } from '@/components/motion/ticket-divider';
import type { NavigationAudience } from '@/lib/navigation/destinations';
import { footerSectionsFor } from '@/lib/navigation/footer-links';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

export type AppFooterProps = {
  pathname: string;
  audiences: readonly NavigationAudience[];
};

const footerLinkClass =
  'inline-flex min-h-11 items-center font-sans text-sm font-semibold text-lime underline underline-offset-4 transition-colors hover:text-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime';

/**
 * Pie común editorial de la app: remate gráfico con `TicketDivider`, franja de acciones rápidas
 * filtradas por rol (RN-27) y 4 columnas numeradas.
 */
export function AppFooter({ pathname, audiences }: AppFooterProps) {
  const sections = footerSectionsFor(pathname, { audiences });
  const canUseAssistant = audiences.every(
    (audience) => audience === 'visitor' || audience === 'customer',
  );

  return (
    <footer className="no-print overflow-x-clip bg-ink text-cream">
      <TicketDivider variant="checker-orange" className="border-t-0" />

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 pt-12 pb-12">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex max-w-xl flex-col gap-2">
            <p className="font-display text-2xl leading-tight font-extrabold tracking-tight text-cream sm:text-3xl">
              ¿Ya sabés qué comer hoy?
            </p>
            <p className="font-sans text-sm text-cream/80 sm:text-base">
              Menús actualizados, sellos con QR en una sola cuenta y reseñas verificadas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`${routes.home}?mode=platos#explorar`}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border-2 border-cream bg-orange px-4 font-sans text-sm font-bold text-ink shadow-[3px_3px_0_0_var(--color-cream)] transition-[transform,box-shadow] duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
            >
              Explorar platos
              <ArrowDownRight aria-hidden="true" className="size-4" />
            </Link>
            {canUseAssistant && (
              <Link
                href={routes.assistant}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border-2 border-cream bg-transparent px-4 font-sans text-sm font-bold text-cream transition-colors hover:bg-lime hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
              >
                <Sparkles aria-hidden="true" className="size-4" />
                Preguntar a la IA
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {sections.map((section, index) => (
            <div key={section.id} className="flex flex-col gap-2">
              <div className="flex items-baseline gap-2">
                <span aria-hidden="true" className="font-mono text-xs font-bold text-orange">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <p className="font-display text-sm font-bold text-cream">{section.title}</p>
              </div>
              <ul
                // Tailwind quita los marcadores con `list-style: none` y Safari elimina el rol de
                // lista fuera de `<nav>` si no se declara explícitamente.
                role="list"
                className="flex flex-col gap-0.5"
              >
                {section.links.map((link) => (
                  <li key={link.id} className="flex flex-wrap items-center gap-x-1.5">
                    {link.prefix !== undefined && (
                      <span className="font-sans text-sm text-cream/75">{link.prefix}</span>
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
      </div>
    </footer>
  );
}
