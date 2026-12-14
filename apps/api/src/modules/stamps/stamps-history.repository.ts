import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/client.ts';
import { merchants, stamps, users, visits } from '../../db/schema/index.ts';

export type VisitHistoryScope = { customerId: string } | { merchantId: string };
export type VisitHistoryCursor = { createdAt: string; id: string };

const customers = alias(users, 'visit_customers');
const staff = alias(users, 'visit_staff');

export function createVisitHistoryRepository(db: Pick<Db, 'select'>) {
  return {
    async list(
      scope: VisitHistoryScope,
      cursor: VisitHistoryCursor | undefined,
      limit: number,
      createdSince?: Date,
    ) {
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
          method: visits.method,
          voidReason: visits.voidReason,
          customerName: customers.name,
          customerDeactivatedAt: customers.deactivatedAt,
          staffName: staff.name,
          staffDeactivatedAt: staff.deactivatedAt,
          // Solo las reseñas que la anulación denunciaría (RN-16): publicadas y no borradas.
          hasReview: sql<boolean>`EXISTS (SELECT 1 FROM reviews WHERE reviews.visit_id = ${visits.id} AND reviews.status = 'published' AND reviews.deleted_at IS NULL)`,
          stampRedeemed: sql<boolean>`${stamps.redemptionId} IS NOT NULL`,
        })
        .from(visits)
        .innerJoin(merchants, eq(merchants.id, visits.merchantId))
        .innerJoin(customers, eq(customers.id, visits.customerId))
        .innerJoin(staff, eq(staff.id, visits.staffId))
        .leftJoin(stamps, eq(stamps.visitId, visits.id))
        .where(
          and(
            scopeFilter,
            afterCursor,
            createdSince ? gte(visits.createdAt, createdSince) : undefined,
          ),
        )
        .orderBy(desc(visits.createdAt), desc(visits.id))
        .limit(limit);
    },
  };
}

export type VisitHistoryRepository = ReturnType<typeof createVisitHistoryRepository>;
