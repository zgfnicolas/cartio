import { problemDetailsSchema } from '@cartio/shared';
import { HttpResponse } from 'msw';

/** Respuesta de error para los handlers de MSW, validada con el mismo esquema que usa la web. */
export function problem(
  status: number,
  code: string,
  options: { title?: string; requestId?: string; headers?: Record<string, string> } = {},
) {
  const { title = 'Título de la API', requestId, headers } = options;
  const body = problemDetailsSchema.parse({
    type: 'about:blank',
    title,
    status,
    code,
    ...(requestId === undefined ? {} : { requestId }),
  });
  return HttpResponse.json(body, {
    status,
    headers: { ...headers, 'Content-Type': 'application/problem+json' },
  });
}
