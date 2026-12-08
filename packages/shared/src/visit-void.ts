import { z } from 'zod';

export const voidVisitRequestSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .refine((reason) => {
      const length = [...reason].length;
      return length >= 5 && length <= 500 && !reason.includes('\0');
    }, 'Ingresá un motivo de entre 5 y 500 caracteres'),
});

export const voidVisitResponseSchema = z.strictObject({
  visitId: z.uuid(),
  voidedAt: z.iso.datetime(),
});
