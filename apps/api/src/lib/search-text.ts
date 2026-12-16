// Texto de la búsqueda del asistente (#275). Lógica pura: sin acceso a la base.

/** Texto de la consulta sin puntuación ni espacios de más. Las tildes y las mayúsculas las saca la base. */
export function normalizeSearchText(text: string): string {
  return text
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}
