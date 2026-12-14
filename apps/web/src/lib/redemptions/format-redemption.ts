const BUSINESS_TIME_ZONE = 'America/Argentina/Buenos_Aires';

// RN-40: fechas visibles al cliente en zona horaria de Argentina.
const deliveredDateFormatter = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: BUSINESS_TIME_ZONE,
});

/** Formatea los 6 dígitos del código de canje en dos grupos de 3 ("482 913", docs/screens.md). */
export function formatRedemptionCode(code: string): string {
  const clean = code.trim();
  if (clean.length !== 6) return clean;
  return `${clean.slice(0, 3)} ${clean.slice(3)}`;
}

/**
 * Etiqueta accesible para leer el código dígito por dígito en lectores de pantalla
 * ("Código de canje: 4 8 2, 9 1 3") en lugar de como un número de seis cifras.
 */
export function redemptionCodeAriaLabel(code: string): string {
  const clean = code.trim();
  if (clean.length !== 6) return `Código de canje: ${clean}`;
  const firstGroup = clean.slice(0, 3).split('').join(' ');
  const secondGroup = clean.slice(3).split('').join(' ');
  return `Código de canje: ${firstGroup}, ${secondGroup}`;
}

/** Segundos restantes hasta `expiresAt` (entero >= 0). */
export function computeRemainingSeconds(expiresAt: string, nowMs: number): number {
  const expiresMs = Date.parse(expiresAt);
  if (Number.isNaN(expiresMs)) return 0;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 1_000));
}

/** Formatea una duración en segundos como MM:SS ("14:32", "00:05", "00:00"). */
export function formatRemainingTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Formatea la fecha de entrega de un canje en hora de Argentina (RN-40). */
export function formatDeliveredDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : deliveredDateFormatter.format(date);
}

/** Genera una clave de idempotencia compatible con `redemptionIdempotencyKeySchema` (8..100 chars). */
export function createRedemptionIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `redemption-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * True cuando un fallo de red o 5xx pudo haber dejado el canje creado en el servidor, por lo que
 * conviene reutilizar la misma `Idempotency-Key` en el reintento manual.
 */
export function isTransientRedemptionError(error: { code: string; status: number }): boolean {
  return error.code === 'network_error' || error.code === 'server_waking' || error.status >= 500;
}
