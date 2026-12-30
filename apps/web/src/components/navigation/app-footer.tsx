import { Smartphone } from 'lucide-react';
import Link from 'next/link';

import { TicketDivider } from '@/components/motion/ticket-divider';
import type { NavigationAudience } from '@/lib/navigation/destinations';
import {
  footerLegalLinksFor,
  footerSectionsFor,
  type FooterLink,
} from '@/lib/navigation/footer-links';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

export type AppFooterProps = {
  pathname: string;
  audiences: readonly NavigationAudience[];
};

const baseLinkClass =
  'inline-flex min-h-11 items-center font-sans font-medium transition-colors hover:text-lime hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime';

function FooterLinkItem({ link, compact = false }: { link: FooterLink; compact?: boolean }) {
  const sizeClass = compact ? 'text-xs' : 'text-sm';
  if (link.mailto) {
    return (
      <a
        href={link.href}
        className={cn(
          baseLinkClass,
          sizeClass,
          'font-semibold break-all text-lime underline underline-offset-4',
        )}
      >
        {link.label}
      </a>
    );
  }
  return (
    <Link
      href={link.href}
      aria-current={link.current ? 'page' : undefined}
      className={cn(
        baseLinkClass,
        sizeClass,
        link.current ? 'font-bold text-lime underline underline-offset-4' : 'text-cream/80',
      )}
    >
      {link.label}
    </Link>
  );
}

function PwaInstallNotice() {
  return (
    <div className="mt-2 flex flex-col gap-2">
      <p className="font-sans text-sm font-semibold text-cream">O instalala como app web</p>
      <p className="font-sans text-xs leading-relaxed text-cream/80">
        Sumala a tu pantalla de inicio desde el navegador para abrirla a pantalla completa.
      </p>
      <span className="inline-flex min-h-9 self-start items-center gap-2 rounded-sm border border-cream/30 bg-ink px-3 py-1.5 font-mono text-xs font-semibold text-cream">
        <Smartphone aria-hidden="true" className="size-4 shrink-0 text-orange" />
        <span>App web instalable · PWA</span>
      </span>
    </div>
  );
}

/**
 * Pie común editorial de la app (#408): ícono solo a la izquierda (sin wordmark "cartio"),
 * 3 columnas filtradas por rol (`RN-27`), bloque honesto de PWA instalable y barra inferior legal.
 */
export function AppFooter({ pathname, audiences }: AppFooterProps) {
  const sections = footerSectionsFor(pathname, { audiences });
  const legalLinks = footerLegalLinksFor(pathname, { audiences });

  return (
    <footer className="no-print overflow-x-clip bg-ink text-cream">
      <TicketDivider variant="checker-orange" className="border-t-0" />

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 pt-12 pb-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-[minmax(0,0.85fr)_repeat(3,minmax(0,1fr))]">
          <div className="flex flex-col items-start">
            <Link
              href={routes.home}
              aria-label="Cartio, inicio"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- SVG propio de la PWA. */}
              <img src="/icons/icon.svg" alt="" width={48} height={48} className="size-12" />
            </Link>
          </div>

          {sections.map((section) => (
            <div key={section.id} className="flex flex-col gap-2">
              <p className="font-display text-base font-bold text-cream">{section.title}</p>

              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-0.5">
                  {section.id === 'contact' && (
                    <p className="font-sans text-sm text-cream/80">
                      Consultas y ejercicio de derechos:
                    </p>
                  )}
                  <ul
                    // Tailwind quita los marcadores con `list-style: none` y Safari elimina el rol de
                    // lista fuera de `<nav>` si no se declara explícitamente.
                    role="list"
                    className="flex flex-col gap-0.5"
                  >
                    {section.links.map((link) => (
                      <li key={link.id}>
                        <FooterLinkItem link={link} />
                      </li>
                    ))}
                  </ul>
                </div>

                {section.id === 'contact' && <PwaInstallNotice />}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-3 border-t border-cream/25 pt-6 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <p className="font-sans text-xs text-cream/80">
            © 2026 Cartio. Todos los derechos reservados.
          </p>
          <ul role="list" className="flex flex-wrap items-center gap-x-6 gap-y-1">
            {legalLinks.map((link) => (
              <li key={link.id} className="flex">
                <FooterLinkItem link={link} compact />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
