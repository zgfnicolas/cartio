import type { MetadataRoute } from 'next';

import { protectedPathPrefixes } from '@/lib/auth/route-protection';
import { absoluteUrl } from '@/lib/seo/site';

// #449. Fuera de producción, además, `proxy.ts` responde con `X-Robots-Tag: noindex`.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: [...protectedPathPrefixes, '/api/'] },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
