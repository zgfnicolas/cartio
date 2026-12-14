import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Empleados · Cartio', robots: { index: false } };

export default function OwnerStaffPage() {
  return (
    <header className="flex flex-col gap-1">
      <h1 className="font-display text-3xl font-bold">Empleados</h1>
      <p className="text-ink-muted">
        Los empleados usan el Modo caja para sumar sellos y entregar recompensas. No responden
        reseñas ni editan el comercio.
      </p>
    </header>
  );
}
