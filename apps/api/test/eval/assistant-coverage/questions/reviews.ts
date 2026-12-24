import { merchant, recommend } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// Lo que cuentan las reseñas: aspectos, etiquetas, ocasión, momento, espera y gasto por persona.
// El asistente actual solo lee el texto de las reseñas (búsqueda por significado y palabras): no filtra
// por estos datos estructurados, así que la línea de base los informa aparte.
const u = { supportedToday: false } as const;

export const aspectQuestions: readonly CoverageQuestion[] = [
  recommend(
    'as01',
    'review_aspects',
    'un lugar con muy buena atención',
    merchant({ aspect: { name: 'service', min: 4.4 } }),
    u,
  ),
  recommend(
    'as02',
    'review_aspects',
    'donde la comida sea riquísima',
    merchant({ aspect: { name: 'food', min: 4.4 } }),
    u,
  ),
  recommend(
    'as03',
    'review_aspects',
    'quiero un lugar muy limpio',
    merchant({ aspect: { name: 'cleanliness', min: 4.4 } }),
    u,
  ),
  recommend(
    'as04',
    'review_aspects',
    'un lugar con lindo ambiente',
    merchant({ aspect: { name: 'ambience', min: 4.2 } }),
    u,
  ),
  recommend(
    'as05',
    'review_aspects',
    'que valga lo que cuesta',
    merchant({ aspect: { name: 'valueForMoney', min: 4.4 } }),
    u,
  ),
  recommend(
    'as06',
    'review_aspects',
    'un restaurante con buena atención',
    merchant({ types: ['restaurant'], aspect: { name: 'service', min: 4.2 } }),
    u,
  ),
  recommend(
    'as07',
    'review_aspects',
    'una heladería muy limpia',
    merchant({ types: ['ice_cream_shop'], aspect: { name: 'cleanliness', min: 4 } }),
    u,
  ),
  recommend(
    'as08',
    'review_aspects',
    'donde mejor se come, según las reseñas',
    merchant({ aspect: { name: 'food', min: 4.6 } }),
    { ...u, rank: { by: 'score' } },
  ),
  recommend(
    'as09',
    'review_aspects',
    'un café con muy buena atención',
    merchant({ types: ['cafe'], aspect: { name: 'service', min: 4.2 } }),
    u,
  ),
];

