import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export type MerchantListSkeletonProps = {
  count?: number;
};

// Misma forma que la tarjeta de comercio, para que nada salte al llegar los datos.
export function MerchantListSkeleton({ count = 6 }: MerchantListSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <span className="sr-only">Cargando comercios…</span>
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} className="gap-3">
          <div className="flex items-start gap-3 pr-10">
            <Skeleton className="size-12 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-2 pt-1">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3.5 w-4/5" />
            </div>
          </div>
          <Skeleton className="h-6 w-28 rounded-sm" />
          <div className="border-t-2 border-line-muted pt-3">
            <Skeleton className="h-5 w-20" />
          </div>
        </Card>
      ))}
    </div>
  );
}
