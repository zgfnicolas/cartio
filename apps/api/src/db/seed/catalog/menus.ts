// Plantillas de menú del seed de demo (#104), por estilo de cocina. Cada comercio toma una
// plantilla y el generador elige un subconjunto de platos con su semilla, así dos comercios con
// la misma plantilla no tienen la misma carta. Los platos de las recompensas siempre quedan.
// Precios en pesos de diciembre de 2026, para el rango de precio 2; el generador los ajusta
// según el rango del comercio y los pasa a centavos.

export type MenuItemTag = 'gluten_free' | 'vegan' | 'vegetarian' | 'spicy' | 'lactose_free';

export interface MenuItemSeed {
  key: string;
  name: string;
  description?: string;
  price: number;
  tags?: readonly MenuItemTag[];
  /** Foto compartida en `assets/menu/`; sin foto, el plato se muestra sin imagen. */
  photo?: string;
  /** Plato fuerte de la casa: aparece más en las reseñas. */
  signature?: boolean;
}

export interface MenuCategorySeed {
  name: string;
  items: readonly MenuItemSeed[];
}

export type MenuTemplate = readonly MenuCategorySeed[];

const coffeeBar: MenuCategorySeed = {
  name: 'Cafetería',
  items: [
    {
      key: 'cafe-chico',
      name: 'Café chico',
      description: 'Café solo en pocillo.',
      price: 2600,
      photo: 'espresso',
    },
    {
      key: 'cortado',
      name: 'Cortado',
      description: 'Café con un chorrito de leche.',
      price: 2900,
      photo: 'espresso',
    },
    {
      key: 'cafe-con-leche',
      name: 'Café con leche',
      description: 'En taza grande, con leche espumada.',
      price: 3400,
      photo: 'cafe-con-leche',
      signature: true,
    },
    {
      key: 'lagrima',
      name: 'Lágrima',
      description: 'Leche caliente con apenas unas gotas de café.',
      price: 3200,
      photo: 'cafe-con-leche',
    },
    {
      key: 'mate-cocido',
      name: 'Mate cocido con leche',
      description: 'Mate cocido caliente con leche.',
      price: 2500,
      photo: 'mate',
      tags: ['vegetarian'],
    },
    {
      key: 'submarino',
      name: 'Submarino',
      description: 'Leche bien caliente con una barrita de chocolate para derretir.',
      price: 3800,
      photo: 'cafe-con-leche',
    },
  ],
};

