import type { VisitHistoryQuery } from '@cartio/shared';
import { z } from 'zod';
import type {
  VisitHistoryCursor,
  VisitHistoryRepository,
  VisitHistoryScope,
} from './stamps-history.repository.ts';

const cursorSchema = z.strictObject({
  // PostgreSQL no acepta el año cero de ISO 8601 al convertir a timestamptz.
  createdAt: z.iso.datetime({ precision: 6 }).refine((value) => !value.startsWith('0000-')),
  id: z.uuid(),
});

export class InvalidVisitHistoryCursorError extends Error {}

function decodeCursor(encoded: string): VisitHistoryCursor {
  try {
    const data = Buffer.from(encoded, 'base64url');
    if (data.toString('base64url') !== encoded) throw new InvalidVisitHistoryCursorError();
    return cursorSchema.parse(JSON.parse(data.toString('utf8')));
  } catch {
    throw new InvalidVisitHistoryCursorError();
  }
}

type VisitRow = Awaited<ReturnType<VisitHistoryRepository['list']>>[number];

function toItem(row: VisitRow) {
  return {
    visitId: row.id,
    createdAt: row.createdAt.toISOString(),
    businessDate: row.businessDate,
    voided: row.voided,
  };
}

export function createVisitHistoryService(repository: VisitHistoryRepository) {
  async function listPage<T>(
    scope: VisitHistoryScope,
    query: VisitHistoryQuery,
    toResponseItem: (row: VisitRow) => T,
  ) {
    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rows = await repository.list(scope, cursor, query.limit + 1);
    const page = rows.slice(0, query.limit);
    const last = rows.length > query.limit ? page.at(-1) : undefined;
    return {
      items: page.map(toResponseItem),
      nextCursor: last
        ? Buffer.from(JSON.stringify({ createdAt: last.cursorCreatedAt, id: last.id })).toString(
            'base64url',
          )
        : null,
    };
  }

  return {
    listCustomer(customerId: string, query: VisitHistoryQuery) {
      return listPage({ customerId }, query, (row) => ({
        ...toItem(row),
        merchant: { id: row.merchantId, name: row.merchantName },
      }));
    },
    listMerchant(merchantId: string, query: VisitHistoryQuery) {
      return listPage({ merchantId }, query, toItem);
    },
  };
}

export type VisitHistoryService = ReturnType<typeof createVisitHistoryService>;
