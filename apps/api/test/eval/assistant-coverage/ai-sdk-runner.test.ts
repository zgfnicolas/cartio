import { describe, expect, it } from 'vitest';
import { ASSISTANT_TOOL_DEFINITIONS } from '../../../src/modules/assistant/assistant-tools.ts';
import { relaxJsonSchema } from './ai-sdk-runner.ts';
import { z } from 'zod';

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

  it('se puede aplicar a las cuatro herramientas del asistente', () => {
    for (const definition of ASSISTANT_TOOL_DEFINITIONS) {
      const relaxed = relaxJsonSchema(z.toJSONSchema(definition.parameters)) as { type: string };
      expect(relaxed.type).toBe('object');
    }
  });
});
