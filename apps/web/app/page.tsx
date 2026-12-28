import { Suspense } from 'react';

import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import { MerchantsPrefetch } from '@/components/merchants/merchants-prefetch';
import type { PageSearchParams } from '@/lib/merchants/prefetch-merchants';

function DirectoryFallback() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance">
          Comercios
        </h1>
        <p className="text-sm text-ink-muted">
          Menús, sellos y reseñas de los comercios de tu barrio.
        </p>
      </header>
      <MerchantListSkeleton />
    </div>
  );
}

// Server Component (#302, ADR 0014): `MerchantsPrefetch` pide en el servidor la primera página del
// listado con un tope de 2 s. El `main` ocupa el ancho completo para permitir bandas a sangre.
export default function HomePage({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  return (
    <div className="flex flex-1 flex-col">
      <main className="flex w-full flex-1 flex-col">
        <Suspense fallback={<DirectoryFallback />}>
          <MerchantsPrefetch searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
