import { z } from 'zod';

export const businessDateSchema = z.iso.date();

export const merchantMetricsParamsSchema = z.strictObject({
  merchantId: z.uuid(),
});

export const merchantMetricsDaySchema = z.strictObject({
  date: businessDateSchema,
  count: z.int().nonnegative(),
});

// Métricas de los últimos 30 días en hora de Argentina (HU-19, RN-14, RN-40).
export const merchantMetricsResponseSchema = z.strictObject({
  period: z.strictObject({
    days: z.literal(30),
    from: businessDateSchema,
    to: businessDateSchema,
  }),
  visits: z
    .strictObject({
      total: z.int().nonnegative(),
      byDay: z.array(merchantMetricsDaySchema).length(30),
    })
    .refine(
      ({ total, byDay }) => total === byDay.reduce((sum, day) => sum + day.count, 0),
      'El total de visitas tiene que coincidir con la suma diaria',
    ),
  redemptions: z.strictObject({
    deliveredCount: z.int().nonnegative(),
  }),
  reviews: z
    .strictObject({
      periodAverageScore: z.number().min(1).max(5).nullable(),
      periodReviewCount: z.int().nonnegative(),
      cumulativeAverageScore: z.number().min(1).max(5).nullable(),
      cumulativeReviewCount: z.int().nonnegative(),
      isNew: z.boolean(),
    })
    .refine(
      ({ periodReviewCount, periodAverageScore }) =>
        periodReviewCount === 0 ? periodAverageScore === null : periodAverageScore !== null,
      'El promedio del período tiene que coincidir con la cantidad de reseñas del período',
    )
    .refine(
      ({ isNew, cumulativeReviewCount, cumulativeAverageScore }) =>
        isNew
          ? cumulativeReviewCount < 3 && cumulativeAverageScore === null
          : cumulativeReviewCount >= 3 && cumulativeAverageScore !== null,
      'La Puntuación acumulada y la marca Nuevo tienen que coincidir con la cantidad de reseñas',
    ),
});

export type MerchantMetricsParams = z.infer<typeof merchantMetricsParamsSchema>;
export type MerchantMetricsDay = z.infer<typeof merchantMetricsDaySchema>;
export type MerchantMetricsResponse = z.infer<typeof merchantMetricsResponseSchema>;
