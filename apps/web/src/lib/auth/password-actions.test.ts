import { readFileSync } from 'node:fs';

import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  initialForgotPasswordState,
  initialSetPasswordState,
} from '@/lib/auth/password-form-state';

import { server } from '../../../test/msw-server';
import * as actionsModule from './password-actions';
import { requestPasswordRecovery, setPassword } from './password-actions';

const requestHeaders = new Headers();
const setCookie = vi.fn();
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(requestHeaders),
  cookies: () => Promise.resolve({ set: setCookie }),
}));

const apiOrigin = 'https://api.cartio.test';
const apiUrl = (path: string) => `${apiOrigin}/api/v1${path}`;
const validToken = 'Ab3_-'.repeat(8) + 'xyz';
const neutralMessage = 'Si el email corresponde a una cuenta, te vamos a enviar un enlace';

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const validPassword = {
  token: validToken,
  newPassword: 'una-clave-larga',
  confirmation: 'una-clave-larga',
};

const submitPassword = (fields: Record<string, string>) =>
  setPassword(initialSetPasswordState, form(fields));

const problemResponse = (status: number, code: string) =>
  new HttpResponse(JSON.stringify({ status, code, title: 'x' }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

beforeEach(() => {
  vi.stubEnv('API_ORIGIN', apiOrigin);
  vi.stubEnv('PROXY_SECRET', 'secreto-de-prueba');
  for (const key of [...requestHeaders.keys()]) requestHeaders.delete(key);
  setCookie.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('requestPasswordRecovery (#310)', () => {
  it('rnf08 manda el email normalizado con el secreto del proxy y la IP del cliente', async () => {
    requestHeaders.set('x-forwarded-for', '190.1.2.3, 76.76.21.21');
    const handler = vi.fn<(info: { request: Request }) => Response>(() =>
      HttpResponse.json({ message: neutralMessage }, { status: 202 }),
    );
    server.use(http.post(apiUrl('/auth/forgot-password'), handler));

    const state = await requestPasswordRecovery(
      initialForgotPasswordState,
      form({ email: '  Ana@Example.com ', $ACTION_ID_abc: '' }),
    );

    expect(state).toEqual({ status: 'sent', message: neutralMessage });
    const request = handler.mock.calls[0]![0].request;
    expect(request.headers.get('X-Proxy-Secret')).toBe('secreto-de-prueba');
    expect(request.headers.get('X-Forwarded-For')).toBe('190.1.2.3');
    expect(await request.json()).toEqual({ email: 'ana@example.com' });
  });

  it('con un email inválido no llama a la API', async () => {
    const handler = vi.fn(() => HttpResponse.json({ message: neutralMessage }, { status: 202 }));
    server.use(http.post(apiUrl('/auth/forgot-password'), handler));

    const state = await requestPasswordRecovery(
      initialForgotPasswordState,
      form({ email: 'ana@' }),
    );

    expect(handler).not.toHaveBeenCalled();
    expect(state).toEqual({ status: 'error', code: 'validation_failed', httpStatus: 400 });
  });

  it('rnf08 un 429 devuelve el código de la API', async () => {
    server.use(
      http.post(apiUrl('/auth/forgot-password'), () => problemResponse(429, 'rate_limited')),
    );

    await expect(
      requestPasswordRecovery(initialForgotPasswordState, form({ email: 'ana@example.com' })),
    ).resolves.toEqual({ status: 'error', code: 'rate_limited', httpStatus: 429 });
  });

  it('con la API dormida (502 sin problem+json) avisa que el servidor se está despertando', async () => {
    server.use(
      http.post(apiUrl('/auth/forgot-password'), () => new HttpResponse('', { status: 502 })),
    );

    await expect(
      requestPasswordRecovery(initialForgotPasswordState, form({ email: 'ana@example.com' })),
    ).resolves.toEqual({ status: 'error', code: 'server_waking', httpStatus: 503 });
  });
});

describe('setPassword (#310)', () => {
  it.each([
    [
      'password_recovery',
      '/auth/reset-password',
      () => new HttpResponse(null, { status: 204 }),
      {},
    ],
    [
      'email_verification',
      '/auth/verify-email',
      () => HttpResponse.json({ email: 'ana@example.com' }),
      { email: 'ana@example.com' },
    ],
  ])(
    'rn20 rn22 con %s llama a %s sin la confirmación y borra las cookies de sesión',
    async (kind, path, respond, extra) => {
      requestHeaders.set('x-forwarded-for', '190.1.2.3, 76.76.21.21');
      const handler = vi.fn<(info: { request: Request }) => Response>(respond);
      server.use(http.post(apiUrl(path), handler));

      const state = await submitPassword({ ...validPassword, kind });

      // RN-22, #434: verificar devuelve el email para que la web inicie sesión.
      expect(state).toEqual({ status: 'done', ...extra });
      const request = handler.mock.calls[0]![0].request;
      expect(request.headers.get('X-Proxy-Secret')).toBe('secreto-de-prueba');
      expect(request.headers.get('X-Forwarded-For')).toBe('190.1.2.3');
      expect(await request.json()).toEqual({ token: validToken, newPassword: 'una-clave-larga' });
      expect(setCookie).toHaveBeenCalledWith('__Host-cartio-session', '', {
        maxAge: 0,
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
      });
      expect(setCookie).toHaveBeenCalledWith('__Secure-refresh', '', {
        maxAge: 0,
        path: '/api/v1/auth',
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
      });
    },
  );

  it.each([
    ['un kind desconocido', { ...validPassword, kind: '/admin/users' }],
    ['sin kind', validPassword],
    [
      'una confirmación distinta',
      { ...validPassword, kind: 'password_recovery', confirmation: 'otra-clave-larga' },
    ],
    [
      'una contraseña corta',
      { token: validToken, newPassword: 'corta', confirmation: 'corta', kind: 'password_recovery' },
    ],
    [
      'un token con forma inválida',
      { ...validPassword, token: 'no-sirve', kind: 'password_recovery' },
    ],
  ])('con %s no llama a la API ni toca las cookies', async (_case, fields) => {
    const handler = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(
      http.post(apiUrl('/auth/reset-password'), handler),
      http.post(apiUrl('/auth/verify-email'), handler),
    );

    const state = await submitPassword(fields);

    expect(state).toEqual({ status: 'error', code: 'validation_failed', httpStatus: 400 });
    expect(handler).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('rn22 un enlace vencido devuelve su código y no toca las cookies', async () => {
    server.use(
      http.post(apiUrl('/auth/reset-password'), () =>
        problemResponse(400, 'invalid_password_recovery'),
      ),
    );

    const state = await submitPassword({ ...validPassword, kind: 'password_recovery' });

    expect(state).toEqual({ status: 'error', code: 'invalid_password_recovery', httpStatus: 400 });
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('un error de la API sin code devuelve http_error con su status', async () => {
    server.use(
      http.post(
        apiUrl('/auth/reset-password'),
        () =>
          new HttpResponse('{"status":400}', {
            status: 400,
            headers: { 'Content-Type': 'application/problem+json' },
          }),
      ),
    );

    await expect(submitPassword({ ...validPassword, kind: 'password_recovery' })).resolves.toEqual({
      status: 'error',
      code: 'http_error',
      httpStatus: 400,
    });
  });

  it('el estado no incluye la contraseña, el token ni secretos', async () => {
    server.use(
      http.post(apiUrl('/auth/reset-password'), () => problemResponse(503, 'service_unavailable')),
    );

    const serialized = JSON.stringify(
      await submitPassword({ ...validPassword, kind: 'password_recovery' }),
    );

    expect(serialized).not.toContain('una-clave-larga');
    expect(serialized).not.toContain(validToken);
    expect(serialized).not.toContain('secreto-de-prueba');
  });
});

it('el archivo empieza con "use server" y exporta solo las acciones', () => {
  const source = readFileSync(new URL('./password-actions.ts', import.meta.url), 'utf8');

  expect(source.trimStart().startsWith("'use server'")).toBe(true);
  expect(Object.keys(actionsModule).sort()).toEqual(['requestPasswordRecovery', 'setPassword']);
});
