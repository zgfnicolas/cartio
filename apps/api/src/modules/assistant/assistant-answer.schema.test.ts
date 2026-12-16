import { describe, expect, it } from 'vitest';
import { assistantModelAnswerSchema } from './assistant-answer.schema.ts';

const MERCHANT_ID = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const recommendation = { merchantId: MERCHANT_ID, reviewIds: [], reason: 'Tiene buen asado.' };

describe('assistantModelAnswerSchema', () => {
  it('rn30 acepta un message vacío porque el servidor arma su propio texto', () => {
    // #260: gpt-oss devolvía message "" y se rechazaba una respuesta buena.
    const result = assistantModelAnswerSchema.safeParse({
      answerable: true,
      message: '',
      recommendations: [recommendation],
    });

    expect(result.success).toBe(true);
  });

  it('rn30 sigue limitando el message a 400 caracteres', () => {
    const result = assistantModelAnswerSchema.safeParse({
      answerable: false,
      message: 'x'.repeat(401),
      recommendations: [],
    });

    expect(result.success).toBe(false);
  });

  it('rn30 sigue exigiendo ids válidos y coherencia entre answerable y recommendations', () => {
    expect(
      assistantModelAnswerSchema.safeParse({
        answerable: true,
        message: '',
        recommendations: [],
      }).success,
    ).toBe(false);
    expect(
      assistantModelAnswerSchema.safeParse({
        answerable: true,
        message: '',
        recommendations: [{ ...recommendation, merchantId: 'no-es-un-uuid' }],
      }).success,
    ).toBe(false);
  });
});
