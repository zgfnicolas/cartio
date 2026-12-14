import { createHash } from 'node:crypto';
import {
  checkoutVisitResponseSchema,
  type MerchantQrScanRequest,
  type MerchantQrStatus,
} from '@cartio/shared';
import { businessDateAt } from '../../lib/business-date.ts';
import type { CheckoutRepository, CheckoutTransaction } from './stamps-checkout.repository.ts';
import type { CheckoutQrTokens } from './stamps-qr-token.ts';
import { DEFAULT_STAMP_EXPIRATION_DAYS, stampExpiresAt } from './stamps.rules.ts';

type CheckoutFailure =
  | 'unavailable'
  | 'merchant_not_found'
  | 'customer_forbidden'
  | 'invalid_qr'
  | 'qr_not_found'
  | 'inaccurate_location'
  | 'outside_geofence'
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
type QrClaims = NonNullable<Awaited<ReturnType<CheckoutQrTokens['verify']>>>;
type QrIdentity = Parameters<CheckoutTransaction['findQr']>[0];
type ReplayKey = Parameters<CheckoutTransaction['findReplay']>[0];
type Dependencies = {
  repository: CheckoutRepository;
  tokens: CheckoutQrTokens | undefined;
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
const firstName = (name: string) => name.trim().split(/\s+/, 1)[0] ?? '';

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
    customer: { customerId: string; merchantId: string },
    qrIdentity: QrIdentity,
    customerIsMember: boolean,
    lockQr: boolean,
  ) {
    // RN-08: alcanza con pertenecer al comercio, aunque confirme otro miembro.
    if (customerIsMember) throw new CheckoutError('member_cannot_earn');
    const qr = await tx.findQr(qrIdentity, lockQr);
    const at = now();
    if (!qr) throw new CheckoutError('invalid_qr');
    // RN-03: se evalúa con el reloj actual después de bloquear el token al confirmar.
    if (qr.usedAt) throw new CheckoutError('qr_used');
    if (qr.expiresAt <= at) throw new CheckoutError('invalid_qr');
    const identity = {
      ...customer,
      businessDate: businessDateAt(at, timeZone),
    };
    // RN-02: una visita anulada también ocupa el día.
    if (await tx.findVisit(identity)) throw new CheckoutError('already_visited_today');
    return { at, identity };
  }

  async function replay(tx: CheckoutTransaction, key: ReplayKey | undefined, hash: string) {
    if (!key) return undefined;
    const saved = await tx.findReplay(key, new Date(now().getTime() - retryWindowMs));
    if (!saved) return undefined;
    if (saved.requestHash !== hash) throw new CheckoutError('idempotency_conflict');
    return checkoutVisitResponseSchema.parse(saved.response);
  }

  async function register(
    tx: CheckoutTransaction,
    visit: Awaited<ReturnType<typeof checkVisit>>,
    qrIdentity: QrIdentity,
    staffId: string,
    method: 'customer_shows' | 'customer_scans',
    key: ReplayKey | undefined,
    hash: string,
  ) {
    const { at, identity } = visit;
    const { merchantId, customerId } = identity;
    // RN-01: consumo, visita y sello se confirman juntos en ambos flujos.
    const usedBy = method === 'customer_shows' ? staffId : customerId;
    if (!(await tx.consumeQr(qrIdentity, usedBy, at))) throw new CheckoutError('qr_used');
    const saved = await tx.addVisit(identity, staffId, qrIdentity.jti, at, method);
    if (!saved) throw new CheckoutError('already_visited_today');
    const program = await tx.findStampProgram(merchantId);
    const expiry = stampExpiresAt(at, program?.expirationDays ?? DEFAULT_STAMP_EXPIRATION_DAYS);
    const stamp = await tx.addStamp({
      visitId: saved.id,
      merchantId,
      customerId,
      createdAt: at,
      expiresAt: expiry,
    });
    const response = {
      visitId: saved.id,
      stampId: stamp.id,
      businessDate: identity.businessDate,
      stampExpiresAt: expiry.toISOString(),
    };
    if (key) await tx.saveReplay(key, hash, response, at);
    return { visit: response, staffId };
  }

  function audit(merchantId: string, result: { visit: { visitId: string }; staffId?: string }) {
    if (result.staffId) {
      logger.info(
        {
          event: 'visit.registered',
          visitId: result.visit.visitId,
          merchantId,
          staffId: result.staffId,
        },
        'Se registró una visita en caja',
      );
    }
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
        if (!customer || !claims) throw new CheckoutError('invalid_qr');
        await checkVisit(
          tx,
          { customerId: customer.id, merchantId: context.merchantId },
          claims,
          customerIsMember,
          false,
        );
        return { firstName: firstName(customer.name) };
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
        const saved = await replay(tx, key, hash);
        if (saved) return { visit: saved };
        if (!customer || !claims) throw new CheckoutError('invalid_qr');
        const visit = await checkVisit(
          tx,
          { customerId: customer.id, merchantId },
          claims,
          customerIsMember,
          true,
        );
        return register(tx, visit, claims, staffId, 'customer_shows', key, hash);
      });
      audit(merchantId, result);
      return result.visit;
    },

    async issueMerchant(context: CheckoutContext) {
      const signing = qrTokens();
      const { merchantId, staffId } = context;
      return repository.transaction(async (tx) => {
        await lockCheckout(tx, context, null);
        const { token, ...record } = await signing.issueMerchant(merchantId, staffId, now());
        await tx.saveMerchantQr(record);
        return { token, jti: record.jti, expiresAt: record.expiresAt.toISOString() };
      });
    },

    async merchantStatus(context: CheckoutContext, jti: string): Promise<MerchantQrStatus> {
      qrTokens();
      return repository.transaction(async (tx) => {
        await lockCheckout(tx, context, null);
        const row = await tx.findMerchantQrStatus({
          jti,
          merchantId: context.merchantId,
          issuedBy: context.staffId,
        });
        if (!row) throw new CheckoutError('qr_not_found');
        if (row.usedAt && row.customerName)
          return { status: 'used', firstName: firstName(row.customerName) };
        return { status: row.expiresAt <= now() ? 'expired' : 'pending' };
      });
    },

    async scanMerchant(
      customerId: string,
      merchantId: string,
      input: MerchantQrScanRequest,
      idempotencyKey: string | undefined,
    ) {
      const signing = qrTokens();
      const claims = await signing.verifyMerchant(input.token, now());
      const key =
        idempotencyKey === undefined
          ? undefined
          : {
              userId: customerId,
              route: `POST /api/v1/merchants/${merchantId}/visits/scan`,
              key: idempotencyKey,
            };
      const { lat, lng, accuracy } = input.location;
      const hash = key
        ? signing.scanFingerprint(JSON.stringify([input.token, lat, lng, accuracy]))
        : '';
      const result = await repository.transaction(async (tx) => {
        const ids = claims ? [customerId, claims.issuedBy] : [customerId];
        const customers = await tx.lockVerifiedCustomers(ids);
        if (!customers.some(({ id }) => id === customerId))
          throw new CheckoutError('customer_forbidden');
        if (!(await tx.lockActiveMerchant(merchantId)))
          throw new CheckoutError('merchant_not_found');
        const saved = await replay(tx, key, hash);
        if (saved) return { visit: saved };
        if (
          !claims ||
          claims.merchantId !== merchantId ||
          !customers.some(({ id }) => id === claims.issuedBy)
        )
          throw new CheckoutError('invalid_qr');
        const members = await tx.memberships(merchantId, ids);
        if (!members.some(({ userId }) => userId === claims.issuedBy))
          throw new CheckoutError('invalid_qr');
        const customerIsMember = members.some(({ userId }) => userId === customerId);
        const visit = await checkVisit(
          tx,
          { customerId, merchantId },
          claims,
          customerIsMember,
          true,
        );
        // RN-04: la ubicación se usa solo para este cálculo.
        if (accuracy > 100) throw new CheckoutError('inaccurate_location');
        if (!(await tx.withinMerchantGeofence(merchantId, input.location))) {
          throw new CheckoutError('outside_geofence');
        }
        return register(tx, visit, claims, claims.issuedBy, 'customer_scans', key, hash);
      });
      audit(merchantId, result);
      return result.visit;
    },
  };
}

export type CheckoutService = ReturnType<typeof createCheckoutService>;
