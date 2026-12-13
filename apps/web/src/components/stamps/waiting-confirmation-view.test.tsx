import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { WaitingConfirmationView } from './waiting-confirmation-view';

const noop = () => undefined;

describe('WaitingConfirmationView', () => {
  it('05c muestra el círculo de 120 px, el título y el texto del tablero', async () => {
    const { container } = render(
      <WaitingConfirmationView
        timedOut={false}
        failed={false}
        refreshing={false}
        onRefresh={noop}
        onShowQr={noop}
      />,
    );

    screen.getByRole('heading', { level: 1, name: 'Estamos confirmando tu visita' });
    screen.getByText('Tarda unos segundos. No cierres la app.');
    const circle = container.querySelector('[aria-hidden="true"]');
    expect(circle?.classList).toContain('size-30');
    expect(circle?.classList).toContain('border-3');
    // El indicador gira solo si el usuario no pidió reducir el movimiento.
    expect(circle?.querySelector('svg')?.getAttribute('class')).toContain(
      'motion-safe:animate-spin',
    );
    // Banner paper, sin anunciarse: ya estaba al cargar la pantalla.
    const banner = container.querySelector('[data-slot="banner"]');
    expect(banner?.textContent).toBe(
      'Si mostraste tu QR, la caja tiene que tocar "Confirmar". Si ya lo hizo y no ves el sello, actualizá.',
    );
    expect(banner?.classList).toContain('bg-paper');
    expect(banner?.hasAttribute('role')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Volver a mostrar mi QR' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('"Actualizar" consulta en el momento y queda bloqueado mientras consulta', async () => {
    const onRefresh = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <WaitingConfirmationView
        timedOut={false}
        failed={false}
        refreshing={false}
        onRefresh={onRefresh}
        onShowQr={noop}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <WaitingConfirmationView
        timedOut={false}
        failed={false}
        refreshing
        onRefresh={onRefresh}
        onShowQr={noop}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Actualizar' }).getAttribute('aria-busy')).toBe(
      'true',
    );
  });

  it('avisa en un alert cuando la consulta falla, y deja actualizar', async () => {
    const { container } = render(
      <WaitingConfirmationView
        timedOut={false}
        failed
        refreshing={false}
        onRefresh={noop}
        onShowQr={noop}
      />,
    );

    expect(screen.getByRole('alert').textContent).toBe(
      'No pudimos consultar si la caja ya confirmó tu visita. Revisá tu conexión y actualizá.',
    );
    screen.getByRole('button', { name: 'Actualizar' });
    await expectNoAxeViolations(container);
  });

  it('rn02 rn03 a los 60 s sin visita avisa sin afirmar qué pasó y ofrece volver a mostrar el QR', async () => {
    const onShowQr = vi.fn();
    const user = userEvent.setup();
    const { container } = render(
      <WaitingConfirmationView
        timedOut
        failed={false}
        refreshing={false}
        onRefresh={noop}
        onShowQr={onShowQr}
      />,
    );

    screen.getByRole('heading', { level: 1, name: 'Todavía no vemos tu visita' });
    expect(container.querySelector('.motion-safe\\:animate-spin')).toBeNull();
    // No dice que la caja la rechazó: el cliente no puede saberlo.
    expect(container.textContent).not.toMatch(/rechaz/i);
    await user.click(screen.getByRole('button', { name: 'Volver a mostrar mi QR' }));
    expect(onShowQr).toHaveBeenCalledTimes(1);
    screen.getByRole('button', { name: 'Actualizar' });
    await expectNoAxeViolations(container);
  });
});
