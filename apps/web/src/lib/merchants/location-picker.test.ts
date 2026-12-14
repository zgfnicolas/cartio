import { describe, expect, it } from 'vitest';

import {
  formatCoordinateInput,
  parseCoordinateInput,
  parseLocationInputs,
  roundLocationPin,
  roundPinCoordinate,
} from './location-picker';

describe('utilidades de coordenadas del selector', () => {
  it('rn04 redondea a 6 decimales y normaliza -0 a 0', () => {
    expect(roundPinCoordinate(-27.46921234)).toBe(-27.469212);
    expect(roundPinCoordinate(-0.0000001)).toBe(0);
    expect(Object.is(roundPinCoordinate(-0.0000001), -0)).toBe(false);

    expect(roundLocationPin({ latitude: -27.46921234, longitude: -58.83065678 })).toEqual({
      latitude: -27.469212,
      longitude: -58.830657,
    });
    expect(formatCoordinateInput(-27.46920001)).toBe('-27.4692');
  });

  it('parsea coordenadas con punto o coma y rechaza texto inválido', () => {
    expect(parseCoordinateInput(' -27.4692 ')).toBe(-27.4692);
    expect(parseCoordinateInput('-58,8306')).toBe(-58.8306);
    expect(parseCoordinateInput('')).toBeNull();
    expect(parseCoordinateInput('12abc')).toBeNull();
    expect(parseCoordinateInput('NaN')).toBeNull();
    expect(parseCoordinateInput('Infinity')).toBeNull();
  });

  it('rn20 rn04 valida latitud [-90, 90] y longitud [-180, 180], redondea a 6 decimales y acepta bordes exactos', () => {
    expect(parseLocationInputs('-27,46921234', '-58,83065678')).toEqual({
      ok: true,
      location: { latitude: -27.469212, longitude: -58.830657 },
    });
    expect(parseLocationInputs('-90', '180')).toEqual({
      ok: true,
      location: { latitude: -90, longitude: 180 },
    });
    expect(parseLocationInputs('90', '-180')).toEqual({
      ok: true,
      location: { latitude: 90, longitude: -180 },
    });
  });

  it('informa errores claros cuando faltan datos o están fuera de rango', () => {
    expect(parseLocationInputs('', '', { required: false })).toEqual({ ok: false });
    expect(parseLocationInputs('', '', { required: true })).toEqual({
      ok: false,
      formError: 'Elegí una ubicación en el mapa o ingresá las coordenadas.',
    });

    expect(parseLocationInputs('-27.4692', '')).toEqual({
      ok: false,
      latitudeError: undefined,
      longitudeError: 'Ingresá una longitud válida entre -180 y 180.',
    });

    expect(parseLocationInputs('-90.1', '181')).toEqual({
      ok: false,
      latitudeError: 'Ingresá una latitud válida entre -90 y 90.',
      longitudeError: 'Ingresá una longitud válida entre -180 y 180.',
    });

    expect(parseLocationInputs('abc', '-58.83')).toEqual({
      ok: false,
      latitudeError: 'Ingresá una latitud válida entre -90 y 90.',
      longitudeError: undefined,
    });
  });
});
