import { describe, expect, it } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { footerLinksFor } from './footer-links';

describe('footerLinksFor', () => {
  it('incluye sumar comercio, términos y privacidad y el email de contacto con sus href exactos', () => {
    const links = footerLinksFor('/', { demoMode: false });

    expect(links).toEqual([
      {
        id: 'merchant-onboarding',
        label: 'Sumá tu comercio',
        href: routes.merchantOnboarding,
        mailto: false,
        current: false,
      },
      {
        id: 'terms',
        label: 'Términos y privacidad',
        href: routes.terms,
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
    ]);
  });

  it('marca como actual solo el enlace a términos en /terminos-y-privacidad', () => {
    const onTerms = footerLinksFor(routes.terms);
    expect(onTerms.find((link) => link.id === 'terms')?.current).toBe(true);
    expect(onTerms.find((link) => link.id === 'privacy-contact')?.current).toBe(false);

    for (const pathname of ['/', '/perfil', '/comercios/cafe-anden', '/terminos']) {
      const links = footerLinksFor(pathname);
      expect(links.every((link) => !link.current)).toBe(true);
    }
  });

  it('incluye "Probar demo" al principio solo cuando demoMode está habilitado (#290)', () => {
    expect(footerLinksFor('/', { demoMode: false }).some((link) => link.id === 'demo')).toBe(false);

    const enabled = footerLinksFor('/demo', { demoMode: true });
    expect(enabled[0]).toEqual({
      id: 'demo',
      label: 'Probar demo',
      href: routes.demo,
      mailto: false,
      current: true,
    });
    expect(enabled).toHaveLength(4);
  });
});
