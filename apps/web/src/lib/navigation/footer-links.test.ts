import { describe, expect, it } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { footerLegalLinksFor, footerLinksFor, footerSectionsFor } from './footer-links';

describe('footerSectionsFor, footerLegalLinksFor y footerLinksFor', () => {
  it('organiza las 3 columnas superiores y los 3 enlaces legales inferiores cuando demoMode está desactivado', () => {
    const sections = footerSectionsFor('/', { demoMode: false });
    const legal = footerLegalLinksFor('/');

    expect(sections).toEqual([
      {
        id: 'about',
        title: 'Sobre nosotros',
        links: [
          {
            id: 'about',
            label: 'Quiénes somos',
            href: routes.about,
            mailto: false,
            current: false,
          },
          {
            id: 'faq',
            label: 'Preguntas frecuentes',
            href: `${routes.about}#preguntas-frecuentes`,
            mailto: false,
            current: false,
          },
          {
            id: 'how-it-works',
            label: 'Cómo funciona',
            href: '/#como-funciona',
            mailto: false,
            current: false,
          },
          {
            id: 'merchant-onboarding',
            label: 'Sumá tu comercio',
            href: routes.merchantOnboarding,
            mailto: false,
            current: false,
          },
        ],
      },
      {
        id: 'discover',
        title: 'Descubrí',
        links: [
          {
            id: 'merchants',
            label: 'Comercios',
            href: routes.merchants,
            mailto: false,
            current: false,
          },
          {
            id: 'menu-items',
            label: 'Platos',
            href: routes.menuItems,
            mailto: false,
            current: false,
          },
          {
            id: 'assistant',
            label: 'Asistente de IA',
            href: routes.assistant,
            mailto: false,
            current: false,
          },
          { id: 'login', label: 'Ingresar', href: routes.login, mailto: false, current: false },
          {
            id: 'register',
            label: 'Crear cuenta',
            href: routes.register,
            mailto: false,
            current: false,
          },
        ],
      },
      {
        id: 'contact',
        title: 'Contacto',
        links: [
          {
            id: 'privacy-contact',
            label: privacyContactEmail,
            href: `mailto:${privacyContactEmail}`,
            mailto: true,
            current: false,
          },
        ],
      },
    ]);

    expect(legal).toEqual([
      {
        id: 'terms',
        label: 'Términos y privacidad',
        href: routes.terms,
        mailto: false,
        current: false,
      },
      {
        id: 'rights',
        label: 'Tus derechos (Ley 25.326)',
        href: `${routes.terms}#derechos`,
        mailto: false,
        current: false,
      },
      {
        id: 'data',
        label: 'Datos y privacidad',
        href: `${routes.terms}#datos`,
        mailto: false,
        current: false,
      },
    ]);
  });

  it('marca como actual solo el enlace correspondiente a pathname', () => {
    const legalOnTerms = footerLegalLinksFor(routes.terms, { audiences: ['admin'] });
    expect(legalOnTerms.find((link) => link.id === 'terms')?.current).toBe(true);
    expect(legalOnTerms.find((link) => link.id === 'rights')?.current).toBe(false);
    expect(legalOnTerms.find((link) => link.id === 'data')?.current).toBe(false);

    const onTerms = footerLinksFor(routes.terms, { demoMode: false });
    expect(onTerms.find((link) => link.id === 'terms')?.current).toBe(true);
    expect(onTerms.find((link) => link.id === 'merchants')?.current).toBe(false);
    expect(onTerms.find((link) => link.id === 'privacy-contact')?.current).toBe(false);

    const onAbout = footerLinksFor(routes.about, { demoMode: false });
    expect(onAbout.find((link) => link.id === 'about')?.current).toBe(true);
    expect(onAbout.find((link) => link.id === 'faq')?.current).toBe(false);

    for (const pathname of ['/perfil', '/comercio', '/terminos']) {
      const links = footerLinksFor(pathname, { demoMode: false });
      expect(links.every((link) => !link.current)).toBe(true);
    }
  });

  it('en la ficha de un comercio marca "Comercios", como la barra superior', () => {
    const links = footerLinksFor('/comercios/cafe-anden', { demoMode: false });

    expect(links.filter((link) => link.current).map((link) => link.id)).toEqual(['merchants']);
  });

  it('incluye "Probar demo" en Descubrí solo cuando demoMode está habilitado (#290, #296)', () => {
    expect(footerLinksFor('/', { demoMode: false }).some((link) => link.id === 'demo')).toBe(false);

    const sections = footerSectionsFor('/demo', { demoMode: true });
    expect(sections[1]?.links.find((link) => link.id === 'demo')).toEqual({
      id: 'demo',
      label: 'Probar demo',
      href: routes.demo,
      mailto: false,
      current: true,
    });
    expect(footerLinksFor('/demo', { demoMode: true })).toHaveLength(14);
  });

  it('rn27 limita los enlaces según las audiencias posibles', () => {
    expect(
      footerSectionsFor('/', { demoMode: true, audiences: ['admin'] }).map((section) => section.id),
    ).toEqual(['about', 'discover', 'contact']);
    expect(
      footerLinksFor('/', { demoMode: true, audiences: ['admin'] }).map((link) => link.id),
    ).toEqual([
      'about',
      'faq',
      'merchants',
      'menu-items',
      'privacy-contact',
      'terms',
      'rights',
      'data',
    ]);
    expect(
      footerLinksFor('/', {
        demoMode: true,
        audiences: ['visitor', 'customer', 'admin'],
      }).map((link) => link.id),
    ).toEqual([
      'about',
      'faq',
      'merchants',
      'menu-items',
      'privacy-contact',
      'terms',
      'rights',
      'data',
    ]);
    expect(
      footerLinksFor('/', { demoMode: true, audiences: ['customer'] }).map((link) => link.id),
    ).toEqual([
      'about',
      'faq',
      'merchant-onboarding',
      'merchants',
      'menu-items',
      'assistant',
      'privacy-contact',
      'terms',
      'rights',
      'data',
    ]);
  });
});
