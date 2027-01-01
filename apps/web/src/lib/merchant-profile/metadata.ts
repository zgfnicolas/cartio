import { merchantProfileResponseSchema, merchantSlugSchema } from '@cartio/shared';
import type { Metadata } from 'next';

import { serverApiGet, type ServerApiDeps } from '../api/server-api';
import { isDemoModeEnabled } from '../demo-mode';
import { merchantPath } from '../routes';
import { pageMetadata } from '../seo/page-metadata';
import { MERCHANT_TYPE_LABELS } from './format';

const GENERIC_TITLE = 'Comercio · Cartio';
const GENERIC_DESCRIPTION = 'Explorá menús, horarios, sellos y reseñas verificadas en Cartio.';

export const GENERIC_MERCHANT_METADATA: Metadata = {
  title: GENERIC_TITLE,
  description: GENERIC_DESCRIPTION,
};

/**
 * Metadatos de `/comercios/[slug]` en el servidor (ADR 0013, #449):
 * - valida el `slug` con `merchantSlugSchema` antes de llamar a la API;
 * - pide el perfil con tope de 2 s y sin caché: una respuesta guardada seguiría publicando un
 *   comercio desactivado, porque Next no la reemplaza con un 404 (RN-24);
 * - un comercio inexistente o desactivado (RN-24) no se indexa ni lleva canonical;
 * - si la API no responde, título y descripción genéricos;
 * - en modo demo la ficha no se indexa: los comercios son ficticios.
 */
export async function buildMerchantMetadata(
  rawSlug: string,
  deps?: ServerApiDeps,
): Promise<Metadata> {
  const parsedSlug = merchantSlugSchema.safeParse(rawSlug);
  if (!parsedSlug.success) return GENERIC_MERCHANT_METADATA;

  const result = await serverApiGet(
    `/merchants/${encodeURIComponent(parsedSlug.data)}`,
    merchantProfileResponseSchema,
    deps,
  );
  if (result.status === 'not_found') {
    return { ...GENERIC_MERCHANT_METADATA, robots: { index: false } };
  }

  const path = merchantPath(parsedSlug.data);
  const demo: Metadata = isDemoModeEnabled() ? { robots: { index: false } } : {};
  if (result.status !== 'ok') {
    return {
      ...pageMetadata({ title: GENERIC_TITLE, description: GENERIC_DESCRIPTION, path }),
      ...demo,
    };
  }

  const merchant = result.data;
  const typeLabel = MERCHANT_TYPE_LABELS[merchant.typeSlug];
  return {
    ...pageMetadata({
      title: `${merchant.name} · Cartio`,
      description:
        merchant.description ??
        `${typeLabel} en ${merchant.address}. Mirá el menú, horarios y reseñas en Cartio.`,
      path,
      ...(merchant.coverUrl ? { image: { url: merchant.coverUrl, alt: merchant.name } } : {}),
    }),
    ...demo,
  };
}
