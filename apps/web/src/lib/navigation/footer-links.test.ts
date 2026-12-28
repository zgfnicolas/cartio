import { describe, expect, it } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { footerLinksFor, footerSectionsFor } from './footer-links';

describe('footerSectionsFor y footerLinksFor', () => {
  it('organiza las 4 columnas con sus enlaces y href exactos cuando demoMode está desactivado', () => {
    const sections = footerSectionsFor('/', { demoMode: false });

    expect(sections).toEqual([
      {
        id: 'explore',
        title: 'Explorar',
        links: [
          { id: 'home', label: 'Comercios', href: routes.home, mailto: false, current: true },
          {
            id: 'menu-items',
            label: 'Platos',
            href: '/?mode=platos#explorar',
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
            id: 'assistant',
            label: 'Asistente de IA',
            href: routes.assistant,
            mailto: false,
            current: false,
          },
        ],
      },
      {
        id: 'merchants',
        title: 'Para comercios',
        links: [
          {
            id: 'merchant-onboarding',
            label: 'Sumá tu comercio',
            href: routes.merchantOnboarding,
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
        id: 'about',
        title: 'Quiénes somos',
        links: [
          {
            id: 'about',
            label: 'Sobre el proyecto',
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
            id: 'privacy-contact',
            prefix: 'Contacto:',
            label: privacyContactEmail,
            href: `mailto:${privacyContactEmail}`,
            mailto: true,
            current: false,
          },
        ],
      },
      {
        id: 'legal',
        title: 'Legal',
        links: [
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
        ],
      },
    ]);
  });

  it('marca como actual solo el enlace correspondiente a pathname', () => {
    const onTerms = footerLinksFor(routes.terms, { demoMode: false });
    expect(onTerms.find((link) => link.id === 'terms')?.current).toBe(true);
    expect(onTerms.find((link) => link.id === 'home')?.current).toBe(false);
    expect(onTerms.find((link) => link.id === 'privacy-contact')?.current).toBe(false);

    const onAbout = footerLinksFor(routes.about, { demoMode: false });
    expect(onAbout.find((link) => link.id === 'about')?.current).toBe(true);
    expect(onAbout.find((link) => link.id === 'faq')?.current).toBe(false);

    for (const pathname of ['/perfil', '/comercios/cafe-anden', '/terminos']) {
      const links = footerLinksFor(pathname, { demoMode: false });
      expect(links.every((link) => !link.current)).toBe(true);
    }
  });

  it('incluye "Probar demo" en Para comercios solo cuando demoMode está habilitado (#290, #296)', () => {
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
    ).toEqual(['explore', 'about', 'legal']);
    expect(
      footerLinksFor('/', { demoMode: true, audiences: ['admin'] }).map((link) => link.id),
    ).toEqual(['home', 'menu-items', 'about', 'faq', 'privacy-contact', 'terms', 'rights', 'data']);
    expect(
      footerLinksFor('/', {
        demoMode: true,
        audiences: ['visitor', 'customer', 'admin'],
      }).map((link) => link.id),
    ).toEqual(['home', 'menu-items', 'about', 'faq', 'privacy-contact', 'terms', 'rights', 'data']);
    expect(
      footerLinksFor('/', { demoMode: true, audiences: ['customer'] }).map((link) => link.id),
    ).toEqual([
      'home',
      'menu-items',
      'assistant',
      'merchant-onboarding',
      'about',
      'faq',
      'privacy-contact',
      'terms',
      'rights',
      'data',
    ]);
  });
});
