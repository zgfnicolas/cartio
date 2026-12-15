// Set de evaluación de la búsqueda del asistente (#275). Mide el retrieval (herramientas de
// platos, comercios y reseñas), no la respuesta del modelo: eso lo mide el golden set de #103.
//
// Cada consulta dice qué es relevante con una expresión regular sobre el texto normalizado
// (minúsculas y sin tildes) de cada fila del seed. Así el set no depende de ids que cambian con la
// semilla: la verdad se calcula sobre toda la tabla y se compara con lo que devolvió la búsqueda.
// Las consultas "sin datos" no tienen filas relevantes: lo que se mide es que no devuelvan ruido.

export type EvalTool = 'menu' | 'merchants' | 'reviews';

export type EvalKind = 'simple' | 'plural' | 'accents' | 'typo' | 'phrase' | 'no-data';

export type EvalCase = {
  id: string;
  tool: EvalTool;
  kind: EvalKind;
  query: string;
  /** Sobre el texto normalizado de la fila: plato (nombre, descripción y comercio), comercio (nombre y tipo) o reseña (título y 300 caracteres). */
  relevant: RegExp;
};

export function normalizeForEval(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export const evalCases: readonly EvalCase[] = [
  // Platos
  { id: 'm01', tool: 'menu', kind: 'simple', query: 'milanesa', relevant: /milanesa/ },
  { id: 'm02', tool: 'menu', kind: 'plural', query: 'milanesas', relevant: /milanesa/ },
  { id: 'm03', tool: 'menu', kind: 'accents', query: 'Milanésa napolitana', relevant: /milanesa/ },
  { id: 'm04', tool: 'menu', kind: 'typo', query: 'milaneza', relevant: /milanesa/ },
  {
    id: 'm05',
    tool: 'menu',
    kind: 'typo',
    query: 'hamburgesa',
    relevant: /hamburguesa|smash|burger/,
  },
  { id: 'm06', tool: 'menu', kind: 'plural', query: 'empanadas', relevant: /empanada/ },
  { id: 'm07', tool: 'menu', kind: 'typo', query: 'empanda de carne', relevant: /empanada/ },
  { id: 'm08', tool: 'menu', kind: 'plural', query: 'medialunas', relevant: /medialuna/ },
  { id: 'm09', tool: 'menu', kind: 'accents', query: 'cafe con leche', relevant: /cafe con leche/ },
  { id: 'm10', tool: 'menu', kind: 'typo', query: 'probolleta', relevant: /provoleta/ },
  { id: 'm11', tool: 'menu', kind: 'accents', query: 'chipa', relevant: /chipa/ },
  { id: 'm12', tool: 'menu', kind: 'simple', query: 'lomito', relevant: /lomito/ },
  {
    id: 'm13',
    tool: 'menu',
    kind: 'phrase',
    query: 'quiero comer pescado',
    relevant: /pescado|surubi|dorado|sushi|salmon|rabas|roll/,
  },
  {
    id: 'm14',
    tool: 'menu',
    kind: 'phrase',
    query: 'algo vegano para cenar',
    relevant: /vegan|lenteja|vegetal/,
  },
  {
    id: 'm15',
    tool: 'menu',
    kind: 'phrase',
    query: 'helado de dulce de leche',
    relevant: /helado|cucurucho|gelato|dulce de leche/,
  },
  { id: 'm16', tool: 'menu', kind: 'phrase', query: 'ramen con cerdo', relevant: /ramen/ },
  { id: 'm17', tool: 'menu', kind: 'no-data', query: 'tacos al pastor', relevant: /taco/ },

  // Comercios
  { id: 'c01', tool: 'merchants', kind: 'accents', query: 'fogon', relevant: /fogon/ },
  { id: 'c02', tool: 'merchants', kind: 'simple', query: 'parrilla', relevant: /parrilla/ },
  {
    id: 'c03',
    tool: 'merchants',
    kind: 'accents',
    query: 'heladeria costanera',
    relevant: /costanera/,
  },
  { id: 'c04', tool: 'merchants', kind: 'accents', query: 'cafe aurora', relevant: /aurora/ },
  { id: 'c05', tool: 'merchants', kind: 'typo', query: 'burguer taragui', relevant: /taragui/ },
  { id: 'c06', tool: 'merchants', kind: 'simple', query: 'sushi', relevant: /sushi/ },
  { id: 'c07', tool: 'merchants', kind: 'typo', query: 'pizeria', relevant: /pizz/ },
  {
    id: 'c08',
    tool: 'merchants',
    kind: 'phrase',
    query: 'un lugar tranquilo para tomar un café',
    relevant: /cafe/,
  },
  {
    id: 'c09',
    tool: 'merchants',
    kind: 'phrase',
    query: 'una heladería para ir con los chicos',
    relevant: /ice_cream_shop|helad/,
  },
  {
    id: 'c10',
    tool: 'merchants',
    kind: 'phrase',
    query: 'empanadas para llevar',
    relevant: /empanada/,
  },
  {
    id: 'c11',
    tool: 'merchants',
    kind: 'no-data',
    query: 'restaurante coreano',
    relevant: /corean/,
  },

  // Reseñas
  { id: 'r01', tool: 'reviews', kind: 'simple', query: 'milanesa', relevant: /milanesa/ },
  { id: 'r02', tool: 'reviews', kind: 'accents', query: 'chipa', relevant: /chipa/ },
  { id: 'r03', tool: 'reviews', kind: 'simple', query: 'pizza', relevant: /pizza/ },
  { id: 'r04', tool: 'reviews', kind: 'simple', query: 'helado', relevant: /helado/ },
  { id: 'r05', tool: 'reviews', kind: 'phrase', query: 'buenísimo el café', relevant: /cafe/ },
  { id: 'r06', tool: 'reviews', kind: 'no-data', query: 'tacos', relevant: /taco/ },
];
