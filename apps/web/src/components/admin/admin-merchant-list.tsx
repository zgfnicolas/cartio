'use client';
import { adminMerchantListResponseSchema } from '@cartio/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { accessDenied } from '@/lib/owner/access-denied';
import { Button } from '@/components/ui/button';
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
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-3xl font-bold">Comercios</h1>
      <Link href="/admin/comercios/nuevo">Nuevo comercio</Link>
      <label>
        Buscar por nombre, dirección o slug
        <input
          className="block w-full rounded border-2 p-2"
          value={search}
          maxLength={80}
          onChange={(e) => {
            setSearch(e.target.value);
            setCursors([]);
          }}
        />
      </label>
      <div role="group" aria-label="Estado" className="flex flex-wrap gap-2">
        {(
          [
            ['', 'Todos'],
            ['true', 'Activos'],
            ['false', 'Desactivados'],
          ] as const
        ).map(([value, label]) => {
          const counts =
            query.isError && accessDenied(query.error) ? undefined : query.data?.counts;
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
      {query.isPending && <p role="status">Cargando comercios…</p>}
      {query.isError && (
        <div role="alert">
          No pudimos cargar los comercios.{' '}
          <button onClick={() => void query.refetch()}>Reintentar</button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {query.data && !(query.isError && accessDenied(query.error)) && (
        <>
          {query.data.items.length === 0 ? (
            <p>No hay comercios para esta búsqueda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-200 border-collapse text-left">
                <thead>
                  <tr>
                    <th scope="col">Comercio</th>
                    <th scope="col">Tipo</th>
                    <th scope="col">Dueño</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((item) => (
                    <tr
                      key={item.id}
                      className={item.active ? 'border-b-2' : 'border-b-2 bg-sunken'}
                    >
                      <th scope="row" className="p-3">
                        <Link href={`/admin/comercios/${item.id}/editar`} className="underline">
                          {item.name}
                        </Link>
                        <p className="font-normal">{item.address}</p>
                      </th>
                      <td className="p-3">{typeLabels[item.typeSlug]}</td>
                      <td className="p-3">
                        {item.owner ? (
                          <>
                            <span>{item.owner.name}</span>
                            <br />
                            <span>{item.owner.email}</span>
                          </>
                        ) : (
                          'Sin dueño'
                        )}
                      </td>
                      <td className="p-3">{item.active ? '● Activo' : '○ Desactivado'}</td>
                      <td className="p-3">
                        <AdminMerchantActions merchant={item} onSuccess={setMessage} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex gap-4">
            <button disabled={!cursors.length} onClick={() => setCursors((c) => c.slice(0, -1))}>
              Anterior
            </button>
            <button
              disabled={!query.data.nextCursor}
              onClick={() => {
                const next = query.data.nextCursor;
                if (next) setCursors((c) => [...c, next]);
              }}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
    </div>
  );
}
