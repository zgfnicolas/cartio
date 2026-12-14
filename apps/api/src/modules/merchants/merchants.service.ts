import {
  toScoreSummary,
  type OpeningHours,
  type UpdateMerchantProfileRequest,
} from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import { isOpenNow, wallClockAt } from './merchants-hours.rules.ts';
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

function toProfile(
  merchant: MerchantRow,
  storage: Pick<ImageStorage, 'publicUrl'>,
  openNow: boolean,
) {
  if (!merchant) throw new MerchantProfileNotFoundError();
  const { location, openingHours, logoPath, coverPath, scoreSum, reviewCount, ...profile } =
    merchant;
  return {
    ...profile,
    ...toMerchantImages({ logoPath, coverPath }, storage),
    // RN-14: la Puntuación se muestra desde 3 reseñas; antes figura como "Nuevo".
    ...toScoreSummary(scoreSum, reviewCount),
    location: { longitude: location.x, latitude: location.y },
    openingHours: openingHours.map(({ dayOfWeek, opensAt, closesAt }) => ({
      dayOfWeek,
      opensAt: opensAt.slice(0, 5),
      closesAt: closesAt.slice(0, 5),
    })),
    openNow,
  };
}

export function createMerchantService(
  repository: Pick<
    MerchantRepository,
    | 'findMembership'
    | 'findPublicBySlug'
    | 'findOwnedById'
    | 'updateOwnedProfile'
    | 'replaceOpeningHours'
  >,
  storage: Pick<ImageStorage, 'publicUrl'>,
  now: () => Date = () => new Date(),
  // El composition root pasa env.BUSINESS_TZ; el default solo simplifica los tests (RN-40).
  timeZone = 'America/Argentina/Buenos_Aires',
) {
  function present(merchant: MerchantRow) {
    const openNow = merchant
      ? isOpenNow(merchant.openingHours, wallClockAt(now(), timeZone))
      : false;
    return toProfile(merchant, storage, openNow);
  }

  return {
    async findMembership(userId: string, merchantId: string) {
      return repository.findMembership(userId, merchantId);
    },

    async getPublicProfile(slug: string) {
      return present(await repository.findPublicBySlug(slug));
    },

    async getOwnedProfile(userId: string, merchantId: string) {
      return present(await repository.findOwnedById(userId, merchantId));
    },

    async updateProfile(userId: string, merchantId: string, patch: UpdateMerchantProfileRequest) {
      return present(await repository.updateOwnedProfile(userId, merchantId, patch, now()));
    },

    async replaceHours(userId: string, merchantId: string, hours: readonly OpeningHours[]) {
      return present(await repository.replaceOpeningHours(userId, merchantId, hours, now()));
    },
  };
}

export type MerchantService = ReturnType<typeof createMerchantService>;
