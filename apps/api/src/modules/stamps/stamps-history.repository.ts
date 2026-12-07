import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants, visits } from '../../db/schema/index.ts';

export type VisitHistoryScope = { customerId: string } | { merchantId: string };
export type VisitHistoryCursor = { createdAt: string; id: string };

export function createVisitHistoryRepository(db: Pick<Db, 'select'>) {
  return {
    async list(scope: VisitHistoryScope, cursor: VisitHistoryCursor | undefined, limit: number) {
      const scopeFilter =
        'customerId' in scope
          ? eq(visits.customerId, scope.customerId)
          : eq(visits.merchantId, scope.merchantId);
      const afterCursor = cursor
        ? sql`(${visits.createdAt}, ${visits.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
        : undefined;

      return db
        .select({
          id: visits.id,
          createdAt: visits.createdAt,
          // Date pierde los microsegundos de PostgreSQL. El cursor usa el valor completo.
          cursorCreatedAt: sql<string>`to_char(${visits.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
          businessDate: visits.businessDate,
          voided: visits.voided,
          merchantId: merchants.id,
          merchantName: merchants.name,
        })
        .from(visits)
        .innerJoin(merchants, eq(merchants.id, visits.merchantId))
        .where(and(scopeFilter, afterCursor))
        .orderBy(desc(visits.createdAt), desc(visits.id))
        .limit(limit);
    },
  };
}

export type VisitHistoryRepository = ReturnType<typeof createVisitHistoryRepository>;
