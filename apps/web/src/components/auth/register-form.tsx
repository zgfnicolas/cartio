'use client';

import {
  registerRequestSchema,
  registerResponseSchema,
  type RegisterRequest,
} from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  useFieldControl,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { routes } from '@/lib/routes';

import { FormAlert } from './form-alert';
import { PasswordInput } from './password-input';

// El esquema compartido no trae todos los mensajes en español: los que faltan los pone el
// formulario al validar (plan #72, decisión 2). Los que sí trae ("Usá al menos 10 caracteres",
// "Usá 80 caracteres como máximo") tienen prioridad sobre estos.
const fieldMessages: Record<string, string> = {
  name: 'Escribí tu nombre',
  email: 'Ingresá un email válido, como nombre@ejemplo.com',
  password: 'Usá al menos 10 caracteres',
  termsAccepted: 'Tenés que aceptar los términos para registrarte',
};

const resolver = zodResolver(registerRequestSchema, {
  error: (issue) => fieldMessages[String(issue.path?.[0])],
});

const linkClass = 'font-sans text-sm font-semibold text-blue underline underline-offset-4';

/**
 * Casilla nativa de los términos (decisión 3): toma del `Field` el id, `aria-describedby` con el
 * error y `aria-invalid`, como un `Input`. El `<label>` que la envuelve llega a 44 px de alto.
 */
function TermsCheckbox(props: Omit<ComponentProps<'input'>, 'type'>) {
  const field = useFieldControl({
    'aria-describedby': props['aria-describedby'],
    'aria-invalid': props['aria-invalid'],
  });

  return (
    <label className="flex min-h-11 items-center gap-3 font-sans text-sm text-ink">
      <input type="checkbox" className="size-5 shrink-0 accent-orange" {...props} {...field} />
      <span>
        Acepto los {/* Decisión 4: en otra pestaña, para no perder lo escrito. */}
        <Link href={routes.terms} target="_blank" rel="noopener" className={linkClass}>
          términos y la política de privacidad{' '}
          <span className="sr-only">(se abre en otra pestaña)</span>
        </Link>
      </span>
    </label>
  );
}

export type RegisterFormProps = {
  /**
   * La API aceptó el registro. Recibe el email normalizado; la respuesta es la misma esté o no
   * registrado (HU-01), así que la pantalla tampoco los distingue.
   */
  onRegistered: (email: string) => void;
};

/** Formulario de `/registrarse` (`POST /auth/register`). No inicia sesión. */
export function RegisterForm({ onRegistered }: RegisterFormProps) {
  const client = useSessionApiClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver, defaultValues: { name: '', email: '', password: '' } });
  const mutation = useMutation({
    mutationFn: (body: RegisterRequest) =>
      client.post('/auth/register', {
        request: registerRequestSchema,
        body,
        response: registerResponseSchema,
      }),
    onSuccess: (_, body) => onRegistered(body.email),
  });

  return (
    <form
      noValidate
      aria-label="Registrarse"
      onSubmit={(event) => void handleSubmit((values) => mutation.mutate(values))(event)}
      className="flex flex-col gap-4"
    >
      <FormAlert error={mutation.error} />

      <Field error={errors.name?.message}>
        <FieldLabel>Nombre</FieldLabel>
        <Input autoComplete="name" {...register('name')} />
        <FieldError />
      </Field>

      <Field error={errors.email?.message}>
        <FieldLabel>Email</FieldLabel>
        <Input
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          {...register('email')}
        />
        <FieldError />
      </Field>

      <Field error={errors.password?.message}>
        <FieldLabel>Contraseña</FieldLabel>
        <PasswordInput autoComplete="new-password" {...register('password')} />
        <FieldDescription>Al menos 10 caracteres.</FieldDescription>
        <FieldError />
      </Field>

      <Field error={errors.termsAccepted?.message}>
        <TermsCheckbox {...register('termsAccepted')} />
        <FieldError />
      </Field>

      <Button type="submit" loading={mutation.isPending} className="w-full">
        Crear cuenta
      </Button>
    </form>
  );
}
