import {
  assistantMemoryListResponseSchema,
  type AssistantMemorySettingsRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import type { AssistantMemoryService } from './assistant-memory.service.ts';

export type AssistantMemoryControllerDeps = {
  service: Pick<AssistantMemoryService, 'list' | 'setEnabled' | 'deleteOne' | 'deleteAll'>;
};

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

function requireCustomerId(customerId: string | undefined): string {
  if (!customerId) throw unauthenticated();
  return customerId;
}

// Datos sensibles (Ley 25.326): ni el navegador ni un proxy los guardan.
function noStore(res: Response): Response {
  return res.setHeader('Cache-Control', 'no-store');
}

export function createAssistantMemoryController({ service }: AssistantMemoryControllerDeps) {
  return {
    async list(customerId: string | undefined, res: Response) {
      const body = await service.list(requireCustomerId(customerId));
      noStore(res).status(200).json(assistantMemoryListResponseSchema.parse(body));
    },

    // Apagar borra todo lo guardado (RN-43); devuelve el estado nuevo para que la web lo muestre.
    async updateSettings(
      customerId: string | undefined,
      { enabled }: AssistantMemorySettingsRequest,
      res: Response,
    ) {
      const id = requireCustomerId(customerId);
      await service.setEnabled(id, enabled);
      noStore(res)
        .status(200)
        .json(assistantMemoryListResponseSchema.parse(await service.list(id)));
    },

    // Una preferencia ajena o inexistente responde igual: 404 (autorización por objeto).
    async deleteOne(customerId: string | undefined, memoryId: string, res: Response) {
      const deleted = await service.deleteOne(requireCustomerId(customerId), memoryId);
      if (!deleted) {
        throw new ApiError(404, 'memory_not_found', 'No encontramos esa preferencia');
      }
      noStore(res).sendStatus(204);
    },

    async deleteAll(customerId: string | undefined, res: Response) {
      await service.deleteAll(requireCustomerId(customerId));
      noStore(res).sendStatus(204);
    },
  };
}
