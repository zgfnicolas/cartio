import { dish, merchant, recommend } from '../builders.ts';
import type { CoverageQuestion } from '../types.ts';

// Horarios (RN-40, RN-41: hora de negocio; el eval fija "ahora" en domingo 15:00), servicios y pagos.
export const hoursQuestions: readonly CoverageQuestion[] = [
  recommend('ho01', 'hours', 'algo abierto ahora', merchant({ openNow: true })),
  recommend(
    'ho02',
    'hours',
    'un lugar abierto el domingo a la noche',
    merchant({ at: { day: 0, time: '21:00' } }),
  ),
  recommend(
    'ho03',
    'hours',
    'un café abierto mañana a las 9',
    merchant({ types: ['cafe'], at: { day: 'tomorrow', time: '09:00' } }),
  ),
  recommend(
    'ho04',
    'hours',
    'una heladería abierta el sábado a la tarde',
    merchant({ types: ['ice_cream_shop'], at: { day: 6, time: '17:00' } }),
  ),
  recommend(
    'ho05',
    'hours',
    'una panadería abierta el lunes bien temprano',
    merchant({ types: ['bakery'], at: { day: 1, time: '07:30' } }),
  ),
  recommend('ho06', 'hours', 'algo para comer ahora mismo', dish({ openNow: true })),
];

export const servicesQuestions: readonly CoverageQuestion[] = [
  recommend('se01', 'services', 'un lugar con wifi', merchant({ services: ['wifi'] })),
  recommend('se02', 'services', 'con estacionamiento', merchant({ services: ['parking'] })),
  recommend('se03', 'services', 'que haga delivery', merchant({ services: ['delivery'] })),
  recommend(
    'se04',
    'services',
    'con mesas al aire libre',
    merchant({ services: ['outdoor_seating'] }),
  ),
  recommend('se05', 'services', 'un lugar accesible', merchant({ services: ['accessible'] })),
  recommend(
    'se06',
    'services',
    'con wifi y para llevar',
    merchant({ services: ['wifi', 'takeaway'] }),
  ),
];

export const paymentQuestions: readonly CoverageQuestion[] = [
  recommend(
    'pa01',
    'payment',
    'que acepte transferencia',
    merchant({ paymentMethods: ['transfer'] }),
  ),
  recommend(
    'pa02',
    'payment',
    'que acepten tarjeta de crédito',
    merchant({ paymentMethods: ['credit'] }),
  ),
  recommend('pa03', 'payment', 'que acepte efectivo', merchant({ paymentMethods: ['cash'] })),
  recommend(
    'pa04',
    'payment',
    'que acepte tarjeta de débito',
    merchant({ paymentMethods: ['debit'] }),
  ),
  recommend(
    'pa05',
    'payment',
    'con delivery y pago con débito',
    merchant({ services: ['delivery'], paymentMethods: ['debit'] }),
  ),
  recommend(
    'pa06',
    'payment',
    'un café con wifi que acepte crédito',
    merchant({ types: ['cafe'], services: ['wifi'], paymentMethods: ['credit'] }),
  ),
];
