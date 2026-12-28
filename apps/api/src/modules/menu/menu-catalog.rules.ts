import { z } from 'zod';
import { menuItemCatalogSortSchema, type MenuItemCatalogSort } from '@cartio/shared';

export type MenuCatalogCursor = {
  sort: MenuItemCatalogSort;
  adjustedScore: number;
  priceCents: number;
  id: string;
};

const cursorSchema = z.strictObject({
  sort: menuItemCatalogSortSchema,
  adjustedScore: z.number().finite().min(0).max(5),
  priceCents: z.int().nonnegative().max(2_147_483_647),
  id: z.uuid(),
});

export class InvalidMenuCatalogCursorError extends Error {}

export function encodeMenuCatalogCursor(cursor: MenuCatalogCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeMenuCatalogCursor(
  raw: string,
  expectedSort: MenuItemCatalogSort,
): MenuCatalogCursor {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const cursor = cursorSchema.parse(parsed);
    if (cursor.sort !== expectedSort) throw new InvalidMenuCatalogCursorError();
    return cursor;
  } catch {
    throw new InvalidMenuCatalogCursorError();
  }
}
