'use client';

import { changePasswordRequestSchema, loginRequestSchema } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormAlert } from '@/components/auth/form-alert';
import { PasswordInput } from '@/components/auth/password-input';
import { RequireSession } from '@/components/auth/require-session';
import { ScreenHeader } from '@/components/navigation/screen-header';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useChangePassword } from '@/lib/profile/use-change-password';
import { routes } from '@/lib/routes';

import { ProfileWorkspaceShell } from './profile-workspace-shell';

// La confirmación existe solo en la web: se valida acá y no viaja a la API. Para los campos que el
// esquema compartido no define se reusa el string no vacío del login, así la web no importa `zod`.
const formSchema = changePasswordRequestSchema
  .extend({ confirmation: loginRequestSchema.shape.password })
  .refine((values) => values.newPassword === values.confirmation, {
    path: ['confirmation'],
    message: 'Las contraseñas no coinciden',
  });

// `newPassword` ya trae su mensaje del esquema compartido ("Usá al menos 10 caracteres").
const resolver = zodResolver(formSchema, {
  error: (issue) => {
    if (issue.path?.[0] === 'currentPassword') return 'Ingresá tu contraseña actual';
    if (issue.path?.[0] === 'confirmation') return 'Repetí la contraseña nueva';
    return undefined;
  },
});

const defaultValues = {
  currentPassword: '',
  newPassword: '',
  confirmation: '',
  signOutOtherSessions: true,
};

/** `/perfil/seguridad` (#435, HU-31, RN-46): cambiar la contraseña con la sesión iniciada. */
export function ChangePasswordScreen() {
  return (
    <RequireSession>
      <ChangePasswordContent />
    </RequireSession>
  );
}

function ChangePasswordContent() {
  const user = useCurrentUser();

  return (
    <ProfileWorkspaceShell>
      <div className="flex max-w-2xl flex-col gap-6">
        <ScreenHeader backHref={routes.profile} title="Contraseña" />

        {user.data ? (
          user.data.sharedAccount ? (
            // Las cuentas de demo las comparten varias personas: no tienen formulario.
            <Banner tone="neutral" announce={false}>
              Las cuentas de demo no pueden cambiar la contraseña.
            </Banner>
          ) : (
            <ChangePasswordForm />
          )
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
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}
      </div>
    </ProfileWorkspaceShell>
  );
}

function ChangePasswordForm() {
  const mutation = useChangePassword();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm({ resolver, defaultValues });
  // El error que va arriba del formulario. Se guarda acá y no en la mutación, que se reinicia al
  // fallar para no retener las contraseñas en `variables`.
  const [failure, setFailure] = useState<Error | null>(null);
  const [changed, setChanged] = useState(false);
  const successRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (changed) successRef.current?.focus();
  }, [changed]);

  function submit({ currentPassword, newPassword, signOutOtherSessions }: typeof defaultValues) {
    setFailure(null);
    setChanged(false);
    // La confirmación existe solo en la web: no viaja a la API.
    mutation.mutate(
      { currentPassword, newPassword, signOutOtherSessions },
      {
        onSuccess: () => {
          reset(defaultValues);
          setChanged(true);
        },
        onError: (error) => {
          mutation.reset();
          // Acá no hay enumeración que evitar: la persona ya está identificada.
          if (error instanceof ApiError && error.code === 'invalid_password') {
            setError('currentPassword', { message: error.message }, { shouldFocus: true });
          } else if (error instanceof ApiError && error.code === 'password_unchanged') {
            setError('newPassword', { message: error.message }, { shouldFocus: true });
          } else {
            setFailure(error);
          }
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Región viva montada desde el principio: el aviso se anuncia al aparecer. */}
      <div ref={successRef} tabIndex={-1} className="outline-none">
        {changed && (
          <Banner tone="success">Cambiaste tu contraseña. Te mandamos un aviso por mail.</Banner>
        )}
      </div>

      <form
        noValidate
        aria-label="Cambiar la contraseña"
        onSubmit={(event) => void handleSubmit(submit)(event)}
        className="flex flex-col gap-4"
      >
        <FormAlert error={failure} />

        <Field error={errors.currentPassword?.message}>
          <FieldLabel>Contraseña actual</FieldLabel>
          <PasswordInput autoComplete="current-password" {...register('currentPassword')} />
          <FieldError />
        </Field>

        <Field error={errors.newPassword?.message}>
          <FieldLabel>Contraseña nueva</FieldLabel>
          <PasswordInput autoComplete="new-password" {...register('newPassword')} />
          <FieldDescription>Al menos 10 caracteres.</FieldDescription>
          <FieldError />
        </Field>

        <Field error={errors.confirmation?.message}>
          <FieldLabel>Repetí la contraseña nueva</FieldLabel>
          <PasswordInput autoComplete="new-password" {...register('confirmation')} />
          <FieldError />
        </Field>

        <label className="flex min-h-11 items-center gap-3 font-sans text-sm text-ink">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-orange"
            {...register('signOutOtherSessions')}
          />
          <span>Cerrar sesión en los otros dispositivos</span>
        </label>

        <Button
          type="submit"
          loading={mutation.isPending}
          className="w-full sm:w-auto sm:self-start"
        >
          Guardar contraseña
        </Button>
      </form>
    </div>
  );
}
