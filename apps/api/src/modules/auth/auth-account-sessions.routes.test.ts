import type { RequestHandler } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createAccountSessionsRouter } from './auth-account-sessions.routes.ts';
import {
  AccountSessionError,
  type AccountSessionsService,
} from './auth-account-sessions.service.ts';

const userId = '5acf62c6-bad3-4b52-88d1-50214def5e54';
const familyId = 'a75bfaa3-fda9-4873-8377-ef5446611141';
const sessionId = '956d6024-eda4-4f9b-bec7-295b56cf157b';
const base = '/api/v1/me/sessions';

const authenticated: RequestHandler = (req, _res, next) => {
  req.user = { id: userId, role: 'customer', emailVerified: false, familyId };
  next();
};

function setup(authenticate: RequestHandler | undefined = authenticated) {
  const service = {
    list: vi
      .fn<AccountSessionsService['list']>()
      .mockResolvedValue({ items: [], sharedAccount: false }),
    revoke: vi.fn<AccountSessionsService['revoke']>().mockResolvedValue(undefined),
    revokeOthers: vi.fn<AccountSessionsService['revokeOthers']>().mockResolvedValue(undefined),
  };
  const app = createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    profile: createAccountSessionsRouter(service, authenticate),
  });
  return { http: request(app), service };
}

describe('rutas de sesiones propias', () => {
  it('rn22 lista las sesiones de un usuario sin verificar, sin caché', async () => {
    const { http, service } = setup();

    const response = await http.get(base).expect(200);

    expect(response.body).toEqual({ items: [], sharedAccount: false });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(service.list).toHaveBeenCalledExactlyOnceWith({ userId, familyId });
  });

  it('cierra una sesión y las demás con 204', async () => {
    const { http, service } = setup();

    await http.delete(`${base}/${sessionId}`).expect(204);
    await http.post(`${base}/revoke-others`).expect(204);

    expect(service.revoke).toHaveBeenCalledExactlyOnceWith({ userId, familyId }, sessionId);
    expect(service.revokeOthers).toHaveBeenCalledExactlyOnceWith({ userId, familyId });
  });

  it('rechaza con 400 un id que no es UUID y un cuerpo con campos', async () => {
    const { http, service } = setup();

    await http
      .delete(`${base}/abc`)
      .expect(400)
      .expect('Content-Type', /problem\+json/);
    await http
      .post(`${base}/revoke-others`)
      .send({ userId })
      .expect(400)
      .expect('Content-Type', /problem\+json/);

    expect(service.revoke).not.toHaveBeenCalled();
    expect(service.revokeOthers).not.toHaveBeenCalled();
  });

  it.each([
    ['session_not_found', 404, 'not_found'],
    ['shared_account', 403, 'shared_account'],
    ['unauthenticated', 401, 'unauthenticated'],
  ] as const)('traduce %s a %i', async (error, status, code) => {
    const { http, service } = setup();
    service.revoke.mockRejectedValue(new AccountSessionError(error));

    const response = await http.delete(`${base}/${sessionId}`).expect(status);

    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect((response.body as { code: string }).code).toBe(code);
  });

  it('responde 401 sin sesión en las tres rutas', async () => {
    const rejecting: RequestHandler = (_req, res) => {
      res.sendStatus(401);
    };
    const { http, service } = setup(rejecting);

    await http.get(base).expect(401);
    await http.delete(`${base}/${sessionId}`).expect(401);
    await http.post(`${base}/revoke-others`).expect(401);

    expect(service.list).not.toHaveBeenCalled();
  });
});
