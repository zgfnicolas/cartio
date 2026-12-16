import type { Metadata } from 'next';
import { OwnerMetrics } from '@/components/owner/owner-metrics';
import { OwnerRecentVisits } from '@/components/owner/owner-recent-visits';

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
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold">Métricas y visitas</h1>
      </header>
      <OwnerMetrics merchantId={merchantId} />
      <OwnerRecentVisits merchantId={merchantId} />
    </>
  );
}
