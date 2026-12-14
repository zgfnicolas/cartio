import { describe, expect, it } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { footerLinksFor } from './footer-links';

describe('footerLinksFor', () => {
  it('incluye términos y privacidad y el email de contacto con sus href exactos', () => {
    const links = footerLinksFor('/');

    expect(links).toEqual([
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
});
