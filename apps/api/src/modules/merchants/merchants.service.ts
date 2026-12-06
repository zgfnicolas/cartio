import type { UpdateMerchantProfileRequest } from '@cartio/shared';
import type { MerchantRepository } from './merchants.repository.ts';

export class MerchantProfileNotFoundError extends Error {}

type MerchantRow = Awaited<ReturnType<MerchantRepository['findPublicBySlug']>>;

function toProfile(merchant: MerchantRow) {
  if (!merchant) throw new MerchantProfileNotFoundError();
  const { location, openingHours, ...profile } = merchant;
  return {
    ...profile,
    location: { longitude: location.x, latitude: location.y },
    openingHours: openingHours.map(({ dayOfWeek, opensAt, closesAt }) => ({
      dayOfWeek,
      opensAt: opensAt.slice(0, 5),
      closesAt: closesAt.slice(0, 5),
    })),
  };
}

export function createMerchantService(
  repository: MerchantRepository,
  now: () => Date = () => new Date(),
) {
  return {
    async findMembership(userId: string, merchantId: string) {
      return repository.findMembership(userId, merchantId);
    },

    async getPublicProfile(slug: string) {
      return toProfile(await repository.findPublicBySlug(slug));
    },

    async updateProfile(userId: string, merchantId: string, patch: UpdateMerchantProfileRequest) {
      return toProfile(await repository.updateOwnedProfile(userId, merchantId, patch, now()));
    },
  };
}

export type MerchantService = ReturnType<typeof createMerchantService>;
