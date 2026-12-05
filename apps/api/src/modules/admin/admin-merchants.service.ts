import { randomUUID } from 'node:crypto';
import type { CreateMerchantRequest, CreateMerchantResponse } from '@cartio/shared';
import type { OwnerAccountService } from '../auth/auth.service.ts';
import type { AdminMerchantTransaction } from './admin-merchants.repository.ts';

type AdminMerchantErrorCode = 'merchant_type_unavailable' | 'merchant_slug_conflict';

export class AdminMerchantError extends Error {
  readonly code: AdminMerchantErrorCode;

  constructor(code: AdminMerchantErrorCode) {
    super(code);
    this.code = code;
  }
}

type AdminMerchantContext = { merchants: AdminMerchantTransaction; owners: OwnerAccountService };
export type AdminMerchantUnitOfWork = <T>(
  operation: (context: AdminMerchantContext) => Promise<T>,
) => Promise<T>;
const INITIAL_STAMP_EXPIRATION_DAYS = 180;

function slugFromName(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'comercio'
  );
}

export function createAdminMerchantService(transaction: AdminMerchantUnitOfWork) {
  return {
    async create(input: CreateMerchantRequest) {
      return transaction(async ({ merchants, owners }) => {
        if (!(await merchants.hasMerchantType(input.typeSlug)))
          throw new AdminMerchantError('merchant_type_unavailable');
        const owner = await owners.prepareOwner(input.ownerEmail, input.name);
        const slug = slugFromName(input.name);
        const merchant =
          (await merchants.insertMerchant(input, slug)) ??
          (await merchants.insertMerchant(input, `${slug}-${randomUUID()}`));
        if (!merchant) throw new AdminMerchantError('merchant_slug_conflict');
        await merchants.insertOpeningHours(merchant.id, input.openingHours);
        await merchants.insertStampProgram(merchant.id, INITIAL_STAMP_EXPIRATION_DAYS);
        await merchants.assignOwner(merchant.id, owner.id);
        const response: CreateMerchantResponse = {
          ...merchant,
          active: true,
          ownerId: owner.id,
          stampExpirationDays: INITIAL_STAMP_EXPIRATION_DAYS,
        };
        return { response, welcome: owner.welcome };
      });
    },
  };
}

export type AdminMerchantService = ReturnType<typeof createAdminMerchantService>;
