'use client';

import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { accessDenied } from '@/lib/owner/access-denied';
import { useOwnerProfile } from '@/lib/owner/use-owner-profile';
import { OwnerMenuScreen } from './owner-menu-screen';

/** "Menú": el editor necesita el slug del comercio para enlazar el menú público. */
export function OwnerMenuSection({ merchantId }: { merchantId: string }) {
  const { profile } = useOwnerProfile(merchantId);
  if (profile.data && !(profile.isError && accessDenied(profile.error)))
    return <OwnerMenuScreen key={merchantId} merchantId={merchantId} slug={profile.data.slug} />;
  if (profile.isPending)
    return (
      <>
        <PageHeader title="Menú" />
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">Cargando menú…</span>
          <Skeleton className="h-11 w-96 max-w-full" />
          <Skeleton className="h-52 w-full rounded-md" />
        </div>
      </>
    );
  return (
    <div className="flex flex-col items-start gap-3">
      <PageHeader title="Menú" />
      <p role="alert">No pudimos cargar el menú.</p>
      <Button onClick={() => void profile.refetch()}>Reintentar</Button>
    </div>
  );
}
