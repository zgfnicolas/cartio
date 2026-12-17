import { privacyContactEmail } from '@/lib/contact';
import { isDemoModeEnabled } from '@/lib/demo-mode';
import { routes } from '@/lib/routes';

import { isCurrent } from './destinations';

/** Enlace del pie común de la app (plan #187, decisión 7). */
type FooterLinkDefinition = {
  id: string;
  label: string;
  href: string;
  /** Texto previo fuera del enlace (por ejemplo "Contacto:"), para que no entre en su nombre accesible. */
  prefix?: string;
  /** Si abre el cliente de correo (`<a>` nativo y nunca queda marcado como página actual). */
  mailto: boolean;
};

export type FooterLink = FooterLinkDefinition & {
  current: boolean;
};

const demoFooterLink: FooterLinkDefinition = {
  id: 'demo',
  label: 'Probar demo',
  href: routes.demo,
  mailto: false,
};

/** Enlaces visibles en el footer de todas las pantallas con navegación. */
const footerLinks = [
  {
    id: 'merchant-onboarding',
    label: 'Sumá tu comercio',
    href: routes.merchantOnboarding,
    mailto: false,
  },
  {
    id: 'terms',
    label: 'Términos y privacidad',
    href: routes.terms,
    mailto: false,
  },
  {
    id: 'privacy-contact',
    prefix: 'Contacto:',
    label: privacyContactEmail,
    href: `mailto:${privacyContactEmail}`,
    mailto: true,
  },
] as const satisfies readonly FooterLinkDefinition[];

/** Devuelve los enlaces del footer con el actual calculado según `pathname`. */
export function footerLinksFor(pathname: string, options?: { demoMode?: boolean }): FooterLink[] {
  const demoEnabled = options?.demoMode ?? isDemoModeEnabled();
  const visibleLinks: readonly FooterLinkDefinition[] = demoEnabled
    ? [demoFooterLink, ...footerLinks]
    : footerLinks;

  return visibleLinks.map((link: FooterLinkDefinition) => ({
    ...link,
    current: !link.mailto && isCurrent(pathname, link),
  }));
}
