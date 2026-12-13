import type { DeactivateAccountRequest } from '@cartio/shared';
import { verifyPassword as defaultVerifyPassword } from '../../lib/password-hasher.ts';
import {
  logCancelledRedemptions,
  type RedemptionCancellationService,
  type RedemptionCancelledAuditEvent,
} from '../redemptions/redemptions-cancellation.service.ts';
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

export type DeactivationContext = {
  deactivation: DeactivationTransaction;
  redemptions: Pick<RedemptionCancellationService, 'cancelForDeactivatedCustomer'>;
};

type DeactivationLogger = DeactivationCleanupDeps['logger'] & {
  info(fields: RedemptionCancelledAuditEvent, message: string): void;
};

type DeactivationServiceDeps = {
  findCredentials: DeactivationRepository['findCredentials'];
  transaction: <T>(operation: (context: DeactivationContext) => Promise<T>) => Promise<T>;
  storage: DeactivationCleanupDeps['storage'];
  logger: DeactivationLogger;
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
  findCredentials,
  transaction,
  storage,
  logger,
  now = () => new Date(),
  verifyPassword = defaultVerifyPassword,
}: DeactivationServiceDeps) {
  return {
    async deactivate(userId: string, input: DeactivateAccountRequest): Promise<void> {
      const user = await findCredentials(userId);
      if (!user) throw new DeactivationError('unauthenticated');
      if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
        throw new DeactivationError('incorrect_password');
      }

      const { photos, cancelledRedemptions } = await transaction(
        async ({ deactivation, redemptions }) => {
          const locked = await checkCustomer(deactivation, userId, user.passwordHash);
          const removeReviews = input.reviews === 'delete';
          const references = removeReviews ? await deactivation.findReviewPhotos(userId) : [];
          if (locked.photoPath) {
            references.push({ folder: 'avatars', ownerId: userId, reference: locked.photoPath });
          }
          const deactivatedAt = now();
          await deactivation.anonymize(userId, deactivatedAt);
          // RN-23: cancela pendientes antes de vencer sellos (orden global redemptions → stamps).
          const cancelled = await redemptions.cancelForDeactivatedCustomer(userId, deactivatedAt);
          await deactivation.clearCustomerData(userId, deactivatedAt);
          if (removeReviews) await deactivation.deleteReviews(userId, deactivatedAt);
          return { photos: references, cancelledRedemptions: cancelled };
        },
      );

      logCancelledRedemptions(
        logger,
        cancelledRedemptions,
        'customer_deactivated',
        'Se canceló un canje pendiente por baja del cliente',
      );

      await removeDeactivationPhotos(photos, { storage, logger });
    },
  };
}

export type DeactivationService = ReturnType<typeof createDeactivationService>;
