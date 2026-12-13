// Comercios del seed de demo (#104). Los nombres, descripciones y datos son **ficticios**; las
// direcciones y coordenadas son reales de Corrientes capital, verificadas con OpenStreetMap
// (Nominatim) el 2026-12-13. Así "Cerca tuyo", el mapa y la geocerca (RN-04) funcionan sin
// inventar reseñas sobre negocios que existen. Sin teléfonos ni redes: un número o una cuenta
// inventados podrían ser de alguien.

export type MerchantTypeSlug = 'restaurant' | 'cafe' | 'ice_cream_shop' | 'fast_food' | 'bakery';
export type MerchantService =
  'takeaway' | 'delivery' | 'wifi' | 'outdoor_seating' | 'accessible' | 'parking';
export type PaymentMethod = 'cash' | 'debit' | 'credit' | 'transfer';

/** Franjas por grupo de días (0 = domingo). `closes` menor que `opens` cruza la medianoche. */
export interface HoursRule {
  days: readonly number[];
  slots: readonly (readonly [opens: string, closes: string])[];
}

export interface RewardSeed {
  name: string;
  description?: string;
  stampCost: number;
  /** Clave del plato en la plantilla de menú del comercio (`menus.ts`). */
  itemKey: string;
}

export interface MerchantSeed {
  /** También es el slug. */
  key: string;
  name: string;
  type: MerchantTypeSlug;
  description: string;
  address: string;
  /** Coordenadas WGS 84; en la base van como (lon, lat). */
  location: { lat: number; lon: number };
  priceRange: 1 | 2 | 3 | 4;
  services: readonly MerchantService[];
  paymentMethods: readonly PaymentMethod[];
  hours: readonly HoursRule[];
  /** Vencimiento de los sellos (RN-06, 30 a 365 días). */
  expirationDays: number;
  /** Plantilla de `menus.ts`. */
  menu: string;
  rewards: readonly RewardSeed[];
  /** Foto de portada en `assets/covers/`. */
  cover: string;
  /** Puntaje medio hacia el que se sesgan las reseñas (1 a 5). */
  quality: number;
  /** Peso relativo de visitas frente a los demás comercios. */
  popularity: number;
  /** Días desde que se sumó a Cartio: los recientes salen como "Nuevo" (RN-14). */
  joinedDaysAgo: number;
  owner: string;
  staff: readonly string[];
}

/** Lugar de la presentación: Devlights, Junín 1250 (Nominatim). */
export const DEMO_VENUE = { lat: -27.4678142, lon: -58.8350051, address: 'Junín 1250' } as const;

/** Comercios del guion (`docs/demo-script.md`). */
export const DEMO_MERCHANT_A = 'cafe-aurora';
export const DEMO_MERCHANT_B = 'parrilla-el-fogon';

const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6] as const;
const MON_SAT = [1, 2, 3, 4, 5, 6] as const;
const TUE_SUN = [0, 2, 3, 4, 5, 6] as const;
const ALL_DAY = [['00:00', '00:00']] as const;

const ALL_PAYMENTS = ['cash', 'debit', 'credit', 'transfer'] as const;

