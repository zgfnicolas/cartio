import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { problemDetailsSchema } from './index.ts';

const problem = {
  type: 'about:blank',
  title: 'Revisá los datos enviados',
  status: 400,
  code: 'validation_failed',
};

describe('problemDetailsSchema', () => {
  it('acepta el error que emite la API, con y sin requestId', () => {
    assert.deepEqual(problemDetailsSchema.parse(problem), problem);
    const withRequestId = { ...problem, requestId: 'req-1' };
    assert.deepEqual(problemDetailsSchema.parse(withRequestId), withRequestId);
  });

  it('conserva los campos extra que la API pueda sumar', () => {
    const extended = { ...problem, errors: [{ path: 'email' }] };
    assert.deepEqual(problemDetailsSchema.parse(extended), extended);
  });

  it('acepta los extremos 400 y 599 de status', () => {
    for (const status of [400, 599]) {
      assert.equal(problemDetailsSchema.safeParse({ ...problem, status }).success, true);
    }
  });

  it('rechaza un status que no es un entero de error', () => {
    for (const status of [200, 399, 600, 400.5, '400']) {
      assert.equal(problemDetailsSchema.safeParse({ ...problem, status }).success, false);
    }
  });

  it('rechaza un code vacío o ausente', () => {
    assert.equal(problemDetailsSchema.safeParse({ ...problem, code: '' }).success, false);
    const withoutCode = { ...problem, code: undefined };
    assert.equal(problemDetailsSchema.safeParse(withoutCode).success, false);
  });
});
