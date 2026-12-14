import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { createAccessTokenService, InvalidAccessTokenError } from './access-token.ts';

const SECRET = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
const USER_ID = '7b6cfa85-75d0-4874-9a4e-ed7fe0665cdd';
const initialTime = new Date('2026-12-04T12:00:00.000Z');

describe('access token service', () => {
  it('emits and verifies a short-lived token with the current principal claims', async () => {
    const service = createAccessTokenService({ secret: SECRET, now: () => initialTime });
    const token = await service.sign({ userId: USER_ID, role: 'customer', emailVerified: true });

    await expect(service.verify(token)).resolves.toEqual({
      userId: USER_ID,
      role: 'customer',
      emailVerified: true,
      issuedAt: initialTime.getTime() / 1000,
    });
  });

  it('rejects a token after its 15-minute lifetime', async () => {
    let currentTime = new Date(initialTime);
    const service = createAccessTokenService({ secret: SECRET, now: () => currentTime });
    const token = await service.sign({ userId: USER_ID, role: 'customer', emailVerified: false });
    currentTime = new Date(initialTime.getTime() + 15 * 60_000 + 1);

    await expect(service.verify(token)).rejects.toBeInstanceOf(InvalidAccessTokenError);
  });

  it('conserva la familia cuando el access token está asociado a una sesión', async () => {
    const service = createAccessTokenService({ secret: SECRET, now: () => initialTime });
    const familyId = '1ebc6069-0a57-4a4e-81e1-94c58728c9b3';
    const accessToken = await service.sign({
      userId: USER_ID,
      role: 'customer',
      emailVerified: true,
      familyId,
    });
    await expect(service.verify(accessToken)).resolves.toMatchObject({ familyId });
  });

  it('rejects a token signed with another key', async () => {
    const token = await createAccessTokenService({ secret: SECRET, now: () => initialTime }).sign({
      userId: USER_ID,
      role: 'customer',
      emailVerified: false,
    });

    await expect(
      createAccessTokenService({ secret: `${SECRET}different`, now: () => initialTime }).verify(
        token,
      ),
    ).rejects.toBeInstanceOf(InvalidAccessTokenError);
  });

  it('rejects tokens with the wrong algorithm, type, issuer, audience, or claims', async () => {
    const service = createAccessTokenService({ secret: SECRET, now: () => initialTime });
    const key = new TextEncoder().encode(SECRET);
    const cases = [
      {
        alg: 'HS384',
        typ: 'at+jwt',
        issuer: 'cartio-api',
        audience: 'cartio-web',
        payload: { role: 'customer', ev: true },
      },
      {
        alg: 'HS256',
        typ: 'JWT',
        issuer: 'cartio-api',
        audience: 'cartio-web',
        payload: { role: 'customer', ev: true },
      },
      {
        alg: 'HS256',
        typ: 'at+jwt',
        issuer: 'another-issuer',
        audience: 'cartio-web',
        payload: { role: 'customer', ev: true },
      },
      {
        alg: 'HS256',
        typ: 'at+jwt',
        issuer: 'cartio-api',
        audience: 'another-audience',
        payload: { role: 'customer', ev: true },
      },
      {
        alg: 'HS256',
        typ: 'at+jwt',
        issuer: 'cartio-api',
        audience: 'cartio-web',
        payload: { role: 'owner', ev: true },
      },
    ] as const;

    for (const item of cases) {
      const token = await new SignJWT(item.payload)
        .setProtectedHeader({ alg: item.alg, typ: item.typ })
        .setSubject(USER_ID)
        .setIssuer(item.issuer)
        .setAudience(item.audience)
        .setIssuedAt(Math.floor(initialTime.getTime() / 1000))
        .setExpirationTime(Math.floor(initialTime.getTime() / 1000) + 900)
        .setJti('1ebc6069-0a57-4a4e-81e1-94c58728c9b3')
        .sign(key);

      await expect(service.verify(token)).rejects.toBeInstanceOf(InvalidAccessTokenError);
    }
  });

  it('does not accept secrets shorter than 32 bytes', () => {
    expect(() => createAccessTokenService({ secret: 'corto' })).toThrow(/32 bytes/);
  });
});
