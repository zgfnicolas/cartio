import type { MetadataRoute } from 'next';

import { isDemoModeEnabled } from '@/lib/demo-mode';
import { merchantPath } from '@/lib/routes';
import { listMerchantSlugs } from '@/lib/seo/list-merchant-slugs';
import { absoluteUrl, indexablePaths } from '@/lib/seo/site';

// Se arma en cada pedido (la API puede estar dormida en el build); la lista queda en caché 1 h.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // #449: en modo demo los comercios son ficticios y sus fichas no se indexan.
  const slugs = isDemoModeEnabled() ? [] : await listMerchantSlugs();
  return [...indexablePaths, ...slugs.map(merchantPath)].map((path) => ({
    url: absoluteUrl(path),
  }));
}
