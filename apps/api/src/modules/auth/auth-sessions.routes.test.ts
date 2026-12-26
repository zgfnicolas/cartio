import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { REFRESH_COOKIE_NAME } from './auth-cookie.ts';
import { createAccountRateLimits } from './auth-rate-limits.ts';
import { AuthSessionError, type AuthSessionsService } from './auth-sessions.service.ts';
import { authPaths, createAuthSessionsRouter } from './auth.routes.ts';

const endpoint = `${authPaths.base}${authPaths.demoLogin}`;
const now = new Date('2026-12-04T14:00:00.000Z');
const expiresAt = new Date('2026-12-11T14:00:00.000Z');

function createServiceMock() {
  const demoLogin = vi.fn<AuthSessionsService['demoLogin']>().mockResolvedValue({
    accessToken: 'jwt-demo-de-prueba',
    refreshToken: 'a'.repeat(43),
    expiresAt,
  });
  const service: AuthSessionsService = {
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    demoLogin,
  };
  return { service, demoLogin };
}

function setup({
  demoMode,
  mock = createServiceMock(),
}: {
  demoMode?: boolean;
  mock?: ReturnType<typeof createServiceMock>;
}) {
  const app = createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    auth: createAuthSessionsRouter({
      service: mock.service,
      webOrigin: 'https://cartio.test',
      rateLimits: createAccountRateLimits({ now: () => now.getTime() }),
      now: () => now,
      ...(demoMode !== undefined && { demoMode }),
    }),
  });
  return { http: request(app), demoLogin: mock.demoLogin };
}

describe('POST /api/v1/auth/demo-login', () => {
  it('responde 404 cuando demoMode está desactivado u omitido (#290)', async () => {
    const disabled = setup({ demoMode: false });
    const responseDisabled = await disabled.http.post(endpoint).send({ role: 'customer' });
    expect(responseDisabled.status).toBe(404);
    expect(responseDisabled.headers['content-type']).toMatch(/application\/problem\+json/);
    expect((responseDisabled.body as { code: string }).code).toBe('not_found');
    expect(disabled.demoLogin).not.toHaveBeenCalled();

    const omitted = setup({});
    const responseOmitted = await omitted.http.post(endpoint).send({ role: 'owner' });
    expect(responseOmitted.status).toBe(404);
  });

  it('emite access token y cookie segura para un rol permitido con demoMode=true (#290)', async () => {
    const { http, demoLogin } = setup({ demoMode: true });

    const response = await http
      .post(endpoint)
      .set('User-Agent', 'navegador de prueba')
      .send({ role: 'owner' });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({ accessToken: 'jwt-demo-de-prueba' });
    expect(demoLogin).toHaveBeenCalledExactlyOnceWith({ role: 'owner' }, 'navegador de prueba');
    const cookies = response.headers['set-cookie'] as string[] | undefined;
    expect(cookies).toBeDefined();
    expect(cookies?.[0]).toContain(`${REFRESH_COOKIE_NAME}=`);
    expect(cookies?.[0]).toContain('HttpOnly');
    expect(cookies?.[0]).toContain('SameSite=Strict');
    expect(cookies?.[0]).toContain('Secure');
    expect(cookies?.[0]).toContain('Path=/api/v1/auth');
    expect(cookies?.[0]).toContain('Max-Age=604800');
  });

  it.each([
    ['rol fuera de lista', { role: 'superadmin' }],
    ['rol admin (RN-27)', { role: 'admin' }],
    ['campo extra email', { role: 'customer', email: 'otro@example.test' }],
    ['cuerpo vacío', {}],
  ])('rechaza con 400 %s sin invocar al servicio (#290)', async (_name, body) => {
    const { http, demoLogin } = setup({ demoMode: true });

    const response = await http.post(endpoint).send(body);

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect((response.body as { code: string }).code).toBe('validation_failed');
    expect(demoLogin).not.toHaveBeenCalled();
  });

  it('responde 503 cuando la cuenta del seed no está disponible (#290)', async () => {
    const mock = createServiceMock();
    mock.demoLogin.mockRejectedValueOnce(new AuthSessionError('demo_account_unavailable'));
    const { http } = setup({ demoMode: true, mock });

    const response = await http.post(endpoint).send({ role: 'owner' });

    expect(response.status).toBe(503);
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect((response.body as { code: string }).code).toBe('demo_account_unavailable');
  });

  it('responde 503 sessions_not_configured cuando falta la firma de JWT (#290)', async () => {
    const mock = createServiceMock();
    mock.demoLogin.mockRejectedValueOnce(new AuthSessionError('sessions_not_configured'));
    const { http } = setup({ demoMode: true, mock });

    const response = await http.post(endpoint).send({ role: 'customer' });

    expect(response.status).toBe(503);
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect((response.body as { code: string }).code).toBe('sessions_not_configured');
  });

  it('rnf08 responde 429 con Retry-After al superar el límite de pedidos por IP (#290)', async () => {
    const { http } = setup({ demoMode: true });

    for (let attempt = 0; attempt < 20; attempt += 1) {
      const ok = await http.post(endpoint).send({ role: 'customer' });
      expect(ok.status).toBe(200);
    }

    const limited = await http.post(endpoint).send({ role: 'customer' });
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBe('900');
    expect(limited.headers['content-type']).toMatch(/application\/problem\+json/);
    expect((limited.body as { code: string }).code).toBe('rate_limited');
  });
});