export const tagQuestions: readonly CoverageQuestion[] = [
  recommend(
    'tg01',
    'review_tags',
    'donde te atiendan con amabilidad',
    merchant({ reviewTag: { value: 'friendly_staff', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'tg02',
    'review_tags',
    'con porciones generosas',
    merchant({ reviewTag: { value: 'generous_portions', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'tg03',
    'review_tags',
    'que sea rápido',
    merchant({ reviewTag: { value: 'fast', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'tg04',
    'review_tags',
    'bueno, bonito y barato: con buena relación precio-calidad',
    merchant({ reviewTag: { value: 'good_value', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'tg05',
    'review_tags',
    'para ir con chicos',
    merchant({ reviewTag: { value: 'family_friendly', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'tg06',
    'review_tags',
    'un lugar para trabajar con la compu',
    merchant({ reviewTag: { value: 'work_friendly', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'tg07',
    'review_tags',
    'un lugar con ambiente agradable',
    merchant({ reviewTag: { value: 'nice_ambience', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'tg08',
    'review_tags',
    'un café donde se pueda trabajar',
    merchant({ types: ['cafe'], reviewTag: { value: 'work_friendly', minShare: 0.2 } }),
    u,
  ),
];

export const occasionQuestions: readonly CoverageQuestion[] = [
  recommend(
    'oc01',
    'occasion',
    'para una cita',
    merchant({ occasion: { value: 'couple', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'oc02',
    'occasion',
    'para ir en familia',
    merchant({ occasion: { value: 'family', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'oc03',
    'occasion',
    'para juntarme con amigos',
    merchant({ occasion: { value: 'friends', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'oc04',
    'occasion',
    'para ir solo',
    merchant({ occasion: { value: 'solo', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'oc05',
    'occasion',
    'para una reunión de trabajo',
    merchant({ occasion: { value: 'work', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'oc06',
    'occasion',
    'un restaurante para una cena en pareja',
    merchant({ types: ['restaurant'], occasion: { value: 'couple', minShare: 0.2 } }),
    u,
  ),
  recommend(
    'oc07',
    'occasion',
    'una salida con los chicos que sea barata',
    merchant({ priceRanges: [1, 2], occasion: { value: 'family', minShare: 0.2 } }),
    u,
  ),
  recommend(
    'oc08',
    'occasion',
    'para ir solo a tomar un café',
    merchant({ types: ['cafe'], occasion: { value: 'solo', minShare: 0.2 } }),
    u,
  ),
];

export const mealTimeQuestions: readonly CoverageQuestion[] = [
  recommend(
    'ml01',
    'meal_time',
    'para desayunar',
    merchant({ mealTime: { value: 'breakfast', minShare: 0.5 } }),
    u,
  ),
  recommend(
    'ml02',
    'meal_time',
    'para almorzar',
    merchant({ mealTime: { value: 'lunch', minShare: 0.5 } }),
    u,
  ),
  recommend(
    'ml03',
    'meal_time',
    'para merendar',
    merchant({ mealTime: { value: 'afternoon_snack', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'ml04',
    'meal_time',
    'para una cena tranquila',
    merchant({ mealTime: { value: 'dinner', minShare: 0.5 } }),
    u,
  ),
  recommend(
    'ml05',
    'meal_time',
    'algo para comer bien tarde a la noche',
    merchant({ mealTime: { value: 'late_night', minShare: 0.2 } }),
    u,
  ),
  recommend(
    'ml06',
    'meal_time',
    'un café para desayunar',
    merchant({ types: ['cafe'], mealTime: { value: 'breakfast', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'se07',
    'services',
    'un lugar donde el delivery ande bien',
    merchant({ serviceMode: { value: 'delivery', minShare: 0.4 } }),
    u,
  ),
  recommend(
    'ml08',
    'meal_time',
    'una panadería para la merienda',
    merchant({ types: ['bakery'], mealTime: { value: 'afternoon_snack', minShare: 0.3 } }),
    u,
  ),
  recommend(
    'ml09',
    'meal_time',
    'un restaurante para el almuerzo del domingo',
    merchant({
      types: ['restaurant'],
      at: { day: 0, time: '13:00' },
      mealTime: { value: 'lunch', minShare: 0.5 },
    }),
    u,
  ),
];

export const waitQuestions: readonly CoverageQuestion[] = [
  recommend(
    'wt01',
    'wait',
    'que atiendan rápido, tengo poco tiempo',
    merchant({ wait: { within: ['under_10'], minShare: 0.5 } }),
    u,
  ),
  recommend(
    'wt02',
    'wait',
    'sin esperar más de 20 minutos',
    merchant({ wait: { within: ['under_10', 'from_10_to_20'], minShare: 0.7 } }),
    u,
  ),
  recommend(
    'wt03',
    'wait',
    'un café donde no haya que esperar',
    merchant({ types: ['cafe'], wait: { within: ['under_10'], minShare: 0.5 } }),
    u,
  ),
  recommend(
    'wt04',
    'wait',
    'tengo 15 minutos para almorzar',
    merchant({ wait: { within: ['under_10'], minShare: 0.3 } }),
    u,
  ),
  recommend(
    'wt05',
    'wait',
    'un restaurante sin demoras',
    merchant({
      types: ['restaurant'],
      wait: { within: ['under_10', 'from_10_to_20'], minShare: 0.8 },
    }),
    u,
  ),
  recommend(
    'wt06',
    'wait',
    'comida rápida sin esperar',
    merchant({ types: ['fast_food'], wait: { within: ['under_10'], minShare: 0.4 } }),
    u,
  ),
  recommend(
    'wt07',
    'wait',
    'una panadería donde despachen rápido',
    merchant({ types: ['bakery'], wait: { within: ['under_10'], minShare: 0.4 } }),
    u,
  ),
];

export const spendQuestions: readonly CoverageQuestion[] = [
  recommend(
    'sd01',
    'spend',
    'comer por menos de $8.000 por persona',
    merchant({ maxSpendPerPersonCents: 800_000 }),
    u,
  ),
  recommend(
    'sd02',
    'spend',
    'gastar hasta $5.000 por persona',
    merchant({ maxSpendPerPersonCents: 500_000 }),
    u,
  ),
  recommend(
    'sd03',
    'spend',
    'una salida de hasta $12.000 por cabeza',
    merchant({ maxSpendPerPersonCents: 1_200_000 }),
    u,
  ),
  recommend(
    'sd04',
    'spend',
    'somos 4 y tenemos 40 lucas en total',
    merchant({ maxSpendPerPersonCents: 1_000_000 }),
    u,
  ),
  recommend(
    'sd05',
    'spend',
    'un restaurante de hasta $15.000 por persona',
    merchant({ types: ['restaurant'], maxSpendPerPersonCents: 1_500_000 }),
    u,
  ),
  recommend(
    'sd06',
    'spend',
    'gastar poco por persona y volver contento',
    merchant({ maxSpendPerPersonCents: 800_000, wouldReturnShare: 0.9 }),
    u,
  ),
  recommend(
    'sd07',
    'spend',
    'un café barato, hasta $5.000 por persona',
    merchant({ types: ['cafe'], maxSpendPerPersonCents: 500_000 }),
    u,
  ),
];
