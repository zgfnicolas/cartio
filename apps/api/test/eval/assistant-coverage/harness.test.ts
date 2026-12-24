import { APICallError } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  AssistantLoopError,
  AssistantProviderError,
} from '../../../src/modules/assistant/assistant-loop.errors.ts';
import { providerFailureDiagnosis, rateLimitWaitSeconds } from './harness.ts';

const apiError = (statusCode: number | undefined, responseBody?: string) =>
  new APICallError({
    message: 'falló',
    url: 'https://proveedor.test/v1/chat/completions',
    requestBodyValues: { secreto: 'no-debe-aparecer' },
    ...(statusCode !== undefined && { statusCode }),
    ...(responseBody !== undefined && { responseBody }),
  });

describe('providerFailureDiagnosis', () => {
  it('muestra el estado HTTP y el código del proveedor detrás de los errores del asistente', () => {
    const error = new AssistantLoopError('provider_unavailable', {
      cause: new AssistantProviderError('unavailable', {
        cause: apiError(401, '{"error":{"message":"Invalid API Key","code":"invalid_api_key"}}'),
      }),
    });

    expect(providerFailureDiagnosis(error)).toBe('proveedor: HTTP 401 · invalid_api_key');
  });

  it('no incluye el pedido ni el mensaje del proveedor', () => {
    const text = providerFailureDiagnosis(
      apiError(404, '{"error":{"message":"model x does not exist","type":"not_found"}}'),
    );

    expect(text).toBe('proveedor: HTTP 404 · not_found');
    expect(text).not.toContain('secreto');
  });

  it('sin respuesta HTTP o sin un error del proveedor lo dice', () => {
    expect(providerFailureDiagnosis(apiError(undefined, 'no es json'))).toBe(
      'proveedor: HTTP sin respuesta',
    );
    expect(providerFailureDiagnosis(new Error('otro'))).toBe('proveedor: sin detalle HTTP');
  });
});

describe('rateLimitWaitSeconds (#360)', () => {
  it('el primer reintento respeta el retry-after corto y desde el segundo espera el minuto completo', () => {
    expect(rateLimitWaitSeconds(1, 9)).toBe(9);
    expect(rateLimitWaitSeconds(2, 9)).toBe(60);
    expect(rateLimitWaitSeconds(5, 11)).toBe(60);
    expect(rateLimitWaitSeconds(2, 90)).toBe(90);
    expect(rateLimitWaitSeconds(5, 9)).toBe(60);
    expect(rateLimitWaitSeconds(1, 120)).toBe(120);
  });

  it('sin retry-after espera 60 s, y corta con la cuota diaria o después de 5 reintentos', () => {
    expect(rateLimitWaitSeconds(1, undefined)).toBe(60);
    expect(rateLimitWaitSeconds(1, 300)).toBeUndefined();
    expect(rateLimitWaitSeconds(6, 9)).toBeUndefined();
  });
});
