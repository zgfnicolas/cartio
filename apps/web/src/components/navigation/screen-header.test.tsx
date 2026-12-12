import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { CloseLink, FlowHeader } from './screen-header';

describe('CloseLink', () => {
  it('es un enlace "Cerrar" al inicio, con un área de 44 px y el ícono oculto al lector', async () => {
    const { container } = render(<CloseLink />);

    const link = screen.getByRole('link', { name: 'Cerrar' });
    expect(link.getAttribute('href')).toBe('/');
    expect(link.classList).toContain('size-11');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    await expectNoAxeViolations(container);
  });

  it('lleva adonde se le indique', () => {
    render(<CloseLink href="/comercios" />);

    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/comercios');
  });
});

describe('FlowHeader', () => {
  it('muestra "✕" y el nombre del flujo en una barra paper con borde, solo en el celular', async () => {
    const { container } = render(<FlowHeader title="Mi QR" />);

    const header = screen.getByRole('banner');
    expect(header.textContent).toBe('Mi QR');
    expect(header.classList).toContain('bg-paper');
    expect(header.classList).toContain('border-b-2');
    // Desde `md` manda la barra superior de la app y los tableros de escritorio no llevan "✕".
    expect(header.classList).toContain('md:hidden');
    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/');
    await expectNoAxeViolations(container);
  });

  it('el "✕" puede llevar a otra pantalla', () => {
    render(<FlowHeader title="Sumar sello" closeHref="/comercios" />);

    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/comercios');
  });
});
