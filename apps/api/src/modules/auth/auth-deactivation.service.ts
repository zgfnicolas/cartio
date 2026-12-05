import type { DeactivateAccountRequest } from '@cartio/shared';
import { verifyPassword as defaultVerifyPassword } from '../../lib/password-hasher.ts';
import {
  removeDeactivationPhotos,
  type DeactivationCleanupDeps,
} from './auth-deactivation-cleanup.ts';
import type {
  DeactivationRepository,
  DeactivationTransaction,
} from './auth-deactivation.repository.ts';

type DeactivationErrorCode = 'unauthenticated' | 'incorrect_password' | 'merchant_owner';

export class DeactivationError extends Error {
  readonly code: DeactivationErrorCode;

  constructor(code: DeactivationErrorCode) {
    super(code);
    this.code = code;
  }
}

type DeactivationServiceDeps = DeactivationCleanupDeps & {
  repository: DeactivationRepository;
  now?: () => Date;
  verifyPassword?: typeof defaultVerifyPassword;
};

async function checkCustomer(
  transaction: DeactivationTransaction,
  userId: string,
  passwordHash: string,
) {
  const locked = await transaction.lockCustomer(userId);
  if (!locked) throw new DeactivationError('unauthenticated');
  if (locked.passwordHash !== passwordHash) throw new DeactivationError('incorrect_password');
  if (await transaction.hasOwnership(userId)) throw new DeactivationError('merchant_owner');
  return locked;
}

export function createDeactivationService({
  repository,
  storage,
  logger,
  now = () => new Date(),
  verifyPassword = defaultVerifyPassword,
}: DeactivationServiceDeps) {
  return {
    async deactivate(userId: string, input: DeactivateAccountRequest): Promise<void> {
      const user = await repository.findCredentials(userId);
      if (!user) throw new DeactivationError('unauthenticated');
      if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
        throw new DeactivationError('incorrect_password');
      }

      const photos = await repository.transaction(async (transaction) => {
        const locked = await checkCustomer(transaction, userId, user.passwordHash);
        const removeReviews = input.reviews === 'delete';
        const references = removeReviews ? await transaction.findReviewPhotos(userId) : [];
        if (locked.photoPath) {
          references.push({ folder: 'avatars', ownerId: userId, reference: locked.photoPath });
        }
        const deactivatedAt = now();
        await transaction.anonymize(userId, deactivatedAt);
        await transaction.clearCustomerData(userId, deactivatedAt);
        if (removeReviews) await transaction.deleteReviews(userId, deactivatedAt);
        return references;
      });

      await removeDeactivationPhotos(photos, { storage, logger });
    },
  };
}

export type DeactivationService = ReturnType<typeof createDeactivationService>;
