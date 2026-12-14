import { stampProgramResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { StampProgramNotFoundError, type StampProgramService } from './stamps-program.service.ts';

const merchantNotFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');
const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

function toApiError(error: unknown): never {
  if (error instanceof StampProgramNotFoundError) throw merchantNotFound();
  throw error;
}

export function createStampProgramController(service: StampProgramService) {
  return {
    async get(merchantId: string | undefined, res: Response) {
      if (!merchantId) throw merchantNotFound();
      const program = await service.getProgram(merchantId);
      res.status(200).json(stampProgramResponseSchema.parse(program));
    },

    async update(
      userId: string | undefined,
      merchantId: string | undefined,
      expirationDays: number,
      res: Response,
    ) {
      if (!userId) throw unauthenticated();
      if (!merchantId) throw merchantNotFound();
      const program = await service
        .updateProgram(userId, merchantId, expirationDays)
        .catch(toApiError);
      res.status(200).json(stampProgramResponseSchema.parse(program));
    },
  };
}
