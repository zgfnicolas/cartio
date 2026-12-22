import { describe, expect, it } from 'vitest';
import { ASSISTANT_RESERVATION_TTL_MS, ASSISTANT_RETENTION_MS } from './assistant-quota.rules.ts';
import type {
  AssistantQuotaRepository,
  AssistantQuotaTransaction,
} from './assistant-quota.repository.ts';
import { AssistantQuotaError, createAssistantQuotaService } from './assistant-quota.service.ts';

// Lo que el servicio de la consulta le pasa a `complete`: el tipo y los tokens.
const REPLY = { kind: 'reply', usage: { promptTokens: 0, completionTokens: 0 } } as const;

const CUSTOMER_ID = 'customer-1';
const NOW = new Date('2026-12-06T15:00:00.000Z');

function setup({ dailyTokenLimit }: { dailyTokenLimit?: number | null } = {}) {
  let currentNow = NOW;
  let customerAvailable = true;
  let nextId = 0;
  const rows: Array<{
    id: string;
    customerId: string;
    question: string;
    createdAt: Date;
    answer: string | null;
    toolsUsed: readonly string[];
    kind: 'reply' | 'abstention' | 'clarification';
    promptTokens: number;
    completionTokens: number;
  }> = [];

  const transaction: AssistantQuotaTransaction = {
    lockVerifiedCustomer: () => Promise.resolve(customerAvailable),
    purgeExpired: (now) => {
      const retentionCutoff = now.getTime() - ASSISTANT_RETENTION_MS;
      const staleCutoff = now.getTime() - ASSISTANT_RESERVATION_TTL_MS;
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        const row = rows[index];
        if (
          row &&
          (row.createdAt.getTime() < retentionCutoff ||
            (row.answer === null && row.createdAt.getTime() < staleCutoff))
        ) {
          rows.splice(index, 1);
        }
      }
      return Promise.resolve();
    },
    findRecentQueries: (customerId, since) =>
      Promise.resolve(
        rows
          .filter(
            (row) => row.customerId === customerId && row.createdAt.getTime() >= since.getTime(),
          )
          .map(({ createdAt, answer, kind, promptTokens, completionTokens }) => ({
            createdAt,
            answer,
            kind,
            tokens: promptTokens + completionTokens,
          })),
      ),
    sumTokensSince: (since) =>
      Promise.resolve(
        rows
          .filter((row) => row.createdAt.getTime() >= since.getTime())
          .reduce((total, row) => total + row.promptTokens + row.completionTokens, 0),
      ),
    createReservation: (customerId, question, createdAt) => {
      const id = `reservation-${++nextId}`;
      rows.push({
        id,
        customerId,
        question,
        createdAt,
        answer: null,
        toolsUsed: [],
        kind: 'reply',
        promptTokens: 0,
        completionTokens: 0,
      });
      return Promise.resolve(id);
    },
    completeReservation: (customerId, reservationId, answer, toolsUsed, outcome) => {
      const row = rows.find(
        ({ id, customerId: owner, answer: currentAnswer }) =>
          id === reservationId && owner === customerId && currentAnswer === null,
      );
      if (!row) return Promise.resolve(false);
      row.answer = answer;
      row.toolsUsed = [...toolsUsed];
      row.kind = outcome.kind;
      row.promptTokens = outcome.promptTokens;
      row.completionTokens = outcome.completionTokens;
      return Promise.resolve(true);
    },
    releaseReservation: (customerId, reservationId) => {
      const index = rows.findIndex(
        ({ id, customerId: owner, answer }) =>
          id === reservationId && owner === customerId && answer === null,
      );
      if (index < 0) return Promise.resolve(false);
      rows.splice(index, 1);
      return Promise.resolve(true);
    },
  };
  const repository: AssistantQuotaRepository = {
    transaction: async (operation) => operation(transaction),
  };
  const service = createAssistantQuotaService({
    repository,
    now: () => currentNow,
    ...(dailyTokenLimit !== undefined && { dailyTokenLimit }),
  });

  return {
    service,
    rows,
    now: () => currentNow,
    setNow: (instant: Date) => {
      currentNow = instant;
    },
    setCustomerAvailable: (available: boolean) => {
      customerAvailable = available;
    },
  };
}

