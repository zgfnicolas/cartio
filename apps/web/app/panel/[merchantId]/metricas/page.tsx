import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Métricas y visitas · Cartio',
  robots: { index: false },
};

export default function OwnerMetricsPage() {
  return (
    <header className="flex flex-col gap-1">
      <h1 className="font-display text-3xl font-bold">Métricas y visitas</h1>
      <p className="text-ink-muted">Visitas de tu comercio.</p>
    </header>
  );
}
