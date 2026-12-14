import type { ErrorRequestHandler, Response } from 'express';
import { ZodError } from 'zod';

export type Problem = { status: number; code: string; title: string };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly retryAfterSeconds: number | undefined;

  constructor(status: number, code: string, title: string, retryAfterSeconds?: number) {
    super(title);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.title = title;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class RateLimitError extends ApiError {
  constructor(retryAfterSeconds: number) {
    super(429, 'rate_limited', 'Demasiados pedidos, probá más tarde', retryAfterSeconds);
  }
}

// Serializa un error RFC 9457 con el request id asociado al pedido.
export function sendProblem(res: Response, problem: Problem, requestId?: string): void {
  res
    .status(problem.status)
    .type('application/problem+json')
    .json({
      type: 'about:blank',
      title: problem.title,
      status: problem.status,
      code: problem.code,
      ...(requestId === undefined ? {} : { requestId }),
    });
}

export function problemFor(error: unknown): Problem {
  if (error instanceof ApiError) {
    return { status: error.status, code: error.code, title: error.title };
  }
  if (error instanceof ZodError || hasBodyParserErrorType(error, 'entity.parse.failed')) {
    return { status: 400, code: 'validation_failed', title: 'Revisá los datos enviados' };
  }
  if (hasBodyParserErrorType(error, 'entity.too.large')) {
    return {
      status: 413,
      code: 'payload_too_large',
      title: 'El pedido supera el tamaño permitido',
    };
  }
  return { status: 500, code: 'internal_error', title: 'Ocurrió un error inesperado' };
}

function hasBodyParserErrorType(error: unknown, type: string): boolean {
  return typeof error === 'object' && error !== null && 'type' in error && error.type === type;
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  const problem = problemFor(error);
  const logFields = {
    errorName: error instanceof Error ? error.name : 'UnknownError',
    code: problem.code,
  };
  if (problem.status >= 500 && problem.status < 600) {
    if (problem.status === 500) req.log?.error(logFields, 'Falló el pedido');
    else req.log?.warn(logFields, 'Falló una dependencia del pedido');
  } else {
    req.log?.info(logFields, 'El pedido no pudo completarse');
  }
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ApiError && error.retryAfterSeconds !== undefined) {
    res.setHeader('Retry-After', error.retryAfterSeconds);
  }
  const requestId =
    typeof req.id === 'string'
      ? req.id
      : typeof req.id === 'number'
        ? req.id.toFixed(0)
        : undefined;
  sendProblem(res, problem, requestId);
};