export const merchants: readonly MerchantSeed[] = [
  // ── Restaurantes ─────────────────────────────────────────────────────────────
  {
    key: 'parrilla-el-fogon',
    name: 'Parrilla El Fogón',
    type: 'restaurant',
    description:
      'Parrilla de barrio en plena peatonal Junín. Asado de tira, vacío y achuras a la leña de quebracho, con mandioca frita y ensaladas de estación. Abierta las 24 horas para el que sale tarde.',
    address: 'Junín 1290',
    location: { lat: -27.4678559, lon: -58.8345754 },
    priceRange: 3,
    services: ['takeaway', 'delivery', 'wifi', 'accessible'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: ALL_WEEK, slots: ALL_DAY }],
    expirationDays: 180,
    menu: 'parrilla',
    rewards: [
      { name: 'Provoleta de regalo', stampCost: 6, itemKey: 'provoleta' },
      {
        name: 'Asado de tira para uno',
        description: 'Una porción de asado de tira con guarnición.',
        stampCost: 12,
        itemKey: 'asado-de-tira',
      },
    ],
    cover: 'parrilla-brasas',
    quality: 4.6,
    popularity: 1.6,
    joinedDaysAgo: 400,
    owner: 'diego-benitez',
    staff: ['bruno-acosta', 'lucas-romero'],
  },
  {
    key: 'la-cocina-de-dona-chela',
    name: 'La Cocina de Doña Chela',
    type: 'restaurant',
    description:
      'Cocina correntina de olla y horno de barro: chipá guazú, sopa paraguaya, mbaipy y guiso de mandioca. Porciones de abuela y tereré con yuyos para acompañar.',
    address: 'Catamarca 900',
    location: { lat: -27.4680034, lon: -58.8331675 },
    priceRange: 2,
    services: ['takeaway', 'outdoor_seating', 'accessible'],
    paymentMethods: ['cash', 'debit', 'transfer'],
    hours: [
      {
        days: MON_SAT,
        slots: [
          ['11:30', '15:30'],
          ['20:00', '23:30'],
        ],
      },
      { days: [0], slots: [['11:30', '16:00']] },
    ],
    expirationDays: 180,
    menu: 'regional',
    rewards: [{ name: 'Chipá guazú de regalo', stampCost: 8, itemKey: 'chipa-guazu' }],
    cover: 'regional-mesa',
    quality: 4.4,
    popularity: 1.2,
    joinedDaysAgo: 380,
    owner: 'graciela-ojeda',
    staff: [],
  },
  {
    key: 'trattoria-del-rio',
    name: 'Trattoria del Río',
    type: 'restaurant',
    description:
      'Pastas frescas amasadas todos los días: sorrentinos de surubí, ñoquis de mandioca y lasaña de la casa. Vinos por copa y postres caseros.',
    address: 'San Juan 1150',
    location: { lat: -27.4703401, lon: -58.8371091 },
    priceRange: 3,
    services: ['takeaway', 'delivery', 'wifi'],
    paymentMethods: ALL_PAYMENTS,
    hours: [
      {
        days: TUE_SUN,
        slots: [
          ['12:00', '15:00'],
          ['20:30', '00:30'],
        ],
      },
    ],
    expirationDays: 180,
    menu: 'pastas',
    rewards: [{ name: 'Postre de la casa', stampCost: 5, itemKey: 'tiramisu' }],
    cover: 'pastas-mesa',
    quality: 4.1,
    popularity: 1,
    joinedDaysAgo: 350,
    owner: 'marcelo-gauna',
    staff: ['sofia-maidana'],
  },
  {
    key: 'pizzeria-horno-de-barro',
    name: 'Pizzería Horno de Barro',
    type: 'restaurant',
    description:
      'Pizzas a la piedra y fainá en horno de barro. Media masa, bordes crocantes y muzzarella abundante, como en la pizzería de siempre.',
    address: 'Belgrano 1400',
    location: { lat: -27.4724621, lon: -58.8335158 },
    priceRange: 2,
    services: ['takeaway', 'delivery', 'wifi', 'accessible'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: ALL_WEEK, slots: [['19:30', '01:00']] }],
    expirationDays: 90,
    menu: 'pizzeria',
    rewards: [
      { name: 'Fainá de regalo', stampCost: 4, itemKey: 'faina' },
      { name: 'Muzzarella grande', stampCost: 10, itemKey: 'pizza-muzzarella' },
    ],
    cover: 'pizza-horno',
    quality: 3.9,
    popularity: 1.3,
    joinedDaysAgo: 330,
    owner: 'marcelo-gauna',
    staff: [],
  },
  {
    key: 'sushi-parana',
    name: 'Sushi Paraná',
    type: 'restaurant',
    description:
      'Barra de sushi con pescados de mar y de río: rolls de salmón, piezas de dorado curado y opciones veganas. Ambiente tranquilo para ir en pareja.',
    address: 'Hipólito Yrigoyen 1500',
    location: { lat: -27.4691478, lon: -58.8318877 },
    priceRange: 4,
    services: ['takeaway', 'delivery', 'wifi'],
    paymentMethods: ['debit', 'credit', 'transfer'],
    hours: [{ days: TUE_SUN, slots: [['20:00', '00:30']] }],
    expirationDays: 365,
    menu: 'sushi',
    rewards: [{ name: 'Seis piezas de regalo', stampCost: 8, itemKey: 'roll-philadelphia' }],
    cover: 'sushi-barra',
    quality: 4.3,
    popularity: 0.8,
    joinedDaysAgo: 300,
    owner: 'valeria-sosa',
    staff: ['camila-duarte'],
  },
  {
    key: 'bodegon-el-surubi',
    name: 'Bodegón El Surubí',
    type: 'restaurant',
    description:
      'Pescados del Paraná frente al río: surubí a la parrilla, milanesa de dorado y chupín. Mesas afuera para ver el atardecer en la Costanera.',
    address: 'Av. Costanera General San Martín s/n',
    // La Costanera no tiene numeración en OpenStreetMap: punto sobre la avenida.
    location: { lat: -27.4663298, lon: -58.8495211 },
    priceRange: 3,
    services: ['outdoor_seating', 'parking', 'accessible'],
    paymentMethods: ['cash', 'debit', 'credit'],
    hours: [
      {
        days: ALL_WEEK,
        slots: [
          ['12:00', '15:30'],
          ['20:00', '00:00'],
        ],
      },
    ],
    expirationDays: 180,
    menu: 'river_fish',
    rewards: [{ name: 'Mandioca frita de regalo', stampCost: 5, itemKey: 'mandioca-frita' }],
    cover: 'pescado-rio',
    quality: 3.6,
    popularity: 1,
    joinedDaysAgo: 360,
    owner: 'hector-fernandez',
    staff: ['lucas-romero'],
  },

  // ── Cafeterías ───────────────────────────────────────────────────────────────
  {
    key: 'cafe-aurora',
    name: 'Café Aurora',
    type: 'cafe',
    description:
      'Café de especialidad a media cuadra de la peatonal. Tostamos en el local, hacemos medialunas de manteca y chipá a toda hora. Abierto las 24 horas, con enchufes y wifi.',
    address: 'Junín 1180',
    location: { lat: -27.4677308, lon: -58.8358789 },
    priceRange: 2,
    services: ['takeaway', 'wifi', 'accessible', 'outdoor_seating'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: ALL_WEEK, slots: ALL_DAY }],
    expirationDays: 180,
    menu: 'cafe_specialty',
    rewards: [
      {
        name: 'Café de regalo',
        description: 'Un café de especialidad, del tamaño que quieras.',
        stampCost: 10,
        itemKey: 'flat-white',
      },
      { name: 'Medialuna con el café', stampCost: 4, itemKey: 'medialuna-manteca' },
    ],
    cover: 'cafe-barra',
    quality: 4.5,
    popularity: 1.7,
    joinedDaysAgo: 420,
    owner: 'carla-medina',
    staff: ['bruno-acosta', 'sofia-maidana'],
  },
  {
    key: 'tostado-cafe-de-especialidad',
    name: 'Tostado Café de Especialidad',
    type: 'cafe',
    description:
      'Barra chica, métodos de filtrado y granos de origen rotativos. Pastelería vegana y opciones sin TACC todos los días.',
    address: 'Mendoza 850',
    location: { lat: -27.4671316, lon: -58.835613 },
    priceRange: 2,
    services: ['takeaway', 'wifi'],
    paymentMethods: ['debit', 'credit', 'transfer'],
    hours: [
      { days: MON_SAT, slots: [['08:00', '20:00']] },
      { days: [0], slots: [['09:00', '13:00']] },
    ],
    expirationDays: 365,
    menu: 'cafe_specialty',
    rewards: [{ name: 'Filtrado de regalo', stampCost: 8, itemKey: 'v60' }],
    cover: 'cafe-filtrado',
    quality: 4.7,
    popularity: 1.1,
    joinedDaysAgo: 310,
    owner: 'valeria-sosa',
    staff: [],
  },
  {
    key: 'confiteria-la-perla',
    name: 'Confitería La Perla',
    type: 'cafe',
    description:
      'La confitería de toda la vida en el centro: café con leche en taza grande, tostados de jamón y queso, licuados y tortas de la casa. Diarios para leer en la mesa.',
    address: '9 de Julio 1100',
    location: { lat: -27.4665209, lon: -58.8365963 },
    priceRange: 2,
    services: ['takeaway', 'wifi', 'accessible'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: ALL_WEEK, slots: [['07:00', '23:00']] }],
    expirationDays: 180,
    menu: 'cafe_classic',
    rewards: [{ name: 'Café con leche de regalo', stampCost: 10, itemKey: 'cafe-con-leche' }],
    cover: 'confiteria-salon',
    quality: 4,
    popularity: 1.3,
    joinedDaysAgo: 390,
    owner: 'hector-fernandez',
    staff: ['martina-cabral'],
  },
  {
    key: 'mate-y-medialuna',
    name: 'Mate y Medialuna',
    type: 'cafe',
    description:
      'Desayunos y meriendas a precio de estudiante: mate cocido, medialunas, chipá y tostadas. A dos cuadras de la plaza 25 de Mayo.',
    address: 'San Martín 1300',
    location: { lat: -27.4700576, lon: -58.834587 },
    priceRange: 1,
    services: ['takeaway', 'wifi'],
    paymentMethods: ['cash', 'debit', 'transfer'],
    hours: [
      {
        days: MON_SAT,
        slots: [
          ['07:00', '12:30'],
          ['16:00', '21:00'],
        ],
      },
    ],
    expirationDays: 90,
    menu: 'cafe_classic',
    rewards: [{ name: 'Merienda de regalo', stampCost: 8, itemKey: 'mate-cocido' }],
    cover: 'cafe-mate',
    quality: 4.2,
    popularity: 1.4,
    joinedDaysAgo: 280,
    owner: 'carla-medina',
    staff: [],
  },
  {
    key: 'casa-lapacho-brunch',
    name: 'Casa Lapacho Brunch',
    type: 'cafe',
    description:
      'Brunch todo el día en una casona con patio y lapachos: tostadas de masa madre, huevos revueltos, bowls de frutas y jugos exprimidos.',
    address: 'Carlos Pellegrini 1300',
    location: { lat: -27.4656157, lon: -58.834071 },
    priceRange: 3,
    services: ['wifi', 'outdoor_seating', 'accessible'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: TUE_SUN, slots: [['09:00', '18:00']] }],
    expirationDays: 180,
    menu: 'brunch',
    rewards: [{ name: 'Jugo exprimido de regalo', stampCost: 6, itemKey: 'jugo-naranja' }],
    cover: 'brunch-patio',
    quality: 4.4,
    popularity: 1,
    joinedDaysAgo: 260,
    owner: 'agustina-vallejos',
    staff: [],
  },
  {
    key: 'cafe-del-puerto',
    name: 'Café del Puerto',
    type: 'cafe',
    description:
      'Café al paso cerca del río, con mesas en la vereda. Café, tostados y gaseosas para la previa de la Costanera.',
    address: 'La Rioja 600',
    location: { lat: -27.4641582, lon: -58.8378013 },
    priceRange: 2,
    services: ['takeaway', 'outdoor_seating'],
    paymentMethods: ['cash', 'debit'],
    hours: [{ days: ALL_WEEK, slots: [['08:00', '22:00']] }],
    expirationDays: 90,
    menu: 'cafe_classic',
    rewards: [{ name: 'Café chico de regalo', stampCost: 10, itemKey: 'cafe-chico' }],
    cover: 'cafe-vereda',
    quality: 3.3,
    popularity: 0.9,
    joinedDaysAgo: 240,
    owner: 'ramiro-aguirre',
    staff: [],
  },

  // ── Heladerías ───────────────────────────────────────────────────────────────
  {
    key: 'heladeria-costanera',
    name: 'Heladería Costanera',
    type: 'ice_cream_shop',
    description:
      'Helado artesanal a una cuadra de la Costanera. Dulce de leche granizado, sambayón y sabores de frutas del litoral: mburucuyá, pomelo y mango.',
    address: 'Fray José de la Quintana 600',
    location: { lat: -27.4625868, lon: -58.8425818 },
    priceRange: 2,
    services: ['takeaway', 'delivery', 'outdoor_seating'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: ALL_WEEK, slots: [['13:00', '01:00']] }],
    expirationDays: 180,
    menu: 'ice_cream',
    rewards: [
      { name: 'Cucurucho de regalo', stampCost: 6, itemKey: 'cucurucho' },
      { name: 'Cuarto de kilo de regalo', stampCost: 10, itemKey: 'cuarto-kilo' },
    ],
    cover: 'helado-vitrina',
    quality: 4.5,
    popularity: 1.4,
    joinedDaysAgo: 370,
    owner: 'ramiro-aguirre',
    staff: ['martina-cabral'],
  },
  {
    key: 'helados-yasi',
    name: 'Helados Yasí',
    type: 'ice_cream_shop',
    description:
      'Yasí es luna en guaraní: heladería de noche sobre Junín, con sabores de autor como chipá con queso, tereré de menta y limón y dulce de mamón.',
    address: 'Junín 1050',
    location: { lat: -27.4675959, lon: -58.8374231 },
    priceRange: 2,
    services: ['takeaway', 'delivery'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: ALL_WEEK, slots: [['15:00', '02:00']] }],
    expirationDays: 180,
    menu: 'ice_cream',
    rewards: [{ name: 'Cucurucho doble de regalo', stampCost: 7, itemKey: 'cucurucho' }],
    cover: 'helado-cucurucho',
    quality: 4.3,
    popularity: 1.2,
    joinedDaysAgo: 300,
    owner: 'agustina-vallejos',
    staff: [],
  },
  {
    key: 'gelato-litoral',
    name: 'Gelato Litoral',
    type: 'ice_cream_shop',
    description:
      'Gelato italiano de bajo aire, en tachos de acero y a la vista. Pistacho, stracciatella y sorbetes sin lactosa.',
    address: 'Córdoba 1000',
    location: { lat: -27.4689324, lon: -58.8346235 },
    priceRange: 3,
    services: ['takeaway', 'wifi', 'accessible'],
    paymentMethods: ['debit', 'credit', 'transfer'],
    hours: [{ days: TUE_SUN, slots: [['14:00', '00:00']] }],
    expirationDays: 365,
    menu: 'ice_cream',
    rewards: [{ name: 'Copa de gelato', stampCost: 10, itemKey: 'copa-ibera' }],
    cover: 'gelato-tachos',
    quality: 4,
    popularity: 0.9,
    joinedDaysAgo: 220,
    owner: 'pablo-zalazar',
    staff: [],
  },
  {
    key: 'heladeria-pomelo',
    name: 'Heladería Pomelo',
    type: 'ice_cream_shop',
    description:
      'Heladería de barrio con precios de siempre. Kilos para compartir en familia y palitos de agua para los chicos.',
    address: 'Santa Fe 1100',
    location: { lat: -27.4704771, lon: -58.8308326 },
    priceRange: 1,
    services: ['takeaway', 'delivery'],
    paymentMethods: ['cash', 'debit', 'transfer'],
    hours: [{ days: ALL_WEEK, slots: [['14:30', '00:30']] }],
    expirationDays: 90,
    menu: 'ice_cream',
    rewards: [{ name: 'Palito de regalo', stampCost: 4, itemKey: 'palito-fruta' }],
    cover: 'helado-pote',
    quality: 3.8,
    popularity: 1.1,
    joinedDaysAgo: 340,
    owner: 'pablo-zalazar',
    staff: [],
  },
  {
    key: 'frutos-del-ibera',
    name: 'Frutos del Iberá Helados',
    type: 'ice_cream_shop',
    description:
      'Abrimos hace poco: helado artesanal con frutas nativas de los Esteros del Iberá, como pitanga, guayaba y aguaí. Todo sin conservantes.',
    address: 'Av. Pedro Ferré 2100',
    location: { lat: -27.4774, lon: -58.8250414 },
    priceRange: 2,
    services: ['takeaway', 'parking'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: ALL_WEEK, slots: [['14:00', '23:30']] }],
    expirationDays: 180,
    menu: 'ice_cream',
    rewards: [{ name: 'Cucurucho de regalo', stampCost: 6, itemKey: 'cucurucho' }],
    cover: 'helado-frutas',
    quality: 4.6,
    popularity: 0.5,
    joinedDaysAgo: 18,
    owner: 'graciela-ojeda',
    staff: [],
  },
  {
    key: 'heladeria-tres-lunas',
    name: 'Heladería Tres Lunas',
    type: 'ice_cream_shop',
    description:
      'Helados, batidos y postres helados sobre la avenida Chacabuco. Estacionamiento propio y promo de dos cuartos los lunes.',
    address: 'Av. Chacabuco 1300',
    location: { lat: -27.4744611, lon: -58.8137399 },
    priceRange: 1,
    services: ['takeaway', 'delivery', 'parking'],
    paymentMethods: ['cash', 'debit', 'credit'],
    hours: [{ days: ALL_WEEK, slots: [['15:00', '00:00']] }],
    expirationDays: 180,
    menu: 'ice_cream',
    rewards: [{ name: 'Batido de regalo', stampCost: 8, itemKey: 'batido' }],
    cover: 'helado-copa',
    quality: 3.5,
    popularity: 0.8,
    joinedDaysAgo: 250,
    owner: 'hector-fernandez',
    staff: [],
  },

  // ── Comida rápida ────────────────────────────────────────────────────────────
  {
    key: 'lomiteria-el-chamame',
    name: 'Lomitería El Chamamé',
    type: 'fast_food',
    description:
      'Lomitos completos en pan casero, papas fritas al momento y milanesas al plato. Despacho hasta tarde para la salida del boliche.',
    address: 'Bolívar 1200',
    location: { lat: -27.4710471, lon: -58.8358954 },
    priceRange: 2,
    services: ['takeaway', 'delivery'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: ALL_WEEK, slots: [['19:00', '03:00']] }],
    expirationDays: 90,
    menu: 'lomitos',
    rewards: [{ name: 'Lomito completo de regalo', stampCost: 10, itemKey: 'lomito-completo' }],
    cover: 'lomito-plancha',
    quality: 4.2,
    popularity: 1.3,
    joinedDaysAgo: 330,
    owner: 'diego-benitez',
    staff: ['lucas-romero'],
  },
  {
    key: 'burger-taragui',
    name: 'Burger Taragüí',
    type: 'fast_food',
    description:
      'Hamburguesas smash de carne correntina, pan de papa y papas con cheddar. Opciones veggie con medallón de lentejas.',
    address: 'Junín 1350',
    location: { lat: -27.4679346, lon: -58.8337465 },
    priceRange: 2,
    services: ['takeaway', 'delivery', 'wifi'],
    paymentMethods: ALL_PAYMENTS,
    hours: [
      {
        days: ALL_WEEK,
        slots: [
          ['12:00', '15:00'],
          ['19:30', '00:30'],
        ],
      },
    ],
    expirationDays: 180,
    menu: 'burgers',
    rewards: [
      { name: 'Papas de regalo', stampCost: 5, itemKey: 'papas-cheddar' },
      { name: 'Doble smash de regalo', stampCost: 12, itemKey: 'doble-smash' },
    ],
    cover: 'burger-smash',
    quality: 4,
    popularity: 1.4,
    joinedDaysAgo: 290,
    owner: 'nicolas-ramirez',
    staff: ['joaquin-ledesma'],
  },
  {
    key: 'empanadas-la-correntina',
    name: 'Empanadas La Correntina',
    type: 'fast_food',
    description:
      'Empanadas al horno y fritas, con masa casera: carne cortada a cuchillo, pollo, humita, mandioca con queso y de surubí. Por unidad o por docena.',
    address: 'San Lorenzo 1100',
    location: { lat: -27.4703498, lon: -58.8321089 },
    priceRange: 1,
    services: ['takeaway', 'delivery'],
    paymentMethods: ['cash', 'debit', 'transfer'],
    hours: [
      {
        days: MON_SAT,
        slots: [
          ['11:00', '14:30'],
          ['19:00', '23:30'],
        ],
      },
    ],
    expirationDays: 180,
    menu: 'empanadas',
    rewards: [{ name: 'Media docena de regalo', stampCost: 10, itemKey: 'media-docena' }],
    cover: 'empanadas-horno',
    quality: 4.4,
    popularity: 1.3,
    joinedDaysAgo: 360,
    owner: 'nicolas-ramirez',
    staff: [],
  },
  {
    key: 'al-paso-pizza-y-empanadas',
    name: 'Al Paso Pizza y Empanadas',
    type: 'fast_food',
    description:
      'Porciones de pizza al paso, empanadas y gaseosas. Rápido y barato para el mediodía.',
    address: 'Salta 1000',
    location: { lat: -27.4684665, lon: -58.839329 },
    priceRange: 1,
    services: ['takeaway'],
    paymentMethods: ['cash', 'transfer'],
    hours: [
      {
        days: MON_SAT,
        slots: [
          ['11:00', '15:00'],
          ['19:00', '00:00'],
        ],
      },
    ],
    expirationDays: 90,
    menu: 'empanadas',
    rewards: [{ name: 'Empanada de regalo', stampCost: 5, itemKey: 'empanada-carne' }],
    cover: 'pizza-porcion',
    quality: 3.2,
    popularity: 0.9,
    joinedDaysAgo: 230,
    owner: 'ramiro-aguirre',
    staff: [],
  },
  {
    key: 'la-hamburgueseria-del-barrio',
    name: 'La Hamburguesería del Barrio',
    type: 'fast_food',
    description:
      'Recién abierta sobre la avenida Independencia: hamburguesas caseras, panchos y papas rústicas. Estacionamiento en la puerta.',
    address: 'Av. Independencia 3500',
    location: { lat: -27.4794283, lon: -58.8087323 },
    priceRange: 2,
    services: ['takeaway', 'delivery', 'parking'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: TUE_SUN, slots: [['19:00', '00:30']] }],
    expirationDays: 180,
    menu: 'burgers',
    rewards: [{ name: 'Gaseosa de regalo', stampCost: 4, itemKey: 'gaseosa' }],
    cover: 'burger-casera',
    quality: 3.9,
    popularity: 0.4,
    joinedDaysAgo: 12,
    owner: 'pablo-zalazar',
    staff: [],
  },
  {
    key: 'verde-wraps-y-bowls',
    name: 'Verde Wraps y Bowls',
    type: 'fast_food',
    description:
      'Comida rápida y liviana: wraps, bowls con quinoa y falafel, ensaladas armadas y licuados. Muchas opciones veganas y sin TACC.',
    address: 'España 1200',
    location: { lat: -27.4716958, lon: -58.8296628 },
    priceRange: 2,
    services: ['takeaway', 'delivery', 'wifi', 'accessible'],
    paymentMethods: ['debit', 'credit', 'transfer'],
    hours: [{ days: MON_SAT, slots: [['11:30', '22:00']] }],
    expirationDays: 180,
    menu: 'wraps',
    rewards: [{ name: 'Licuado de regalo', stampCost: 6, itemKey: 'licuado-verde' }],
    cover: 'bowl-verde',
    quality: 4.1,
    popularity: 0.9,
    joinedDaysAgo: 200,
    owner: 'agustina-vallejos',
    staff: [],
  },

  // ── Panaderías ───────────────────────────────────────────────────────────────
  {
    key: 'panaderia-la-espiga-dorada',
    name: 'Panadería La Espiga Dorada',
    type: 'bakery',
    description:
      'Panadería de barrio desde temprano: pan francés, facturas, bizcochitos de grasa y tortas por encargo. Café para llevar.',
    address: 'Plácido Martínez 1100',
    location: { lat: -27.4619955, lon: -58.8362838 },
    priceRange: 1,
    services: ['takeaway', 'delivery'],
    paymentMethods: ['cash', 'debit', 'transfer'],
    hours: [
      {
        days: MON_SAT,
        slots: [
          ['06:30', '13:00'],
          ['16:30', '21:00'],
        ],
      },
      { days: [0], slots: [['07:00', '12:30']] },
    ],
    expirationDays: 90,
    menu: 'bakery',
    rewards: [{ name: 'Docena de facturas', stampCost: 10, itemKey: 'docena-facturas' }],
    cover: 'panaderia-vidriera',
    quality: 4.3,
    popularity: 1.3,
    joinedDaysAgo: 400,
    owner: 'hector-fernandez',
    staff: [],
  },
  {
    key: 'chiperia-mbaracaya',
    name: 'Chipería Mbaracayá',
    type: 'bakery',
    description:
      'Chipá recién salido del horno a toda hora: chipá de almidón, chipá so’o relleno de carne, mbejú y sopa paraguaya. Lo más correntino del centro.',
    address: 'Tucumán 700',
    location: { lat: -27.465007, lon: -58.8415505 },
    priceRange: 1,
    services: ['takeaway', 'delivery'],
    paymentMethods: ['cash', 'debit', 'transfer'],
    hours: [{ days: ALL_WEEK, slots: [['07:00', '22:00']] }],
    expirationDays: 180,
    menu: 'chipa',
    rewards: [{ name: 'Medio kilo de chipá', stampCost: 8, itemKey: 'chipa-medio-kilo' }],
    cover: 'chipa-canasta',
    quality: 4.6,
    popularity: 1.5,
    joinedDaysAgo: 380,
    owner: 'graciela-ojeda',
    staff: ['joaquin-ledesma'],
  },
  {
    key: 'panificadora-el-molino',
    name: 'Panificadora El Molino',
    type: 'bakery',
    description:
      'Pan de campo, pan de molde y prepizzas por mayor y menor. Facturas grandes y sándwiches de miga por docena.',
    address: 'Av. 3 de Abril 800',
    location: { lat: -27.4752903, lon: -58.8415846 },
    priceRange: 1,
    services: ['takeaway', 'parking'],
    paymentMethods: ['cash', 'debit'],
    hours: [{ days: MON_SAT, slots: [['06:00', '21:00']] }],
    expirationDays: 180,
    menu: 'bakery',
    rewards: [{ name: 'Media docena de miga', stampCost: 8, itemKey: 'miga-media-docena' }],
    cover: 'pan-campo',
    quality: 3.9,
    popularity: 1,
    joinedDaysAgo: 310,
    owner: 'nicolas-ramirez',
    staff: [],
  },
  {
    key: 'pasteleria-lys',
    name: 'Pastelería Lys',
    type: 'bakery',
    description:
      'Pastelería de inspiración francesa: croissants, pain au chocolat, tartas de frutas y macarons. Tortas para cumpleaños por encargo.',
    address: 'Av. Maipú 1500',
    location: { lat: -27.4912937, lon: -58.8198764 },
    priceRange: 3,
    services: ['takeaway', 'wifi', 'accessible', 'parking'],
    paymentMethods: ALL_PAYMENTS,
    hours: [{ days: TUE_SUN, slots: [['08:00', '20:30']] }],
    expirationDays: 365,
    menu: 'pastry',
    rewards: [{ name: 'Croissant de regalo', stampCost: 6, itemKey: 'croissant' }],
    cover: 'pasteleria-tartas',
    quality: 4.2,
    popularity: 0.8,
    joinedDaysAgo: 270,
    owner: 'valeria-sosa',
    staff: ['camila-duarte'],
  },
  {
    key: 'panaderia-dona-rosa',
    name: 'Panadería Doña Rosa',
    type: 'bakery',
    description:
      'Panadería familiar sobre Artigas: pan casero, chipá, tortas fritas los días de lluvia y pastafrolas de membrillo.',
    address: 'Av. Artigas 1300',
    location: { lat: -27.4738884, lon: -58.8192235 },
    priceRange: 1,
    services: ['takeaway'],
    paymentMethods: ['cash', 'transfer'],
    hours: [
      {
        days: MON_SAT,
        slots: [
          ['06:30', '12:30'],
          ['17:00', '21:00'],
        ],
      },
    ],
    expirationDays: 90,
    menu: 'bakery',
    rewards: [{ name: 'Pastafrola de regalo', stampCost: 12, itemKey: 'pastafrola' }],
    cover: 'panaderia-casera',
    quality: 3.7,
    popularity: 0.9,
    joinedDaysAgo: 290,
    owner: 'marcelo-gauna',
    staff: [],
  },
  {
    key: 'pan-nande',
    name: 'Pan Ñandé',
    type: 'bakery',
    description:
      'Panadería de masa madre recién abierta: hogazas de fermentación lenta, focaccias y budines. Ñandé quiere decir "nuestro" en guaraní.',
    address: 'Av. Teniente Ibáñez 1000',
    location: { lat: -27.4852164, lon: -58.8403273 },
    priceRange: 2,
    services: ['takeaway', 'accessible'],
    paymentMethods: ['debit', 'credit', 'transfer'],
    hours: [{ days: TUE_SUN, slots: [['08:00', '14:00']] }],
    expirationDays: 180,
    menu: 'sourdough',
    rewards: [{ name: 'Hogaza de regalo', stampCost: 10, itemKey: 'hogaza' }],
    cover: 'masa-madre',
    quality: 4.4,
    popularity: 0.4,
    joinedDaysAgo: 9,
    owner: 'carla-medina',
    staff: [],
  },
];
