import { Skeleton } from '@/components/ui/skeleton';

// Misma forma y alturas que la ficha (P11): encabezado, portada de 150 px (que existe siempre,
// con foto o con iniciales), nombre, datos, acciones y pestañas. Así nada salta al cargar (CLS).
export function MerchantProfileSkeleton() {
  return (
    <div role="status" aria-busy="true" className="mx-auto flex w-full max-w-120 flex-col gap-4">
      <span className="sr-only">Cargando comercio…</span>

      <div className="flex items-center justify-between gap-3">
        <Skeleton className="size-11 rounded-full" />
        <Skeleton className="h-11 w-32" />
      </div>

      <Skeleton className="h-37.5 w-full" />

      <div className="flex items-start gap-3">
        <Skeleton className="size-12 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-6 w-1/2" />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-5 w-3/5" />
      </div>

      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-12 w-full" />

      <div className="flex flex-col gap-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    </div>
  );
}
