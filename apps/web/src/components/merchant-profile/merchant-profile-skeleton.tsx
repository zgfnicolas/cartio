import { Skeleton } from '@/components/ui/skeleton';

// Misma forma y alturas que la ficha (P11): encabezado, portada (que existe siempre, con foto o con
// iniciales), nombre y, debajo, los datos y las pestañas. Desde `lg`, las mismas dos zonas que la
// ficha. Así nada salta al cargar (CLS).
export function MerchantProfileSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-1 flex-col bg-cream lg:flex-row">
      <span className="sr-only">Cargando comercio…</span>

      <div
        aria-hidden="true"
        className="hidden w-72 shrink-0 flex-col gap-4 border-r-2 border-ink bg-paper p-4 lg:flex"
      >
        <div className="flex items-center gap-3">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <Skeleton className="h-6 flex-1" />
        </div>
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-auto h-11 w-full" />
      </div>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 lg:px-8 lg:py-8">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="size-11 rounded-full" />
          <Skeleton className="h-11 w-32" />
        </div>

        <Skeleton className="h-44 w-full rounded-lg lg:h-64" />

        <div className="flex flex-col gap-2 rounded-lg border-2 border-ink bg-paper p-4">
          <Skeleton className="h-9 w-3/4 lg:h-10 lg:w-1/2" />
          <Skeleton className="h-6 w-1/2 lg:w-1/3" />
        </div>

        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    </div>
  );
}
