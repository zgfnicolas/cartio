import { z } from 'zod';
import { DEACTIVATED_AUTHOR_NAME } from '../../lib/short-name.ts';

export { DEACTIVATED_AUTHOR_NAME };

// Reglas puras del listado público de reseñas (HU-04, RN-23): sin I/O ni reloj implícito.

const FALLBACK_AUTHOR_NAME = 'Cliente';
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

// RN-23 y HU-04: las reseñas públicas muestran solo el nombre de pila; las de usuarios dados de baja conservan la firma completa.
export function toReviewAuthorName(name: string, deactivatedAt: Date | null): string {
  if (deactivatedAt !== null) return DEACTIVATED_AUTHOR_NAME;
  const trimmed = name.trim();
  if (trimmed === DEACTIVATED_AUTHOR_NAME) return DEACTIVATED_AUTHOR_NAME;
  if (trimmed.length === 0) return FALLBACK_AUTHOR_NAME;
  const firstToken = trimmed.split(/\s+/u, 1)[0];
  return firstToken && firstToken.length > 0 ? firstToken : FALLBACK_AUTHOR_NAME;
}

// Cursor opaco del listado público de reseñas: fecha de creación e id de la última reseña de la página.
export type PublicReviewCursor = { createdAt: Date; id: string };

const cursorSchema = z.strictObject({
  createdAt: z.iso.datetime(),
  id: z.uuid(),
});

export class InvalidReviewListCursorError extends Error {}

export function encodePublicReviewCursor(cursor: PublicReviewCursor): string {
  return Buffer.from(
    JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id }),
  ).toString('base64url');
}

export function decodePublicReviewCursor(raw: string): PublicReviewCursor {
  if (!BASE64URL_PATTERN.test(raw)) throw new InvalidReviewListCursorError();
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const valid = cursorSchema.parse(parsed);
    const createdAt = new Date(valid.createdAt);
    if (Number.isNaN(createdAt.getTime())) throw new InvalidReviewListCursorError();
    return { createdAt, id: valid.id };
  } catch {
    throw new InvalidReviewListCursorError();
  }
}
