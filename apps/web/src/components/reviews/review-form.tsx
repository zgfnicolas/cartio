'use client';

import {
  createReviewRequestSchema,
  type CreateReviewRequest,
  type OwnReviewResponse,
} from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ScreenHeading } from '@/components/auth/screen-heading';
import { FormAlert } from '@/components/auth/form-alert';
import { routes } from '@/lib/routes';
import {
  ReviewPhotoUploadError,
  useDeleteReviewPhoto,
  usePublishReview,
  useUpdateReview,
} from '@/lib/reviews/use-reviews';

const maxPhotos = 3;
const tags = [
  ['friendly_staff', 'Buena atención'],
  ['fast', 'Rápido'],
  ['generous_portions', 'Porciones abundantes'],
  ['good_value', 'Buen precio'],
  ['nice_ambience', 'Lindo ambiente'],
  ['family_friendly', 'Ideal para ir en familia'],
  ['work_friendly', 'Cómodo para trabajar'],
] as const;

function defaults(review?: OwnReviewResponse): CreateReviewRequest {
  if (review)
    return {
      visitId: review.visitId,
      overall: review.overall,
      body: review.body,
      items: review.items.map((item) => ({
        ...(item.menuItemId
          ? { menuItemId: item.menuItemId }
          : { customName: item.customName ?? 'Producto' }),
        score: item.score,
        recommends: item.recommends,
        comment: item.comment,
        tags: item.tags,
      })),
      food: review.food,
      service: review.service,
      ambience: review.ambience,
      cleanliness: review.cleanliness,
      valueForMoney: review.valueForMoney,
      mealTime: review.mealTime,
      serviceMode: review.serviceMode,
      occasion: review.occasion,
      spendPerPersonCents: review.spendPerPersonCents,
      waitTime: review.waitTime,
      title: review.title,
      wouldReturn: review.wouldReturn,
      tags: review.tags,
    };
  return {
    visitId: '',
    overall: 0,
    body: '',
    items: [{ customName: 'Plato que probé', score: 0, recommends: true, tags: [] }],
    tags: [],
  };
}

