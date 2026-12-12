import { render, screen } from '@testing-library/react';
import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Button } from '@/components/ui/button';

import { ResultScreen, resultLinkClassName } from './result-screen';

describe('ResultScreen', () => {
  it('muestra el antetítulo, el título, el texto y las dos acciones', () => {
    render(
      <ResultScreen
        tone="error"
        icon={MapPin}
        eyebrow="Error · lejos del comercio"
        title="Parece que no estás en el comercio"
        primaryAction={<Button>Mostrar mi QR a la caja</Button>}
        secondaryAction={
          <Link href="/" className={resultLinkClassName}>
            Probar de nuevo
          </Link>
        }
      >
        Tenés que estar a 150 metros o menos.
      </ResultScreen>,
    );

    expect(screen.getByText('Error · lejos del comercio')).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Parece que no estás en el comercio' }),
    ).toBeTruthy();
    expect(screen.getByText('Tenés que estar a 150 metros o menos.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mostrar mi QR a la caja' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Probar de nuevo' })).toBeTruthy();
  });

  it('el error se anuncia como alert y el resto de los tonos como status', () => {
    const { rerender } = render(<ResultScreen tone="error" title="Falló" />);
    expect(screen.getByRole('alert').textContent).toContain('Falló');

    for (const tone of ['notice', 'notice-soft', 'pending'] as const) {
      rerender(<ResultScreen tone={tone} title="Aviso" />);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('status').textContent).toContain('Aviso');
    }
  });

  it('con announce={false} no tiene rol', () => {
    render(<ResultScreen tone="error" title="Falló" announce={false} />);

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('al montarse lleva el foco al título', () => {
    render(<ResultScreen tone="notice" title="Ya sumaste el sello de hoy" />);

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('el círculo es de 96 px y decorativo, con el color del tono', () => {
    const { container } = render(<ResultScreen tone="error" title="Falló" />);
    const circle = container.querySelector('[aria-hidden="true"]');

    expect([...circle!.classList]).toEqual(
      expect.arrayContaining(['size-24', 'border-[3px]', 'border-error', 'shadow-md']),
    );
  });

  it('el aviso "falta un paso" va sobre blue-soft', () => {
    const { container } = render(<ResultScreen tone="notice-soft" title="Verificá tu email" />);

    expect([...container.querySelector('[aria-hidden="true"]')!.classList]).toContain(
      'bg-blue-soft',
    );
  });

  it('el estado pendiente gira solo si la persona no pidió menos movimiento', () => {
    const { container } = render(<ResultScreen tone="pending" title="Confirmando tu visita" />);

    expect(container.querySelector('svg')!.classList).toContain('motion-safe:animate-spin');
  });

  it('las acciones van pegadas al pie y sin ellas no hay contenedor', () => {
    const { container, rerender } = render(
      <ResultScreen tone="error" title="Falló" primaryAction={<Button>Reintentar</Button>} />,
    );
    expect(screen.getByRole('button', { name: 'Reintentar' }).parentElement!.classList).toContain(
      'mt-auto',
    );

    rerender(<ResultScreen tone="error" title="Falló" />);
    expect(container.querySelector('.mt-auto')).toBeNull();
  });

  it('no tiene violaciones de accesibilidad en ningún tono', async () => {
    const { container } = render(
      <main>
        {(['error', 'notice', 'notice-soft', 'pending'] as const).map((tone) => (
          <ResultScreen
            key={tone}
            tone={tone}
            eyebrow="Aviso · un paso"
            title={`Título ${tone}`}
            primaryAction={<Button>Acción</Button>}
          >
            Texto del resultado.
          </ResultScreen>
        ))}
      </main>,
    );

    await expectNoAxeViolations(container);
  });
});
