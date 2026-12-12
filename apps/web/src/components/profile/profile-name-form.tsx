'use client';

import { updateProfileRequestSchema, type ProfileResponse } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';

import { FormAlert } from '@/components/auth/form-alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useUpdateName } from '@/lib/profile/use-update-name';

// El esquema compartido trae el mensaje del límite de 80 caracteres; el del vacío lo pone acá.
const resolver = zodResolver(updateProfileRequestSchema, {
  error: (issue) => (issue.code === 'too_small' ? 'Escribí tu nombre' : undefined),
});

export type ProfileNameFormProps = { profile: ProfileResponse };

/**
 * Nombre del Usuario (plan #74, decisión 7; `12d`). El email se ve en la tarjeta del perfil y no se
 * edita (RN-22). Un Usuario sin verificar también cambia su nombre.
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
    // En pantallas anchas es una tarjeta con su título; en el celular, el campo solo (`12d`).
    <section
      aria-labelledby="profile-data-heading"
      className="flex flex-col gap-4 lg:rounded-md lg:border-2 lg:border-ink lg:bg-paper lg:p-4 lg:shadow-md"
    >
      <h2
        id="profile-data-heading"
        className="sr-only font-display text-lg font-bold lg:not-sr-only"
      >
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
          {/* U3: el email está en la tarjeta de arriba y no se edita (RN-22). */}
          <FieldDescription>El email no se puede cambiar.</FieldDescription>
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
    </section>
  );
}
