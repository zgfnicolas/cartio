import type { CheckoutVisitResponse, MerchantQrScanRequest } from '@cartio/shared';
import { and, eq, gt, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  idempotencyKeys,
  merchantMembers,
  merchants,
  qrTokens,
  stampPrograms,
  stamps,
  users,
  visits,
} from '../../db/schema/index.ts';

type CheckoutDb = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;
type CustomerQrIdentity = { jti: string; customerId: string };
type MerchantQrIdentity = { jti: string; merchantId: string; issuedBy: string };
type QrIdentity = CustomerQrIdentity | MerchantQrIdentity;
type VisitIdentity = { customerId: string; merchantId: string; businessDate: string };
type ReplayKey = { userId: string; route: string; key: string };

const merchantQr = ({ jti, merchantId, issuedBy }: MerchantQrIdentity) =>
  and(
    eq(qrTokens.jti, jti),
    eq(qrTokens.merchantId, merchantId),
    eq(qrTokens.issuedBy, issuedBy),
    eq(qrTokens.type, 'merchant'),
  );
const forQr = (identity: QrIdentity) =>
  'customerId' in identity
    ? and(
        eq(qrTokens.jti, identity.jti),
        eq(qrTokens.customerId, identity.customerId),
        eq(qrTokens.type, 'customer'),
      )
    : merchantQr(identity);
const forVisit = ({ customerId, merchantId, businessDate }: VisitIdentity) =>
  and(
    eq(visits.customerId, customerId),
    eq(visits.merchantId, merchantId),
    eq(visits.businessDate, businessDate),
  );
const forReplay = ({ userId, route, key }: ReplayKey) =>
  and(
    eq(idempotencyKeys.userId, userId),
    eq(idempotencyKeys.route, route),
    eq(idempotencyKeys.key, key),
  );

export function lockVerifiedCustomers(db: Pick<Db, 'select'>, ids: string[]) {
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      and(
        inArray(users.id, ids),
        eq(users.role, 'customer'),
        isNull(users.deactivatedAt),
        isNotNull(users.emailVerifiedAt),
      ),
    )
    .orderBy(users.id)
    .for('share');
}

function createCheckoutTransaction(db: CheckoutDb) {
  return {
    lockVerifiedCustomers: (ids: string[]) => lockVerifiedCustomers(db, ids),

    async saveQr(qr: CustomerQrIdentity & { issuedAt: Date; expiresAt: Date }) {
      await db
        .delete(qrTokens)
        .where(
          and(
            eq(qrTokens.customerId, qr.customerId),
            eq(qrTokens.type, 'customer'),
            isNull(qrTokens.usedAt),
            lte(qrTokens.expiresAt, qr.issuedAt),
          ),
        );
      await db.insert(qrTokens).values({ ...qr, type: 'customer' });
    },

    async saveMerchantQr(qr: MerchantQrIdentity & { issuedAt: Date; expiresAt: Date }) {
      await db
        .delete(qrTokens)
        .where(
          and(
            eq(qrTokens.merchantId, qr.merchantId),
            eq(qrTokens.type, 'merchant'),
            isNull(qrTokens.usedAt),
            lte(qrTokens.expiresAt, qr.issuedAt),
          ),
        );
      await db.insert(qrTokens).values({ ...qr, type: 'merchant' });
    },

    async findMerchantQrStatus(identity: MerchantQrIdentity) {
      const [record] = await db
        .select({
          expiresAt: qrTokens.expiresAt,
          usedAt: qrTokens.usedAt,
          customerName: users.name,
        })
        .from(qrTokens)
        .leftJoin(users, eq(users.id, qrTokens.usedBy))
        .where(merchantQr(identity));
      return record;
    },

    async withinMerchantGeofence(
      merchantId: string,
      { lat, lng }: MerchantQrScanRequest['location'],
    ) {
      const [match] = await db
        .select({ id: merchants.id })
        .from(merchants)
        .where(
          and(
            eq(merchants.id, merchantId),
            sql`ST_DWithin(${merchants.location}::geography, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, 150)`,
          ),
        )
        .limit(1);
      return match !== undefined;
    },

    async lockActiveMerchant(merchantId: string) {
      const [merchant] = await db
        .select({ id: merchants.id })
        .from(merchants)
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)))
        .for('update');
      return merchant;
    },

    memberships(merchantId: string, userIds: string[]) {
      return db
        .select({ userId: merchantMembers.userId })
        .from(merchantMembers)
        .where(
          and(eq(merchantMembers.merchantId, merchantId), inArray(merchantMembers.userId, userIds)),
        );
    },

    async findQr(qr: QrIdentity, lock: boolean) {
      const query = db
        .select({ usedAt: qrTokens.usedAt, expiresAt: qrTokens.expiresAt })
        .from(qrTokens)
        .where(forQr(qr));
      const [stored] = await (lock ? query.for('update') : query);
      return stored;
    },

    async consumeQr(qr: QrIdentity, usedBy: string, now: Date) {
      const [used] = await db
        .update(qrTokens)
        .set({ usedAt: now, usedBy })
        .where(and(forQr(qr), isNull(qrTokens.usedAt), gt(qrTokens.expiresAt, now)))
        .returning({ jti: qrTokens.jti });
      return used;
    },

    async findVisit(identity: VisitIdentity) {
      const [visit] = await db.select({ id: visits.id }).from(visits).where(forVisit(identity));
      return visit;
    },

    async addVisit(
      identity: VisitIdentity,
      staffId: string,
      tokenJti: string,
      createdAt: Date,
      method: typeof visits.$inferInsert.method,
    ) {
      const [visit] = await db
        .insert(visits)
        .values({ ...identity, staffId, tokenJti, method, createdAt })
        .onConflictDoNothing({
          target: [visits.customerId, visits.merchantId, visits.businessDate],
        })
        .returning({ id: visits.id });
      return visit;
    },

    async findStampProgram(merchantId: string) {
      const [program] = await db
        .select({ expirationDays: stampPrograms.expirationDays })
        .from(stampPrograms)
        .where(eq(stampPrograms.merchantId, merchantId));
      return program;
    },

    async addStamp(data: typeof stamps.$inferInsert) {
      const [stamp] = await db.insert(stamps).values(data).returning({ id: stamps.id });
      if (!stamp) throw new Error('No se pudo guardar el sello');
      return stamp;
    },

    async findReplay(key: ReplayKey, cutoff: Date) {
      // Solo se limpia el ámbito del actor y la ruta. El bloqueo del comercio serializa la clave.
      await db
        .delete(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.userId, key.userId),
            eq(idempotencyKeys.route, key.route),
            lte(idempotencyKeys.createdAt, cutoff),
          ),
        );
      const [entry] = await db
        .select({ requestHash: idempotencyKeys.requestHash, response: idempotencyKeys.response })
        .from(idempotencyKeys)
        .where(forReplay(key));
      return entry;
    },

    async saveReplay(
      key: ReplayKey,
      requestHash: string,
      response: CheckoutVisitResponse,
      createdAt: Date,
    ) {
      await db
        .insert(idempotencyKeys)
        .values({ ...key, requestHash, response, createdAt, httpStatus: 201 });
    },
  };
}

export type CheckoutTransaction = ReturnType<typeof createCheckoutTransaction>;

export function createCheckoutRepository(db: Db) {
  return {
    transaction<T>(operation: (transaction: CheckoutTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createCheckoutTransaction(tx)));
    },
  };
}

export type CheckoutRepository = ReturnType<typeof createCheckoutRepository>;
