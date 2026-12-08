import { UserNav } from '@/components/auth/user-nav';

// Inicio provisorio para ver los tokens del sistema de diseño: lo reemplaza el listado de
// comercios (#75). `UserNav` es el acceso del Usuario hasta que haya navegación (#73).
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-120 flex-col justify-center gap-6 px-4 py-12">
      <UserNav />
      <h1 className="font-display text-display font-extrabold tracking-tight">cartio</h1>
      <p className="text-lg text-ink-muted">
        Menús, sellos y reseñas de los comercios de tu barrio.
      </p>
      <section className="rounded-md border-2 border-ink bg-paper p-4 shadow-md">
        <h2 className="font-display text-xl font-bold">Muy pronto</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Estamos armando la app. Volvé en unos días para encontrar comercios cerca tuyo.
        </p>
      </section>
    </main>
  );
}
