import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { HomePrefetch } from '@/components/home/home-prefetch';
import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import { searchParamsReader, type PageSearchParams } from '@/lib/merchants/prefetch-merchants';
import { legacyCatalogUrl } from '@/lib/navigation/legacy-catalog-url';

// Server Component (#446, ADR 0014): `HomePrefetch` pide en el servidor los destacados con un tope
// de 2 s. El `main` ocupa el ancho completo para permitir bandas a sangre.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  const catalogUrl = legacyCatalogUrl(searchParamsReader(await searchParams));
  if (catalogUrl) redirect(catalogUrl);

  return (
    <div className="flex flex-1 flex-col">
      <main className="flex w-full flex-1 flex-col">
        <Suspense
          fallback={
            <div className="mx-auto w-full max-w-6xl px-4 py-8">
              <MerchantListSkeleton />
            </div>
          }
        >
          <HomePrefetch />
        </Suspense>
      </main>
    </div>
  );
}
