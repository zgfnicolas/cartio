// Fichas para el sitemap (#449). Sin `'use client'`: lo usa el servidor.
import { merchantListResponseSchema } from '@cartio/shared';

import { serverApiGet, type ServerApiDeps } from '../api/server-api';

/** Tope de páginas, para no recorrer sin fin: 2000 comercios. */
const MAX_PAGES = 40;
/** Plazo de todo el recorrido: `/sitemap.xml` es público y no puede quedar esperando. */
const DEADLINE_MS = 10_000;

/** Slugs de los comercios activos (RN-24). Si la API no responde, ninguno. */
export async function listMerchantSlugs(deps: ServerApiDeps = {}): Promise<string[]> {
  const slugs: string[] = [];
  let cursor: string | null = null;
  const deadline = Date.now() + DEADLINE_MS;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query: URLSearchParams = new URLSearchParams({
      limit: '50',
      ...(cursor ? { cursor } : {}),
    });
    const result = await serverApiGet(
      `/merchants?${query.toString()}`,
      merchantListResponseSchema,
      { ...deps, revalidateSeconds: 3600 },
    );
    if (result.status !== 'ok' || Date.now() > deadline) return [];
    slugs.push(...result.data.items.map((merchant) => merchant.slug));
    cursor = result.data.nextCursor;
    if (!cursor) break;
  }

  return slugs;
}
