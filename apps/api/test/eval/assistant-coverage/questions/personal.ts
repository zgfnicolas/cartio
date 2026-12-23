import { dish, merchant, recommend } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// Datos del propio cliente de demo (#334, RN-06, RN-24, RN-30): favoritos y comercios donde tiene
// sellos vigentes. El asistente anterior no los veía: se miden igual y la línea de base los informa aparte.
const unsupported = { supportedToday: false } as const;

export const personalQuestions: readonly CoverageQuestion[] = [
  recommend(
    'pe01',
    'personal',
    'mis comercios favoritos',
    merchant({ personal: 'mine' }),
    unsupported,
  ),
  recommend(
    'pe02',
    'personal',
    'cafeterías entre mis favoritos',
    merchant({ personal: 'mine', types: ['cafe'] }),
    unsupported,
  ),
  recommend(
    'pe03',
    'personal',
    'algo vegano en mis favoritos',
    dish({ personal: 'mine', dietary: ['vegan'] }),
    unsupported,
  ),
  recommend(
    'pe04',
    'personal',
    '¿en qué comercios tengo sellos?',
    merchant({ personal: 'with_stamps' }),
    unsupported,
  ),
  recommend(
    'pe05',
    'personal',
    '¿dónde me falta poco para una recompensa?',
    merchant({ personal: 'with_stamps', hasReward: true }),
    unsupported,
  ),
  recommend(
    'pe06',
    'personal',
    'mis lugares abiertos ahora',
    merchant({ personal: 'mine', openNow: true }),
    unsupported,
  ),
  recommend(
    'pe07',
    'personal',
    '¿qué sellos se me vencen?',
    merchant({ personal: 'expiring_stamps' }),
    unsupported,
  ),
];
