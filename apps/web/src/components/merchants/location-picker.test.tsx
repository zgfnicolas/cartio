import type { MerchantLocation } from '@cartio/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentType, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';

let currentZoom = 14;
const setViewMock = vi.fn<(...args: unknown[]) => void>();
let mapEventHandlers: {
  click?: (event: { latlng: { lat: number; lng: number } }) => void;
} = {};

const mockMapInstance = {
  getZoom: () => currentZoom,
  setView: setViewMock,
  wrapLatLng: ({ lat, lng }: { lat: number; lng: number }) => ({
    lat,
    lng: ((((lng + 180) % 360) + 360) % 360) - 180,
  }),
};

vi.mock('next/dynamic', async () => {
  const mod = await import('./location-picker-canvas');
  return {
    default: () => mod.LocationPickerCanvas as ComponentType<Record<string, unknown>>,
  };
});

vi.mock('leaflet', () => ({
  default: {
    divIcon: (options: Record<string, unknown>) => options,
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({
    children,
    center,
    zoom,
  }: {
    children?: ReactNode;
    center?: [number, number];
    zoom?: number;
  }) => (
    <div
      data-testid="picker-map"
      data-center={center ? JSON.stringify(center) : ''}
      data-zoom={zoom !== undefined ? String(zoom) : ''}
    >
      {children}
    </div>
  ),
  TileLayer: ({ url, attribution }: { url: string; attribution?: string }) => (
    <div
      data-testid="tile-layer"
      data-url={url}
      dangerouslySetInnerHTML={attribution ? { __html: attribution } : undefined}
    />
  ),
  Marker: ({
    position,
    draggable,
    alt,
    eventHandlers,
  }: {
    position: [number, number];
    draggable?: boolean;
    alt?: string;
    eventHandlers?: {
      dragend?: (event: { target: { getLatLng: () => { lat: number; lng: number } } }) => void;
    };
  }) => (
    <button
      type="button"
      data-testid="picker-marker"
      data-position={JSON.stringify(position)}
      data-draggable={String(Boolean(draggable))}
      aria-label={alt ?? 'Ubicación del comercio'}
      onClick={() =>
        eventHandlers?.dragend?.({
          target: { getLatLng: () => ({ lat: -27.4751234, lng: -58.8251234 }) },
        })
      }
    >
      Ubicación del comercio
    </button>
  ),
  useMap: () => mockMapInstance,
  useMapEvents: (handlers: typeof mapEventHandlers) => {
    mapEventHandlers = handlers;
    return mockMapInstance;
  },
}));

import { buildPickerPinIcon } from './location-picker-canvas';
import { LocationPicker } from './location-picker';

describe('LocationPicker', () => {
  beforeEach(() => {
    currentZoom = 14;
    setViewMock.mockReset();
    mapEventHandlers = {};
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('centra en value, NEXT_PUBLIC_MAP_CENTER o Corrientes, sincroniza inputs iniciales, muestra atribución OpenStreetMap y pasa axe', async () => {
    const first = render(
      <LocationPicker
        value={{ latitude: -27.465, longitude: -58.835 }}
        onChange={vi.fn()}
        required
      />,
    );
    const mapWithValue = await screen.findByTestId('picker-map');
    expect(mapWithValue.getAttribute('data-center')).toBe('[-27.465,-58.835]');
    expect(mapWithValue.getAttribute('data-zoom')).toBe('14');
    expect(screen.getByLabelText<HTMLInputElement>('Latitud').value).toBe('-27.465');
    expect(screen.getByLabelText<HTMLInputElement>('Longitud').value).toBe('-58.835');
    expect(screen.getByRole('link', { name: 'OpenStreetMap' }).getAttribute('href')).toBe(
      'https://www.openstreetmap.org/copyright',
    );
    await expectNoAxeViolations(first.container);
    first.unmount();

    vi.stubEnv('NEXT_PUBLIC_MAP_CENTER', '-34.6037,-58.3816');
    const second = render(<LocationPicker value={null} onChange={vi.fn()} />);
    const mapFromEnv = await screen.findByTestId('picker-map');
    expect(mapFromEnv.getAttribute('data-center')).toBe('[-34.6037,-58.3816]');
    second.unmount();

    vi.unstubAllEnvs();
    render(<LocationPicker value={null} onChange={vi.fn()} />);
    const mapDefault = await screen.findByTestId('picker-map');
    expect(mapDefault.getAttribute('data-center')).toBe('[-27.4692,-58.8306]');
  });

  it('rn04 sincroniza click y arrastre del marcador con Latitud/Longitud sin recentrar y bloquea cambios cuando disabled es true', async () => {
    const onChange = vi.fn<(next: MerchantLocation | null) => void>();
    function ControlledPicker({ disabled = false }: { disabled?: boolean }) {
      const [val, setVal] = useState<MerchantLocation | null>(null);
      return (
        <LocationPicker
          value={val}
          onChange={(next) => {
            setVal(next);
            onChange(next);
          }}
          disabled={disabled}
        />
      );
    }

    const { rerender } = render(<ControlledPicker />);

    await screen.findByTestId('picker-map');
    expect(screen.queryByTestId('picker-marker')).toBeNull();

    // Un error previo en borrador se limpia al tocar el mapa.
    const latInput = screen.getByLabelText<HTMLInputElement>('Latitud');
    const lngInput = screen.getByLabelText<HTMLInputElement>('Longitud');
    const user = userEvent.setup({ delay: null });
    await user.type(latInput, '-95');
    fireEvent.blur(latInput);
    await screen.findByText('Ingresá una latitud válida entre -90 y 90.');

    // También normaliza longitudes envueltas del mapamundi (> 180°).
    act(() => {
      mapEventHandlers.click?.({ latlng: { lat: -27.46812345, lng: 301.16876544 } });
    });

    expect(onChange).toHaveBeenLastCalledWith({
      latitude: -27.468123,
      longitude: -58.831235,
    });
    expect(latInput.value).toBe('-27.468123');
    expect(lngInput.value).toBe('-58.831235');
    expect(screen.queryByText('Ingresá una latitud válida entre -90 y 90.')).toBeNull();
    expect(setViewMock).not.toHaveBeenCalled();

    const marker = screen.getByTestId('picker-marker');
    expect(marker.getAttribute('data-draggable')).toBe('true');
    await user.click(marker);

    expect(onChange).toHaveBeenLastCalledWith({
      latitude: -27.475123,
      longitude: -58.825123,
    });
    expect(latInput.value).toBe('-27.475123');
    expect(lngInput.value).toBe('-58.825123');
    expect(setViewMock).not.toHaveBeenCalled();

    rerender(<ControlledPicker disabled />);

    expect(screen.getByTestId('picker-marker').getAttribute('data-draggable')).toBe('false');
    expect(latInput.disabled).toBe(true);
    expect(lngInput.disabled).toBe(true);

    const callsBeforeDisabled = onChange.mock.calls.length;
    await user.click(screen.getByTestId('picker-marker'));
    act(() => {
      mapEventHandlers.click?.({ latlng: { lat: -27.4, lng: -58.8 } });
    });
    expect(onChange).toHaveBeenCalledTimes(callsBeforeDisabled);
  });

  it('rn20 rnf05 permite operar Latitud y Longitud por teclado, emite null si se invalida una ubicación previa y conecta errores con aria', async () => {
    const onChange = vi.fn<(next: MerchantLocation | null) => void>();
    function ControlledPicker({ externalError }: { externalError?: string | undefined }) {
      const [val, setVal] = useState<MerchantLocation | null>(null);
      return (
        <LocationPicker
          value={val}
          onChange={(next) => {
            setVal(next);
            onChange(next);
          }}
          required
          error={externalError}
        />
      );
    }

    const { container, rerender } = render(<ControlledPicker />);
    const latInput = screen.getByLabelText('Latitud');
    const lngInput = screen.getByLabelText('Longitud');

    const user = userEvent.setup({ delay: null });
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'OpenStreetMap' }));

    await user.tab();
    expect(document.activeElement).toBe(latInput);

    // Escribir en Latitud no marca error prematuro en Longitud sin tocarla.
    await user.keyboard('-27,4692123');
    expect(screen.queryByText('Ingresá una longitud válida entre -180 y 180.')).toBeNull();

    await user.tab();
    expect(document.activeElement).toBe(lngInput);
    await user.keyboard('-58,8306567');

    expect(onChange).toHaveBeenLastCalledWith({
      latitude: -27.469212,
      longitude: -58.830657,
    });
    expect(screen.getByTestId('picker-marker').getAttribute('data-position')).toBe(
      '[-27.469212,-58.830657]',
    );
    expect(setViewMock).toHaveBeenLastCalledWith([-27.469212, -58.830657], 14, { animate: true });

    // Editar Longitud a un valor fuera de rango emite `null` para no dejar coordenadas viejas en RHF.
    await user.clear(lngInput);
    await user.type(lngInput, '181');
    fireEvent.blur(lngInput);

    await screen.findByText('Ingresá una longitud válida entre -180 y 180.');
    expect(lngInput.getAttribute('aria-invalid')).toBe('true');
    expect(onChange).toHaveBeenLastCalledWith(null);

    // Vaciar ambos con required muestra error de grupo conectado por aria-describedby.
    await user.clear(latInput);
    await user.clear(lngInput);
    fireEvent.blur(lngInput);

    const formAlert = await screen.findByRole('alert');
    expect(formAlert.textContent).toBe('Elegí una ubicación en el mapa o ingresá las coordenadas.');
    expect(latInput.getAttribute('aria-invalid')).toBe('true');
    expect(latInput.getAttribute('aria-describedby')).toContain(formAlert.id);

    rerender(<ControlledPicker externalError="Elegí la ubicación exacta del comercio." />);
    expect(screen.getByRole('alert').textContent).toBe('Elegí la ubicación exacta del comercio.');
    await expectNoAxeViolations(container);
  });

  it('buildPickerPinIcon genera marcador naranja accesible sin style inline y pasa axe', async () => {
    const icon = buildPickerPinIcon() as unknown as {
      html: string;
      iconSize: [number, number];
    };
    expect(icon.iconSize).toEqual([44, 44]);
    expect(icon.html).not.toContain('style=');
    expect(icon.html).toContain('bg-orange');
    expect(icon.html).toContain('Ubicación del comercio');

    const { container } = render(
      <div role="button" tabIndex={0} dangerouslySetInnerHTML={{ __html: icon.html }} />,
    );
    await expectNoAxeViolations(container);
  });
});
