import { describe, expect, it } from 'vitest';
import {
  isOpenNow,
  nextOpening,
  wallClockAt,
  type BusinessWallClock,
} from './merchants-hours.rules.ts';

const ARGENTINA = 'America/Argentina/Buenos_Aires';

const at = (dayOfWeek: number, time: string): BusinessWallClock => ({
  dayOfWeek,
  minutes: Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)),
});

const saturdayOvernight = { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' };

describe('wallClockAt', () => {
  it('rn40 convierte el instante UTC a la hora de reloj de Argentina', () => {
    // 2026-12-06 es domingo; 04:30 UTC son las 01:30 en Argentina (UTC−3).
    expect(wallClockAt(new Date('2026-12-06T04:30:00Z'), ARGENTINA)).toEqual({
      dayOfWeek: 0,
      minutes: 90,
    });
  });

  it('un instante de madrugada UTC todavía es sábado a la noche en Argentina', () => {
    expect(wallClockAt(new Date('2026-12-06T02:00:00Z'), ARGENTINA)).toEqual({
      dayOfWeek: 6,
      minutes: 23 * 60,
    });
  });

  it('la medianoche de negocio da minutos cero del día que empieza', () => {
    // 03:00 UTC del domingo son las 00:00 del domingo en Argentina.
    expect(wallClockAt(new Date('2026-12-06T03:00:00Z'), ARGENTINA)).toEqual({
      dayOfWeek: 0,
      minutes: 0,
    });
  });

  it('respeta la zona configurada: el mismo instante es otro día en UTC', () => {
    expect(wallClockAt(new Date('2026-12-06T02:00:00Z'), 'UTC').dayOfWeek).toBe(0);
  });
});

describe('isOpenNow', () => {
  it('rn41 la cola de la nocturna de ayer deja abierto a la madrugada', () => {
    expect(isOpenNow([saturdayOvernight], at(0, '01:30'))).toBe(true);
    expect(isOpenNow([saturdayOvernight], at(0, '00:00'))).toBe(true);
  });

  it('rn41 cierra en el cierre exacto y abre en la apertura exacta', () => {
    expect(isOpenNow([saturdayOvernight], at(0, '02:00'))).toBe(false);
    expect(isOpenNow([saturdayOvernight], at(6, '20:00'))).toBe(true);
    expect(isOpenNow([saturdayOvernight], at(6, '19:59'))).toBe(false);
  });

  it('rn41 la nocturna no cubre la noche anterior al día que abre', () => {
    // La franja es del sábado: el sábado a la 01:30 todavía es la cola del viernes, que no existe.
    expect(isOpenNow([saturdayOvernight], at(6, '01:30'))).toBe(false);
    // Y el domingo a la noche ya no: la franja terminó a las 02:00 del domingo.
    expect(isOpenNow([saturdayOvernight], at(0, '21:00'))).toBe(false);
  });

  it('rn41 las 24 h abren todo el día y solo ese día', () => {
    const allDay = { dayOfWeek: 2, opensAt: '00:00', closesAt: '00:00' };
    expect(isOpenNow([allDay], at(2, '00:00'))).toBe(true);
    expect(isOpenNow([allDay], at(2, '15:34'))).toBe(true);
    expect(isOpenNow([allDay], at(2, '23:59'))).toBe(true);
    expect(isOpenNow([allDay], at(3, '00:00'))).toBe(false);
    expect(isOpenNow([allDay], at(1, '23:59'))).toBe(false);
  });

  it('rn41 sin horarios nunca está abierto', () => {
    for (let day = 0; day < 7; day += 1) {
      expect(isOpenNow([], at(day, '12:00'))).toBe(false);
    }
  });

  it('rn41 un día sin franjas está cerrado aunque otros días tengan', () => {
    const week = [
      { dayOfWeek: 1, opensAt: '08:00', closesAt: '13:00' },
      { dayOfWeek: 1, opensAt: '18:00', closesAt: '23:00' },
    ];
    expect(isOpenNow(week, at(1, '10:00'))).toBe(true);
    expect(isOpenNow(week, at(1, '15:00'))).toBe(false);
    expect(isOpenNow(week, at(1, '20:00'))).toBe(true);
    expect(isOpenNow(week, at(2, '10:00'))).toBe(false);
  });

  it('rn41 el cruce de semana: la nocturna del sábado se evalúa el domingo', () => {
    // Domingo 01:59 abierto, 02:00 cerrado, y el resto del domingo cerrado si no hay franja propia.
    expect(isOpenNow([saturdayOvernight], at(0, '01:59'))).toBe(true);
    expect(isOpenNow([saturdayOvernight], at(0, '03:00'))).toBe(false);
  });

  it('acepta las horas con segundos, como las devuelve la base', () => {
    const withSeconds = { dayOfWeek: 6, opensAt: '20:00:00', closesAt: '02:00:00' };
    expect(isOpenNow([withSeconds], at(0, '01:30'))).toBe(true);
    expect(isOpenNow([withSeconds], at(0, '02:00'))).toBe(false);
  });

  it('rn40 el recorrido completo: un instante UTC abre con la nocturna de ayer', () => {
    // 2026-12-06T04:30Z es domingo 01:30 en Argentina: abierto por la franja del sábado.
    const instant = new Date('2026-12-06T04:30:00Z');
    expect(isOpenNow([saturdayOvernight], wallClockAt(instant, ARGENTINA))).toBe(true);
    // Una hora más tarde en UTC son las 02:30 en Argentina: ya cerró.
    expect(
      isOpenNow([saturdayOvernight], wallClockAt(new Date('2026-12-06T05:30:00Z'), ARGENTINA)),
    ).toBe(false);
  });
});

describe('nextOpening', () => {
  const weekday = (dayOfWeek: number, opensAt: string, closesAt: string) => ({
    dayOfWeek,
    opensAt,
    closesAt,
  });

  it('rn40 hoy: la apertura de más tarde del mismo día', () => {
    expect(nextOpening([weekday(3, '20:00', '23:30')], at(3, '15:10'))).toEqual({
      day: 'today',
      time: '20:00',
    });
  });

  it('rn40 mañana: cuando hoy ya no abre', () => {
    expect(
      nextOpening([weekday(3, '09:00', '12:00'), weekday(4, '09:00', '12:00')], at(3, '13:00')),
    ).toEqual({
      day: 'tomorrow',
      time: '09:00',
    });
  });

  it('rn40 elige la más cercana entre varias franjas del día, en cualquier orden', () => {
    const hours = [weekday(3, '21:00', '23:00'), weekday(3, '12:00', '15:00')];

    expect(nextOpening(hours, at(3, '10:00'))).toEqual({ day: 'today', time: '12:00' });
    expect(nextOpening(hours, at(3, '16:00'))).toEqual({ day: 'today', time: '21:00' });
  });

  it('rn40 una franja que cruza la medianoche cuenta desde su comienzo', () => {
    expect(nextOpening([weekday(3, '22:00', '02:00')], at(3, '20:00'))).toEqual({
      day: 'today',
      time: '22:00',
    });
  });

  it('rn40 el sábado a la noche, un comercio que abre el domingo abre "mañana"', () => {
    expect(nextOpening([weekday(0, '10:00', '14:00')], at(6, '22:00'))).toEqual({
      day: 'tomorrow',
      time: '10:00',
    });
  });

  it('rn40 si abre pasado mañana o más tarde, no lo informa', () => {
    expect(nextOpening([weekday(5, '10:00', '14:00')], at(3, '22:00'))).toBeUndefined();
  });

  it('sin horarios no hay próxima apertura', () => {
    expect(nextOpening([], at(3, '10:00'))).toBeUndefined();
  });

  it('rn40 una franja de la semana siguiente que cae mañana da la vuelta a la semana', () => {
    // Hoy es sábado a las 23:00 y el comercio solo abre los domingos.
    expect(nextOpening([weekday(0, '00:00', '23:59')], at(6, '23:00'))).toEqual({
      day: 'tomorrow',
      time: '00:00',
    });
  });

  it('rn40 una franja que ya empezó no cuenta como próxima apertura', () => {
    expect(nextOpening([weekday(3, '12:00', '13:00')], at(3, '12:30'))).toBeUndefined();
  });
});
