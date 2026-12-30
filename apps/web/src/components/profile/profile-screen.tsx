'use client';

import type { ProfileResponse } from '@cartio/shared';
import { Check, MonitorSmartphone, ShieldAlert, Store, UserRound } from 'lucide-react';
import Link from 'next/link';

import { FormAlert } from '@/components/auth/form-alert';
import { RequireSession } from '@/components/auth/require-session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import type { PrepareImage } from '@/lib/images/prepare-image';
import type { SessionRole } from '@/lib/navigation/session-role';
import { useSessionRole } from '@/lib/navigation/use-session-role';
import { routes } from '@/lib/routes';

import { AssistantMemorySection } from './assistant-memory-section';
import { ProfileNameForm } from './profile-name-form';
import { ProfilePhoto } from './profile-photo';
import { ProfileWorkspaceShell } from './profile-workspace-shell';
import { RoleBadge } from './role-badge';

export type ProfileScreenProps = {
  /** Reduce la foto antes de subirla. En los tests, un doble: jsdom no tiene canvas. */
  prepareImage?: PrepareImage | undefined;
};

const ROLE_SUMMARY: Record<
  SessionRole,
  { label: string; detail: string; action?: { label: string; href: string } }
> = {
  customer: {
    label: 'Cliente',
    detail: 'Sumá sellos, canjeá recompensas y reseñá tus visitas.',
  },
  owner: {
    label: 'Dueño',
    detail: 'Gestioná tu comercio, el menú, los sellos y el equipo.',
    action: { label: 'Ir al panel', href: routes.ownerPanel },
  },
  staff: {
    label: 'Empleado',
    detail: 'Otorgá sellos y entregá canjes desde el mostrador.',
    action: { label: 'Abrir caja', href: routes.cashier },
  },
  admin: {
    label: 'Administrador',
    detail: 'Alta y moderación de comercios y denuncias.',
    action: { label: 'Ver comercios', href: routes.adminMerchants },
  },
};

/** `/perfil` (plan #74, #417): sidebar modular colapsable a la izquierda y resumen equilibrado a la derecha. */
export function ProfileScreen({ prepareImage }: ProfileScreenProps) {
  return (
    <RequireSession>
      <ProfileContent prepareImage={prepareImage} />
    </RequireSession>
  );
}

function ProfileSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Cargando tu perfil…</span>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Skeleton className="h-24 w-full rounded-md" />
        <Skeleton className="h-24 w-full rounded-md" />
        <Skeleton className="h-24 w-full rounded-md" />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Skeleton className="h-56 w-full rounded-md" />
        <Skeleton className="h-56 w-full rounded-md" />
      </div>
    </div>
  );
}

function emailStatusCopy(profile: ProfileResponse): string {
  // RN-27, RN-22: el administrador no suma sellos, no canjea ni reseña; un cliente sin verificar
  // tampoco tiene habilitados sellos, canjes, reseñas, denuncias ni asistente.
  if (profile.role === 'admin') {
    return profile.emailVerified
      ? 'Cuenta de administración con email verificado.'
      : 'Revisá tu bandeja de entrada para verificar tu email.';
  }
  return profile.emailVerified
    ? 'Podés sumar sellos, canjear, reseñar y usar el asistente.'
    : 'Verificá tu email para sumar sellos, canjear, reseñar, denunciar y usar el asistente.';
}

function AccountSummaryStrip({
  profile,
  sessionRole,
}: {
  profile: ProfileResponse;
  sessionRole: SessionRole | undefined;
}) {
  const roleInfo = sessionRole ? ROLE_SUMMARY[sessionRole] : null;
  const emailVerified = profile.emailVerified;
  const roleDetail =
    profile.role === 'customer' && !emailVerified
      ? 'Podés ver menús; verificá tu email para sumar sellos y reseñar.'
      : (roleInfo?.detail ?? 'Cuenta activa en Cartio.');

  return (
    <section aria-label="Resumen de tu cuenta" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Card className="gap-1.5 p-4 shadow-sm">
        <div className="flex items-center gap-2 text-ink-muted">
          {emailVerified ? (
            <Check aria-hidden="true" className="size-4 text-success" />
          ) : (
            <ShieldAlert aria-hidden="true" className="size-4 text-ink" />
          )}
          <span className="font-mono text-xs font-semibold uppercase">Email</span>
        </div>
        <p className="font-display text-lg font-extrabold text-ink">
          {emailVerified ? 'Verificado' : 'Sin verificar'}
        </p>
        <p className="font-sans text-xs text-ink-muted">{emailStatusCopy(profile)}</p>
      </Card>

      <Card className="gap-1.5 p-4 shadow-sm">
        <div className="flex items-center gap-2 text-ink-muted">
          {sessionRole === 'owner' || sessionRole === 'staff' || sessionRole === 'admin' ? (
            <Store aria-hidden="true" className="size-4 text-ink" />
          ) : (
            <UserRound aria-hidden="true" className="size-4 text-ink" />
          )}
          <span className="font-mono text-xs font-semibold uppercase">Tipo de cuenta</span>
        </div>
        <p className="font-display text-lg font-extrabold text-ink">
          {roleInfo?.label ?? (profile.role === 'admin' ? 'Administrador' : 'Cliente')}
        </p>
        <div className="flex flex-col items-start gap-1">
          <p className="font-sans text-xs text-ink-muted">{roleDetail}</p>
          {roleInfo?.action && (
            <Link
              href={roleInfo.action.href}
              className="inline-flex min-h-11 items-center font-sans text-xs font-semibold text-blue underline underline-offset-4"
            >
              {roleInfo.action.label}
            </Link>
          )}
        </div>
      </Card>

      <Card className="gap-1.5 p-4 shadow-sm">
        <div className="flex items-center gap-2 text-ink-muted">
          <MonitorSmartphone aria-hidden="true" className="size-4 text-ink" />
          <span className="font-mono text-xs font-semibold uppercase">Seguridad</span>
        </div>
        <p className="font-display text-lg font-extrabold text-ink">Dispositivos</p>
        <div className="flex flex-col items-start gap-1">
          <p className="font-sans text-xs text-ink-muted">Revisá dónde está abierta tu cuenta.</p>
          <Link
            href={routes.sessions}
            className="inline-flex min-h-11 items-center font-sans text-xs font-semibold text-blue underline underline-offset-4"
          >
            Administrar sesiones
          </Link>
        </div>
      </Card>
    </section>
  );
}

function ProfileContent({ prepareImage }: ProfileScreenProps) {
  const user = useCurrentUser();
  const profile = user.data;
  const sessionRole = useSessionRole(profile);

  if (profile) {
    return (
      <ProfileWorkspaceShell profile={profile}>
        <div className="flex max-w-5xl flex-col gap-6">
          <PageHeader
            title="Perfil"
            description="Administrá tu identidad, tus preferencias y la seguridad de tu cuenta."
          />

          <AccountSummaryStrip profile={profile} sessionRole={sessionRole} />

          <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-2">
            <ProfilePhoto
              profile={profile}
              prepareImage={prepareImage}
              roleBadge={sessionRole && <RoleBadge role={sessionRole} />}
            />
            <ProfileNameForm profile={profile} />
          </div>

          {/* RN-43: la memoria del asistente es del cliente; el admin no usa el asistente (RN-27). */}
          {profile.role === 'customer' && <AssistantMemorySection />}
        </div>
      </ProfileWorkspaceShell>
    );
  }

  return (
    <main className="mx-auto flex flex-1 w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8 lg:py-8">
      <PageHeader title="Perfil" />
      {user.isError ? (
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
        <ProfileSkeleton />
      )}
    </main>
  );
}
