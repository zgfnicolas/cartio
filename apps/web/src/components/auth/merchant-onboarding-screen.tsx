'use client';

import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';

import {
  emptyOnboardingValues,
  initialOnboardingState,
  type OnboardingAction,
} from '@/lib/onboarding/onboarding-state';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  useFieldControl,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { MERCHANT_TYPES, MERCHANT_TYPE_LABELS } from '@/lib/merchant-labels';
import { onboardingFields } from '@/lib/onboarding/field-messages';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { AuthCard } from './auth-layout';
import { FormAlert } from './form-alert';
import { ScreenHeading } from './screen-heading';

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

/**
 * Pantalla pública `/sumar-comercio` (#291, #302): recibe los datos del dueño y los envía al equipo
 * administrador para coordinar el alta manual desde `/admin/comercios/nuevo` (HU-20). El envío es un
 * Server Action (`action`, por prop para poder probar la pantalla con una acción falsa) que valida
 * y llama a la API desde el servidor; sin JavaScript el formulario se envía igual.
 */
export function MerchantOnboardingScreen({ action }: { action: OnboardingAction }) {
  // Cada envío nuevo remonta el formulario: `useActionState` no se puede reiniciar.
  const [generation, setGeneration] = useState(0);
  return (
    <OnboardingForm
      key={generation}
      action={action}
      onSendAnother={() => setGeneration((value) => value + 1)}
    />
  );
}

function OnboardingForm({
  action,
  onSendAnother,
}: {
  action: OnboardingAction;
  onSendAnother: () => void;
}) {
  const profile = useCurrentUser();
  const [state, formAction, pending] = useActionState(action, initialOnboardingState);
  const formRef = useRef<HTMLFormElement>(null);
  // Campos que la persona tocó: el prellenado con la sesión no los pisa.
  const edited = useRef(new Set<string>());

  const prefillUser = profile.data && profile.data.role !== 'admin' ? profile.data : null;

  useEffect(() => {
    // RN-27: un administrador no puede quedar como dueño de un comercio.
    const form = formRef.current;
    if (!form || !prefillUser) return;
    const prefill = { ownerName: prefillUser.name, ownerEmail: prefillUser.email };
    for (const [name, value] of Object.entries(prefill)) {
      const input = form.elements.namedItem(name);
      if (input instanceof HTMLInputElement && !edited.current.has(name) && input.value === '') {
        input.value = value;
      }
    }
  }, [prefillUser]);

  const values = state.status === 'error' ? state.values : emptyOnboardingValues;
  const fieldErrors = state.status === 'error' ? state.fieldErrors : {};
  const formError = useMemo(
    () => (state.status === 'error' && state.message ? new Error(state.message) : null),
    [state],
  );

  useEffect(() => {
    if (state.status !== 'error' || state.message) return;
    // Sin error general, el foco va al primer campo con error (en el orden del formulario).
    const first = onboardingFields.find((field) => state.fieldErrors[field]);
    const input = first ? formRef.current?.elements.namedItem(first) : null;
    if (input instanceof HTMLElement) input.focus();
  }, [state]);

  if (state.status === 'sent') {
    return (
      <section key="sent" className="flex flex-col items-start gap-4">
        <div
          aria-hidden="true"
          className="flex size-16 items-center justify-center rounded-full border-2 border-ink bg-blue-soft"
        >
          <CheckCircle2 className="size-8 text-ink" />
        </div>
        <ScreenHeading focusOnMount>Recibimos tu solicitud</ScreenHeading>
        <p className="text-ink">{state.message}</p>
        <p className="text-sm text-ink-muted">
          El equipo administrador revisa los datos y carga tu comercio manualmente en Cartio antes
          de enviarte el enlace para definir tu contraseña.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href={routes.home}>Volver al inicio</Link>
          </Button>
          <Button type="button" variant="secondary" onClick={onSendAnother}>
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
          ref={formRef}
          action={formAction}
          aria-label="Solicitar alta de comercio"
          onInput={(event) => {
            const target = event.target;
            if ('name' in target && typeof target.name === 'string' && target.name) {
              edited.current.add(target.name);
            }
          }}
          className="flex flex-col gap-4"
        >
          <FormAlert error={formError} />

          <Field error={fieldErrors.merchantName}>
            <FieldLabel>Nombre del comercio</FieldLabel>
            <Input
              name="merchantName"
              autoComplete="organization"
              defaultValue={values.merchantName}
            />
            <FieldError />
          </Field>

          <Field error={fieldErrors.typeSlug}>
            <FieldLabel>Tipo de comercio</FieldLabel>
            <OnboardingSelect name="typeSlug" defaultValue={values.typeSlug}>
              {MERCHANT_TYPES.map((typeSlug) => (
                <option key={typeSlug} value={typeSlug}>
                  {MERCHANT_TYPE_LABELS[typeSlug]}
                </option>
              ))}
            </OnboardingSelect>
            <FieldError />
          </Field>

          <Field error={fieldErrors.address}>
            <FieldLabel>Dirección</FieldLabel>
            <Input name="address" autoComplete="street-address" defaultValue={values.address} />
            <FieldDescription>Calle, altura y barrio o ciudad.</FieldDescription>
            <FieldError />
          </Field>

          <Field error={fieldErrors.ownerName}>
            <FieldLabel>Tu nombre</FieldLabel>
            <Input name="ownerName" autoComplete="name" defaultValue={values.ownerName} />
            <FieldError />
          </Field>

          <Field error={fieldErrors.ownerEmail}>
            <FieldLabel>Email de contacto</FieldLabel>
            <Input
              name="ownerEmail"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              defaultValue={values.ownerEmail}
            />
            <FieldError />
          </Field>

          <Field error={fieldErrors.phone}>
            <FieldLabel>Teléfono o WhatsApp (opcional)</FieldLabel>
            <Input name="phone" type="tel" autoComplete="tel" defaultValue={values.phone} />
            <FieldError />
          </Field>

          <Field error={fieldErrors.notes}>
            <FieldLabel>Comentarios (opcional)</FieldLabel>
            <OnboardingTextarea name="notes" rows={3} defaultValue={values.notes} />
            <FieldDescription>Horarios aproximados o cualquier detalle útil.</FieldDescription>
            <FieldError />
          </Field>

          <Button type="submit" loading={pending} className="w-full">
            Enviar solicitud
          </Button>
        </form>
      </AuthCard>
    </div>
  );
}
