// Con node:test y el type stripping de Node 26, sin dependencias. Pasa a Vitest en la Fase 3.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeDatabaseTarget, resolveDatabaseUrl } from './database-url.ts';

describe('resolveDatabaseUrl', () => {
  it('usa DATABASE_URL cuando está definida, aunque haya DB_PORT', () => {
    const url = 'postgresql://user:secret@pooler.example.com:6543/postgres';
    assert.equal(resolveDatabaseUrl({ DATABASE_URL: url, DB_PORT: '5433' }), url);
  });

  it('usa DATABASE_URL en producción', () => {
    const url = 'postgresql://user:secret@pooler.example.com:6543/postgres';
    assert.equal(resolveDatabaseUrl({ NODE_ENV: 'production', DATABASE_URL: url }), url);
  });

  it('arma la URL de Docker con DB_PORT si no hay DATABASE_URL', () => {
    assert.equal(
      resolveDatabaseUrl({ DB_PORT: '5433' }),
      'postgresql://cartio:cartio@localhost:5433/cartio',
    );
  });

  it('usa el puerto 5432 si no hay DATABASE_URL ni DB_PORT', () => {
    assert.equal(resolveDatabaseUrl({}), 'postgresql://cartio:cartio@localhost:5432/cartio');
  });

  it('trata DATABASE_URL y DB_PORT vacíos como no definidos', () => {
    assert.equal(
      resolveDatabaseUrl({ DATABASE_URL: '  ', DB_PORT: '' }),
      'postgresql://cartio:cartio@localhost:5432/cartio',
    );
  });

  it('falla en producción si falta DATABASE_URL, aunque haya DB_PORT', () => {
    assert.throws(
      () => resolveDatabaseUrl({ NODE_ENV: 'production', DB_PORT: '5433' }),
      /Falta DATABASE_URL/,
    );
  });

  for (const valid of ['1', '65535', ' 5433 ']) {
    it(`acepta DB_PORT en el rango: "${valid}"`, () => {
      assert.equal(
        resolveDatabaseUrl({ DB_PORT: valid }),
        `postgresql://cartio:cartio@localhost:${valid.trim()}/cartio`,
      );
    });
  }

  for (const invalid of ['abc', '0', '65536', '70000', '54.32', '-1']) {
    it(`rechaza DB_PORT inválido: "${invalid}"`, () => {
      assert.throws(() => resolveDatabaseUrl({ DB_PORT: invalid }), /DB_PORT inválido/);
    });
  }
});

describe('describeDatabaseTarget', () => {
  it('muestra host, puerto y base sin usuario ni contraseña', () => {
    const label = describeDatabaseTarget(
      'postgresql://user:secret@pooler.example.com:6543/postgres',
    );
    assert.equal(label, 'pooler.example.com:6543/postgres');
    assert.doesNotMatch(label, /secret|user/);
  });

  it('muestra un host IPv6 local', () => {
    assert.equal(describeDatabaseTarget('postgresql://u:p@[::1]:5433/cartio'), '[::1]:5433/cartio');
  });

  it('rechaza una URL inválida sin mostrar la contraseña en el error', () => {
    assert.throws(
      () => describeDatabaseTarget('postgresql://user:s3cr3t@[mal/db'),
      (error: unknown) =>
        error instanceof Error &&
        /no es una URL válida/.test(error.message) &&
        !JSON.stringify({ ...error, message: error.message }).includes('s3cr3t') &&
        error.cause === undefined,
    );
  });

  it('muestra el 5432 cuando la URL no trae puerto', () => {
    assert.equal(
      describeDatabaseTarget('postgresql://cartio:cartio@localhost/cartio'),
      'localhost:5432/cartio',
    );
  });
});
