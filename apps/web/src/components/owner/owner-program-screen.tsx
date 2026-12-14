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
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/api-error';
import { useOwnerMenu } from '@/lib/owner/use-owner-menu';
import { useOwnerProgram } from '@/lib/owner/use-owner-program';
import { ownerPanelPath } from '@/lib/routes';
import type { MenuItem } from './owner-menu-item-form';

type Reward = z.infer<typeof managedRewardsResponseSchema>['items'][number];
type RewardFields = { name: string; menuItemId: string; stampCost: number; active: boolean };
const fieldClass = 'w-full rounded-md border-2 border-ink bg-paper p-2';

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
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <h2 className="font-display text-xl font-bold">
          {reward ? 'Editar recompensa' : 'Nueva recompensa'}
        </h2>
        <form noValidate onSubmit={(event) => void handleSubmit(save)(event)}>
          <fieldset className="flex min-w-0 flex-col gap-4" disabled={isSubmitting}>
            {reward ? (
              <p>
                Producto que se regala (cantidad 1): {rewardProduct?.name ?? 'Producto del menú'}
              </p>
            ) : (
              <label>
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
              <p id="reward-product-error" role="alert">
                {errors.menuItemId.message}
              </p>
            )}
            <label>
              Nombre de la recompensa
              <input
                className={fieldClass}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? 'reward-name-error' : 'reward-name-help'}
                {...register('name')}
              />
            </label>
            <p id="reward-name-help">
              Entre 2 y 80 caracteres. Es lo que ve el cliente en su cartón.
            </p>
            {errors.name && (
              <p id="reward-name-error" role="alert">
                {errors.name.message}
              </p>
            )}
            <fieldset>
              <legend>Sellos para completar el cartón</legend>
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
              <p>Entre 1 y 50. El costo nuevo vale para los próximos pedidos de canje.</p>
            </fieldset>
            <label>
              <input
                type="checkbox"
                role="switch"
                {...register('active')}
                disabled={!canActivate}
                checked={canActivate && active}
              />{' '}
              Recompensa activa
            </label>
            {!canActivate && <p>Este producto está archivado. Su recompensa queda desactivada.</p>}
            {errors.root && <p role="alert">{errors.root.message}</p>}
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
          <label>
            Vencen a los{' '}
            <input
              type="number"
              min="30"
              max="365"
              step="1"
              className="w-24 rounded-md border-2 border-ink bg-paper p-2 font-mono"
              aria-invalid={!!errors.expirationDays}
              aria-describedby="expiry-help"
              {...register('expirationDays', {
                valueAsNumber: true,
                onChange: () => setSaved(false),
              })}
            />{' '}
            días
          </label>
          <p id="expiry-help">
            Entre 30 y 365 días. El cambio vale para los sellos nuevos. Los sellos ya otorgados
            conservan su vencimiento.
          </p>
          {errors.expirationDays && <p role="alert">{errors.expirationDays.message}</p>}
          {errors.root && <p role="alert">{errors.root.message}</p>}
          {saved && <p role="status">Guardaste el vencimiento de los sellos.</p>}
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
  if (denied) return <p role="alert">Ya no tenés acceso a este comercio.</p>;
  const products = menu.data?.categories.flatMap((category) => category.items);
  const canCreate = products?.some((item) => !item.archivedAt);
  const items = rewards.data?.items;
  return (
    <>
      <h1 className="font-display text-3xl font-bold">Programa de sellos</h1>
      <p>Un sello por visita. Cada recompensa es un producto de tu menú.</p>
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
          <p role="status">Cargando recompensas y productos…</p>
        )}
        {(menu.isError || rewards.isError) && (
          <div>
            <p role="alert">No pudimos actualizar las recompensas o los productos.</p>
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
        {notice && <p role="status">{notice}</p>}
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
                className={`flex flex-wrap items-center gap-3 rounded-md border p-2 ${reward.active ? 'bg-paper' : 'bg-sunken'} ${editing?.id === reward.id ? 'border-blue' : 'border-ink'}`}
              >
                <p className="mr-auto font-semibold">{reward.name}</p>
                <span className="font-mono">
                  {reward.stampCost} {reward.stampCost === 1 ? 'sello' : 'sellos'}
                </span>
                <span className="rounded border border-ink px-1 text-sm">
                  {reward.active ? 'Activa' : 'Desactivada'}
                </span>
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
      {program.isPending && <p role="status">Cargando vencimiento…</p>}
      {program.isError && (
        <div>
          <p role="alert">No pudimos actualizar el vencimiento.</p>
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
