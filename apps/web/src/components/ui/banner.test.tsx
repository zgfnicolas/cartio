import { render, screen } from '@testing-library/react';
import { Mail } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Banner, type BannerTone } from './banner';

describe('Banner', () => {
  it.each([
    ['info', ['bg-orange-soft', 'border-ink']],
    ['neutral', ['bg-sunken', 'border-ink']],
    ['plain', ['bg-paper', 'border-ink']],
    ['success', ['bg-paper', 'border-success', 'shadow-md', 'shadow-success']],
    ['warning', ['bg-blue-soft', 'border-ink']],
    ['error', ['bg-paper', 'border-error', 'shadow-md', 'shadow-error']],
  ] as const satisfies readonly (readonly [BannerTone, readonly string[]])[])(
    'el tono %s pone sus colores',
    (tone, expected) => {
      render(<Banner tone={tone}>Texto</Banner>);
      expect([...screen.getByText('Texto').closest('[data-slot="banner"]')!.classList]).toEqual(
        expect.arrayContaining([...expected]),
      );
    },
  );

  it('la primera frase va en negrita y sigue el texto', () => {
    render(
      <Banner tone="error" title="La baja es irreversible.">
        No vas a poder recuperar tu cuenta.
      </Banner>,
    );
    const alert = screen.getByRole('alert');
    expect(alert.querySelector('strong')?.textContent).toBe('La baja es irreversible.');
    expect(alert.textContent).toContain(
      'La baja es irreversible. No vas a poder recuperar tu cuenta.',
    );
  });

  it('el error se anuncia como alert y el resto como status', () => {
    render(
      <>
        <Banner tone="error">Error</Banner>
        <Banner tone="success">Listo</Banner>
      </>,
    );
    expect(screen.getByRole('alert').textContent).toBe('Error');
    expect(screen.getByRole('status').textContent).toBe('Listo');
  });

  it('con announce={false} no tiene rol', () => {
    render(
      <Banner tone="warning" announce={false}>
        Verificá tu email para sumar sellos.
      </Banner>,
    );
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Verificá tu email para sumar sellos.')).toBeTruthy();
  });

  it('siempre lleva un ícono decorativo, también uno a elección', () => {
    const { container } = render(
      <>
        <Banner tone="info">Uno</Banner>
        <Banner tone="warning" icon={Mail}>
          Dos
        </Banner>
      </>,
    );
    const icons = container.querySelectorAll('svg');
    expect(icons).toHaveLength(2);
    icons.forEach((icon) => expect(icon.getAttribute('aria-hidden')).toBe('true'));
    expect(icons[1]?.classList).toContain('lucide-mail');
  });

  it('el ícono puede llevar otro color que el del tono', () => {
    const { container } = render(
      <Banner tone="plain" icon={Mail} iconClassName="text-success">
        ubicación
      </Banner>,
    );
    const icon = container.querySelector('svg');
    expect(icon?.classList).toContain('text-success');
    expect(icon?.classList).not.toContain('text-ink');
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = render(
      <div>
        {(['info', 'neutral', 'plain', 'success', 'warning', 'error'] as const).map((tone) => (
          <Banner key={tone} tone={tone} title="Título.">
            Texto del banner.
          </Banner>
        ))}
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});
