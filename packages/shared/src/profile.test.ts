import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  confirmPhotoRequestSchema,
  photoUploadRequestSchema,
  registerRequestSchema,
  updateProfileRequestSchema,
} from './index.ts';

describe('updateProfileRequestSchema', () => {
  it('acepta un nombre y lo recorta', () => {
    assert.deepEqual(updateProfileRequestSchema.parse({ name: '  Ana  ' }), { name: 'Ana' });
  });

  it('rn22 rechaza el email: no se puede editar', () => {
    const result = updateProfileRequestSchema.safeParse({ name: 'Ana', email: 'a@example.test' });
    assert.equal(result.success, false);
  });

  it('rechaza un nombre vacío o de más de 80 caracteres', () => {
    assert.equal(updateProfileRequestSchema.safeParse({ name: '   ' }).success, false);
    assert.equal(updateProfileRequestSchema.safeParse({ name: 'a'.repeat(81) }).success, false);
    assert.equal(updateProfileRequestSchema.safeParse({ name: 'a'.repeat(80) }).success, true);
    // El error dice el límite, no solo "Revisá el nombre".
    assert.equal(
      updateProfileRequestSchema.safeParse({ name: 'a'.repeat(81) }).error?.issues[0]?.message,
      'Usá 80 caracteres como máximo',
    );
  });

  it('rechaza un nombre con el carácter nulo y lo dice', () => {
    const result = updateProfileRequestSchema.safeParse({ name: 'con\0nulo' });
    assert.equal(result.success, false);
    assert.equal(result.error?.issues[0]?.message, 'Revisá el nombre');
  });

  it('valida el nombre igual que el registro', () => {
    const registration = { email: 'a@example.test', password: 'frase larga', termsAccepted: true };
    for (const name of ['', 'a'.repeat(81), 'con\0nulo', 'Ana']) {
      assert.equal(
        registerRequestSchema.safeParse({ ...registration, name }).success,
        updateProfileRequestSchema.safeParse({ name }).success,
        name,
      );
    }
  });
});

describe('photoUploadRequestSchema', () => {
  it('rn17 acepta JPG, PNG y WebP y rechaza otros tipos', () => {
    for (const contentType of ['image/jpeg', 'image/png', 'image/webp']) {
      assert.equal(photoUploadRequestSchema.safeParse({ contentType }).success, true, contentType);
    }
    for (const contentType of ['image/gif', 'text/html', 'image/svg+xml']) {
      assert.equal(photoUploadRequestSchema.safeParse({ contentType }).success, false, contentType);
    }
  });
});

describe('confirmPhotoRequestSchema', () => {
  it('rechaza campos de más y rutas vacías o demasiado largas', () => {
    assert.equal(confirmPhotoRequestSchema.safeParse({ path: '' }).success, false);
    assert.equal(confirmPhotoRequestSchema.safeParse({ path: 'a'.repeat(201) }).success, false);
    assert.equal(
      confirmPhotoRequestSchema.safeParse({ path: 'avatars/x.png', url: 'https://x' }).success,
      false,
    );
  });
});
