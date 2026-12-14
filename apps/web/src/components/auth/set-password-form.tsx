'use client';

import {
  loginRequestSchema,
  resetPasswordRequestSchema,
  verifyEmailRequestSchema,
  type ResetPasswordRequest,
} from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { ApiError } from '@/lib/api/api-error';
import type { Schema } from '@/lib/api/client';
import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';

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

/** Un endpoint que recibe `{ token, newPassword }` y responde 204, o 400 con su código. */
export type SetPasswordEndpoint = {
  path: string;
  request: Schema<ResetPasswordRequest>;
  invalidLinkCode: string;
};

/** Recuperación de contraseña (RN-22): el enlace vence a la hora. */
export const passwordRecoveryEndpoint: SetPasswordEndpoint = {
  path: '/auth/reset-password',
  request: resetPasswordRequestSchema,
  invalidLinkCode: 'invalid_password_recovery',
};

/** Bienvenida del Dueño (RN-20): define la contraseña y verifica el email; vence a las 24 h. */
export const ownerWelcomeEndpoint: SetPasswordEndpoint = {
  path: '/auth/verify-email',
  request: verifyEmailRequestSchema,
  invalidLinkCode: 'invalid_email_verification',
};

/**
 * Verificación del email del Usuario (RN-22, HU-01): elige la contraseña y verifica en un paso;
 * vence a las 24 h. Hoy es igual a la bienvenida, pero con nombre propio para que puedan divergir
 * (plan #72, decisión 7).
 */
export const emailVerificationEndpoint: SetPasswordEndpoint = {
  path: '/auth/verify-email',
  request: verifyEmailRequestSchema,
  invalidLinkCode: 'invalid_email_verification',
};

export type SetPasswordFormProps = {
  token: string;
  endpoint: SetPasswordEndpoint;
  submitLabel: string;
  /** La API guardó la contraseña y cerró todas las sesiones; la local ya se limpió. */
  onSuccess: () => void;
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
}: SetPasswordFormProps) {
  const client = useSessionApiClient();
  const { clearLocalSession } = useSession();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver, defaultValues: { newPassword: '', confirmation: '' } });
  const mutation = useMutation({
    mutationFn: ({ newPassword }: { newPassword: string }) =>
      client.post(endpoint.path, { request: endpoint.request, body: { token, newPassword } }),
    onSuccess: () => {
      // RN-20, RN-22: la API ya cerró todas las sesiones; no hay login automático (decisión 5).
      clearLocalSession();
      onSuccess();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === endpoint.invalidLinkCode) onInvalidLink();
    },
  });

  return (
    <form
      noValidate
      aria-label="Definir contraseña"
      onSubmit={(event) => void handleSubmit((values) => mutation.mutate(values))(event)}
      className="flex flex-col gap-4"
    >
      <FormAlert error={mutation.error} />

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

      <p className="rounded-md bg-sunken p-3 font-sans text-sm text-ink">
        Al guardarla se cierran todas tus sesiones abiertas, en todos los dispositivos.
      </p>

      <Button type="submit" loading={mutation.isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
