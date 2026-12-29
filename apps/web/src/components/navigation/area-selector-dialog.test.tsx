import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UserLocationProvider, useSharedUserLocation } from '@/lib/merchants/user-location-context';

import { expectNoAxeViolations } from '../../../test/axe';
import { AreaSelectorDialog } from './area-selector-dialog';

vi.mock('./area-picker-canvas', () => ({
  AreaPickerCanvas: ({
    center,
    radiusMeters,
    recenterSeq,
    onSelectLocation,
  }: {
    center: { latitude: number; longitude: number };
    radiusMeters: number;
    recenterSeq: number;
    onSelectLocation: (location: { latitude: number; longitude: number }) => void;
  }) => (
    <div
      data-testid="mock-area-canvas"
      data-center={`${center.latitude},${center.longitude}`}
      data-radius={radiusMeters}
      data-recenter-seq={recenterSeq}
    >
      <button
        type="button"
        onClick={() => onSelectLocation({ latitude: -27.6004, longitude: -58.9004 })}
      >
        Elegir punto en mapa
      </button>
    </div>
  ),
}));

const originalGeolocationDescriptor = Object.getOwnPropertyDescriptor(
  Navigator.prototype,
  'geolocation',
);

afterEach(() => {
  vi.restoreAllMocks();
  if (originalGeolocationDescriptor) {
    Object.defineProperty(navigator, 'geolocation', originalGeolocationDescriptor);
  }
});

function LocationReadout() {
  const { areaSummary, radiusMeters, source } = useSharedUserLocation();
  return (
    <p data-testid="location-readout">
      {areaSummary.fullLabel} ({radiusMeters}) [{source}]
    </p>
  );
}

function Harness({ initialOpen = true }: { initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <UserLocationProvider>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir selector
      </button>
      <LocationReadout />
      <AreaSelectorDialog open={open} onOpenChange={setOpen} />
    </UserLocationProvider>
  );
}

