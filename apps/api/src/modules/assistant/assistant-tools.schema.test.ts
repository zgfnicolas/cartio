import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { dropNullProperties, relaxJsonSchema } from './assistant-tools.schema.ts';
import { ASSISTANT_TOOL_DEFINITIONS } from './assistant-tools.ts';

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

  it('se puede aplicar a las nueve herramientas del asistente', () => {
    expect(ASSISTANT_TOOL_DEFINITIONS).toHaveLength(9);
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
