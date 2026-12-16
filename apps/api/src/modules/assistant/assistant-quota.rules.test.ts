import { describe, expect, it } from 'vitest';
import {
  allowClarification,
  businessDayStart,
  evaluateAssistantQuota,
  remainingToday,
} from './assistant-quota.rules.ts';

const ARGENTINA = 'America/Argentina/Buenos_Aires';
const NOW = new Date('2026-12-06T15:00:00.000Z');

const query = (
  createdAt: string,
  answer: string | null = 'respuesta',
  kind: 'reply' | 'abstention' | 'clarification' = 'reply',
) => ({
  createdAt: new Date(createdAt),
  answer,
  kind,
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

describe('límites de la conversación (#278)', () => {
  const clarifications = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      query(`2026-12-06T1${index % 10}:00:00.000Z`, 'r', 'clarification'),
    );

  it('rn31 una repregunta no descuenta de las 20 consultas con respuesta', () => {
    const queries = [
      ...Array.from({ length: 19 }, () => query('2026-12-06T12:00:00.000Z')),
      ...clarifications(5),
    ];

    expect(evaluateAssistantQuota({ now: NOW, timeZone: ARGENTINA, queries })).toBeNull();
    expect(remainingToday(queries, NOW, ARGENTINA)).toBe(1);
  });

  it('rn31 una abstención sí descuenta', () => {
    const queries = Array.from({ length: 20 }, () =>
      query('2026-12-06T12:00:00.000Z', 'No encontré eso en Cartio', 'abstention'),
    );

    expect(evaluateAssistantQuota({ now: NOW, timeZone: ARGENTINA, queries })).toMatchObject({
      reason: 'daily_limit',
    });
    expect(remainingToday(queries, NOW, ARGENTINA)).toBe(0);
  });

  it('rn31 el tope técnico de 40 cuenta todo, repreguntas incluidas', () => {
    const queries = [
      ...Array.from({ length: 15 }, () => query('2026-12-06T12:00:00.000Z')),
      ...Array.from({ length: 25 }, () => query('2026-12-06T12:00:00.000Z', 'r', 'clarification')),
    ];

    expect(evaluateAssistantQuota({ now: NOW, timeZone: ARGENTINA, queries })).toMatchObject({
      reason: 'request_limit',
    });
  });

  it('rn31 el pedido 40 todavía entra y el 41 no', () => {
    const make = (count: number) =>
      Array.from({ length: count }, () => query('2026-12-06T12:00:00.000Z', 'r', 'clarification'));

    expect(evaluateAssistantQuota({ now: NOW, timeZone: ARGENTINA, queries: make(39) })).toBeNull();
    expect(
      evaluateAssistantQuota({ now: NOW, timeZone: ARGENTINA, queries: make(40) }),
    ).toMatchObject({ reason: 'request_limit' });
  });

  it('rn31 el tope técnico se reinicia con el día de negocio de Argentina', () => {
    const yesterday = Array.from({ length: 40 }, () =>
      query('2026-12-05T01:00:00.000Z', 'r', 'clarification'),
    );

    expect(
      evaluateAssistantQuota({
        now: new Date('2026-12-06T02:30:00.000Z'),
        timeZone: ARGENTINA,
        queries: yesterday,
      }),
    ).toBeNull();
  });

  it('rn40 el tope técnico cruza la medianoche de Argentina al segundo', () => {
    const at = (instant: string) =>
      Array.from({ length: 40 }, () => query(instant, 'r', 'clarification'));

    // 23:59:59 en Argentina es del día anterior; 00:00:00 ya es de hoy.
    expect(
      evaluateAssistantQuota({
        now: new Date('2026-12-06T03:01:30.000Z'),
        timeZone: ARGENTINA,
        queries: at('2026-12-06T02:59:59.000Z'),
      }),
    ).toBeNull();
    expect(
      evaluateAssistantQuota({
        now: new Date('2026-12-06T03:00:59.000Z'),
        timeZone: ARGENTINA,
        queries: at('2026-12-06T03:00:00.000Z'),
      }),
    ).toMatchObject({ reason: 'request_limit' });
  });

  it('rn31 las repreguntas cuentan para los 3 por minuto', () => {
    const result = evaluateAssistantQuota({
      now: NOW,
      timeZone: ARGENTINA,
      queries: [
        query('2026-12-06T14:59:10.000Z', 'r', 'clarification'),
        query('2026-12-06T14:59:20.000Z', 'r', 'clarification'),
        query('2026-12-06T14:59:30.000Z', 'r', 'reply'),
      ],
    });

    expect(result).toMatchObject({ reason: 'minute_limit' });
  });

  it('rn31 con dos repreguntas seguidas no se permite una tercera', () => {
    expect(allowClarification([], NOW, ARGENTINA)).toBe(true);
    expect(allowClarification(clarifications(1), NOW, ARGENTINA)).toBe(true);
    expect(allowClarification(clarifications(2), NOW, ARGENTINA)).toBe(false);
  });

  it('rn31 una respuesta entre repreguntas corta la racha', () => {
    const queries = [
      query('2026-12-06T12:00:00.000Z', 'r', 'clarification'),
      query('2026-12-06T13:00:00.000Z', 'r', 'reply'),
      query('2026-12-06T14:00:00.000Z', 'r', 'clarification'),
    ];

    expect(allowClarification(queries, NOW, ARGENTINA)).toBe(true);
  });

  it('rn31 la racha se mide por orden de llegada y no se ve afectada por el orden de la lista', () => {
    const queries = [
      query('2026-12-06T14:00:00.000Z', 'r', 'clarification'),
      query('2026-12-06T12:00:00.000Z', 'r', 'reply'),
      query('2026-12-06T13:00:00.000Z', 'r', 'clarification'),
    ];

    expect(allowClarification(queries, NOW, ARGENTINA)).toBe(false);
  });

  it('rn31 una reserva sin completar no cuenta para la racha', () => {
    const queries = [
      ...clarifications(1),
      query('2026-12-06T14:59:00.000Z', null, 'clarification'),
    ];

    expect(allowClarification(queries, NOW, ARGENTINA)).toBe(true);
  });

  it('rn31 el tope de tokens del cliente corta antes que el del servidor', () => {
    const heavy = { ...query('2026-12-06T14:00:00.000Z'), tokens: 25_000 };

    expect(
      evaluateAssistantQuota({ now: NOW, timeZone: ARGENTINA, queries: [heavy] }),
    ).toMatchObject({ reason: 'customer_token_limit' });
    expect(
      evaluateAssistantQuota({
        now: NOW,
        timeZone: ARGENTINA,
        queries: [{ ...heavy, tokens: 24_999 }],
      }),
    ).toBeNull();
  });

  it('rn31 los tokens de ayer no cuentan para el tope del cliente', () => {
    const yesterday = { ...query('2026-12-05T14:00:00.000Z'), tokens: 40_000 };

    expect(
      evaluateAssistantQuota({ now: NOW, timeZone: ARGENTINA, queries: [yesterday] }),
    ).toBeNull();
  });

  it('rn31 el tope de tokens del servidor responde ocupado hasta el día siguiente', () => {
    const result = evaluateAssistantQuota({
      now: NOW,
      timeZone: ARGENTINA,
      queries: [],
      serverTokensToday: 150_000,
    });

    expect(result).toMatchObject({ reason: 'server_busy' });
    expect(result?.retryAfterSeconds).toBeGreaterThan(0);
    expect(
      evaluateAssistantQuota({
        now: NOW,
        timeZone: ARGENTINA,
        queries: [],
        serverTokensToday: 149_999,
      }),
    ).toBeNull();
  });

  it('rn31 los límites del cliente se informan antes que el tope del servidor', () => {
    const queries = Array.from({ length: 20 }, () => query('2026-12-06T12:00:00.000Z'));

    expect(
      evaluateAssistantQuota({
        now: NOW,
        timeZone: ARGENTINA,
        queries,
        serverTokensToday: 999_999,
      }),
    ).toMatchObject({ reason: 'daily_limit' });
  });

  it('rn40 el día de negocio empieza a la medianoche de Argentina', () => {
    expect(businessDayStart(NOW, ARGENTINA).toISOString()).toBe('2026-12-06T03:00:00.000Z');
    expect(businessDayStart(new Date('2026-12-06T02:30:00.000Z'), ARGENTINA).toISOString()).toBe(
      '2026-12-05T03:00:00.000Z',
    );
  });
});
