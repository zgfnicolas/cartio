import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ApiError } from './problem.ts';

export const PROXY_SECRET_HEADER = 'x-proxy-secret';

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

// Compara hashes para que ni la longitud ni el tiempo de respuesta revelen el secreto.
export function requireProxySecret(secret: string | undefined): RequestHandler {
  if (secret === undefined) return (_req, _res, next) => next();

  const expected = sha256(secret);
  return (req, res, next) => {
    const header = req.headers[PROXY_SECRET_HEADER];
    if (typeof header !== 'string' || !timingSafeEqual(sha256(header), expected)) {
      next(new ApiError(403, 'proxy_required', 'Acceso no permitido'));
      return;
    }
    next();
  };
}
