import { z } from 'zod';

// Cursor opaco de la búsqueda por cercanía: distancia exacta en metros y id del último comercio.
export type MerchantNearbyCursor = { distanceMetersExact: number; id: string };

const cursorSchema = z.strictObject({
  distanceMetersExact: z.number().finite().min(0),
  id: z.uuid(),
});

export class InvalidMerchantNearbyCursorError extends Error {}

export function encodeMerchantNearbyCursor(cursor: MerchantNearbyCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeMerchantNearbyCursor(raw: string): MerchantNearbyCursor {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    return cursorSchema.parse(parsed);
  } catch {
    throw new InvalidMerchantNearbyCursorError();
  }
}
