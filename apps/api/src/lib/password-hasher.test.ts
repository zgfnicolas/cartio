import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password-hasher.ts';

describe('password hasher', () => {
  it('hashes with Argon2id and verifies only the original password', async () => {
    const password = 'una-contraseña-larga-de-prueba';
    const hash = await hashPassword(password);

    expect(hash).not.toContain(password);
    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword(hash, password)).resolves.toBe(true);
    await expect(verifyPassword(hash, 'otra-contraseña')).resolves.toBe(false);
  });

  it('uses a fresh salt for every hash', async () => {
    const password = 'una-contraseña-larga-de-prueba';

    await expect(hashPassword(password)).resolves.not.toBe(await hashPassword(password));
  });

  it('rejects a malformed stored hash without throwing', async () => {
    await expect(verifyPassword('not-an-argon-hash', 'contraseña')).resolves.toBe(false);
  });
});
