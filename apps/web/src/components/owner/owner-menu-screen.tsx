'use client';

import { createMenuCategoryRequestSchema, type ManagedMenuResponse } from '@cartio/shared';
import Image from 'next/image';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useOwnerMenu } from '@/lib/owner/use-owner-menu';
import { merchantPath } from '@/lib/routes';
import { OwnerMenuItemForm, type MenuItem } from './owner-menu-item-form';

type Category = ManagedMenuResponse['categories'][number];
const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });

function move(ids: string[], from: number, to: number) {
  const source = ids[from];
  if (!source || to < 0 || to >= ids.length || from === to) return null;
  const order = [...ids];
  order.splice(from, 1);
  order.splice(to, 0, source);
  return order;
}

function OrderButtons({
  name,
  index,
  count,
  busy,
  onMove,
}: {
  name: string;
  index: number;
  count: number;
  busy: boolean;
  onMove: (to: number) => void;
}) {
  return (
    <div className="flex gap-1">
      <Button
        variant="secondary"
        className="min-w-11 px-2"
        aria-label={`Subir ${name}`}
        disabled={busy || index === 0}
        onClick={() => onMove(index - 1)}
      >
        ↑
      </Button>
      <Button
        variant="secondary"
        className="min-w-11 px-2"
        aria-label={`Bajar ${name}`}
        disabled={busy || index === count - 1}
        onClick={() => onMove(index + 1)}
      >
        ↓
      </Button>
    </div>
  );
}

function CategoryForm({
  category,
  busy,
  onSave,
  close,
}: {
  category: Category | null;
  busy: boolean;
  onSave: (name: string) => Promise<void>;
  close: () => void;
}) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ defaultValues: { name: category?.name ?? '' } });
  return (
    <Card>
      <h2 className="font-display text-xl font-bold">
        {category ? 'Renombrar categoría' : 'Nueva categoría'}
      </h2>
      <form
        onSubmit={(event) =>
          void handleSubmit(async (fields) => {
            const parsed = createMenuCategoryRequestSchema.safeParse(fields);
            if (!parsed.success) {
              setError('name', { message: 'Ingresá un nombre de hasta 60 caracteres.' });
              return;
            }
            await onSave(parsed.data.name);
          })(event)
        }
      >
        <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 font-sans text-sm font-semibold text-ink">
            Nombre de la categoría
            <input
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'category-name-error' : undefined}
              className="min-h-11 rounded-sm border-2 border-ink bg-paper px-3 py-2.5 font-sans text-base font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-invalid:border-error"
              {...register('name')}
            />
          </label>
          {errors.name && (
            <p id="category-name-error" role="alert" className="text-sm font-semibold text-error">
              {errors.name.message}
            </p>
          )}
          <Button type="submit" loading={busy}>
            Guardar categoría
          </Button>
          <Button variant="secondary" onClick={close}>
            Cancelar
          </Button>
        </fieldset>
      </form>
    </Card>
  );
}

