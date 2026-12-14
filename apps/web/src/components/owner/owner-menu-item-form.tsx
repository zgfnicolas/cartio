'use client';

import {
  createMenuItemRequestSchema,
  imageContentTypeSchema,
  type ManagedMenuResponse,
  type menuItemResponseSchema,
} from '@cartio/shared';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { maxImageBytes } from '@/lib/images/prepare-image';
import type { useOwnerMenu } from '@/lib/owner/use-owner-menu';

export type MenuItem = ManagedMenuResponse['categories'][number]['items'][number];
const tagLabels = {
  gluten_free: 'Sin TACC',
  vegan: 'Vegano',
  vegetarian: 'Vegetariano',
  spicy: 'Picante',
  lactose_free: 'Sin lactosa',
} satisfies Record<MenuItem['tags'][number], string>;
const tags = Object.keys(tagLabels) as MenuItem['tags'];
const fieldClass = 'w-full rounded-md border-2 border-ink bg-paper p-2';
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
          <label>
            Nombre{' '}
            <input
              className={fieldClass}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'menu-name-error' : undefined}
              {...register('name')}
            />
          </label>
          {errors.name && (
            <p id="menu-name-error" role="alert">
              {errors.name.message}
            </p>
          )}
          <label>
            Descripción (opcional){' '}
            <textarea
              className={fieldClass}
              aria-invalid={!!errors.description}
              aria-describedby={errors.description ? 'menu-description-error' : undefined}
              {...register('description')}
            />
          </label>
          {errors.description && (
            <p id="menu-description-error" role="alert">
              {errors.description.message}
            </p>
          )}
          <label>
            Precio (ARS){' '}
            <input
              className={fieldClass}
              inputMode="decimal"
              aria-invalid={!!errors.price}
              aria-describedby={errors.price ? 'menu-price-error' : undefined}
              {...register('price')}
            />
          </label>
          {errors.price && (
            <p id="menu-price-error" role="alert">
              {errors.price.message}
            </p>
          )}
          <label>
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
            <p id="menu-category-error" role="alert">
              {errors.categoryId.message}
            </p>
          )}
          <fieldset>
            <legend>Etiquetas</legend>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <label key={tag} className="rounded-full border border-ink px-2">
                  <input type="checkbox" value={tag} {...register('tags')} /> {tagLabels[tag]}
                </label>
              ))}
            </div>
            {errors.tags && <p role="alert">{errors.tags.message}</p>}
          </fieldset>
          <div>
            {photoUrl ? (
              <Image
                src={photoUrl}
                alt="Foto del producto"
                width={96}
                height={96}
                unoptimized
                className="size-24 rounded object-cover"
              />
            ) : (
              <p>Sin foto</p>
            )}
            <label className="block">
              Subir foto
              <input
                type="file"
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
                className="block w-full"
              />
            </label>
            <p id="menu-photo-help">JPG, PNG o WebP, hasta 2 MB.</p>
            {photoError && (
              <div>
                <p role="alert">{photoError}</p>
                <Button variant="secondary" onClick={() => setPhotoError('')}>
                  Continuar sin foto nueva
                </Button>
              </div>
            )}
          </div>
          <label>
            <input type="checkbox" role="switch" {...register('available')} /> Disponible
          </label>
          <p>Si lo apagás, el producto se muestra como agotado.</p>
          {saveError && (
            <p role="alert" className="rounded-md border-2 border-error bg-paper p-3">
              {saveError}
            </p>
          )}
          <div className="fixed inset-x-0 bottom-[calc(3.875rem+env(safe-area-inset-bottom))] z-30 flex flex-wrap gap-2 border-t-2 border-ink bg-paper px-4 py-2 md:bottom-0 xl:static xl:border-0 xl:px-0">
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
