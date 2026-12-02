import type { RequestHandler } from 'express';
import { healthResponseSchema, type HealthResponse } from '@cartio/shared';
import { sendProblem } from './middlewares/problem.ts';

/** Devuelve el cuerpo validado para `GET /api/health` usando el contrato de `@cartio/shared`. */
export function buildHealthPayload(): HealthResponse {
  return healthResponseSchema.parse({ status: 'ok' });
}

/**
 * Handler de `GET /api/health/ready`: 200 si `checkDatabase` responde dentro de `timeoutMs`,
 * 503 si falla o se pasa del tiempo. Nunca expone el detalle del error.
 */
export function createReadyHandler(options: {
  checkDatabase: () => Promise<void>;
  timeoutMs: number;
}): RequestHandler {
  const { checkDatabase, timeoutMs } = options;
  return async (_req, res) => {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      });
      // Promise.race deja un manejador puesto en la promesa de la base: si llega a rechazar
      // después del timeout, no queda como unhandledRejection.
      await Promise.race([checkDatabase(), timeout]);
      res.status(200).json(buildHealthPayload());
    } catch {
      sendProblem(res, {
        status: 503,
        code: 'service_unavailable',
        title: 'El servicio no está disponible',
      });
    } finally {
      clearTimeout(timer);
    }
  };
}
