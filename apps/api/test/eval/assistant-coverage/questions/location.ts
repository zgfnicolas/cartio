import { abstain, COSTANERA, merchant, PLAZA, recommend, dish } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// "Cerca mío" con permiso de ubicación: un punto céntrico (la Plaza 25 de Mayo) y uno en la Costanera.
export const locationQuestions: readonly CoverageQuestion[] = [
  recommend(
    'lo01',
    'location',
    'un café cerca mío',
    merchant({ types: ['cafe'], withinMeters: 2_000 }),
    { userLocation: PLAZA, rank: { by: 'distance' } },
  ),
  recommend(
    'lo02',
    'location',
    'una heladería cerca',
    merchant({ types: ['ice_cream_shop'], withinMeters: 2_500 }),
    { userLocation: PLAZA, rank: { by: 'distance' } },
  ),
  recommend('lo03', 'location', 'qué hay para comer cerca mío', dish({ withinMeters: 800 }), {
    userLocation: PLAZA,
    rank: { by: 'distance' },
  }),
  recommend(
    'lo04',
    'location',
    'una panadería a menos de 2 kilómetros',
    merchant({ types: ['bakery'], withinMeters: 2_000 }),
    { userLocation: PLAZA },
  ),
  recommend(
    'lo05',
    'location',
    'un restaurante a menos de 1 kilómetro',
    merchant({ types: ['restaurant'], withinMeters: 1_000 }),
    { userLocation: PLAZA },
  ),
  recommend(
    'lo06',
    'location',
    'estoy en la costanera, ¿dónde tomo algo cerca?',
    merchant({ withinMeters: 1_500 }),
    { userLocation: COSTANERA, rank: { by: 'distance' } },
  ),
  abstain('lo07', 'location', 'un café cerca mío'),
];
