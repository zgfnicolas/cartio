import type { UpdateMerchantProfileRequest } from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import type { MerchantRepository } from './merchants.repository.ts';

export class MerchantProfileNotFoundError extends Error {}

type MerchantRow = Awaited<ReturnType<MerchantRepository['findPublicBySlug']>>;

export function toMerchantImages(
  { logoPath, coverPath }: { logoPath: string | null; coverPath: string | null },
  storage: Pick<ImageStorage, 'publicUrl'>,
) {
  function publicUrl(path: string | null) {
    if (!path) return null;
    try {
      return storage.publicUrl(path);
    } catch {
      return null;
    }
  }
  return { logoUrl: publicUrl(logoPath), coverUrl: publicUrl(coverPath) };
}

function toProfile(merchant: MerchantRow, storage: Pick<ImageStorage, 'publicUrl'>) {
  if (!merchant) throw new MerchantProfileNotFoundError();
  const { location, openingHours, logoPath, coverPath, ...profile } = merchant;
  return {
    ...profile,
    ...toMerchantImages({ logoPath, coverPath }, storage),
    location: { longitude: location.x, latitude: location.y },
    openingHours: openingHours.map(({ dayOfWeek, opensAt, closesAt }) => ({
      dayOfWeek,
      opensAt: opensAt.slice(0, 5),
      closesAt: closesAt.slice(0, 5),
    })),
  };
}

export function createMerchantService(
  repository: Pick<
    MerchantRepository,
    'findMembership' | 'findPublicBySlug' | 'updateOwnedProfile'
  >,
  storage: Pick<ImageStorage, 'publicUrl'>,
  now: () => Date = () => new Date(),
) {
  return {
    async findMembership(userId: string, merchantId: string) {
      return repository.findMembership(userId, merchantId);
    },

    async getPublicProfile(slug: string) {
      return toProfile(await repository.findPublicBySlug(slug), storage);
    },

    async updateProfile(userId: string, merchantId: string, patch: UpdateMerchantProfileRequest) {
      return toProfile(
        await repository.updateOwnedProfile(userId, merchantId, patch, now()),
        storage,
      );
    },
  };
}

export type MerchantService = ReturnType<typeof createMerchantService>;
