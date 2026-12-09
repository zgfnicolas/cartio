import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export type MerchantListSkeletonProps = {
  count?: number;
};

export function MerchantListSkeleton({ count = 6 }: MerchantListSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <span className="sr-only">Cargando comercios…</span>
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} className="overflow-hidden p-0">
          <Skeleton className="aspect-16/9 w-full rounded-none border-b-2 border-ink" />
          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-5 w-8" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-16" />
            </div>
            <Skeleton className="h-4 w-4/5" />
          </div>
        </Card>
      ))}
    </div>
  );
}
