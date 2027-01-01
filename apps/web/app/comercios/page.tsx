import type { Metadata } from 'next';
import { Suspense } from 'react';

import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import { MerchantsPrefetch } from '@/components/merchants/merchants-prefetch';
import type { PageSearchParams } from '@/lib/merchants/prefetch-merchants';
import { routes } from '@/lib/routes';
import { pageMetadata } from '@/lib/seo/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Comercios · Cartio',
  description: 'Comercios gastronómicos de Corrientes con menú, sellos y reseñas verificadas.',
  path: routes.merchants,
});

function CatalogFallback() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance">
        Comercios
      </h1>
      <MerchantListSkeleton />
    </div>
  );
}

export default function MerchantsPage({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={<CatalogFallback />}>
        <MerchantsPrefetch searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
