import {
  adminMerchantDetailSchema,
  adminMerchantListResponseSchema,
  createMerchantResponseSchema,
  type AdminMerchantListQuery,
  type CreateMerchantRequest,
  type TransferMerchantRequest,
  type UpdateAdminMerchantRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import type { Mailer } from '../../lib/mail/mailer.ts';
import { renderMail } from '../../lib/mail/templates.ts';
import { ApiError } from '../../middlewares/problem.ts';
import { OwnerAccountError } from '../auth/auth.service.ts';
import { AdminMerchantError, type AdminMerchantService } from './admin-merchants.service.ts';

export type AdminMerchantControllerDeps = {
  service: AdminMerchantService;
  mailer: Pick<Mailer, 'sendInBackground'>;
  webOrigin: string;
};

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

function toApiError(error: unknown): never {
  if (error instanceof OwnerAccountError) {
    const message =
      error.code === 'admin_cannot_own_merchant'
        ? 'Una cuenta administradora no puede ser dueña de un comercio'
        : 'La cuenta del dueño no está disponible';
    throw new ApiError(409, error.code, message);
  }
  if (error instanceof AdminMerchantError) {
    switch (error.code) {
      case 'merchant_type_unavailable':
        throw new ApiError(400, error.code, 'El tipo de comercio no está disponible');
      case 'invalid_cursor':
        throw new ApiError(400, error.code, 'El cursor de paginación es inválido');
      case 'merchant_not_found':
        throw new ApiError(404, 'not_found', 'No encontramos este comercio');
      case 'merchant_slug_conflict':
        throw new ApiError(409, error.code, 'No se pudo asignar una dirección única al comercio');
      case 'already_merchant_owner':
        throw new ApiError(409, error.code, 'Ese usuario ya es dueño de este comercio');
      case 'merchant_already_inactive':
        throw new ApiError(409, error.code, 'El comercio ya está desactivado');
      case 'merchant_already_active':
        throw new ApiError(409, error.code, 'El comercio ya está activo');
    }
  }
  throw error;
}

export function createAdminMerchantController({
  service,
  mailer,
  webOrigin,
}: AdminMerchantControllerDeps) {
  const requireAdminId = (adminId: string | undefined) => {
    if (!adminId) throw unauthenticated();
    return adminId;
  };

  return {
    async create(input: CreateMerchantRequest, res: Response) {
      const { response, welcome } = await service.create(input).catch(toApiError);
      res.status(201).json(createMerchantResponseSchema.parse(response));
      if (welcome) mailer.sendInBackground(renderMail(welcome, webOrigin));
    },

    async list(query: AdminMerchantListQuery, res: Response) {
      const result = await service.list(query).catch(toApiError);
      res.status(200).json(adminMerchantListResponseSchema.parse(result));
    },

    async getById(merchantId: string, res: Response) {
      const detail = await service.getById(merchantId).catch(toApiError);
      res.status(200).json(adminMerchantDetailSchema.parse(detail));
    },

    async update(
      adminId: string | undefined,
      merchantId: string,
      patch: UpdateAdminMerchantRequest,
      res: Response,
    ) {
      const detail = await service
        .update(requireAdminId(adminId), merchantId, patch)
        .catch(toApiError);
      res.status(200).json(adminMerchantDetailSchema.parse(detail));
    },

    async transfer(
      adminId: string | undefined,
      merchantId: string,
      input: TransferMerchantRequest,
      res: Response,
    ) {
      const detail = await service
        .transfer(requireAdminId(adminId), merchantId, input)
        .catch(toApiError);
      res.status(200).json(adminMerchantDetailSchema.parse(detail));
    },

    async deactivate(adminId: string | undefined, merchantId: string, res: Response) {
      const detail = await service
        .deactivate(requireAdminId(adminId), merchantId)
        .catch(toApiError);
      res.status(200).json(adminMerchantDetailSchema.parse(detail));
    },

    async reactivate(adminId: string | undefined, merchantId: string, res: Response) {
      const detail = await service
        .reactivate(requireAdminId(adminId), merchantId)
        .catch(toApiError);
      res.status(200).json(adminMerchantDetailSchema.parse(detail));
    },
  };
}
