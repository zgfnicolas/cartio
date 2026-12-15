import { randomUUID } from 'node:crypto';
import type {
  AdminMerchantListQuery,
  CreateMerchantRequest,
  CreateMerchantResponse,
  TransferMerchantRequest,
  UpdateAdminMerchantRequest,
} from '@cartio/shared';
import { z } from 'zod';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import { OwnerAccountError, type OwnerAccountService } from '../auth/auth.service.ts';
import { toMerchantImages } from '../merchants/merchants.service.ts';
import {
  logCancelledRedemptions,
  type RedemptionCancellationService,
} from '../redemptions/redemptions-cancellation.service.ts';
import type {
  AdminMerchantReadRepository,
  AdminMerchantTransaction,
} from './admin-merchants.repository.ts';

type AdminMerchantErrorCode =
  | 'merchant_type_unavailable'
  | 'merchant_slug_conflict'
  | 'merchant_not_found'
  | 'invalid_cursor'
  | 'already_merchant_owner'
  | 'merchant_already_inactive'
  | 'merchant_already_active';

export class AdminMerchantError extends Error {
  readonly code: AdminMerchantErrorCode;

  constructor(code: AdminMerchantErrorCode) {
    super(code);
    this.code = code;
  }
}

type AdminMerchantContext = {
  merchants: AdminMerchantTransaction;
  owners: OwnerAccountService;
  redemptions: Pick<
    RedemptionCancellationService,
    'cancelForNewMember' | 'cancelForDeactivatedMerchant'
  >;
};
export type AdminMerchantUnitOfWork = <T>(
  operation: (context: AdminMerchantContext) => Promise<T>,
) => Promise<T>;
export type AdminMerchantLogger = {
  info(fields: Record<string, unknown>, message: string): void;
};
export type AdminMerchantServiceDeps = {
  repository?: AdminMerchantReadRepository;
  storage?: Pick<ImageStorage, 'publicUrl'>;
  logger?: AdminMerchantLogger;
  now?: () => Date;
};

const INITIAL_STAMP_EXPIRATION_DAYS = 180;
const noopStorage: Pick<ImageStorage, 'publicUrl'> = {
  publicUrl() {
    throw new Error('Storage no configurado');
  },
};
const noopLogger: AdminMerchantLogger = { info: () => {} };

const cursorSchema = z.strictObject({
  createdAt: z.iso.datetime(),
  id: z.uuid(),
});

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id })).toString(
    'base64url',
  );
}

function decodeCursor(raw: string): { createdAt: string; id: string } {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    return cursorSchema.parse(parsed);
  } catch {
    throw new AdminMerchantError('invalid_cursor');
  }
}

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

type MerchantDetailRow = NonNullable<
  Awaited<ReturnType<AdminMerchantTransaction['findDetailById']>>
>;

