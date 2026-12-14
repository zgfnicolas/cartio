import { describe, expect, it } from 'vitest';
import { evaluateAssistantQuota } from './assistant-quota.rules.ts';

const ARGENTINA = 'America/Argentina/Buenos_Aires';
const NOW = new Date('2026-12-06T15:00:00.000Z');

const query = (createdAt: string, answer: string | null = 'respuesta') => ({
  createdAt: new Date(createdAt),
  answer,
});

describe('evaluateAssistantQuota', () => {
  it('rn31 permite una consulta sin uso previo', () => {
    expect(evaluateAssistantQuota({ now: NOW, timeZone: ARGENTINA, queries: [] })).toBeNull();
  });

  it('rn31 cuenta solo respuestas del día de negocio de Argentina', () => {
    const result = evaluateAssistantQuota({
      now: new Date('2026-12-06T02:30:00.000Z'),
      timeZone: ARGENTINA,
      queries: Array.from({ length: 20 }, () => query('2026-12-06T01:00:00.000Z')),
    });

    expect(result).toMatchObject({ reason: 'daily_limit', retryAfterSeconds: 1800 });
  });

  it('rn31 no suma consultas de ayer aunque su fecha UTC sea la de hoy', () => {
    expect(
      evaluateAssistantQuota({
        now: new Date('2026-12-06T02:30:00.000Z'),
        timeZone: ARGENTINA,
        queries: Array.from({ length: 20 }, () => query('2026-12-05T01:00:00.000Z')),
      }),
    ).toBeNull();
  });

  it('rn31 cuenta tres respuestas en la ventana móvil de 60 segundos', () => {
    const result = evaluateAssistantQuota({
      now: NOW,
      timeZone: ARGENTINA,
      queries: [
        query('2026-12-06T14:59:10.000Z'),
        query('2026-12-06T14:59:20.000Z'),
        query('2026-12-06T14:59:30.000Z'),
      ],
    });

    expect(result).toEqual({ reason: 'minute_limit', retryAfterSeconds: 10 });
  });

  it('rn31 rechaza otra reserva en curso y calcula su vencimiento', () => {
    const result = evaluateAssistantQuota({
      now: NOW,
      timeZone: ARGENTINA,
      queries: [query('2026-12-06T14:59:30.000Z', null)],
    });

    expect(result).toEqual({ reason: 'in_progress', retryAfterSeconds: 90 });
  });

  it('rn31 ignora una reserva abandonada después de dos minutos', () => {
    expect(
      evaluateAssistantQuota({
        now: NOW,
        timeZone: ARGENTINA,
        queries: [query('2026-12-06T14:58:00.000Z', null)],
      }),
    ).toBeNull();
  });

  it('rn31 no cuenta una reserva activa como respuesta diaria ni por minuto', () => {
    expect(
      evaluateAssistantQuota({
        now: NOW,
        timeZone: ARGENTINA,
        queries: [query('2026-12-06T14:59:30.000Z', null)],
      }),
    ).toMatchObject({ reason: 'in_progress' });
  });
});
