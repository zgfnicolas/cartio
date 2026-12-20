import { merchant, PEATONAL, PLAZA, PUERTO, COSTANERA, recommend } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// Recompensas con sellos, novedad, popularidad y lugares con nombre. Salvo la novedad (el asistente
// ve la marca "Nuevo" en los resultados), el asistente actual no ve estos datos.
const u = { supportedToday: false } as const;

export const rewardQuestions: readonly CoverageQuestion[] = [
  recommend(
    'rw01',
    'rewards',
    'una recompensa que cueste pocos sellos, 5 o menos',
    merchant({ rewardMaxStamps: 5 }),
    u,
  ),
  recommend(
    'rw02',
    'rewards',
    'donde pueda canjear algo con 8 sellos o menos',
    merchant({ rewardMaxStamps: 8 }),
    u,
  ),
  recommend(
    'rw03',
    'rewards',
    'un café donde me regalen algo rápido con los sellos',
    merchant({ types: ['cafe'], rewardMaxStamps: 6 }),
    u,
  ),
  recommend(
    'rw04',
    'rewards',
    'una heladería con recompensa por sellos',
    merchant({ types: ['ice_cream_shop'], rewardMaxStamps: 8 }),
    u,
  ),
  recommend(
    'rw05',
    'rewards',
    'una panadería donde junte sellos y canjee en pocas visitas',
    merchant({ types: ['bakery'], rewardMaxStamps: 6 }),
    u,
  ),
  recommend(
    'rw06',
    'rewards',
    'comida rápida con recompensa de hasta 6 sellos',
    merchant({ types: ['fast_food'], rewardMaxStamps: 6 }),
    u,
  ),
  recommend(
    'rw07',
    'rewards',
    'una recompensa de entrada: con 4 sellos',
    merchant({ rewardMaxStamps: 4 }),
    u,
  ),
];

export const noveltyQuestions: readonly CoverageQuestion[] = [
  recommend('nv01', 'novelty', 'algo nuevo', merchant({ isNew: true })),
  recommend('nv02', 'novelty', 'un comercio recién agregado a Cartio', merchant({ isNew: true })),
  recommend(
    'nv03',
    'novelty',
    'una heladería nueva',
    merchant({ types: ['ice_cream_shop'], isNew: true }),
  ),
  recommend('nv04', 'novelty', 'una panadería nueva', merchant({ types: ['bakery'], isNew: true })),
  recommend(
    'nv05',
    'novelty',
    'un lugar nuevo de comida rápida',
    merchant({ types: ['fast_food'], isNew: true }),
  ),
  recommend(
    'nv06',
    'novelty',
    'quiero probar algo que todavía no tenga reseñas',
    merchant({ isNew: true }),
  ),
];

export const popularityQuestions: readonly CoverageQuestion[] = [
  recommend('pp01', 'popularity', 'lo más popular ahora', merchant({ minRecentReviews: 12 }), u),
  recommend('pp02', 'popularity', 'donde va más gente', merchant({ minRecentReviews: 10 }), u),
  recommend(
    'pp03',
    'popularity',
    'el café más concurrido',
    merchant({ types: ['cafe'], minRecentReviews: 8 }),
    u,
  ),
  recommend(
    'pp04',
    'popularity',
    'una heladería muy pedida',
    merchant({ types: ['ice_cream_shop'], minRecentReviews: 8 }),
    u,
  ),
  recommend(
    'pp05',
    'popularity',
    'un restaurante con mucho movimiento',
    merchant({ types: ['restaurant'], minRecentReviews: 10 }),
    u,
  ),
  recommend(
    'pp06',
    'popularity',
    'un lugar al que la gente siempre vuelve',
    merchant({ wouldReturnShare: 0.9 }),
    u,
  ),
  recommend(
    'pp07',
    'popularity',
    'donde casi todos quieren volver y tenga buen puntaje',
    merchant({ wouldReturnShare: 0.9, minScore: 4.4 }),
    u,
  ),
];

// Lugares con nombre, sin que la persona comparta su ubicación. Los puntos son fijos dentro del eval
// hasta que exista la tabla `places` (#325).
export const placeQuestions: readonly CoverageQuestion[] = [
  recommend(
    'pl01',
    'places',
    'algo en la costanera',
    merchant({ nearPlace: { location: COSTANERA, radiusMeters: 1_200 } }),
    u,
  ),
  recommend(
    'pl02',
    'places',
    'un café por el puerto',
    merchant({ types: ['cafe'], nearPlace: { location: PUERTO, radiusMeters: 1_000 } }),
    u,
  ),
  recommend(
    'pl03',
    'places',
    'un lugar sobre la peatonal Junín',
    merchant({ nearPlace: { location: PEATONAL, radiusMeters: 400 } }),
    u,
  ),
  recommend(
    'pl04',
    'places',
    'una heladería cerca de la plaza 25 de Mayo',
    merchant({ types: ['ice_cream_shop'], nearPlace: { location: PLAZA, radiusMeters: 1_800 } }),
    u,
  ),
  recommend(
    'pl05',
    'places',
    'un restaurante por el centro',
    merchant({ types: ['restaurant'], nearPlace: { location: PLAZA, radiusMeters: 1_000 } }),
    u,
  ),
  recommend(
    'pl06',
    'places',
    'una panadería cerca de la costanera',
    merchant({ types: ['bakery'], nearPlace: { location: COSTANERA, radiusMeters: 1_500 } }),
    u,
  ),
  recommend(
    'pl07',
    'places',
    'algo por la peatonal Junín que acepte tarjeta de crédito',
    merchant({
      paymentMethods: ['credit'],
      nearPlace: { location: PEATONAL, radiusMeters: 500 },
    }),
    u,
  ),
  recommend(
    'pl08',
    'places',
    'un restaurante frente a la costanera',
    merchant({ types: ['restaurant'], nearPlace: { location: COSTANERA, radiusMeters: 2_500 } }),
    u,
  ),
];
