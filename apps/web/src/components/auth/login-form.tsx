'use client';

import { loginRequestSchema } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useSession } from '@/lib/auth/session-provider';
import { isDemoModeEnabled } from '@/lib/demo-mode';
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

      <Link
        href={routes.resetPassword}
        className="-mt-2 inline-flex min-h-11 items-center self-start font-sans text-sm font-semibold text-blue underline underline-offset-4"
      >
        Me olvidé la contraseña
      </Link>

      <Button type="submit" loading={mutation.isPending} className="w-full">
        Iniciar sesión
      </Button>

      {isDemoModeEnabled() && (
        <div className="border-t border-line-muted pt-4">
          <Button asChild variant="secondary" className="w-full">
            <Link href={routes.demo}>
              <Play aria-hidden="true" />
              <span>Probar demo</span>
            </Link>
          </Button>
        </div>
      )}
    </form>
  );
}
