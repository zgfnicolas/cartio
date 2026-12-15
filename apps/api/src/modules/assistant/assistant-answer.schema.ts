import { z } from 'zod';

const recommendationSchema = z.strictObject({
  merchantId: z.uuid(),
  menuItemId: z.uuid().optional(),
  reviewIds: z.array(z.uuid()).max(3),
  reason: z.string().trim().min(1).max(240),
});

export const assistantModelAnswerSchema = z
  .strictObject({
    answerable: z.boolean(),
    // RN-30: el servidor descarta `message` y arma su propio texto con datos de las herramientas,
    // así que puede venir vacío (#260). La barrera de RN-30 son los ids y la coherencia de abajo.
    message: z.string().trim().max(400),
    recommendations: z.array(recommendationSchema).max(3),
  })
  .refine(
    ({ answerable, recommendations }) =>
      answerable ? recommendations.length > 0 : recommendations.length === 0,
    { message: 'answerable y recommendations tienen que ser coherentes' },
  );

export type AssistantModelAnswer = z.infer<typeof assistantModelAnswerSchema>;
