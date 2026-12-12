import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { CameraViewport } from './camera-viewport';

function viewport(container: HTMLElement) {
  return container.querySelector('[data-slot="camera-viewport"]')!;
}

describe('CameraViewport', () => {
  it('es el visor del tablero: 300 px de alto, radio grande y borde de 3 px sobre ink', () => {
    const { container } = render(<CameraViewport />);

    expect([...viewport(container).classList]).toEqual(
      expect.arrayContaining(['h-75', 'rounded-lg', 'border-3', 'border-ink', 'bg-ink']),
    );
  });

  it('lleva el marco de 180 px con borde cream y anillo ink', () => {
    const { container } = render(<CameraViewport />);
    const frame = viewport(container).querySelector('[aria-hidden="true"]');

    expect([...frame!.classList]).toEqual(
      expect.arrayContaining(['size-45', 'border-4', 'border-cream', 'ring-2', 'ring-ink']),
    );
  });

  it('apagado no lleva el marco y muestra lo que se le pone adentro', () => {
    const { container } = render(
      <CameraViewport frame={false}>
        <button type="button">Activar cámara y ubicación</button>
      </CameraViewport>,
    );

    expect(viewport(container).querySelector('[aria-hidden="true"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Activar cámara y ubicación' })).toBeTruthy();
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = render(<CameraViewport />);

    await expectNoAxeViolations(container);
  });
});
