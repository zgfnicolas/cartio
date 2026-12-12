import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { FlowHeader } from './flow-header';

describe('FlowHeader', () => {
  it('muestra el "✕" que cierra y el nombre del flujo', () => {
    render(<FlowHeader title="Sumar sello" closeHref="/" />);

    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/');
    expect(screen.getByText('Sumar sello')).toBeTruthy();
  });

  it('el título no es un encabezado: el h1 es el de la pantalla', () => {
    render(<FlowHeader title="Sumar sello" closeHref="/" />);

    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('es una barra a todo el ancho con borde inferior que solo se ve en el celular', () => {
    render(<FlowHeader title="Mi QR" closeHref="/" />);

    expect([...screen.getByRole('banner').classList]).toEqual(
      expect.arrayContaining(['border-b-2', 'border-ink', 'bg-paper', 'md:hidden']),
    );
  });

  it('el área del "✕" es de 44 px', () => {
    render(<FlowHeader title="Sumar sello" closeHref="/" />);

    expect([...screen.getByRole('link', { name: 'Cerrar' }).classList]).toEqual(
      expect.arrayContaining(['size-11']),
    );
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = render(
      <div>
        <FlowHeader title="Sumar sello" closeHref="/" />
        <main>
          <h1>Escaneá el QR de la caja</h1>
        </main>
      </div>,
    );

    await expectNoAxeViolations(container);
  });
});
