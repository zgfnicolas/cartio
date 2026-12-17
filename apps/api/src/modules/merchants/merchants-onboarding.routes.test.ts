import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ONBOARDING_REQUEST_ACCEPTED_MESSAGE } from '@cartio/shared';
import { createApp } from '../../app.ts';
import { createAccountRateLimits } from '../auth/auth-rate-limits.ts';
import {
  MerchantOnboardingError,
  type MerchantOnboardingService,
} from './merchants-onboarding.service.ts';
import {
  createMerchantOnboardingRouter,
  merchantOnboardingPaths,
} from './merchants-onboarding.routes.ts';

const endpoint = `${merchantOnboardingPaths.base}${merchantOnboardingPaths.submit}`;
const validBody = {
  merchantName: 'Café Andén',
  typeSlug: 'cafe',
  address: 'Junín 1420, Corrientes',
  ownerName: 'Lucía Gómez',
  ownerEmail: '  LUCIA@Example.TEST  ',
  phone: '+54 379 4401122',
};

function setup({
  submit = vi.fn().mockReturnValue({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }),
  now = 1_780_000_000_000,
}: {
  submit?: MerchantOnboardingService['submit'];
  now?: number;
} = {}) {
  const limits = createAccountRateLimits({ now: () => now });
  const app = createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    merchantOnboarding: createMerchantOnboardingRouter({
      service: { submit },
      consumeRateLimit: (ip) => limits.consumeMerchantOnboardingRequest(ip),
    }),
  });
  return { http: request(app), submit };
}

describe('POST /api/v1/merchants/onboarding-requests (#291)', () => {
  it('responde 202 con el mensaje de aceptación y normaliza los datos enviados', async () => {
    const { http, submit } = setup();

    const response = await http.post(endpoint).send(validBody);

    expect(response.status).toBe(202);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE });
    expect(submit).toHaveBeenCalledExactlyOnceWith({
      merchantName: 'Café Andén',
      typeSlug: 'cafe',
      address: 'Junín 1420, Corrientes',
      ownerName: 'Lucía Gómez',
      ownerEmail: 'lucia@example.test',
      phone: '+54 379 4401122',
    });
  });

  it('rechaza con 400 el cuerpo inválido sin consumir cupo ni llamar al servicio', async () => {
    const { http, submit } = setup();

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const invalid = await http.post(endpoint).send({ ...validBody, ownerEmail: 'mal' });
      expect(invalid.status).toBe(400);
      expect(invalid.headers['content-type']).toMatch(/application\/problem\+json/);
      expect((invalid.body as { code: string }).code).toBe('validation_failed');
    }
    expect(submit).not.toHaveBeenCalled();

    const ok = await http.post(endpoint).send(validBody);
    expect(ok.status).toBe(202);
  });

  it('responde 503 onboarding_unavailable cuando falta el correo destino', async () => {
    const submit = vi.fn().mockImplementation(() => {
      throw new MerchantOnboardingError();
    });
    const { http } = setup({ submit });

    const response = await http.post(endpoint).send(validBody);

    expect(response.status).toBe(503);
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect((response.body as { code: string }).code).toBe('onboarding_unavailable');
  });

  it('rnf08 responde 429 con Retry-After: 3600 al superar tres pedidos por hora por IP', async () => {
    const { http } = setup();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const ok = await http.post(endpoint).send(validBody);
      expect(ok.status).toBe(202);
    }

    const limited = await http.post(endpoint).send(validBody);
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBe('3600');
    expect(limited.headers['content-type']).toMatch(/application\/problem\+json/);
    expect((limited.body as { code: string }).code).toBe('rate_limited');
  });
});
