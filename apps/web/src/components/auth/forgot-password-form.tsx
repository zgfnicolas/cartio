'use client';

import { forgotPasswordRequestSchema, forgotPasswordResponseSchema } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useSessionApiClient } from '@/lib/auth/session-provider';

import { FormAlert } from './form-alert';

const resolver = zodResolver(forgotPasswordRequestSchema, {
  error: () => 'Ingresá un email válido, como nombre@ejemplo.com',
});

export type ForgotPasswordFormProps = {
  /** La API aceptó el pedido. Recibe su mensaje, que es el mismo exista o no el Usuario. */
  onSent: (message: string) => void;
};

/** Pide el enlace de recuperación (`POST /auth/forgot-password`). */
export function ForgotPasswordForm({ onSent }: ForgotPasswordFormProps) {
  const client = useSessionApiClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver, defaultValues: { email: '' } });
  const mutation = useMutation({
    mutationFn: (body: { email: string }) =>
      client.post('/auth/forgot-password', {
        request: forgotPasswordRequestSchema,
        body,
        response: forgotPasswordResponseSchema,
      }),
    onSuccess: ({ message }) => onSent(message),
  });

  return (
    <form
      noValidate
      aria-label="Pedir el enlace"
      onSubmit={(event) => void handleSubmit((values) => mutation.mutate(values))(event)}
      className="flex flex-col gap-4"
    >
      <FormAlert error={mutation.error} />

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

      <Button type="submit" loading={mutation.isPending} className="w-full">
        Mandame el enlace
      </Button>
    </form>
  );
}
