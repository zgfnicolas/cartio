import { assistantHighlightSchema } from '@cartio/shared';
import { z } from 'zod';

const recommendationSchema = z.strictObject({
  merchantId: z.uuid(),
  menuItemId: z.uuid().optional(),
  reviewIds: z.array(z.uuid()).max(3),
  // Motivos de una lista cerrada (#277): el servidor solo muestra los que tienen un dato verificado.
  reasons: z.array(assistantHighlightSchema).max(3).default([]),
  // Transitorio: el formato anterior pedía un texto libre. Se acepta para no rechazar una respuesta
  // válida y el servidor lo descarta siempre (RN-30). Se puede quitar cuando el golden set (#103)
  // muestre que el modelo ya no lo manda.
  reason: z.string().trim().max(240).optional(),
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
