'use client';

import { adminMerchantListResponseSchema } from '@cartio/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PauseCircle, Plus, Search, Store } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { accessDenied } from '@/lib/owner/access-denied';

import { AdminMerchantActions } from './admin-merchant-actions';

const typeLabels = {
  restaurant: 'Restaurante',
  cafe: 'Cafetería',
  ice_cream_shop: 'Heladería',
  fast_food: 'Comida rápida',
  bakery: 'Panadería',
} as const;

export function AdminMerchantList() {
  const client = useSessionApiClient();
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('');
  const [cursors, setCursors] = useState<string[]>([]);
  const [message, setMessage] = useState(() => {
    const created = cache.getQueryData<{ name: string; expirationDays: number }>([
      'admin-merchant-created',
    ]);
    return created
      ? `Creaste ${created.name}. Quedó publicado con un vencimiento de sellos de ${created.expirationDays} días.`
      : '';
  });

  useEffect(() => {
    cache.removeQueries({ queryKey: ['admin-merchant-created'], exact: true });
  }, [cache]);

  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  if (active) params.set('active', active);
  const cursor = cursors.at(-1);
  if (cursor) params.set('cursor', cursor);

  const query = useQuery({
    queryKey: ['admin-merchants', search.trim(), active, cursor],
    queryFn: ({ signal }) =>
      client.get(`/admin/merchants?${params}`, {
        auth: true,
        response: adminMerchantListResponseSchema,
        signal,
      }),
  });

  const counts = query.isError && accessDenied(query.error) ? undefined : query.data?.counts;
  const totalCount = counts ? counts.active + counts.inactive : undefined;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Comercios"
        description="Administrá altas, ediciones, transferencias y estado de publicación."
        actions={
          <Button asChild>
            <Link href="/admin/comercios/nuevo">
              <Plus aria-hidden="true" />
              Nuevo comercio
            </Link>
          </Button>
        }
      />

      {query.isPending ? (
        <div aria-hidden="true" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Skeleton className="h-22 w-full rounded-md" />
          <Skeleton className="h-22 w-full rounded-md" />
          <Skeleton className="h-22 w-full rounded-md" />
        </div>
      ) : counts ? (
        <section
          aria-label="Resumen de comercios"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <Card className="gap-1 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-ink-muted">
              <Store aria-hidden="true" className="size-4 text-ink" />
              <span className="font-mono text-xs font-semibold uppercase">Total</span>
            </div>
            <p className="font-display text-2xl font-extrabold text-ink">{totalCount}</p>
          </Card>
          <Card className="gap-1 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-ink-muted">
              <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
              <span className="font-mono text-xs font-semibold uppercase">Activos</span>
            </div>
            <p className="font-display text-2xl font-extrabold text-ink">{counts.active}</p>
          </Card>
          <Card className="gap-1 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-ink-muted">
              <PauseCircle aria-hidden="true" className="size-4 text-ink-muted" />
              <span className="font-mono text-xs font-semibold uppercase">Desactivados</span>
            </div>
            <p className="font-display text-2xl font-extrabold text-ink">{counts.inactive}</p>
          </Card>
        </section>
      ) : null}

      <Card className="gap-3 p-4 shadow-sm">
        <label className="flex flex-col gap-1.5 font-sans text-sm font-semibold text-ink">
          Buscar por nombre, dirección o slug
          <span className="relative block">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
            />
            <input
              className="min-h-11 w-full rounded-sm border-2 border-ink bg-cream py-2 pr-3 pl-9 font-sans text-base font-normal text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
              value={search}
              maxLength={80}
              placeholder="Ej. Café Aurora, Junín…"
              onChange={(e) => {
                setSearch(e.target.value);
                setCursors([]);
              }}
            />
          </span>
        </label>

        <div role="group" aria-label="Estado" className="flex flex-wrap gap-2">
          {(
            [
              ['', 'Todos'],
              ['true', 'Activos'],
              ['false', 'Desactivados'],
            ] as const
          ).map(([value, label]) => {
            const count = counts
              ? value === 'true'
                ? counts.active
                : value === 'false'
                  ? counts.inactive
                  : counts.active + counts.inactive
              : undefined;
            return (
              <Button
                key={value}
                variant={active === value ? 'default' : 'secondary'}
                aria-pressed={active === value}
                onClick={() => {
                  setActive(value);
                  setCursors([]);
                }}
              >
                {label}
                {count !== undefined && ` · ${count}`}
              </Button>
            );
          })}
        </div>
      </Card>

      {query.isPending && (
        <div role="status" aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">Cargando comercios…</span>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {query.isError && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <Banner tone="error" announce={false} title="No pudimos cargar los comercios." />
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        </div>
      )}

      {message && <Banner tone="success" title={message} />}

      {query.data && !(query.isError && accessDenied(query.error)) && (
        <>
          {query.data.items.length === 0 ? (
            <EmptyState icon={<Store />} title="No hay comercios para esta búsqueda." />
          ) : (
            <div className="overflow-x-auto rounded-lg border-2 border-ink bg-paper shadow-md">
              <table className="w-full min-w-200 border-collapse text-left">
                <thead className="border-b-2 border-ink bg-sunken font-mono text-xs uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-bold">
                      Comercio
                    </th>
                    <th scope="col" className="px-4 py-3 font-bold">
                      Tipo
                    </th>
                    <th scope="col" className="px-4 py-3 font-bold">
                      Dueño
                    </th>
                    <th scope="col" className="px-4 py-3 font-bold">
                      Estado
                    </th>
                    <th scope="col" className="px-4 py-3 font-bold">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-line-muted text-sm">
                  {query.data.items.map((item) => (
                    <tr
                      key={item.id}
                      className={item.active ? 'bg-paper hover:bg-cream/60' : 'bg-sunken/70'}
                    >
                      <th scope="row" className="px-4 py-3 font-semibold text-ink">
                        <Link
                          href={`/admin/comercios/${item.id}/editar`}
                          className="text-blue underline underline-offset-4"
                        >
                          {item.name}
                        </Link>
                        <p className="mt-0.5 text-xs font-normal text-ink-muted">{item.address}</p>
                      </th>
                      <td className="px-4 py-3 text-ink">{typeLabels[item.typeSlug]}</td>
                      <td className="px-4 py-3 text-ink">
                        {item.owner ? (
                          <>
                            <span className="font-medium">{item.owner.name}</span>
                            <br />
                            <span className="text-xs text-ink-muted">{item.owner.email}</span>
                          </>
                        ) : (
                          <span className="text-ink-muted">Sin dueño</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium">
                        {/* RN-24: activo/desactivado es estado de publicación, no horario abierto/cerrado (RN-41). */}
                        <Badge
                          variant={item.active ? 'default' : 'tag'}
                          className={item.active ? 'bg-lime text-ink' : 'bg-sunken text-ink-muted'}
                        >
                          {item.active ? 'Activo' : 'Desactivado'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <AdminMerchantActions merchant={item} onSuccess={setMessage} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              disabled={!cursors.length}
              onClick={() => setCursors((c) => c.slice(0, -1))}
            >
              Anterior
            </Button>
            <Button
              variant="secondary"
              disabled={!query.data.nextCursor}
              onClick={() => {
                const next = query.data.nextCursor;
                if (next) setCursors((c) => [...c, next]);
              }}
            >
              Siguiente
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
