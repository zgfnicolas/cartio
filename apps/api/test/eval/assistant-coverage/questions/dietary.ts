import { dish, recommend } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// Etiquetas de dieta del plato. El asistente actual no filtra por ellas (solo por parecido de texto):
// se miden igual y la línea de base las informa aparte (`supportedToday: false`).
const unsupported = { supportedToday: false } as const;

export const dietaryQuestions: readonly CoverageQuestion[] = [
  recommend('di01', 'dietary', 'algo vegano', dish({ dietary: ['vegan'] }), unsupported),
  recommend(
    'di02',
    'dietary',
    'opciones sin TACC',
    dish({ dietary: ['gluten_free'] }),
    unsupported,
  ),
  recommend(
    'di03',
    'dietary',
    'un plato vegetariano',
    dish({ dietary: ['vegetarian'] }),
    unsupported,
  ),
  recommend(
    'di04',
    'dietary',
    'algo sin lactosa',
    dish({ dietary: ['lactose_free'] }),
    unsupported,
  ),
  recommend(
    'di05',
    'dietary',
    'soy celíaco, ¿qué puedo comer?',
    dish({ dietary: ['gluten_free'] }),
    unsupported,
  ),
  recommend(
    'di06',
    'dietary',
    'algo vegano y barato, menos de $5.000',
    dish({ dietary: ['vegan'], maxPriceCents: 500_000 }),
    unsupported,
  ),
  recommend(
    'di07',
    'dietary',
    'algo sin gluten en una panadería',
    dish({ dietary: ['gluten_free'], types: ['bakery'] }),
    unsupported,
  ),
];
