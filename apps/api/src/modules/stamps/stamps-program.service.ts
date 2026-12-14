import type { StampProgramResponse } from '@cartio/shared';
import type { StampProgramRepository } from './stamps-program.repository.ts';
import { DEFAULT_STAMP_EXPIRATION_DAYS } from './stamps.rules.ts';

export class StampProgramNotFoundError extends Error {}

type ProgramRow = { expirationDays: number; updatedAt: Date } | undefined;

export type StampProgramServiceDeps = {
  repository: Pick<StampProgramRepository, 'findProgram' | 'upsertOwnedProgram'>;
  now?: () => Date;
};

// Sin fila guardada el comercio usa el plazo por defecto de RN-06.
function present(program: ProgramRow): StampProgramResponse {
  return {
    expirationDays: program?.expirationDays ?? DEFAULT_STAMP_EXPIRATION_DAYS,
    updatedAt: program?.updatedAt.toISOString() ?? null,
  };
}

export function createStampProgramService({
  repository,
  now = () => new Date(),
}: StampProgramServiceDeps) {
  return {
    async getProgram(merchantId: string) {
      return present(await repository.findProgram(merchantId));
    },

    // RN-06: el cambio no toca los sellos existentes; cada uno guardó su vencimiento al crearse.
    async updateProgram(userId: string, merchantId: string, expirationDays: number) {
      const program = await repository.upsertOwnedProgram(
        userId,
        merchantId,
        expirationDays,
        now(),
      );
      if (!program) throw new StampProgramNotFoundError();
      return present(program);
    },
  };
}

export type StampProgramService = ReturnType<typeof createStampProgramService>;