function toDetail(
  merchant: MerchantDetailRow | undefined,
  storage: Pick<ImageStorage, 'publicUrl'>,
) {
  if (!merchant) throw new AdminMerchantError('merchant_not_found');
  const { location, openingHours, logoPath, coverPath, createdAt, updatedAt, ...rest } = merchant;
  return {
    ...rest,
    ...toMerchantImages({ logoPath, coverPath }, storage),
    location: { longitude: location.x, latitude: location.y },
    openingHours: openingHours.map(({ dayOfWeek, opensAt, closesAt }) => ({
      dayOfWeek,
      opensAt: opensAt.slice(0, 5),
      closesAt: closesAt.slice(0, 5),
    })),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function createAdminMerchantService(
  transaction: AdminMerchantUnitOfWork,
  deps: AdminMerchantServiceDeps = {},
) {
  const storage = deps.storage ?? noopStorage;
  const logger = deps.logger ?? noopLogger;
  const now = deps.now ?? (() => new Date());

  const requireRepository = (): AdminMerchantReadRepository => {
    if (!deps.repository) throw new Error('Falta el repositorio de lectura de comercios');
    return deps.repository;
  };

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

    async list(query: AdminMerchantListQuery) {
      const repository = requireRepository();
      const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
      const rows = await repository.list({
        active: query.active,
        search: query.search,
        cursor,
        limit: query.limit,
      });
      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const last = page[page.length - 1];
      return {
        counts: await repository.counts(query.search),
        items: page.map(({ createdAt, updatedAt, ...row }) => ({
          ...row,
          createdAt: createdAt.toISOString(),
          updatedAt: updatedAt.toISOString(),
        })),
        nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
      };
    },

    async getById(merchantId: string) {
      const repository = requireRepository();
      return toDetail(await repository.findById(merchantId), storage);
    },

    async update(adminId: string, merchantId: string, patch: UpdateAdminMerchantRequest) {
      const detail = await transaction(async ({ merchants }) => {
        if (!(await merchants.lockMerchant(merchantId))) {
          throw new AdminMerchantError('merchant_not_found');
        }
        if (patch.typeSlug !== undefined && !(await merchants.hasMerchantType(patch.typeSlug))) {
          throw new AdminMerchantError('merchant_type_unavailable');
        }
        await merchants.updateMerchant(merchantId, patch, now());
        return toDetail(await merchants.findDetailById(merchantId), storage);
      });
      logger.info(
        { event: 'admin.merchant_updated', adminId, merchantId, fields: Object.keys(patch).sort() },
        'Comercio actualizado por administrador',
      );
      return detail;
    },

    async transfer(adminId: string, merchantId: string, { ownerEmail }: TransferMerchantRequest) {
      const { detail, previousOwnerId, newOwnerId, cancelledRedemptions } = await transaction(
        async ({ merchants, redemptions }) => {
          // RN-20, RN-27, RN-23: bloquear primero el usuario destino para no competir con la baja.
          const target = await merchants.lockTargetOwnerByEmail(ownerEmail);
          if (!target || target.deactivatedAt !== null) {
            throw new OwnerAccountError('owner_unavailable');
          }
          if (target.role !== 'customer') throw new OwnerAccountError('admin_cannot_own_merchant');
          if (target.emailVerifiedAt === null) throw new OwnerAccountError('owner_unavailable');
          if (!(await merchants.lockMerchant(merchantId))) {
            throw new AdminMerchantError('merchant_not_found');
          }
          const currentOwner = await merchants.lockOwnerMembership(merchantId);
          if (currentOwner?.userId === target.id) {
            throw new AdminMerchantError('already_merchant_owner');
          }
          if (currentOwner) {
            await merchants.removeOwnerMembership(merchantId, currentOwner.userId);
          }
          await merchants.promoteOrAssignOwner(merchantId, target.id);
          // RN-08: al pasar a ser dueño del comercio se cancelan sus canjes pendientes en ese comercio.
          const cancelled = await redemptions.cancelForNewMember(target.id, merchantId, now());
          return {
            detail: toDetail(await merchants.findDetailById(merchantId), storage),
            previousOwnerId: currentOwner?.userId ?? null,
            newOwnerId: target.id,
            cancelledRedemptions: cancelled,
          };
        },
      );
      logger.info(
        {
          event: 'admin.merchant_transferred',
          adminId,
          merchantId,
          previousOwnerId,
          newOwnerId,
        },
        'Comercio transferido',
      );
      logCancelledRedemptions(
        logger,
        cancelledRedemptions,
        'member_added',
        'Se canceló un canje pendiente al transferir el comercio',
      );
      return detail;
    },

    async deactivate(adminId: string, merchantId: string) {
      const { detail, cancelledRedemptions } = await transaction(
        async ({ merchants, redemptions }) => {
          const current = await merchants.lockMerchant(merchantId);
          if (!current) throw new AdminMerchantError('merchant_not_found');
          if (!current.active) throw new AdminMerchantError('merchant_already_inactive');
          const timestamp = now();
          await merchants.setMerchantActive(merchantId, false, timestamp);
          // RN-24: al desactivar el comercio se cancelan todos sus canjes pendientes.
          const cancelled = await redemptions.cancelForDeactivatedMerchant(merchantId, timestamp);
          return {
            detail: toDetail(await merchants.findDetailById(merchantId), storage),
            cancelledRedemptions: cancelled,
          };
        },
      );
      logger.info(
        {
          event: 'admin.merchant_deactivated',
          adminId,
          merchantId,
          cancelledRedemptionsCount: cancelledRedemptions.length,
        },
        'Comercio desactivado',
      );
      logCancelledRedemptions(
        logger,
        cancelledRedemptions,
        'merchant_deactivated',
        'Se canceló un canje pendiente al desactivar el comercio',
      );
      return detail;
    },

    async reactivate(adminId: string, merchantId: string) {
      const detail = await transaction(async ({ merchants }) => {
        const current = await merchants.lockMerchant(merchantId);
        if (!current) throw new AdminMerchantError('merchant_not_found');
        if (current.active) throw new AdminMerchantError('merchant_already_active');
        await merchants.setMerchantActive(merchantId, true, now());
        return toDetail(await merchants.findDetailById(merchantId), storage);
      });
      logger.info(
        { event: 'admin.merchant_reactivated', adminId, merchantId },
        'Comercio reactivado',
      );
      return detail;
    },
  };
}

export type AdminMerchantService = ReturnType<typeof createAdminMerchantService>;
