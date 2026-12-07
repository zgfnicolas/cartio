'use client';

import { problemDetailsSchema } from '@cartio/shared';

import { errorMessage } from './error-messages';

/** Error de un pedido a la API. `message` ya está en español y se puede mostrar tal cual. */
export class ApiError extends Error {
  /** Status HTTP; 0 si no hubo respuesta. La validación local usa 400, como la API. */
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;

  constructor(status: number, code: string, requestId?: string) {
    super(errorMessage(code, status));
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/**
 * Arma el `ApiError` de una respuesta de error. Si el cuerpo no es un problem+json (HTML de un
 * proxy, cuerpo vacío), el `code` es `http_error` y el mensaje sale del status.
 */
export async function apiErrorFromResponse(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => undefined);
  const problem = problemDetailsSchema.safeParse(body);
  if (!problem.success) return new ApiError(response.status, 'http_error');
  return new ApiError(response.status, problem.data.code, problem.data.requestId);
}
