import { createMerchantResponseSchema, type CreateMerchantRequest } from '@cartio/shared';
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
      case 'merchant_slug_conflict':
        throw new ApiError(409, error.code, 'No se pudo asignar una dirección única al comercio');
    }
  }
  throw error;
}

export function createAdminMerchantController({
  service,
  mailer,
  webOrigin,
}: AdminMerchantControllerDeps) {
  return async (input: CreateMerchantRequest, res: Response) => {
    const { response, welcome } = await service.create(input).catch(toApiError);
    res.status(201).json(createMerchantResponseSchema.parse(response));
    if (welcome) mailer.sendInBackground(renderMail(welcome, webOrigin));
  };
}
