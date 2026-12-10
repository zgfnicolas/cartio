import { merchantProfileResponseSchema, merchantSlugSchema } from '@cartio/shared';
import type { Metadata } from 'next';

import { MERCHANT_TYPE_LABELS } from './format';

export const GENERIC_MERCHANT_METADATA: Metadata = {
  title: 'Comercio · Cartio',
  description: 'Explorá menús, horarios, sellos y reseñas verificadas en Cartio.',
};

export type MetadataFetchDeps = {
  apiOrigin?: string | undefined;
  proxySecret?: string | undefined;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
};

/**
 * Arma los metadatos de `/comercios/[slug]` en el servidor (ADR 0013):
 * - valida el `slug` con `merchantSlugSchema` antes de llamar a la API;
 * - pide el perfil con tope de 2 s y caché de 1 h (`revalidate: 3600`);
 * - ante cualquier fallo devuelve un título y descripción genéricos.
 */
export async function buildMerchantMetadata(
  rawSlug: string,
  deps: MetadataFetchDeps = {},
): Promise<Metadata> {
  const parsedSlug = merchantSlugSchema.safeParse(rawSlug);
  if (!parsedSlug.success) return GENERIC_MERCHANT_METADATA;

  const apiOrigin = deps.apiOrigin ?? process.env.API_ORIGIN;
  if (!apiOrigin) return GENERIC_MERCHANT_METADATA;

  const proxySecret = deps.proxySecret ?? process.env.PROXY_SECRET;
  const fetchFn = deps.fetchFn ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 2_000;

  const origin = apiOrigin.replace(/\/+$/, '');
  const url = `${origin}/api/v1/merchants/${encodeURIComponent(parsedSlug.data)}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (proxySecret) headers['X-Proxy-Secret'] = proxySecret;

  try {
    const response = await fetchFn(url, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      next: { revalidate: 3600 },
    });
    if (!response.ok) return GENERIC_MERCHANT_METADATA;

    const json: unknown = await response.json();
    const parsed = merchantProfileResponseSchema.safeParse(json);
    if (!parsed.success) return GENERIC_MERCHANT_METADATA;

    const merchant = parsed.data;
    const typeLabel = MERCHANT_TYPE_LABELS[merchant.typeSlug];
    const title = `${merchant.name} · Cartio`;
    const description =
      merchant.description ??
      `${typeLabel} en ${merchant.address}. Mirá el menú, horarios y reseñas en Cartio.`;

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        type: 'website',
        ...(merchant.coverUrl ? { images: [{ url: merchant.coverUrl, alt: merchant.name }] } : {}),
      },
    };
  } catch {
    return GENERIC_MERCHANT_METADATA;
  }
}
