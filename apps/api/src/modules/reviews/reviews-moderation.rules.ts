import { z } from 'zod';

// Cursor opaco de la cola de moderación: fecha e id de la última denuncia de la página (FIFO).
export type ReviewFlagCursor = { createdAt: Date; id: string };

const cursorSchema = z.strictObject({
  createdAt: z.iso.datetime(),
  id: z.uuid(),
});

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export class InvalidReviewFlagCursorError extends Error {}

export function encodeReviewFlagCursor(cursor: ReviewFlagCursor): string {
  return Buffer.from(
    JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id }),
  ).toString('base64url');
}

export function decodeReviewFlagCursor(raw: string): ReviewFlagCursor {
  if (!BASE64URL_PATTERN.test(raw)) throw new InvalidReviewFlagCursorError();
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const valid = cursorSchema.parse(parsed);
    const createdAt = new Date(valid.createdAt);
    if (Number.isNaN(createdAt.getTime())) throw new InvalidReviewFlagCursorError();
    return { createdAt, id: valid.id };
  } catch {
    throw new InvalidReviewFlagCursorError();
  }
}
