import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { isCurrent } from './destinations';

/** Enlace del pie común de la app (plan #187, decisión 7). */
export type FooterLinkDefinition = {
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

/** Enlaces visibles en el footer de todas las pantallas con navegación. */
export const footerLinks = [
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
export function footerLinksFor(
  pathname: string,
  links: readonly FooterLinkDefinition[] = footerLinks,
): FooterLink[] {
  return links.map((link) => ({
    ...link,
    current: !link.mailto && isCurrent(pathname, link),
  }));
}
