'use client';
import {
  adminMerchantDetailSchema,
  createMerchantRequestSchema,
  createMerchantResponseSchema,
  updateAdminMerchantRequestSchema,
  type AdminMerchantDetail,
  type CreateMerchantRequest,
  type OpeningHours,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { AdminMerchantActions } from './admin-merchant-actions';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { MERCHANT_PRICE_RANGES, formatPriceRangeText } from '@/lib/merchant-labels';
import { accessDenied } from '@/lib/owner/access-denied';
import { cn } from '@/lib/utils';

type Values = {
  name: string;
  typeSlug: CreateMerchantRequest['typeSlug'];
  address: string;
  latitude: number;
  longitude: number;
  priceRange: number;
  ownerEmail: string;
  openingHours: OpeningHours[];
};
const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const types = [
  ['restaurant', 'Restaurante'],
  ['cafe', 'Cafetería'],
  ['ice_cream_shop', 'Heladería'],
  ['fast_food', 'Comida rápida'],
  ['bakery', 'Panadería'],
] as const;
type FieldProblem = { field: string; label: string; message: string };
const labels: Record<string, string> = {
  name: 'Nombre',
  typeSlug: 'Tipo',
  address: 'Dirección',
  latitude: 'Latitud',
  longitude: 'Longitud',
  priceRange: 'Rango de precios',
  ownerEmail: 'Email del dueño',
  openingHours: 'Horarios',
};
function fieldProblems(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): FieldProblem[] {
  const found = new Map<string, FieldProblem>();
  for (const issue of issues) {
    const field =
      issue.path[0] === 'location'
        ? String(issue.path[1] ?? 'latitude')
        : String(issue.path[0] ?? '');
    if (!labels[field] || found.has(field)) continue;
    const message =
      field === 'openingHours'
        ? 'Cargá horarios válidos, sin superposiciones.'
        : `Revisá ${labels[field]?.toLowerCase()}.`;
    found.set(field, { field, label: labels[field] ?? field, message });
  }
  return [...found.values()];
}
export function AdminMerchantForm({ merchantId }: { merchantId?: string }) {
  const client = useSessionApiClient();
  const detail = useQuery({
    queryKey: ['admin-merchant', merchantId],
    enabled: !!merchantId,
    queryFn: ({ signal }) =>
      client.get(`/admin/merchants/${encodeURIComponent(merchantId ?? '')}`, {
        auth: true,
        response: adminMerchantDetailSchema,
        signal,
      }),
  });
  if (merchantId && detail.isPending)
    return (
      <div role="status" aria-busy="true" className="flex max-w-2xl flex-col gap-4">
        <h1 className="sr-only">Cargando comercio…</h1>
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-32 w-full rounded-md" />
      </div>
    );
  if (merchantId && (!detail.data || (detail.isError && accessDenied(detail.error))))
    return (
      <div className="flex flex-col items-start gap-3">
        <h1 className="font-display text-2xl font-extrabold">Editar comercio</h1>
        <Banner tone="error" title="No pudimos cargar el comercio." />
        <Button variant="secondary" onClick={() => void detail.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  return <Form key={merchantId ?? 'new'} initial={detail.data} />;
}
function Form({ initial }: { initial: AdminMerchantDetail | undefined }) {
  const client = useSessionApiClient();
  const cache = useQueryClient();
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [problems, setProblems] = useState<FieldProblem[]>([]);
  const [created, setCreated] = useState(false);
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { dirtyFields },
  } = useForm<Values>({
    defaultValues: {
      name: initial?.name ?? '',
      typeSlug: initial?.typeSlug ?? 'restaurant',
      address: initial?.address ?? '',
      ...(initial && {
        latitude: initial.location.latitude,
        longitude: initial.location.longitude,
      }),
      priceRange: initial?.priceRange ?? 1,
      ownerEmail: '',
      openingHours: initial?.openingHours ?? [
        { dayOfWeek: 1, opensAt: '09:00', closesAt: '18:00' },
      ],
    },
  });
  const hours = useFieldArray({ control, name: 'openingHours' });
  const path = initial ? `/admin/merchants/${encodeURIComponent(initial.id)}` : '/admin/merchants';
  const invalidate = async () => {
    await cache.invalidateQueries({ queryKey: ['admin-merchants'] });
    await cache.invalidateQueries({ queryKey: ['admin-merchant', initial?.id] });
  };
  const save = useMutation({
    mutationFn: async (values: Values) => {
      const payload = {
        name: values.name,
        typeSlug: values.typeSlug,
        address: values.address,
        location: { latitude: values.latitude, longitude: values.longitude },
        priceRange: values.priceRange,
        openingHours: values.openingHours,
      };
      if (!initial) {
        const parsed = createMerchantRequestSchema.safeParse({
          ...payload,
          ownerEmail: values.ownerEmail,
        });
        if (!parsed.success) {
          setProblems(fieldProblems(parsed.error.issues));
          throw new Error(
            values.openingHours.length === 0
              ? 'Cargá al menos un horario.'
              : 'Revisá el dato indicado y probá de nuevo.',
          );
        }
        return client.post(path, {
          auth: true,
          request: createMerchantRequestSchema,
          response: createMerchantResponseSchema,
          body: parsed.data,
        });
      }
      const patch = {
        ...(dirtyFields.name && { name: payload.name }),
        ...(dirtyFields.typeSlug && { typeSlug: payload.typeSlug }),
        ...(dirtyFields.address && { address: payload.address }),
        ...((dirtyFields.latitude || dirtyFields.longitude) && { location: payload.location }),
        ...(dirtyFields.priceRange && { priceRange: payload.priceRange }),
        ...(dirtyFields.openingHours && { openingHours: payload.openingHours }),
      };
      const parsed = updateAdminMerchantRequestSchema.safeParse(patch);
      if (!parsed.success) {
        setProblems(fieldProblems(parsed.error.issues));
        throw new Error(
          values.openingHours.length === 0
            ? 'Cargá al menos un horario.'
            : 'Revisá el dato indicado y probá de nuevo.',
        );
      }
      return client.patch(path, {
        auth: true,
        request: updateAdminMerchantRequestSchema,
        response: adminMerchantDetailSchema,
        body: parsed.data,
      });
    },
    onSuccess: async (result, values) => {
      if (initial) reset(values);
      setMessage(
        initial
          ? 'Comercio actualizado.'
          : 'Comercio creado. El vencimiento inicial de sellos es de 180 días.',
      );
      if (!initial) {
        setCreated(true);
        cache.setQueryData(['admin-merchant-created'], {
          name: result.name,
          expirationDays: result.stampExpirationDays,
        });
      }
      await invalidate();
      if (!initial) router.push('/admin/comercios');
    },
    onError: (error) =>
      setMessage(
        !initial && error instanceof ApiError && (error.status === 0 || error.status >= 500)
          ? 'No pudimos confirmar si se creó el comercio. Revisá el listado antes de volver a intentar.'
          : error.message,
      ),
  });
  const inputClass =
    'min-h-11 block w-full rounded-sm border-2 border-ink bg-paper px-3 py-2.5 font-sans text-base font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-invalid:border-error disabled:bg-sunken disabled:text-ink-muted';
  const labelClass = 'flex flex-col gap-1.5 font-sans text-sm font-semibold text-ink';
  const invalid = (field: string) =>
    problems.some((problem) => problem.field === field)
      ? { 'aria-invalid': true as const, 'aria-describedby': 'admin-form-error' }
      : {};
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <PageHeader
        title={initial ? 'Administrar comercio' : 'Nuevo comercio'}
        actions={
          <Button asChild variant="secondary">
            <Link href="/admin/comercios">Volver a comercios</Link>
          </Button>
        }
      />
      {message && (
        <div
          id="admin-form-error"
          role={save.isError ? 'alert' : 'status'}
          className={cn(
            'flex flex-col gap-2 rounded-md border-2 border-ink p-3.5 shadow-sm',
            save.isError ? 'bg-orange-soft text-ink' : 'bg-blue-soft text-ink',
          )}
        >
          <p className="font-sans text-sm font-semibold">
            {problems.length
              ? `Revisá ${problems.length} ${problems.length === 1 ? 'dato' : 'datos'}.`
              : message}
          </p>
          {problems.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {problems.map((problem) => (
                <li key={problem.field}>
                  <a
                    className="font-semibold text-blue underline underline-offset-2"
                    href={`#admin-${problem.field}`}
                  >
                    {problem.label}: {problem.message}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Card>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            void handleSubmit((values) => {
              setMessage('');
              setProblems([]);
              save.mutate(values);
            })(event);
          }}
        >
          <fieldset disabled={save.isPending || created} className="flex flex-col gap-4">
            <label className={labelClass}>
              Nombre
              <input
                id="admin-name"
                className={inputClass}
                required
                {...invalid('name')}
                {...register('name')}
              />
            </label>
            <label className={labelClass}>
              Tipo
              <select
                id="admin-typeSlug"
                className={inputClass}
                {...invalid('typeSlug')}
                {...register('typeSlug')}
              >
                {types.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              Dirección
              <input
                className={inputClass}
                id="admin-address"
                required
                {...invalid('address')}
                {...register('address')}
              />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={labelClass}>
                Latitud
                <input
                  className={cn(inputClass, 'font-mono')}
                  id="admin-latitude"
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  required
                  {...invalid('latitude')}
                  {...register('latitude', { valueAsNumber: true })}
                />
              </label>
              <label className={labelClass}>
                Longitud
                <input
                  className={cn(inputClass, 'font-mono')}
                  id="admin-longitude"
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  required
                  {...invalid('longitude')}
                  {...register('longitude', { valueAsNumber: true })}
                />
              </label>
            </div>
            <label className={labelClass}>
              Rango de precios
              <select
                className={inputClass}
                id="admin-priceRange"
                {...invalid('priceRange')}
                {...register('priceRange', { valueAsNumber: true })}
              >
                {MERCHANT_PRICE_RANGES.map((n) => (
                  <option key={n} value={n}>
                    {formatPriceRangeText(n)}
                  </option>
                ))}
              </select>
            </label>
            {!initial && (
              <>
                <label className={labelClass}>
                  Email del dueño
                  <input
                    className={inputClass}
                    id="admin-ownerEmail"
                    type="email"
                    required
                    {...invalid('ownerEmail')}
                    {...register('ownerEmail')}
                  />
                </label>
                <p className="text-sm text-ink-muted">
                  Si hace falta crear la cuenta, se intentará enviar un enlace de bienvenida.
                </p>
              </>
            )}
            <fieldset
              id="admin-openingHours"
              tabIndex={-1}
              className="flex flex-col gap-3 rounded-md border-2 border-line-muted bg-sunken p-3.5"
              aria-describedby={
                problems.some((problem) => problem.field === 'openingHours')
                  ? 'admin-form-error'
                  : undefined
              }
            >
              <legend className="px-1 font-display text-base font-bold text-ink">Horarios</legend>
              {hours.fields.map((field, index) => (
                <div
                  key={field.id}
                  className="flex flex-wrap items-end gap-2 rounded-sm border-2 border-line-muted bg-paper p-2.5"
                >
                  <label className="flex min-w-32 flex-1 flex-col gap-1 font-sans text-xs font-semibold text-ink-muted">
                    Día
                    <select
                      className={inputClass}
                      aria-label={`Día de la franja ${index + 1}`}
                      {...register(`openingHours.${index}.dayOfWeek`, { valueAsNumber: true })}
                    >
                      {days.map((day, n) => (
                        <option key={day} value={n}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex min-w-28 flex-1 flex-col gap-1 font-sans text-xs font-semibold text-ink-muted">
                    Abre
                    <input
                      className={cn(inputClass, 'font-mono')}
                      type="time"
                      aria-label={`Apertura de la franja ${index + 1}`}
                      required
                      {...register(`openingHours.${index}.opensAt`)}
                    />
                  </label>
                  <label className="flex min-w-28 flex-1 flex-col gap-1 font-sans text-xs font-semibold text-ink-muted">
                    Cierra
                    <input
                      className={cn(inputClass, 'font-mono')}
                      type="time"
                      aria-label={`Cierre de la franja ${index + 1}`}
                      required
                      {...register(`openingHours.${index}.closesAt`)}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`Quitar franja ${index + 1}`}
                    onClick={() => hours.remove(index)}
                  >
                    Quitar franja
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="secondary"
                className="self-start"
                onClick={() => hours.append({ dayOfWeek: 1, opensAt: '09:00', closesAt: '18:00' })}
              >
                Agregar franja
              </Button>
            </fieldset>
            <Button type="submit" className="self-start" disabled={save.isPending || created}>
              {save.isPending ? 'Guardando…' : 'Guardar'}
            </Button>
          </fieldset>
        </form>
      </Card>
      {initial && (
        <Card>
          <section className="flex flex-col items-start gap-3">
            <h2 className="font-display text-xl font-bold">Estado y dueño</h2>
            <p className="text-sm text-ink">
              Dueño actual:{' '}
              {initial.owner ? `${initial.owner.name} · ${initial.owner.email}` : 'Sin dueño'}
            </p>
            <Badge className={initial.active ? 'bg-blue-soft' : undefined}>
              {initial.active ? 'Activo' : 'Desactivado'}
            </Badge>
            <AdminMerchantActions merchant={initial} />
          </section>
        </Card>
      )}
    </div>
  );
}
