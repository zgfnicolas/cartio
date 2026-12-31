'use client';

import {
  createRewardRequestSchema,
  updateStampProgramRequestSchema,
  type CreateRewardRequest,
  type StampProgramResponse,
  type managedRewardsResponseSchema,
} from '@cartio/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useOwnerMenu } from '@/lib/owner/use-owner-menu';
import { useOwnerProgram } from '@/lib/owner/use-owner-program';
import { ownerPanelPath } from '@/lib/routes';
import type { MenuItem } from './owner-menu-item-form';

type Reward = z.infer<typeof managedRewardsResponseSchema>['items'][number];
type RewardFields = { name: string; menuItemId: string; stampCost: number; active: boolean };
const fieldClass =
  'min-h-11 w-full rounded-sm border-2 border-ink bg-paper px-3 py-2.5 font-sans text-base font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-invalid:border-error disabled:bg-sunken disabled:text-ink-muted';
const labelClass = 'flex flex-col gap-1.5 font-sans text-sm font-semibold text-ink';

function accessDenied(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

function RewardForm({
  products,
  reward,
  onSave,
  close,
}: {
  products: MenuItem[];
  reward: Reward | null;
  onSave: (fields: CreateRewardRequest) => Promise<void>;
  close: () => void;
}) {
  const eligible = products.filter((item) => !item.archivedAt);
  const rewardProduct = products.find((item) => item.id === reward?.menuItemId);
  const canActivate = !reward || Boolean(rewardProduct && !rewardProduct.archivedAt);
  const {
    register,
    handleSubmit,
    setValue,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RewardFields>({
    defaultValues: {
      name: reward?.name ?? '',
      menuItemId: reward?.menuItemId ?? '',
      stampCost: reward?.stampCost ?? 10,
      active: reward?.active ?? true,
    },
  });
  const [name, stampCost, active] = useWatch({ control, name: ['name', 'stampCost', 'active'] });
  const stamped = Math.min(3, stampCost);
  const missing = stampCost - stamped;

  async function save(fields: RewardFields) {
    const parsed = createRewardRequestSchema.safeParse({
      ...fields,
      active:
        canActivate && (!reward || fields.active !== reward.active) ? fields.active : undefined,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'menuItemId')
          setError('menuItemId', { message: 'Elegí un producto del menú.' });
        if (issue.path[0] === 'name')
          setError('name', { message: 'Ingresá un nombre de 2 a 80 caracteres.' });
      }
      return;
    }
    try {
      await onSave(parsed.data);
    } catch (failure) {
      setError('root', {
        message:
          failure instanceof Error
            ? failure.message
            : 'No pudimos guardar la recompensa. Reintentá.',
      });
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card>
        <h2 className="font-display text-xl font-bold">
          {reward ? 'Editar recompensa' : 'Nueva recompensa'}
        </h2>
        <form noValidate onSubmit={(event) => void handleSubmit(save)(event)}>
          <fieldset className="flex min-w-0 flex-col gap-4" disabled={isSubmitting}>
            {reward ? (
              <p className="font-sans text-sm text-ink">
                Producto que se regala (cantidad 1): {rewardProduct?.name ?? 'Producto del menú'}
              </p>
            ) : (
              <label className={labelClass}>
                Producto que se regala (cantidad 1)
                <select
                  className={fieldClass}
                  aria-invalid={!!errors.menuItemId}
                  aria-describedby={errors.menuItemId ? 'reward-product-error' : undefined}
                  {...register('menuItemId')}
                >
                  <option value="">Elegí un producto</option>
                  {eligible.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {errors.menuItemId && (
              <p
                id="reward-product-error"
                role="alert"
                className="text-sm font-semibold text-error"
              >
                {errors.menuItemId.message}
              </p>
            )}
            <label className={labelClass}>
              Nombre de la recompensa
              <input
                className={fieldClass}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? 'reward-name-error' : 'reward-name-help'}
                {...register('name')}
              />
            </label>
            <p id="reward-name-help" className="text-sm text-ink-muted">
              Entre 2 y 80 caracteres. Es lo que ve el cliente en su cartón.
            </p>
            {errors.name && (
              <p id="reward-name-error" role="alert" className="text-sm font-semibold text-error">
                {errors.name.message}
              </p>
            )}
            <fieldset className="flex flex-col gap-2">
              <legend className="font-sans text-sm font-semibold text-ink">
                Sellos para completar el cartón
              </legend>
              <div className="flex items-center gap-3">
                <Button
                  aria-label="Un sello menos"
                  variant="secondary"
                  disabled={stampCost <= 1}
                  onClick={() => setValue('stampCost', stampCost - 1)}
                >
                  −
                </Button>
                <output aria-label="Costo en sellos" className="font-mono text-xl">
                  {stampCost}
                </output>
                <Button
                  aria-label="Un sello más"
                  variant="secondary"
                  disabled={stampCost >= 50}
                  onClick={() => setValue('stampCost', stampCost + 1)}
                >
                  +
                </Button>
              </div>
              <p className="text-sm text-ink-muted">
                Entre 1 y 50. El costo nuevo vale para los próximos pedidos de canje.
              </p>
            </fieldset>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-sans text-sm font-semibold text-ink">
              <input
                type="checkbox"
                role="switch"
                className="size-4 accent-blue"
                {...register('active')}
                disabled={!canActivate}
                checked={canActivate && active}
              />{' '}
              Recompensa activa
            </label>
            {!canActivate && (
              <p className="text-sm text-ink-muted">
                Este producto está archivado. Su recompensa queda desactivada.
              </p>
            )}
            {errors.root && (
              <Banner
                tone="error"
                title={errors.root.message ?? 'No pudimos guardar la recompensa. Reintentá.'}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={isSubmitting}>
                Guardar recompensa
              </Button>
              <Button variant="secondary" onClick={close}>
                Cancelar
              </Button>
            </div>
          </fieldset>
        </form>
      </Card>
      <Card className="self-start">
        <h2 className="font-display text-xl font-bold">Vista previa</h2>
        <p>Así ve el cartón un cliente con 3 sellos.</p>
        {active && canActivate ? (
          <>
            <p className="font-mono">
              Tu cartón {stamped}/{stampCost}
            </p>
            <div aria-hidden="true" className="flex flex-wrap gap-1">
              {Array.from({ length: stampCost }, (_, index) => (
                <span
                  key={index}
                  className={`size-6 rounded border-2 border-ink ${index < stamped ? 'bg-lime' : 'bg-sunken'}`}
                />
              ))}
            </div>
            <p>
              {missing === 0
                ? 'Ya podés pedir la recompensa.'
                : `Te faltan ${missing} para ${name.trim() || 'la recompensa'}.`}
            </p>
          </>
        ) : (
          <p>Desactivada. El cliente deja de verla y los canjes pendientes se mantienen.</p>
        )}
      </Card>
    </div>
  );
}

function ExpirationForm({
  expirationDays,
  onSave,
}: {
  expirationDays: number;
  onSave: (days: number) => Promise<StampProgramResponse>;
}) {
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { dirtyFields, errors, isSubmitting },
  } = useForm({
    defaultValues: { expirationDays },
    values: { expirationDays },
    resetOptions: { keepDirtyValues: true },
  });
  return (
    <Card>
      <h2 className="font-display text-xl font-bold">Vencimiento de los sellos</h2>
      <form
        noValidate
        onSubmit={(event) =>
          void handleSubmit(async (fields) => {
            if (!dirtyFields.expirationDays) return;
            setSaved(false);
            const parsed = updateStampProgramRequestSchema.safeParse(fields);
            if (!parsed.success) {
              setError('expirationDays', {
                message: 'Ingresá una cantidad entera de 30 a 365 días.',
              });
              return;
            }
            try {
              const savedProgram = await onSave(parsed.data.expirationDays);
              reset({ expirationDays: savedProgram.expirationDays });
              setSaved(true);
            } catch (failure) {
              setError('root', {
                message:
                  failure instanceof Error
                    ? failure.message
                    : 'No pudimos guardar el vencimiento. Reintentá.',
              });
            }
          })(event)
        }
      >
        <fieldset disabled={isSubmitting} className="flex flex-col items-start gap-3">
          <label className="inline-flex flex-wrap items-center gap-2 font-sans text-sm font-semibold text-ink">
            Vencen a los{' '}
            <input
              type="number"
              min="30"
              max="365"
              step="1"
              className="min-h-11 w-24 rounded-sm border-2 border-ink bg-paper px-3 py-2 font-mono text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-invalid:border-error"
              aria-invalid={!!errors.expirationDays}
              aria-describedby="expiry-help"
              {...register('expirationDays', {
                valueAsNumber: true,
                onChange: () => setSaved(false),
              })}
            />{' '}
            días
          </label>
          <p id="expiry-help" className="text-sm text-ink-muted">
            Entre 30 y 365 días. El cambio vale para los sellos nuevos. Los sellos ya otorgados
            conservan su vencimiento.
          </p>
          {errors.expirationDays && (
            <p role="alert" className="text-sm font-semibold text-error">
              {errors.expirationDays.message}
            </p>
          )}
          {errors.root && (
            <Banner
              tone="error"
              title={errors.root.message ?? 'No pudimos guardar el vencimiento. Reintentá.'}
            />
          )}
          {saved && <Banner tone="success" title="Guardaste el vencimiento de los sellos." />}
          <Button type="submit" loading={isSubmitting} disabled={!dirtyFields.expirationDays}>
            Guardar vencimiento
          </Button>
        </fieldset>
      </form>
    </Card>
  );
}

export function OwnerProgramScreen({ merchantId }: { merchantId: string }) {
  const { menu } = useOwnerMenu(merchantId);
  const { rewards, program, saveReward, saveExpiration } = useOwnerProgram(merchantId);
  const [editing, setEditing] = useState<Reward | null>();
  const [notice, setNotice] = useState('');
  const denied = [menu, rewards, program].some(
    (query) => query.isError && accessDenied(query.error),
  );
  if (denied)
    return (
      <>
        <PageHeader title="Programa de sellos" />
        <Banner tone="error" title="Ya no tenés acceso a este comercio." />
      </>
    );
  const products = menu.data?.categories.flatMap((category) => category.items);
  const canCreate = products?.some((item) => !item.archivedAt);
  const items = rewards.data?.items;
  return (
    <>
      <PageHeader
        title="Programa de sellos"
        description="Un sello por visita. Cada recompensa es un producto de tu menú."
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold">Recompensas</h2>
          <Button
            disabled={!canCreate || !items || saveReward.isPending}
            onClick={() => {
              setNotice('');
              setEditing(null);
            }}
          >
            Nueva recompensa
          </Button>
        </div>
        {(menu.isPending || rewards.isPending) && (
          <div role="status" aria-busy="true" className="flex flex-col gap-2">
            <span className="sr-only">Cargando recompensas y productos…</span>
            <Skeleton className="h-14 w-full rounded-md" />
            <Skeleton className="h-14 w-full rounded-md" />
          </div>
        )}
        {(menu.isError || rewards.isError) && (
          <div className="flex flex-col items-start gap-2">
            <Banner tone="error" title="No pudimos actualizar las recompensas o los productos." />
            <Button
              variant="secondary"
              onClick={() => {
                void rewards.refetch();
                void menu.refetch();
              }}
            >
              Reintentar
            </Button>
          </div>
        )}
        {notice && <Banner tone="success" title={notice} />}
        {items?.length === 0 && <p>Todavía no creaste recompensas.</p>}
        {products && !canCreate && (
          <p>
            <Link className="underline" href={ownerPanelPath(merchantId, 'menu')}>
              Agregá un producto al menú
            </Link>{' '}
            para crear una recompensa.
          </p>
        )}
        {items && (
          <ul className="flex flex-col gap-2">
            {items.map((reward) => (
              <li
                key={reward.id}
                className={`flex flex-wrap items-center gap-3 rounded-md border-2 p-2 ${reward.active ? 'bg-paper' : 'bg-sunken'} ${editing?.id === reward.id ? 'border-blue' : 'border-ink'}`}
              >
                <p className="mr-auto font-semibold">{reward.name}</p>
                <span className="font-mono">
                  {reward.stampCost} {reward.stampCost === 1 ? 'sello' : 'sellos'}
                </span>
                <Badge className={reward.active ? 'bg-blue-soft' : undefined}>
                  {reward.active ? 'Activa' : 'Desactivada'}
                </Badge>
                <Button
                  variant="secondary"
                  aria-label={`Editar ${reward.name}`}
                  disabled={!products || saveReward.isPending}
                  onClick={() => {
                    setNotice('');
                    setEditing(reward);
                  }}
                >
                  Editar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {editing !== undefined && products && (
        <RewardForm
          key={editing?.id ?? 'new'}
          products={products}
          reward={editing}
          close={() => setEditing(undefined)}
          onSave={async (fields) => {
            const reward = await saveReward.mutateAsync({
              fields,
              ...(editing ? { id: editing.id } : {}),
            });
            setNotice(`Guardaste «${reward.name}».`);
            setEditing(undefined);
          }}
        />
      )}
      {program.isPending && (
        <Card>
          <div role="status" aria-busy="true" className="flex flex-col gap-3">
            <span className="sr-only">Cargando vencimiento…</span>
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-11 w-44" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
        </Card>
      )}
      {program.isError && (
        <div className="flex flex-col items-start gap-2">
          <Banner tone="error" title="No pudimos actualizar el vencimiento." />
          <Button variant="secondary" onClick={() => void program.refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {program.data && (
        <ExpirationForm
          expirationDays={program.data.expirationDays}
          onSave={saveExpiration.mutateAsync}
        />
      )}
    </>
  );
}
