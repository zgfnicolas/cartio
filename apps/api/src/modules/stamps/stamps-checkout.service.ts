import { createHash } from 'node:crypto';
import { checkoutVisitResponseSchema } from '@cartio/shared';
import { businessDateAt } from '../../lib/business-date.ts';
import type { CheckoutRepository, CheckoutTransaction } from './stamps-checkout.repository.ts';
import type { CustomerQrTokens } from './stamps-qr-token.ts';
import { DEFAULT_STAMP_EXPIRATION_DAYS, stampExpiresAt } from './stamps.rules.ts';

type CheckoutFailure =
  | 'unavailable'
  | 'merchant_not_found'
  | 'customer_forbidden'
  | 'invalid_qr'
  | 'qr_used'
  | 'already_visited_today'
  | 'member_cannot_earn'
  | 'idempotency_conflict';
export class CheckoutError extends Error {
  readonly reason: CheckoutFailure;

  constructor(reason: CheckoutFailure) {
    super(reason);
    this.reason = reason;
  }
}

type CheckoutContext = { staffId: string; merchantId: string };
type QrClaims = NonNullable<Awaited<ReturnType<CustomerQrTokens['verify']>>>;
type Dependencies = {
  repository: CheckoutRepository;
  tokens: CustomerQrTokens | undefined;
  timeZone: string;
  logger: {
    info(
      fields: { event: 'visit.registered'; visitId: string; merchantId: string; staffId: string },
      message: string,
    ): void;
  };
  now?: () => Date;
};

const retryWindowMs = 86_400_000;

async function lockCheckout(
  tx: CheckoutTransaction,
  { staffId, merchantId }: CheckoutContext,
  claims: QrClaims | null,
) {
  // Usuarios antes del comercio, en UUID ascendente como en el alta de empleados.
  const ids = claims ? [staffId, claims.customerId] : [staffId];
  const customers = await tx.lockVerifiedCustomers(ids);
  if (!customers.some(({ id }) => id === staffId) || !(await tx.lockActiveMerchant(merchantId))) {
    throw new CheckoutError('merchant_not_found');
  }
  const members = await tx.memberships(merchantId, ids);
  if (!members.some(({ userId }) => userId === staffId))
    throw new CheckoutError('merchant_not_found');
  return {
    customer: customers.find(({ id }) => id === claims?.customerId),
    customerIsMember: members.some(({ userId }) => userId === claims?.customerId),
  };
}

export function createCheckoutService({
  repository,
  tokens,
  timeZone,
  logger,
  now = () => new Date(),
}: Dependencies) {
  function qrTokens() {
    if (!tokens) throw new CheckoutError('unavailable');
    return tokens;
  }

  async function checkVisit(
    tx: CheckoutTransaction,
    context: CheckoutContext,
    claims: QrClaims | null,
    customerIsMember: boolean,
    lockQr: boolean,
  ) {
    if (!claims) throw new CheckoutError('invalid_qr');
    // RN-08: alcanza con pertenecer al comercio, aunque confirme otro miembro.
    if (customerIsMember) throw new CheckoutError('member_cannot_earn');
    const qr = await tx.findQr(claims, lockQr);
    const at = now();
    if (!qr) throw new CheckoutError('invalid_qr');
    // RN-03: se evalúa con el reloj actual después de bloquear el token al confirmar.
    if (qr.usedAt) throw new CheckoutError('qr_used');
    if (qr.expiresAt <= at) throw new CheckoutError('invalid_qr');
    const identity = {
      customerId: claims.customerId,
      merchantId: context.merchantId,
      businessDate: businessDateAt(at, timeZone),
    };
    // RN-02: una visita anulada también ocupa el día.
    if (await tx.findVisit(identity)) throw new CheckoutError('already_visited_today');
    return { at, identity, claims };
  }

  return {
    async issue(customerId: string) {
      const signing = qrTokens();
      const qr = await repository.transaction(async (tx) => {
        const [customer] = await tx.lockVerifiedCustomers([customerId]);
        if (!customer) throw new CheckoutError('customer_forbidden');
        const { token, ...record } = await signing.issue(customerId, now());
        await tx.saveQr(record);
        return { token, expiresAt: record.expiresAt.toISOString() };
      });
      return qr;
    },

    async preview(context: CheckoutContext, token: string) {
      const claims = await qrTokens().verify(token, now());
      return repository.transaction(async (tx) => {
        const { customer, customerIsMember } = await lockCheckout(tx, context, claims);
        if (!customer) throw new CheckoutError('invalid_qr');
        await checkVisit(tx, context, claims, customerIsMember, false);
        return { firstName: customer.name.trim().split(/\s+/, 1)[0] ?? '' };
      });
    },

    async confirm(context: CheckoutContext, token: string, idempotencyKey: string | undefined) {
      const claims = await qrTokens().verify(token, now());
      const { staffId, merchantId } = context;
      const key =
        idempotencyKey === undefined
          ? undefined
          : {
              userId: staffId,
              route: `POST /api/v1/merchants/${merchantId}/visits`,
              key: idempotencyKey,
            };
      const hash = createHash('sha256').update(token).digest('hex');
      const result = await repository.transaction(async (tx) => {
        const { customer, customerIsMember } = await lockCheckout(tx, context, claims);
        if (key) {
          const saved = await tx.findReplay(key, new Date(now().getTime() - retryWindowMs));
          if (saved) {
            if (saved.requestHash !== hash) throw new CheckoutError('idempotency_conflict');
            return { visit: checkoutVisitResponseSchema.parse(saved.response), registered: false };
          }
        }
        if (!customer) throw new CheckoutError('invalid_qr');
        const visit = await checkVisit(tx, context, claims, customerIsMember, true);
        // RN-01: consumo, visita y sello se confirman juntos.
        if (!(await tx.consumeQr(visit.claims, staffId, visit.at)))
          throw new CheckoutError('qr_used');
        const saved = await tx.addVisit(visit.identity, staffId, visit.claims.jti, visit.at);
        if (!saved) throw new CheckoutError('already_visited_today');
        const program = await tx.findStampProgram(merchantId);
        const expiry = stampExpiresAt(
          visit.at,
          program?.expirationDays ?? DEFAULT_STAMP_EXPIRATION_DAYS,
        );
        const stamp = await tx.addStamp({
          visitId: saved.id,
          merchantId,
          customerId: visit.identity.customerId,
          createdAt: visit.at,
          expiresAt: expiry,
        });
        const response = {
          visitId: saved.id,
          stampId: stamp.id,
          businessDate: visit.identity.businessDate,
          stampExpiresAt: expiry.toISOString(),
        };
        if (key) await tx.saveReplay(key, hash, response, visit.at);
        return { visit: response, registered: true };
      });
      if (result.registered) {
        logger.info(
          { event: 'visit.registered', visitId: result.visit.visitId, merchantId, staffId },
          'Se registró una visita en caja',
        );
      }
      return result.visit;
    },
  };
}

export type CheckoutService = ReturnType<typeof createCheckoutService>;
