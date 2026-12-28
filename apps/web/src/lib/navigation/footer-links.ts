import { privacyContactEmail } from '@/lib/contact';
import { isDemoModeEnabled } from '@/lib/demo-mode';
import { routes } from '@/lib/routes';

import { isCurrent, type NavigationAudience } from './destinations';

/** Enlace del pie común de la app (plan #187, #296). */
type FooterLinkDefinition = {
  id: string;
  label: string;
  href: string;
  /** Texto previo fuera del enlace (por ejemplo "Contacto:"), para que no entre en su nombre accesible. */
  prefix?: string;
  /** Si abre el cliente de correo (`<a>` nativo y nunca queda marcado como página actual). */
  mailto: boolean;
  audiences: readonly NavigationAudience[];
};

export type FooterLink = Omit<FooterLinkDefinition, 'audiences'> & {
  current: boolean;
};

export type FooterSection = {
  id: string;
  title: string;
  links: FooterLink[];
};

const demoFooterLink: FooterLinkDefinition = {
  id: 'demo',
  label: 'Probar demo',
  href: routes.demo,
  mailto: false,
  audiences: ['visitor'],
};

const allAudiences: readonly NavigationAudience[] = ['visitor', 'customer', 'admin'];
const clientAudiences: readonly NavigationAudience[] = ['visitor', 'customer'];
const visitorAudiences: readonly NavigationAudience[] = ['visitor'];

const exploreLinks = [
  { id: 'home', label: 'Comercios', href: routes.home, mailto: false, audiences: allAudiences },
  {
    id: 'menu-items',
    label: 'Platos',
    href: `${routes.home}?mode=platos#explorar`,
    mailto: false,
    audiences: allAudiences,
  },
  {
    id: 'how-it-works',
    label: 'Cómo funciona',
    href: `${routes.home}#como-funciona`,
    mailto: false,
    audiences: visitorAudiences,
  },
  {
    id: 'assistant',
    label: 'Asistente de IA',
    href: routes.assistant,
    mailto: false,
    audiences: clientAudiences,
  },
] as const satisfies readonly FooterLinkDefinition[];

const merchantBaseLinks = [
  {
    id: 'merchant-onboarding',
    label: 'Sumá tu comercio',
    href: routes.merchantOnboarding,
    mailto: false,
    audiences: clientAudiences,
  },
  {
    id: 'login',
    label: 'Ingresar',
    href: routes.login,
    mailto: false,
    audiences: visitorAudiences,
  },
  {
    id: 'register',
    label: 'Crear cuenta',
    href: routes.register,
    mailto: false,
    audiences: visitorAudiences,
  },
] as const satisfies readonly FooterLinkDefinition[];

const aboutLinks = [
  {
    id: 'about',
    label: 'Sobre el proyecto',
    href: routes.about,
    mailto: false,
    audiences: allAudiences,
  },
  {
    id: 'faq',
    label: 'Preguntas frecuentes',
    href: `${routes.about}#preguntas-frecuentes`,
    mailto: false,
    audiences: allAudiences,
  },
  {
    id: 'privacy-contact',
    prefix: 'Contacto:',
    label: privacyContactEmail,
    href: `mailto:${privacyContactEmail}`,
    mailto: true,
    audiences: allAudiences,
  },
] as const satisfies readonly FooterLinkDefinition[];

const legalLinks = [
  {
    id: 'terms',
    label: 'Términos y privacidad',
    href: routes.terms,
    mailto: false,
    audiences: allAudiences,
  },
  {
    id: 'rights',
    label: 'Tus derechos (Ley 25.326)',
    href: `${routes.terms}#derechos`,
    mailto: false,
    audiences: allAudiences,
  },
  {
    id: 'data',
    label: 'Datos y privacidad',
    href: `${routes.terms}#datos`,
    mailto: false,
    audiences: allAudiences,
  },
] as const satisfies readonly FooterLinkDefinition[];

function toFooterLinks(
  pathname: string,
  definitions: readonly FooterLinkDefinition[],
  audiences: readonly NavigationAudience[],
): FooterLink[] {
  return definitions
    .filter((link) => audiences.every((audience) => link.audiences.includes(audience)))
    .map((link) => ({
      id: link.id,
      label: link.label,
      href: link.href,
      ...(link.prefix === undefined ? {} : { prefix: link.prefix }),
      mailto: link.mailto,
      current: !link.mailto && isCurrent(pathname, { href: link.href }),
    }));
}

/** Devuelve las columnas de enlaces del footer con el enlace actual marcado según `pathname`. */
export function footerSectionsFor(
  pathname: string,
  options?: { demoMode?: boolean; audiences?: readonly NavigationAudience[] },
): FooterSection[] {
  const demoEnabled = options?.demoMode ?? isDemoModeEnabled();
  const audiences = options?.audiences ?? visitorAudiences;
  const merchantsLinks: readonly FooterLinkDefinition[] = demoEnabled
    ? [...merchantBaseLinks, demoFooterLink]
    : merchantBaseLinks;

  return [
    {
      id: 'explore',
      title: 'Explorar',
      links: toFooterLinks(pathname, exploreLinks, audiences),
    },
    {
      id: 'merchants',
      title: 'Para comercios',
      links: toFooterLinks(pathname, merchantsLinks, audiences),
    },
    {
      id: 'about',
      title: 'Quiénes somos',
      links: toFooterLinks(pathname, aboutLinks, audiences),
    },
    {
      id: 'legal',
      title: 'Legal',
      links: toFooterLinks(pathname, legalLinks, audiences),
    },
  ].filter((section) => section.links.length > 0);
}

/** Devuelve la lista plana de enlaces del footer con el actual calculado según `pathname`. */
export function footerLinksFor(
  pathname: string,
  options?: { demoMode?: boolean; audiences?: readonly NavigationAudience[] },
): FooterLink[] {
  return footerSectionsFor(pathname, options).flatMap((section) => section.links);
}
