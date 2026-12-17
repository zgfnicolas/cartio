'use client';

import {
  merchantOnboardingRequestSchema,
  merchantOnboardingResponseSchema,
  type MerchantOnboardingRequest,
} from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ComponentProps } from 'react';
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
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { MERCHANT_TYPES, MERCHANT_TYPE_LABELS } from '@/lib/merchant-labels';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { AuthCard } from './auth-layout';
import { FormAlert } from './form-alert';
import { ScreenHeading } from './screen-heading';

const fieldMessages: Record<string, string> = {
  merchantName: 'Escribí el nombre del comercio (al menos 2 caracteres)',
  typeSlug: 'Elegí un tipo de comercio válido',
  address: 'Escribí la dirección del comercio',
  ownerName: 'Escribí tu nombre',
  ownerEmail: 'Ingresá un email válido, como nombre@ejemplo.com',
  phone: 'Ingresá un teléfono válido (entre 6 y 40 caracteres)',
  notes: 'Escribí hasta 500 caracteres en comentarios',
};

const resolver = zodResolver(merchantOnboardingRequestSchema, {
  error: (issue) => fieldMessages[String(issue.path?.[0])],
});

const controlClass = cn(
  'min-h-11 w-full rounded-sm border-2 border-ink bg-paper p-3 font-sans text-base text-ink',
  'placeholder:text-ink-muted focus-visible:shadow-sm',
  'aria-invalid:border-error',
  'disabled:bg-sunken disabled:text-ink-muted',
);

function OnboardingSelect({ className, ...props }: ComponentProps<'select'>) {
  const field = useFieldControl({
    'aria-describedby': props['aria-describedby'],
    'aria-invalid': props['aria-invalid'],
  });
  return (
    <select data-slot="select" className={cn(controlClass, className)} {...props} {...field} />
  );
}

function OnboardingTextarea({ className, ...props }: ComponentProps<'textarea'>) {
  const field = useFieldControl({
    'aria-describedby': props['aria-describedby'],
    'aria-invalid': props['aria-invalid'],
  });
  return (
    <textarea data-slot="textarea" className={cn(controlClass, className)} {...props} {...field} />
  );
}

const defaultValues = {
  merchantName: '',
  typeSlug: 'restaurant' as const,
  address: '',
  ownerName: '',
  ownerEmail: '',
  phone: '',
  notes: '',
};

/**
 * Pantalla pública `/sumar-comercio` (#291): recibe los datos del dueño y los envía al equipo
 * administrador para coordinar el alta manual desde `/admin/comercios/nuevo` (HU-20).
 */
export function MerchantOnboardingScreen() {
  const client = useSessionApiClient();
  const profile = useCurrentUser();
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    getFieldState,
    setValue,
    reset,
    formState: { errors },
  } = useForm({ resolver, defaultValues });

  useEffect(() => {
    // RN-27: un administrador no puede quedar como dueño de un comercio.
    if (!profile.data || profile.data.role === 'admin') return;
    if (!getFieldState('ownerName').isDirty) {
      setValue('ownerName', profile.data.name, { shouldDirty: false });
    }
    if (!getFieldState('ownerEmail').isDirty) {
      setValue('ownerEmail', profile.data.email, { shouldDirty: false });
    }
  }, [profile.data, getFieldState, setValue]);

  const mutation = useMutation({
    mutationFn: (body: MerchantOnboardingRequest) =>
      client.post('/merchants/onboarding-requests', {
        request: merchantOnboardingRequestSchema,
        body,
        response: merchantOnboardingResponseSchema,
      }),
    onSuccess: (response) => {
      setSubmittedMessage(response.message);
    },
  });

  if (submittedMessage !== null) {
    const prefillUser = profile.data && profile.data.role !== 'admin' ? profile.data : null;
    return (
      <section key="sent" className="flex flex-col items-start gap-4">
        <div
          aria-hidden="true"
          className="flex size-16 items-center justify-center rounded-full border-2 border-ink bg-blue-soft"
        >
          <CheckCircle2 className="size-8 text-ink" />
        </div>
        <ScreenHeading focusOnMount>Recibimos tu solicitud</ScreenHeading>
        <p className="text-ink">{submittedMessage}</p>
        <p className="text-sm text-ink-muted">
          El equipo administrador revisa los datos y carga tu comercio manualmente en Cartio antes
          de enviarte el enlace para definir tu contraseña.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href={routes.home}>Volver al inicio</Link>
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              reset(
                prefillUser
                  ? {
                      ...defaultValues,
                      ownerName: prefillUser.name,
                      ownerEmail: prefillUser.email,
                    }
                  : defaultValues,
              );
              mutation.reset();
              setSubmittedMessage(null);
            }}
          >
            Enviar otra solicitud
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-h1 font-extrabold tracking-tight text-balance">
          Sumá tu comercio a Cartio
        </h1>
        <p className="text-ink-muted">
          Dejanos los datos básicos de tu comercio gastronómico y coordinamos el alta con el equipo
          de Cartio por email.
        </p>
      </div>

      <AuthCard>
        <form
          noValidate
          aria-label="Solicitar alta de comercio"
          onSubmit={(event) => void handleSubmit((values) => mutation.mutate(values))(event)}
          className="flex flex-col gap-4"
        >
          <FormAlert error={mutation.error} />

          <Field error={errors.merchantName?.message}>
            <FieldLabel>Nombre del comercio</FieldLabel>
            <Input autoComplete="organization" {...register('merchantName')} />
            <FieldError />
          </Field>

          <Field error={errors.typeSlug?.message}>
            <FieldLabel>Tipo de comercio</FieldLabel>
            <OnboardingSelect {...register('typeSlug')}>
              {MERCHANT_TYPES.map((typeSlug) => (
                <option key={typeSlug} value={typeSlug}>
                  {MERCHANT_TYPE_LABELS[typeSlug]}
                </option>
              ))}
            </OnboardingSelect>
            <FieldError />
          </Field>

          <Field error={errors.address?.message}>
            <FieldLabel>Dirección</FieldLabel>
            <Input autoComplete="street-address" {...register('address')} />
            <FieldDescription>Calle, altura y barrio o ciudad.</FieldDescription>
            <FieldError />
          </Field>

          <Field error={errors.ownerName?.message}>
            <FieldLabel>Tu nombre</FieldLabel>
            <Input autoComplete="name" {...register('ownerName')} />
            <FieldError />
          </Field>

          <Field error={errors.ownerEmail?.message}>
            <FieldLabel>Email de contacto</FieldLabel>
            <Input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              {...register('ownerEmail')}
            />
            <FieldError />
          </Field>

          <Field error={errors.phone?.message}>
            <FieldLabel>Teléfono o WhatsApp (opcional)</FieldLabel>
            <Input type="tel" autoComplete="tel" {...register('phone')} />
            <FieldError />
          </Field>

          <Field error={errors.notes?.message}>
            <FieldLabel>Comentarios (opcional)</FieldLabel>
            <OnboardingTextarea rows={3} {...register('notes')} />
            <FieldDescription>Horarios aproximados o cualquier detalle útil.</FieldDescription>
            <FieldError />
          </Field>

          <Button type="submit" loading={mutation.isPending} className="w-full">
            Enviar solicitud
          </Button>
        </form>
      </AuthCard>
    </div>
  );
}
