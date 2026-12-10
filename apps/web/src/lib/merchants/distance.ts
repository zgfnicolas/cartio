const kmFormatter = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

function normalizeMeters(distanceMeters: number): number {
  return Math.max(0, Math.round(distanceMeters));
}

function toRoundedKilometers(meters: number): number {
  return Math.round(meters / 100) / 10;
}

/** Formatea la distancia para mostrar en tarjetas (`350 m`, `1,2 km`, `2 km`). */
export function formatDistance(distanceMeters: number): string {
  const meters = normalizeMeters(distanceMeters);
  if (meters < 1000) return `${meters} m`;
  return `${kmFormatter.format(toRoundedKilometers(meters))} km`;
}

/** Devuelve la etiqueta accesible de distancia para lectores de pantalla. */
export function formatDistanceAriaLabel(distanceMeters: number): string {
  const meters = normalizeMeters(distanceMeters);
  if (meters < 1000) {
    return meters === 1 ? 'A 1 metro' : `A ${meters} metros`;
  }
  const km = toRoundedKilometers(meters);
  return km === 1 ? 'A 1 kilómetro' : `A ${kmFormatter.format(km)} kilómetros`;
}
