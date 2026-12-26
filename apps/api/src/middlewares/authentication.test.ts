import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createAccessTokenService } from '../lib/access-token.ts';
import { errorHandler } from './problem.ts';
import { requireAuth } from './authentication.ts';

const SECRET = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
const USER_ID = '7b6cfa85-75d0-4874-9a4e-ed7fe0665cdd';
const NOW = new Date('2026-12-04T12:00:00.000Z');

function createProtectedApp(options: {
  principal?: { id: string; role: 'customer' | 'admin'; emailVerified: boolean } | null;
  failLookup?: boolean;
}) {
  const tokens = createAccessTokenService({ secret: SECRET, now: () => NOW });
  const findActivePrincipal = vi.fn(() => {
    if (options.failLookup) return Promise.reject(new Error('database credentials'));
    return Promise.resolve(
      options.principal === undefined
        ? { id: USER_ID, role: 'customer' as const, emailVerified: true }
        : options.principal,
    );
  });
  const app = express();
  app.get(
    '/private',
    requireAuth({ verifyAccessToken: (token) => tokens.verify(token), findActivePrincipal }),
    (req, res) => res.json(req.user),
  );
  app.use(errorHandler);
  return { app, tokens, findActivePrincipal };
}

describe('requireAuth', () => {
  it('returns 401 when the bearer credential is missing or malformed', async () => {
    const { app, findActivePrincipal } = createProtectedApp({});

    await request(app).get('/private').expect(401);
    await request(app).get('/private').set('Authorization', 'Basic abc').expect(401);
    expect(findActivePrincipal).not.toHaveBeenCalled();
  });

  it('attaches the current active principal after verifying the access token', async () => {
    const { app, tokens, findActivePrincipal } = createProtectedApp({});
    const token = await tokens.sign({ userId: USER_ID, role: 'customer', emailVerified: true });

    await request(app)
      .get('/private')
      .set('Authorization', `Bearer ${token}`)
      .expect(200, { id: USER_ID, role: 'customer', emailVerified: true });
    expect(findActivePrincipal).toHaveBeenCalledOnce();
  });

  it('suma la familia de la sesión cuando el token la trae', async () => {
    const { app, tokens } = createProtectedApp({});
    const familyId = 'a75bfaa3-fda9-4873-8377-ef5446611141';
    const token = await tokens.sign({
      userId: USER_ID,
      role: 'customer',
      emailVerified: true,
      familyId,
    });

    const response = await request(app).get('/private').set('Authorization', `Bearer ${token}`);

    expect(response.body).toMatchObject({ id: USER_ID, familyId });
  });

  it('rn22 rechaza un access token emitido antes de verificar el email', async () => {
    const { app, tokens } = createProtectedApp({});
    const token = await tokens.sign({ userId: USER_ID, role: 'customer', emailVerified: false });

    await request(app)
      .get('/private')
      .set('Authorization', `Bearer ${token}`)
      .expect(401)
      .expect('Content-Type', /problem\+json/);
  });

  it('returns 401 when the account is missing, deactivated, or changed global role', async () => {
    const inactive = createProtectedApp({ principal: null });
    const inactiveToken = await inactive.tokens.sign({
      userId: USER_ID,
      role: 'customer',
      emailVerified: true,
    });
    await request(inactive.app)
      .get('/private')
      .set('Authorization', `Bearer ${inactiveToken}`)
      .expect(401);

    const changedRole = createProtectedApp({
      principal: { id: USER_ID, role: 'customer', emailVerified: true },
    });
    const oldToken = await changedRole.tokens.sign({
      userId: USER_ID,
      role: 'admin',
      emailVerified: true,
    });
    await request(changedRole.app)
      .get('/private')
      .set('Authorization', `Bearer ${oldToken}`)
      .expect(401);
  });

  it('returns 401 for an invalid token and 503 when the account lookup fails', async () => {
    const invalid = createProtectedApp({});
    await request(invalid.app).get('/private').set('Authorization', 'Bearer invalid').expect(401);

    const unavailable = createProtectedApp({ failLookup: true });
    const token = await unavailable.tokens.sign({
      userId: USER_ID,
      role: 'customer',
      emailVerified: true,
    });
    await request(unavailable.app)
      .get('/private')
      .set('Authorization', `Bearer ${token}`)
      .expect(503);
  });
});
