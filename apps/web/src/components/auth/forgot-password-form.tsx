'use client';

import { forgotPasswordRequestSchema } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { startTransition, useActionState, useEffect, useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/lib/api/api-error';
import { requestPasswordRecovery } from '@/lib/auth/password-actions';
import { initialForgotPasswordState } from '@/lib/auth/password-form-state';

import { FormAlert } from './form-alert';

const resolver = zodResolver(forgotPasswordRequestSchema, {
  error: () => 'Ingresá un email válido, como nombre@ejemplo.com',
});

export type ForgotPasswordFormProps = {
  /** La API aceptó el pedido. Recibe su mensaje, que es el mismo exista o no el Usuario. */
  onSent: (message: string) => void;
};

/**
 * Pide el enlace de recuperación. React Hook Form valida en el navegador y el envío es un Server
 * Action (`requestPasswordRecovery`, #310) que vuelve a validar y llama a la API desde el servidor.
 */
export function ForgotPasswordForm({ onSent }: ForgotPasswordFormProps) {
  const [state, formAction, pending] = useActionState(
    requestPasswordRecovery,
    initialForgotPasswordState,
  );
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver, defaultValues: { email: '' } });

  const onSentRef = useRef(onSent);
  useEffect(() => {
    onSentRef.current = onSent;
  });
  useEffect(() => {
    if (state.status === 'sent') onSentRef.current(state.message);
  }, [state]);

  // Cada envío fallido es un estado nuevo: el aviso vuelve a tomar el foco aunque diga lo mismo.
  const error = useMemo(
    () => (state.status === 'error' ? new ApiError(state.httpStatus, state.code) : null),
    [state],
  );

  return (
    <form
      noValidate
      aria-label="Pedir el enlace"
      onSubmit={(event) =>
        void handleSubmit(({ email }) => {
          const data = new FormData();
          data.set('email', email);
          startTransition(() => formAction(data));
        })(event)
      }
      className="flex flex-col gap-4"
    >
      <FormAlert error={error} />

      <Field error={errors.email?.message}>
        <FieldLabel>Email</FieldLabel>
        <Input
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          {...register('email')}
        />
        <FieldError />
      </Field>

      <Button type="submit" loading={pending} className="w-full">
        Mandar enlace
      </Button>
    </form>
  );
}
