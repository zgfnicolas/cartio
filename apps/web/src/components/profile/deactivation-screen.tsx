'use client';

import { useState } from 'react';
import { flushSync } from 'react-dom';

import { FormAlert } from '@/components/auth/form-alert';
import { RequireSession } from '@/components/auth/require-session';
import { ScreenHeader } from '@/components/navigation/screen-header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { routes } from '@/lib/routes';

import { DeactivationDone } from './deactivation-done';
import { DeactivationForm } from './deactivation-form';
import { ProfileWorkspaceShell } from './profile-workspace-shell';

/**
 * `/perfil/baja` (`12e`, `12f`; RN-23): la baja en una pantalla propia. El estado final vive por
 * encima de `RequireSession`: al darse de baja ya no hay sesión, y sin esto saltaría la redirección
 * al login.
 */
export function DeactivationScreen() {
  const [deactivated, setDeactivated] = useState(false);

  if (deactivated) return <DeactivationDone />;

  return (
    <RequireSession>
      <DeactivationContent
        // Sincrónico: tiene que estar pintado antes de que `useDeactivation` cierre la sesión.
        onDeactivated={() => flushSync(() => setDeactivated(true))}
      />
    </RequireSession>
  );
}

function DeactivationContent({ onDeactivated }: { onDeactivated: () => void }) {
  const user = useCurrentUser();
  const profile = user.data;

  return (
    <ProfileWorkspaceShell profile={profile}>
      <div className="flex max-w-2xl flex-col gap-6">
        <ScreenHeader backHref={routes.profile} title="Darme de baja" />

        {profile ? (
          <DeactivationForm profile={profile} onDeactivated={onDeactivated} />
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
          <div aria-busy="true" className="flex flex-col gap-4">
            <span className="sr-only">Cargando…</span>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        )}
      </div>
    </ProfileWorkspaceShell>
  );
}
