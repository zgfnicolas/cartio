'use client';

import { loginRequestSchema, resetPasswordRequestSchema } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { startTransition, useActionState, useEffect, useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { ApiError } from '@/lib/api/api-error';
import { setPassword } from '@/lib/auth/password-actions';
import { initialSetPasswordState, type SetPasswordKind } from '@/lib/auth/password-form-state';
import { useSession } from '@/lib/auth/session-provider';

import { FormAlert } from './form-alert';
import { PasswordInput } from './password-input';

// La confirmación existe solo en la web (plan #73, decisión 4): se valida acá y no viaja a la API.
// Para el campo se reusa el string no vacío del login, así la web no importa `zod` por su cuenta.
const setPasswordFormSchema = resetPasswordRequestSchema
  .pick({ newPassword: true })
  .extend({ confirmation: loginRequestSchema.shape.password })
  .refine((values) => values.newPassword === values.confirmation, {
    path: ['confirmation'],
    message: 'Las contraseñas no coinciden',
  });

// `newPassword` ya trae su mensaje del esquema compartido ("Usá al menos 10 caracteres").
const resolver = zodResolver(setPasswordFormSchema, {
  error: (issue) => (issue.path?.[0] === 'confirmation' ? 'Repetí la contraseña' : undefined),
});

/**
 * Qué enlace del mail se usa. El Server Action elige la ruta de la API a partir de `kind` (#310):
 * la API recibe `{ token, newPassword }` y responde 204, o 400 con `invalidLinkCode`.
 */
export type SetPasswordEndpoint = {
  kind: SetPasswordKind;
  invalidLinkCode: string;
};

/** Recuperación de contraseña (RN-22): el enlace vence a la hora. */
export const passwordRecoveryEndpoint: SetPasswordEndpoint = {
  kind: 'password_recovery',
  invalidLinkCode: 'invalid_password_recovery',
};

/** Bienvenida del Dueño (RN-20): define la contraseña y verifica el email; vence a las 24 h. */
export const ownerWelcomeEndpoint: SetPasswordEndpoint = {
  kind: 'email_verification',
  invalidLinkCode: 'invalid_email_verification',
};

/**
 * Verificación del email del Usuario (RN-22, HU-01): elige la contraseña y verifica en un paso;
 * vence a las 24 h. Hoy es igual a la bienvenida, pero con nombre propio para que puedan divergir
 * (plan #72, decisión 7).
 */
export const emailVerificationEndpoint: SetPasswordEndpoint = {
  kind: 'email_verification',
  invalidLinkCode: 'invalid_email_verification',
};

export type SetPasswordFormProps = {
  token: string;
  endpoint: SetPasswordEndpoint;
  submitLabel: string;
  /**
   * La API guardó la contraseña y cerró todas las sesiones; la local ya se limpió. `email` viene
   * al verificar una cuenta nueva (RN-22, #434) y `password` es la que se acaba de elegir: con las
   * dos la pantalla inicia sesión.
   */
  onSuccess: (result: { email?: string; password: string }) => void;
  /** Muestra el aviso de que se cierran las sesiones. Una cuenta nueva no tiene ninguna (#434). */
  sessionNotice?: boolean;
  /** El enlace venció o ya se usó: la pantalla explica qué hacer. */
  onInvalidLink: () => void;
};

/**
 * Contraseña nueva con su confirmación, para la recuperación, la bienvenida del dueño y la
 * verificación del email. Después de guardarla no hay sesión: no se ingresa solo (decisión 5).
 */
export function SetPasswordForm({
  token,
  endpoint,
  submitLabel,
  onSuccess,
  onInvalidLink,
  sessionNotice = true,
}: SetPasswordFormProps) {
  const { clearLocalSession } = useSession();
  const [state, formAction, pending] = useActionState(setPassword, initialSetPasswordState);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm({ resolver, defaultValues: { newPassword: '', confirmation: '' } });

  // Los callbacks del padre cambian en cada render: el efecto solo reacciona a un estado nuevo.
  const password = () => getValues('newPassword');
  const latest = useRef({ clearLocalSession, onSuccess, onInvalidLink, endpoint, password });
  useEffect(() => {
    latest.current = { clearLocalSession, onSuccess, onInvalidLink, endpoint, password };
  });
  useEffect(() => {
    const current = latest.current;
    if (state.status === 'done') {
      // RN-20, RN-22: la API cerró todas las sesiones y el Server Action borró las cookies; falta
      // la de esta pestaña. No hay login automático (decisión 5).
      current.clearLocalSession();
      current.onSuccess({
        ...(state.email !== undefined && { email: state.email }),
        password: current.password(),
      });
    } else if (state.status === 'error' && state.code === current.endpoint.invalidLinkCode) {
      current.onInvalidLink();
    }
  }, [state]);

  // Cada envío fallido es un estado nuevo: el aviso vuelve a tomar el foco aunque diga lo mismo.
  const error = useMemo(
    () => (state.status === 'error' ? new ApiError(state.httpStatus, state.code) : null),
    [state],
  );

  return (
    <form
      noValidate
      aria-label="Definir contraseña"
      onSubmit={(event) =>
        void handleSubmit(({ newPassword, confirmation }) => {
          const data = new FormData();
          data.set('kind', endpoint.kind);
          data.set('token', token);
          data.set('newPassword', newPassword);
          data.set('confirmation', confirmation);
          startTransition(() => formAction(data));
        })(event)
      }
      className="flex flex-col gap-4"
    >
      <FormAlert error={error} />

      <Field error={errors.newPassword?.message}>
        <FieldLabel>Contraseña nueva</FieldLabel>
        <PasswordInput autoComplete="new-password" {...register('newPassword')} />
        <FieldDescription>Al menos 10 caracteres.</FieldDescription>
        <FieldError />
      </Field>

      <Field error={errors.confirmation?.message}>
        <FieldLabel>Repetí la contraseña</FieldLabel>
        <PasswordInput autoComplete="new-password" {...register('confirmation')} />
        <FieldError />
      </Field>

      {sessionNotice && (
        <p className="rounded-md bg-sunken p-3 font-sans text-sm text-ink">
          Al guardarla se cierran todas tus sesiones abiertas, en todos los dispositivos.
        </p>
      )}

      <Button type="submit" loading={pending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