export const menuTemplates: Record<string, MenuTemplate> = {
  parrilla: [
    {
      name: 'Entradas',
      items: [
        {
          key: 'provoleta',
          name: 'Provoleta a la parrilla',
          description: 'Con orégano, ají molido y aceite de oliva.',
          price: 9500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'provoleta',
        },
        {
          key: 'chorizo',
          name: 'Choripán',
          description: 'Chorizo a la parrilla en pan francés, con chimichurri.',
          price: 6500,
          photo: 'chorizo',
        },
        {
          key: 'morcilla',
          name: 'Morcilla',
          description: 'A la parrilla, de sabor suave y centro cremoso.',
          price: 4500,
        },
        {
          key: 'mollejas',
          name: 'Mollejas al limón',
          description: 'Doradas en la parrilla y terminadas con limón.',
          price: 16500,
          photo: 'vacio',
        },
        {
          key: 'empanada-carne-cuchillo',
          name: 'Empanada de carne cortada a cuchillo',
          description: 'Masa casera, carne jugosa, cebolla y huevo.',
          price: 2200,
          photo: 'empanadas',
        },
      ],
    },
    {
      name: 'Parrilla',
      items: [
        {
          key: 'asado-de-tira',
          name: 'Asado de tira',
          description: 'Corte grueso a la leña de quebracho, para uno.',
          price: 21000,
          tags: ['gluten_free'],
          photo: 'asado',
          signature: true,
        },
        {
          key: 'vacio',
          name: 'Vacío',
          description: 'Tierno y jugoso, con chimichurri casero.',
          price: 19500,
          tags: ['gluten_free'],
          photo: 'vacio',
          signature: true,
        },
        {
          key: 'entrana',
          name: 'Entraña',
          description: 'Corte tierno y sabroso, hecho a las brasas con sal gruesa.',
          price: 22500,
          tags: ['gluten_free'],
          photo: 'vacio',
        },
        {
          key: 'bife-de-chorizo',
          name: 'Bife de chorizo',
          description: 'Corte grueso a las brasas, al punto que elijas.',
          price: 24000,
          tags: ['gluten_free'],
          photo: 'asado',
        },
        {
          key: 'parrillada-dos',
          name: 'Parrillada para dos',
          description: 'Asado, vacío, chorizo, morcilla y achuras.',
          price: 42000,
          photo: 'asado',
        },
        {
          key: 'pollo-parrilla',
          name: 'Medio pollo a la parrilla',
          description: 'Cocido lento a las brasas, con limón y hierbas.',
          price: 14500,
          tags: ['gluten_free'],
        },
      ],
    },
    {
      name: 'Guarniciones',
      items: [
        {
          key: 'mandioca-frita',
          name: 'Mandioca frita',
          description: 'Bastones de mandioca, dorados por fuera y tiernos por dentro.',
          price: 6000,
          tags: ['vegan', 'gluten_free'],
          photo: 'mandioca',
        },
        {
          key: 'papas-fritas-parrilla',
          name: 'Papas fritas',
          description: 'Cortadas en bastones y fritas en el momento.',
          price: 6000,
          tags: ['vegan'],
          photo: 'fries',
        },
        {
          key: 'ensalada-mixta',
          name: 'Ensalada mixta',
          description: 'Lechuga, tomate y cebolla, con aceite y vinagre.',
          price: 5000,
          tags: ['vegan', 'gluten_free'],
          photo: 'salad',
        },
      ],
    },
    {
      name: 'Postres',
      items: [
        {
          key: 'flan-casero',
          name: 'Flan casero con dulce de leche',
          description: 'Flan de huevo con caramelo y una cucharada generosa de dulce de leche.',
          price: 5500,
          tags: ['vegetarian'],
          photo: 'flan',
        },
        {
          key: 'queso-y-dulce',
          name: 'Queso y dulce de batata',
          description: 'Queso fresco con dulce de batata, el postre de siempre.',
          price: 5000,
          tags: ['vegetarian', 'gluten_free'],
        },
      ],
    },
  ],

  regional: [
    {
      name: 'Para empezar',
      items: [
        {
          key: 'chipa-guazu',
          name: 'Chipá guazú',
          description: 'Pastel de choclo y queso al horno de barro.',
          price: 7500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'chipa-guazu',
          signature: true,
        },
        {
          key: 'sopa-paraguaya',
          name: 'Sopa paraguaya',
          description: 'La sopa que no es sopa: harina de maíz, queso y cebolla.',
          price: 7000,
          tags: ['vegetarian'],
          photo: 'sopa-paraguaya',
        },
        {
          key: 'mbeju',
          name: 'Mbejú',
          description: 'Tortilla de almidón de mandioca y queso, dorada en sartén.',
          price: 5000,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'mbeju',
        },
        {
          key: 'empanadas-mandioca',
          name: 'Empanadas de mandioca (3)',
          description: 'Masa de mandioca rellena de carne, fritas y crocantes.',
          price: 6500,
          tags: ['gluten_free'],
          photo: 'empanadas',
        },
      ],
    },
    {
      name: 'Platos de olla',
      items: [
        {
          key: 'guiso-mandioca',
          name: 'Guiso de mandioca con carne',
          description: 'Guiso de olla con carne, mandioca y verduras.',
          price: 13500,
          photo: 'guiso',
          signature: true,
        },
        {
          key: 'mbaipy',
          name: 'Mbaipy de pollo',
          description: 'Polenta cremosa con pollo y verduras.',
          price: 12500,
          tags: ['gluten_free'],
          photo: 'guiso',
        },
        {
          key: 'locro',
          name: 'Locro correntino',
          description: 'Maíz, porotos, zapallo y carne, cocidos a fuego lento.',
          price: 14000,
          tags: ['gluten_free'],
          photo: 'guiso',
        },
        {
          key: 'milanesa-surubi',
          name: 'Milanesa de surubí con mandioca',
          description: 'Filete de surubí rebozado, con mandioca hervida.',
          price: 16500,
          photo: 'milanesa-fish',
        },
        {
          key: 'pastel-mandio',
          name: 'Pastel mandi’o',
          description: 'Pastel de puré de mandioca relleno de carne y gratinado.',
          price: 11500,
          tags: ['gluten_free'],
        },
      ],
    },
    {
      name: 'Bebidas',
      items: [
        {
          key: 'terere',
          name: 'Tereré con yuyos',
          description: 'Yerba bien fría con agua, hielo y yuyos.',
          price: 3500,
          tags: ['vegan'],
          photo: 'terere',
        },
        {
          key: 'jugo-mburucuya',
          name: 'Jugo de mburucuyá',
          description: 'Jugo de fruta de la pasión, fresco y ácido.',
          price: 4000,
          tags: ['vegan', 'gluten_free'],
          photo: 'orange-juice',
        },
      ],
    },
    {
      name: 'Postres',
      items: [
        {
          key: 'dulce-mamon',
          name: 'Dulce de mamón con queso',
          description: 'Mamón en almíbar con queso fresco.',
          price: 5000,
          tags: ['vegetarian', 'gluten_free'],
        },
        {
          key: 'arroz-con-leche',
          name: 'Arroz con leche',
          description: 'Cremoso, con canela y cáscara de limón.',
          price: 4500,
          tags: ['vegetarian', 'gluten_free'],
        },
      ],
    },
  ],

  pastas: [
    {
      name: 'Pastas',
      items: [
        {
          key: 'sorrentinos-surubi',
          name: 'Sorrentinos de surubí',
          description: 'Con salsa de crema de limón.',
          price: 17000,
          photo: 'sorrentinos',
          signature: true,
        },
        {
          key: 'noquis-mandioca',
          name: 'Ñoquis de mandioca',
          description: 'Con salsa bolognesa o fileto.',
          price: 14000,
          photo: 'gnocchi',
          signature: true,
        },
        {
          key: 'lasagna',
          name: 'Lasaña de la casa',
          description: 'Capas de pasta, carne, salsa de tomate y queso gratinado.',
          price: 16000,
          photo: 'lasagna',
        },
        {
          key: 'tallarines',
          name: 'Tallarines al huevo',
          description: 'Pasta fresca al huevo, con salsa fileto o crema.',
          price: 12000,
          tags: ['vegetarian'],
          photo: 'pasta',
        },
        {
          key: 'ravioles-verdura',
          name: 'Ravioles de verdura y ricota',
          description: 'Rellenos de acelga y ricota, con salsa de tomate.',
          price: 13500,
          tags: ['vegetarian'],
          photo: 'pasta',
        },
        {
          key: 'canelones',
          name: 'Canelones de pollo y espinaca',
          description: 'Rellenos de pollo y espinaca, gratinados con salsa blanca.',
          price: 14500,
          photo: 'lasagna',
        },
      ],
    },
    {
      name: 'Entradas',
      items: [
        {
          key: 'bruschettas',
          name: 'Bruschettas',
          description: 'Pan tostado con tomate, albahaca, ajo y aceite de oliva.',
          price: 8000,
          tags: ['vegan'],
          photo: 'bruschetta',
        },
        {
          key: 'burrata',
          name: 'Burrata con tomates',
          description: 'Burrata cremosa con tomates, albahaca y aceite de oliva.',
          price: 13000,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'salad',
        },
      ],
    },
    {
      name: 'Postres',
      items: [
        {
          key: 'tiramisu',
          name: 'Tiramisú',
          description: 'Vainillas embebidas en café, crema de mascarpone y cacao.',
          price: 7000,
          tags: ['vegetarian'],
          photo: 'tiramisu',
        },
        {
          key: 'panna-cotta',
          name: 'Panna cotta con frutos rojos',
          description: 'Postre de crema suave con salsa de frutos rojos.',
          price: 6500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'flan',
        },
      ],
    },
  ],

  pizzeria: [
    {
      name: 'Pizzas',
      items: [
        {
          key: 'pizza-muzzarella',
          name: 'Muzzarella grande',
          description: 'Ocho porciones, media masa.',
          price: 14000,
          tags: ['vegetarian'],
          photo: 'pizza-muzzarella',
          signature: true,
        },
        {
          key: 'pizza-fugazzeta',
          name: 'Fugazzeta rellena',
          description: 'Masa rellena de muzzarella y cubierta de cebolla.',
          price: 17500,
          tags: ['vegetarian'],
          photo: 'pizza-fugazzeta',
          signature: true,
        },
        {
          key: 'pizza-napolitana',
          name: 'Napolitana',
          description: 'Muzzarella, rodajas de tomate, ajo y orégano.',
          price: 16000,
          tags: ['vegetarian'],
          photo: 'pizza-muzzarella',
        },
        {
          key: 'pizza-calabresa',
          name: 'Calabresa',
          description: 'Muzzarella y rodajas de longaniza calabresa picante.',
          price: 16500,
          tags: ['spicy'],
          photo: 'pizza-muzzarella',
        },
        {
          key: 'pizza-jamon-morrones',
          name: 'Jamón y morrones',
          description: 'Muzzarella, jamón cocido y morrones asados.',
          price: 17000,
          photo: 'pizza-muzzarella',
        },
        {
          key: 'pizza-vegana',
          name: 'Pizza vegana de vegetales asados',
          description: 'Salsa de tomate con berenjena, zucchini y morrón asados.',
          price: 16000,
          tags: ['vegan'],
        },
      ],
    },
    {
      name: 'Para acompañar',
      items: [
        {
          key: 'faina',
          name: 'Fainá',
          description: 'Masa fina de harina de garbanzo, con pimienta negra.',
          price: 3000,
          tags: ['vegan', 'gluten_free'],
          photo: 'faina',
        },
        {
          key: 'empanada-pizzeria',
          name: 'Empanada de jamón y queso',
          description: 'Al horno, con jamón cocido y muzzarella.',
          price: 2000,
          photo: 'empanadas',
        },
      ],
    },
    {
      name: 'Bebidas',
      items: [
        {
          key: 'cerveza-litro',
          name: 'Cerveza tirada (1 l)',
          description: 'Cerveza tirada bien fría, para compartir.',
          price: 7000,
          photo: 'beer',
        },
        {
          key: 'gaseosa-pizzeria',
          name: 'Gaseosa 1,5 l',
          description: 'Botella para la mesa, del sabor que elijas.',
          price: 4500,
          photo: 'soda',
        },
      ],
    },
  ],

  sushi: [
    {
      name: 'Rolls',
      items: [
        {
          key: 'roll-philadelphia',
          name: 'Roll Philadelphia (8)',
          description: 'Salmón, queso crema y palta.',
          price: 16000,
          tags: ['gluten_free'],
          photo: 'sushi-roll',
          signature: true,
        },
        {
          key: 'roll-dorado',
          name: 'Roll de dorado curado (8)',
          description: 'Dorado del Paraná curado en cítricos.',
          price: 17000,
          tags: ['gluten_free'],
          photo: 'sushi-roll',
          signature: true,
        },
        {
          key: 'roll-vegano',
          name: 'Roll vegano (8)',
          description: 'Arroz, alga nori, palta, pepino y zanahoria.',
          price: 13000,
          tags: ['vegan', 'gluten_free'],
          photo: 'sushi-roll',
        },
        {
          key: 'roll-tempura',
          name: 'Roll tempura de langostinos (8)',
          description: 'Roll con langostinos en tempura y palta.',
          price: 18000,
          photo: 'sushi-roll',
        },
      ],
    },
    {
      name: 'Piezas',
      items: [
        {
          key: 'sashimi-salmon',
          name: 'Sashimi de salmón (6)',
          description: 'Láminas de salmón fresco.',
          price: 15000,
          tags: ['gluten_free'],
          photo: 'sashimi',
        },
        {
          key: 'niguiri-mixto',
          name: 'Niguiris mixtos (6)',
          description: 'Bocados de arroz con pescado fresco por encima.',
          price: 14000,
          tags: ['gluten_free'],
          photo: 'sashimi',
        },
        {
          key: 'combinado-30',
          name: 'Combinado de 30 piezas',
          description: 'Selección de rolls, niguiris y sashimi para compartir.',
          price: 52000,
          photo: 'sushi-roll',
        },
      ],
    },
    {
      name: 'Calientes',
      items: [
        {
          key: 'gyozas',
          name: 'Gyozas de cerdo (5)',
          description: 'Bocados japoneses de masa rellena de cerdo, sellados a la plancha.',
          price: 9500,
          photo: 'gyoza',
        },
        {
          key: 'ramen',
          name: 'Ramen de miso',
          description: 'Caldo de miso con fideos, huevo y verdeo, con un toque picante.',
          price: 16000,
          tags: ['spicy'],
          photo: 'ramen',
        },
      ],
    },
  ],

  river_fish: [
    {
      name: 'Del río',
      items: [
        {
          key: 'surubi-parrilla',
          name: 'Surubí a la parrilla',
          description: 'Con salsa criolla y limón.',
          price: 22000,
          tags: ['gluten_free'],
          photo: 'grilled-fish',
          signature: true,
        },
        {
          key: 'milanesa-dorado',
          name: 'Milanesa de dorado',
          description: 'Filete de dorado rebozado y frito, con limón.',
          price: 19000,
          photo: 'milanesa-fish',
          signature: true,
        },
        {
          key: 'pacu-relleno',
          name: 'Pacú relleno al horno',
          description: 'Pacú al horno relleno de verduras.',
          price: 24000,
          photo: 'grilled-fish',
        },
        {
          key: 'chupin-surubi',
          name: 'Chupín de surubí',
          description: 'Guiso de surubí con papas, tomate, cebolla y morrón.',
          price: 18500,
          photo: 'guiso',
        },
        {
          key: 'rabas-rio',
          name: 'Bocaditos de dorado',
          description: 'Trozos de dorado rebozados y fritos, con limón.',
          price: 14000,
          photo: 'milanesa-fish',
        },
      ],
    },
    {
      name: 'Guarniciones',
      items: [
        {
          key: 'mandioca-frita',
          name: 'Mandioca frita',
          description: 'Bastones de mandioca, dorados por fuera y tiernos por dentro.',
          price: 6000,
          tags: ['vegan', 'gluten_free'],
          photo: 'mandioca',
        },
        {
          key: 'ensalada-rusa',
          name: 'Ensalada rusa',
          description: 'Papa, zanahoria, arvejas y mayonesa.',
          price: 5500,
          tags: ['vegetarian', 'gluten_free'],
        },
        {
          key: 'papas-fritas-rio',
          name: 'Papas fritas',
          description: 'Cortadas en bastones y fritas en el momento.',
          price: 6000,
          tags: ['vegan'],
          photo: 'fries',
        },
      ],
    },
    {
      name: 'Bebidas',
      items: [
        {
          key: 'cerveza-rio',
          name: 'Cerveza artesanal (500 ml)',
          description: 'Cerveza artesanal de la zona, servida bien fría.',
          price: 5500,
          photo: 'beer',
        },
        {
          key: 'limonada',
          name: 'Limonada con menta',
          description: 'Limón exprimido, menta fresca y hielo.',
          price: 4500,
          tags: ['vegan'],
          photo: 'orange-juice',
        },
      ],
    },
  ],

  cafe_specialty: [
    {
      name: 'Café de especialidad',
      items: [
        {
          key: 'espresso',
          name: 'Espresso',
          description: 'Un shot corto e intenso de café de especialidad.',
          price: 2800,
          photo: 'espresso',
        },
        {
          key: 'flat-white',
          name: 'Flat white',
          description: 'Doble ristretto con leche texturizada.',
          price: 4200,
          photo: 'flat-white',
          signature: true,
        },
        {
          key: 'capuccino',
          name: 'Capuccino',
          description: 'Espresso, leche caliente y espuma, en partes parejas.',
          price: 4000,
          photo: 'cappuccino',
        },
        {
          key: 'v60',
          name: 'Filtrado V60',
          description: 'Grano de origen que cambia cada semana.',
          price: 4500,
          tags: ['vegan'],
          photo: 'filter-coffee',
          signature: true,
        },
        {
          key: 'cold-brew',
          name: 'Cold brew con tónica',
          description: 'Café infusionado en frío, con agua tónica y hielo.',
          price: 4800,
          tags: ['vegan'],
          photo: 'cold-brew',
        },
        {
          key: 'latte-avena',
          name: 'Latte con leche de avena',
          description: 'Espresso con leche de avena vaporizada.',
          price: 4600,
          tags: ['vegan', 'lactose_free'],
          photo: 'flat-white',
        },
      ],
    },
    {
      name: 'Pastelería',
      items: [
        {
          key: 'medialuna-manteca',
          name: 'Medialuna de manteca',
          description: 'Hojaldrada, dulce y con almíbar.',
          price: 1300,
          tags: ['vegetarian'],
          photo: 'medialunas',
          signature: true,
        },
        {
          key: 'chipa-cafe',
          name: 'Chipá (4)',
          description: 'Cuatro chipás de almidón de mandioca y queso.',
          price: 2800,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'chipa',
        },
        {
          key: 'budin-limon',
          name: 'Budín de limón y amapola',
          description: 'Porción de budín húmedo con limón y semillas de amapola.',
          price: 3200,
          tags: ['vegetarian'],
          photo: 'budin',
        },
        {
          key: 'cookie-vegana',
          name: 'Cookie vegana de avena',
          description: 'Galleta de avena, tierna por dentro y crocante en el borde.',
          price: 2500,
          tags: ['vegan'],
          photo: 'cookie',
        },
        {
          key: 'alfajor-maicena',
          name: 'Alfajor de maicena sin TACC',
          description: 'Tapas de maicena, dulce de leche y coco rallado.',
          price: 2400,
          tags: ['gluten_free', 'vegetarian'],
          photo: 'alfajor',
        },
      ],
    },
    {
      name: 'Salado',
      items: [
        {
          key: 'tostado-masa-madre',
          name: 'Tostado de jamón y queso en masa madre',
          description: 'Jamón cocido y queso fundido en pan de masa madre.',
          price: 6500,
          photo: 'tostado',
        },
        {
          key: 'avocado-toast',
          name: 'Tostada con palta y huevo',
          description: 'Pan tostado con palta pisada y huevo.',
          price: 7500,
          tags: ['vegetarian'],
          photo: 'avocado-toast',
        },
      ],
    },
  ],

  cafe_classic: [
    coffeeBar,
    {
      name: 'Para acompañar',
      items: [
        {
          key: 'medialunas-dos',
          name: 'Dos medialunas',
          description: 'Dos medialunas recién horneadas.',
          price: 2200,
          tags: ['vegetarian'],
          photo: 'medialunas',
          signature: true,
        },
        {
          key: 'tostado-jyq',
          name: 'Tostado de jamón y queso',
          description: 'Pan de miga tostado con jamón cocido y queso.',
          price: 5500,
          photo: 'tostado',
          signature: true,
        },
        {
          key: 'tostadas-manteca',
          name: 'Tostadas con manteca y mermelada',
          description: 'Tostadas calientes con manteca y mermelada.',
          price: 3200,
          tags: ['vegetarian'],
          photo: 'toast',
        },
        {
          key: 'chipa-cuatro',
          name: 'Chipá (4)',
          description: 'Cuatro chipás de almidón de mandioca y queso, tibios.',
          price: 2600,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'chipa',
        },
        {
          key: 'torta-del-dia',
          name: 'Porción de torta del día',
          description: 'La torta que salió hoy, consultá el sabor en el mostrador.',
          price: 4500,
          tags: ['vegetarian'],
          photo: 'cake',
        },
      ],
    },
    {
      name: 'Bebidas frías',
      items: [
        {
          key: 'licuado-banana',
          name: 'Licuado de banana con leche',
          description: 'Banana y leche licuadas con hielo.',
          price: 4200,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'smoothie',
        },
        {
          key: 'exprimido',
          name: 'Exprimido de naranja',
          description: 'Naranjas exprimidas en el momento.',
          price: 3800,
          tags: ['vegan', 'gluten_free'],
          photo: 'orange-juice',
        },
        {
          key: 'agua-mineral',
          name: 'Agua mineral',
          description: 'Botella de agua, natural o gasificada.',
          price: 2000,
        },
      ],
    },
  ],

  brunch: [
    {
      name: 'Brunch',
      items: [
        {
          key: 'huevos-revueltos',
          name: 'Huevos revueltos en masa madre',
          description: 'Huevos cremosos sobre pan de masa madre tostado.',
          price: 8500,
          tags: ['vegetarian'],
          photo: 'eggs',
          signature: true,
        },
        {
          key: 'tostada-palta',
          name: 'Tostada de palta, tomates y semillas',
          description: 'Palta, tomates y semillas sobre pan tostado.',
          price: 8000,
          tags: ['vegan'],
          photo: 'avocado-toast',
          signature: true,
        },
        {
          key: 'pancakes',
          name: 'Pancakes con frutas y miel',
          description: 'Pancakes esponjosos con fruta fresca y miel.',
          price: 8800,
          tags: ['vegetarian'],
          photo: 'pancakes',
        },
        {
          key: 'bowl-yogur',
          name: 'Bowl de yogur, granola y frutas',
          description: 'Yogur natural, granola y fruta fresca.',
          price: 7000,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'fruit-bowl',
        },
        {
          key: 'brunch-completo',
          name: 'Brunch completo para dos',
          description: 'Huevos, tostadas, frutas, jugo y dos cafés.',
          price: 26000,
          photo: 'eggs',
        },
      ],
    },
    {
      name: 'Bebidas',
      items: [
        {
          key: 'jugo-naranja',
          name: 'Jugo de naranja exprimido',
          description: 'Naranjas exprimidas en el momento.',
          price: 4200,
          tags: ['vegan', 'gluten_free'],
          photo: 'orange-juice',
        },
        {
          key: 'capuccino-brunch',
          name: 'Capuccino',
          description: 'Espresso, leche caliente y mucha espuma.',
          price: 4300,
          photo: 'cappuccino',
        },
        {
          key: 'te-hebras',
          name: 'Té en hebras',
          description: 'Té en hebras, servido en tetera.',
          price: 3500,
          tags: ['vegan'],
        },
        {
          key: 'limonada-jengibre',
          name: 'Limonada con jengibre',
          description: 'Limón exprimido, jengibre rallado y hielo.',
          price: 4500,
          tags: ['vegan'],
          photo: 'orange-juice',
        },
      ],
    },
    {
      name: 'Dulces',
      items: [
        {
          key: 'carrot-cake',
          name: 'Carrot cake',
          description: 'Torta de zanahoria y especias con crema de queso.',
          price: 5500,
          tags: ['vegetarian'],
          photo: 'cake',
        },
        {
          key: 'cheesecake',
          name: 'Cheesecake de frutos rojos',
          description: 'Base de galletitas, crema de queso y salsa de frutos rojos.',
          price: 6000,
          tags: ['vegetarian'],
          photo: 'cake',
        },
      ],
    },
  ],

  ice_cream: [
    {
      name: 'Helado',
      items: [
        {
          key: 'cucurucho',
          name: 'Cucurucho de dos gustos',
          description: 'Dos gustos a elección en cucurucho crocante.',
          price: 4500,
          tags: ['vegetarian'],
          photo: 'ice-cream-cone',
          signature: true,
        },
        {
          key: 'cuarto-kilo',
          name: '1/4 kg',
          description: 'Hasta tres gustos para llevar.',
          price: 7000,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'ice-cream-tub',
          signature: true,
        },
        {
          key: 'medio-kilo',
          name: '1/2 kg',
          description: 'Hasta cuatro gustos para llevar.',
          price: 12500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'ice-cream-tub',
        },
        {
          key: 'kilo',
          name: '1 kg',
          description: 'Hasta cuatro gustos, para compartir en casa.',
          price: 22000,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'ice-cream-tub',
        },
        {
          key: 'vasito',
          name: 'Vasito de un gusto',
          description: 'Un gusto a elección, en vasito.',
          price: 3000,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'ice-cream-cone',
        },
      ],
    },
    {
      name: 'Postres helados',
      items: [
        {
          key: 'copa-ibera',
          name: 'Copa Iberá',
          description: 'Helado de frutas del litoral, crema y salsa de mburucuyá.',
          price: 9000,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'ice-cream-sundae',
        },
        {
          key: 'almendrado',
          name: 'Almendrado',
          description: 'Helado de crema americana cubierto con almendras.',
          price: 6500,
          tags: ['vegetarian'],
          photo: 'ice-cream-sundae',
        },
        {
          key: 'palito-fruta',
          name: 'Palito de agua de frutas',
          description: 'Palito helado a base de agua y fruta.',
          price: 2000,
          tags: ['vegan', 'gluten_free'],
          photo: 'popsicle',
        },
        {
          key: 'sorbete-pomelo',
          name: 'Sorbete de pomelo sin lactosa',
          description: 'Sorbete refrescante de pomelo, a base de agua.',
          price: 4000,
          tags: ['vegan', 'lactose_free', 'gluten_free'],
          photo: 'ice-cream-cone',
        },
      ],
    },
    {
      name: 'Para tomar',
      items: [
        {
          key: 'batido',
          name: 'Batido de helado',
          description: 'Helado licuado con leche, del gusto que elijas.',
          price: 6000,
          tags: ['vegetarian'],
          photo: 'milkshake',
        },
        {
          key: 'cafe-helado',
          name: 'Café helado',
          description: 'Café frío con una bocha de helado.',
          price: 5000,
          tags: ['vegetarian'],
          photo: 'cold-brew',
        },
      ],
    },
  ],

  lomitos: [
    {
      name: 'Lomitos',
      items: [
        {
          key: 'lomito-completo',
          name: 'Lomito completo',
          description: 'Lomo, jamón, queso, huevo, lechuga y tomate, con papas.',
          price: 15500,
          photo: 'lomito',
          signature: true,
        },
        {
          key: 'lomito-simple',
          name: 'Lomito simple',
          description: 'Lomo a la plancha con lechuga y tomate en pan.',
          price: 12500,
          photo: 'lomito',
        },
        {
          key: 'lomito-arabe',
          name: 'Lomito árabe',
          description: 'Carne especiada en pan árabe, con salsa picante.',
          price: 14000,
          tags: ['spicy'],
          photo: 'wrap',
        },
      ],
    },
    {
      name: 'Al plato',
      items: [
        {
          key: 'milanesa-napolitana',
          name: 'Milanesa napolitana con papas',
          description: 'Con salsa de tomate, jamón y queso, y papas fritas.',
          price: 15000,
          photo: 'milanesa',
          signature: true,
        },
        {
          key: 'milanesa-caballo',
          name: 'Milanesa a caballo',
          description: 'Milanesa con dos huevos fritos encima.',
          price: 14500,
          photo: 'milanesa',
        },
        {
          key: 'papas-fritas-lomo',
          name: 'Papas fritas grandes',
          description: 'Porción grande para compartir.',
          price: 6500,
          tags: ['vegan'],
          photo: 'fries',
        },
      ],
    },
    {
      name: 'Bebidas',
      items: [
        {
          key: 'gaseosa-lomo',
          name: 'Gaseosa 500 ml',
          description: 'Botella individual bien fría.',
          price: 2500,
          photo: 'soda',
        },
      ],
    },
  ],

  burgers: [
    {
      name: 'Hamburguesas',
      items: [
        {
          key: 'smash-clasica',
          name: 'Smash clásica',
          description: 'Medallón smash, cheddar, cebolla y pepinos.',
          price: 10500,
          photo: 'burger',
          signature: true,
        },
        {
          key: 'doble-smash',
          name: 'Doble smash con bacon',
          description: 'Dos medallones finos y dorados, con queso y panceta.',
          price: 14500,
          photo: 'burger-double',
          signature: true,
        },
        {
          key: 'burger-veggie',
          name: 'Burger de lentejas',
          description: 'Medallón de lentejas con lechuga y tomate.',
          price: 10000,
          tags: ['vegan'],
          photo: 'burger',
        },
        {
          key: 'burger-picante',
          name: 'Burger jalapeño',
          description: 'Medallón de carne con queso y rodajas de jalapeño.',
          price: 12000,
          tags: ['spicy'],
          photo: 'burger',
        },
        {
          key: 'pancho',
          name: 'Pancho con papas pay',
          description: 'Salchicha en pan con papas pay y aderezos.',
          price: 5500,
          photo: 'hotdog',
        },
      ],
    },
    {
      name: 'Para picar',
      items: [
        {
          key: 'papas-cheddar',
          name: 'Papas con cheddar y verdeo',
          description: 'Papas fritas con queso cheddar fundido y verdeo.',
          price: 7500,
          tags: ['vegetarian'],
          photo: 'fries',
        },
        {
          key: 'aros-cebolla',
          name: 'Aros de cebolla',
          description: 'Aros de cebolla rebozados y crocantes.',
          price: 6500,
          tags: ['vegan'],
          photo: 'fries',
        },
      ],
    },
    {
      name: 'Bebidas',
      items: [
        {
          key: 'gaseosa',
          name: 'Gaseosa 500 ml',
          description: 'Botella individual bien fría.',
          price: 2500,
          photo: 'soda',
        },
        {
          key: 'cerveza-lata',
          name: 'Cerveza en lata',
          description: 'Lata bien fría.',
          price: 3500,
          photo: 'beer',
        },
      ],
    },
  ],

  empanadas: [
    {
      name: 'Empanadas',
      items: [
        {
          key: 'empanada-carne',
          name: 'Carne cortada a cuchillo',
          description: 'Carne cortada a cuchillo, cebolla y huevo.',
          price: 1800,
          photo: 'empanadas',
          signature: true,
        },
        {
          key: 'empanada-pollo',
          name: 'Pollo',
          description: 'Pollo desmenuzado con cebolla y morrón.',
          price: 1700,
          photo: 'empanadas',
        },
        {
          key: 'empanada-humita',
          name: 'Humita',
          description: 'Choclo cremoso con cebolla y queso.',
          price: 1700,
          tags: ['vegetarian'],
          photo: 'empanadas',
        },
        {
          key: 'empanada-mandioca',
          name: 'Mandioca y queso',
          description: 'Masa de mandioca rellena de queso.',
          price: 1800,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'empanadas',
          signature: true,
        },
        {
          key: 'empanada-surubi',
          name: 'Surubí',
          description: 'Surubí desmenuzado con cebolla y morrón.',
          price: 2200,
          photo: 'empanadas',
        },
        {
          key: 'empanada-picante',
          name: 'Carne picante',
          description: 'Carne condimentada con ají picante.',
          price: 1800,
          tags: ['spicy'],
          photo: 'empanadas',
        },
      ],
    },
    {
      name: 'Por cantidad',
      items: [
        {
          key: 'media-docena',
          name: 'Media docena',
          description: 'Seis empanadas, podés combinar gustos.',
          price: 10000,
          photo: 'empanadas',
        },
        {
          key: 'docena',
          name: 'Docena',
          description: 'Doce empanadas, podés combinar gustos.',
          price: 19000,
          photo: 'empanadas',
        },
      ],
    },
    {
      name: 'Pizzas al paso',
      items: [
        {
          key: 'porcion-muzza',
          name: 'Porción de muzzarella',
          description: 'Porción con salsa de tomate, muzzarella y orégano.',
          price: 2500,
          tags: ['vegetarian'],
          photo: 'pizza-muzzarella',
        },
        {
          key: 'porcion-fugazza',
          name: 'Porción de fugazza',
          description: 'Porción con abundante cebolla y orégano.',
          price: 2500,
          tags: ['vegetarian'],
          photo: 'pizza-fugazzeta',
        },
      ],
    },
  ],

  wraps: [
    {
      name: 'Wraps',
      items: [
        {
          key: 'wrap-pollo',
          name: 'Wrap de pollo grillado',
          description: 'Pollo grillado, lechuga y tomate en tortilla de trigo.',
          price: 9500,
          photo: 'wrap',
          signature: true,
        },
        {
          key: 'wrap-falafel',
          name: 'Wrap de falafel y hummus',
          description: 'Falafel, hummus y vegetales frescos en tortilla de trigo.',
          price: 9000,
          tags: ['vegan'],
          photo: 'wrap',
        },
      ],
    },
    {
      name: 'Bowls',
      items: [
        {
          key: 'bowl-quinoa',
          name: 'Bowl de quinoa, palta y garbanzos',
          description: 'Quinoa, palta, garbanzos y vegetales frescos.',
          price: 10500,
          tags: ['vegan', 'gluten_free'],
          photo: 'bowl',
          signature: true,
        },
        {
          key: 'bowl-pollo',
          name: 'Bowl de pollo y arroz yamaní',
          description: 'Pollo grillado sobre arroz yamaní con vegetales.',
          price: 11000,
          tags: ['gluten_free'],
          photo: 'bowl',
        },
        {
          key: 'ensalada-caesar',
          name: 'Ensalada caesar',
          description: 'Lechuga, pollo, queso, croutons y aderezo caesar.',
          price: 9500,
          photo: 'salad',
        },
      ],
    },
    {
      name: 'Bebidas',
      items: [
        {
          key: 'licuado-verde',
          name: 'Licuado verde',
          description: 'Espinaca, manzana, jengibre y limón.',
          price: 5000,
          tags: ['vegan', 'gluten_free'],
          photo: 'smoothie',
        },
        {
          key: 'kombucha',
          name: 'Kombucha',
          description: 'Té fermentado, apenas gasificado.',
          price: 4500,
          tags: ['vegan'],
        },
      ],
    },
  ],

  bakery: [
    {
      name: 'Panadería',
      items: [
        {
          key: 'pan-frances',
          name: 'Pan francés (1 kg)',
          description: 'Un kilo de pan de corteza crocante.',
          price: 3500,
          tags: ['vegan'],
          photo: 'bread',
          signature: true,
        },
        {
          key: 'pan-campo',
          name: 'Pan de campo',
          description: 'Hogaza de miga aireada y corteza firme.',
          price: 4000,
          tags: ['vegan'],
          photo: 'bread',
        },
        {
          key: 'bizcochitos',
          name: 'Bizcochitos de grasa (1/4 kg)',
          description: 'Un cuarto de bizcochitos salados, hechos con grasa.',
          price: 2500,
          photo: 'bread',
        },
        {
          key: 'prepizza',
          name: 'Prepizza (2)',
          description: 'Dos bases de pizza para terminar en casa.',
          price: 3000,
          tags: ['vegan'],
        },
      ],
    },
    {
      name: 'Facturas y dulces',
      items: [
        {
          key: 'docena-facturas',
          name: 'Docena de facturas',
          description: 'Surtido de facturas del día.',
          price: 9500,
          tags: ['vegetarian'],
          photo: 'facturas',
          signature: true,
        },
        {
          key: 'medialunas-docena',
          name: 'Docena de medialunas',
          description: 'Doce medialunas recién horneadas.',
          price: 9000,
          tags: ['vegetarian'],
          photo: 'medialunas',
        },
        {
          key: 'pastafrola',
          name: 'Pastafrola de membrillo',
          description: 'Masa dulce con dulce de membrillo y enrejado.',
          price: 8500,
          tags: ['vegetarian'],
          photo: 'pastafrola',
        },
        {
          key: 'torta-frita',
          name: 'Tortas fritas (6)',
          description: 'Seis tortas fritas, ideales para el mate.',
          price: 3000,
          photo: 'facturas',
        },
        {
          key: 'chipa-panaderia',
          name: 'Chipá (1/4 kg)',
          description: 'Un cuarto de chipá de almidón de mandioca y queso.',
          price: 3500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'chipa',
        },
      ],
    },
    {
      name: 'Sándwiches',
      items: [
        {
          key: 'miga-media-docena',
          name: 'Sándwiches de miga (6)',
          description: 'Seis sándwiches de pan de miga, surtidos.',
          price: 7500,
          photo: 'sandwich-miga',
        },
        {
          key: 'miga-docena',
          name: 'Sándwiches de miga (12)',
          description: 'Doce sándwiches de pan de miga, surtidos.',
          price: 14000,
          photo: 'sandwich-miga',
        },
      ],
    },
  ],

  chipa: [
    {
      name: 'Chipá',
      items: [
        {
          key: 'chipa-cuarto',
          name: 'Chipá (1/4 kg)',
          description: 'Un cuarto de chipá caliente, con almidón de mandioca y queso.',
          price: 3500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'chipa',
          signature: true,
        },
        {
          key: 'chipa-medio-kilo',
          name: 'Chipá (1/2 kg)',
          description: 'Medio kilo de chipá de almidón de mandioca y queso, para compartir.',
          price: 6500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'chipa',
        },
        {
          key: 'chipa-soo',
          name: 'Chipá so’o (relleno de carne)',
          description: 'Chipá de almidón de mandioca relleno de carne picada.',
          price: 2500,
          tags: ['gluten_free'],
          photo: 'chipa',
          signature: true,
        },
        {
          key: 'chipa-anguja',
          name: 'Chipá anguja',
          description:
            'Variante tradicional del chipá de almidón de mandioca y queso, chica y crocante.',
          price: 1800,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'chipa',
        },
      ],
    },
    {
      name: 'Del horno',
      items: [
        {
          key: 'mbeju-queso',
          name: 'Mbejú con queso',
          description: 'Tortilla de almidón de mandioca con queso, hecha en sartén.',
          price: 3500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'mbeju',
        },
        {
          key: 'sopa-paraguaya-porcion',
          name: 'Sopa paraguaya (porción)',
          description: 'Torta salada de harina de maíz, queso y cebolla.',
          price: 4000,
          tags: ['vegetarian'],
          photo: 'sopa-paraguaya',
        },
        {
          key: 'chipa-guazu-porcion',
          name: 'Chipá guazú (porción)',
          description: 'Pastel de choclo fresco, queso y cebolla.',
          price: 4500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'chipa-guazu',
        },
      ],
    },
    {
      name: 'Para tomar',
      items: [
        {
          key: 'cocido-quemado',
          name: 'Cocido quemado',
          description: 'Yerba tostada con azúcar y brasa, servida caliente.',
          price: 2500,
          tags: ['vegetarian'],
          photo: 'mate',
        },
        {
          key: 'terere-jarra',
          name: 'Jarra de tereré',
          description: 'Jarra bien fría con yerba, hielo y yuyos.',
          price: 4000,
          tags: ['vegan'],
          photo: 'terere',
        },
      ],
    },
  ],

  pastry: [
    {
      name: 'Viennoiserie',
      items: [
        {
          key: 'croissant',
          name: 'Croissant de manteca',
          description: 'Masa hojaldrada con manteca, crocante por fuera.',
          price: 3200,
          tags: ['vegetarian'],
          photo: 'croissant',
          signature: true,
        },
        {
          key: 'pain-chocolat',
          name: 'Pain au chocolat',
          description: 'Masa hojaldrada rellena de chocolate.',
          price: 3600,
          tags: ['vegetarian'],
          photo: 'pain-chocolat',
        },
        {
          key: 'brioche',
          name: 'Brioche de pasas',
          description: 'Pan dulce y tierno con pasas.',
          price: 3000,
          tags: ['vegetarian'],
          photo: 'croissant',
        },
      ],
    },
    {
      name: 'Pastelería',
      items: [
        {
          key: 'tarta-frutillas',
          name: 'Tarta de frutillas',
          description: 'Masa sablée, crema pastelera y frutillas frescas.',
          price: 6500,
          tags: ['vegetarian'],
          photo: 'tart',
          signature: true,
        },
        {
          key: 'lemon-pie',
          name: 'Lemon pie',
          description: 'Crema de limón y merengue sobre masa dulce.',
          price: 6000,
          tags: ['vegetarian'],
          photo: 'tart',
        },
        {
          key: 'macarons',
          name: 'Macarons (6)',
          description: 'Seis macarons de almendra, de sabores surtidos.',
          price: 7500,
          tags: ['vegetarian', 'gluten_free'],
          photo: 'macarons',
        },
        {
          key: 'eclair',
          name: 'Éclair de chocolate',
          description: 'Masa bomba rellena de crema y bañada en chocolate.',
          price: 4500,
          tags: ['vegetarian'],
          photo: 'pain-chocolat',
        },
      ],
    },
    {
      name: 'Cafetería',
      items: [
        {
          key: 'cafe-lys',
          name: 'Café espresso',
          description: 'Café corto y aromático.',
          price: 3000,
          photo: 'espresso',
        },
        {
          key: 'chocolate-caliente',
          name: 'Chocolate caliente',
          description: 'Chocolate espeso preparado con leche.',
          price: 4500,
          tags: ['vegetarian'],
          photo: 'cafe-con-leche',
        },
      ],
    },
  ],

  sourdough: [
    {
      name: 'Panes',
      items: [
        {
          key: 'hogaza',
          name: 'Hogaza de masa madre',
          description: '48 horas de fermentación.',
          price: 7000,
          tags: ['vegan'],
          photo: 'sourdough',
          signature: true,
        },
        {
          key: 'pan-semillas',
          name: 'Pan de semillas',
          description: 'Pan de masa madre con mezcla de semillas.',
          price: 7500,
          tags: ['vegan'],
          photo: 'sourdough',
        },
        {
          key: 'focaccia',
          name: 'Focaccia de romero',
          description: 'Pan chato y esponjoso con aceite de oliva y romero.',
          price: 6000,
          tags: ['vegan'],
          photo: 'focaccia',
          signature: true,
        },
      ],
    },
    {
      name: 'Dulces',
      items: [
        {
          key: 'budin-banana',
          name: 'Budín de banana y nuez',
          description: 'Porción de budín de banana con nueces.',
          price: 5500,
          tags: ['vegetarian'],
          photo: 'budin',
        },
        {
          key: 'roll-canela',
          name: 'Roll de canela',
          description: 'Masa dulce enrollada con canela y glaseado.',
          price: 3500,
          tags: ['vegetarian'],
          photo: 'croissant',
        },
        {
          key: 'cookie-chocolate',
          name: 'Cookie de chocolate',
          description: 'Galleta grande con chips de chocolate.',
          price: 2500,
          tags: ['vegetarian'],
          photo: 'cookie',
        },
      ],
    },
    {
      name: 'Cafetería',
      items: [
        {
          key: 'cafe-filtrado-nande',
          name: 'Café filtrado',
          description: 'Café preparado por goteo, suave y aromático.',
          price: 3500,
          tags: ['vegan'],
          photo: 'filter-coffee',
        },
      ],
    },
  ],
};
