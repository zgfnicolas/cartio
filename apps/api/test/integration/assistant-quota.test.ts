import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { assistantQueries } from '../../src/db/schema/index.ts';
import { createAssistantQuotaRepository } from '../../src/modules/assistant/assistant-quota.repository.ts';
import {
  AssistantQuotaError,
  createAssistantQuotaService,
} from '../../src/modules/assistant/assistant-quota.service.ts';
import { createUser } from '../support/fixtures.ts';

const db = createDb(inject('databaseUrl'));
const START = new Date('2026-12-06T15:00:00.000Z');
let now = START;
let customerId = '';
const service = createAssistantQuotaService({
  repository: createAssistantQuotaRepository(db),
  now: () => now,
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users RESTART IDENTITY CASCADE`);
  now = START;
  const customer = await createUser(db, { emailVerifiedAt: now });
  customerId = customer.id;
});

afterAll(async () => db.$client.end());

async function complete(question: string) {
  const { reservationId } = await service.reserve(customerId, question);
  expect(
    await service.complete(customerId, reservationId, 'respuesta', [], {
      kind: 'reply',
      usage: { promptTokens: 0, completionTokens: 0 },
    }),
  ).toBeDefined();
  return reservationId;
}

describe('cuota persistente del asistente', () => {
  it('rn31 serializa reservas concurrentes por cliente', async () => {
    const results = await Promise.allSettled([
      service.reserve(customerId, '¿Dónde hay café?'),
      service.reserve(customerId, '¿Dónde hay pizza?'),
      service.reserve(customerId, '¿Dónde hay asado?'),
    ]);
    const accepted = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');

    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(2);
    expect(
      rejected.every(
        (result) =>
          result.status === 'rejected' &&
          result.reason instanceof AssistantQuotaError &&
          result.reason.reason === 'in_progress',
      ),
    ).toBe(true);
    const rows = await db
      .select({ id: assistantQueries.id })
      .from(assistantQueries)
      .where(eq(assistantQueries.customerId, customerId));
    expect(rows).toHaveLength(1);
  });

  it('rn31 rechaza la consulta número 21 del día de negocio', async () => {
    for (let count = 0; count < 20; count += 1) {
      await complete(`consulta ${count}`);
      now = new Date(now.getTime() + 61_000);
    }

    await expect(service.reserve(customerId, 'consulta 21')).rejects.toMatchObject({
      reason: 'daily_limit',
    });
  });

  it('rn31 limita a tres respuestas en la ventana móvil de un minuto', async () => {
    for (let count = 0; count < 3; count += 1) {
      now = new Date(START.getTime() + count * 10_000);
      await complete(`consulta ${count}`);
    }
    now = new Date(START.getTime() + 21_000);

    await expect(service.reserve(customerId, 'consulta 4')).rejects.toMatchObject({
      reason: 'minute_limit',
      retryAfterSeconds: 39,
    });
  });

  it('rn31 devuelve la reserva ante un fallo y purga consultas vencidas', async () => {
    const oldAt = new Date(now.getTime() - 31 * 24 * 60 * 60_000);
    const staleAt = new Date(now.getTime() - 3 * 60_000);
    await db.insert(assistantQueries).values([
      { customerId, question: 'vieja', answer: 'respuesta vieja', createdAt: oldAt },
      { customerId, question: 'abandonada', answer: null, createdAt: staleAt },
    ]);

    const { reservationId } = await service.reserve(customerId, 'consulta actual');
    expect(await service.release(customerId, reservationId)).toBe(true);

    const rows = await db
      .select({ question: assistantQueries.question })
      .from(assistantQueries)
      .where(eq(assistantQueries.customerId, customerId));
    expect(rows).toEqual([]);
  });
});

describe('conversación y límites nuevos de RN-31 (#278)', () => {
  const usage = { promptTokens: 1_000, completionTokens: 500 };
  const tight = createAssistantQuotaService({
    repository: createAssistantQuotaRepository(db),
    now: () => now,
    dailyTokenLimit: 3_000,
  });

  async function completeAs(kind: 'reply' | 'abstention' | 'clarification') {
    const { reservationId } = await service.reserve(customerId, 'algo para comer');
    const completed = await service.complete(customerId, reservationId, 'respuesta', [], {
      kind,
      usage,
    });
    now = new Date(now.getTime() + 61_000);
    return completed;
  }

  const today = (offsetMinutes: number) => new Date(START.getTime() - offsetMinutes * 60_000);

  it('rn31 una repregunta se guarda con su tipo y sus tokens y no descuenta', async () => {
    expect(await completeAs('clarification')).toEqual({ remainingToday: 20 });
    expect(await completeAs('reply')).toEqual({ remainingToday: 19 });

    const rows = await db
      .select({
        kind: assistantQueries.kind,
        promptTokens: assistantQueries.promptTokens,
        completionTokens: assistantQueries.completionTokens,
      })
      .from(assistantQueries)
      .where(eq(assistantQueries.customerId, customerId))
      .orderBy(assistantQueries.createdAt);
    expect(rows).toEqual([
      { kind: 'clarification', promptTokens: 1_000, completionTokens: 500 },
      { kind: 'reply', promptTokens: 1_000, completionTokens: 500 },
    ]);
  });

  it('rn31 completar la misma reserva en simultáneo tiene un solo efecto', async () => {
    const { reservationId } = await service.reserve(customerId, 'algo para comer');

    const results = await Promise.all([
      service.complete(customerId, reservationId, 'primera', [], { kind: 'reply', usage }),
      service.complete(customerId, reservationId, 'segunda', [], { kind: 'reply', usage }),
      service.complete(customerId, reservationId, 'tercera', [], { kind: 'reply', usage }),
    ]);

    expect(results.filter((result) => result !== undefined)).toHaveLength(1);
    const rows = await db
      .select({ tokens: assistantQueries.promptTokens })
      .from(assistantQueries)
      .where(eq(assistantQueries.customerId, customerId));
    expect(rows).toEqual([{ tokens: 1_000 }]);
  });

  // Respuestas y repreguntas mezcladas, siempre menos de 20 respuestas: solo el tope técnico corta.
  const seedToday = (count: number) =>
    db.insert(assistantQueries).values(
      Array.from({ length: count }, (_, index): typeof assistantQueries.$inferInsert => ({
        customerId,
        question: `pedido ${index}`,
        answer: 'r',
        kind: index % 4 === 0 ? 'reply' : 'clarification',
        createdAt: today(60 + index),
      })),
    );

  it('rn31 el pedido 40 del día todavía entra', async () => {
    await seedToday(39);

    const accepted = await service.reserve(customerId, 'pedido 40');

    expect(await service.release(customerId, accepted.reservationId)).toBe(true);
  });

  it('rn31 rechaza el pedido 41 del día aunque haya menos de 20 respuestas', async () => {
    await seedToday(40);

    await expect(service.reserve(customerId, 'pedido 41')).rejects.toMatchObject({
      reason: 'request_limit',
    });
  });

  it('rn31 después de dos repreguntas seguidas la tercera vuelta no puede repreguntar', async () => {
    await completeAs('clarification');
    await completeAs('clarification');

    const third = await service.reserve(customerId, 'algo para comer');
    expect(third.allowClarification).toBe(false);
    expect(await service.release(customerId, third.reservationId)).toBe(true);

    await completeAs('reply');
    const afterReply = await service.reserve(customerId, 'otra cosa');
    expect(afterReply.allowClarification).toBe(true);
  });

  it('rn31 el tope de tokens del servidor responde ocupado sin crear la reserva', async () => {
    const other = await createUser(db, { emailVerifiedAt: now });
    await db.insert(assistantQueries).values({
      customerId: other.id,
      question: 'de otro cliente',
      answer: 'r',
      promptTokens: 2_000,
      completionTokens: 1_000,
      createdAt: today(30),
    });

    await expect(tight.reserve(customerId, '¿Dónde hay café?')).rejects.toMatchObject({
      reason: 'server_busy',
    });
    const rows = await db
      .select({ id: assistantQueries.id })
      .from(assistantQueries)
      .where(eq(assistantQueries.customerId, customerId));
    expect(rows).toEqual([]);
  });

  it('rn31 un cliente que gastó su tope de tokens no entra aunque el servidor tenga lugar', async () => {
    await db.insert(assistantQueries).values({
      customerId,
      question: 'cara',
      answer: 'r',
      promptTokens: 20_000,
      completionTokens: 5_000,
      createdAt: today(30),
    });
    const other = await createUser(db, { emailVerifiedAt: now });

    await expect(service.reserve(customerId, 'otra')).rejects.toMatchObject({
      reason: 'customer_token_limit',
    });
    await expect(service.reserve(other.id, 'otra')).resolves.toBeDefined();
  });

  it('rn31 los tokens de ayer no cuentan para el tope de hoy', async () => {
    const other = await createUser(db, { emailVerifiedAt: now });
    await db.insert(assistantQueries).values({
      customerId: other.id,
      question: 'de ayer',
      answer: 'r',
      promptTokens: 2_000,
      completionTokens: 1_000,
      createdAt: new Date('2026-12-05T20:00:00.000Z'),
    });

    await expect(tight.reserve(customerId, '¿Dónde hay café?')).resolves.toBeDefined();
  });
});
