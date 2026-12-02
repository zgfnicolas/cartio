import { healthResponseSchema, type HealthResponse } from '@cartio/shared';

/** Devuelve el cuerpo validado para `GET /api/health` usando el contrato de `@cartio/shared`. */
export function buildHealthPayload(): HealthResponse {
  return healthResponseSchema.parse({ status: 'ok' });
}
