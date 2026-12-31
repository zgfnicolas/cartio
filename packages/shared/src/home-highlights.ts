import { z } from 'zod';
import { publicMenuItemCardSchema } from './menu-catalog.ts';
import { merchantCardSchema } from './merchants-listing.ts';

/** Comercios y platos que muestra la portada (RN-47). */
export const HOME_HIGHLIGHTS_LIMIT = 10;
/** Tope de platos de un mismo comercio entre los destacados (RN-47). */
export const HOME_HIGHLIGHTS_ITEMS_PER_MERCHANT = 2;

export const homeHighlightsQuerySchema = z.strictObject({});

export const homeHighlightsResponseSchema = z.strictObject({
  merchants: z.array(merchantCardSchema).max(HOME_HIGHLIGHTS_LIMIT),
  menuItems: z.array(publicMenuItemCardSchema).max(HOME_HIGHLIGHTS_LIMIT),
});

export type HomeHighlightsResponse = z.infer<typeof homeHighlightsResponseSchema>;
