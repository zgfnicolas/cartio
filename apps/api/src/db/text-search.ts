import { sql, type SQL } from 'drizzle-orm';

// Fragmentos SQL compartidos de la búsqueda por palabras del asistente (#275): platos, comercios y
// reseñas buscan con las mismas reglas. La lógica pura (normalizar el texto, fusionar rankings) está
// en `src/lib/`. Todo lo que viene del usuario viaja como parámetro; nunca
// se arma SQL con su texto.

/**
 * Parecido mínimo (0 a 1) entre la consulta y un nombre para contarlo como una falta de ortografía
 * ("milaneza" ~ "Milanesa"). Se calibra con la evaluación de `test/eval`.
 */
export const TRIGRAM_MIN_SIMILARITY = 0.4;

/** Misma forma que los índices de trigramas: `f_unaccent(lower(...))`. */
export function unaccentLower(value: SQL | string): SQL {
  return sql`f_unaccent(lower(${value}))`;
}

/**
 * `tsquery` que acepta cualquiera de las palabras de la consulta. `plainto_tsquery` las une con AND
 * y una frase natural ("milanesa barata palermo") no coincidiría con nada; con OR, `ts_rank_cd`
 * premia los documentos que reúnen más palabras.
 */
export function anyWordTsQuery(text: string): SQL {
  return sql`replace(plainto_tsquery('spanish', f_unaccent(${text}))::text, ' & ', ' | ')::tsquery`;
}

/** Parecido (0 a 1) entre la consulta y la mejor parte de `column`, ignorando tildes y mayúsculas. */
export function trigramSimilarity(text: string, column: SQL): SQL<number> {
  return sql<number>`word_similarity(${unaccentLower(text)}, ${unaccentLower(column)})`;
}
