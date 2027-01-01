import type { Metadata } from 'next';
import { Suspense } from 'react';

import { MenuItemsPrefetch } from '@/components/menu-catalog/menu-items-prefetch';
import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import type { PageSearchParams } from '@/lib/merchants/prefetch-merchants';
import { routes } from '@/lib/routes';
import { pageMetadata } from '@/lib/seo/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Platos · Cartio',
  description:
    'Platos de comercios de Corrientes con precio real y puntaje de reseñas verificadas.',
  path: routes.menuItems,
});

function CatalogFallback() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance">Platos</h1>
      <MerchantListSkeleton />
    </div>
  );
}

export default function MenuItemsPage({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  return (
    <main className="flex w-full flex-1 flex-col">
      <Suspense fallback={<CatalogFallback />}>
        <MenuItemsPrefetch searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
