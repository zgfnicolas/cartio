'use client';

import {
  deactivateAccountRequestSchema,
  type DeactivateAccountRequest,
  type ProfileResponse,
} from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormAlert } from '@/components/auth/form-alert';
import { PasswordInput } from '@/components/auth/password-input';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { ApiError } from '@/lib/api/api-error';
import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';
import { useDeactivation } from '@/lib/profile/use-deactivation';

// Los mensajes de la validación local (el esquema compartido no trae ninguno en español).
const resolver = zodResolver(deactivateAccountRequestSchema, {
  error: (issue) => {
    if (issue.path?.[0] === 'currentPassword') return 'Ingresá tu contraseña';
    if (issue.path?.[0] === 'reviews') return 'Elegí qué hacemos con tus reseñas';
    return undefined;
  },
});

const linkClass = 'font-sans text-sm font-semibold text-blue underline underline-offset-4';

/** Lo que pasa con las reseñas según la elección (RN-23), para el diálogo de confirmación. */
const reviewsSummary = {
  keep: 'Tus reseñas quedan publicadas, firmadas como «Usuario dado de baja».',
  delete: 'Tus reseñas se borran, con sus fotos.',
} as const;

export type DeactivationFormProps = {
  profile: ProfileResponse;
  /** La API confirmó la baja: la pantalla pasa al estado final antes de cerrar la sesión local. */
  onDeactivated: () => void;
};

/**
 * Baja del Usuario (plan #74, decisiones 8 a 10; RN-23). El administrador no se da de baja desde la
 * web: en su lugar, un texto que lo explica.
 */
export function DeactivationForm({ profile, onDeactivated }: DeactivationFormProps) {
  if (profile.role === 'admin') {
    return (
      <p className="font-sans text-sm text-ink-muted">
        Como administrador, no podés darte de baja desde la web.
      </p>
    );
  }
  return <CustomerDeactivationForm onDeactivated={onDeactivated} />;
}

