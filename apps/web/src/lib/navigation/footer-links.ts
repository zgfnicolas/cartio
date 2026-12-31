import { privacyContactEmail } from '@/lib/contact';
import { isDemoModeEnabled } from '@/lib/demo-mode';
import { routes } from '@/lib/routes';

import { isCurrent, type NavigationAudience } from './destinations';

/** Enlace del pie común de la app (plan #187, #296, #408). */
type FooterLinkDefinition = {
  id: string;
  label: string;
  href: string;
  /** Si abre el cliente de correo (`<a>` nativo y nunca queda marcado como página actual). */
  mailto: boolean;
  audiences: readonly NavigationAudience[];
};

export type FooterLink = Omit<FooterLinkDefinition, 'audiences'> & {
  current: boolean;
};

export type FooterSectionId = 'about' | 'discover' | 'contact';

export type FooterSection = {
  id: FooterSectionId;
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

const aboutLinks = [
  {
    id: 'about',
    label: 'Quiénes somos',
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
    id: 'how-it-works',
    label: 'Cómo funciona',
    href: `${routes.home}#como-funciona`,
    mailto: false,
    audiences: visitorAudiences,
  },
  {
    id: 'merchant-onboarding',
    label: 'Sumá tu comercio',
    href: routes.merchantOnboarding,
    mailto: false,
    audiences: clientAudiences,
  },
] as const satisfies readonly FooterLinkDefinition[];

const discoverBaseLinks = [
  {
    id: 'merchants',
    label: 'Comercios',
    href: routes.merchants,
    mailto: false,
    audiences: allAudiences,
  },
  {
    id: 'menu-items',
    label: 'Platos',
    href: routes.menuItems,
    mailto: false,
    audiences: allAudiences,
  },
  {
    id: 'assistant',
    label: 'Asistente de IA',
    href: routes.assistant,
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

const contactLinks = [
  {
    id: 'privacy-contact',
    label: privacyContactEmail,
    href: `mailto:${privacyContactEmail}`,
    mailto: true,
    audiences: allAudiences,
  },
] as const satisfies readonly FooterLinkDefinition[];

const legalDefinitions = [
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

// RN-27: filtra cada enlace conservadoramente para no exponer destinos de otro rol.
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
      mailto: link.mailto,
      current: !link.mailto && isCurrent(pathname, { href: link.href }),
    }));
}

/** Devuelve las 3 columnas superiores del footer filtradas por audiencia (`RN-27`) según `pathname`. */
export function footerSectionsFor(
  pathname: string,
  options?: { demoMode?: boolean; audiences?: readonly NavigationAudience[] },
): FooterSection[] {
  const demoEnabled = options?.demoMode ?? isDemoModeEnabled();
  const audiences = options?.audiences ?? visitorAudiences;
  const discoverLinks: readonly FooterLinkDefinition[] = demoEnabled
    ? [...discoverBaseLinks, demoFooterLink]
    : discoverBaseLinks;

  const sections: FooterSection[] = [
    {
      id: 'about',
      title: 'Sobre nosotros',
      links: toFooterLinks(pathname, aboutLinks, audiences),
    },
    {
      id: 'discover',
      title: 'Descubrí',
      links: toFooterLinks(pathname, discoverLinks, audiences),
    },
    {
      id: 'contact',
      title: 'Contacto',
      links: toFooterLinks(pathname, contactLinks, audiences),
    },
  ];
  return sections.filter((section) => section.links.length > 0);
}

/** Devuelve los enlaces legales de la barra inferior del footer filtrados por audiencia (`RN-27`). */
export function footerLegalLinksFor(
  pathname: string,
  options?: { audiences?: readonly NavigationAudience[] },
): FooterLink[] {
  const audiences = options?.audiences ?? visitorAudiences;
  return toFooterLinks(pathname, legalDefinitions, audiences);
}

/** Devuelve la lista plana de enlaces del footer (columnas + barra legal inferior). */
export function footerLinksFor(
  pathname: string,
  options?: { demoMode?: boolean; audiences?: readonly NavigationAudience[] },
): FooterLink[] {
  return [
    ...footerSectionsFor(pathname, options).flatMap((section) => section.links),
    ...footerLegalLinksFor(pathname, options),
  ];
}
