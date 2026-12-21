import { z } from 'zod';
import { ASSISTANT_TOOL_DEFINITIONS } from './assistant-tools.ts';

// Restricciones que Groq valida en su servidor: si el modelo las incumple, rechaza toda la llamada con
// un 400 `tool_use_failed` y el bucle no puede corregirse. El ejecutor del servidor valida igual con
// el esquema Zod completo y devuelve `invalid_arguments` al modelo, así que acá no se mandan.
export const PROVIDER_VALIDATED_KEYS = new Set([
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'pattern',
  'format',
]);

/** Quita de un esquema JSON las restricciones de rango y formato, y deja tipos, enums y requeridos. */
export function relaxJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(relaxJsonSchema);
  if (typeof node !== 'object' || node === null) return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !PROVIDER_VALIDATED_KEYS.has(key))
      .map(([key, value]) => [key, relaxJsonSchema(value)]),
  );
}

/**
 * Algunos modelos mandan `null` en un campo opcional en lugar de omitirlo (#321). Los esquemas del
 * asistente son estrictos y no admiten `null`: se lo trata como ausente antes de validar.
 */
export function dropNullProperties(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== null)
      .map(([key, entry]) => [key, dropNullProperties(entry)]),
  );
}

/** Esquema JSON que recibe el modelo por herramienta: Zod sigue siendo la única fuente. */
export const ASSISTANT_MODEL_TOOL_SCHEMAS = Object.fromEntries(
  ASSISTANT_TOOL_DEFINITIONS.map((definition) => [
    definition.name,
    relaxJsonSchema(z.toJSONSchema(definition.parameters, { io: 'input' })),
  ]),
);