function CustomerDeactivationForm({ onDeactivated }: Pick<DeactivationFormProps, 'onDeactivated'>) {
  const mutation = useDeactivation({ onDeactivated });
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors },
  } = useForm({ resolver, defaultValues: { currentPassword: '' } });
  // Lo que se va a mandar: con valores, el diálogo de confirmación está abierto.
  const [pending, setPending] = useState<DeactivateAccountRequest | null>(null);
  // Adónde va el foco al cerrarse el diálogo: al botón, al campo de la contraseña o al aviso.
  const closeFocus = useRef<'trigger' | 'password' | 'alert'>('trigger');
  const alertRegion = useRef<HTMLDivElement>(null);
  // El error que va arriba del formulario. Se guarda acá y no en la mutación, que se reinicia al
  // fallar para no retener la contraseña en `variables`.
  const [failure, setFailure] = useState<Error | null>(null);
  const keepNoticeId = useId();
  const reviewsErrorId = useId();

  const isMerchantOwner = failure instanceof ApiError && failure.code === 'merchant_owner';

  function confirm() {
    if (!pending) return;
    setFailure(null);
    mutation.mutate(pending, {
      onError: (error) => {
        // Después de un error la contraseña no queda ni en el campo ni en el estado de la mutación.
        resetField('currentPassword');
        mutation.reset();
        if (error instanceof ApiError && error.code === 'incorrect_password') {
          // Acá no hay enumeración que evitar: la persona ya está identificada (decisión 9).
          // La contraseña incorrecta va en su campo; cualquier otro error, arriba del formulario.
          closeFocus.current = 'password';
          setError('currentPassword', { message: error.message });
        } else {
          closeFocus.current = 'alert';
          setFailure(error);
        }
        setPending(null);
      },
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {/* B2: aviso fijo de la pantalla, no se anuncia como alerta. */}
      <Banner tone="error" title="La baja es irreversible." announce={false}>
        No vas a poder recuperar tu cuenta.
      </Banner>

      {/* B3: lo que se pierde, sin cantidades (el perfil no las trae). */}
      <Card asChild>
        <section aria-labelledby="deactivation-consequences-heading" className="gap-2">
          <h2 id="deactivation-consequences-heading" className="font-display text-lg font-bold">
            Qué pasa al darte de baja
          </h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 font-sans text-sm">
            <li>Se cierran todas tus sesiones.</li>
            <li>Tu nombre y tu email se reemplazan por datos anónimos.</li>
            <li>Perdés tus sellos.</li>
            <li>Se cancelan tus canjes pendientes.</li>
            <li>Se borran tus favoritos y tus consultas al asistente.</li>
            <li>Si sos empleado de un comercio, perdés el acceso a su panel.</li>
            <li>Si sos dueño de un comercio, primero hay que transferirlo a otra persona.</li>
          </ul>
        </section>
      </Card>

      <div ref={alertRegion}>
        <FormAlert error={failure}>
          {isMerchantOwner ? (
            <p className="mt-2 font-normal">
              Pedile al administrador de Cartio que transfiera tu comercio a otra persona antes de
              darte de baja. Podés escribirnos a{' '}
              <a href={`mailto:${privacyContactEmail}`} className={linkClass}>
                {privacyContactEmail}
              </a>
              .
            </p>
          ) : null}
        </FormAlert>
      </div>

      {isMerchantOwner ? (
        // B6 (`12f`): un dueño no puede darse de baja hasta que transfieran su comercio.
        <div className="flex flex-col gap-4">
          <Card>
            <p className="font-sans text-sm">
              Cuando el administrador transfiera el comercio a otra cuenta, vas a poder darte de
              baja desde acá.
            </p>
          </Card>
          <Button variant="destructive" disabled className="w-full border-dashed">
            Darme de baja
          </Button>
          <Button asChild variant="secondary" className="w-full">
            <Link href={routes.profile}>Volver al perfil</Link>
          </Button>
        </div>
      ) : (
        <form
          noValidate
          aria-label="Darte de baja"
          // Valida y, recién ahí, abre el diálogo: el pedido sale con "Sí, darme de baja".
          onSubmit={(event) => void handleSubmit((values) => setPending(values))(event)}
          className="flex flex-col gap-4"
        >
          {/* Sin opción marcada por defecto: la elección sobre las reseñas es explícita (RN-23). */}
          <fieldset
            aria-describedby={errors.reviews ? reviewsErrorId : undefined}
            className="flex flex-col gap-2"
          >
            <legend className="font-sans text-sm font-semibold">Tus reseñas</legend>

            <label className="flex min-h-11 items-start gap-3 py-2 font-sans">
              <input
                type="radio"
                value="keep"
                aria-describedby={keepNoticeId}
                className="mt-0.5 size-5 shrink-0 accent-ink"
                {...register('reviews')}
              />
              <span>Conservarlas</span>
            </label>
            {/* Visible antes de decidir, no solo al elegir la opción (RN-23). */}
            <p id={keepNoticeId} className="pl-8 font-sans text-sm text-ink-muted">
              Siguen publicadas, firmadas como «Usuario dado de baja». Revisá que el texto no tenga
              datos tuyos.
            </p>

            <label className="flex min-h-11 items-start gap-3 py-2 font-sans">
              <input
                type="radio"
                value="delete"
                className="mt-0.5 size-5 shrink-0 accent-ink"
                {...register('reviews')}
              />
              <span>Borrarlas</span>
            </label>
            <p className="pl-8 font-sans text-sm text-ink-muted">Se borran junto con sus fotos.</p>

            {errors.reviews ? (
              <p id={reviewsErrorId} className="font-sans text-sm text-error">
                {errors.reviews.message}
              </p>
            ) : null}
          </fieldset>

          <Field error={errors.currentPassword?.message}>
            <FieldLabel>Confirmá con tu contraseña</FieldLabel>
            <PasswordInput autoComplete="current-password" {...register('currentPassword')} />
            <FieldDescription>La necesitamos para confirmar que sos vos.</FieldDescription>
            <FieldError />
          </Field>

          <Dialog
            open={pending !== null}
            onOpenChange={(open) => {
              // El diálogo solo se abre al validar el formulario; y con el pedido en curso no se cierra.
              if (!open && !mutation.isPending) setPending(null);
            }}
          >
            <DialogTrigger asChild>
              <Button type="submit" variant="destructive" className="w-full">
                Darme de baja
              </Button>
            </DialogTrigger>
            <DialogContent
              onCloseAutoFocus={(event) => {
                const target = closeFocus.current;
                closeFocus.current = 'trigger';
                // Por defecto Radix devuelve el foco al botón; ante un error, va a donde se lee.
                if (target === 'trigger') return;
                event.preventDefault();
                if (target === 'password') setFocus('currentPassword');
                else alertRegion.current?.querySelector<HTMLElement>('[role="alert"]')?.focus();
              }}
            >
              <DialogHeader>
                <DialogTitle>¿Seguro que querés darte de baja?</DialogTitle>
                <DialogDescription>Esta acción no se puede deshacer.</DialogDescription>
              </DialogHeader>
              {pending ? <p className="font-sans">{reviewsSummary[pending.reviews]}</p> : null}
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="secondary" disabled={mutation.isPending}>
                    Cancelar
                  </Button>
                </DialogClose>
                <Button variant="destructive" loading={mutation.isPending} onClick={confirm}>
                  Sí, darme de baja
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Link
            href={routes.profile}
            className="inline-flex min-h-11 items-center self-center font-sans text-sm font-semibold text-blue underline underline-offset-4"
          >
            Cancelar
          </Link>
        </form>
      )}
    </div>
  );
}
