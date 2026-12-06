import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchantMembers, merchants, stampPrograms, users } from '../../db/schema/index.ts';

const programColumns = {
  expirationDays: stampPrograms.expirationDays,
  updatedAt: stampPrograms.updatedAt,
};

export function createStampProgramRepository(db: Db) {
  return {
    async findProgram(merchantId: string) {
      const [program] = await db
        .select(programColumns)
        .from(stampPrograms)
        .where(eq(stampPrograms.merchantId, merchantId));
      return program;
    },

    // RN-06, RN-22, RN-24: una sola sentencia que escribe solo si, en ese momento, el usuario es
    // dueño vigente y verificado de un comercio activo. El upsert cubre comercios sin programa.
    async upsertOwnedProgram(
      userId: string,
      merchantId: string,
      expirationDays: number,
      now: Date,
    ) {
      const owned = db
        .select({
          merchantId: merchants.id,
          expirationDays: sql<number>`${expirationDays}::int`.as('expiration_days'),
          updatedAt: sql<Date>`${now.toISOString()}::timestamptz`.as('updated_at'),
        })
        .from(merchants)
        .innerJoin(
          merchantMembers,
          and(
            eq(merchantMembers.merchantId, merchants.id),
            eq(merchantMembers.userId, userId),
            eq(merchantMembers.role, 'owner'),
          ),
        )
        .innerJoin(
          users,
          and(
            eq(users.id, merchantMembers.userId),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            isNotNull(users.emailVerifiedAt),
          ),
        )
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)));

      const [program] = await db
        .insert(stampPrograms)
        .select(owned)
        .onConflictDoUpdate({
          target: stampPrograms.merchantId,
          set: { expirationDays, updatedAt: now },
        })
        .returning(programColumns);
      return program;
    },
  };
}

export type StampProgramRepository = ReturnType<typeof createStampProgramRepository>;