export function ReviewForm({
  intro,
  visitId,
  review,
  menuItems = [],
}: {
  /** Datos de la visita, arriba del título y dentro del `main`. */
  intro?: ReactNode;
  visitId?: string;
  review?: OwnReviewResponse;
  menuItems?: Array<{ id: string; name: string }>;
}) {
  const [step, setStep] = useState(0);
  const [photos, setPhotos] = useState<File[]>([]);
  const [resumeReviewId, setResumeReviewId] = useState<string>();
  const [photoError, setPhotoError] = useState<string>();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const publish = usePublishReview();
  const update = useUpdateReview(review?.id ?? '');
  const removePhoto = useDeleteReviewPhoto(review?.id ?? '');
  const form = useForm({
    resolver: zodResolver(createReviewRequestSchema),
    defaultValues: review ? defaults(review) : { ...defaults(), visitId: visitId ?? '' },
  });
  const currentValues = useWatch({ control: form.control });
  const selectedTags = currentValues.tags ?? [];
  const body = currentValues.body ?? '';
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  async function submit(values: CreateReviewRequest) {
    setPhotoError(undefined);
    const normalized = {
      ...values,
      title: values.title?.trim() ? values.title.trim() : null,
      items: values.items.map((item) => ({ ...item, customName: item.customName?.trim() || null })),
    };
    if (review) {
      if (!resumeReviewId) {
        const { visitId: _visitId, ...content } = normalized;
        void _visitId;
        await update.mutateAsync(content);
      }
      if (photos.length) {
        try {
          await publish.mutateAsync({ input: normalized, photos, resumeReviewId: review.id });
        } catch (error) {
          if (error instanceof ReviewPhotoUploadError) {
            setResumeReviewId(error.reviewId);
            setPhotos(error.files);
            setPhotoError(
              'Los cambios quedaron guardados, pero no pudimos subir todas las fotos. Podés reintentar la subida.',
            );
            return;
          }
          throw error;
        }
      }
      window.location.assign(routes.myReviews);
      return;
    }
    try {
      await publish.mutateAsync({
        input: normalized,
        photos,
        ...(resumeReviewId && { resumeReviewId }),
      });
      window.location.assign(routes.myReviews);
    } catch (error) {
      if (error instanceof ReviewPhotoUploadError) {
        setResumeReviewId(error.reviewId);
        setPhotos(error.files);
        setPhotoError(
          'La reseña quedó guardada, pero no pudimos subir todas las fotos. Tus datos están guardados; podés reintentar la subida.',
        );
      }
    }
  }

  const pending = publish.isPending || update.isPending || removePhoto.isPending;
  return (
    <main className="mx-auto flex w-full max-w-120 flex-1 flex-col gap-5 px-4 py-6 sm:py-8">
      {intro}
      <ScreenHeading>{review ? 'Editar reseña' : 'Contanos cómo te fue'}</ScreenHeading>
      <ol
        aria-label="Pasos de la reseña"
        className="grid grid-cols-3 gap-2 text-center text-sm font-semibold"
      >
        {['Puntaje', 'Detalles', 'Tu reseña'].map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? 'step' : undefined}
            className={
              index === step
                ? 'rounded border-2 border-ink bg-lime p-2'
                : 'rounded border-2 border-line-muted p-2 text-ink-muted'
            }
          >
            {index + 1}. {label}
          </li>
        ))}
      </ol>
      <form
        onSubmit={(event) => {
          void form.handleSubmit(submit)(event);
        }}
        noValidate
      >
        <Card className="gap-5 p-5">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-xl font-bold focus-visible:outline-2"
          >
            {['Puntuá tu visita', 'Sumá detalles si querés', 'Escribí tu reseña'][step]}
          </h2>
          <section hidden={step !== 0} aria-label="Puntuación general">
            <p className="mb-2 font-semibold">¿Cómo estuvo en general?</p>
            <div role="group" aria-label="Puntuación general" className="flex gap-2">
              {[1, 2, 3, 4, 5].map((score) => (
                <button
                  key={score}
                  type="button"
                  aria-label={`${score} de 5 estrellas`}
                  aria-pressed={currentValues.overall === score}
                  onClick={() => form.setValue('overall', score, { shouldValidate: true })}
                  className="min-h-11 min-w-11 rounded border-2 border-ink text-xl aria-pressed:bg-lime"
                >
                  ★
                </button>
              ))}
            </div>
            {form.formState.errors.overall?.message && (
              <p className="mt-1 text-sm text-error">{form.formState.errors.overall.message}</p>
            )}
            <Field className="mt-5" error={form.formState.errors.items?.[0]?.customName?.message}>
              <FieldLabel>¿Qué plato probaste?</FieldLabel>
              <select
                aria-label="Producto del menú"
                value={currentValues.items?.[0]?.menuItemId ?? ''}
                onChange={(event) => {
                  form.setValue('items.0.menuItemId', event.target.value || null);
                  form.setValue('items.0.customName', event.target.value ? null : '');
                }}
                className="min-h-11 rounded border-2 border-ink bg-paper px-3"
              >
                <option value="">Otro producto</option>
                {menuItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {!currentValues.items?.[0]?.menuItemId && (
                <Input aria-label="Nombre del producto" {...form.register('items.0.customName')} />
              )}
              <FieldError />
            </Field>
            <p className="mt-4 font-semibold">¿Qué puntaje le das?</p>
            <div role="group" aria-label="Puntaje del plato" className="mt-2 flex gap-2">
              {[1, 2, 3, 4, 5].map((score) => (
                <button
                  key={score}
                  type="button"
                  aria-label={`${score} de 5 para el plato`}
                  aria-pressed={currentValues.items?.[0]?.score === score}
                  onClick={() => form.setValue('items.0.score', score, { shouldValidate: true })}
                  className="min-h-11 min-w-11 rounded border-2 border-ink text-xl aria-pressed:bg-lime"
                >
                  ★
                </button>
              ))}
            </div>
          </section>
          <section
            hidden={step !== 1}
            aria-label="Detalles opcionales"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            {(
              [
                ['food', 'Comida'],
                ['service', 'Atención'],
                ['ambience', 'Ambiente'],
                ['cleanliness', 'Limpieza'],
                ['valueForMoney', 'Relación precio-calidad'],
              ] as const
            ).map(([name, label]) => (
              <label key={name} className="grid grid-cols-1 gap-1 text-sm font-semibold">
                {label}
                <select
                  value={currentValues[name] ?? ''}
                  onChange={(event) =>
                    form.setValue(
                      name,
                      event.target.value ? (Number(event.target.value) as 1 | 2 | 3 | 4 | 5) : null,
                    )
                  }
                  className="min-h-11 rounded border-2 border-ink bg-paper px-3"
                >
                  <option value="">Sin puntuar</option>
                  {[1, 2, 3, 4, 5].map((score) => (
                    <option key={score} value={score}>
                      {score} de 5
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label className="grid grid-cols-1 gap-1 text-sm font-semibold">
              ¿Volverías?
              <select
                value={String(currentValues.wouldReturn ?? '')}
                onChange={(event) =>
                  form.setValue(
                    'wouldReturn',
                    event.target.value ? event.target.value === 'true' : null,
                  )
                }
                className="min-h-11 rounded border-2 border-ink bg-paper px-3"
              >
                <option value="">Sin responder</option>
                <option value="true">Sí</option>
                <option value="false">No</option>
              </select>
            </label>
            {(
              [
                [
                  'mealTime',
                  'Momento',
                  [
                    ['breakfast', 'Desayuno'],
                    ['lunch', 'Almuerzo'],
                    ['afternoon_snack', 'Merienda'],
                    ['dinner', 'Cena'],
                    ['late_night', 'Trasnoche'],
                  ],
                ],
                [
                  'serviceMode',
                  'Modalidad',
                  [
                    ['dine_in', 'En el local'],
                    ['takeaway', 'Para llevar'],
                    ['delivery', 'Delivery'],
                  ],
                ],
                [
                  'occasion',
                  'Ocasión',
                  [
                    ['solo', 'Solo'],
                    ['couple', 'Pareja'],
                    ['family', 'Familia'],
                    ['friends', 'Amigos'],
                    ['work', 'Trabajo'],
                  ],
                ],
                [
                  'waitTime',
                  'Espera',
                  [
                    ['under_10', 'Menos de 10 min'],
                    ['from_10_to_20', '10 a 20 min'],
                    ['from_20_to_40', '20 a 40 min'],
                    ['over_40', 'Más de 40 min'],
                  ],
                ],
              ] as const
            ).map(([name, label, options]) => (
              <label key={name} className="grid grid-cols-1 gap-1 text-sm font-semibold">
                {label}
                <select
                  value={currentValues[name] ?? ''}
                  onChange={(event) =>
                    form.setValue(
                      name,
                      (event.target.value || null) as (typeof currentValues)[typeof name],
                    )
                  }
                  className="min-h-11 rounded border-2 border-ink bg-paper px-3"
                >
                  <option value="">Sin responder</option>
                  {options.map(([value, optionLabel]) => (
                    <option key={value} value={value}>
                      {optionLabel}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label className="grid grid-cols-1 gap-1 text-sm font-semibold">
              Gasto por persona (opcional)
              <Input
                type="number"
                min="0"
                step="0.01"
                value={
                  currentValues.spendPerPersonCents == null
                    ? ''
                    : currentValues.spendPerPersonCents / 100
                }
                onChange={(event) =>
                  form.setValue(
                    'spendPerPersonCents',
                    event.target.value ? Math.round(Number(event.target.value) * 100) : null,
                  )
                }
              />
            </label>
          </section>
          <section
            hidden={step !== 2}
            aria-label="Texto y fotos"
            className="grid grid-cols-1 gap-4"
          >
            <Field error={form.formState.errors.title?.message}>
              <FieldLabel>Título (opcional)</FieldLabel>
              <Input maxLength={80} {...form.register('title')} />
              <FieldError />
            </Field>
            <Field error={form.formState.errors.body?.message}>
              <FieldLabel htmlFor="review-body-input">Tu experiencia</FieldLabel>
              <textarea
                id="review-body-input"
                {...form.register('body')}
                minLength={80}
                maxLength={2000}
                rows={6}
                aria-invalid={Boolean(form.formState.errors.body)}
                className="rounded border-2 border-ink bg-paper p-3"
              />
              <p className="text-sm text-ink-muted">
                {[...body].length} de 2000 caracteres (mínimo 80)
              </p>
              <FieldError />
            </Field>
            <fieldset>
              <legend className="mb-2 font-semibold">Etiquetas opcionales</legend>
              <div className="flex flex-wrap gap-2">
                {tags.map(([value, label]) => {
                  const active = selectedTags.includes(value);
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        form.setValue(
                          'tags',
                          active
                            ? selectedTags.filter((tag) => tag !== value)
                            : [...selectedTags, value],
                        )
                      }
                      className="min-h-11 rounded-full border-2 border-ink px-3 aria-pressed:bg-lime"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <label className="grid grid-cols-1 gap-2 text-sm font-semibold">
              Fotos (hasta 3, JPG, PNG o WebP)
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={
                  Boolean(resumeReviewId) ||
                  photos.length + (review?.photos.length ?? 0) >= maxPhotos
                }
                onChange={(event) => {
                  const selected = Array.from(event.target.files ?? []);
                  setPhotos((current) =>
                    [...current, ...selected].slice(0, maxPhotos - (review?.photos.length ?? 0)),
                  );
                }}
              />
              <span className="font-normal text-ink-muted">
                Se reducen antes de subirlas. {photos.length + (review?.photos.length ?? 0)}/
                {maxPhotos}
              </span>
            </label>
            {photos.map((file, index) => (
              <div
                key={`${file.name}-${file.lastModified}`}
                className="flex items-center justify-between gap-3 rounded border-2 border-line-muted p-2"
              >
                <span className="truncate text-sm">{file.name}</span>
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={`Quitar ${file.name}`}
                  disabled={Boolean(resumeReviewId)}
                  onClick={() =>
                    setPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index))
                  }
                >
                  Quitar
                </Button>
              </div>
            ))}
            {review?.photos.map((photo) => (
              <div
                key={photo.id}
                className="flex items-center justify-between gap-3 rounded border-2 border-line-muted p-2"
              >
                <img
                  src={photo.url}
                  alt="Foto adjunta a tu reseña"
                  className="size-16 rounded object-cover"
                />
                <Button
                  type="button"
                  variant="secondary"
                  loading={removePhoto.isPending}
                  onClick={() => removePhoto.mutate(photo.id)}
                >
                  Quitar foto
                </Button>
              </div>
            ))}
            {photoError && (
              <p role="alert" className="rounded border-2 border-warning p-3">
                {photoError}
              </p>
            )}
            {removePhoto.isError && <FormAlert error={removePhoto.error} />}
          </section>
          {((publish.error && !photoError) || update.error) && (
            <FormAlert error={publish.error ?? update.error} />
          )}
          <div className="flex gap-3">
            {step > 0 && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setStep((value) => value - 1)}
              >
                Atrás
              </Button>
            )}
            {step < 2 ? (
              <Button type="button" onClick={() => setStep((value) => value + 1)}>
                Continuar
              </Button>
            ) : (
              <Button type="submit" loading={pending}>
                {resumeReviewId
                  ? 'Reintentar fotos'
                  : review
                    ? 'Guardar cambios'
                    : 'Publicar reseña'}
              </Button>
            )}
          </div>
        </Card>
      </form>
    </main>
  );
}
