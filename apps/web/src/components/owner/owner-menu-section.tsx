'use client';

import { Button } from '@/components/ui/button';
import { accessDenied } from '@/lib/owner/access-denied';
import { useOwnerProfile } from '@/lib/owner/use-owner-profile';
import { OwnerMenuScreen } from './owner-menu-screen';

/** "Menú": el editor necesita el slug del comercio para enlazar el menú público. */
export function OwnerMenuSection({ merchantId }: { merchantId: string }) {
  const { profile } = useOwnerProfile(merchantId);
  if (profile.data && !(profile.isError && accessDenied(profile.error)))
    return <OwnerMenuScreen key={merchantId} merchantId={merchantId} slug={profile.data.slug} />;
  if (profile.isPending) return <p role="status">Cargando menú…</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert">No pudimos cargar el menú.</p>
      <Button onClick={() => void profile.refetch()}>Reintentar</Button>
    </div>
  );
}
