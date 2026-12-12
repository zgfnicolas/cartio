import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MerchantLogo, merchantInitials, merchantLogoTint } from './merchant-logo';

describe('merchantInitials', () => {
  it.each([
    ['Café Sur', 'CS'],
    ['Panadería del Sol', 'PD'],
    ['heladería', 'H'],
    ['  Bar   Nuevo  ', 'BN'],
  ])('%s da %s', (name, expected) => {
    expect(merchantInitials(name)).toBe(expected);
  });
});

describe('merchantLogoTint', () => {
  it('siempre da el mismo tinte para el mismo comercio', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(merchantLogoTint(id)).toBe(merchantLogoTint(id));
  });

  it('usa los dos tintes y nunca lime, que es de la recompensa', () => {
    const tints = new Set(
      Array.from({ length: 20 }, (_, index) =>
        merchantLogoTint(`00000000-0000-4000-8000-0000000000${String(index).padStart(2, '0')}`),
      ),
    );
    expect([...tints].sort()).toEqual(['bg-blue-soft', 'bg-orange-soft']);
  });
});

describe('MerchantLogo', () => {
  const merchant = { id: '00000000-0000-4000-8000-000000000001', name: 'Café Sur' };

  it('sin logo muestra las iniciales sobre el tinte, como decoración', () => {
    const { container } = render(<MerchantLogo merchant={{ ...merchant, logoUrl: null }} />);
    const circle = container.firstElementChild as HTMLElement;
    expect(circle.getAttribute('aria-hidden')).toBe('true');
    expect(circle.textContent).toBe('CS');
    expect(circle.classList).toContain(merchantLogoTint(merchant.id));
  });

  it('con logo muestra la foto sobre paper', () => {
    const { container } = render(
      <MerchantLogo merchant={{ ...merchant, logoUrl: 'https://example.com/logo.png' }} />,
    );
    const circle = container.firstElementChild as HTMLElement;
    expect(circle.querySelector('img')?.getAttribute('src')).toBe('https://example.com/logo.png');
    expect(circle.classList).toContain('bg-paper');
  });
});
