import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adminReviewFlagListQuerySchema,
  createReviewFlagRequestSchema,
  hideReviewRequestSchema,
} from './review-flags.ts';

describe('createReviewFlagRequestSchema', () => {
  it('rn16 acepta un motivo de 5 a 500 caracteres y lo recorta', () => {
    assert.deepEqual(createReviewFlagRequestSchema.parse({ reason: '  Contenido ofensivo  ' }), {
      reason: 'Contenido ofensivo',
    });
    assert.equal(
      createReviewFlagRequestSchema.parse({ reason: 'a'.repeat(500) }).reason.length,
      500,
    );
  });

  it('rn16 rechaza motivos cortos, largos, vacíos o campos de más', () => {
    for (const body of [
      {},
      { reason: '' },
      { reason: 'abcd' },
      { reason: 'a'.repeat(501) },
      { reason: 42 },
      { reason: 'motivo válido', reviewId: crypto.randomUUID() },
    ]) {
      assert.equal(
        createReviewFlagRequestSchema.safeParse(body).success,
        false,
        JSON.stringify(body),
      );
    }
  });
});

describe('hideReviewRequestSchema', () => {
  it('acepta el cuerpo vacío o con un motivo opcional', () => {
    assert.deepEqual(hideReviewRequestSchema.parse({}), {});
    assert.deepEqual(hideReviewRequestSchema.parse({ reason: 'Spam repetido' }), {
      reason: 'Spam repetido',
    });
  });

  it('rechaza motivos largos o campos de más', () => {
    assert.equal(hideReviewRequestSchema.safeParse({ reason: 'a'.repeat(501) }).success, false);
    assert.equal(hideReviewRequestSchema.safeParse({ status: 'hidden' }).success, false);
  });
});

describe('adminReviewFlagListQuerySchema', () => {
  it('pagina con limit por defecto en 20 y cursor opcional', () => {
    assert.deepEqual(adminReviewFlagListQuerySchema.parse({}), { limit: 20 });
    assert.deepEqual(adminReviewFlagListQuerySchema.parse({ limit: '50', cursor: 'abc' }), {
      limit: 50,
      cursor: 'abc',
    });
    assert.equal(adminReviewFlagListQuerySchema.safeParse({ limit: 0 }).success, false);
    assert.equal(adminReviewFlagListQuerySchema.safeParse({ limit: 51 }).success, false);
  });
});
