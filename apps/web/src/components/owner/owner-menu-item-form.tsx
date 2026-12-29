'use client';

import {
  createMenuItemRequestSchema,
  imageContentTypeSchema,
  type ManagedMenuResponse,
  type menuItemResponseSchema,
} from '@cartio/shared';
import { Upload } from 'lucide-react';
import Image from 'next/image';
import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { maxImageBytes } from '@/lib/images/prepare-image';
import type { useOwnerMenu } from '@/lib/owner/use-owner-menu';
import { cn } from '@/lib/utils';

export type MenuItem = ManagedMenuResponse['categories'][number]['items'][number];
const tagLabels = {
  gluten_free: 'Sin TACC',
  vegan: 'Vegano',
  vegetarian: 'Vegetariano',
  spicy: 'Picante',
  lactose_free: 'Sin lactosa',
} satisfies Record<MenuItem['tags'][number], string>;
const tags = Object.keys(tagLabels) as MenuItem['tags'];
const fieldClass =
  'min-h-11 w-full rounded-sm border-2 border-ink bg-paper px-3 py-2.5 font-sans text-base font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-invalid:border-error disabled:bg-sunken disabled:text-ink-muted';
const labelClass = 'flex flex-col gap-1.5 font-sans text-sm font-semibold text-ink';
const inputPrice = new Intl.NumberFormat('es-AR', { useGrouping: false, maximumFractionDigits: 2 });

function focusEditor(heading: HTMLHeadingElement | null) {
  heading?.focus();
}

function priceInCents(value: string) {
  const price = value.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(price)) return NaN;
  return Math.round(Number(price) * 100);
}

type Fields = {
  name: string;
  description: string;
  categoryId: string;
  price: string;
  available: boolean;
  tags: MenuItem['tags'];
};

