import type { MerchantStaffRepository } from './merchants-staff.repository.ts';
import { MerchantProfileNotFoundError } from './merchants.service.ts';

export class StaffAccountUnavailableError extends Error {}
export class StaffMembershipConflictError extends Error {}
export class StaffMembershipNotFoundError extends Error {}

type Dependencies = {
  repository: MerchantStaffRepository;
  consumeLookupQuota: (ownerId: string) => void;
  logger: {
    info(
      fields: {
        event: 'staff.added' | 'staff.removed';
        ownerId: string;
        merchantId: string;
        userId: string;
      },
      message: string,
    ): void;
  };
};

export function createMerchantStaffService({
  repository,
  consumeLookupQuota,
  logger,
}: Dependencies) {
  return {
    async addStaff(ownerId: string, merchantId: string, email: string) {
      consumeLookupQuota(ownerId);
      const member = await repository.transaction(async (tx) => {
        const result = await tx.lockOwnerAndCandidate(ownerId, merchantId, email);
        if (!result) throw new MerchantProfileNotFoundError();
        if (!result.candidate) throw new StaffAccountUnavailableError();

        const added = await tx.addStaff(merchantId, result.candidate.userId);
        if (!added) throw new StaffMembershipConflictError();
        return result.candidate;
      });
      logger.info(
        { event: 'staff.added', ownerId, merchantId, userId: member.userId },
        'Se agregó un empleado al comercio',
      );
      return member;
    },

    async listStaff(ownerId: string, merchantId: string) {
      return repository.transaction(async (tx) => {
        if (!(await tx.lockOwnedMerchant(ownerId, merchantId)))
          throw new MerchantProfileNotFoundError();
        return { staff: await tx.listStaff(merchantId) };
      });
    },

    async removeStaff(ownerId: string, merchantId: string, userId: string) {
      await repository.transaction(async (tx) => {
        if (!(await tx.lockOwnedMerchant(ownerId, merchantId)))
          throw new MerchantProfileNotFoundError();
        if (!(await tx.removeStaff(merchantId, userId))) throw new StaffMembershipNotFoundError();
      });
      logger.info(
        { event: 'staff.removed', ownerId, merchantId, userId },
        'Se quitó un empleado del comercio',
      );
    },
  };
}

export type MerchantStaffService = ReturnType<typeof createMerchantStaffService>;
