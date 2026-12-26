import type { UserSession } from '@cartio/shared';

// RN-40: las fechas y horas visibles van en hora de Argentina.
const dateTimeFormatter = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/Argentina/Buenos_Aires',
});

/** "26/12, 10:30" */
export function formatSessionDate(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}

/** "Chrome en Windows", lo que se haya reconocido del dispositivo. */
export function sessionDeviceName({ browser, os }: Pick<UserSession, 'browser' | 'os'>): string {
  if (browser && os) return `${browser} en ${os}`;
  return browser ?? os ?? 'Dispositivo sin identificar';
}
