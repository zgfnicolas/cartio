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

type JsonSchemaNode = { type?: unknown; items?: unknown; properties?: Record<string, unknown> };

function isObjectArray(node: unknown): node is JsonSchemaNode & { items: JsonSchemaNode } {
  if (typeof node !== 'object' || node === null) return false;
  const { type, items } = node as JsonSchemaNode;
  return (
    type === 'array' &&
    typeof items === 'object' &&
    items !== null &&
    (items as JsonSchemaNode).type === 'object'
  );
}

/**
 * Propiedades de primer nivel que son arreglos de objetos (`sort`, `soft`), por herramienta. Con un
 * solo criterio, el modelo suele mandar el objeto suelto en lugar de un arreglo de uno (#360): Groq
 * valida el tipo en su servidor y rechaza toda la llamada con un 400 `tool_use_failed`.
 */
const SINGLE_OBJECT_ARRAY_KEYS: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  ASSISTANT_TOOL_DEFINITIONS.map((definition) => {
    const { properties = {} } = z.toJSONSchema(definition.parameters, {
      io: 'input',
    }) as JsonSchemaNode;
    const keys = Object.entries(properties)
      .filter(([, property]) => isObjectArray(property))
      .map(([key]) => key);
    return [definition.name, new Set(keys)];
  }),
);

/** En el esquema del modelo, esas propiedades aceptan el arreglo o un objeto suelto. */
function acceptSingleObject(name: string, schema: unknown): unknown {
  const keys = SINGLE_OBJECT_ARRAY_KEYS.get(name);
  const node = schema as JsonSchemaNode;
  if (!keys || keys.size === 0 || !node.properties) return schema;
  const properties = Object.fromEntries(
    Object.entries(node.properties).map(([key, property]) => {
      if (!keys.has(key) || !isObjectArray(property)) return [key, property];
      return [key, { anyOf: [property, property.items] }];
    }),
  );
  return { ...node, properties };
}

/**
 * Normaliza los argumentos que manda el modelo antes de que el ejecutor los valide con el esquema Zod
 * completo, que no cambia: descarta los `null` y envuelve en un arreglo un objeto suelto en `sort` o
 * `soft` (#360). Cualquier otra forma inválida sigue llegando tal cual y termina en `invalid_arguments`.
 */
export function normalizeModelArguments(name: string, rawArgs: unknown): unknown {
  const args = dropNullProperties(rawArgs);
  const keys = SINGLE_OBJECT_ARRAY_KEYS.get(name);
  if (!keys || typeof args !== 'object' || args === null || Array.isArray(args)) return args;
  return Object.fromEntries(
    Object.entries(args).map(([key, value]) =>
      keys.has(key) && typeof value === 'object' && value !== null && !Array.isArray(value)
        ? [key, [value]]
        : [key, value],
    ),
  );
}

/** Esquema JSON que recibe el modelo por herramienta: Zod sigue siendo la única fuente. */
export const ASSISTANT_MODEL_TOOL_SCHEMAS = Object.fromEntries(
  ASSISTANT_TOOL_DEFINITIONS.map((definition) => [
    definition.name,
    acceptSingleObject(
      definition.name,
      relaxJsonSchema(z.toJSONSchema(definition.parameters, { io: 'input' })),
    ),
  ]),
);
