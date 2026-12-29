import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OwnerAnalyticsDashboard } from '@/components/owner/analytics/owner-analytics-dashboard';
import { Skeleton } from '@/components/ui/skeleton';

export const metadata: Metadata = {
  title: 'Métricas y visitas · Cartio',
  robots: { index: false },
};

export default async function OwnerMetricsPage({
  params,
}: {
  params: Promise<{ merchantId: string }>;
}) {
  const { merchantId } = await params;
  return (
    <>
      <header className="no-print flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold">Métricas y visitas</h1>
      </header>
      <Suspense
        fallback={
          <div role="status" aria-busy="true" className="flex flex-col gap-4">
            <span className="sr-only">Cargando métricas…</span>
            <Skeleton className="h-24 w-full rounded-md" />
            <Skeleton className="h-64 w-full rounded-md" />
          </div>
        }
      >
        <OwnerAnalyticsDashboard merchantId={merchantId} />
      </Suspense>
    </>
  );
}
