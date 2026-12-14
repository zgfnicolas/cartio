import { z } from 'zod';

// Cursor opaco del listado público: el Puntaje ajustado y el id del último comercio de la página.
export type MerchantListCursor = { adjustedScore: number; id: string };

const cursorSchema = z.strictObject({
  adjustedScore: z.number().finite().min(0).max(5),
  id: z.uuid(),
});

export class InvalidMerchantListCursorError extends Error {}

export function encodeMerchantListCursor(cursor: MerchantListCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeMerchantListCursor(raw: string): MerchantListCursor {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    return cursorSchema.parse(parsed);
  } catch {
    throw new InvalidMerchantListCursorError();
  }
}
