import { dish, merchant, recommend } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// Puntaje del comercio (RN-14: se muestra desde 3 reseñas), categoría del plato y tipo de comercio.
export const scoreQuestions: readonly CoverageQuestion[] = [
  recommend(
    'sc01',
    'score',
    'un restaurante con puntaje de 4,5 o más',
    merchant({ types: ['restaurant'], minScore: 4.5 }),
  ),
  recommend(
    'sc02',
    'score',
    'una heladería de 4 estrellas o más',
    merchant({ types: ['ice_cream_shop'], minScore: 4 }),
  ),
  recommend(
    'sc03',
    'score',
    'comercios con puntaje de 4,5 para arriba',
    merchant({ minScore: 4.5 }),
  ),
  recommend(
    'sc04',
    'score',
    'una panadería bien puntuada, 4 o más',
    merchant({ types: ['bakery'], minScore: 4 }),
  ),
  recommend(
    'sc05',
    'score',
    'un café con puntaje mayor a 4,3',
    merchant({ types: ['cafe'], minScore: 4.4 }),
  ),
  recommend(
    'sc06',
    'score',
    'algo de comida rápida con buenas reseñas, 4 o más',
    merchant({ types: ['fast_food'], minScore: 4 }),
  ),
];

export const categoryQuestions: readonly CoverageQuestion[] = [
  recommend('ca01', 'category', 'algo de postres', dish({ categoryKeywords: ['postre'] })),
  recommend('ca02', 'category', 'quiero una bebida fría', dish({ categoryKeywords: ['bebida'] })),
  recommend('ca03', 'category', 'una hamburguesa', dish({ dishKeywords: ['hamburguesa'] })),
  recommend('ca04', 'category', 'un sándwich', dish({ categoryKeywords: ['sandwich'] })),
  recommend('ca05', 'category', 'facturas', dish({ categoryKeywords: ['factura'] })),
  recommend('ca06', 'category', 'algo de pastelería', dish({ categoryKeywords: ['pasteleria'] })),
  recommend('ca07', 'category', 'un plato de pasta', dish({ dishKeywords: ['pasta'] })),
];

export const typeQuestions: readonly CoverageQuestion[] = [
  recommend('ty01', 'type', 'una parrilla o un restaurante', merchant({ types: ['restaurant'] })),
  recommend('ty02', 'type', 'una heladería', merchant({ types: ['ice_cream_shop'] })),
  recommend('ty03', 'type', 'una panadería', merchant({ types: ['bakery'] })),
  recommend('ty04', 'type', 'un lugar de comida rápida', merchant({ types: ['fast_food'] })),
  recommend('ty05', 'type', 'una cafetería', merchant({ types: ['cafe'] })),
  recommend(
    'ty06',
    'type',
    'una cafetería o una panadería',
    merchant({ types: ['cafe', 'bakery'] }),
  ),
];
