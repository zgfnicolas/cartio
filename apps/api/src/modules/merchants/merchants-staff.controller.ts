import { merchantStaffListResponseSchema, merchantStaffMemberSchema } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  StaffAccountUnavailableError,
  StaffMembershipConflictError,
  StaffMembershipNotFoundError,
  type MerchantStaffService,
} from './merchants-staff.service.ts';
import { MerchantProfileNotFoundError } from './merchants.service.ts';

const merchantNotFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');

function toApiError(error: unknown): never {
  if (error instanceof MerchantProfileNotFoundError) throw merchantNotFound();
  if (error instanceof StaffAccountUnavailableError) {
    throw new ApiError(
      404,
      'staff_account_unavailable',
      'No hay una cuenta verificada con ese email',
    );
  }
  if (error instanceof StaffMembershipConflictError) {
    throw new ApiError(409, 'merchant_membership_exists', 'Esta cuenta ya es miembro del comercio');
  }
  if (error instanceof StaffMembershipNotFoundError) {
    throw new ApiError(404, 'not_found', 'No encontramos este empleado del comercio');
  }
  throw error;
}

type OwnerContext = { ownerId: string | undefined; merchantId: string | undefined };

function ownerContext({ ownerId, merchantId }: OwnerContext) {
  if (!ownerId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
  if (!merchantId) throw merchantNotFound();
  return { ownerId, merchantId: merchantId.toLowerCase() };
}

export function createMerchantStaffController(service: MerchantStaffService) {
  return {
    async add(context: OwnerContext, email: string, res: Response) {
      const { ownerId, merchantId } = ownerContext(context);
      const member = await service.addStaff(ownerId, merchantId, email).catch(toApiError);
      res.status(201).json(merchantStaffMemberSchema.parse(member));
    },

    async list(context: OwnerContext, res: Response) {
      const { ownerId, merchantId } = ownerContext(context);
      const staff = await service.listStaff(ownerId, merchantId).catch(toApiError);
      res.status(200).json(merchantStaffListResponseSchema.parse(staff));
    },

    async remove(context: OwnerContext, userId: string, res: Response) {
      const { ownerId, merchantId } = ownerContext(context);
      await service.removeStaff(ownerId, merchantId, userId.toLowerCase()).catch(toApiError);
      res.status(204).end();
    },
  };
}
