'use client';

import type { ProfileResponse } from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { FormAlert } from '@/components/auth/form-alert';
import { RequireSession } from '@/components/auth/require-session';
import { ScreenHeading } from '@/components/auth/screen-heading';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { accountAccessItemsFor, type AccountAccessItem } from '@/lib/navigation/destinations';
import type { SessionRole } from '@/lib/navigation/session-role';
import { useSessionRole } from '@/lib/navigation/use-session-role';
import type { PrepareImage } from '@/lib/images/prepare-image';
import { routes } from '@/lib/routes';

import { AssistantMemorySection } from './assistant-memory-section';
import { ProfileNameForm } from './profile-name-form';
import { ProfilePhoto } from './profile-photo';
import { RoleBadge } from './role-badge';

export type ProfileScreenProps = {
  /** Reduce la foto antes de subirla. En los tests, un doble: jsdom no tiene canvas. */
  prepareImage?: PrepareImage | undefined;
};

/** `/perfil` (plan #74, decisión 1; `12d-perfil-mobile`): solo con sesión. */
export function ProfileScreen({ prepareImage }: ProfileScreenProps) {
  return (
    <RequireSession>
      <ProfileContent prepareImage={prepareImage} />
    </RequireSession>
  );
}

function ProfileSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">Cargando tu perfil…</span>
      <div className="flex items-center gap-4">
        <Skeleton className="size-24 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      </div>
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

function AccessCardList({ ariaLabel, items }: { ariaLabel: string; items: AccountAccessItem[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={ariaLabel}>
      <Card className="gap-0 overflow-hidden p-0">
        <ul className="divide-y-2 divide-line-muted">
          {items.map(({ id, href, label, icon: Icon }) => (
            <li key={id}>
              <Link
                href={href}
                className="flex min-h-12 items-center gap-3 px-4 py-3 font-sans font-semibold text-ink transition-colors hover:bg-sunken"
              >
                <Icon aria-hidden="true" className="size-5 shrink-0 text-ink" />
                <span className="min-w-0 flex-1">{label}</span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </nav>
  );
}

function ProfileAccesses({
  role,
  sessionRole,
  emailVerified,
}: {
  role: ProfileResponse['role'];
  sessionRole: SessionRole | undefined;
  emailVerified: boolean;
}) {
  const items = accountAccessItemsFor({
    role,
    sessionRole,
    emailVerified,
    pathname: routes.profile,
    includeProfileLink: false,
  });
  const generalItems = items.filter((item) => item.section === 'general');
  const operationalItems = items.filter((item) => item.section === 'operational');
  const securityItems = items.filter((item) => item.section === 'security');

  return (
    <>
      {/* RN-27: el admin no ve destinos de cliente; tiene su bloque propio de gestión. */}
      {role === 'customer' ? (
        <AccessCardList ariaLabel="Tus accesos" items={[...generalItems, ...operationalItems]} />
      ) : (
        <AccessCardList ariaLabel="Gestión" items={operationalItems} />
      )}
      {/* RN-43: la memoria del asistente es del cliente; el admin no usa el asistente (RN-27). */}
      {role === 'customer' && <AssistantMemorySection />}
      {/* #382: todos los roles, también sin el email verificado, ven dónde está abierta su cuenta. */}
      <AccessCardList ariaLabel="Seguridad" items={securityItems} />
    </>
  );
}

function LogoutButton() {
  const { logout } = useSession();
  const logoutMutation = useMutation({ mutationFn: logout });
  return (
    <div className="flex flex-col gap-2">
      <FormAlert error={logoutMutation.error} />
      <Button
        variant="secondary"
        loading={logoutMutation.isPending}
        onClick={() => logoutMutation.mutate()}
        className="w-full lg:w-auto"
      >
        Cerrar sesión
      </Button>
    </div>
  );
}

function ProfileContent({ prepareImage }: ProfileScreenProps) {
  const user = useCurrentUser();
  const profile = user.data;
  const sessionRole = useSessionRole(profile);

  return (
    <main className="mx-auto flex flex-1 w-full max-w-120 flex-col gap-6 px-4 py-6 sm:max-w-160 sm:py-8 lg:max-w-5xl">
      <ScreenHeading>Perfil</ScreenHeading>

      {profile ? (
        // Desde `lg`, dos zonas: la tarjeta del usuario fija a la izquierda y, a la derecha, sus
        // datos, los accesos y la sesión. En el celular y la tablet, todo en una columna.
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          <div className="lg:sticky lg:top-[calc(var(--top-nav-height)+1rem)]">
            <ProfilePhoto
              profile={profile}
              prepareImage={prepareImage}
              roleBadge={sessionRole && <RoleBadge role={sessionRole} />}
            />
          </div>
          <div className="flex flex-col gap-6 lg:max-w-2xl">
            <ProfileNameForm profile={profile} />
            <ProfileAccesses
              role={profile.role}
              sessionRole={sessionRole}
              emailVerified={profile.emailVerified}
            />
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <LogoutButton />
              {profile.role === 'customer' ? (
                <Link
                  href={routes.deactivation}
                  className="inline-flex min-h-11 items-center self-center font-sans text-sm font-semibold text-error underline underline-offset-4"
                >
                  Darme de baja
                </Link>
              ) : (
                <p className="text-center font-sans text-sm text-ink-muted lg:text-right">
                  Como administrador, no podés darte de baja desde la web.
                </p>
              )}
            </div>
          </div>
        </div>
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
        // Las mismas zonas que el perfil cargado, para que nada salte.
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          <Card>
            <ProfileSkeleton />
          </Card>
          <div aria-hidden="true" className="hidden flex-col gap-6 lg:flex lg:max-w-2xl">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        </div>
      )}
    </main>
  );
}