function createPosition(longitude: number, latitude: number): GeolocationPosition {
  return {
    coords: {
      longitude,
      latitude,
      accuracy: 25,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  };
}

describe('AreaSelectorDialog', () => {
  it('rnf09 permite elegir una zona y radio, cancelar sin mutar, reabrir limpio y volver a toda la ciudad', async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const user = userEvent.setup();

    render(<Harness />);

    let dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    await expectNoAxeViolations(document.body);

    const zonesGroup = within(dialog).getByRole('group', {
      name: 'Zonas y puntos de referencia',
    });
    await user.click(within(zonesGroup).getByRole('button', { name: 'Costanera Norte' }));

    const radiusGroup = within(dialog).getByRole('group', { name: 'Radio del área' });
    await user.click(within(radiusGroup).getByRole('button', { name: '5 km' }));

    within(dialog).getByText('Vista previa: Costanera Norte · 5 km');
    const canvas = screen.getByTestId('mock-area-canvas');
    expect(canvas.getAttribute('data-center')).toBe('-27.466,-58.849');
    expect(canvas.getAttribute('data-radius')).toBe('5000');
    expect(Number(canvas.getAttribute('data-recenter-seq'))).toBeGreaterThanOrEqual(2);

    await user.click(within(dialog).getByRole('button', { name: 'Aplicar zona' }));
    expect(screen.getByTestId('location-readout').textContent).toBe(
      'Costanera Norte · 5 km (5000) [zone]',
    );

    // Reabrimos programáticamente, cambiamos a Centro y cancelamos: el borrador se descarta.
    await user.click(screen.getByRole('button', { name: 'Abrir selector' }));
    dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    await user.click(within(dialog).getByRole('button', { name: 'Centro' }));
    within(dialog).getByText('Vista previa: Centro · 5 km');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByTestId('location-readout').textContent).toBe(
      'Costanera Norte · 5 km (5000) [zone]',
    );

    // Reabrimos de nuevo: debe mostrar Costanera Norte (no Centro) y permitir "Ver toda la ciudad".
    await user.click(screen.getByRole('button', { name: 'Abrir selector' }));
    dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    within(dialog).getByText('Vista previa: Costanera Norte · 5 km');
    await user.click(within(dialog).getByRole('button', { name: 'Ver toda la ciudad' }));

    expect(screen.getByTestId('location-readout').textContent).toBe(
      'Corrientes · Elegir zona (10000) [none]',
    );
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(document.cookie).toBe('');
    expect(window.location.search).toBe('');
  });

  it('permite marcar un área aproximada desde el mapa sin revelar dirección exacta', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    await user.click(within(dialog).getByRole('button', { name: 'Elegir punto en mapa' }));
    within(dialog).getByText('Vista previa: Zona en mapa · 2 km');

    await user.click(within(dialog).getByRole('button', { name: 'Aplicar zona' }));
    expect(screen.getByTestId('location-readout').textContent).toBe(
      'Zona en mapa · 2 km (2000) [map]',
    );
  });

  it('rnf09 maneja GPS dentro del modal: error conserva zona manual, éxito aplica radio y ajuste de radio mantiene source gps', async () => {
    let onSuccess: PositionCallback | undefined;
    let onError: PositionErrorCallback | undefined;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
          onSuccess = success;
          onError = error;
        }),
      },
    });

    const user = userEvent.setup();
    render(<Harness />);

    // Primero fijamos una zona manual.
    let dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    await user.click(within(dialog).getByRole('button', { name: 'Costanera Norte' }));
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar zona' }));
    expect(screen.getByTestId('location-readout').textContent).toBe(
      'Costanera Norte · 2 km (2000) [zone]',
    );

    // Pedimos GPS: falla -> modal sigue abierto con aviso role="alert" y zona manual intacta.
    await user.click(screen.getByRole('button', { name: 'Abrir selector' }));
    dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    await user.click(within(dialog).getByRole('button', { name: '5 km' }));
    await user.click(within(dialog).getByRole('button', { name: 'Usar mi ubicación aproximada' }));
    act(() => {
      onError?.({ code: 2, message: 'unavailable' } as GeolocationPositionError);
      onError?.({ code: 2, message: 'unavailable' } as GeolocationPositionError);
    });
    expect(within(dialog).getByRole('alert').textContent).toContain(
      'No pudimos obtener tu ubicación aproximada',
    );
    expect(screen.getByTestId('location-readout').textContent).toBe(
      'Costanera Norte · 2 km (2000) [zone]',
    );

    // Reintento exitoso -> cierra el modal y aplica el radio elegido (5 km).
    await user.click(within(dialog).getByRole('button', { name: 'Usar mi ubicación aproximada' }));
    act(() => {
      onSuccess?.(createPosition(-58.9, -27.6));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('location-readout').textContent).toBe(
      'Tu zona actual · 5 km (5000) [gps]',
    );

    // Reabrir con GPS activo y cambiar solo el radio conserva source='gps'.
    await user.click(screen.getByRole('button', { name: 'Abrir selector' }));
    dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    await user.click(within(dialog).getByRole('button', { name: '1 km' }));
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar zona' }));
    expect(screen.getByTestId('location-readout').textContent).toBe(
      'Tu zona actual · 1 km (1000) [gps]',
    );
  });

  it('muestra aviso alternativo cuando el permiso de ubicación está denegado', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((_s: PositionCallback, error?: PositionErrorCallback) => {
          error?.({ code: 1, message: 'denied' } as GeolocationPositionError);
        }),
      },
    });

    const user = userEvent.setup();
    render(<Harness />);

    const dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    const gpsButton = within(dialog).getByRole('button', { name: 'Usar mi ubicación aproximada' });
    expect(gpsButton.parentElement?.classList).not.toContain('bg-sunken');
    expect(gpsButton.parentElement?.classList).not.toContain('border-2');
    await user.click(gpsButton);

    within(dialog).getByText(/El permiso de ubicación está desactivado en tu navegador/);
  });
});
