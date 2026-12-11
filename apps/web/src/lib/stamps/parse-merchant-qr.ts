'use client';

import { checkoutQrRequestSchema } from '@cartio/shared';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export type ParsedMerchantQr = {
  token: string;
  merchantId: string;
};

/**
 * Extrae `merchantId` (`sub`) de un QR del comercio (JWT firmado con `kind: 'merchant'`) sin
 * verificar la firma: solo sirve para elegir la ruta `POST /merchants/:merchantId/visits/scan`.
 * La firma, el vencimiento y el uso único los valida siempre la API (RN-01, RN-03).
 */
export function parseMerchantQrToken(raw: string): ParsedMerchantQr | null {
  const token = raw.trim();
  if (!checkoutQrRequestSchema.safeParse({ token }).success) return null;

  const parts = token.split('.');
  if (
    parts.length !== 3 ||
    !parts[0] ||
    !parts[1] ||
    !parts[2] ||
    !BASE64URL_PATTERN.test(parts[0]) ||
    !BASE64URL_PATTERN.test(parts[1]) ||
    !BASE64URL_PATTERN.test(parts[2])
  ) {
    return null;
  }

  try {
    const normalized = parts[1].replaceAll('-', '+').replaceAll('_', '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const claims: unknown = JSON.parse(atob(padded));
    if (typeof claims !== 'object' || claims === null) return null;

    const kind = 'kind' in claims ? claims.kind : undefined;
    const sub = 'sub' in claims ? claims.sub : undefined;
    if (kind !== 'merchant' || typeof sub !== 'string' || !UUID_PATTERN.test(sub)) {
      return null;
    }

    return { token, merchantId: sub.toLowerCase() };
  } catch {
    return null;
  }
}
