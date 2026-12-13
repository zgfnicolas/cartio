import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { AddStampMethodNav, type AddStampMethod } from './add-stamp-method-nav';

function Screen({ current }: { current: AddStampMethod }) {
  return (
    <main>
      <AddStampMethodNav current={current} />
      <h1>{current}</h1>
    </main>
  );
}

describe('AddStampMethodNav', () => {
  it('marca el método actual, enlaza los dos y pasa axe', async () => {
    const { container } = render(<Screen current="scan" />);

    const scan = screen.getByRole('link', { name: 'Escanear' });
    const myQr = screen.getByRole('link', { name: 'Mi QR' });
    expect(scan.getAttribute('href')).toBe('/escanear');
    expect(scan.getAttribute('aria-current')).toBe('page');
    expect(myQr.getAttribute('href')).toBe('/mi-qr');
    expect(myQr.getAttribute('aria-current')).toBeNull();
    expect(document.activeElement).toBe(document.body);
    await expectNoAxeViolations(container);
  });

  it('lleva el foco al título de la pantalla nueva solo si se llegó por el selector', async () => {
    const user = userEvent.setup();
    const first = render(<Screen current="scan" />);
    await user.click(screen.getByRole('link', { name: 'Mi QR' }));
    first.unmount();

    const second = render(<Screen current="myQr" />);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    second.unmount();

    render(<Screen current="myQr" />);
    expect(document.activeElement).toBe(document.body);
  });

  it('no marca el foco al abrir en otra pestaña ni al tocar el método actual', async () => {
    const user = userEvent.setup();
    const first = render(<Screen current="scan" />);
    await user.keyboard('{Control>}');
    await user.click(screen.getByRole('link', { name: 'Mi QR' }));
    await user.keyboard('{/Control}');
    await user.click(screen.getByRole('link', { name: 'Escanear' }));
    first.unmount();

    render(<Screen current="myQr" />);
    expect(document.activeElement).toBe(document.body);
  });
});
