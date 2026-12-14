import {
  logCancelledRedemptions,
  type RedemptionCancellationService,
  type RedemptionCancelledAuditEvent,
} from '../redemptions/redemptions-cancellation.service.ts';
import type { MerchantStaffTransaction } from './merchants-staff.repository.ts';
import { MerchantProfileNotFoundError } from './merchants.service.ts';

export class StaffAccountUnavailableError extends Error {}
export class StaffMembershipConflictError extends Error {}
export class StaffMembershipNotFoundError extends Error {}

export type MerchantStaffContext = {
  staff: MerchantStaffTransaction;
  redemptions: Pick<RedemptionCancellationService, 'cancelForNewMember'>;
};

type StaffAuditEvent =
  | {
      event: 'staff.added' | 'staff.removed';
      ownerId: string;
      merchantId: string;
      userId: string;
    }
  | RedemptionCancelledAuditEvent;

type Dependencies = {
  transaction: <T>(operation: (context: MerchantStaffContext) => Promise<T>) => Promise<T>;
  consumeLookupQuota: (ownerId: string) => void;
  remainingLookups: (ownerId: string) => number;
  logger: {
    info(fields: StaffAuditEvent, message: string): void;
  };
  now?: () => Date;
};

export function createMerchantStaffService({
  transaction,
  consumeLookupQuota,
  remainingLookups,
  logger,
  now = () => new Date(),
}: Dependencies) {
  return {
    async addStaff(ownerId: string, merchantId: string, email: string) {
      consumeLookupQuota(ownerId);
      const { member, cancelledRedemptions } = await transaction(async ({ staff, redemptions }) => {
        const result = await staff.lockOwnerAndCandidate(ownerId, merchantId, email);
        if (!result) throw new MerchantProfileNotFoundError();
        if (!result.candidate) throw new StaffAccountUnavailableError();

        const added = await staff.addStaff(merchantId, result.candidate.userId);
        if (!added) throw new StaffMembershipConflictError();

        // RN-08: al pasar a ser empleado se cancelan sus canjes pendientes en este comercio.
        const cancelledRedemptions = await redemptions.cancelForNewMember(
          result.candidate.userId,
          merchantId,
          now(),
        );
        const member = { ...result.candidate, since: added.since.toISOString() };
        return { member, cancelledRedemptions };
      });

      logger.info(
        { event: 'staff.added', ownerId, merchantId, userId: member.userId },
        'Se agregó un empleado al comercio',
      );
      logCancelledRedemptions(
        logger,
        cancelledRedemptions,
        'member_added',
        'Se canceló un canje pendiente al agregar un empleado',
      );
      return member;
    },

    async listStaff(ownerId: string, merchantId: string) {
      return transaction(async ({ staff }) => {
        if (!(await staff.lockOwnedMerchant(ownerId, merchantId)))
          throw new MerchantProfileNotFoundError();
        const members = await staff.listStaff(merchantId);
        return {
          staff: members.map((member) => ({ ...member, since: member.since.toISOString() })),
          lookupsRemaining: remainingLookups(ownerId),
        };
      });
    },

    async removeStaff(ownerId: string, merchantId: string, userId: string) {
      await transaction(async ({ staff }) => {
        if (!(await staff.lockOwnedMerchant(ownerId, merchantId)))
          throw new MerchantProfileNotFoundError();
        if (!(await staff.removeStaff(merchantId, userId)))
          throw new StaffMembershipNotFoundError();
      });
      logger.info(
        { event: 'staff.removed', ownerId, merchantId, userId },
        'Se quitó un empleado del comercio',
      );
    },
  };
}

export type MerchantStaffService = ReturnType<typeof createMerchantStaffService>;
