import { checkoutVisitResponseSchema } from '@cartio/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { ScanResultView, type ScanFailureKind, type ScanResultState } from './scan-result-view';

const failure = (reason: ScanFailureKind, detail?: string): ScanResultState => ({
  kind: 'error',
  reason,
  ...(detail ? { detail } : {}),
});

type Action = { role: 'link' | 'button'; name: string; href?: string };

// Los textos son los de docs/screens.md › HU-07, sin el nombre del comercio (decisión 4 de #208).
const boards: readonly [
  string,
  ScanResultState,
  { eyebrow: string; title: string; text: string; primary: Action; secondary?: Action },
][] = [
  [
    'rn04 lejos del comercio (05-error-fuera-mobile)',
    failure('outside_geofence'),
    {
      eyebrow: 'Error · lejos del comercio',
      title: 'Parece que no estás en el comercio',
      text: 'Para sumar con el QR de la caja tenés que estar a 150 metros o menos del comercio.',
      primary: { role: 'link', name: 'Mostrar mi QR a la caja', href: '/mi-qr' },
      secondary: { role: 'button', name: 'Probar de nuevo' },
    },
  ],
  [
    'rn04 sin ubicación precisa (05-error-ubicacion-mobile)',
    failure('location_required'),
    {
      eyebrow: 'Error · ubicación',
      title: 'Activá la ubicación precisa',
      text: 'Necesitamos saber que estás en el comercio. Activá la ubicación precisa en tu celular, o mostrá tu QR y la caja confirma la visita.',
      primary: { role: 'link', name: 'Mostrar mi QR a la caja', href: '/mi-qr' },
      secondary: { role: 'button', name: 'Probar de nuevo' },
    },
  ],
  [
    'rn02 un sello por día (05-error-ya-sumaste-mobile)',
    failure('already_visited_today'),
    {
      eyebrow: 'Aviso · un sello por día',
      title: 'Ya sumaste el sello de hoy',
      text: 'En cada comercio se suma un sello por día. Volvé mañana y sumá el próximo.',
      primary: { role: 'link', name: 'Volver al inicio', href: '/' },
    },
  ],
  [
    'rn03 QR vencido (05-sello-errores-mobile)',
    failure('invalid_qr'),
    {
      eyebrow: 'Error · QR vencido',
      title: 'Ese QR ya no sirve',
      text: 'Cada QR dura un minuto y se usa una sola vez. Pedile a la caja que toque "Cobrar con sello" de nuevo y escaneá el QR nuevo.',
      primary: { role: 'button', name: 'Escanear otra vez' },
      secondary: { role: 'link', name: 'Mostrar mi QR', href: '/mi-qr' },
    },
  ],
  [
    'cámara denegada (sin tablero)',
    failure('camera_denied'),
    {
      eyebrow: 'Error · cámara',
      title: 'Necesitamos permiso para la cámara',
      text: 'Habilitá la cámara en tu navegador para leer el QR del mostrador, o mostrá tu QR a la caja.',
      primary: { role: 'link', name: 'Mostrar mi QR a la caja', href: '/mi-qr' },
      secondary: { role: 'button', name: 'Probar de nuevo' },
    },
  ],
  [
    'cámara no disponible (sin tablero)',
    failure('camera_unavailable'),
    {
      eyebrow: 'Error · cámara',
      title: 'No pudimos abrir la cámara',
      text: 'No encontramos una cámara disponible en este dispositivo. Podés mostrar tu QR a la caja.',
      primary: { role: 'link', name: 'Mostrar mi QR a la caja', href: '/mi-qr' },
      secondary: { role: 'button', name: 'Probar de nuevo' },
    },
  ],
  [
    'QR que no es de Cartio (sin tablero)',
    failure('not_cartio_qr'),
    {
      eyebrow: 'Error · QR inválido',
      title: 'Ese QR no es de un comercio de Cartio',
      text: 'Apuntá al QR que aparece en la pantalla del comercio cuando pagás.',
      primary: { role: 'button', name: 'Escanear otra vez' },
      secondary: { role: 'link', name: 'Mostrar mi QR', href: '/mi-qr' },
    },
  ],
  [
    'rn08 miembro del comercio (sin tablero)',
    failure('member_cannot_earn'),
    {
      eyebrow: 'Aviso · miembro del comercio',
      title: 'No podés sumar sellos en tu comercio',
      text: 'Quienes trabajan o son dueños de un comercio no pueden sumar sellos en ese mismo comercio.',
      primary: { role: 'link', name: 'Volver al inicio', href: '/' },
    },
  ],
  [
    'rn24 comercio no encontrado (sin tablero)',
    failure('merchant_not_found', 'No encontramos este comercio.'),
    {
      eyebrow: 'Error',
      title: 'No pudimos sumar el sello',
      text: 'No encontramos este comercio.',
      primary: { role: 'button', name: 'Probar de nuevo' },
      secondary: { role: 'link', name: 'Mostrar mi QR', href: '/mi-qr' },
    },
  ],
  [
    'error genérico (sin tablero)',
    failure('generic_error'),
    {
      eyebrow: 'Error',
      title: 'No pudimos sumar el sello',
      text: 'Algo salió mal al validar el QR. Probá de nuevo o mostrá tu QR a la caja.',
      primary: { role: 'button', name: 'Probar de nuevo' },
      secondary: { role: 'link', name: 'Mostrar mi QR', href: '/mi-qr' },
    },
  ],
];

