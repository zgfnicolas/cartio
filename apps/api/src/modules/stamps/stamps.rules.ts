// RN-06: reglas puras del vencimiento de los sellos, sin I/O ni reloj propio.

export const DEFAULT_STAMP_EXPIRATION_DAYS = 180;

const DAY_MS = 24 * 60 * 60 * 1000;

// El vencimiento se fija al crear el sello con el plazo vigente del programa y no cambia después:
// por eso un cambio del plazo vale solo para los sellos nuevos. Argentina no tiene horario de
// verano, así que sumar días exactos en milisegundos coincide con el día de negocio (RN-40).
export function stampExpiresAt(createdAt: Date, expirationDays: number): Date {
  return new Date(createdAt.getTime() + expirationDays * DAY_MS);
}
