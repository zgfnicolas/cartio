'use client';

import type { UserSession, UserSessionListResponse } from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import { RequireSession } from '@/components/auth/require-session';
import { ScreenHeader } from '@/components/navigation/screen-header';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { formatSessionDate, sessionDeviceName } from '@/lib/auth/format-session';
import { useSession } from '@/lib/auth/session-provider';
import { useAccountSessions, useRevokeSessions } from '@/lib/auth/use-account-sessions';
import { routes } from '@/lib/routes';

import { ProfileWorkspaceShell } from './profile-workspace-shell';

/** `/perfil/sesiones` (#382, HU-30): dónde está abierta la cuenta, para cerrar lo que no sea propio. */
export function SessionsScreen() {
  return (
    <RequireSession>
      <SessionsContent />
    </RequireSession>
  );
}

function SessionsContent() {
  const sessions = useAccountSessions();

  return (
    <ProfileWorkspaceShell>
      <div className="flex max-w-2xl flex-col gap-6">
        <ScreenHeader backHref={routes.profile} title="Sesiones" />

        {sessions.data ? (
          <SessionList data={sessions.data} />
        ) : sessions.isError ? (
          <div className="flex flex-col gap-3">
            <FormAlert error={sessions.error} />
            <Button
              variant="secondary"
              loading={sessions.isFetching}
              onClick={() => void sessions.refetch()}
              className="self-start"
            >
              Reintentar
            </Button>
          </div>
        ) : (
          <div aria-busy="true" className="flex flex-col gap-4">
            <span className="sr-only">Cargando tus sesiones…</span>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        )}
      </div>
    </ProfileWorkspaceShell>
  );
}

/** Qué se está por cerrar: una sesión, o todas menos la actual. */
type Confirmation = UserSession | 'others';

function SessionList({ data: { items, sharedAccount } }: { data: UserSessionListResponse }) {
  const { logout } = useSession();
  const revoke = useRevokeSessions();
  const closeCurrent = useMutation({ mutationFn: logout });
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const activeHeadingRef = useRef<HTMLHeadingElement>(null);
  const activeHeadingId = useId();
  const pastHeadingId = useId();

  const active = items.filter(({ status }) => status === 'active');
  const past = items.filter(({ status }) => status !== 'active');
  const hasOthers = active.some(({ current }) => !current);
  const busy = revoke.isPending || closeCurrent.isPending;
  const closingCurrent = confirmation !== null && confirmation !== 'others' && confirmation.current;

  function ask(target: Confirmation, trigger: HTMLButtonElement) {
    revoke.reset();
    closeCurrent.reset();
    triggerRef.current = trigger;
    setConfirmation(target);
  }

  function confirm() {
    if (confirmation === null) return;
    if (closingCurrent) {
      closeCurrent.mutate();
      return;
    }
    const target = confirmation === 'others' ? confirmation : { sessionId: confirmation.id };
    revoke.mutate(target, {
      onSuccess: closeAfterRevoking,
      // 404: ya estaba cerrada. La lista se vuelve a pedir y lo muestra.
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'not_found') closeAfterRevoking();
      },
    });
  }

  function closeAfterRevoking() {
    // El botón que abrió el diálogo puede no existir más: el foco va al título de la lista.
    triggerRef.current = null;
    setConfirmation(null);
  }

  return (
    <>
      {sharedAccount && (
        <Banner tone="info" title="Esta cuenta de demo la comparten varias personas">
          Por eso acá solo ves tu sesión.
        </Banner>
      )}

      <section aria-labelledby={activeHeadingId} className="flex flex-col gap-3">
        <h2
          ref={activeHeadingRef}
          id={activeHeadingId}
          tabIndex={-1}
          className="font-display text-xl font-bold"
        >
          Activas
        </h2>
        <ul className="flex flex-col gap-3">
          {active.map((session) => (
            <SessionItem key={session.id} session={session} onClose={ask} />
          ))}
        </ul>
        {hasOthers && (
          <Button
            variant="secondary"
            onClick={(event) => ask('others', event.currentTarget)}
            className="w-full"
          >
            Cerrar las demás
          </Button>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby={pastHeadingId} className="flex flex-col gap-3">
          <h2 id={pastHeadingId} className="font-display text-xl font-bold">
            Cerradas y vencidas
          </h2>
          <ul className="flex flex-col gap-3">
            {past.map((session) => (
              <SessionItem key={session.id} session={session} />
            ))}
          </ul>
        </section>
      )}

      <Dialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmation(null);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (triggerRef.current ?? activeHeadingRef.current)?.focus();
          }}
        >
          <DialogTitle className="pr-9">
            {confirmation === 'others' ? '¿Cerrar las demás sesiones?' : '¿Cerrar esta sesión?'}
          </DialogTitle>
          <DialogDescription>
            {confirmation === 'others'
              ? 'Los otros dispositivos van a tener que volver a ingresar.'
              : closingCurrent
                ? 'Es la de este dispositivo: vas a tener que volver a ingresar.'
                : 'Ese dispositivo va a tener que volver a ingresar.'}
          </DialogDescription>
          <FormAlert error={revoke.error ?? closeCurrent.error} />
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" loading={busy} onClick={confirm}>
              {confirmation === 'others' ? 'Cerrar las demás' : 'Cerrar sesión'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmation(null)}>
              Cancelar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SessionItem({
  session,
  onClose,
}: {
  session: UserSession;
  /** Sin él, la sesión ya no se puede cerrar. */
  onClose?: (session: UserSession, trigger: HTMLButtonElement) => void;
}) {
  const detailsId = useId();
  const name = sessionDeviceName(session);

  return (
    <li>
      <Card className="gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-sans text-base font-bold text-ink">{name}</h3>
          {session.current && <Badge variant="tag">Este dispositivo</Badge>}
          {session.status !== 'active' && (
            <Badge variant="tag">{session.status === 'closed' ? 'Cerrada' : 'Vencida'}</Badge>
          )}
        </div>
        <dl id={detailsId} className="flex flex-col gap-1 text-sm text-ink-muted">
          <SessionDetail label="Abierta el" iso={session.startedAt} />
          <SessionDetail label="Última actividad" iso={session.lastActiveAt} />
          {session.status === 'active' && (
            <SessionDetail label="Vence el" iso={session.expiresAt} />
          )}
        </dl>
        {onClose && (
          <Button
            variant="secondary"
            aria-label={`Cerrar la sesión de ${name}`}
            aria-describedby={detailsId}
            onClick={(event) => onClose(session, event.currentTarget)}
            className="self-start"
          >
            Cerrar
          </Button>
        )}
      </Card>
    </li>
  );
}

function SessionDetail({ label, iso }: { label: string; iso: string }) {
  return (
    <div className="flex flex-wrap gap-x-1.5">
      <dt>{label}:</dt>
      <dd>
        <time dateTime={iso} className="font-mono tabular-nums">
          {formatSessionDate(iso)}
        </time>
      </dd>
    </div>
  );
}
