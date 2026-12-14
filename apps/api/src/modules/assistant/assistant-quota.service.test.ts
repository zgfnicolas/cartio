import { describe, expect, it } from 'vitest';
import { ASSISTANT_RESERVATION_TTL_MS, ASSISTANT_RETENTION_MS } from './assistant-quota.rules.ts';
import type {
  AssistantQuotaRepository,
  AssistantQuotaTransaction,
} from './assistant-quota.repository.ts';
import { AssistantQuotaError, createAssistantQuotaService } from './assistant-quota.service.ts';

const CUSTOMER_ID = 'customer-1';
const NOW = new Date('2026-12-06T15:00:00.000Z');

function setup() {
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
          .map(({ createdAt, answer }) => ({ createdAt, answer })),
      ),
    createReservation: (customerId, question, createdAt) => {
      const id = `reservation-${++nextId}`;
      rows.push({ id, customerId, question, createdAt, answer: null, toolsUsed: [] });
      return Promise.resolve(id);
    },
    completeReservation: (customerId, reservationId, answer, toolsUsed) => {
      const row = rows.find(
        ({ id, customerId: owner, answer: currentAnswer }) =>
          id === reservationId && owner === customerId && currentAnswer === null,
      );
      if (!row) return Promise.resolve(false);
      row.answer = answer;
      row.toolsUsed = [...toolsUsed];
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
  });

  return {
    service,
    rows,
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

    const reservationId = await service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?');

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
    const reservationId = await service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?');

    await expect(service.reserve(CUSTOMER_ID, '¿Dónde hay pizza?')).rejects.toMatchObject({
      reason: 'in_progress',
    });
    expect(await service.release(CUSTOMER_ID, reservationId)).toBe(true);
    await expect(service.reserve(CUSTOMER_ID, '¿Dónde hay pizza?')).resolves.toBe('reservation-2');
    expect(rows).toHaveLength(1);
  });

  it('rn31 cuenta una respuesta completada y solo una vez', async () => {
    const { service, rows } = setup();
    const reservationId = await service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?');

    expect(await service.complete(CUSTOMER_ID, reservationId, 'respuesta segura', [])).toBe(true);
    expect(await service.complete(CUSTOMER_ID, reservationId, 'duplicada', [])).toBe(false);
    expect(rows[0]).toMatchObject({ answer: 'respuesta segura', toolsUsed: [] });
  });

  it('rn31 devuelve la reserva si el proveedor falla', async () => {
    const { service, rows } = setup();
    const reservationId = await service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?');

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
    });
    setNow(new Date('2026-12-06T02:30:00.000Z'));

    await expect(service.reserve(CUSTOMER_ID, '¿Dónde hay buen café?')).resolves.toBe(
      'reservation-1',
    );
  });
});
