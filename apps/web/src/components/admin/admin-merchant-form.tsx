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
import { accessDenied } from '@/lib/owner/access-denied';
import { ApiError } from '@/lib/api/api-error';
import { useSessionApiClient } from '@/lib/auth/session-provider';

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
  if (merchantId && detail.isPending) return <p role="status">Cargando comercio…</p>;
  if (merchantId && (!detail.data || (detail.isError && accessDenied(detail.error))))
    return (
      <div role="alert">
        No pudimos cargar el comercio.{' '}
        <button onClick={() => void detail.refetch()}>Reintentar</button>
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
  const inputClass = 'block w-full rounded border-2 p-2';
  const invalid = (field: string) =>
    problems.some((problem) => problem.field === field)
      ? { 'aria-invalid': true as const, 'aria-describedby': 'admin-form-error' }
      : {};
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <h1 className="font-display text-3xl font-bold">
        {initial ? 'Administrar comercio' : 'Nuevo comercio'}
      </h1>
      <Link href="/admin/comercios">Volver a comercios</Link>
      {message && (
        <div id="admin-form-error" role={save.isError ? 'alert' : 'status'}>
          <p>
            {problems.length
              ? `Revisá ${problems.length} ${problems.length === 1 ? 'dato' : 'datos'}.`
              : message}
          </p>
          {problems.length > 0 && (
            <ul>
              {problems.map((problem) => (
                <li key={problem.field}>
                  <a className="underline" href={`#admin-${problem.field}`}>
                    {problem.label}: {problem.message}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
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
          <label>
            Nombre
            <input
              id="admin-name"
              className={inputClass}
              required
              {...invalid('name')}
              {...register('name')}
            />
          </label>
          <label>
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
          <label>
            Dirección
            <input
              className={inputClass}
              id="admin-address"
              required
              {...invalid('address')}
              {...register('address')}
            />
          </label>
          <label>
            Latitud
            <input
              className={inputClass}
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
          <label>
            Longitud
            <input
              className={inputClass}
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
          <label>
            Rango de precios
            <select
              className={inputClass}
              id="admin-priceRange"
              {...invalid('priceRange')}
              {...register('priceRange', { valueAsNumber: true })}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {'$'.repeat(n)}
                </option>
              ))}
            </select>
          </label>
          {!initial && (
            <>
              <label>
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
              <p>Si hace falta crear la cuenta, se intentará enviar un enlace de bienvenida.</p>
            </>
          )}
          <fieldset
            id="admin-openingHours"
            tabIndex={-1}
            className="flex flex-col gap-3"
            aria-describedby={
              problems.some((problem) => problem.field === 'openingHours')
                ? 'admin-form-error'
                : undefined
            }
          >
            <legend>Horarios</legend>
            {hours.fields.map((field, index) => (
              <div key={field.id} className="flex flex-wrap gap-2">
                <label>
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
                <label>
                  Abre
                  <input
                    className={inputClass}
                    type="time"
                    aria-label={`Apertura de la franja ${index + 1}`}
                    required
                    {...register(`openingHours.${index}.opensAt`)}
                  />
                </label>
                <label>
                  Cierra
                  <input
                    className={inputClass}
                    type="time"
                    aria-label={`Cierre de la franja ${index + 1}`}
                    required
                    {...register(`openingHours.${index}.closesAt`)}
                  />
                </label>
                <button
                  type="button"
                  className="min-h-11"
                  aria-label={`Quitar franja ${index + 1}`}
                  onClick={() => hours.remove(index)}
                >
                  Quitar franja
                </button>
              </div>
            ))}
            <button
              type="button"
              className="min-h-11"
              onClick={() => hours.append({ dayOfWeek: 1, opensAt: '09:00', closesAt: '18:00' })}
            >
              Agregar franja
            </button>
          </fieldset>
          <button
            className="rounded border-2 p-2"
            disabled={save.isPending || created}
            type="submit"
          >
            {save.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </fieldset>
      </form>
      {initial && (
        <section className="flex flex-col items-start gap-3">
          <h2 className="font-bold">Estado y dueño</h2>
          <p>
            Dueño actual:{' '}
            {initial.owner ? `${initial.owner.name} · ${initial.owner.email}` : 'Sin dueño'}
          </p>
          <p>{initial.active ? 'Activo' : 'Desactivado'}</p>
          <AdminMerchantActions merchant={initial} />
        </section>
      )}
    </div>
  );
}
