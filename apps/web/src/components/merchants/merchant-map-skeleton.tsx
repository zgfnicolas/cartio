import { Skeleton } from '@/components/ui/skeleton';

/** Esqueleto del mapa mientras carga Leaflet en el cliente, con el mismo alto para evitar CLS. */
export function MerchantMapSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex h-full min-h-96 w-full flex-col justify-between rounded-md border-2 border-ink bg-sunken p-4"
    >
      <span className="sr-only">Cargando mapa…</span>
      <div className="flex justify-end">
        <Skeleton className="h-11 w-11 rounded-md bg-paper lg:w-44" />
      </div>
      <Skeleton className="h-28 w-full rounded-md bg-paper" />
    </div>
  );
}
