'use client';

import { updateProfileRequestSchema, type ProfileResponse } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';

import { FormAlert } from '@/components/auth/form-alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useUpdateName } from '@/lib/profile/use-update-name';

// El esquema compartido solo trae "Revisá el nombre" (más de 80 caracteres); el vacío lo pone acá.
const resolver = zodResolver(updateProfileRequestSchema, {
  error: (issue) => (issue.code === 'too_small' ? 'Escribí tu nombre' : undefined),
});

export type ProfileNameFormProps = { profile: ProfileResponse };

/**
 * Nombre y email del Usuario (plan #74, decisión 7). El nombre se edita; el email se muestra como
 * texto, porque no se puede cambiar (RN-22). Un Usuario sin verificar también lo edita.
 */
export function ProfileNameForm({ profile }: ProfileNameFormProps) {
  const mutation = useUpdateName();
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm({ resolver, defaultValues: { name: profile.name } });
  const name = useWatch({ control, name: 'name' });
  const unchanged = name.trim() === profile.name;

  function save(values: { name: string }) {
    mutation.mutate(values, {
      // El campo queda con el nombre tal como se guardó (sin los espacios de más).
      onSuccess: (updated) => reset({ name: updated.name }),
    });
  }

  return (
    <Card asChild>
      <section aria-labelledby="profile-data-heading">
        <h2 id="profile-data-heading" className="font-display text-xl font-bold">
          Tus datos
        </h2>

        <form
          noValidate
          aria-label="Tu nombre"
          onSubmit={(event) => {
            // Sin cambios no hay nada que guardar (también con Enter desde el campo).
            if (unchanged) {
              event.preventDefault();
              return;
            }
            void handleSubmit(save)(event);
          }}
          className="flex flex-col gap-4"
        >
          <FormAlert error={mutation.error} />

          <Field error={errors.name?.message}>
            <FieldLabel>Nombre</FieldLabel>
            <Input autoComplete="name" {...register('name')} />
            <FieldError />
          </Field>

          {/* Región viva montada desde el principio, para que el lector anuncie la confirmación. */}
          <p role="status" className="font-sans text-sm font-semibold text-success empty:sr-only">
            {mutation.isSuccess && unchanged ? 'Guardamos tu nombre' : ''}
          </p>

          {/*
            `aria-disabled` y no `disabled`: al guardar, el botón pasa a "sin cambios" con el foco
            encima, y un `disabled` se lo sacaría.
          */}
          <Button
            type="submit"
            loading={mutation.isPending}
            aria-disabled={unchanged || undefined}
            className="self-start"
          >
            Guardar nombre
          </Button>
        </form>

        <dl className="flex flex-col gap-1">
          <dt className="font-sans text-sm font-semibold">Email</dt>
          <dd className="font-sans break-all">{profile.email}</dd>
          <dd className="font-sans text-sm text-ink-muted">El email no se puede cambiar.</dd>
        </dl>
      </section>
    </Card>
  );
}
