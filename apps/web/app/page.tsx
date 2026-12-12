import Link from 'next/link';
import { Suspense } from 'react';

import { UserNav } from '@/components/auth/user-nav';
import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import { MerchantsDirectory } from '@/components/merchants/merchants-directory';
import { routes } from '@/lib/routes';

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 pt-6 pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Comercios</h1>
          <p className="text-sm text-ink-muted">
            Menús, sellos y reseñas de los comercios de tu barrio.
          </p>
        </div>
        <UserNav />
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-4">
        <Suspense fallback={<MerchantListSkeleton />}>
          <MerchantsDirectory />
        </Suspense>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 py-8">
        <Link
          href={routes.terms}
          className="font-sans text-sm font-semibold text-blue underline underline-offset-4"
        >
          Términos y privacidad
        </Link>
      </footer>
    </div>
  );
}
