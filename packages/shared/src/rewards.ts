import { z } from 'zod';

export const rewardNameSchema = z
  .string()
  .trim()
  .refine((value) => {
    const length = [...value].length;
    return length >= 2 && length <= 80 && !value.includes('\0');
  }, 'Ingresá un nombre de recompensa de 2 a 80 caracteres');

const rewardDescriptionSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => !value.includes('\0'))
  .nullable();
const stampCostSchema = z.number().int().min(1).max(50);

export const createRewardRequestSchema = z.strictObject({
  menuItemId: z.uuid(),
  name: rewardNameSchema.optional(),
  description: rewardDescriptionSchema.optional(),
  stampCost: stampCostSchema,
  active: z.boolean().optional(),
});

export const updateRewardRequestSchema = z
  .strictObject({
    name: rewardNameSchema.optional(),
    description: rewardDescriptionSchema.optional(),
    stampCost: stampCostSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Ingresá al menos un campo para editar');

export const rewardResponseSchema = z.strictObject({
  id: z.uuid(),
  merchantId: z.uuid(),
  menuItemId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  stampCost: stampCostSchema,
  active: z.boolean(),
});

export type CreateRewardRequest = z.infer<typeof createRewardRequestSchema>;
export type UpdateRewardRequest = z.infer<typeof updateRewardRequestSchema>;
export const managedRewardsResponseSchema = z.strictObject({
  items: z.array(rewardResponseSchema),
});
