import type { Response } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import {
  REFRESH_COOKIE_NAME,
  SESSION_INDICATOR_COOKIE_NAME,
  sessionIndicatorCookieOptions,
} from './auth-cookie.ts';
import { createDeactivationController } from './auth-deactivation.controller.ts';
import type { DeactivationService } from './auth-deactivation.service.ts';
import { createAccountRateLimits } from './auth-rate-limits.ts';
import { AuthSessionError, type AuthSessionsService } from './auth-sessions.service.ts';
import { authPaths, createAuthRouter, createAuthSessionsRouter } from './auth.routes.ts';
import type { AuthService } from './auth.service.ts';

// Cookie indicadora de sesión (#301, ADR 0014): la API la emite junto con la de refresh para que el
// `proxy.ts` de la web sepa si hay sesión, y la borra cada vez que la sesión termina.

const webOrigin = 'https://cartio.test';
const now = new Date('2026-12-19T14:00:00.000Z');
const expiresAt = new Date('2026-12-26T14:00:00.000Z');
const refreshToken = 'a'.repeat(43);
const sevenDaysInSeconds = 604_800;

const endpoint = (path: string) => `${authPaths.base}${path}`;
const env = { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined };

function cookiesOf(response: { headers: Record<string, unknown> }): string[] {
  return (response.headers['set-cookie'] as string[] | undefined) ?? [];
}

function cookieNamed(response: { headers: Record<string, unknown> }, name: string): string {
  const cookie = cookiesOf(response).find((candidate) => candidate.startsWith(`${name}=`));
  if (!cookie) throw new Error(`La respuesta no trae la cookie ${name}`);
  return cookie;
}

/** `res.clearCookie` manda el valor vacío con una fecha de vencimiento en el pasado. */
function expectCleared(cookie: string) {
  expect(cookie).toMatch(/^[^=]+=;/);
  expect(cookie).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
}

function setupSessions() {
  const refresh = vi.fn<AuthSessionsService['refresh']>().mockResolvedValue({
    accessToken: 'jwt-renovado',
    refreshToken: 'b'.repeat(43),
    expiresAt,
  });
  const service: AuthSessionsService = {
    login: vi.fn<AuthSessionsService['login']>().mockResolvedValue({
      accessToken: 'jwt-de-prueba',
      refreshToken,
      expiresAt,
    }),
    demoLogin: vi.fn<AuthSessionsService['demoLogin']>().mockResolvedValue({
      accessToken: 'jwt-de-prueba',
      refreshToken,
      expiresAt,
    }),
    refresh,
    logout: vi.fn<AuthSessionsService['logout']>().mockResolvedValue(undefined),
  };
  const app = createApp({
    env,
    checkDatabase: () => Promise.resolve(),
    auth: createAuthSessionsRouter({
      service,
      webOrigin,
      demoMode: true,
      rateLimits: createAccountRateLimits({ now: () => now.getTime() }),
      now: () => now,
    }),
  });
  return { http: request(app), refresh };
}

