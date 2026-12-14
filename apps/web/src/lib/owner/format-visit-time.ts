// RN-40: las fechas y horas visibles van en hora de Argentina.
const timeZone = 'America/Argentina/Buenos_Aires';
const dayFormatter = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone });
const timeFormatter = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone,
});

/** La hora de una visita de las últimas 24 h y si fue el día anterior al de `now`. */
export function visitTime(iso: string, now: Date): { time: string; yesterday: boolean } {
  const date = new Date(iso);
  return {
    time: timeFormatter.format(date),
    yesterday: dayFormatter.format(date) !== dayFormatter.format(now),
  };
}
