import { merchantLocationSchema, type MerchantLocation } from '@cartio/shared';

/** Precisión de 6 decimales (~11 cm), suficiente para la geocerca de 150 m de RN-04. */
export const PIN_COORDINATE_DECIMALS = 6;
const COORDINATE_FACTOR = 10 ** PIN_COORDINATE_DECIMALS;
const NUMERIC_COORDINATE_PATTERN = /^-?\d+(?:\.\d+)?$/;

export type LocationParseResult =
  | { ok: true; location: MerchantLocation }
  | {
      ok: false;
      latitudeError?: string | undefined;
      longitudeError?: string | undefined;
      formError?: string | undefined;
    };

/** Redondea una coordenada a 6 decimales y normaliza `-0` a `0`. */
export function roundPinCoordinate(value: number): number {
  const rounded = Math.round(value * COORDINATE_FACTOR) / COORDINATE_FACTOR;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Redondea latitud y longitud de una ubicación seleccionada en el mapa. */
export function roundLocationPin(location: MerchantLocation): MerchantLocation {
  return {
    latitude: roundPinCoordinate(location.latitude),
    longitude: roundPinCoordinate(location.longitude),
  };
}

/** Formatea una coordenada redondeada para mostrarla en el campo de entrada. */
export function formatCoordinateInput(value: number): string {
  return String(roundPinCoordinate(value));
}

/** Parsea una coordenada escrita manualmente (acepta punto o coma decimal). */
export function parseCoordinateInput(raw: string): number | null {
  const normalized = raw.trim().replaceAll(',', '.');
  if (!NUMERIC_COORDINATE_PATTERN.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Valida las entradas manuales de latitud y longitud contra `merchantLocationSchema`.
 * Devuelve errores específicos por campo en español rioplatense.
 */
export function parseLocationInputs(
  latitudeRaw: string,
  longitudeRaw: string,
  options: { required?: boolean | undefined } = {},
): LocationParseResult {
  const latTrimmed = latitudeRaw.trim();
  const lngTrimmed = longitudeRaw.trim();

  if (latTrimmed === '' && lngTrimmed === '') {
    if (options.required) {
      return {
        ok: false,
        formError: 'Elegí una ubicación en el mapa o ingresá las coordenadas.',
      };
    }
    return { ok: false };
  }

  const parsedLat = parseCoordinateInput(latTrimmed);
  const parsedLng = parseCoordinateInput(lngTrimmed);

  const latitudeError =
    parsedLat === null || parsedLat < -90 || parsedLat > 90
      ? 'Ingresá una latitud válida entre -90 y 90.'
      : undefined;
  const longitudeError =
    parsedLng === null || parsedLng < -180 || parsedLng > 180
      ? 'Ingresá una longitud válida entre -180 y 180.'
      : undefined;

  if (latitudeError || longitudeError || parsedLat === null || parsedLng === null) {
    return {
      ok: false,
      latitudeError,
      longitudeError,
    };
  }

  const validated = merchantLocationSchema.safeParse({
    latitude: parsedLat,
    longitude: parsedLng,
  });
  if (!validated.success) {
    return {
      ok: false,
      formError: 'Las coordenadas ingresadas no son válidas.',
    };
  }

  return {
    ok: true,
    location: roundLocationPin(validated.data),
  };
}
