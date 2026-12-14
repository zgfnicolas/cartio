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
  const reservationId = await service.reserve(customerId, question);
  expect(await service.complete(customerId, reservationId, 'respuesta', [])).toBe(true);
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

    const reservationId = await service.reserve(customerId, 'consulta actual');
    expect(await service.release(customerId, reservationId)).toBe(true);

    const rows = await db
      .select({ question: assistantQueries.question })
      .from(assistantQueries)
      .where(eq(assistantQueries.customerId, customerId));
    expect(rows).toEqual([]);
  });
});
