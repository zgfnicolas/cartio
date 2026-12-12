import { merchantSlugSchema } from '@cartio/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { MerchantProfileScreen } from '@/components/merchant-profile/merchant-profile-screen';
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
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-4 sm:py-8">
        {/* La pestaña elegida sale de la URL (`useSearchParams`), que pide un límite de Suspense. */}
        <Suspense fallback={<MerchantProfileSkeleton />}>
          <MerchantProfileScreen slug={parsed.data} />
        </Suspense>
      </main>
    </div>
  );
}
