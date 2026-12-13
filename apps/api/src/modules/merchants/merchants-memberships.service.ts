import type { MerchantMembershipsRepository } from './merchants-memberships.repository.ts';

export function createMerchantMembershipsService(repository: MerchantMembershipsRepository) {
  return {
    async list(userId: string) {
      return { items: await repository.listForUser(userId) };
    },
  };
}

export type MerchantMembershipsService = ReturnType<typeof createMerchantMembershipsService>;
