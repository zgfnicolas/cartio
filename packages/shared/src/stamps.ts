import { z } from 'zod';

// RN-06: el dueño elige cuántos días duran sus sellos, entre 30 y 365.
export const stampExpirationDaysSchema = z
  .int('Indicá una cantidad entera de días')
  .min(30, 'Los sellos tienen que durar al menos 30 días')
  .max(365, 'Los sellos pueden durar hasta 365 días');

export const stampProgramParamsSchema = z.strictObject({
  merchantId: z.uuid(),
});

export const updateStampProgramRequestSchema = z.strictObject({
  expirationDays: stampExpirationDaysSchema,
});

// updatedAt es null si el comercio todavía usa el plazo por defecto sin haberlo guardado.
export const stampProgramResponseSchema = z.strictObject({
  expirationDays: stampExpirationDaysSchema,
  updatedAt: z.iso.datetime().nullable(),
});

export type UpdateStampProgramRequest = z.infer<typeof updateStampProgramRequestSchema>;
export type StampProgramResponse = z.infer<typeof stampProgramResponseSchema>;
