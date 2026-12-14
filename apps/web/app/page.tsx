import { Suspense } from 'react';

import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import { MerchantsDirectory } from '@/components/merchants/merchants-directory';

function DirectoryFallback() {
  return (
    <div className="flex flex-col gap-6">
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

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-8">
        <Suspense fallback={<DirectoryFallback />}>
          <MerchantsDirectory />
        </Suspense>
      </main>
    </div>
  );
}