describe('createAssistantQuotaService', () => {
  it('rn31 reserva antes de gastar una consulta y la retiene como pendiente', async () => {
    const { service, rows } = setup();

    const { reservationId } = await service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?');

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: reservationId,
      customerId: CUSTOMER_ID,
      question: '¿Dónde hay buen café?',
      answer: null,
    });
  });

  it('rn31 serializa una consulta por cliente hasta que se completa o libera', async () => {
    const { service, rows } = setup();
    const { reservationId } = await service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?');

    await expect(service.reserve(CUSTOMER_ID, '¿Dónde hay pizza?')).rejects.toMatchObject({
      reason: 'in_progress',
    });
    expect(await service.release(CUSTOMER_ID, reservationId)).toBe(true);
    await expect(service.reserve(CUSTOMER_ID, '¿Dónde hay pizza?')).resolves.toMatchObject({
      reservationId: 'reservation-2',
    });
    expect(rows).toHaveLength(1);
  });

  it('rn31 cuenta una respuesta completada y solo una vez', async () => {
    const { service, rows } = setup();
    const { reservationId } = await service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?');

    expect(
      await service.complete(CUSTOMER_ID, reservationId, 'respuesta segura', [], REPLY),
    ).toEqual({
      remainingToday: 19,
    });
    expect(
      await service.complete(CUSTOMER_ID, reservationId, 'duplicada', [], REPLY),
    ).toBeUndefined();
    expect(rows[0]).toMatchObject({ answer: 'respuesta segura', toolsUsed: [] });
  });

  it('rn31 devuelve la reserva si el proveedor falla', async () => {
    const { service, rows } = setup();
    const { reservationId } = await service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?');

    expect(await service.release(CUSTOMER_ID, reservationId)).toBe(true);
    expect(await service.release(CUSTOMER_ID, reservationId)).toBe(false);
    expect(rows).toHaveLength(0);
  });

  it('rn31 impide reservar para un cliente ya no activo o verificado', async () => {
    const { service, rows, setCustomerAvailable } = setup();
    setCustomerAvailable(false);

    await expect(service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?')).rejects.toBeInstanceOf(
      AssistantQuotaError,
    );
    expect(rows).toHaveLength(0);
  });

  it('rn31 no cuenta una respuesta del día anterior en Argentina', async () => {
    const { service, rows, setNow } = setup();
    rows.push({
      id: 'yesterday',
      customerId: CUSTOMER_ID,
      question: 'consulta anterior',
      createdAt: new Date('2026-12-05T01:00:00.000Z'),
      answer: 'respuesta anterior',
      toolsUsed: [],
      kind: 'reply',
      promptTokens: 0,
      completionTokens: 0,
    });
    setNow(new Date('2026-12-06T02:30:00.000Z'));

    await expect(service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?')).resolves.toMatchObject({
      reservationId: 'reservation-1',
    });
  });
});

