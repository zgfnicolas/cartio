import { z } from 'zod';

/**
 * Error de la API en formato RFC 9457 (`application/problem+json`). Deja pasar campos extra:
 * la API puede sumar alguno sin romper la web.
 */
export const problemDetailsSchema = z.looseObject({
  type: z.string(),
  title: z.string(),
  status: z.int().min(400).max(599),
  code: z.string().min(1),
  requestId: z.string().optional(),
});

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;