export function OwnerMenuItemForm({
  categories,
  item,
  api,
  busy,
  run,
  close,
  onSaved,
  saveError,
}: {
  categories: ManagedMenuResponse['categories'];
  item: MenuItem | null;
  api: ReturnType<typeof useOwnerMenu>;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  close: () => void;
  onSaved: (saved: z.infer<typeof menuItemResponseSchema>, created: boolean) => void;
  saveError: string;
}) {
  const savedId = useRef(item?.id);
  const savedAvailability = useRef(item?.available);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoInputId = useId();
  const [photo, setPhoto] = useState<File>();
  const [photoUrl, setPhotoUrl] = useState(item?.photoUrl);
  const [photoError, setPhotoError] = useState('');
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Fields>({
    defaultValues: {
      name: item?.name ?? '',
      description: item?.description ?? '',
      categoryId: item?.categoryId ?? categories[0]?.id ?? '',
      price: item ? inputPrice.format(item.priceCents / 100) : '',
      available: item?.available ?? true,
      tags: item?.tags ?? [],
    },
  });

  async function save({ price, available, ...fields }: Fields) {
    if (photoError) return;
    const parsed = createMenuItemRequestSchema.safeParse({
      ...fields,
      tags: fields.tags || [],
      description: fields.description || null,
      priceCents: priceInCents(price),
      available: available !== savedAvailability.current ? available : undefined,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        switch (issue.path[0]) {
          case 'name':
            setError('name', { message: 'Escribí un nombre de hasta 80 caracteres.' });
            break;
          case 'priceCents':
            setError('price', { message: 'Ingresá un precio válido, por ejemplo 4200 o 4200,50.' });
            break;
          case 'categoryId':
            setError('categoryId', { message: 'Elegí una categoría.' });
            break;
          case 'description':
            setError('description', {
              message: 'Revisá la descripción. Puede tener hasta 1000 caracteres.',
            });
            break;
          default:
            setError('tags', { message: 'Revisá las etiquetas seleccionadas.' });
        }
      }
      return;
    }
    await run(async () => {
      const saved = await api.saveItem(parsed.data, savedId.current);
      savedId.current = saved.id;
      savedAvailability.current = available;
      if (photo) {
        try {
          const result = await api.uploadPhoto(saved.id, photo);
          setPhotoUrl(result.photoUrl);
          setPhoto(undefined);
        } catch {
          throw new Error('El producto se guardó. Reintentá para completar la subida de la foto.');
        }
      }
      onSaved(saved, !item);
    });
  }

  return (
    <Card className="self-start shadow-lg">
      <header className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={busy} onClick={close} className="xl:hidden">
          Cancelar
        </Button>
        <h2 tabIndex={-1} ref={focusEditor} className="font-display text-xl font-bold">
          {item ? 'Editar producto' : 'Nuevo producto'}
        </h2>
      </header>
      <form noValidate onSubmit={(event) => void handleSubmit(save)(event)}>
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4 pb-16 xl:pb-0">
          <label className={labelClass}>
            Nombre{' '}
            <input
              className={fieldClass}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'menu-name-error' : undefined}
              {...register('name')}
            />
          </label>
          {errors.name && (
            <p id="menu-name-error" role="alert" className="text-sm font-semibold text-error">
              {errors.name.message}
            </p>
          )}
          <label className={labelClass}>
            Descripción (opcional){' '}
            <textarea
              rows={3}
              className={cn(fieldClass, 'resize-y')}
              aria-invalid={!!errors.description}
              aria-describedby={errors.description ? 'menu-description-error' : undefined}
              {...register('description')}
            />
          </label>
          {errors.description && (
            <p
              id="menu-description-error"
              role="alert"
              className="text-sm font-semibold text-error"
            >
              {errors.description.message}
            </p>
          )}
          <label className={labelClass}>
            Precio (ARS){' '}
            <input
              className={cn(fieldClass, 'font-mono')}
              inputMode="decimal"
              aria-invalid={!!errors.price}
              aria-describedby={errors.price ? 'menu-price-error' : undefined}
              {...register('price')}
            />
          </label>
          {errors.price && (
            <p id="menu-price-error" role="alert" className="text-sm font-semibold text-error">
              {errors.price.message}
            </p>
          )}
          <label className={labelClass}>
            Categoría{' '}
            <select
              className={fieldClass}
              aria-invalid={!!errors.categoryId}
              aria-describedby={errors.categoryId ? 'menu-category-error' : undefined}
              {...register('categoryId')}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          {errors.categoryId && (
            <p id="menu-category-error" role="alert" className="text-sm font-semibold text-error">
              {errors.categoryId.message}
            </p>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="font-sans text-sm font-semibold text-ink">Etiquetas</legend>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <label
                  key={tag}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-ink bg-paper px-3 py-1.5 font-sans text-sm font-semibold text-ink transition-colors hover:bg-sunken has-checked:bg-blue-soft has-checked:shadow-sm"
                >
                  <input
                    type="checkbox"
                    value={tag}
                    className="size-4 accent-blue"
                    {...register('tags')}
                  />{' '}
                  {tagLabels[tag]}
                </label>
              ))}
            </div>
            {errors.tags && (
              <p role="alert" className="text-sm font-semibold text-error">
                {errors.tags.message}
              </p>
            )}
          </fieldset>
          <div className="flex flex-col gap-2 rounded-md border-2 border-line-muted bg-sunken p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={photoInputId} className="font-sans text-sm font-semibold text-ink">
                Subir foto
              </label>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => photoInputRef.current?.click()}
              >
                <Upload aria-hidden="true" className="size-4 shrink-0" />
                <span>{photoUrl ? 'Cambiar foto' : 'Elegir archivo'}</span>
              </Button>
              <input
                ref={photoInputRef}
                id={photoInputId}
                type="file"
                tabIndex={-1}
                accept="image/jpeg,image/png,image/webp"
                aria-describedby="menu-photo-help"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  const valid =
                    !file ||
                    (imageContentTypeSchema.safeParse(file.type).success &&
                      file.size > 0 &&
                      file.size <= maxImageBytes);
                  setPhoto(valid ? file : undefined);
                  setPhotoError(valid ? '' : 'Elegí una imagen JPG, PNG o WebP de hasta 2 MB.');
                }}
                className="sr-only"
              />
            </div>
            {photoUrl ? (
              <Image
                src={photoUrl}
                alt="Foto del producto"
                width={96}
                height={96}
                unoptimized
                className="size-24 rounded-md border-2 border-ink object-cover"
              />
            ) : (
              <p className="font-sans text-xs text-ink-muted">Sin foto</p>
            )}
            <p id="menu-photo-help" className="font-sans text-xs text-ink-muted">
              JPG, PNG o WebP, hasta 2 MB.
            </p>
            {photoError && (
              <div className="flex flex-col items-start gap-2">
                <p role="alert" className="text-sm font-semibold text-error">
                  {photoError}
                </p>
                <Button variant="secondary" onClick={() => setPhotoError('')}>
                  Continuar sin foto nueva
                </Button>
              </div>
            )}
          </div>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-sans text-sm font-semibold text-ink">
            <input
              type="checkbox"
              role="switch"
              className="size-4 accent-blue"
              {...register('available')}
            />{' '}
            Disponible
          </label>
          <p className="text-sm text-ink-muted">
            Si lo apagás, el producto se muestra como agotado.
          </p>
          {saveError && <Banner tone="error" title={saveError} />}
          <div className="fixed inset-x-0 bottom-(--bottom-nav-offset) z-30 flex flex-wrap gap-2 border-t-2 border-ink bg-paper px-4 py-2 md:bottom-0 xl:static xl:border-0 xl:px-0">
            <Button type="submit" loading={busy}>
              Guardar producto
            </Button>
            <Button variant="secondary" onClick={close} className="hidden xl:inline-flex">
              Cancelar
            </Button>
          </div>
        </fieldset>
      </form>
    </Card>
  );
}
