import { HydrationBoundary } from '@tanstack/react-query';
import { notFound } from 'next/navigation';

import { JsonLd } from '@/components/seo/json-ld';
import { prefetchMerchantProfile } from '@/lib/merchant-profile/prefetch-merchant-profile';
import { merchantJsonLd } from '@/lib/seo/json-ld';

import { MerchantProfileScreen } from './merchant-profile-screen';

/**
 * Server Component de la ficha (#302, ADR 0014): pide en el servidor el perfil, el menú y la primera
 * página de reseñas y se los pasa a TanStack Query, así la ficha ya viene en el HTML. Un 404 de la
 * API (RN-24) muestra la pantalla de "no encontrado"; cualquier otra falla deja que el navegador
 * pida los datos, con el aviso de RNF-10.
 */
export async function MerchantProfilePrefetch({ slug }: { slug: string }) {
  const { state, notFound: isNotFound, profile } = await prefetchMerchantProfile(slug);
  if (isNotFound) notFound();

  return (
    <HydrationBoundary state={state}>
      {/* #449, RN-24: de la lectura sin caché, para no publicar un comercio desactivado. */}
      {profile && <JsonLd data={merchantJsonLd(profile)} />}
      <MerchantProfileScreen slug={slug} />
    </HydrationBoundary>
  );
}
