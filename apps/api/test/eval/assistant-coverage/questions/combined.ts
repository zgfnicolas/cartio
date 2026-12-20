import { COSTANERA, dish, merchant, PLAZA, recommend } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// Preguntas que cruzan de 2 a 4 variables, con negaciones y superlativos.
export const combinedQuestions: readonly CoverageQuestion[] = [
  recommend(
    'cb01',
    'combined',
    'un café con wifi abierto ahora que acepte tarjeta de crédito',
    merchant({ types: ['cafe'], services: ['wifi'], openNow: true, paymentMethods: ['credit'] }),
  ),
  recommend(
    'cb02',
    'combined',
    'un restaurante barato con delivery',
    merchant({ types: ['restaurant'], priceRanges: [1, 2], services: ['delivery'] }),
  ),
  recommend(
    'cb03',
    'combined',
    'algo vegano y barato abierto ahora',
    dish({ dietary: ['vegan'], maxPriceCents: 600_000, openNow: true }),
    { supportedToday: false },
  ),
  recommend(
    'cb04',
    'combined',
    'una pizza por menos de $10.000 en un lugar con delivery',
    dish({ dishKeywords: ['pizza'], maxPriceCents: 1_000_000, services: ['delivery'] }),
  ),
  recommend(
    'cb05',
    'combined',
    'una panadería con 4 o más de puntaje que acepte transferencia',
    merchant({ types: ['bakery'], minScore: 4, paymentMethods: ['transfer'] }),
  ),
  recommend(
    'cb06',
    'combined',
    'algo sin gluten cerca mío, abierto ahora, por menos de $8.000',
    dish({ dietary: ['gluten_free'], openNow: true, maxPriceCents: 800_000, withinMeters: 2_000 }),
    { userLocation: PLAZA, supportedToday: false },
  ),
  recommend(
    'cb07',
    'combined',
    'estoy en la costanera: una heladería abierta que haga delivery',
    merchant({ types: ['ice_cream_shop'], openNow: true, services: ['delivery'] }),
    { userLocation: COSTANERA, rank: { by: 'distance' } },
  ),
];

export const negationQuestions: readonly CoverageQuestion[] = [
  recommend('ng01', 'negation', 'quiero comer algo pero que no sea helado', dish({}), {
    exclude: { dishKeywords: ['helado'] },
  }),
  recommend('ng02', 'negation', 'un lugar para ir, menos una heladería', merchant({}), {
    exclude: { types: ['ice_cream_shop'] },
  }),
  recommend('ng03', 'negation', 'comida sin picante', dish({}), {
    exclude: { dietary: ['spicy'] },
  }),
  recommend(
    'ng04',
    'negation',
    'un postre que no sea helado',
    dish({ categoryKeywords: ['postre'] }),
    { exclude: { dishKeywords: ['helado'] } },
  ),
  recommend(
    'ng05',
    'negation',
    'algo sin gluten y sin picante',
    dish({ dietary: ['gluten_free'] }),
    { exclude: { dietary: ['spicy'] }, supportedToday: false },
  ),
  recommend(
    'ng06',
    'negation',
    'un lugar de comida rápida que no sea de hamburguesas',
    merchant({ types: ['fast_food'] }),
    { exclude: { dishKeywords: ['hamburguesa'] } },
  ),
];

export const superlativeQuestions: readonly CoverageQuestion[] = [
  recommend('sp01', 'superlative', 'el helado más barato', dish({ dishKeywords: ['helado'] }), {
    rank: { by: 'price_asc' },
  }),
  recommend('sp02', 'superlative', 'el plato más caro que haya', dish({}), {
    rank: { by: 'price_desc' },
  }),
  recommend('sp03', 'superlative', 'la pizza mejor puntuada', dish({ dishKeywords: ['pizza'] }), {
    rank: { by: 'score' },
  }),
  recommend('sp04', 'superlative', 'el café más cercano', merchant({ types: ['cafe'] }), {
    userLocation: PLAZA,
    rank: { by: 'distance' },
  }),
  recommend('sp05', 'superlative', 'la milanesa más barata', dish({ dishKeywords: ['milanesa'] }), {
    rank: { by: 'price_asc' },
  }),
  recommend(
    'sp06',
    'superlative',
    'el restaurante mejor puntuado',
    merchant({ types: ['restaurant'] }),
    { rank: { by: 'score' } },
  ),
  recommend(
    'sp07',
    'superlative',
    'la heladería más cercana',
    merchant({ types: ['ice_cream_shop'] }),
    { userLocation: PLAZA, rank: { by: 'distance' } },
  ),
];