export function OwnerMenuScreen({ merchantId, slug }: { merchantId: string; slug: string }) {
  const api = useOwnerMenu(merchantId);
  const [editCategory, setEditCategory] = useState<Category | null>();
  const [editItem, setEditItem] = useState<MenuItem | null>();
  const [newItem, setNewItem] = useState<{ id: string; categoryId: string }>();
  const editorTrigger = useRef<HTMLButtonElement>(null);
  const [archiving, setArchiving] = useState<MenuItem>();
  const [orderCategories, setOrderCategories] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const dragged = useRef<{ categoryId: string; itemId: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  function openEditor(item: MenuItem | null, trigger: HTMLButtonElement) {
    editorTrigger.current = trigger;
    setError('');
    setNotice('');
    setEditItem(item);
  }

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'No pudimos guardar el cambio. Reintentá.',
      );
    } finally {
      await api.refresh();
      lock.current = false;
      setBusy(false);
    }
  }

  if (api.menu.isPending)
    return (
      <>
        <PageHeader title="Menú" />
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">Cargando menú…</span>
          <Skeleton className="h-11 w-96 max-w-full" />
          <Skeleton className="h-52 w-full rounded-md" />
        </div>
      </>
    );
  if (
    api.menu.isError &&
    api.menu.error instanceof ApiError &&
    [401, 403, 404].includes(api.menu.error.status)
  ) {
    return (
      <>
        <PageHeader title="Menú" />
        <Banner tone="error" title="Ya no tenés acceso a este comercio." />
      </>
    );
  }
  if (!api.menu.data)
    return (
      <div className="flex flex-col items-start gap-3">
        <PageHeader title="Menú" />
        <Banner tone="error" title="No pudimos cargar el menú." />
        <Button variant="secondary" onClick={() => void api.menu.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  const { categories } = api.menu.data;
  function reorderItems(categoryId: string, ids: string[], from: number, to: number) {
    const next = move(ids, from, to);
    if (next)
      void run(async () => {
        await api.orderItems(categoryId, next);
        setNotice('Guardaste el orden de los productos.');
      });
  }

  return (
    <>
      <PageHeader
        title="Menú"
        description="Los cambios se ven en el menú público."
        actions={
          <>
            <Button disabled={busy} variant="secondary" onClick={() => setEditCategory(null)}>
              Nueva categoría
            </Button>
            <Button
              disabled={busy || categories.length === 0}
              onClick={(event) => openEditor(null, event.currentTarget)}
            >
              Agregar producto
            </Button>
            <Button
              variant="secondary"
              aria-pressed={orderCategories}
              disabled={busy || categories.length < 2}
              onClick={() => setOrderCategories((value) => !value)}
            >
              Ordenar categorías
            </Button>
            <Button asChild variant="secondary">
              <Link href={merchantPath(slug)}>Ver menú público</Link>
            </Button>
          </>
        }
      />
      {notice && <Banner tone="success" title={notice} />}
      {error && editItem === undefined && <Banner tone="error" title={error} />}
      {api.menu.isError && (
        <div className="flex flex-col items-start gap-2">
          <Banner tone="error" title="No pudimos actualizar la lista." />
          <Button variant="secondary" onClick={() => void api.menu.refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {categories.length === 0 && <p>Creá una categoría para empezar a cargar productos.</p>}
      {editCategory !== undefined && (
        <CategoryForm
          key={editCategory?.id ?? 'new'}
          category={editCategory}
          busy={busy}
          close={() => setEditCategory(undefined)}
          onSave={(name) =>
            run(async () => {
              await api.saveCategory(name, editCategory?.id);
              setEditCategory(undefined);
              setNotice(`Guardaste la categoría «${name}».`);
            })
          }
        />
      )}
      {archiving && (
        <Card>
          <h2 className="font-display text-xl font-bold">Archivar {archiving.name}</h2>
          <p>
            El producto sale del menú público y se desactivan sus recompensas. Los canjes pendientes
            se mantienen.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              loading={busy}
              onClick={() =>
                void run(async () => {
                  await api.archive(archiving.id);
                  if (editItem?.id === archiving.id) setEditItem(undefined);
                  setNotice(`Archivaste «${archiving.name}».`);
                  setArchiving(undefined);
                })
              }
            >
              Confirmar archivado
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setArchiving(undefined)}>
              Cancelar
            </Button>
          </div>
        </Card>
      )}
      <div
        className={
          editItem === undefined
            ? 'grid grid-cols-1 gap-4'
            : 'grid grid-cols-1 gap-4 xl:grid-cols-2'
        }
      >
        {editItem !== undefined && (
          <OwnerMenuItemForm
            key={editItem?.id ?? 'new'}
            categories={categories}
            item={editItem}
            api={api}
            busy={busy}
            run={run}
            saveError={error}
            close={() => {
              setEditItem(undefined);
              setError('');
              editorTrigger.current?.focus();
            }}
            onSaved={(saved, created) => {
              setNotice(
                `Guardaste «${saved.name}».${saved.available ? '' : ' Figura como agotado.'}`,
              );
              if (created) setNewItem({ id: saved.id, categoryId: saved.categoryId });
              setEditItem(undefined);
            }}
          />
        )}
        <div className="flex min-w-0 flex-col gap-4 xl:col-start-1 xl:row-start-1">
          {categories.map((category, categoryIndex) => {
            const items = category.items.filter((item) => !item.archivedAt);
            const ids = items.map((item) => item.id);
            const archived = category.items.filter((item) => item.archivedAt);
            return (
              <Card
                key={category.id}
                className={newItem?.categoryId === category.id ? 'border-success' : undefined}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="mr-auto font-display text-xl font-bold">
                    {category.name} · {items.length}
                  </h2>
                  {orderCategories && (
                    <OrderButtons
                      name={category.name}
                      index={categoryIndex}
                      count={categories.length}
                      busy={busy}
                      onMove={(to) => {
                        const order = move(
                          categories.map(({ id }) => id),
                          categoryIndex,
                          to,
                        );
                        if (order)
                          void run(async () => {
                            await api.orderCategories(order);
                            setNotice('Guardaste el orden de las categorías.');
                          });
                      }}
                    />
                  )}
                  <Button
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Renombrar ${category.name}`}
                    onClick={() => setEditCategory(category)}
                  >
                    Renombrar
                  </Button>
                </div>
                {items.length === 0 && <p>Esta categoría todavía no tiene productos en el menú.</p>}
                <ul className="flex flex-col gap-2">
                  {items.map((item, index) => (
                    <li
                      key={item.id}
                      className={`flex flex-wrap items-center gap-2 rounded-md border-2 p-2 ${item.available ? 'bg-paper' : 'bg-sunken'} ${editItem?.id === item.id ? 'border-blue' : newItem?.id === item.id ? 'border-success' : 'border-ink'}`}
                      onDragOver={(event) => {
                        if (!busy && dragged.current?.categoryId === category.id)
                          event.preventDefault();
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const source = dragged.current;
                        dragged.current = null;
                        if (source?.categoryId === category.id)
                          reorderItems(category.id, ids, ids.indexOf(source.itemId), index);
                      }}
                    >
                      <span
                        aria-hidden="true"
                        draggable={!busy && items.length > 1}
                        className="hidden cursor-grab px-1 lg:inline"
                        onDragStart={(event) => {
                          dragged.current = { categoryId: category.id, itemId: item.id };
                          event.dataTransfer.setData('text/plain', item.id);
                          event.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          dragged.current = null;
                        }}
                      >
                        ⋮⋮
                      </span>
                      {item.photoUrl && (
                        <Image
                          src={item.photoUrl}
                          alt=""
                          width={48}
                          height={48}
                          unoptimized
                          className="size-12 rounded object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1 basis-40 wrap-anywhere">
                        <p
                          className={
                            item.available ? 'font-semibold' : 'font-semibold line-through'
                          }
                        >
                          {item.name}
                        </p>
                        <p className="font-mono text-sm">{money.format(item.priceCents / 100)}</p>
                        {newItem?.id === item.id && <Badge className="bg-blue-soft">Nuevo</Badge>}
                        {!item.available && <Badge>Agotado</Badge>}
                      </div>
                      <OrderButtons
                        name={item.name}
                        index={index}
                        count={items.length}
                        busy={busy}
                        onMove={(to) => reorderItems(category.id, ids, index, to)}
                      />
                      <Button
                        variant="secondary"
                        disabled={busy}
                        aria-label={`Editar ${item.name}`}
                        onClick={(event) => openEditor(item, event.currentTarget)}
                      >
                        Editar
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busy}
                        aria-label={`Archivar ${item.name}`}
                        onClick={() => setArchiving(item)}
                      >
                        Archivar
                      </Button>
                    </li>
                  ))}
                </ul>
                {archived.length > 0 && (
                  <details>
                    <summary>Archivados ({archived.length})</summary>
                    <ul>
                      {archived.map((item) => (
                        <li key={item.id}>{item.name}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            );
          })}
        </div>
      </div>
    </>
  );
}