const successResult: ScanResultState = {
  kind: 'success',
  visit: checkoutVisitResponseSchema.parse({
    visitId: '00000000-0000-4000-8000-000000000010',
    stampId: '00000000-0000-4000-8000-000000000020',
    businessDate: '2026-12-11',
    // RN-40: 01:30 UTC del 12 de marzo es todavía 11 de marzo en Argentina (UTC-3).
    stampExpiresAt: '2027-03-12T01:30:00.000Z',
  }),
};

describe('ScanResultView', () => {
  it.each(boards)(
    '%s: muestra su antetítulo, título, texto y acciones, con el foco en el título',
    async (_name, result, expected) => {
      const { container } = render(
        <main>
          <ScanResultView result={result} onRetry={vi.fn()} />
        </main>,
      );

      screen.getByText(expected.eyebrow);
      const heading = screen.getByRole('heading', { level: 1, name: expected.title });
      expect(document.activeElement).toBe(heading);
      screen.getByText(expected.text);
      for (const action of [expected.primary, expected.secondary]) {
        if (!action) continue;
        const element = screen.getByRole(action.role, { name: action.name });
        if (action.href) expect(element.getAttribute('href')).toBe(action.href);
      }
      // Sin acción de más: solo el principal y, si el tablero la tiene, la alternativa.
      expect(container.querySelectorAll('a, button')).toHaveLength(expected.secondary ? 2 : 1);
      await expectNoAxeViolations(container);
    },
  );

  it('los errores se anuncian como alert y los avisos no', () => {
    const { rerender } = render(
      <ScanResultView result={failure('outside_geofence')} onRetry={vi.fn()} />,
    );
    expect(screen.getByRole('alert').textContent).toContain('Parece que no estás en el comercio');

    rerender(<ScanResultView result={failure('already_visited_today')} onRetry={vi.fn()} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Ya sumaste el sello de hoy');
  });

  it.each([
    ['outside_geofence', 'Probar de nuevo'],
    ['location_required', 'Probar de nuevo'],
    ['camera_denied', 'Probar de nuevo'],
    ['camera_unavailable', 'Probar de nuevo'],
    ['invalid_qr', 'Escanear otra vez'],
    ['not_cartio_qr', 'Escanear otra vez'],
    ['merchant_not_found', 'Probar de nuevo'],
    ['generic_error', 'Probar de nuevo'],
  ] as const)('con %s, "%s" reintenta', async (reason, name) => {
    const onRetry = vi.fn();
    const user = userEvent.setup({ delay: null });
    render(<ScanResultView result={failure(reason)} onRetry={onRetry} />);

    await user.click(screen.getByRole('button', { name }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('rn40 confirma la visita y permite reseñarla o seguir al inicio', async () => {
    const { container } = render(
      <main>
        <ScanResultView result={successResult} onRetry={vi.fn()} />
      </main>,
    );

    screen.getByText('Visita confirmada');
    const heading = screen.getByRole('heading', { level: 1, name: 'Sumaste un sello' });
    expect(document.activeElement).toBe(heading);
    expect(container.textContent).toContain('Vence el');
    expect(container.textContent).toContain('Vence el 11 mar 2027.');
    expect(screen.getByRole('link', { name: 'Escribir una reseña' }).getAttribute('href')).toBe(
      '/resenas/nueva?visitId=00000000-0000-4000-8000-000000000010',
    );
    expect(screen.getByRole('link', { name: 'Seguir' }).getAttribute('href')).toBe('/');
    expect(container.querySelectorAll('a, button')).toHaveLength(2);
    await expectNoAxeViolations(container);
  });
});
