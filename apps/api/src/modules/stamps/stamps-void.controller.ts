import { voidVisitResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { VisitVoidError, type VisitVoidService } from './stamps-void.service.ts';

const problems = {
  visit_not_found: [404, 'not_found', 'No encontramos esta visita'],
  visit_already_voided: [409, 'visit_already_voided', 'Esta visita ya está anulada'],
  visit_window_closed: [
    409,
    'visit_window_closed',
    'Solo podés anular visitas de las últimas 24 horas',
  ],
  stamp_missing: [409, 'stamp_missing', 'No encontramos el sello de esta visita'],
  stamp_already_consumed: [
    409,
    'stamp_already_consumed',
    'El sello de esta visita ya se usó en un canje',
  ],
} as const;

function toApiError(error: unknown): never {
  if (error instanceof VisitVoidError) {
    const [status, code, title] = problems[error.code];
    throw new ApiError(status, code, title);
  }
  throw error;
}

export function createVisitVoidController(service: VisitVoidService) {
  return async (
    ownerId: string | undefined,
    merchantId: string | undefined,
    visitId: string,
    reason: string,
    res: Response,
  ) => {
    if (!ownerId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
    if (!merchantId) throw new ApiError(...problems.visit_not_found);
    const result = await service
      .voidVisit(ownerId, merchantId.toLowerCase(), visitId.toLowerCase(), reason)
      .catch(toApiError);
    res.status(200).json(voidVisitResponseSchema.parse(result));
  };
}
