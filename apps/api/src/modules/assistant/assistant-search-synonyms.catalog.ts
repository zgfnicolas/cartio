export const SEARCH_SYNONYM_TARGET_KINDS = [
  'canonical_term',
  'menu_item_tag',
  'merchant_type',
  'menu_category',
  'service',
  'payment_method',
  'occasion',
  'meal_time',
  'service_mode',
  'wait_time',
  'review_tag',
] as const;

export type SearchSynonymTargetKind = (typeof SEARCH_SYNONYM_TARGET_KINDS)[number];

export interface SearchSynonymSeed {
  term: string;
  targetKind: SearchSynonymTargetKind;
  targetValue: string;
}

// Catálogo curado de lunfardo, abreviaturas y regionalismos rioplatenses (#331).
// Todos los `term` van normalizados (minúsculas, sin tildes) para coincidencia directa.
export const DEFAULT_SEARCH_SYNONYMS: readonly SearchSynonymSeed[] = [
  // Términos canónicos para expandir búsqueda por palabras.
  { term: 'birra', targetKind: 'canonical_term', targetValue: 'cerveza' },
  { term: 'chori', targetKind: 'canonical_term', targetValue: 'choripan' },
  { term: 'milanga', targetKind: 'canonical_term', targetValue: 'milanesa' },
  { term: 'mila', targetKind: 'canonical_term', targetValue: 'milanesa' },
  { term: 'morfar', targetKind: 'canonical_term', targetValue: 'comer' },
  { term: 'morfi', targetKind: 'canonical_term', targetValue: 'comida' },
  { term: 'cafecito', targetKind: 'canonical_term', targetValue: 'cafe' },
  { term: 'helado de agua', targetKind: 'canonical_term', targetValue: 'palito' },
  { term: 'pizza a la piedra', targetKind: 'canonical_term', targetValue: 'pizza' },
  { term: 'burga', targetKind: 'canonical_term', targetValue: 'hamburguesa' },
  { term: 'hambur', targetKind: 'canonical_term', targetValue: 'hamburguesa' },
  { term: 'lomo', targetKind: 'canonical_term', targetValue: 'lomito' },
  { term: 'empa', targetKind: 'canonical_term', targetValue: 'empanada' },
  { term: 'sanguche', targetKind: 'canonical_term', targetValue: 'sandwich' },
  { term: 'sanguchito', targetKind: 'canonical_term', targetValue: 'sandwich' },
  { term: 'panchito', targetKind: 'canonical_term', targetValue: 'pancho' },
  { term: 'papas', targetKind: 'canonical_term', targetValue: 'papas fritas' },
  { term: 'gaseosa', targetKind: 'canonical_term', targetValue: 'bebida' },
  { term: 'birreria', targetKind: 'canonical_term', targetValue: 'cerveceria' },
  { term: 'chipacito', targetKind: 'canonical_term', targetValue: 'chipa' },

  // Etiquetas de platos.
  { term: 'veggie', targetKind: 'menu_item_tag', targetValue: 'vegetarian' },
  { term: 'vegetariano', targetKind: 'menu_item_tag', targetValue: 'vegetarian' },
  { term: 'vegetariana', targetKind: 'menu_item_tag', targetValue: 'vegetarian' },
  { term: 'sin tacc', targetKind: 'menu_item_tag', targetValue: 'gluten_free' },
  { term: 'celiaco', targetKind: 'menu_item_tag', targetValue: 'gluten_free' },
  { term: 'celiaca', targetKind: 'menu_item_tag', targetValue: 'gluten_free' },
  { term: 'apto celiaco', targetKind: 'menu_item_tag', targetValue: 'gluten_free' },
  { term: 'sin gluten', targetKind: 'menu_item_tag', targetValue: 'gluten_free' },
  { term: 'sin lactosa', targetKind: 'menu_item_tag', targetValue: 'lactose_free' },
  { term: 'vegano', targetKind: 'menu_item_tag', targetValue: 'vegan' },
  { term: 'vegana', targetKind: 'menu_item_tag', targetValue: 'vegan' },
  { term: 'picante', targetKind: 'menu_item_tag', targetValue: 'spicy' },

  // Categorías del menú.
  { term: 'facturas', targetKind: 'menu_category', targetValue: 'Panadería' },
  { term: 'medialunas', targetKind: 'menu_category', targetValue: 'Panadería' },
  { term: 'postre', targetKind: 'menu_category', targetValue: 'Postres' },
  { term: 'dulce', targetKind: 'menu_category', targetValue: 'Postres' },

  // Tipos de comercio.
  { term: 'heladeria', targetKind: 'merchant_type', targetValue: 'ice_cream_shop' },
  { term: 'cafeteria', targetKind: 'merchant_type', targetValue: 'cafe' },
  { term: 'panaderia', targetKind: 'merchant_type', targetValue: 'bakery' },
  { term: 'rotiseria', targetKind: 'merchant_type', targetValue: 'fast_food' },
  { term: 'parrilla', targetKind: 'merchant_type', targetValue: 'restaurant' },
  // #360: "un restaurante" y "un café" piden el lugar; "café" se lee como cafetería.
  { term: 'restaurante', targetKind: 'merchant_type', targetValue: 'restaurant' },
  { term: 'restaurant', targetKind: 'merchant_type', targetValue: 'restaurant' },
  { term: 'cafe', targetKind: 'merchant_type', targetValue: 'cafe' },

  // Servicios, medios de pago, ocasiones, momentos y rasgos de reseñas.
  { term: 'para llevar', targetKind: 'service', targetValue: 'takeaway' },
  { term: 'envio', targetKind: 'service', targetValue: 'delivery' },
  { term: 'patio', targetKind: 'service', targetValue: 'outdoor_seating' },
  { term: 'vereda', targetKind: 'service', targetValue: 'outdoor_seating' },
  { term: 'cochera', targetKind: 'service', targetValue: 'parking' },
  { term: 'mp', targetKind: 'payment_method', targetValue: 'transfer' },
  { term: 'mercado pago', targetKind: 'payment_method', targetValue: 'transfer' },
  { term: 'cita', targetKind: 'occasion', targetValue: 'couple' },
  { term: 'chicos', targetKind: 'occasion', targetValue: 'family' },
  { term: 'merendar', targetKind: 'meal_time', targetValue: 'afternoon_snack' },
  { term: 'almuerzo', targetKind: 'meal_time', targetValue: 'lunch' },
  { term: 'cenar', targetKind: 'meal_time', targetValue: 'dinner' },
  { term: 'laburar', targetKind: 'review_tag', targetValue: 'work_friendly' },
  { term: 'compu', targetKind: 'review_tag', targetValue: 'work_friendly' },
  { term: 'porciones grandes', targetKind: 'review_tag', targetValue: 'generous_portions' },
];
