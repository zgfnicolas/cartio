import { merchantSlugSchema } from '@cartio/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { MerchantProfilePrefetch } from '@/components/merchant-profile/merchant-profile-prefetch';
import { MerchantProfileSkeleton } from '@/components/merchant-profile/merchant-profile-skeleton';
import { buildMerchantMetadata } from '@/lib/merchant-profile/metadata';

type MerchantPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: MerchantPageProps): Promise<Metadata> {
  const { slug } = await params;
  return buildMerchantMetadata(slug);
}

export default async function MerchantPage({ params }: MerchantPageProps) {
  const { slug } = await params;
  // ADR 0013: el slug viene de la URL y se valida antes de renderizar o pedir a la API.
  const parsed = merchantSlugSchema.safeParse(slug);
  if (!parsed.success) notFound();

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-4 sm:py-8">
        {/* #302, ADR 0014: `MerchantProfilePrefetch` pide la ficha en el servidor (tope de 2 s) y la
            pestaña elegida sale de la URL (`useSearchParams`): los dos piden un límite de Suspense. */}
        <Suspense fallback={<MerchantProfileSkeleton />}>
          <MerchantProfilePrefetch slug={parsed.data} />
        </Suspense>
      </main>
    </div>
  );
}
