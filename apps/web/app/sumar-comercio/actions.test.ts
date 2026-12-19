import { ONBOARDING_REQUEST_ACCEPTED_MESSAGE } from '@cartio/shared';
import { readFileSync } from 'node:fs';

import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fieldMessages } from '@/lib/onboarding/field-messages';
import { initialOnboardingState } from '@/lib/onboarding/onboarding-state';

import { server } from '../../test/msw-server';
import { submitMerchantOnboarding } from './actions';
import * as actionsModule from './actions';

const requestHeaders = new Headers();
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(requestHeaders) }));

const apiOrigin = 'https://api.cartio.test';
const url = `${apiOrigin}/api/v1/merchants/onboarding-requests`;

const valid = {
  merchantName: 'Café Andén',
  typeSlug: 'cafe',
  address: 'Junín 1420',
  ownerName: 'Lucía Gómez',
  ownerEmail: 'lucia@example.com',
  phone: '',
  notes: '',
};

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const submit = (fields: Record<string, string>) =>
  submitMerchantOnboarding(initialOnboardingState, form(fields));

beforeEach(() => {
  vi.stubEnv('API_ORIGIN', apiOrigin);
  vi.stubEnv('PROXY_SECRET', 'secreto-de-prueba');
  for (const key of [...requestHeaders.keys()]) requestHeaders.delete(key);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('submitMerchantOnboarding (#302)', () => {
  it('valida en el servidor: con campos vacíos no llama a la API y devuelve lo escrito', async () => {
    const handler = vi.fn(() => HttpResponse.json({}, { status: 202 }));
    server.use(http.post(url, handler));

    const state = await submit({ merchantName: '', typeSlug: 'cafe', ownerEmail: 'no-es-email' });

    expect(handler).not.toHaveBeenCalled();
    expect(state).toEqual({
      status: 'error',
      message: null,
      fieldErrors: {
        merchantName: fieldMessages.merchantName,
        address: fieldMessages.address,
        ownerName: fieldMessages.ownerName,
        ownerEmail: fieldMessages.ownerEmail,
      },
      values: {
        merchantName: '',
        typeSlug: 'cafe',
        address: '',
        ownerName: '',
        ownerEmail: 'no-es-email',
        phone: '',
        notes: '',
      },
    });
  });

  it('rechaza un tipo de comercio que no existe', async () => {
    const state = await submit({ ...valid, typeSlug: 'casino' });

    expect(state).toMatchObject({
      status: 'error',
      fieldErrors: { typeSlug: fieldMessages.typeSlug },
    });
  });

  it('ignora los campos extra, como las claves $ACTION_ de Next', async () => {
    server.use(
      http.post(url, () =>
        HttpResponse.json({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }, { status: 202 }),
      ),
    );

    const state = await submit({ ...valid, $ACTION_ID_abc: '', admin: 'true' });

    expect(state).toEqual({ status: 'sent', message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE });
  });

  it('rnf08 con datos válidos manda el JSON normalizado con el secreto del proxy y la IP del cliente', async () => {
    requestHeaders.set('x-forwarded-for', '190.1.2.3, 76.76.21.21');
    const handler = vi.fn<(info: { request: Request }) => Response>(() =>
      HttpResponse.json({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }, { status: 202 }),
    );
    server.use(http.post(url, handler));

    const state = await submit({
      ...valid,
      merchantName: '  Café Andén  ',
      ownerEmail: '  LUCIA@Example.COM ',
      phone: '+54 379 4401122',
      notes: '  Abrimos de lunes a sábado  ',
    });

    expect(state).toEqual({ status: 'sent', message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE });
    const request = handler.mock.calls[0]![0].request;
    expect(request.headers.get('X-Proxy-Secret')).toBe('secreto-de-prueba');
    expect(request.headers.get('X-Forwarded-For')).toBe('190.1.2.3');
    expect(await request.json()).toEqual({
      merchantName: 'Café Andén',
      typeSlug: 'cafe',
      address: 'Junín 1420',
      ownerName: 'Lucía Gómez',
      ownerEmail: 'lucia@example.com',
      phone: '+54 379 4401122',
      notes: 'Abrimos de lunes a sábado',
    });
  });

  it.each([
    ['sin x-forwarded-for', undefined],
    ['con x-forwarded-for vacío', ' '],
    ['con un valor que no es una IP', 'no-es-una-ip, 10.0.0.1'],
  ])('rnf08 %s no manda el header X-Forwarded-For (ni cae a x-real-ip)', async (_case, header) => {
    if (header !== undefined) requestHeaders.set('x-forwarded-for', header);
    requestHeaders.set('x-real-ip', '181.5.6.7');
    const handler = vi.fn<(info: { request: Request }) => Response>(() =>
      HttpResponse.json({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }, { status: 202 }),
    );
    server.use(http.post(url, handler));

    await submit(valid);

    expect(handler.mock.calls[0]![0].request.headers.has('X-Forwarded-For')).toBe(false);
  });

  it('rnf08 acepta una IP v6 en x-forwarded-for', async () => {
    requestHeaders.set('x-forwarded-for', '2800:af:1::7, 76.76.21.21');
    const handler = vi.fn<(info: { request: Request }) => Response>(() =>
      HttpResponse.json({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }, { status: 202 }),
    );
    server.use(http.post(url, handler));

    await submit(valid);

    expect(handler.mock.calls[0]![0].request.headers.get('X-Forwarded-For')).toBe('2800:af:1::7');
  });

  it('rnf08 un 429 sin code igual se muestra como demasiados intentos', async () => {
    server.use(
      http.post(
        url,
        () =>
          new HttpResponse('{"status":429}', {
            status: 429,
            headers: { 'Content-Type': 'application/problem+json' },
          }),
      ),
    );

    await expect(submit(valid)).resolves.toMatchObject({
      status: 'error',
      message: 'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    });
  });

  it.each([
    [429, 'rate_limited', 'Hiciste demasiados intentos. Esperá un momento y probá de nuevo'],
    [
      503,
      'onboarding_unavailable',
      'El formulario para sumar comercios no está disponible en este momento',
    ],
    [500, 'internal_error', 'Algo salió mal. Probá de nuevo'],
  ])(
    'rnf08 ante %i %s devuelve un mensaje en español y conserva lo escrito',
    async (status, code, message) => {
      server.use(
        http.post(
          url,
          () =>
            new HttpResponse(JSON.stringify({ status, code, title: 'x' }), {
              status,
              headers: { 'Content-Type': 'application/problem+json' },
            }),
        ),
      );

      const state = await submit(valid);

      expect(state).toMatchObject({ status: 'error', message, fieldErrors: {} });
      expect(state.status === 'error' && state.values.merchantName).toBe('Café Andén');
    },
  );

  it('con la API dormida (502 sin problem+json) pide probar de nuevo en un momento', async () => {
    server.use(http.post(url, () => new HttpResponse('', { status: 502 })));

    await expect(submit(valid)).resolves.toMatchObject({
      status: 'error',
      message: 'El servidor todavía se está despertando. Probá de nuevo en un momento',
    });
  });

  it('el estado de error no incluye secretos ni la IP', async () => {
    requestHeaders.set('x-forwarded-for', '190.1.2.3');
    server.use(http.post(url, () => new HttpResponse('', { status: 503 })));

    const serialized = JSON.stringify(await submit(valid));

    expect(serialized).not.toContain('secreto-de-prueba');
    expect(serialized).not.toContain('190.1.2.3');
  });

  it('el archivo empieza con "use server" y exporta solo la acción', () => {
    const source = readFileSync(new URL('./actions.ts', import.meta.url), 'utf8');

    expect(source.trimStart().startsWith("'use server'")).toBe(true);
    expect(Object.keys(actionsModule)).toEqual(['submitMerchantOnboarding']);
    expect(typeof actionsModule.submitMerchantOnboarding).toBe('function');
  });
});
