import { z } from 'zod';

/** Respuesta mínima del endpoint de salud de la API (`/api/health`). */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
