'use client';

import Link from 'next/link';
import { useState } from 'react';
import { flushSync } from 'react-dom';

import { FormAlert } from '@/components/auth/form-alert';
import { RequireSession } from '@/components/auth/require-session';
import { ScreenHeading } from '@/components/auth/screen-heading';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import type { PrepareImage } from '@/lib/images/prepare-image';
import { routes } from '@/lib/routes';

import { DeactivationDone } from './deactivation-done';
import { DeactivationForm } from './deactivation-form';
import { ProfileNameForm } from './profile-name-form';
import { ProfilePhoto } from './profile-photo';

export type ProfileScreenProps = {
  /** Reduce la foto antes de subirla. En los tests, un doble: jsdom no tiene canvas. */
  prepareImage?: PrepareImage | undefined;
};

/**
 * `/perfil` (plan #74, decisión 1): solo con sesión. El estado final de la baja vive por encima de
 * `RequireSession`: al darse de baja ya no hay sesión, y sin esto saltaría la redirección al login.
 */
export function ProfileScreen({ prepareImage }: ProfileScreenProps) {
  const [deactivated, setDeactivated] = useState(false);

  if (deactivated) return <DeactivationDone />;

  return (
    <RequireSession>
      <ProfileContent
        prepareImage={prepareImage}
        // Sincrónico: tiene que estar pintado antes de que `useDeactivation` cierre la sesión.
        onDeactivated={() => flushSync(() => setDeactivated(true))}
      />
    </RequireSession>
  );
}

function ProfileSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">Cargando tu perfil…</span>
      <Skeleton className="size-24 rounded-full" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

function ProfileContent({
  prepareImage,
  onDeactivated,
}: ProfileScreenProps & { onDeactivated: () => void }) {
  const user = useCurrentUser();
  const profile = user.data;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Link
          href={routes.home}
          className="self-start font-sans text-sm font-semibold text-blue underline underline-offset-4"
        >
          Volver al inicio
        </Link>
        <ScreenHeading>Tu perfil</ScreenHeading>
      </div>

      {profile ? (
        <>
          <ProfilePhoto profile={profile} prepareImage={prepareImage} />
          <ProfileNameForm profile={profile} />
          <DeactivationForm profile={profile} onDeactivated={onDeactivated} />
        </>
      ) : user.isError ? (
        <div className="flex flex-col gap-3">
          <FormAlert error={user.error} />
          <Button
            variant="secondary"
            loading={user.isFetching}
            onClick={() => void user.refetch()}
            className="self-start"
          >
            Reintentar
          </Button>
        </div>
      ) : (
        <Card>
          <ProfileSkeleton />
        </Card>
      )}
    </main>
  );
}