describe('conversación y límites nuevos de RN-31 (#278)', () => {
  const USAGE = { promptTokens: 1_000, completionTokens: 500 };
  // Para los tests de volumen: que no choquen con el tope de tokens del cliente.
  const LIGHT = { promptTokens: 10, completionTokens: 10 };

  async function answer(
    context: ReturnType<typeof setup>,
    kind: 'reply' | 'abstention' | 'clarification',
    usage = USAGE,
  ) {
    const { reservationId } = await context.service.reserve(CUSTOMER_ID, '¿Dónde hay café?');
    const completed = await context.service.complete(CUSTOMER_ID, reservationId, 'respuesta', [], {
      kind,
      usage,
    });
    context.setNow(new Date(context.now().getTime() + 61_000));
    return completed;
  }

  it('rn31 una repregunta no descuenta de las 20 consultas con respuesta', async () => {
    const context = setup();

    expect(await answer(context, 'reply')).toEqual({ remainingToday: 19 });
    expect(await answer(context, 'clarification')).toEqual({ remainingToday: 19 });
    expect(await answer(context, 'abstention')).toEqual({ remainingToday: 18 });
  });

  it('rn31 veinte repreguntas no agotan las 20 consultas con respuesta', async () => {
    const context = setup();
    for (let count = 0; count < 20; count += 1) await answer(context, 'clarification', LIGHT);

    const reservation = await context.service.reserve(CUSTOMER_ID, '¿Dónde hay café?');
    expect(reservation.reservationId).toBeDefined();
    expect(
      await context.service.complete(CUSTOMER_ID, reservation.reservationId, 'r', [], {
        kind: 'reply',
        usage: USAGE,
      }),
    ).toEqual({ remainingToday: 19 });
  });

  it('rn31 rechaza el pedido 41 del día aunque haya menos de 20 respuestas', async () => {
    const context = setup();
    for (let count = 0; count < 40; count += 1) {
      await answer(context, count % 3 === 0 ? 'reply' : 'clarification', LIGHT);
    }

    await expect(context.service.reserve(CUSTOMER_ID, 'pedido 41')).rejects.toMatchObject({
      reason: 'request_limit',
    });
  });

  it('rn31 después de dos repreguntas seguidas la tercera vuelta no puede repreguntar', async () => {
    const context = setup();
    const first = await context.service.reserve(CUSTOMER_ID, 'algo para comer');
    expect(first.allowClarification).toBe(true);
    await context.service.complete(CUSTOMER_ID, first.reservationId, 'r', [], {
      kind: 'clarification',
      usage: USAGE,
    });
    context.setNow(new Date(context.now().getTime() + 61_000));

    const second = await context.service.reserve(CUSTOMER_ID, 'algo para comer');
    expect(second.allowClarification).toBe(true);
    await context.service.complete(CUSTOMER_ID, second.reservationId, 'r', [], {
      kind: 'clarification',
      usage: USAGE,
    });
    context.setNow(new Date(context.now().getTime() + 61_000));

    const third = await context.service.reserve(CUSTOMER_ID, 'algo para comer');
    expect(third.allowClarification).toBe(false);
  });

  it('rn31 una respuesta entre dos repreguntas corta la racha', async () => {
    const context = setup();
    await answer(context, 'clarification');
    await answer(context, 'reply');
    await answer(context, 'clarification');

    const next = await context.service.reserve(CUSTOMER_ID, 'otra pregunta');
    expect(next.allowClarification).toBe(true);
  });

  it('rn31 guarda los tokens y el tipo de cada consulta', async () => {
    const context = setup();
    await answer(context, 'clarification', { promptTokens: 700, completionTokens: 300 });

    expect(context.rows[0]).toMatchObject({
      kind: 'clarification',
      promptTokens: 700,
      completionTokens: 300,
    });
  });

  it('rn31 el tope de tokens del servidor responde ocupado sin crear la reserva', async () => {
    const context = setup({ dailyTokenLimit: 3_000 });
    await answer(context, 'reply');
    await answer(context, 'reply');

    await expect(context.service.reserve(CUSTOMER_ID, '¿Dónde hay café?')).rejects.toMatchObject({
      reason: 'server_busy',
    });
    expect(context.rows).toHaveLength(2);
  });

  it('rn31 los tokens de otro cliente también cuentan para el tope del servidor', async () => {
    const context = setup({ dailyTokenLimit: 3_000 });
    context.rows.push({
      id: 'other',
      customerId: 'customer-2',
      question: 'otra',
      createdAt: NOW,
      answer: 'r',
      toolsUsed: [],
      kind: 'reply',
      promptTokens: 2_000,
      completionTokens: 1_000,
    });

    await expect(context.service.reserve(CUSTOMER_ID, '¿Dónde hay café?')).rejects.toMatchObject({
      reason: 'server_busy',
    });
  });

  it('rn31 los tokens de ayer no cuentan para el tope de hoy', async () => {
    const context = setup({ dailyTokenLimit: 3_000 });
    context.rows.push({
      id: 'yesterday',
      customerId: 'customer-2',
      question: 'ayer',
      createdAt: new Date('2026-12-05T20:00:00.000Z'),
      answer: 'r',
      toolsUsed: [],
      kind: 'reply',
      promptTokens: 2_000,
      completionTokens: 1_000,
    });
    context.setNow(new Date('2026-12-06T15:00:00.000Z'));

    await expect(context.service.reserve(CUSTOMER_ID, '¿Dónde hay café?')).resolves.toBeDefined();
  });

  it('rn31 y rn44 con dailyTokenLimit null omite el tope global pero mantiene límites del cliente', async () => {
    const context = setup({ dailyTokenLimit: null });
    context.rows.push({
      id: 'other',
      customerId: 'customer-2',
      question: 'otra',
      createdAt: NOW,
      answer: 'r',
      toolsUsed: [],
      kind: 'reply',
      promptTokens: 500_000,
      completionTokens: 500_000,
    });

    await expect(context.service.reserve(CUSTOMER_ID, '¿Dónde hay café?')).resolves.toMatchObject({
      reservationId: 'reservation-1',
    });
  });
});
