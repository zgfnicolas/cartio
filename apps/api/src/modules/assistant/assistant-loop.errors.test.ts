import { APICallError } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  AssistantLoopError,
  AssistantProviderError,
  mapProviderError,
  toProviderError,
  unwrapAssistantError,
} from './assistant-loop.errors.ts';
import { AssistantProviderChainExhaustedError } from './assistant-provider-chain.service.ts';

function apiError(
  statusCode: number | undefined,
  options: { headers?: Record<string, string>; code?: string } = {},
) {
  return new APICallError({
    message: 'falló',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    requestBodyValues: {},
    ...(statusCode === undefined ? {} : { statusCode }),
    ...(options.headers ? { responseHeaders: options.headers } : {}),
    ...(options.code
      ? { responseBody: JSON.stringify({ error: { message: 'x', type: 't', code: options.code } }) }
      : {}),
  });
}

describe('toProviderError', () => {
  it('rn31 un 429 es rate_limited y conserva el Retry-After, redondeado y con tope', () => {
    const error = toProviderError(apiError(429, { headers: { 'Retry-After': '7.2' } }));
    expect(error.reason).toBe('rate_limited');
    expect(error.retryAfterSeconds).toBe(8);
    expect(
      toProviderError(apiError(429, { headers: { 'retry-after': '9999' } })).retryAfterSeconds,
    ).toBe(300);
  });

  it('un 429 sin Retry-After válido no inventa uno', () => {
    expect(toProviderError(apiError(429)).retryAfterSeconds).toBeUndefined();
    expect(
      toProviderError(apiError(429, { headers: { 'retry-after': '0' } })).retryAfterSeconds,
    ).toBeUndefined();
    expect(
      toProviderError(apiError(429, { headers: { 'retry-after': 'mañana' } })).retryAfterSeconds,
    ).toBeUndefined();
  });

  it.each([408, 409, 500, 502, 503])('un %i es transitorio', (status) => {
    expect(toProviderError(apiError(status)).reason).toBe('transient');
  });

  it('un error sin estado HTTP (conexión) es transitorio', () => {
    expect(toProviderError(apiError(undefined)).reason).toBe('transient');
  });

  it.each(['tool_use_failed', 'json_validate_failed'])(
    'un 400 con code %s es transitorio: lo lee del cuerpo, que AI SDK no parsea',
    (code) => {
      expect(toProviderError(apiError(400, { code })).reason).toBe('transient');
    },
  );

  it('cualquier otro 400, 401 o 404 no es transitorio', () => {
    expect(toProviderError(apiError(400, { code: 'invalid_request_error' })).reason).toBe(
      'unavailable',
    );
    expect(toProviderError(apiError(400)).reason).toBe('unavailable');
    expect(toProviderError(apiError(401)).reason).toBe('unavailable');
    expect(toProviderError(apiError(404)).reason).toBe('unavailable');
  });

  it('un error que no es de AI SDK es no disponible', () => {
    expect(toProviderError(new Error('boom')).reason).toBe('unavailable');
    expect(toProviderError('texto').reason).toBe('unavailable');
  });

  it('un cuerpo que no es JSON no rompe la clasificación', () => {
    const error = new APICallError({
      message: 'x',
      url: 'u',
      requestBodyValues: {},
      statusCode: 400,
      responseBody: '<html>',
    });
    expect(toProviderError(error).reason).toBe('unavailable');
  });
});

describe('unwrapAssistantError', () => {
  it('encuentra el error propio dentro de causas y de RetryError.lastError', () => {
    const own = new AssistantProviderError('rate_limited', { retryAfterSeconds: 3 });
    expect(unwrapAssistantError(new Error('envoltorio', { cause: own }))).toBe(own);
    expect(unwrapAssistantError({ lastError: own })).toBe(own);
    const deadline = new AssistantLoopError('deadline_exceeded');
    expect(
      unwrapAssistantError(new Error('a', { cause: new Error('b', { cause: deadline }) })),
    ).toBe(deadline);
  });

  it('si no hay uno propio devuelve el error original', () => {
    const original = new Error('boom');
    expect(unwrapAssistantError(original)).toBe(original);
    expect(unwrapAssistantError('texto')).toBe('texto');
  });
});

describe('mapProviderError', () => {
  it('un 429 pasa a provider_rate_limited con su Retry-After', () => {
    const mapped = mapProviderError(apiError(429, { headers: { 'retry-after': '4' } }));
    expect(mapped.reason).toBe('provider_rate_limited');
    expect(mapped.retryAfterSeconds).toBe(4);
  });

  it('un fallo transitorio agotado o no disponible es provider_unavailable', () => {
    expect(mapProviderError(apiError(503)).reason).toBe('provider_unavailable');
    expect(mapProviderError(new AssistantProviderError('transient')).reason).toBe(
      'provider_unavailable',
    );
    expect(mapProviderError(new Error('boom')).reason).toBe('provider_unavailable');
  });

  it('un error del bucle (plazo, cancelación) pasa sin cambios, aunque venga envuelto', () => {
    const deadline = new AssistantLoopError('deadline_exceeded');
    expect(mapProviderError(deadline)).toBe(deadline);
    expect(mapProviderError(new Error('envoltorio', { cause: deadline }))).toBe(deadline);
  });

  it('rn44 mapea el agotamiento de la cadena a provider_chain_exhausted conservando retryAfterSeconds', () => {
    const exhausted = new AssistantProviderChainExhaustedError({ retryAfterSeconds: 180 });
    const mapped = mapProviderError(new Error('envoltorio', { cause: exhausted }));
    expect(mapped.reason).toBe('provider_chain_exhausted');
    expect(mapped.retryAfterSeconds).toBe(180);

    const retryWrapped = mapProviderError({
      lastError: new AssistantProviderChainExhaustedError(),
    });
    expect(retryWrapped.reason).toBe('provider_chain_exhausted');
    expect(retryWrapped.retryAfterSeconds).toBeUndefined();
  });
});
