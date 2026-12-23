import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  ASSISTANT_MODEL_TOOL_SCHEMAS,
  dropNullProperties,
  normalizeModelArguments,
  relaxJsonSchema,
} from './assistant-tools.schema.ts';
import { ASSISTANT_TOOL_DEFINITIONS, searchDishesToolInputSchema } from './assistant-tools.ts';

describe('relaxJsonSchema', () => {
  it('quita las restricciones de rango y formato, anidadas incluidas', () => {
    const relaxed = relaxJsonSchema(
      z.toJSONSchema(
        z.strictObject({
          query: z.string().min(2).max(200),
          ids: z.array(z.uuid()).min(1).max(4),
          limit: z.int().min(1).max(10),
        }),
      ),
    );
    const text = JSON.stringify(relaxed);
    for (const key of [
      'minLength',
      'maxLength',
      'minItems',
      'maxItems',
      'minimum',
      'maximum',
      'format',
    ]) {
      expect(text).not.toContain(`"${key}"`);
    }
  });

  it('conserva los tipos, los valores permitidos y los campos requeridos', () => {
    const relaxed = relaxJsonSchema(
      z.toJSONSchema(z.strictObject({ sort: z.enum(['a', 'b']), query: z.string().min(2) })),
    ) as { required: string[]; properties: { sort: { enum: string[] }; query: { type: string } } };
    expect(relaxed.required).toEqual(['sort', 'query']);
    expect(relaxed.properties.sort.enum).toEqual(['a', 'b']);
    expect(relaxed.properties.query.type).toBe('string');
  });

  it('en modo de entrada, un campo con valor por defecto no es obligatorio', () => {
    // Con el modo de salida, `near` y `openNow` salían como requeridos y Groq rechazaba la llamada.
    const relaxed = relaxJsonSchema(
      z.toJSONSchema(z.strictObject({ query: z.string(), near: z.boolean().default(false) }), {
        io: 'input',
      }),
    ) as { required: string[] };
    expect(relaxed.required).toEqual(['query']);
  });

  it('ninguna herramienta del asistente exige campos con valor por defecto', () => {
    for (const definition of ASSISTANT_TOOL_DEFINITIONS) {
      const relaxed = relaxJsonSchema(z.toJSONSchema(definition.parameters, { io: 'input' })) as {
        required?: string[];
      };
      expect(relaxed.required ?? []).not.toContain('near');
      expect(relaxed.required ?? []).not.toContain('openNow');
      expect(relaxed.required ?? []).not.toContain('limit');
    }
  });

  it('se puede aplicar a las once herramientas del asistente', () => {
    expect(ASSISTANT_TOOL_DEFINITIONS).toHaveLength(11);
    for (const definition of ASSISTANT_TOOL_DEFINITIONS) {
      const relaxed = relaxJsonSchema(z.toJSONSchema(definition.parameters)) as { type: string };
      expect(relaxed.type).toBe('object');
    }
  });
});

describe('dropNullProperties', () => {
  it('un null en un campo opcional cuenta como ausente, también anidado', () => {
    expect(
      dropNullProperties({ query: 'pizza', maxPrice: null, moment: { day: null, time: '21:00' } }),
    ).toEqual({ query: 'pizza', moment: { time: '21:00' } });
  });

  it('no toca arreglos ni valores que no son objetos', () => {
    expect(dropNullProperties(['a', null])).toEqual(['a', null]);
    expect(dropNullProperties('texto')).toBe('texto');
    expect(dropNullProperties(null)).toBeNull();
  });
});

type ModelProperty = { type?: string; anyOf?: Array<{ type?: string }> };
const modelProperties = (name: string) =>
  (ASSISTANT_MODEL_TOOL_SCHEMAS[name] as { properties: Record<string, ModelProperty> }).properties;

describe('esquema del modelo con un objeto suelto (#360)', () => {
  it('rn30 sort y soft aceptan un arreglo o un objeto suelto en las dos búsquedas', () => {
    for (const name of ['search_dishes', 'search_merchants']) {
      for (const key of ['sort', 'soft']) {
        const property = modelProperties(name)[key];
        expect(property?.anyOf?.map((option) => option.type)).toEqual(['array', 'object']);
      }
    }
  });

  it('ninguna otra propiedad cambia de forma respecto del esquema relajado', () => {
    for (const definition of ASSISTANT_TOOL_DEFINITIONS) {
      const relaxed = relaxJsonSchema(z.toJSONSchema(definition.parameters, { io: 'input' })) as {
        properties: Record<string, unknown>;
      };
      for (const [key, property] of Object.entries(modelProperties(definition.name))) {
        if (property.anyOf && ['sort', 'soft'].includes(key)) continue;
        expect(property).toEqual(relaxed.properties[key]);
      }
    }
  });
});

describe('normalizeModelArguments', () => {
  it('rn30 envuelve en un arreglo un sort o un soft que llega como objeto', () => {
    expect(
      normalizeModelArguments('search_dishes', {
        query: 'pizza',
        sort: { by: 'score', direction: 'desc' },
        soft: { preference: 'cheap', weight: 1 },
      }),
    ).toEqual({
      query: 'pizza',
      sort: [{ by: 'score', direction: 'desc' }],
      soft: [{ preference: 'cheap', weight: 1 }],
    });
  });

  it('deja igual un arreglo y sigue descartando los null', () => {
    expect(
      normalizeModelArguments('search_merchants', {
        sort: [{ by: 'price', direction: 'asc' }],
        maxSpendPerPersonCents: null,
      }),
    ).toEqual({ sort: [{ by: 'price', direction: 'asc' }] });
  });

  it('no envuelve otras formas inválidas: el esquema Zod las sigue rechazando', () => {
    const asString = normalizeModelArguments('search_dishes', { sort: 'score' });
    expect(asString).toEqual({ sort: 'score' });
    expect(searchDishesToolInputSchema.safeParse(asString).success).toBe(false);

    const tooMany = normalizeModelArguments('search_dishes', {
      sort: [{ by: 'score' }, { by: 'price' }, { by: 'distance' }, { by: 'novelty' }],
    });
    expect(searchDishesToolInputSchema.safeParse(tooMany).success).toBe(false);
  });

  it('no toca herramientas sin arreglos de objetos ni objetos que sí lo son', () => {
    // Se elige por la forma del esquema, no por nombre: sigue valiendo si una herramienta cambia.
    const withoutObjectArrays = ASSISTANT_TOOL_DEFINITIONS.map(({ name }) => name).filter((name) =>
      Object.values(modelProperties(name)).every((property) => !property.anyOf),
    );
    expect(withoutObjectArrays.length).toBeGreaterThan(0);
    for (const name of withoutObjectArrays) {
      expect(normalizeModelArguments(name, { sort: { by: 'score' } })).toEqual({
        sort: { by: 'score' },
      });
    }
    expect(normalizeModelArguments('herramienta_inexistente', { sort: { by: 'score' } })).toEqual({
      sort: { by: 'score' },
    });

    const args = { merchantId: 'x', minAspectScore: { aspect: 'service', min: 4 } };
    expect(normalizeModelArguments('search_merchants', args)).toEqual(args);
  });
});