function setupAccount() {
  const service = {
    resetPassword: vi.fn().mockResolvedValue(undefined),
    verifyEmail: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuthService;
  const app = createApp({
    env,
    checkDatabase: () => Promise.resolve(),
    auth: createAuthRouter({ service, mailer: { sendInBackground: vi.fn() }, webOrigin }),
  });
  return { http: request(app) };
}

const withSessionCookie = { Origin: webOrigin, Cookie: `${REFRESH_COOKIE_NAME}=${refreshToken}` };

describe('cookie indicadora de sesión: se emite', () => {
  it.each([
    ['login', authPaths.login, { email: 'ana@cartio-demo.invalid', password: 'una-clave-larga-1' }],
    ['demo-login', authPaths.demoLogin, { role: 'customer' }],
  ])(
    '%s la emite sin secretos, con la cookie de refresh primero (#301)',
    async (_name, path, body) => {
      const { http } = setupSessions();

      const response = await http.post(endpoint(path)).send(body);

      expect(response.status).toBe(200);
      const cookies = cookiesOf(response);
      expect(cookies).toHaveLength(2);
      expect(cookies[0]).toContain(`${REFRESH_COOKIE_NAME}=${refreshToken}`);

      const indicator = cookieNamed(response, SESSION_INDICATOR_COOKIE_NAME);
      expect(indicator).toContain(`${SESSION_INDICATOR_COOKIE_NAME}=1;`);
      expect(indicator).toContain('Path=/;');
      expect(indicator).toContain('HttpOnly');
      expect(indicator).toContain('Secure');
      expect(indicator).toContain('SameSite=Lax');
      expect(indicator).toContain(`Max-Age=${sevenDaysInSeconds}`);
      expect(indicator).not.toContain('Domain=');
      expect(indicator).not.toContain(refreshToken);
      expect(indicator).not.toContain('jwt-de-prueba');
    },
  );

  it('refresh la renueva con la misma duración que la sesión (#301)', async () => {
    const { http } = setupSessions();

    const response = await http.post(endpoint(authPaths.refresh)).set(withSessionCookie);

    expect(response.status).toBe(200);
    const indicator = cookieNamed(response, SESSION_INDICATOR_COOKIE_NAME);
    expect(indicator).toContain(`${SESSION_INDICATOR_COOKIE_NAME}=1;`);
    expect(indicator).toContain(`Max-Age=${sevenDaysInSeconds}`);
  });

  it('cumple los requisitos del prefijo __Host-: Secure, Path=/ y sin Domain (#301)', () => {
    expect(SESSION_INDICATOR_COOKIE_NAME.startsWith('__Host-')).toBe(true);
    expect(sessionIndicatorCookieOptions).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });
});

describe('cookie indicadora de sesión: se borra', () => {
  it('refresh con 401 la borra y conserva el problem+json (#301)', async () => {
    const { http, refresh } = setupSessions();
    refresh.mockRejectedValueOnce(new AuthSessionError('unauthenticated'));

    const response = await http.post(endpoint(authPaths.refresh)).set(withSessionCookie);

    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expectCleared(cookieNamed(response, SESSION_INDICATOR_COOKIE_NAME));
  });

  it('un refresh que falla por otra causa no borra la sesión (#301)', async () => {
    const { http, refresh } = setupSessions();
    refresh.mockRejectedValueOnce(new AuthSessionError('sessions_not_configured'));

    const response = await http.post(endpoint(authPaths.refresh)).set(withSessionCookie);

    expect(response.status).toBe(503);
    expect(cookiesOf(response)).toEqual([]);
  });

  it('logout borra la de refresh y la indicadora (#301)', async () => {
    const { http } = setupSessions();

    const response = await http.post(endpoint(authPaths.logout)).set(withSessionCookie);

    expect(response.status).toBe(204);
    expectCleared(cookieNamed(response, REFRESH_COOKIE_NAME));
    expectCleared(cookieNamed(response, SESSION_INDICATOR_COOKIE_NAME));
  });

  it.each([
    ['reset-password', authPaths.resetPassword],
    ['verify-email', authPaths.verifyEmail],
  ])('%s revoca todas las sesiones y borra las dos cookies (#301, RN-22)', async (_name, path) => {
    const { http } = setupAccount();

    const response = await http
      .post(endpoint(path))
      .send({ token: 'c'.repeat(43), newPassword: 'Una-clave-larga-2026' });

    expect(response.status).toBe(204);
    expectCleared(cookieNamed(response, REFRESH_COOKIE_NAME));
    expectCleared(cookieNamed(response, SESSION_INDICATOR_COOKIE_NAME));
  });

  it('la baja de la cuenta borra las dos cookies (#301)', async () => {
    const service = {
      deactivate: vi.fn().mockResolvedValue(undefined),
    } as unknown as DeactivationService;
    const clearCookie = vi.fn<(name: string, options: unknown) => void>();
    const end = vi.fn();
    const res = { clearCookie, status: vi.fn(() => ({ end })) } as unknown as Response;

    await createDeactivationController(service)(
      '9f3b2a10-1111-4222-8333-444455556666',
      { currentPassword: 'Una-clave-larga-2026', reviews: 'keep' },
      res,
    );

    expect(clearCookie.mock.calls.map(([name]) => name)).toEqual([
      REFRESH_COOKIE_NAME,
      SESSION_INDICATOR_COOKIE_NAME,
    ]);
    expect(clearCookie).toHaveBeenCalledWith(
      SESSION_INDICATOR_COOKIE_NAME,
      sessionIndicatorCookieOptions,
    );
    expect(end).toHaveBeenCalled();
  });
});
