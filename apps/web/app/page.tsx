import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { HomePrefetch } from '@/components/home/home-prefetch';
import { JsonLd } from '@/components/seo/json-ld';
import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import { searchParamsReader, type PageSearchParams } from '@/lib/merchants/prefetch-merchants';
import { sessionIndicatorCookieName } from '@/lib/auth/route-protection';
import { legacyCatalogUrl } from '@/lib/navigation/legacy-catalog-url';
import { routes } from '@/lib/routes';
import { siteJsonLd } from '@/lib/seo/json-ld';
import { pageMetadata } from '@/lib/seo/page-metadata';
import { SITE_DESCRIPTION } from '@/lib/seo/site';

export const metadata: Metadata = pageMetadata({
  title: 'Cartio · Menús, sellos y reseñas verificadas',
  description: SITE_DESCRIPTION,
  path: routes.home,
});

// Server Component (#446, ADR 0014): `HomePrefetch` pide en el servidor los destacados con un tope
// de 2 s. El `main` ocupa el ancho completo para permitir bandas a sangre.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  const catalogUrl = legacyCatalogUrl(searchParamsReader(await searchParams));
  if (catalogUrl) redirect(catalogUrl);
  // #448: sin la cookie indicadora se arma la portada del visitante ya en el servidor. Es el mismo
  // chequeo optimista de `proxy.ts` (ADR 0014): no lee ningún dato de la sesión.
  const hasSessionCookie = (await cookies()).has(sessionIndicatorCookieName);

  return (
    <div className="flex flex-1 flex-col">
      <JsonLd data={siteJsonLd()} />
      <main className="flex w-full flex-1 flex-col">
        <Suspense
          fallback={
            <div className="mx-auto min-h-dvh w-full max-w-6xl px-4 py-8">
              <MerchantListSkeleton />
            </div>
          }
        >
          <HomePrefetch hasSessionCookie={hasSessionCookie} />
        </Suspense>
      </main>
    </div>
  );
}
