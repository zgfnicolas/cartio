'use client';

import { loginRequestSchema } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useSession } from '@/lib/auth/session-provider';
import { routes, safeNextPath } from '@/lib/routes';

import { FormAlert } from './form-alert';
import { PasswordInput } from './password-input';

// El esquema compartido no trae mensajes en español: se los pone el formulario al validar.
const fieldMessages: Record<string, string> = {
  email: 'Ingresá un email válido, como nombre@ejemplo.com',
  password: 'Ingresá tu contraseña',
};

const resolver = zodResolver(loginRequestSchema, {
  error: (issue) => fieldMessages[String(issue.path?.[0])],
});

/**
 * Formulario de `/ingresar` (plan #73, decisiones 9, 12 y 13). Con sesión, ya sea porque acaba de
 * ingresar o porque llegó con una abierta, vuelve a `next` si es una ruta de este sitio.
 */
export function LoginForm() {
  const { status, login } = useSession();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver, defaultValues: { email: '', password: '' } });
  const mutation = useMutation({ mutationFn: login });

  useEffect(() => {
    if (status === 'authenticated') router.replace(safeNextPath(next));
  }, [status, next, router]);

  return (
    <form
      noValidate
      aria-label="Ingresar"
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

      <Field error={errors.password?.message}>
        <FieldLabel>Contraseña</FieldLabel>
        <PasswordInput autoComplete="current-password" {...register('password')} />
        <FieldError />
      </Field>

      <Button type="submit" loading={mutation.isPending} className="w-full">
        Ingresar
      </Button>

      <Link
        href={routes.resetPassword}
        className="self-start font-sans text-sm font-semibold text-blue underline underline-offset-4"
      >
        ¿Olvidaste tu contraseña?
      </Link>

      {/* Plan #72, decisión 10. */}
      <p className="font-sans text-sm">
        ¿No tenés usuario?{' '}
        <Link
          href={routes.register}
          className="font-semibold text-blue underline underline-offset-4"
        >
          Registrate
        </Link>
      </p>
    </form>
  );
}
