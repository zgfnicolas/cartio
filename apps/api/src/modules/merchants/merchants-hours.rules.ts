// RN-41: regla pura de "abierto ahora". Sin I/O ni reloj propio: el instante y la zona entran
// por parámetro, así los tests los fijan y los módulos inyectan el reloj (RN-40).

const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type OpeningHourRange = {
  dayOfWeek: number; // 0 = domingo
  opensAt: string; // HH:mm o HH:mm:ss, en hora de negocio
  closesAt: string;
};

export type BusinessWallClock = {
  dayOfWeek: number;
  minutes: number; // minutos desde medianoche, en hora de negocio
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

// El instante absoluto visto como hora de reloj del negocio: qué día es y cuántos minutos
// pasaron desde su medianoche. Es la única conversión de zona que hace "abierto ahora".
export function wallClockAt(instant: Date, timeZone: string): BusinessWallClock {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const dayOfWeek = WEEKDAYS.indexOf(get('weekday'));
  if (dayOfWeek < 0) throw new Error(`weekday inesperado de Intl: ${get('weekday')}`);
  return {
    dayOfWeek,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// Abierto desde opensAt inclusive hasta closesAt exclusive. Una franja con cierre anterior a
// la apertura pasa la medianoche (20:00–02:00); 00:00–00:00 es abierto todo el día. La cola de
// la nocturna de ayer se cubre sola al comparar en minutos de la semana con el corrimiento.
export function isOpenNow(
  hours: readonly OpeningHourRange[],
  { dayOfWeek, minutes }: BusinessWallClock,
): boolean {
  const now = dayOfWeek * MINUTES_PER_DAY + minutes;
  return hours.some((range) => {
    const start = range.dayOfWeek * MINUTES_PER_DAY + toMinutes(range.opensAt);
    let end = range.dayOfWeek * MINUTES_PER_DAY + toMinutes(range.closesAt);
    if (end <= start) end += MINUTES_PER_DAY;
    return (
      (now >= start && now < end) ||
      (now + MINUTES_PER_WEEK >= start && now + MINUTES_PER_WEEK < end)
    );
  });
}

export type NextOpening = {
  day: 'today' | 'tomorrow';
  time: string; // HH:mm, en hora de negocio
};

const formatTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// La próxima apertura de un comercio que ahora está cerrado, solo si cae hoy o mañana (RN-40): sirve para
// decir "abre hoy a las 20:00". Con franjas que pasan la medianoche cuenta el comienzo de la franja.
export function nextOpening(
  hours: readonly OpeningHourRange[],
  { dayOfWeek, minutes }: BusinessWallClock,
): NextOpening | undefined {
  const now = dayOfWeek * MINUTES_PER_DAY + minutes;
  let next: number | undefined;
  for (const range of hours) {
    const start = range.dayOfWeek * MINUTES_PER_DAY + toMinutes(range.opensAt);
    for (const candidate of [start, start + MINUTES_PER_WEEK]) {
      if (candidate > now && (next === undefined || candidate < next)) next = candidate;
    }
  }
  if (next === undefined) return undefined;
  const daysAhead = Math.floor(next / MINUTES_PER_DAY) - dayOfWeek;
  if (daysAhead !== 0 && daysAhead !== 1) return undefined;
  return { day: daysAhead === 0 ? 'today' : 'tomorrow', time: formatTime(next % MINUTES_PER_DAY) };
}
