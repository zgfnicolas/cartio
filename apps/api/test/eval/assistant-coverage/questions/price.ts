import { abstain, dish, recommend } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// Precio del plato, en centavos ($13.000 = 1_300_000). Mediana del seed: $5.250; el 90 %, $17.000.
export const priceQuestions: readonly CoverageQuestion[] = [
  recommend(
    'pr01',
    'price',
    'algo para comer por menos de $3.000',
    dish({ maxPriceCents: 300_000 }),
  ),
  recommend(
    'pr02',
    'price',
    'una pizza de menos de $9.000',
    dish({ dishKeywords: ['pizza'], maxPriceCents: 900_000 }),
  ),
  recommend(
    'pr03',
    'price',
    'quiero darme el gusto: un plato de más de $20.000',
    dish({ minPriceCents: 2_000_000 }),
  ),
  recommend(
    'pr04',
    'price',
    'un plato de entre $5.000 y $8.000',
    dish({ minPriceCents: 500_000, maxPriceCents: 800_000 }),
  ),
  recommend(
    'pr05',
    'price',
    'empanadas que no pasen de $2.000 cada una',
    dish({ dishKeywords: ['empanada'], maxPriceCents: 200_000 }),
  ),
  recommend(
    'pr06',
    'price',
    'un helado por menos de $6.000',
    dish({ dishKeywords: ['helado'], maxPriceCents: 600_000 }),
  ),
  abstain('pr07', 'price', 'una pizza por menos de $1.000', {
    impossible: dish({ dishKeywords: ['pizza'], maxPriceCents: 100_000 }),
  }),
];
