const formatters = new Map<string, Intl.DateTimeFormat>();

// RN-40: día calendario en la zona horaria de negocio.
export function businessDateAt(instant: Date, timeZone: string): string {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  if (!year || !month || !day) throw new Error(`fecha inesperada de Intl para ${timeZone}`);
  return `${year}-${month}-${day}`;
}
